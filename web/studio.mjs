import { Output, exportWave } from './audio.mjs'
import { painter } from './canvas.mjs'

const canvas = document.querySelector('canvas')
const message = document.querySelector('#startup')
const project = document.querySelector('#project')
const ctx = canvas.getContext('2d', { alpha: false })

async function compile(name) {
  const response = await fetch(new URL('./build/' + name + '.wasm', import.meta.url))
  if (!response.ok) throw new Error(name + '.wasm · HTTP ' + response.status)
  return WebAssembly.compile(await response.arrayBuffer())
}

function download(data, name, type) {
  const url = URL.createObjectURL(new Blob([data], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}

async function start() {
  const [module, audio] = await Promise.all([compile('studio'), compile('engine')])
  const ui = new WebAssembly.Instance(module, { paint: painter(ctx, () => ui.memory.buffer) }).exports
  ui.Start()
  const read = ui.Read
  const words = index => new Int32Array(ui.memory.buffer, read(index), read(1))
  const slots = new Map()
  const taps = new Map()
  let w, h, compact, revision = -1, last = 0, dirty = true
  const output = new Output(audio, (meters, rate) => {
    new Float32Array(ui.memory.buffer, read(3), read(4)).set(meters)
    ui.Meter(rate)
    dirty = true
  }, error => {
    console.error(error)
    ui.Result(6)
    flush()
  })

  const draw = () => {
    const now = performance.now()
    if (compact) {
      const r = canvas.getBoundingClientRect()
      ui.Viewport(Math.max(0, -r.top * h / r.height), Math.min(h, window.innerHeight * h / r.height))
    }
    ui.Frame(Math.min(0.1, (now - last) / 1000))
    last = now
    canvas.style.cursor = ['default', 'pointer', 'crosshair', 'ns-resize', 'ew-resize'][read(8)]
    dirty = false
  }
  function frame() {
    if (dirty || read(16)) draw()
    requestAnimationFrame(frame)
  }
  function resize() {
    const width = document.documentElement.clientWidth
    const height = window.innerHeight
    compact = width < 900 || width / height < 1.13
    document.body.classList.toggle('compact', compact)
    let scale
    if (compact) {
      w = 448
      h = 1336
      scale = Math.min(width / w, 1.6)
    } else {
      scale = Math.min(width / 1264, height / 808, Math.max(1, width / 1590, height / 980))
      w = Math.min(1720, width / scale)
      h = Math.min(1070, height / scale)
    }
    const ratio = Math.min(3, window.devicePixelRatio || 1)
    canvas.style.width = w * scale + 'px'
    canvas.style.height = h * scale + 'px'
    canvas.width = Math.round(w * scale * ratio)
    canvas.height = Math.round(h * scale * ratio)
    ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0)
    ctx.lineCap = 'round'
    ui.Resize(w, h, +compact)
    draw()
  }
  function flush() {
    if (revision !== read(5)) {
      output.sync(words(0))
      revision = read(5)
    }
    const list = new Int32Array(ui.memory.buffer, read(6), read(7) * 4)
    ui.Clear()
    for (let i = 0; i < list.length; i += 4) {
      const op = list[i]
      if (op === 11) {
        project.value = ''
        project.click()
      } else if (op === 12) {
        download(words(2), 'Lin-Synth.synth', 'application/octet-stream')
        ui.Result(1)
      } else if (op === 13) {
        exportWave(audio, words(0), list[i + 2]).then(wave => {
          download(wave, 'Lin-Synth.wav', 'audio/wav')
          ui.Result(3)
        }).catch(error => {
          console.error(error)
          ui.Result(5)
        })
      } else output.command(Array.from(list.subarray(i, i + 4)))
    }
    dirty = true
  }

  async function load(file) {
    if (!file) return
    try {
      if (file.size !== read(1) * 4) throw new Error('size')
      const content = await file.arrayBuffer()
      words(2).set(new Int32Array(content))
      ui.Load()
    } catch {
      ui.Result(4)
    }
    flush()
    draw()
  }
  project.onchange = () => load(project.files[0])
  window.addEventListener('dragover', e => {
    e.preventDefault()
    document.body.classList.add('drop')
  })
  window.addEventListener('dragleave', () => document.body.classList.remove('drop'))
  window.addEventListener('drop', e => {
    e.preventDefault()
    document.body.classList.remove('drop')
    if (!read(9) || confirm('打开新工程会替换未保存的编辑，继续吗？')) load(e.dataTransfer.files[0])
  })
  window.addEventListener('beforeunload', e => {
    if (read(9)) {
      e.preventDefault()
      e.returnValue = ''
    }
  })
  const point = e => {
    const r = canvas.getBoundingClientRect()
    return [(e.clientX - r.left) * w / r.width, (e.clientY - r.top) * h / r.height]
  }
  function pointer(event, kind) {
    if (kind === 1) {
      if (event.button !== 0 && event.button !== 2) return
      let slot = 0
      while (Array.from(slots.values()).includes(slot)) slot++
      if (slot >= 16) return
      slots.set(event.pointerId, slot)
      if (event.pointerType === 'touch' && !ui.Continuous(...point(event))) {
        taps.set(event.pointerId, point(event))
      }
      canvas.setPointerCapture(event.pointerId)
      canvas.focus({ preventScroll: true })
    }
    const slot = slots.get(event.pointerId)
    if (slot === undefined && (kind !== 0 || slots.size || event.pointerType === 'touch')) return
    const start = taps.get(event.pointerId)
    if (start) {
      if (kind < 2) return
      taps.delete(event.pointerId)
      const end = point(event)
      if (kind === 2 && Math.hypot(start[0] - end[0], start[1] - end[1]) < 14) {
        ui.Pointer(1, slot, ...start, 0)
      }
    }
    ui.Pointer(kind, slot ?? 0, ...point(event), +(event.button === 2))
    if (kind >= 2) slots.delete(event.pointerId)
    flush()
    if (kind !== 0) draw()
  }
  canvas.onpointerdown = e => pointer(e, 1)
  canvas.onpointermove = e => pointer(e, 0)
  canvas.onpointerup = e => pointer(e, 2)
  canvas.onpointercancel = e => pointer(e, 3)
  canvas.onlostpointercapture = e => { if (slots.has(e.pointerId)) pointer(e, 3) }
  canvas.onpointerleave = e => { if (!slots.size) pointer(e, 0) }
  canvas.oncontextmenu = e => e.preventDefault()
  canvas.addEventListener('wheel', e => {
    if (e.ctrlKey || e.metaKey) return
    if (ui.Wheel(...point(e), e.deltaY < 0 ? 1 : -1)) {
      e.preventDefault()
      flush()
    }
  }, { passive: false })
  function key(e, down) {
    if (e.altKey || e.isComposing) return
    if (e.repeat && down) {
      if (e.code === 'Space') e.preventDefault()
      return
    }
    const code = e.code.startsWith('Key') ? e.code.charCodeAt(3) : e.keyCode
    if (ui.Key(code, +down, +(e.ctrlKey || e.metaKey), +e.shiftKey)) {
      e.preventDefault()
      flush()
      draw()
    }
  }
  window.addEventListener('keydown', e => key(e, true))
  window.addEventListener('keyup', e => key(e, false))
  window.addEventListener('blur', () => {
    slots.clear()
    taps.clear()
    ui.Blur()
    flush()
  })
  window.addEventListener('resize', resize)
  window.addEventListener('scroll', () => { dirty = true }, { passive: true })
  resize()
  flush()
  message.hidden = true
  requestAnimationFrame(frame)
}

start().catch(error => {
  message.textContent = '加载失败，请通过 HTTPS 或本地预览服务器打开。' + error.message
  console.error(error)
})
