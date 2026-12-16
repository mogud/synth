import { Engine } from './engine.mjs'

class SynthProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super()
    this.engine = new Engine(options.processorOptions.module, sampleRate)
    this.meter = new Float32Array(this.engine.meters.length)
    this.until = 0
    this.sentIdle = true
    this.port.onmessage = ({ data }) => {
      if (data instanceof Int32Array) this.engine.apply(data)
      else if (data instanceof Float32Array) this.meter = data
      else this.engine.api.Command(...data)
    }
    this.port.postMessage('ready')
  }

  process(_, outputs) {
    const e = this.engine
    const left = outputs[0][0]
    const right = outputs[0][1]
    const count = left.length
    e.api.Render(count)
    for (let i = 0; i < count; ++i) {
      left[i] = e.left[i]
      right[i] = e.right[i]
    }
    const silent = e.meters[78] === 1
    if (silent && this.sentIdle) return true
    this.until -= count
    if (this.until <= 0 && this.meter) {
      this.until = sampleRate / 45
      this.sentIdle = silent
      this.meter.set(e.meters)
      this.port.postMessage(this.meter, [this.meter.buffer])
      this.meter = null
    }
    return true
  }
}

registerProcessor('lin-synth', SynthProcessor)
