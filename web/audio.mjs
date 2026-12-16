// AudioContext 必须从用户手势启动。加载期间按原顺序保存按键与松键，首音不会丢。
export class Output {
  constructor(module, onMeter, onError) {
    this.module = module
    this.onMeter = onMeter
    this.onError = onError
    this.pending = []
  }

  sync(song) {
    this.song = song
    this.node?.port.postMessage(song)
  }

  command(args) {
    const sound = args[0] === 2 || args[0] === 5 || args[0] === 8
    if (!this.context && sound) {
      this.open().catch(error => this.fail(error))
    }
    if (sound && this.context?.state === 'suspended') this.context.resume().catch(error => this.fail(error))
    if (this.node) this.node.port.postMessage(args)
    else if (this.context) this.pending.push(args)
  }

  async open() {
    const ctx = this.context = new AudioContext({ latencyHint: 'interactive' })
    if (!ctx.audioWorklet) throw new Error('需要 HTTPS 或 localhost 下的 AudioWorklet')
    await Promise.all([ctx.resume(), ctx.audioWorklet.addModule(new URL('./worklet.mjs', import.meta.url))])
    if (ctx !== this.context) return
    const node = this.node = new AudioWorkletNode(ctx, 'lin-synth', {
      numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2],
      processorOptions: { module: this.module }
    })
    node.onprocessorerror = () => this.fail(new Error('音频线程启动失败'))
    node.port.onmessage = ({ data }) => {
      if (!(data instanceof Float32Array)) return
      this.onMeter(data, ctx.sampleRate)
      node.port.postMessage(data, [data.buffer])
    }
    node.port.postMessage(this.song)
    for (const op of this.pending) node.port.postMessage(op)
    this.pending.length = 0
    node.connect(ctx.destination)
  }

  fail(error) {
    this.node?.disconnect()
    this.context?.close().catch(() => {})
    this.node = this.context = null
    this.pending.length = 0
    this.onError(error)
  }
}

export function exportWave(module, song, repeats) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./bounce.mjs', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }) => {
      worker.terminate()
      if (data.error) reject(new Error(data.error))
      else resolve(data.wave)
    }
    worker.onerror = event => {
      worker.terminate()
      reject(new Error(event.message))
    }
    worker.postMessage({ module, song, repeats })
  })
}
