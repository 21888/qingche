# 轻扯

基于 Three.js r174 的交互式织物模拟。入口为 `index.html` 和 `src/main.js`，通过 Vite 开发和构建。

## 界面预览

![轻扯主界面，模型穿着百褶短裙与墨黑 20 D 丝袜，右腿旁标有捏住并拖动的操作提示](docs/screenshots/overview.jpg)

![材质搭配面板选中黑色细网格，放大的模型展示了网纹效果](docs/screenshots/materials.jpg)

## 摄像头手势

点击右上角「手势模式」并允许使用摄像头。张开拇指和食指，把画面中的手套移到丝袜上，再捏合两指抓住织物。保持捏合向侧面拉动：轻拉后松手，织物会回弹；继续拉到张力上限，织物会撕开。

![手势模式下，右上角的手部预览显示关节追踪线，场景中的手套正将丝袜向右拉起](docs/screenshots/gesture-pull.jpg)

*图中使用测试手部画面作为摄像头输入。右上角的追踪线、捏合提示和织物拉伸效果均由应用实时生成。*

手套移动过快或过慢时，可在设置中调节手势移动速度，默认值为 80%。

摄像头需要 HTTPS 或 localhost。识别使用 MediaPipe Hand Landmarker，模型、WASM 和 Worker 均随静态产物分发，只在开启手势时加载。视频帧在浏览器本地处理，关闭手势或切到后台会释放摄像头。

[手部模型来源（float16 v1）](https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task) · [MediaPipe 许可证](public/mediapipe-LICENSE.txt)

## 本地开发

使用 Node.js 22.12 或更高版本，在本目录执行

```sh
npm ci
npm run dev
```

打开终端显示的本地地址，根路径 `/` 即为互动页面。修改源码后，开发服务会自动更新页面。

## 构建与预览

```sh
npm run build
npm run preview
```

`dist/` 是可独立托管的静态站点。将其中的内容部署到HTTPS 域名根目录，即可从 `/` 直接访问轻扯。如果托管在子目录，例如 `/qingche/`，使用 `npm run build -- --base=/qingche/`。

## 代码与素材

| 位置 | 内容 |
| --- | --- |
| `src/main.js` | 初始化界面，驱动固定步长的物理模拟和逐帧渲染 |
| `src/model/`、`src/scene/` | 人物与衣物几何、渲染器、手套和阴影 |
| `src/materials/` | 织物纹理生成、材质参数与 GLSL 着色器 |
| `src/simulation/` | 裙摆垂坠、丝袜拉伸、碰撞、撕裂与破口恢复 |
| `src/interaction/` | 射线拾取、相机、鼠标、触控、键盘和摄像头手势 |
| `src/ui/`、`src/styles.css` | 材质面板、视窗工具、状态反馈和样式 |
| `src/audio/`、`src/assets/` | 音频播放逻辑、录音和皮肤纹理 |
| `public/` | 浏览器标签页和手机主屏幕图标 |

背景音乐《夜雾》是一段 48 秒循环的原创氛围电子配乐。原曲位于 `src/assets/audio/night-mist.mp3`，页面播放的 `night-mist-background.mp3` 已降低 32 dB。页面打开时会尝试播放。如果浏览器限制有声自动播放，首次点击画面即可启动音乐。扳手菜单中可以暂停或继续。五个 WAV 文件分别保存织物摩擦、回弹和撕裂录音，每个文件含三个音效变体。

## 致谢

本项目的创作灵感来自 [Sakura Rabbit 樱花兔](https://x.com/Sakura_Rabbiter)，前端样式参考了 [@liyue_ai](https://x.com/liyue_ai) 的作品。
