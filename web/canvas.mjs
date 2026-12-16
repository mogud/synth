// Canvas2D 平台适配层。Lin 提供逻辑坐标、颜色、文字和字重。
export function painter(ctx, memory) {
  const decode = new TextDecoder()
  const strings = new Map()
  const colors = new Map()
  const color = rgb => {
    if (!colors.has(rgb)) colors.set(rgb, '#' + rgb.toString(16).padStart(6, '0'))
    return colors.get(rgb)
  }
  const path = (x, y, w, h, r) => {
    ctx.beginPath()
    if (r) ctx.roundRect(x, y, w, h, r)
    else ctx.rect(x, y, w, h)
  }
  return {
    box(x, y, w, h, r, rgb, alpha, width) {
      if (w <= 0 || h <= 0 || alpha <= 0) return
      ctx.globalAlpha = alpha
      if (width > 0) {
        path(x, y, w, h, r)
        ctx.strokeStyle = color(rgb)
        ctx.lineWidth = width
        ctx.stroke()
      } else {
        ctx.fillStyle = color(rgb)
        if (r) {
          path(x, y, w, h, r)
          ctx.fill()
        } else ctx.fillRect(x, y, w, h)
      }
    },
    line(x, y, u, v, rgb, alpha, width) {
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(u, v)
      ctx.globalAlpha = alpha
      ctx.lineWidth = width
      ctx.strokeStyle = color(rgb)
      ctx.stroke()
    },
    dot(x, y, r, rgb, alpha) {
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.globalAlpha = alpha
      ctx.fillStyle = color(rgb)
      ctx.fill()
    },
    label(x, y, w, h, ptr, n, size, weight, align, rgb) {
      // Lin 端的标签均为不可变常量或启动时缓存的字符串。
      if (!strings.has(ptr)) strings.set(ptr, decode.decode(new Uint8Array(memory(), ptr, n)))
      ctx.globalAlpha = 1
      ctx.font = weight + ' ' + size + 'px "Segoe UI","Microsoft YaHei UI","PingFang SC",system-ui,sans-serif'
      ctx.textBaseline = 'middle'
      ctx.textAlign = align === 0 ? 'left' : align === 1 ? 'right' : 'center'
      ctx.fillStyle = color(rgb)
      const origin = align === 0 ? x : align === 1 ? x + w : x + w / 2
      ctx.fillText(strings.get(ptr), origin, y + h / 2 + 0.5)
    },
    shade(x, y, w, h, r, a, b, c, d, e, vertical) {
      path(x, y, w, h, r)
      const mix = ctx.createLinearGradient(x, y, x + (vertical ? 0 : w), y + h)
      ;[a, b, c, d, e].forEach((rgb, i) => mix.addColorStop(i / 4, color(rgb)))
      ctx.globalAlpha = 1
      ctx.fillStyle = mix
      ctx.fill()
    },
    glow(x, y, rx, ry, rgb, alpha) {
      ctx.save()
      ctx.translate(x, y)
      ctx.scale(rx, ry)
      const mix = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
      mix.addColorStop(0, color(rgb))
      mix.addColorStop(0.28, color(rgb) + 'ab')
      mix.addColorStop(0.65, color(rgb) + '29')
      mix.addColorStop(1, color(rgb) + '00')
      ctx.fillStyle = mix
      ctx.globalAlpha = alpha
      ctx.fillRect(-1, -1, 2, 2)
      ctx.restore()
    },
    clip(x, y, w, h) {
      ctx.save()
      path(x, y, w, h, 0)
      ctx.clip()
    },
    pop() { ctx.restore() }
  }
}
