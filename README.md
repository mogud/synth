# Lin Synth

用 [Lin](https://github.com/mogud/lin) 编写的实时合成器与四轨音乐工作站。在浏览器里写一段旋律，保存成 `.synth`，就能在 Windows 上继续改编、演奏和导出。两个版本共用音频内核、编辑器和界面代码。

**[在线演奏](https://mogud.github.io/synth/)**　·　**[下载 Windows x64 便携版](https://github.com/mogud/synth/releases/download/v0.1.0/LinSynth-0.1.0-windows-x64.zip)**　·　[试听《暮色电台》](https://github.com/mogud/synth/releases/download/v0.1.0/LinSynth-Radio.wav)　·　[Lin 问题记录](docs/lin-issues.md)

![Lin Synth 在 Windows 上播放暮色电台，四轨混音器、波形和频谱、双振荡器音色库、钢琴卷帘与演奏键盘](docs/studio.png)

## 一分钟写出第一个循环

1. 打开[网页版](https://mogud.github.io/synth/)或解压后双击 `LinSynth.exe`。按空格播放《暮色电台》，点左上角曲名还能选择《霓虹脉冲》《云层之间》或空白工程。
2. 选中主旋律，换成「暖弦乐」。到「音色设计」页混合两种波形，拉长起音和释放，拖动明亮度和回声听变化。
3. 到「钢琴卷帘」页，在空白处向右拖动画音符。拖动音符可移动，拖右端可调整时值，右键擦除。滚轮查看其他音高。
4. 在「鼓机」页点击或横向涂绘鼓点。切到「编曲」页拖动交换小节，也可复制、粘贴片段。缩短循环长度会保留后面的小节。
5. 保存 `.synth` 留作下次编辑，或导出 WAV 给别人听。导出使用当前混音，可选 1、2、4 次循环，尾部保留两秒余音。

## 演奏和快捷键

| 操作 | 按键 |
| --- | --- |
| 播放、暂停、停止归零 | 空格切换播放，Esc 停止，Home 回到开头 |
| 连续二十个半音 | `A W S E D F T G Y H U J K O L P ; ' [ ]`，按住 Shift 加重力度 |
| 切换演奏八度 | Z 降低，X 升高，三条旋律轨分别记忆 |
| 底鼓、军鼓、踩镲、打击 | 数字 1、2、3、4 |
| 录入到音序器 | R 开始或结束，按下与松开都量化到十六分音符 |
| 撤销、重做 | Ctrl + Z、Ctrl + Y，可回退 64 次编辑 |
| 打开、保存、导出 | Ctrl + O、Ctrl + S、Ctrl + E |
| 查看帮助 | ? |

手机可用触摸键盘。Windows 程序是独立原生 EXE，无需安装 Lin、浏览器或额外音频插件。Web 版需要支持 WebAssembly 和 AudioWorklet 的现代浏览器，首次点击播放或琴键后启动声音。工程处理和音频渲染都在本机完成，请在关闭前手动保存。

## 共用一套 Lin 内核

| 目录 | 职责 |
| --- | --- |
| [src/audio](src/audio) | 32 声部、双振荡器、ADSR、状态变量低通滤波器、合成鼓、立体声延迟、采样时钟、PCM 和 WAV |
| [src/model](src/model) | 音色、三个原创示例、四轨音符表、工程编解码和校验 |
| [src/studio](src/studio) | 录入、指针和键盘操作、历史快照、1024 点 FFT 与示波器 |
| [src/view](src/view) 与 [src/graphics](src/graphics) | 共用控件和命中区域，分别使用 Direct2D / DirectWrite 和 Canvas 2D 绘制 |
| [src/windows](src/windows) | Win32 消息循环、原生文件对话框、事件驱动的 waveOut 缓冲队列、后台导出和 WIC 预览 |
| [src/web.lin](src/web.lin)、[src/worklet](src/worklet) 与 [web](web) | 浏览器和音频线程的 WASM 入口，JavaScript 连接输入、画布、文件、AudioWorklet 和 Worker |

Windows 直接把 [Render](src/audio/mixer.lin) 编译进 PE64。浏览器在 AudioWorklet 中运行同一函数的 WASM 版本。实时渲染路径由 `@NoGC` 约束，按采样数推进音序，保留步进余数，设备每次请求的缓冲块大小不会改变拍点。波形和鼓声均由代码实时合成。

Web 构建生成 `web/build/studio.wasm` 和 `web/build/engine.wasm`。前者运行编辑器，后者用于实时合成和离线导出。两个生成文件都由 `just web` 重建。仓库里的 HTML、CSS、MJS 和图标是手写的平台适配文件。

**当前范围**　每个工程有三条复音乐器轨和一条含四种鼓声的鼓轨。4/4 拍，1 至 4 小节，60 至 180 BPM，每小节 16 步，音高范围 C2 至 B6。工程 v1 使用固定长度的小端数据和 Adler-32 校验。打开前还会检查参数、时值和重叠音符。录入跨过循环末尾的长音会拆成两段。录入保存音符和力度，不录制麦克风。

WAV 统一为 48 kHz、16 位立体声。浏览器实时播放跟随设备采样率。两端的离线导出都会创建独立快照，实时播放和后续编辑不会改变正在导出的内容。

## 从源码运行

需要 [just](https://github.com/casey/just)。在仓库根目录执行 `just setup`，下载并校验 Lin 0.10.0 官方 SDK，安装在本工程的 `.lin/` 下。若已在 PATH 中安装对应版本的 Lin，可直接构建。

```sh
just setup
just serve
```

本地浏览器访问 [127.0.0.1:4176](http://127.0.0.1:4176/)。AudioWorklet 需要 HTTPS 或回环地址，请通过服务器打开。开发预览无需 Node.js。

```powershell
just build        # .lin/bin/LinSynth.exe
just run          # 在 Windows 上启动
just preview      # 在 .lin/tmp/studio.png 生成原生界面预览
just package      # 验证并生成带图标与版本信息的 Windows 便携包
```

Windows 版还可以直接打开工程或在无声卡环境下离线导出。

```powershell
./.lin/bin/LinSynth.exe --example demo.synth
./.lin/bin/LinSynth.exe --render demo.synth demo.wav
```

## 怎样验证两个版本的声音

`just verify` 需要 Node.js 24 或更高版本。它在原生和 WASI 上运行 Lin 测试，构建 Windows 和 Web 目标，并用 [tests/parity.test.mjs](tests/parity.test.mjs) 对比四个工程。测试分别使用 22.05、44.1 和 48 kHz，要求相同工程和采样率的原生与 WASM WAV 完全相同，还会比较实时 128 帧渲染与离线渲染的对应采样。

在 Windows 上，`just soundcheck` 静默检查真实设备的缓冲回收，`just soak` 在后台导出时反复切换页面、回收资源并验证音频线程。两者都不调整系统音量。

运行 `just serve` 后，可在第二个终端启动 [浏览器验收](tests/browser.mjs)。需要安装 Chrome 或通过环境变量 `CHROME` 指定 Chrome / Edge 可执行文件路径。

```sh
npm install --prefix .lin/qa --ignore-scripts --no-audit --no-fund playwright-core@1.66.0
just browser
```

Windows 上先运行 `just build`，浏览器测试还会把编辑后的工程交给原生 EXE，逐字节比较 WAV，并验证原生工程的 Web 往返。GitHub Actions 在 Linux 和 Windows 上执行构建与测试，两项成功后发布 Pages。
