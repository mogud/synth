# Lin Synth

用 [Lin](https://github.com/mogud/lin) 编写的合成器和四轨音乐工作站。Windows 原生程序与浏览器 AudioWorklet 共用 [Lin 音频内核](src/audio)。三个原创循环和空白工程均可离线渲染，不需要声卡或采样包。

```powershell
just setup
just test-audio
./.lin/bin/render.exe 0 demo.wav
```

可用 `just soundcheck` 静默检测 Windows 音频缓冲队列。开发中遇到的问题见 [Lin 问题记录](docs/lin-issues.md)。
