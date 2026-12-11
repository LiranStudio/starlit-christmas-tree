/* ============================================================================
   perf.js —— 自适应画质（Adaptive Quality）
   ----------------------------------------------------------------------------
   解决「换个设备打开就卡」的问题：页面自己测帧率，掉帧就自动降一档画质，
   流畅了再尝试升回去。所有页面共用这一个模块，改策略只改这一个文件。

   设计要点
   1. 只降不盲目升：升档失败过就不再尝试，避免在临界点来回抖动。
   2. 切换后有热身期：着色器重新编译会造成一次性卡顿，不能算进统计。
   3. 可手动锁定：网址加 ?q=high，或按 Q 键循环切换，方便对比与截图。
   ========================================================================== */

export const TIERS = ['ultra', 'high', 'medium', 'low', 'potato'];

/* 各档位参数
   particleRatio  圣诞树粒子保留比例（用 setDrawRange 截断，不重建几何体）
   pixelRatioCap  渲染像素比上限（高分屏上这是最大的省）
   bloomScale     泛光缓冲相对尺寸（1 = 全分辨率，0.5 = 1/4 像素量）
   bloom          是否启用泛光后处理
   snowRatio      雪花保留比例
   detectHz       手势识别频率（次/秒），越低越省
*/
export const SPEC = {
  ultra:  { particleRatio: 1.00, pixelRatioCap: 2.50, bloomScale: 0.45, bloom: true,  snowRatio: 1.00, detectHz: 24 },
  high:   { particleRatio: 0.80, pixelRatioCap: 1.85, bloomScale: 0.35, bloom: true,  snowRatio: 0.80, detectHz: 18 },
  medium: { particleRatio: 0.55, pixelRatioCap: 1.50, bloomScale: 0.30, bloom: true,  snowRatio: 0.60, detectHz: 15 },
  low:    { particleRatio: 0.35, pixelRatioCap: 1.00, bloomScale: 0.25, bloom: true,  snowRatio: 0.45, detectHz: 12 },
  potato: { particleRatio: 0.16, pixelRatioCap: 0.75, bloomScale: 0.25, bloom: false, snowRatio: 0.30, detectHz: 8 }
};

/* ---------------------------------------------------------------- 初始档位猜测 */

function guessTier() {
  // 网址显式指定优先：?q=high
  const q = new URLSearchParams(location.search).get('q');
  if (q && TIERS.includes(q)) return { tier: q, locked: true, mobile: /Android|iPhone|iPad|iPod|HarmonyOS|Mobile/i.test(navigator.userAgent || '') || Math.min(window.innerWidth,window.innerHeight)<620 };

  const ua = navigator.userAgent || '';
  const mobile = /Android|iPhone|iPad|iPod|HarmonyOS|Mobile/i.test(ua)
    || Math.min(window.innerWidth, window.innerHeight) < 620;

  // 读显卡型号：集显 / 软件渲染直接从低档起步
  let gpu = '';
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      gpu = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
      const lose = gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
    }
  } catch (e) { /* 拿不到就按保守处理 */ }

  const weak = /swiftshader|llvmpipe|software|basic render/i.test(gpu);
  const integrated = /intel\(r\) (hd|uhd) graphics|mali|adreno|powervr|apple a\d|videocore/i.test(gpu);

  let tier;
  const fastMobile = /adreno[^0-9]*(?:7[3-9]\d|8\d\d)|apple\s+a(?:1[6-9]|2\d)|mali[- ]?g(?:7[12]0|7[12]5)|immortalis/i.test(gpu);
  if (weak) tier = 'potato';
  else if (mobile) tier = 'medium';
  else if (integrated) tier = 'medium';
  else tier = 'high';

  return { tier, locked: false, gpu, mobile };
}

/* ---------------------------------------------------------------- 控制器 */

export function createPerf(options) {
  const apply = options.apply;            // (spec, tierName) => void，由页面提供
  const onChange = options.onChange || function () {};

  const guess = guessTier();
  const state = {
    tier: guess.tier,
    locked: !!guess.locked,
    gpu: guess.gpu || '',
    mobile: !!guess.mobile,
    fps: 0,
    avgGap: 0,
    switched: 0,
    failedUp: {}          // 升档后掉帧的档位，不再重试
  };

  const WARMUP_FRAMES = 12;               // 切换后跳过这么多帧再统计
  const WINDOW_FRAMES = 20;               // 每个统计窗口的帧数
  const DOWN_MS = 21.0;                   // 平均帧间隔超过它算掉帧（约 <48fps）
  const UP_MS = 18.0;                     // 允许稳定 60Hz 的浏览器尝试升档
  const UP_WINDOWS = 14;                   // 连续多少个窗口流畅才尝试升档
  const MAX_UPGRADES = 2;

  let warmup = WARMUP_FRAMES;
  let gaps = [];
  let last = 0;
  let slowWindows = 0;
  let fastWindows = 0;
  let upgrades = 0;
  let rafId = 0;
  let running = false;

  function idx(t) { return TIERS.indexOf(t); }

  function setTier(next, reason) {
    if (!SPEC[next] || next === state.tier) return;
    const prev = state.tier;
    state.tier = next;
    state.switched++;
    warmup = WARMUP_FRAMES;
    gaps = [];
    slowWindows = 0;
    fastWindows = 0;
    try {
      apply(SPEC[next], next, prev);
    } catch (e) {
      console.warn('[perf] apply 失败:', e);
    }
    onChange(state, reason);
  }

  function stepDown(reason) {
    const i = idx(state.tier);
    if (i >= TIERS.length - 1) return false;
    setTier(TIERS[i + 1], reason || 'down');
    return true;
  }

  function stepUp(reason) {
    const i = idx(state.tier);
    if (i <= 0) return false;
    const target = TIERS[i - 1];
    if (state.failedUp[target]) return false;
    if (upgrades >= MAX_UPGRADES) return false;
    upgrades++;
    setTier(target, reason || 'up');
    return true;
  }

  function tick(now) {
    if (!running) return;
    if (!options.externalFrames) rafId = requestAnimationFrame(tick);

    if (!last) { last = now; return; }
    const gap = now - last;
    last = now;

    // 切到后台再回来会有一记超长帧，丢掉
    if (gap > 500) { gaps = []; return; }
    if (warmup > 0) { warmup--; return; }

    gaps.push(gap);
    if (gaps.length < WINDOW_FRAMES) return;

    const avg = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    gaps = [];
    state.avgGap = avg;
    state.fps = 1000 / avg;

    if (state.locked) return;
    const stableScene = !options.canAdapt || options.canAdapt();

    if (avg > DOWN_MS) {
      fastWindows = 0;
      slowWindows++;
      if ((stableScene && slowWindows >= 2) || avg > 55 || slowWindows >= 4) {
        // 连续两个窗口掉帧 → 降档，并记住当前档升不上去
        state.failedUp[state.tier] = true;
        if (stepDown('slow')) slowWindows = 0;
        else slowWindows = 0;
      }
    } else {
      slowWindows = 0;
      if (stableScene && avg < UP_MS) {
        fastWindows++;
        if (fastWindows >= UP_WINDOWS) {
          fastWindows = 0;
          stepUp('fast');
        }
      } else {
        fastWindows = 0;
      }
    }
  }

  function start() {
    if (running) return;
    running = true;
    last = 0; gaps = []; warmup = WARMUP_FRAMES;
    if (!options.externalFrames) rafId = requestAnimationFrame(tick);
  }

  function stop() {
    running = false;
    cancelAnimationFrame(rafId);
  }

  /* 手动切换：按一次升/降一档，并锁定自动调节 */
  function cycle(dir) {
    state.locked = true;
    const i = idx(state.tier);
    const n = i + (dir || 1);
    if (n < 0 || n >= TIERS.length) return state.tier;
    setTier(TIERS[n], 'manual');
    return state.tier;
  }

  function unlock() {
    state.locked = false;
    state.failedUp = {};
    upgrades = 0; slowWindows = 0; fastWindows = 0;
    gaps = []; warmup = WARMUP_FRAMES;
  }

  // 立刻应用初始档位
  try { apply(SPEC[state.tier], state.tier, null); }
  catch (e) { console.warn('[perf] 初始 apply 失败:', e); }

  state.cycle = cycle;
  state.unlock = unlock;
  state.frame = options.externalFrames ? tick : function () {};
  state.start = start;
  state.stop = stop;
  state.setTier = function (t) { if (TIERS.includes(t)) { state.locked = true; setTier(t, 'manual'); } };
  const qualitySelect = document.getElementById('quality-select');
  if (qualitySelect) {
    qualitySelect.value = state.locked ? state.tier : 'auto';
    qualitySelect.addEventListener('change', () => {
      if (qualitySelect.value === 'auto') unlock();
      else state.setTier(qualitySelect.value);
    });
  }

  // 供诊断面板 / 测量脚本读取
  window.__QUALITY__ = state;
  return state;
}

/* ---------------------------------------------------------------- 泛光缩放
   UnrealBloomPass.setSize 会被 EffectComposer 在每次 resize 时调用。
   这里把它包一层，按 scale 缩小模糊缓冲的分辨率——模糊是泛光里最贵的环节，
   降到 1/2 尺寸即 1/4 像素量，观感几乎无差别。                          */
export function scaleBloomPass(bloomPass, scale) {
  if (!bloomPass || bloomPass.__scaled) return;
  const orig = bloomPass.setSize.bind(bloomPass);
  bloomPass.__scale = scale;
  bloomPass.__scaled = true;
  bloomPass.setSize = function (w, h) {
    const s = bloomPass.__scale;
    orig(Math.max(2, Math.round(w * s)), Math.max(2, Math.round(h * s)));
  };
}

export function setBloomScale(bloomPass, scale, w, h) {
  if (!bloomPass) return;
  bloomPass.__scale = scale;
  if (w && h) bloomPass.setSize(w, h);
}
