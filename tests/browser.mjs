// 可选端到端验收。启动静态站点后执行 node tests/browser.mjs [URL]。
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { existsSync, readFileSync } from 'node:fs'

const require = createRequire(new URL('../.lin/qa/package.json', import.meta.url))
const { chromium } = require('playwright-core')
const executablePath = process.env.CHROME || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'
].find(existsSync)
const url = process.argv[2] || 'http://127.0.0.1:4176/'
const local = ['127.0.0.1', 'localhost'].includes(new URL(url).hostname)
const browser = await chromium.launch({ executablePath, headless: true })
const errors = []
const shots = process.env.SHOTS
const screenshot = async (p, name) => {
  if (shots) await p.screenshot({ path: shots + '/' + name + '.png', animations: 'disabled' })
}

function listen(page) {
  // 公网验收还包含 DNS、跨区链路、TLS 和多个全新浏览器上下文的冷加载。
  page.setDefaultTimeout(local ? 15000 : 60000)
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('response', r => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()) })
}

import { execFileSync } from 'node:child_process'
import { Engine } from '../web/engine.mjs'

async function checkServer() {
  if (!local) return
  for (const path of ['build/engine.wasm', 'build/studio.wasm', 'worklet.mjs']) {
    const address = new URL(path, url)
    const expected = readFileSync(new URL('../web/' + path, import.meta.url))
    const head = await fetch(address, { method: 'HEAD' })
    assert.equal(head.status, 200)
    assert.equal(head.headers.get('content-length'), String(expected.length))
    assert.equal((await head.arrayBuffer()).byteLength, 0)
    const get = await fetch(address)
    assert.equal(get.headers.get('content-length'), head.headers.get('content-length'))
    assert.deepEqual(Buffer.from(await get.arrayBuffer()), expected)
  }
  console.log('✓ 本地预览的 HEAD 长度、空响应体和 GET 逐字节校验')
}

// 从 WASM 读取绘制时注册的命中矩形，所有编辑均通过实际鼠标、键盘或触摸输入完成。
async function ready(page) {
  listen(page)
  await page.addInitScript(() => {
    const original = WebAssembly.Instance
    WebAssembly.Instance = new Proxy(original, {
      construct(type, args) {
        const instance = new type(...args)
        if (instance.exports.Frame) window.ui = instance.exports
        return instance
      }
    })
  })
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await page.locator('#startup').waitFor({ state: 'hidden' })
}

const read = (p, id) => p.evaluate(i => ui.Read(i), id)
const get = (p, index) => p.evaluate(i => new Int32Array(ui.memory.buffer, ui.Read(0), ui.Read(1))[i], index)

async function point(p, id, arg = 0, fx = 0.5, fy = 0.5) {
  return p.evaluate(([id, arg, fx, fy]) => {
    const r = document.querySelector('canvas').getBoundingClientRect()
    const mobile = document.body.classList.contains('compact')
    const scale = mobile ? r.width / 448 : r.width / 1440
    for (let i = 0; i < ui.Read(18); ++i) {
      if (ui.Region(i, 0) === id && ui.Region(i, 1) === arg) {
        return [
          r.left + (ui.Region(i, 2) + fx * ui.Region(i, 4)) * scale,
          r.top + (ui.Region(i, 3) + fy * ui.Region(i, 5)) * scale
        ]
      }
    }
    throw Error('Missing control ' + id + '/' + arg + ' on tab ' + ui.Read(15))
  }, [id, arg, fx, fy])
}

async function click(p, ...args) {
  const [x, y] = await point(p, ...args)
  await p.mouse.click(x, y)
}

async function drag(p, a, b) {
  await p.mouse.move(...a)
  await p.mouse.down()
  await p.mouse.move(...b, { steps: 7 })
  await p.mouse.up()
}

async function download(p, id, path) {
  const wait = p.waitForEvent('download')
  await click(p, id)
  const item = await wait
  await item.saveAs(path)
  return readFileSync(path)
}

async function load(p, content) {
  const chooser = p.waitForEvent('filechooser')
  const dirty = await read(p, 9)
  await click(p, 7)
  if (dirty) await click(p, 7)
  await (await chooser).setFiles({ name: '乐曲.synth', mimeType: 'application/octet-stream', buffer: content })
}

async function desktop() {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await ready(p)
  assert.equal(await get(p, 4), 104)
  const bytes = await p.evaluate(() => ui.memory.buffer.byteLength)
  await screenshot(p, 'desktop')
  await click(p, 1)
  await p.waitForFunction(() => ui.Read(11) && ui.Read(12) >= 2 &&
    new Float32Array(ui.memory.buffer, ui.Read(3), ui.Read(4))[2] > 0.02)
  assert.equal(await read(p, 10), 1)
  await screenshot(p, 'play')
  await p.keyboard.press('Escape')
  await p.keyboard.down('a')
  await p.keyboard.down('d')
  await p.keyboard.down('g')
  await p.waitForFunction(() => {
    const meters = new Float32Array(ui.memory.buffer, ui.Read(3), ui.Read(4))
    return [60, 64, 67].every(key => meters[key - 24] > 0)
  })
  await screenshot(p, 'chord')
  for (const key of ['a', 'd', 'g']) await p.keyboard.up(key)
  await p.waitForFunction(() => new Float32Array(ui.memory.buffer, ui.Read(3), ui.Read(4))[36] === 0)
  console.log('✓ AudioWorklet 实时播放、三键和弦、音符释放')

  await click(p, 13, 2)
  assert.equal(await get(p, 12), 2)
  await click(p, 14, 3)
  await click(p, 15, 6)
  await click(p, 16, 7)
  assert.equal(await get(p, 14), 7)
  await drag(p, await point(p, 31, 15, 0.20), await point(p, 31, 15, 0.74))
  assert.ok(await get(p, 15) > 68)
  await p.keyboard.press('Control+z')
  assert.equal(await get(p, 15), 21)
  await p.keyboard.press('Control+y')
  assert.ok(await get(p, 15) > 68)
  await screenshot(p, 'designer')
  await click(p, 11, 1)
  assert.equal(await get(p, 26), 1)
  await click(p, 11, 1)
  await click(p, 12, 0)
  assert.equal(await get(p, 11), 1)
  await click(p, 12, 0)

  await click(p, 14, 0)
  const noteAddr = 72 + 44 * 64
  const pos = step => point(p, 34, 0, (step + 0.5) / 32, 0.5 / 17)
  await drag(p, await pos(1), await pos(4))
  assert.equal((await get(p, noteAddr + 1)) & 255, 4)
  await p.mouse.click(...await pos(3), { button: 'right' })
  assert.equal(await get(p, noteAddr + 1), 0)
  await click(p, 4)
  assert.equal((await get(p, noteAddr + 1)) & 255, 4)
  await click(p, 14, 1)
  const drum = 72 + 3 * 60 * 64 + 1
  assert.equal(await get(p, drum), 0)
  await click(p, 35, 0, 1.5 / 32, 0.125)
  assert.ok(await get(p, drum) > 0)
  await screenshot(p, 'drums')
  await click(p, 14, 2)
  await click(p, 36, 0)
  await click(p, 23)
  await click(p, 36, 1)
  await click(p, 24)
  assert.equal(await get(p, noteAddr + 17), await get(p, noteAddr + 1))
  await screenshot(p, 'arrange')
  await click(p, 8, 6)
  await click(p, 19, 2)
  assert.equal(await get(p, 6), 2)
  console.log('✓ 振荡器与混合、撤销重做、混音、卷帘、鼓机、编曲和循环范围')

  const path = '.lin/tmp/browser.synth'
  const project = await download(p, 6, path)
  assert.equal(project.readUInt32LE(0), 0x4e59534c)
  assert.equal(await read(p, 9), 0)
  await click(p, 8, 1)
  await click(p, 9, 3)
  assert.equal(await get(p, 7), 3)
  await p.keyboard.press('r')
  await p.keyboard.down('a')
  await p.waitForFunction(() => ui.Read(12) >= 3)
  await p.keyboard.up('a')
  assert.ok(((await get(p, 72 + 24 * 64)) & 255) >= 3)
  await p.keyboard.press('1')
  await p.keyboard.press('Escape')
  assert.equal(await read(p, 19), 0)
  assert.ok(await p.evaluate(() => {
    const words = new Int32Array(ui.memory.buffer, ui.Read(0), ui.Read(1))
    return words.slice(72 + 24 * 64, 72 + 25 * 64).some(Boolean) && words.slice(72 + 180 * 64).some(Boolean)
  }))
  await load(p, project)
  await p.waitForFunction(() => ui.Read(16) === 2)
  assert.equal(await get(p, 6), 2)
  const damaged = Buffer.from(project)
  damaged[300] ^= 1
  await load(p, damaged)
  await p.waitForFunction(() => ui.Read(16) === 4)
  assert.equal(await get(p, noteAddr + 17), project.readInt32LE((noteAddr + 17) * 4))
  await click(p, 8, 2)
  await screenshot(p, 'export')
  const result = await download(p, 26, '.lin/tmp/browser.wav')
  const engine = new Engine(new WebAssembly.Module(readFileSync('web/build/engine.wasm')), 48000)
  engine.apply(new Int32Array(Uint8Array.from(project).buffer))
  assert.ok(result.equals(Buffer.from(engine.bounce(1))))
  if (process.platform === 'win32' && existsSync('.lin/bin/LinSynth.exe')) {
    execFileSync('.lin/bin/LinSynth.exe', ['--render', path, '.lin/tmp/互通.wav'])
    assert.ok(result.equals(readFileSync('.lin/tmp/互通.wav')))
    execFileSync('.lin/bin/LinSynth.exe', ['--example', '.lin/tmp/原生.synth'])
    const native = readFileSync('.lin/tmp/原生.synth')
    await load(p, native)
    await p.waitForFunction(() => ui.Read(16) === 2)
    assert.ok((await download(p, 6, '.lin/tmp/往返.synth')).equals(native))
    console.log('✓ Web 编辑的工程在 Windows 渲染完全一致，Windows 工程在浏览器往返逐字节一致')
  }
  assert.equal(await p.evaluate(() => ui.memory.buffer.byteLength), bytes)
  await p.close()
  console.log('✓ 录入、保存、重新打开、损坏文件拦截与 WAV 导出')
}

async function mobile() {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  await ready(p)
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await screenshot(p, 'mobile')
  await p.touchscreen.tap(...await point(p, 1))
  await p.waitForFunction(() => ui.Read(11) && ui.Read(12) >= 1)
  await p.touchscreen.tap(...await point(p, 2))
  await p.touchscreen.tap(...await point(p, 13, 2))
  assert.equal(await get(p, 12), 2)
  await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await p.touchscreen.tap(...await point(p, 14, 3))
  assert.equal(await read(p, 15), 3)
  await p.touchscreen.tap(...await point(p, 15, 5))
  await p.touchscreen.tap(...await point(p, 16, 3))
  assert.equal(await get(p, 13), 3)
  await screenshot(p, 'mobile-design')
  await p.close()
  console.log('✓ 竖屏触控播放、换音色、滚动与振荡器选择')
}

try {
  await checkServer()
  await desktop()
  await mobile()
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  if (errors.length) console.error(errors)
}
