# 开发日志

> 这份文档记录改造过程、调参依据与踩过的坑，按时间顺序书写，
> 其中部分路径与命名是当时的历史状态（例如 `index.html` 后来从经典版改为选择页）。
> 想了解项目本身请回到 [README](../README.md)。
>
> **注意**：文中提到的「经典版 `classic.html`」与「冰雪版 `ice.html`」
> 在本分支已移除（实体网格风格与星光粒子风格不统一）。
> 相关章节保留为历史记录，不再对应当前仓库里的文件。

---


以下为改造细节与踩坑记录，供二次开发者参考。

## 一、来源溯源

| 项 | 内容 |
| --- | --- |
| 原作者 | 国内某厂 AI 产品经理（README 原话，无编程基础） |
| 生成方式 | 2025-11-29 凌晨用 **Gemini 3** 一次性生成单个 HTML 文件 |
| 原始仓库 | https://github.com/echoezy9527/christmas-tree-generated-by-gemini-3 |
| 热度 | 151 star / 44 fork（同主题里最高） |
| 许可 | Apache-2.0（原作者要求：个人学习/二创/分享可，商用或公开发布需注明出处） |

选它的理由：它就是这个梗的**源头**，不是二创。README 里作者本人交代了"代码被开源"的经过，并附了合拢态／散开态／照片放大态三张截图。

> 抖音原视频链接有登录墙，抓不到文案，但标题「手势交互圣诞树」+ 话题「#圣诞树代码」+ 画面特征（金红球体树、照片云、握拳聚合）与该仓库完全对应。

---

## 二、目录结构

```
gesture-xmas-tree/
├── site/                        ← 可直接运行的成品
│   ├── index.html               **首页 / 版本选择页（静态托管根路径默认入口）**
│   ├── classic.html             经典版：金红球体圣诞树
│   ├── ice.html                 冰雪版：冰晶圣诞树（同一套交互逻辑）
│   ├── dream.html               梦幻版 · 星夜：42000 粒子的发光杉树
│   ├── dream-gold.html          梦幻版 · 鎏金：暖金富贵
│   ├── start.bat                **统一入口：起服务并打开选择页**
│   ├── start-classic.bat        直达经典版
│   ├── start-dream.bat          直达星夜版
│   ├── start-gold.bat           直达鎏金版
│   ├── start-ice.bat            直达冰雪版
│   ├── vendor/                  **运行时要用的全部静态资源**
│   │   ├── three/build/three.module.js
│   │   ├── three/addons/        postprocessing / shaders / environments（10 个文件）
│   │   ├── mediapipe/           vision_bundle.mjs + wasm（simd / nosimd）
│   │   ├── hand_landmarker.task 手势识别模型（7.8 MB）
│   │   └── fonts/cinzel.woff2   标题字体
│   └── node_modules/            依赖原件，运行时已不读取（仅留作参考，可删）
├── gemini3/                     原始仓库下载件（未改动，留作对照）
│   ├── 圣诞树.html              初版
│   └── 圣诞树新.html            增强版（本次采用的底稿）
├── refs/                        备选方案原始压缩包（未采用）
└── tools/                       自检脚本（playwright 截图 + 控制台日志）
```

---

## 三、如何运行

**Windows 双击 `site/start.bat`**，会自动起服务并打开浏览器（http://127.0.0.1:8777/index.html）。

手动方式：

```bash
cd site
python -m http.server 8777 --bind 127.0.0.1
# 浏览器打开 http://127.0.0.1:8777/index.html
```

> ⚠️ 不能双击 `index.html` 直接打开。页面用的是 ES Module + WASM，`file://` 协议下会被 CORS 拦截，且摄像头只在 `localhost` 或 `https` 下可用。

**操作流程**：点击「开始体验 · 授权摄像头」→ 允许摄像头 → 设置页填祝福语、选照片、选 BGM（都可跳过）→ 点「开始」。

---

## 四、手势对照（按代码实际阈值整理）

| 手势 | 判定方式（代码内，掌宽归一） | 效果 |
| --- | --- | --- |
| ✊ 握拳 | 伸直手指 ≤ 1 根（且食指未伸出） | 聚合成**圣诞树** |
| 🖐 张开五指 | 伸直手指 ≥ 4 根 | 散开为**星尘漂浮** |
| 👋 移动手掌 | 散开态下，掌心坐标映射视角 | **旋转/俯仰**画面 |
| 👌 拇指+食指捏合 | 捏合比 < 0.30 且食指伸出 | **抓取一张照片放大**，张手退出 |
| ⌨️ `H` 键 | — | 隐藏/显示全部 UI，沉浸模式 |
| ⌨️ `D` 键 | — | 隐藏/显示左上角手势诊断面板 |

无摄像头时自动降级：鼠标点击照片可放大，画面不白屏。

---

## 五、我做的改造（只动了依赖，没动视觉与交互逻辑）

| 位置 | 原状 | 改后 |
| --- | --- | --- |
| importmap `three` | `cdn.jsdelivr.net/npm/three@0.160.0/...` | `./node_modules/three/...` |
| importmap `three/addons/` | 同上 CDN | `./node_modules/three/examples/jsm/` |
| importmap `@mediapipe/tasks-vision` | jsdelivr `+esm` | `./node_modules/@mediapipe/tasks-vision/vision_bundle.mjs` |
| wasm 路径 | jsdelivr `@0.10.3/wasm` | `./node_modules/@mediapipe/tasks-vision/wasm` |
| 手势模型 | `storage.googleapis.com/.../hand_landmarker.task` | `./vendor/hand_landmarker.task` |
| 标题字体 Cinzel | `fonts.googleapis.com` @import | 本地 `@font-face` + `vendor/fonts/cinzel.woff2` |
| favicon | 缺失（控制台 404） | 内联 SVG 金星 |

原因：jsdelivr 与 Google 存储在境内经常不可达，原版直接打开会白屏或卡在 "Preloading 3D Assets"。

---

## 六、已验证 / 已知情况

**已验证**（Chromium 无头 + 虚拟摄像头）：
- 页面加载 0 报错（仅手动修掉的 favicon 404）
- Three.js 场景渲染正常，粒子树、Bloom 辉光、飘雪、标题均可见
- MediaPipe 计算图启动成功（`Graph successfully started running.`），模型加载无异常
- 全部资源本地 200，无任何外网请求

**已知特性**（源自作者原话，非 bug）：
- 树的下半部分偏稀疏——作者调不好，结果成了"全网同款"的标志性外观，**未修改**
- 照片云需用户自行上传，代码里没有预置图
- BGM 需自行上传音频文件（不内置，避免版权问题）

**性能**：粒子量按屏幕尺寸自适应；集显机器建议关掉其他占位 WebGL 标签页。

---

## 七、冰雪版 `ice.html`

同一套手势逻辑与状态机，换了一整套视觉语言。访问 http://127.0.0.1:8777/ice.html 。

| 维度 | 经典版 | 冰雪版 |
| --- | --- | --- |
| 主色 | 哑光绿 + 金属金 + 圣诞红 | 霜白 + 冰蓝 + 深蓝宝石 |
| 粒子几何 | 立方体 / 球体（规整、珠宝感） | 二十面体 / 八面体（切面、霜晶感） |
| 材质 | 高金属度 Standard | Physical：clearcoat + **iridescence 虹彩**，模拟冰的薄膜干涉 |
| 背景 | 纯色 `#02040c` | Canvas 渐变夜空 `#0a2439 → #01070f`，带天然地平线 |
| 布光 | 暖金主光 + 冷蓝辅光 | 全冷调：冰蓝主光 + 深蓝轮廓光 + 近白补光 |
| 树顶 | 金色八面体 + 自发光 | 竖向拉长的冰晶 + 冷白点光源 |
| 地面 | 无 | 加色渐变形成"冰湖"雾面，边缘自然消失 |
| 雪 | 1500 粒，细 | 2600 粒，更密更快 |
| 烟花（聚合时） | 金 / 红 / 蓝拖尾 | 冰蓝 / 纯白拖尾 |
| UI | 金色描边与按钮 | 冰蓝描边 + 银白渐变按钮 |

**调校过程**（第一版踩的坑，记下来避免复现）：
1. 用 `background` 简写覆盖 `h1` 渐变 → 会把 `background-clip: text` 重置成 `border-box`，标题变成一个渐变色块。必须用 `background-image` 并重新声明 `-webkit-background-clip: text`。
2. 冰材质天生反光强，沿用原版曝光 2.2 + 光强 2400 会整棵树过曝成白团。降到 1.5 / 900，Bloom 阈值提到 0.76。
3. 实体雪堆（压扁半球）在低机位下会露出**硬边界**，像一块白盘。改用加色渐变平面，边缘自然衰减。
4. 三种冰材质初始明度太接近，树看着发灰没层次。拉开成：白霜（暗、roughness 0.62）/ 冰蓝（亮、clearcoat）/ 深蓝宝石（metalness 0.55）。

**未改动**：手势阈值、状态机、粒子分布算法、照片云逻辑、火花/烟雾系统结构，与经典版完全一致，所以手感一样。

---

## 八、修复：手势完全没反应（2026-11-26）

**症状**：打开页面、授权摄像头，点「开始」后握拳、张手都没任何反应，但画面与照片功能正常。

**根因**（原版自带 bug，非改造引入）：

```js
async function predictWebcam() {
    ...
    if (result.landmarks.length > 0) {
        if (!STATE.interactionEnabled) return;   // ← 这里直接退出函数
        ...
    }
    requestAnimationFrame(predictWebcam);        // ← 循环续帧在最后，永远执行不到
}
```

`interactionEnabled` 要等到点「开始」之后 1.8 秒才置真。而摄像头在点「授权摄像头」的瞬间就开跑了，
用户在设置页填祝福语、选照片的那十几秒里，**只要被拍到一次手（或任何被误判成手的画面），
这个 `return` 就会让 `requestAnimationFrame` 永远不再执行 —— 识别循环彻底死掉，之后点开始也救不回来。**

**修复内容**：

1. **循环结构**：`try / finally` 包裹，`requestAnimationFrame` 放在 `finally` 里，任何分支、任何异常都会续帧。
2. **GPU 回落**：部分显卡/驱动不支持 MediaPipe 的 GPU delegate，原来 `createFromOptions` 抛错后
   `handLandmarker` 一直是 `undefined`，同样表现为"完全没反应"。现在失败自动重试 CPU。
3. **判定改为掌宽归一**：原版用绝对归一化距离（0.25 / 0.40），人坐得稍远就永远达不到阈值。
   现改为"掌根→中指根"作尺度基准 + 逐指伸展判定，远近不影响结果。
4. **握拳与捏合区分**：两者拇指食指都靠得近，新增"食指指尖是否越过指根"来区分，避免握拳被误判成捏合。
5. **稳定帧去抖**：连续 6 帧（约 200ms）判定一致才切换，避免手抖导致状态乱跳。
6. **诊断面板**：左上角实时显示 摄像头状态 / 识别模型(GPU或CPU) / 是否检测到手 / 伸直手指数 / 捏合比 / 当前状态，
   按 `D` 隐藏。排查时先看这行——「检测到手：否」说明是取景或光线问题，不是代码问题。

**验证**：`tools/test-gesture.js`（9 项判定用例，含模拟手离镜头远近）与 `tools/test-loop.js`
（循环存活性回归，复现"未启用交互时看到手"的原始场景）全部通过。

---

## 九、梦幻版 `dream.html`（2026-11-29 新增）

用户对原版"抽象珠宝球"的形象不满意，要求改成参考短视频里的**密实发光杉树**。视觉层完全重写，
手势/状态机/照片云逻辑与前三节一致（同一份代码搬过来，未改动判定阈值）。

访问 http://127.0.0.1:8777/dream.html ，或双击 `site/start-dream.bat`。
调试：`?demo=1` 跳过授权与设置页直接看画面；`?demo=1&mo=scatter` 直接以散开态起手。

### 9.1 与经典版的实现差异

| 维度 | 经典版 | 梦幻版 |
| --- | --- | --- |
| 树体 | 1800 个 Mesh（立方体/球体） | **42000 个点精灵**，单个 `THREE.Points` + 自定义 ShaderMaterial |
| 形态插值 | 每个 Mesh 各自 `lerp` 位置（CPU） | 顶点着色器里 `mix(position, aPosScatter, m)`，**零 CPU 开销**，逐点 `smoothstep` 错峰 |
| 轮廓 | 圆周均匀分布 | 锥面 + 7 层"裙边"（半径逐层收窄后重置）+ 枝条下垂簇（frond） |
| 颜色 | 金/绿/红三色硬分 | 绿（deep/pine/mid/glow）为骨，暖白/金为闪，微量紫/粉点缀 |
| 顶端 | 八面体 + 自发光 | `ExtrudeGeometry` 立体五角星 + 双层光晕 + 点光源 |
| 灯带 | 无 | `CatmullRomCurve3` 螺旋 + `TubeGeometry` + 460 颗灯珠 |
| 背景 | 纯色 | Canvas 渐变夜空 + 1680 颗星 + 3 团星云 + 地面光池 |
| 后处理 | Reinhard 2.2 + Bloom(0.7/0.45) | ACES 1.03 + Bloom(0.52/0.62) + **OutputPass** |

### 9.2 调参时踩的坑（避免复现）

1. **一开始整棵树是一坨白**。加色混合下 14000 个点叠加会迅速饱和，再叠加阈值 0.06 的 Bloom 直接全白。
   正确顺序是：先定每个点的 alpha（现在 `a * 0.20`），再定 Bloom 阈值（0.52），最后才动曝光。
   **不要靠调曝光去救过曝**。
2. **"空心壳"感**。`shellF` 用 `pow(rand, 0.22)` 时几乎所有点都贴在轮廓上，只剩一层皮，看着是透明的。
   改成 `0.34 + 0.66 * pow(rand, 0.52)` 保留内部体积；同时 `t = pow(rand, 1.22)` 让底部更密（底部宽，需要更多点）。
3. **点太小等于没点**。52 距离下 1 个单位≈20px，而点只有 4px，间距 10px——远看就是线框。
   表面点尺寸提到 2.0–4.0，视觉才连成面。
4. **散开时星星和灯带留在原地**，画面出戏。它们不是粒子，必须跟着 `uMorph` 一起淡出（`solid = 1 - uMorph`）。
5. `MeshBasicMaterial` 默认 `transparent: false`，想让星淡出必须先开 `transparent: true`。
6. 星星用 `bevelEnabled: true` 且 bevel 相对星尖过大时，会挤出畸形尖角。改成无倒角的平挤出。
7. `ExtrudeGeometry` 挤出后必须 `geo.center()`，否则几何原点在形状起点，缩放/旋转会偏。

### 9.3 已知取舍

- 42000 个点精灵在集显上约 30–40fps，独显满帧。若卡，把 `CONFIG.particles.count` 降到 24000 并把尺寸提到 2.4–4.4。
- 树体是纯加色发光，不参与光照，所以看起来很"平面"。实心感靠内部体积点和 Bloom 撑起来，不是靠法线。
- 照片框仍是 `MeshStandardMaterial`，靠 `RoomEnvironment` + 两盏灯照亮，与粒子体系相互独立。

---

## 十、暖金版 `dream-gold.html`（2026-11-29）

用户要一版"暖金色富贵感"。**不是改个调色板**——金色粒子贴在冷蓝夜空上会发脏，所以
背景、星云、地面、烟花、UI 描边全部一起换成暖调。逻辑层与 `dream.html` 完全相同。

访问 http://127.0.0.1:8777/dream-gold.html ，或双击 `site/start-gold.bat`。

### 10.1 与星夜版的差异（全在视觉层）

| 维度 | 星夜 `dream.html` | 鎏金 `dream-gold.html` |
| --- | --- | --- |
| 粒子色 | 深松绿 → 松绿 → 翠绿 → 荧光绿 | 暗青铜 → 青铜 → 琥珀 → 赤金 |
| 骨架色 | 绿为主，白/金为闪 | 金为主，白热为闪，朱红点缀 |
| 夜空 | `#05070f → #03040a` 冷蓝黑 | `#0b0603 → #070402` 暖褐黑 |
| 星云 | 紫 / 青 / 酒红 | 琥珀 / 酒红 / 铜 |
| 星空 | 白 / 冰蓝 / 淡金 | 暖白 / 琥珀 / 浅铜 |
| 地面光池 | 暖金 + 紫 | 琥珀 + 铜（更浓） |
| 烟花 | 金 / 香槟 / 霞粉 / 丁香紫 | 金 / 香槟 / 霞粉 / **朱红** |
| 额外物件 | 无 | **72 颗立体挂饰**（朱红 / 赤金小球，`MeshStandard` 金属材质） |
| Bloom | 0.52 / 0.62 / 0.52 | 0.50 / 0.72 / 0.62（更浓的金色辉光） |
| 曝光 | 1.03 | 1.06 |

### 10.2 挂饰为什么要用真几何体

一开始只把粒子里的紫/粉换成朱红，想靠"红点"制造富贵感——**完全看不见**。
原因是加色混合下朱红（`0xd8352c` 在 linear 空间只有 R 通道 0.66）被周围的金色白热直接淹掉。
所以改成真正的小球 Mesh：金属材质 + `emissiveIntensity 0.35`，靠高光和深度遮挡"立"在树面上，
才能从金光里跳出来。数量从 132 降到 72、半径从 0.30–0.56 降到 0.20–0.35，
因为第一版 132 颗看起来像泡泡球池，把树的主体抢光了。

### 10.3 又踩的坑：截图忽明忽暗

给 `#fade-in` 改成 CSS `animation` 自动淡出后，`?demo=1` 分支里原先那行
`fade-in.classList.add('gone')` 被我一起删掉了。结果无头截图有时正好拍在动画中途，
整张图偏暗——**一度误以为是配色调崩了**。demo 模式下必须立刻加 `.gone`，别依赖动画时序。

**教训**：以后截图偏暗/偏亮，先怀疑遮罩和动画时序，别急着改光照参数。

---

## 十一、统一入口 `gallery.html`

### 11.1 为什么是"数据驱动"而不是写死四张卡

需求是「统一入口 + 以后加新配色时首页依次新增」。所以卡片**不是手写四个 `<a>`**，
而是由一个 `THEMES` 数组渲染出来：

```js
const THEMES = [
    { id, name, sub, file, accent, glow, pal: [深骨架, 中色, 亮色, 高光, 点缀] },
    ...
];
```

加一个新版本 = 往数组里加一个对象 + 放一个对应 html，**不用动 HTML 结构、不用动 bat、不用动 serve.ps1**。
卡片里那棵小树的 SVG 也是按 `pal` 现画的，所以新配色的预览图自动就跟主题一致，不会出现"预览图和实际不符"。

小树的随机点用 `mulberry32` 做了**固定种子**，否则每次刷新星点位置都变，看着像在闪屏。

### 11.2 路由

- `serve.ps1` 里 `/` 的重写目标从 `/index.html` 改成 `/gallery.html`。
- `start.bat` 现在打开 `http://127.0.0.1:8777/`（选择页），原来的经典版直达改名 `start-classic.bat`。
- 四个树页面左下角都加了「← 换个版本」，回 `gallery.html`。

### 11.3 顺手修掉的两个原有问题

1. **`H` 键其实一直没实现**。README/使用说明从第一版就写着「H 隐藏全部 UI」，但代码里只有 `D`。
   四个页面各补了一段独立脚本，用 `visibility` 切换 `#ui-layer / #diag / #webcam-wrapper / #back-menu`。
   用 `visibility` 而不是 `display`，是因为 `#diag` 的 `display` 每帧被 `updateDiag()` 改写，会打架。
2. **左上角有个空的小方框**。没有摄像头或拒绝授权时 `predictWebcam()` 不跑，
   `updateDiag()` 永远不会被调用，`#diag` 就留一个只有 padding 和描边的空盒子。
   加了一行 `#diag:empty{display:none;}` 解决，四个页面都加了。

---

## 十二、改成可发布的静态站点

需求变成「做成网站，发布后通过网址访问」。为此做了三处结构性调整。

### 12.1 入口对调（关键，容易漏）

静态托管在根路径默认找 `index.html`。原来 `index.html` 是经典版那棵树，
直接部署会**一进来就是一棵树，看不到选择页**。所以：

- `gallery.html` → 重命名为 `index.html`（选择页成为首页）
- 原 `index.html` → 重命名为 `classic.html`
- 选择页 THEMES 里经典版的 `file` 改成 `classic.html`
- 四个树页面的「← 换个版本」从 `gallery.html` 改成 `./`
  （用相对目录，部署在 `/xxx/` 这种子路径下也能正确回首页）
- `serve.ps1` 的 `/` 重写回 `/index.html`，`start-classic.bat` 指向 `classic.html`

### 12.2 移动端适配

三件事，缺一个手机上就难看：

1. **取景**：原版相机固定 `z = 50`，竖屏时横向视野被压窄，树左右会被裁掉。
   新增 `fitCamera()`，按 `fov` 和当前宽高比算出"高度装得下"和"宽度装得下"两个距离取大值：

   ```js
   const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
   camera.position.z = Math.max(50, (H/2)/Math.tan(vFov/2), (W/2)/Math.tan(hFov/2));
   ```

   桌面端 aspect≈1.78 时算出来小于 50，所以 `max` 会保住 50，不影响原有构图。
   四个页面（含原版 classic / ice）都加了。

2. **性能**：手机跑不动 42000 个加色点精灵。加 `IS_MOBILE` 判定
   （UA 命中或短边 < 620），粒子降到 20000、像素比上限 2 → 1.6，
   鎏金版挂饰 72 → 46 且略缩小。**挂饰必须跟着粒子一起减**，
   否则粒子稀了挂饰显得特别大，第一版就踩了这个。

3. **排版**：`100vh` 在移动浏览器会被地址栏吃掉一块，改成 `100vh` + `100dvh` 双写兜底；
   标题加 `word-break`，窄屏降字号和字距；设置面板加 `max-height: 86dvh; overflow-y: auto`，
   避免键盘弹出时「开始」按钮被顶出可视区；选择页在窄屏从 2 列改单列横向卡片（树在左、名字在右）。

### 12.3 排查时的一个假象

用 `--window-size=390,844` 截手机图，看到标题被裁、卡片超出屏幕，一度以为布局溢出。
实际是 **Chrome 窗口有最小宽度（约 500px）**，传入 390 被钳制，页面按 500 布局后截图只裁了左边 390。
正确做法是写个 390px 的 `<iframe>` 探针去量 `scrollWidth`，量出来是 375，**根本没有溢出**。
以后验手机布局别信 `--window-size`，要么用 iframe 探针，要么用真实设备模拟。

### 12.4 部署要点

- 纯静态，无后端；根目录指向 `site/`
- **必须整目录上传**，`node_modules/` 与 `vendor/` 不能少（three.js、wasm、手势模型、字体都在里面）
- 摄像头需要 https；http 下自动降级为鼠标/触屏
- 约 50MB，主要来自手势模型 7.8MB + three.js 1.3MB + mediapipe wasm

---

## 十三、脱离 `node_modules`（发布前的必要重构）

发布工具按惯例**上传时会排除 `node_modules/`**（把它当作依赖目录）。
而这个站点原来正是从 `node_modules` 里读 three.js 和 mediapipe 的——
照原样发布，线上必然 404、白屏。所以把运行时真正需要的文件搬进了 `vendor/`：

```
vendor/three/build/three.module.js
vendor/three/addons/postprocessing/  EffectComposer, RenderPass, UnrealBloomPass,
                                     OutputPass, Pass, MaskPass, ShaderPass
vendor/three/addons/shaders/         CopyShader, LuminosityHighPassShader, OutputShader
vendor/three/addons/environments/    RoomEnvironment
vendor/mediapipe/                    vision_bundle.mjs + wasm/{simd,nosimd}
```

只拷了**依赖闭包里真正用到的 10 个 addon 文件**，没有整个 `examples/jsm`（那是 6MB+）。
依赖闭包是顺着 `import` 一条条查出来的，有两个容易漏的点：

- `EffectComposer` 的 `ShaderPass` 来自 `postprocessing/ShaderPass.js`，**不是** `shaders/`。
- `OutputPass` 依赖 `shaders/OutputShader.js`，`UnrealBloomPass` 依赖 `LuminosityHighPassShader.js`。

对应改了 4 个树页面的 importmap 与 `FilesetResolver.forVisionTasks` 路径。
`node_modules` 保留在原处但已无任何引用，可以随时删除（约 39MB）。

**体积**：vendor 共 27MB，其中 mediapipe wasm 17MB（simd 8.3 + nosimd 8.2）。
wasm 只在用户点击「授权摄像头」后才加载，不影响首屏；保留 nosimd 是为了老设备兜底。

---

## 十四、iOS 微信打开只有黑屏（2026-12-01）

**现象**：iOS 用户在微信内置浏览器打开，标题、按钮、返回链接都正常，
但三维画面一片黑；右下角那个摄像头预览框是个空的圆角矩形。

**判断依据**：界面来自普通 `<script>`，三维画面与摄像头取帧都来自 `type="module"`。
空掉的摄像头框说明 `getUserMedia` 成功了（否则该框 opacity 为 0 不会显示），
但没有任何一帧被画上去 —— 所以**模块脚本压根没执行**，而不是 WebGL 画不出来。

**根因**：`importmap` 需要 Safari 16.4+（2023 年 3 月）。微信 iOS 用的是系统 WKWebView，
跟随系统 WebKit 版本。低于 16.4 的机器不认 importmap，于是
`import * as THREE from 'three'` 里的裸说明符 `three` 无法解析，
整个模块加载失败，`window.startThreeEngine` 从未被定义。

**修法（彻底去掉 importmap）**：

1. 四个页面的 `<script type="importmap">` 全部删除，模块导入改为相对路径；
2. addon 内部的 `} from 'three';` 也改成 `} from '../../core/three.module.js';`
   （共 8 个文件）—— 否则父页面改好了，addon 自己仍会解析失败；
3. MediaPipe 由静态导入改为 `initMediaPipeModule` 内的动态 `await import(...)`，
   手势库挂了不影响观赏；
4. `startThreeEngine` 包 try/catch，异常时显示可读错误而不是白屏；
5. 加了一个 8 秒看门狗：若 `window.startThreeEngine` 始终未出现，
   提示"系统或微信版本过旧，建议用 Safari 或升级"。

**为什么不用降级 three**：r160 仍保留 WebGL1 回退
（`contextNames = [ 'webgl2', 'webgl', 'experimental-webgl' ]`），
老系统能自动降级；本项目自定义着色器也刻意写成 GLSL ES 1.00 风格
（`attribute` / `varying` / `gl_FragColor`），WebGL1 下同样可编译。

**教训**：`importmap` 看起来很现代，但它的兼容性边界（iOS 16.4）比
ES Module 本身（iOS 11）窄得多。面向国内移动端、尤其是微信/QQ 内置浏览器时，
宁可用相对路径，不要用裸说明符。
