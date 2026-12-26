# Orca 旋律扒谱 · v3 独立 Cloud 原型
解压后在 orca-v3 目录运行 `python3 -m http.server 4173 --bind 127.0.0.1`，使用近期 Chromium 打开 http://127.0.0.1:4173/ 。纯静态，已包含本地模型和打包好的 Web Worker。使用 HTTP 服务，无需安装 npm 依赖。
点击试用音阶练习，或导入自己的短 WAV。点击卷帘或简谱中的音符，修改 MIDI 音高和秒数后应用。原音和回放均从进度条位置开始，停止回零。循环使用指定秒数。导出整个编辑结果。刷新或换文件会丢失编辑。

## v3 手动配器
新导入默认钢琴。点选卷帘中的一个音，从下拉框选合成预设，点击「替换选中音」或「叠加到选中音」，也可「应用到全谱」覆盖已有配器。停止后从头回放。恢复识别结果会清空编辑与配器。getNotes() 的可选 parts 字符串数组缺省为 ["piano"]。刷新不保存。未实现音轨分离、乐器分类、鼓点检测或自动编曲。

|合成音色|parts|MIDI 通道（从 1 起）|Program Change（从 0 起）|
|---|---|---|---|
|钢琴|piano|1|0|
|尼龙吉他|guitar|2|24|
|弦乐|strings|3|48|
|指弹贝斯|bass|4|33|
|三角波|triangle|5|80，外部近似方波主奏|
|底鼓 / 军鼓 / 闭镲|kick / snare / hat|10|0，键 36 / 38 / 42|

旋律预设保留音高，贝斯不自动降低八度。打击乐按原音起点触发选定鼓件。MIDI 同通道同键同刻合并，重击截断前音。MusicXML 保留原始音高及编辑结果，不写配器和叠层。外部 MIDI 播放器音色受其音源影响。合成预设使用谐波、音量包络及噪声，无乐器录音。没有引入第三方采样、SF2 解码器、付费 API 或专有插件。TimGM6mb 未打包也不需要下载。原有 Apache-2.0 引擎与模型和依赖声明保留。项目自编代码未另行授予公开分发许可。

test.py 还会逐一检查八种选择的输出频谱差异、停止静音、MIDI 通道、程序号和音符事件，验证三音四层回放及 MIDI。仅用合成练习，未做音色拟真度听评。

## 复音试用
勾选复音导入再选择授权的本地短文件，或点击试用三和弦，也可载入后切换复音并点「重新识谱」。开关仅影响下次导入或重新识谱。复音按 22050 Hz 单声道（超过 10 秒时按 8 秒步长加两侧 1 秒重叠切块并复用同一 Worker）送入 Spotify Basic Pitch 1.0.1 官方 npm 包所附模型，TensorFlow.js 3.21.0 CPU 本地推理。推理可能慢于音频时长。所有复音标记待复核，confidence 表示模型帧平均激活值，并非正确概率。使用模型 onset 和 frame 阈值 0.45 和 0.28、minFrames 5，启用 melodiaTrick 补提取，不从曲名推断。可能误报、漏音。敏感场景请逐音校对。

复音允许不同音高重叠。简谱按起点列出卡片，精确重叠看卷帘。MusicXML 按可用时间贪心分配 voice 并用 backup 回到小节起点，编辑后声部编号可能变化。MIDI 0 按时序合并开关事件，同刻先关后开。未分离乐器，配器仅由用户手动指定。无法区分两件乐器的同高音，弱音可能被强音掩盖，鼓、混响、泛音可能误触发。尚无真实录音或复杂混音验证。

## MBP 集成建议（未访问原仓库）
将 index.html、engine.js、app.js、instruments.js、poly.js、worker.js、model/ 和许可文件放到同源子目录，使用 iframe 隔离样式和音频上下文。等待 load 事件，在宿主已验证素材来源后传入原始单声道 Float32 PCM（±1，8–96 kHz）。仅允许用户提供的本地文件或自己录制的演奏，来源标记由宿主负责核验。不要连接系统音频、流媒体、歌曲名或外部检索。示例：
```js
const api = frame.contentWindow.OrcaScore
await api.loadPCM(audioBuffer.getChannelData(0),audioBuffer.sampleRate,'user-file','本地片段') // 或 own-recording
const notes = api.getNotes() // 快照，保存时重新取
api.stop() // 切换宿主播放、卸载前调用
```
暂停宿主播放避免重音。notes 按起点排序，start/end 为相对秒，pitch 为 MIDI 整数，confidence 是平均 1−YIN 差异值，单声部 count 为帧数，edited 标记人工修改。置信度不等同准确率。第五个参数传 true 开启复音，例如 await api.loadPCM(pcm,44100,"user-file","和弦",true)。同源策略需允许 worker 和模型请求。无工程写回或宿主时钟同步。

## 已知边界
多声道导入等增益下混为单声道，32 MB 文件上限，解码后单声部与复音均限制最长 60 秒。单声部主线程分析可能短暂卡顿。升级版 YIN（4 阶 Butterworth 高通滤波、两档阈值、1–2 帧缺口插值、5 帧中值滤波、±0.6 半音迟滞、同音谷底重起音切分），约 65–1350 Hz，10 ms 步长，至少保留 4 个有效帧，短暂失去音高且仍有声音时会合并同音。和弦、鼓、极轻微连奏、大幅颤音和复杂混音仍可能漏检或误判。无曲名识别。Web Audio 合成。自动估算固定 BPM 并提示弱起/变速，节拍不明确时暂用 120 BPM；支持 ÷2/×2、±10ms 网格微调、对齐首音、单声部短滑音合并（可撤销）以及实时置信度过滤滑块。支持 IndexedDB 本地草稿恢复、导出原音 WAV、覆盖前确认弹窗，以及削波/复音/分轨自动诊断引导。录音时支持低/中/高频三段电平与可选双麦克风独立电平采集。调整回放速度会改变原音音高，循环按动画帧重启可能有间隙，后台标签页会暂停重启。简谱为音级加拍数，省略极短间隙。MIDI 0 和 MusicXML 4.0 使用每拍 480 ticks，忽略尾部静音。XML 按校正后的拍号和强拍位置划分小节，支持跨小节延音。可手动选择量化网格。尚未验证目标制谱软件兼容性。

## 测试
Python 3.11+，执行 `python3 -m pip install playwright`，若 PATH 无 chromium 则执行 `python3 -m playwright install chromium`。再运行 `python3 test.py`。测试自动启动临时本地服务，生成静音、孤立纯音 WAV 和内置音阶，不使用任何歌曲。Cloud Chromium 实测通过音阶、静音、文件选择、A4/C5 时间误差小于 40 ms、编辑删除恢复、两模式循环进度、MIDI 文件头与音符及 XML 解析。未人工听测或验证真实录音。

## 复音验收与可选重建
同一 test.py 还从文件选择器载入 44.1 kHz 单声道合成 WAV，0.2–1.4 秒同时奏响 C4 E4 G4。Cloud Chromium 检出 3/3，无额外音。起点均为 0.19737 秒，终点分别为 1.35837、1.38159、1.40481 秒。Web Audio AnalyserNode 在原音和合成源上测到三个频率，未做扬声器听测。下载 MIDI 后检查音符开关 tick 和最大并发 3，解析 MusicXML 验证 3 声部、2 次 backup、音名、起点与时长。可用 SHOT=preview.png python3 test.py 生成截图。单个和弦结果不能推算一般识别率。

开发时可使用 Node 22+ 执行以下命令。运行原型无需这些步骤。
```sh
npm ci
npx --no-install esbuild worker-source.js --bundle --minify --outfile=worker.js --legal-comments=eof
cp -R node_modules/@spotify/basic-pitch/model/. model/
```
官方包内模型原样保留，推理库与 TensorFlow.js 经 esbuild 合并压缩。见 LICENSE-basic-pitch 和 THIRD-PARTY.txt。开发依赖不随源码分发，仅包含锁文件和运行所需的打包产物。

### Sound Studio 回放集成（MBP）
可选 FluidR3 GM 真实采样（MIT）与原 Web Audio 合成模式。SpessaSynth Worklet 本地播放，使用相同的 MIDI 通道/乐器映射。音源路径、许可和安装见仓库根部 README。
