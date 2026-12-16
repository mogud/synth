// 以端到端 PCM 为判据。原生 CLI、WASM 离线渲染、AudioWorklet 常用分块分别执行。
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { Engine } from '../web/engine.mjs'

const module = new WebAssembly.Module(readFileSync('web/build/engine.wasm'))
const cli = '.lin/bin/render' + (process.platform === 'win32' ? '.exe' : '')

for (const [index, rate, bpm] of [[0, 48000, 104], [1, 44100, 126], [2, 48000, 80], [3, 22050, 104]]) {
  test('原生与 WASM · 工程 ' + index + ' / ' + rate + ' Hz', () => {
    const path = '.lin/tmp/demo-' + index + '.wav'
    execFileSync(cli, [String(index), path, String(rate)])
    const expected = readFileSync(path)
    const e = new Engine(module, rate)
    e.api.Demo(index)
    const actual = Buffer.from(e.bounce(1))
    const frames = Math.ceil(64 * 15 * rate / bpm) + rate * 2
    assert.equal(actual.length, 44 + 4 * frames)
    assert.equal(actual.toString('ascii', 0, 4), 'RIFF')
    assert.equal(actual.readUInt32LE(4), actual.length - 8)
    assert.equal(actual.toString('ascii', 8, 12), 'WAVE')
    assert.equal(actual.readUInt16LE(22), 2)
    assert.equal(actual.readUInt32LE(24), rate)
    assert.equal(actual.readUInt16LE(34), 16)
    assert.equal(actual.readUInt32LE(40), actual.length - 44)
    assert.equal(actual.readUInt32LE(actual.length - 4), 0)
    assert.equal(actual.equals(expected), true, '原生与 Web 文件应逐字节相同')
    const live = new Engine(module, rate)
    live.api.Demo(index)
    live.api.Command(2, 0, 0, 0)
    let peak = 0
    for (let i = 0; i < 512; i++) {
      live.api.Render(128)
      for (let j = 0; j < 128; j++) {
        const at = 44 + (i * 128 + j) * 4
        assert.equal(Math.trunc(Math.fround(live.left[j] * 32767)) | 0, actual.readInt16LE(at))
        assert.equal(Math.trunc(Math.fround(live.right[j] * 32767)) | 0, actual.readInt16LE(at + 2))
        peak = Math.max(peak, Math.abs(live.left[j]))
      }
    }
    assert.equal(peak > 0.1, index !== 3)
    assert.ok(peak <= 1)
  })
}

test('32 声部、极限参数、实时调节和固定工作区', () => {
  const e = new Engine(module, 48000)
  const memory = e.api.memory.buffer
  for (let k = 0; k < 60; k++) e.api.Command(5, 0, 36 + k, 127)
  for (let i = 0; i < 1500; i++) {
    if (i % 10 === 0) {
      e.song[8 + 13] = i % 20 ? 100 : 0
      e.song[8 + 14] = 100
      e.song[8 + 15] = 100
      e.api.Configure()
    }
    e.api.Render(128)
    for (let j = 0; j < 128; j++) {
      assert.ok(Math.abs(e.left[j]) <= 1 && Math.abs(e.right[j]) <= 1)
    }
  }
  assert.equal(e.api.memory.buffer, memory)
})
