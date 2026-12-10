# 一树星光 · 手势交互圣诞树

对着摄像头握拳，一棵圣诞树在掌心里聚拢；张开手，它散成漫天星尘。

纯前端 · 零构建 · 断网可跑 · 手机电脑自适应 · **画质按设备自动调节**

> 本仓库在 [wangxj26/starlit-christmas-tree](https://github.com/wangxj26/starlit-christmas-tree)
> 基础上二次开发，遵循 Apache License 2.0。改动详见 [NOTICE](NOTICE)，
> 核心是新增了自适应画质系统、「极夜蓝」配色与螺旋灯带树形。

![版本选择页](预览-选择页.png)

## 在线体验

- [打开一树星光 · 手势交互圣诞树](https://liranstudio.github.io/starlit-christmas-tree/)

网站通过 GitHub Pages 提供 HTTPS 访问，无需下载安装。首次使用手势识别时请允许摄像头权限；也可直接使用鼠标或触屏操作。

部署方式：在仓库 Settings → Pages 中选择 Deploy from a branch，分支 `main`，目录 `/(root)`，保存后等待部署成功。根目录入口会跳转到 `site/`，所有网页和依赖保留原目录。若更改 GitHub 用户名，请同步更新上述在线地址。

## 三套配色

| 版本 | 文件 | 特点 |
| --- | --- | --- |
| 极夜蓝 | `site/polar.html` | 深蓝银白。冷色星空与靛蓝挂饰（本分支新增） |
| 鎏金 | `site/dream-gold.html` | 暖金富贵。42000 颗金色光点 + 72 颗会反光的立体挂饰 |
| 星夜 | `site/dream.html` | 冷绿星光。深蓝夜空、星云与蓝紫微光 |

![鎏金版](预览-暖金版.png)

## 画质自适应

原版在集显、高分屏或手机上会明显掉帧。本分支加了 `site/perf.js`：
页面自己测帧率，卡了就自动降一档，流畅了再试着升回去。

| 档位 | 粒子 | 像素比上限 | 泛光 | 手势识别 |
| --- | --- | --- | --- | --- |
| ultra | 100% | 2.0 | 全分辨率 | 30 次/秒 |
| high | 70% | 1.5 | 1/2 尺寸 | 20 次/秒 |
| medium | 48% | 1.25 | 1/2 尺寸 | 15 次/秒 |
| low | 30% | 1.0 | 1/3 尺寸 | 12 次/秒 |
| potato | 16% | 0.75 | 关闭 | 8 次/秒 |

起始档位按显卡型号猜（集显 / 软件渲染直接从低档起步），之后完全由实测帧率决定。
升档失败过的档位不会重试，避免在临界点来回抖动。

**实测对比**（1600×900，SwiftShader 软件渲染，即最不利情况）：

| 页面 | 原版 | 本分支 |
| --- | --- | --- |
| 鎏金 | 2.7 fps | 39.4 fps |
| 星夜 | 2.8 fps | 37.2 fps |

独立显卡上保持 ultra 最高画质，帧率不受影响。

**手动控制**：按 `Q` 降一档、`Shift+Q` 升一档（会锁定自动调节）；
网址加 `?q=high` 可直接指定档位。诊断面板（`D` 键）会显示当前档位与实时帧率。

## 快速开始

**Windows**：双击 `site/start.bat`，浏览器会自动打开版本选择页。

**其他系统 / 手动启动**：

```bash
cd site
python -m http.server 8777
```

然后访问 <http://127.0.0.1:8777>。

> 不能直接双击 HTML 打开。页面使用 ES Module 与 WASM，`file://` 协议下会被浏览器
> 拦截，摄像头也只在 `localhost` 或 `https` 下可用。误开的话页面会给出提示。

首次进入需要授权摄像头。你也可以在设置页填写祝福语、上传照片和背景音乐（都可跳过）。

## 手势加载优化

模型与 MediaPipe 引擎在请求摄像头权限时并行准备，优先复用浏览器缓存。移动设备默认使用 CPU 手势识别以减少 GPU 兼容问题；桌面优先 GPU，失败后切换 CPU。诊断面板会显示加载阶段，网络失败可点击重试，初始化超时可重新进入 CPU 模式。也可通过 `?hand=cpu` 或 `?hand=gpu` 手动指定首选模式。

首次在线访问仍需下载约 17 MB 的识别资源，实际速度取决于网络与设备。无手势模型时仍可使用鼠标或触屏。

## 手势操作

| 手势 | 效果 |
| --- | --- |
| ✊ 握拳 | 粒子聚合成圣诞树 |
| 🖐 张开五指 | 散开成星尘 |
| 👋 移动手掌 | 散开状态下旋转 / 俯仰视角 |
| 👌 拇指食指捏合 | 抓取一张照片放大，张手退出 |
| `H` | 隐藏 / 显示全部界面 |
| `D` | 显示 / 隐藏手势诊断面板（含画质档位与实时帧率） |
| `Q` / `Shift+Q` | 手动降 / 升一档画质 |

没有摄像头、或拒绝授权时自动降级为鼠标 / 触屏：点树散开、点照片放大、再点还原。

如果手势不灵敏，多半是取景问题：手抬到胸口高度、距镜头 40~70cm、掌心正对摄像头，
光线别太暗。按 `D` 可以看到实时识别状态。

## 加一套自己的配色

`site/index.html` 里有一个 `THEMES` 数组，首页卡片由它渲染。加一套新配色只要两步：

1. 复制一个现有页面（例如 `dream-gold.html`），改动里面的粒子色板、夜空色与光晕参数；
2. 在 `THEMES` 数组里加一条：

```js
{
    id: 'red',
    name: '中国红',
    sub: '朱红 · 金边',
    file: 'dream-red.html',
    accent: '#ff6b6b',
    glow: 'rgba(255, 107, 107, 0.2)',
    pal: ['#2a0a0a', '#8a1f1f', '#d84a3a', '#ffb08a', '#fff8f0', '#ffd966']
}
```

刷新首页就能看到新卡片，编号自动顺延。`pal` 是卡片上那棵小树图标的配色，
跟主题走，不需要另外画图。

## 目录结构

```
gesture-xmas-tree/
├── site/                       可直接运行的成品
│   ├── index.html              首页 / 版本选择页（含个人简介区块）
│   ├── perf.js                 自适应画质模块（本分支新增）
│   ├── polar.html              极夜蓝（本分支新增）
│   ├── dream-gold.html         鎏金
│   ├── dream.html              星夜
│   ├── start.bat               一键启动（Windows）
│   ├── serve.ps1               本地静态服务，只用 Windows 自带 PowerShell
│   └── vendor/                 全部运行时资源（three.js、MediaPipe、模型、字体）
├── docs/DEVELOPMENT.md         开发日志：调参依据与踩坑记录
├── 使用说明.txt                 给收包人的简版说明
├── LICENSE                     Apache-2.0
└── NOTICE                      上游归属与二次开发说明
```

## 改主页内容

首页的个人简介、标题、链接都集中在 `site/index.html` 里的 `PROFILE` 对象，
改那一个地方即可，不用碰 HTML 结构：

```js
const PROFILE = {
    title: '',            // 主页大标题，留空用默认
    intro: '',            // 简介文字，留空显示占位提示
    label: '关于',         // 简介上方的小标签
    links: []             // [{ label: 'GitHub', url: 'https://github.com/...' }]
};
```

## 技术实现

- **渲染**：three.js r160，42000 个点精灵合并为单个 `THREE.Points`。
  聚拢 / 散开的形态插值放在顶点着色器里完成（`mix` + 逐点 `smoothstep` 错峰），
  每帧 CPU 不做任何粒子运算。
- **手势**：MediaPipe Tasks Vision 手部关键点。判定以掌宽为尺度基准做归一化，
  手离镜头远近不影响识别；GPU delegate 失败时自动回退到 CPU。
- **无构建**：没有打包器、不需要 npm install。three.js 与 MediaPipe 的原文件直接放进
  `vendor/`，由浏览器通过 importmap 加载，断网也能运行。
- **移动端**：按屏幕宽高比自动调整相机距离，粒子数 42000 → 20000，像素比降到 1.6。
- **螺旋灯带**（本分支新增）：三条光带绕树盘旋而上，把树形勾出来。它与粒子云共用同一个
  `uMorph`，所以握拳聚合、张手散开时灯带跟着一起动；画质降档截断粒子时也不会被切掉。
- **自适应画质**（本分支新增）：`site/perf.js` 统计实际帧间隔，掉帧时降档、
  流畅时尝试升档；通过 `setDrawRange` 截断粒子、缩放泛光缓冲、调整像素比实现，
  切换档位不需要重建几何体。
- **关闭无用的抗锯齿**：场景渲染在后处理离屏缓冲上，画布 MSAA 只作用在最终
  全屏四边形上，对画面没有贡献却占用显存与带宽。

## 浏览器要求

需要支持 importmap 与 WebGL2 的现代浏览器：Chrome / Edge 89+、Firefox 108+、
Safari 16.4+。手机同样可用，但多数手机浏览器不允许网页直接调用摄像头，
会自动降级为触屏操作。

## 许可与致谢

[Apache License 2.0](LICENSE)。

形状语言与交互逻辑源自
[christmas-tree-generated-by-gemini-3](https://github.com/echoezy9527/christmas-tree-generated-by-gemini-3)，
原作者用 Gemini 3 生成；其后由
[wangxj26/starlit-christmas-tree](https://github.com/wangxj26/starlit-christmas-tree)
做了依赖本地化、视觉重写与交互修复。本仓库在此基础上新增了自适应画质、
「极夜蓝」配色、螺旋灯带树形与个人主页改造，完整改动链路见 [NOTICE](NOTICE)。

第三方组件：three.js（MIT）、@mediapipe/tasks-vision（Apache-2.0）、
Cinzel 字体（SIL Open Font License 1.1）。
