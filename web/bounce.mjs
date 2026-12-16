import { Engine } from './engine.mjs'

self.onmessage = ({ data }) => {
  try {
    const synth = new Engine(data.module, 48000)
    synth.apply(data.song)
    const wave = synth.bounce(data.repeats)
    self.postMessage({ wave }, [wave])
  } catch (error) {
    self.postMessage({ error: String(error) })
  }
}
