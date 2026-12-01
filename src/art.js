import * as T from 'three'
import { seeded } from './random.js'

export function canvasSurface(w, h, painter, linear = true) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  painter(canvas.getContext('2d'), w, h)
  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  if (!linear) tex.magFilter = T.NearestFilter
  return tex
}
export function labelTexture(
  words,
  {
    width = 768,
    height = 128,
    fill = '#f3d6b3',
    bg = '',
    italic = false,
    inset = 0.13,
    weight = 800,
  } = {}
) {
  return canvasSurface(width, height, (c, w, h) => {
    if (bg) {
      c.fillStyle = bg
      c.fillRect(0, 0, w, h)
    }
    c.fillStyle = fill
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.font =
      (italic ? 'italic ' : '') +
      weight +
      ' ' +
      Math.floor(h * (1 - inset)) +
      'px Condensed, sans-serif'
    c.fillText(words, w / 2, h * 0.51, w * 0.96)
  })
}
function radial(c, x, y, size, inside, outside) {
  const g = c.createRadialGradient(x, y, 0, x, y, size)
  g.addColorStop(0, inside)
  g.addColorStop(1, outside)
  c.fillStyle = g
  c.fillRect(x - size, y - size, size * 2, size * 2)
}
export function eclipseArt() {
  return canvasSurface(2048, 896, (c, w, h) => {
    const r = seeded(38),
      back = c.createLinearGradient(0, 0, w, h)
    back.addColorStop(0, '#13102e')
    back.addColorStop(0.52, '#3a123c')
    back.addColorStop(1, '#130f2b')
    c.fillStyle = back
    c.fillRect(0, 0, w, h)
    radial(c, 1000, 480, 800, '#9c164fbb', '#7d083800')
    radial(c, 80, 870, 670, '#294397a8', '#230d6100')
    radial(c, 1840, 780, 740, '#811760', '#34034400')
    for (let i = 0; i < 660; i++) {
      c.fillStyle = 'rgba(250,211,245,' + (r() * 0.75 + 0.09) + ')'
      const s = r() * 2.7 + 0.6
      c.fillRect(r() * w, r() * h, s, s)
    }
    const cx = w * 0.51,
      cy = h * 0.44,
      rad = h * 0.35
    radial(c, cx, cy, rad * 1.45, '#fc713763', '#e5326000')
    const sun = c.createLinearGradient(0, cy - rad, 0, cy + rad)
    sun.addColorStop(0, '#fff4ad')
    sun.addColorStop(0.24, '#ffc273')
    sun.addColorStop(0.53, '#ff7a61')
    sun.addColorStop(0.83, '#ff3d76')
    sun.addColorStop(1, '#931259')
    c.save()
    c.beginPath()
    c.arc(cx, cy, rad, 0, Math.PI * 2)
    c.clip()
    c.fillStyle = sun
    c.fillRect(cx - rad, cy - rad, rad * 2, rad * 2)
    for (let i = 0; i < 19; i++) {
      const y = cy - rad * 0.12 + i * rad * 0.066
      c.fillStyle = '#491b41'
      c.fillRect(cx - rad, y, rad * 2, 2 + i * 0.9)
    }
    c.restore()
    // Wireframe terrain runs along both edges of a perspective grid.
    for (let side = 0; side < 2; side++) {
      const cols = 22,
        rows = 9,
        pts = []
      for (let j = 0; j <= rows; j++) {
        pts[j] = []
        for (let i = 0; i <= cols; i++) {
          const x = (i / cols) * w * 0.53,
            f = i / cols,
            z = j / rows
          const mountain =
            (1 - f) ** 1.2 * (130 + 115 * Math.sin(i * 0.72) + 55 * Math.cos(j * 0.8 + i * 0.68)) +
            38 * r()
          pts[j].push([side ? w - x : x, h * (0.66 + 0.38 * z) - mountain * (1 - z * 0.55)])
        }
      }
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < cols; i++) {
          const [a, b, d, e] = [pts[j][i], pts[j][i + 1], pts[j + 1][i], pts[j + 1][i + 1]]
          for (const tri of [
            [a, b, d],
            [b, e, d],
          ]) {
            c.beginPath()
            tri.forEach(([x, y], k) => (k ? c.lineTo(x, y) : c.moveTo(x, y)))
            c.closePath()
            c.fillStyle = 'rgba(22,13,48,.8)'
            c.fill()
            c.strokeStyle = side ? 'rgba(246,61,167,.65)' : 'rgba(119,109,250,.7)'
            c.lineWidth = 1.45
            c.stroke()
          }
        }
    }
    c.save()
    c.translate(cx, cy + 20)
    c.rotate(-0.145)
    c.strokeStyle = '#fecba294'
    c.lineWidth = 2
    c.beginPath()
    c.ellipse(0, 0, rad * 2.18, rad * 0.42, 0, Math.PI * 0.96, Math.PI * 2.05)
    c.stroke()
    c.strokeStyle = '#ffe7d4cc'
    c.lineWidth = 4
    c.beginPath()
    c.ellipse(0, 0, rad * 2.18, rad * 0.42, 0, 0.11, Math.PI * 0.92)
    c.stroke()
    c.restore()
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.font = '800 38px Condensed, sans-serif'
    c.fillStyle = '#3c1934'
    c.fillText('C  L  U  B', cx, cy - rad * 0.46)
    c.shadowColor = '#35122b'
    c.shadowBlur = 18
    c.shadowOffsetY = 8
    c.fillStyle = '#fff3df'
    c.font = 'italic 800 263px Condensed, sans-serif'
    c.fillText('E C L I P S E', cx, cy + 56, w * 0.83)
    c.shadowBlur = 0
    c.shadowOffsetY = 0
    c.font = '600 21px Barlow, sans-serif'
    c.fillStyle = '#ffd3b9'
    c.fillText('N  I  G  H  T      S  E  S  S  I  O  N  S', cx, h * 0.84)
    for (const x of [60, w - 60])
      for (const y of [60, h - 60]) {
        c.strokeStyle = '#ffc3be'
        c.lineWidth = 2
        c.beginPath()
        c.moveTo(x - 9, y)
        c.lineTo(x + 9, y)
        c.moveTo(x, y - 9)
        c.lineTo(x, y + 9)
        c.stroke()
      }
    c.fillStyle = '#090b1c26'
    for (let y = 0; y < h; y += 5) c.fillRect(0, y, w, 1)
  })
}
export function sleeveArt() {
  return canvasSurface(384, 384, (c, w, h) => {
    const g = c.createLinearGradient(0, 10, 0, 345)
    g.addColorStop(0, '#ffb45c')
    g.addColorStop(0.59, '#ff6862')
    g.addColorStop(1, '#e83994')
    c.fillStyle = g
    for (let i = 0; i < 15; i++) {
      const y = 83 + i * 13,
        half = Math.sqrt(Math.max(0, 96 ** 2 - (y - 177) ** 2))
      c.fillRect(w / 2 - half, y, half * 2, i < 7 ? 14 : 13 - (i - 7) * 1.3)
    }
    c.fillStyle = '#17192a'
    for (const [x, y, s] of [
      [161, 246, 0.95],
      [221, 237, 0.71],
    ]) {
      c.save()
      c.translate(x, y)
      c.scale(s, s)
      c.rotate(0.13)
      c.beginPath()
      c.moveTo(-6, 10)
      c.quadraticCurveTo(-6, -48, 5, -89)
      c.lineTo(8, -85)
      c.quadraticCurveTo(1, -33, 4, 10)
      c.fill()
      for (let i = 0; i < 7; i++) {
        c.save()
        c.translate(6, -87)
        c.rotate(-2.65 + i * 0.83)
        c.beginPath()
        c.moveTo(0, 0)
        c.quadraticCurveTo(21, -16, 48, 6)
        c.quadraticCurveTo(17, -7, 0, 0)
        c.fill()
        c.restore()
      }
      c.restore()
    }
    c.textAlign = 'center'
    c.fillStyle = '#ffe5c3'
    c.font = 'italic 800 45px Condensed, sans-serif'
    c.fillText('NIGHTSHIFT', 192, 289)
    c.font = '800 16px Condensed, sans-serif'
    c.fillText('M O T O R   C L U B', 192, 313)
  })
}
export function roughTexture(base = [40, 40, 52]) {
  return canvasSurface(256, 256, (c, w, h) => {
    const r = seeded(635)
    const image = c.createImageData(w, h)
    for (let i = 0; i < w * h; i++) {
      const noise = (r() - 0.5) * 22
      for (let j = 0; j < 3; j++) image.data[i * 4 + j] = base[j] + noise
      image.data[i * 4 + 3] = 255
    }
    c.putImageData(image, 0, 0)
    for (let i = 0; i < 70; i++) {
      c.fillStyle = 'rgba(180,182,201,.07)'
      c.fillRect(r() * w, r() * h, r() * 55, 0.8)
    }
  })
}
export function windowsTexture(seed, hue, lit) {
  return canvasSurface(256, 512, (c, w, h) => {
    const r = seeded(seed)
    c.fillStyle = '#181827'
    c.fillRect(0, 0, w, h)
    for (let j = 0; j < 16; j++)
      for (let i = 0; i < 8; i++) {
        const x = i * 32,
          y = j * 32
        c.fillStyle = '#24232f'
        c.fillRect(x + 1, y + 1, 30, 30)
        c.fillStyle =
          r() < lit
            ? ['#d6ad83', '#ada1b4', '#7e9bbb', hue, '#e7c395'][Math.floor(r() * 5)]
            : '#282938'
        c.fillRect(x + 5, y + 5, 22, 18)
        if (r() < 0.65) {
          c.fillStyle = '#15172688'
          c.fillRect(x + 5, y + 5, 22, Math.floor(r() * 12))
        }
        c.fillStyle = '#181c28'
        c.fillRect(x + 16, y + 5, 2, 18)
        c.fillRect(x + 5, y + 23, 23, 2)
      }
  })
}
export function glowTexture() {
  return canvasSurface(128, 128, (c, w, h) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
    g.addColorStop(0, 'rgba(255,255,255,1)')
    g.addColorStop(0.09, 'rgba(255,255,255,.8)')
    g.addColorStop(0.28, 'rgba(255,255,255,.32)')
    g.addColorStop(0.6, 'rgba(255,255,255,.06)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    c.fillStyle = g
    c.fillRect(0, 0, w, h)
  })
}
