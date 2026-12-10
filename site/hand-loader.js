// Shared hand tracking loader; all assets remain local to the project.
const ASSET_TIMEOUT = 60000;
const GPU_TIMEOUT = 20000;
const CPU_TIMEOUT = 45000;
let assetsPromise = null;
let stage = '正在准备手势资源…';
let listener = null;

function report(message) {
    stage = message;
    if (listener) listener(message);
}

function deadline(promise, ms, label, reload = false) {
    let timer, expired = false;
    const result = Promise.resolve(promise).then(value => {
        if (expired) {
            // A late MediaPipe instance must not leak its graph or GPU resources.
            if (value && typeof value.close === 'function') {
                try { value.close(); } catch (_) {}
            }
            return;
        }
        return value;
    });
    return Promise.race([result, new Promise((_, reject) => {
        timer = setTimeout(() => {
            expired = true;
            const error = new Error(label + '超时');
            error.reload = reload;
            reject(error);
        }, ms);
    })]).finally(() => clearTimeout(timer));
}

async function fetchAsset(path) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ASSET_TIMEOUT);
    try {
        const response = await fetch(path, { signal: controller.signal, cache: 'force-cache' });
        if (!response.ok) throw new Error('HTTP ' + response.status + ': ' + path.split('/').pop());
        const bytes = await response.arrayBuffer();
        if (!bytes.byteLength) throw new Error('资源为空: ' + path.split('/').pop());
        return bytes;
    } catch (error) {
        if (error.name === 'AbortError') throw new Error('资源下载超时，请检查网络后重试');
        throw error;
    } finally {
        clearTimeout(timer);
    }
}

export function prepareHandAssets() {
    if (assetsPromise) return assetsPromise;
    report('并行下载模型和识别引擎…');
    // Independent model and library requests begin together, even while permission is pending.
    const model = fetchAsset('./vendor/hand_landmarker.task');
    const engine = deadline(import('./vendor/mediapipe/vision_bundle.mjs'),
        ASSET_TIMEOUT, '识别库加载', true).catch(error => {
        error.reload = true;
        throw error;
    }).then(async MP => {
        const vision = await MP.FilesetResolver.forVisionTasks('./vendor/mediapipe/wasm');
        // Warm only the SIMD/non-SIMD variant chosen by MediaPipe, not both.
        // The runtime subsequently reads these same URLs from the browser HTTP cache when available.
        await Promise.all([fetchAsset(vision.wasmLoaderPath), fetchAsset(vision.wasmBinaryPath)]);
        return { MP, vision };
    });
    assetsPromise = Promise.all([model, engine]).then(([buffer, { MP, vision }]) => {
        report('资源已下载，准备初始化…');
        return { MP, vision, buffer };
    }).catch(error => {
        assetsPromise = null;
        throw error;
    });
    return assetsPromise;
}

function preferCPU() {
    const mode = new URLSearchParams(location.search).get('hand');
    if (mode === 'cpu') return true;
    if (mode === 'gpu') return false;
    return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ||
        (navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4);
}

export async function createHandTracker(onProgress) {
    listener = onProgress;
    if (listener) listener(stage);
    try {
        const { MP, vision, buffer } = await prepareHandAssets();
        const make = (delegate, timeout) => {
            report('正在初始化 ' + delegate + '…');
            return deadline(MP.HandLandmarker.createFromOptions(vision, {
                baseOptions: { modelAssetBuffer: new Uint8Array(buffer), delegate },
                runningMode: 'VIDEO', numHands: 1
            }), timeout, delegate + ' 初始化', true);
        };
        if (!preferCPU()) {
            try {
                return { tracker: await make('GPU', GPU_TIMEOUT), delegate: 'GPU' };
            } catch (error) {
                // MediaPipe uses global WASM loader state. Do not overlap a timed-out
                // initialization with another instance; use a fresh page for CPU recovery.
                if (error.reload) throw error;
                console.warn('GPU delegate failed; retry with CPU', error);
                report('GPU 不可用，切换 CPU…');
            }
        }
        return { tracker: await make('CPU', CPU_TIMEOUT), delegate: 'CPU' };
    } finally {
        listener = null;
    }
}
