# Sound Studio

一台本地运行的中文声音工作台。打开 [工作台](http://127.0.0.1:3210)，点击播放，试着输入「更空灵一点，低频轻一点」，再发「再一点」。拖动左下角的光点、调整混音滑杆或用 ⌘Z / Ctrl+Z 撤销，操作使用同一份参数记录。

![桌面工作台](screenshots/desktop.png)

[播放和对话](screenshots/playing.png) · [移动布局](screenshots/mobile.png)

## 启动

在仓库目录用 Node.js 22.14+ 启动。基础工作台没有运行时 npm 依赖，不需要密钥。

```sh
npm start
```

需要本机生成音乐时，在另一个终端启动 Apple Silicon 版 MRT2。

```sh
npm run mrt
```

首次启动需要联网、Git、uv 和 Python 3.12。脚本使用项目下的虚拟环境和缓存，模型权重约 1 GB。启动后刷新页面，或点击作品名下的音源菜单，选择 MRT2 Small。网页和模型分别只监听 127.0.0.1 的 3210 和 8048 端口。前台运行时各按 Ctrl+C 停止。未启动模型时页面直接使用本地合成器。

## 声音与交互

| 音源 | 实际控制 |
| --- | --- |
| MRT2 Small | [Magenta 上游](https://github.com/magenta/self-hosted-lyria-rt-alternative/tree/19ac8a6606773c6a3af460b42d46b4f3981bf5da) 的 MLX 服务。四角权重对应氛围、电子、爵士和律动的原创风格描述。拖动时每 160 ms 最多更新一次。音乐生成与播放缓冲会使风格变化稍有延迟。 |
| 本地合成器 | Web Audio 实时合成和弦、旋律、低音和节拍。拖动改变音色、音符密度与鼓组。点击 BPM 可调节 55–160 的速度。 |
| 本地音频 | 导入浏览器能解码、大小不超过 150 MB 的音频，循环播放。音频只在浏览器处理。导入后仅开放混音控制。 |

- 三种音源都支持低频、中频、高频、空间和音量。精确 BPM 仅适用于合成器。MRT2 接受却忽略 BPM，所以未向其发送速度指令。
- 画面从输出总线读取音量与频谱。指针移动会弯曲波面，暂停时保留环境动画。风格面板也可用方向键操作。
- 对话可试「高频 -3 dB，空间调到 60%」「更温暖」「再多一点」「撤销」。本地规则只识别有限关键词。对话改变当前参数，播放需主动点击或发送「播放」。
- 点击「录制」开始，点击停止、暂停或「导出」结束。下载 48 kHz、16-bit 双声道 WAV，内含实时混音调整。单次约 10 分钟上限。切换音源会结束录制。只保留本页最近一次录音，刷新前请下载。
- 上游默认单路 GPU 流。遇到占用或断线时，关闭其他播放页再重试，或切回本地合成器。重启播放会新建生成上下文。

## 可选云端对话

复制 `.env.example` 为 `.env`，仅填写需要的服务端密钥，重启 `npm start`。打开「声音对话」旁的模型菜单切换。云端调用可能产生费用。

| 模型 | 密钥 | 接口 |
| --- | --- | --- |
| [GPT-6.3 Astra](https://developers.openai.com/api/docs/models/gpt-6.3-astra) | `OPENAI_API_KEY` | OpenAI Responses · `gpt-6.3-astra` |
| [Gemini Helium](https://aistudio.google.com/docs/text-generation) | `GEMINI_API_KEY` | Gemini Interactions · `gemini-helium` · Api-Revision 2026-05-20 |

只有选中云端模型后才发送本条指令和当前参数，设置 `store: false`。本地文件、录音和 API 密钥不会随页面返回。模型只负责生成参数，服务端按允许字段、整数范围和音源能力校验。超时、非法输出或等待期间发生手调时不会覆盖声音。页面不持久化作品或对话。

## 验证

```sh
npm ci
npm test
# 另开终端保持 npm start 运行。如需完整实测，先启动 MRT2，确保没有占用的播放页。
npm run check:browser
```

浏览器测试需要本机 Google Chrome，使用 Playwright Core 检查响应式布局、触屏、连续对话、撤销重做、WebSocket 权重变化、输出电平、暂停恢复、WAV 导出与回读，以及 80 Hz 测试信号的实际 EQ 响应。测试重新生成截图，临时音频仅放在忽略的 `.local/` 中。无 MRT2 时只测试合成器和文件路径。

本机已实测 Apple GPU / MLX 0.32.1、MRT2 Small、Web Audio 和 Chrome 移动尺寸模拟。无云端密钥，两个对话适配器只用本地响应样本做契约测试。未接入旧版托管 Lyria，也未部署到云端。

## 来源

[Magenta RealTime 2 权重](https://huggingface.co/google/magenta-realtime-2) 由 Google 发布，CC BY 4.0。上游服务器 Apache 2.0。脚本只下载到本地，不随仓库分发权重。图标来自 Lucide，许可见 [LUCIDE-LICENSE](LUCIDE-LICENSE)。实时合成器、风格提示和视觉程序在本项目中编写。

## 听音识谱（本地）

从顶部「听音识谱」进入。无需联网、密钥或系统音频权限。可自行导入本地文件，也可使用主工作台中用户导入的音频或工作台录音，按所选秒数截取；不录制其他应用或流媒体。单声部 60 秒、复音 10 秒。校对音符、手动配器和原音/回放，导出 MIDI 或 MusicXML。复音使用 Basic Pitch，所有结果待复核；没有自动乐器识别、分轨或鼓点识别。钢琴、尼龙吉他、弦乐、贝斯、三角波及三件鼓使用轻量程序合成，不是真实采样。详细许可及限制见 web/score/README.md。原录音不会上传。
