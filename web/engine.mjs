// Lin WASM 的内存视图。工作线程和离线导出只负责转交快照、设备缓冲与文件。
export class Engine {
  constructor(module, rate) {
    const api = this.api = new WebAssembly.Instance(module).exports
    const address = api.Init(rate)
    if (!address) throw new Error('不支持的采样率 ' + rate)
    const heap = api.memory.buffer
    this.song = new Int32Array(heap, address, api.Info(0))
    const size = api.Info(2)
    this.left = new Float32Array(heap, api.Info(1), size)
    this.right = new Float32Array(heap, api.Info(1) + size * 4, size)
    this.meters = new Float32Array(heap, api.Info(3), api.Info(4))
  }

  apply(words) {
    if (!(words instanceof Int32Array) || words.length !== this.song.length) {
      throw new Error('工程大小不匹配')
    }
    this.song.set(words)
    this.api.Configure()
  }

  bounce(repeats) {
    const bytes = this.api.WaveBytes(repeats)
    const data = this.api.Bounce(repeats)
    if (!data || !bytes) throw new Error('无效的导出长度')
    // 渲染时内存可以扩展，必须在 Bounce 之后重新取得 buffer。
    return this.api.memory.buffer.slice(data, data + bytes)
  }
}
