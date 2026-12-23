# 隔空唤影 · PhotoProject

手势唤醒影像的交互相册。三个场景共用图库：画 Z 让雨滴凝聚成照片，画圆让雪花停驻，擦开雾玻璃显现影像。也支持鼠标交互。照片上传后保存在浏览器 IndexedDB。

## 运行
需要 Python 3、Bash 和 curl。首次下载 Three.js 和 MediaPipe 依赖，随后可离线访问。

```bash
bash tools/fetch-vendor.sh
python3 tools/serve.py 8800
```

打开 http://localhost:8800。摄像头需要浏览器授权，在 localhost 或 HTTPS 下可用。

## 场景与图库
- RainZSummon：雨滴、闪电、慢动作和照片揭示。
- SnowZSummon：程序化冰晶、雪景和照片揭示。
- FogGlass：雾玻璃与触摸感应。
- 可在首页上传自己的照片，或将公开示例置于 `img/` 后运行 `node tools/build-manifest.js`。

公开版附带程序生成的示例风景和合成雨声、风声、雷声。原始私人照片与第三方素材没有随库分发。

## 依赖
[Three.js](https://github.com/mrdoob/three.js/tree/r160)（MIT）、[MediaPipe Tasks Vision](https://github.com/google-ai-edge/mediapipe)（Apache-2.0）；手部模型由 [MediaPipe 模型仓库](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker/index) 提供。第三方文件由安装脚本从上游取得，遵循各自许可。
