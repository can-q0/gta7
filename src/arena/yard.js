import * as T from 'three'
import { bake, box, group, neon, panel, rod, sign, solid } from '../geometry.js'
import { canvasSurface } from '../art.js'
import { seeded } from '../random.js'
import { quayPaving, weatheredPaint } from './quay-materials.js'
import { pbrMapsFromCanvas } from './world-textures.js'
import {
  SKY_PRESETS,
  SUN_DIR,
  arenaEnvMap,
  createCoastalRidge,
  createSeabirds,
  createSkyDome
} from './atmosphere.js'
import {
  deploymentBay,
  dispatchCabin,
  harbor,
  harborWater,
  quayFloor,
  powerCabinet,
  signalBridge,
  turbineHall
} from './dockworks.js'
import { covers, yard } from '../../shared/arena.js'

const paints = { oxide: '#b25235', teal: '#377673', bone: '#c5b898' }
const steel = solid('#35444a'),
  rust = solid('#a34d2f'),
  concrete = solid('#aaa798')
const warm = solid('#e7b45f'),
  rail = solid('#566066'),
  dark = solid('#303b3d')
const skins = new Map()
const sharedContainerPbr = new Map()

function skin(paint, end) {
  const key = paint + end
  if (skins.has(key)) return skins.get(key)
  const w = end ? 512 : 1024
  const h = 512
  const pbrKey = end ? 'end' : 'side'
  const needPbr = !sharedContainerPbr.has(pbrKey)
  let heightCanvas = null
  const map = canvasSurface(w, h, (c, cw, ch) => {
    const random = seeded(cw + paint.charCodeAt(0))
    if (needPbr && typeof document !== 'undefined') {
      heightCanvas = document.createElement('canvas')
      heightCanvas.width = cw
      heightCanvas.height = ch
    }
    const hc = heightCanvas ? heightCanvas.getContext('2d') : null
    if (hc) {
      hc.fillStyle = '#808080'
      hc.fillRect(0, 0, cw, ch)
    }
    c.fillStyle = paints[paint]
    c.fillRect(0, 0, cw, ch)
    const grain = c.createLinearGradient(0, 0, 0, ch)
    grain.addColorStop(0, '#ffebc320')
    grain.addColorStop(0.16, '#321c1400')
    grain.addColorStop(0.75, '#1e191418')
    grain.addColorStop(1, '#201c1668')
    c.fillStyle = grain
    c.fillRect(0, 0, cw, ch)
    const spacing = end ? 52 : 34
    for (let x = 9; x < cw; x += spacing) {
      c.fillStyle = '#0c181d2c'
      c.fillRect(x, 16, spacing * 0.34, ch - 32)
      c.fillStyle = '#fff3cb24'
      c.fillRect(x + spacing * 0.34, 17, 2.5, ch - 34)
      c.fillStyle = '#0912161e'
      c.fillRect(x - 1, 17, 1.5, ch - 34)
      if (hc) {
        hc.fillStyle = '#626262'
        hc.fillRect(x, 16, spacing * 0.34, ch - 32)
      }
    }
    // Welded steel top & bottom structural rails with recessed weld seams & rivets
    c.fillStyle = '#18212442'
    c.fillRect(0, 0, cw, 16)
    c.fillRect(0, ch - 18, cw, 18)
    c.fillStyle = '#ffffff1c'
    c.fillRect(0, 16, cw, 2)
    c.fillRect(0, ch - 20, cw, 2)
    if (hc) {
      hc.fillStyle = '#a4a4a4'
      hc.fillRect(0, 0, cw, 16)
      hc.fillRect(0, ch - 18, cw, 18)
      hc.fillStyle = '#383838'
      hc.fillRect(0, 16, cw, 2)
      hc.fillRect(0, ch - 20, cw, 2)
    }
    for (let x = 14; x < cw; x += 28) {
      c.fillStyle = '#141c1f66'
      c.fillRect(x, 6, 4, 4)
      c.fillRect(x, ch - 12, 4, 4)
      c.fillStyle = '#ffffff2a'
      c.fillRect(x, 5, 3, 1.5)
      if (hc) {
        hc.fillStyle = '#d4d4d4'
        hc.beginPath()
        hc.arc(x + 2, 8, 2.5, 0, Math.PI * 2)
        hc.arc(x + 2, ch - 10, 2.5, 0, Math.PI * 2)
        hc.fill()
      }
    }
    // Flat painted markings (never embossed into heightCanvas!)
    c.fillStyle = paint === 'bone' ? '#364644' : '#ede4cb'
    c.textAlign = 'left'
    if (end) {
      c.font = '800 34px Condensed, sans-serif'
      c.fillText('PCDU  042 619', 268, 86)
      c.font = '600 17px Barlow, sans-serif'
      c.fillText('CALDER  /  PORT AUTHORITY', 268, 112)
      c.fillStyle = '#162a2c'
      c.fillRect(108, 318, 52, 34)
      c.fillStyle = '#e4b650'
      c.fillRect(112, 322, 44, 26)
      // Vertical twin cargo door gasket seam
      c.fillStyle = '#151e2096'
      c.fillRect(cw / 2 - 4, 0, 8, ch)
      c.fillStyle = '#ffffff22'
      c.fillRect(cw / 2 + 4, 0, 2, ch)
      if (hc) {
        hc.fillStyle = '#242424'
        hc.fillRect(cw / 2 - 4, 0, 8, ch)
      }
    } else {
      c.font = 'italic 800 92px Condensed, sans-serif'
      c.fillText(
        paint === 'bone' ? 'NORTH LINE' : paint === 'teal' ? 'CALDER' : 'MERIDIAN',
        74,
        248
      )
      c.font = '600 24px Barlow, sans-serif'
      c.fillText(
        paint === 'oxide' ? 'M A R I N E    F R E I G H T' : 'P O R T   A U T H O R I T Y',
        80,
        286
      )
      c.font = '800 36px Condensed, sans-serif'
      c.fillText('PCDU', cw - 190, 82)
      c.fillText(paint === 'teal' ? '287106' : '042619', cw - 190, 126)
      for (let i = 0; i < 3; i++) c.fillRect(cw - 186 + i * 28, ch - 88, 16, 26)
      c.font = '600 13px Barlow, sans-serif'
      c.fillText('MAX GROSS 30,480 KG · TARE 2,320 KG', 82, 322)
    }
    // Fine rolled-steel paint micro-grain (subtle height variation without lumpy bumps)
    for (let i = 0; i < cw * 6; i++) {
      const gx = random() * cw,
        gy = random() * ch
      c.fillStyle = i % 3 ? '#2c251f24' : '#ffe8b930'
      c.fillRect(gx, gy, 0.8 + random() * 3.5, 0.8 + random() * 1.8)
      if (hc && i % 4 === 0) {
        hc.fillStyle = i % 2 ? '#8e8e8e26' : '#70707026'
        hc.fillRect(gx, gy, 1.5, 1.5)
      }
    }
    // Realistic rust streaks dripping from top rail & corner castings, plus lower road-spray grime
    for (let i = 0; i < cw / 5; i++) {
      const rx = random() * cw
      const rlen = 18 + random() ** 2.3 * 185
      const rg = c.createLinearGradient(0, 0, 0, rlen)
      rg.addColorStop(0, '#5a2a1768')
      rg.addColorStop(1, '#5a2a1700')
      c.fillStyle = rg
      c.fillRect(rx, 0, 1.4 + random() * 3.8, rlen)
      if (hc && rlen > 55) {
        hc.fillStyle = '#6c6c6c44'
        hc.fillRect(rx, 0, 2.2, rlen * 0.45)
      }
    }
    const grime = c.createLinearGradient(0, ch * 0.7, 0, ch)
    grime.addColorStop(0, '#1e1b1600')
    grime.addColorStop(1, '#18151078')
    c.fillStyle = grime
    c.fillRect(0, ch * 0.7, cw, ch * 0.3)
    // Forklift & crane paint scratches revealing dark oxide primer + bare steel
    for (let i = 0; i < (end ? 38 : 95); i++) {
      const sx = random() * cw
      const sy = random() * ch
      const sw = 4 + random() * 16
      const sh = 1.0 + random() * 2.2
      c.fillStyle = i % 2 ? '#61331e4d' : '#c6cbc745'
      c.fillRect(sx, sy, sw, sh)
      if (hc) {
        hc.fillStyle = '#64646455'
        hc.fillRect(sx, sy, sw, sh)
      }
    }
  })
  map.anisotropy = 8
  let pbrMaps = sharedContainerPbr.get(pbrKey)
  if (!pbrMaps) {
    pbrMaps = pbrMapsFromCanvas(heightCanvas || map.image, {
      normalStrength: 2.2,
      roughMin: 0.42,
      roughMax: 0.88,
      invertRough: true,
      maxSize: 512
    })
    sharedContainerPbr.set(pbrKey, pbrMaps)
  }
  const { normalMap, roughnessMap } = pbrMaps
  const mat = new T.MeshStandardMaterial({
    map,
    ...(normalMap
      ? { normalMap, normalScale: new T.Vector2(0.7, 0.7), roughnessMap, roughness: 1.0 }
      : { bumpMap: map, bumpScale: 0.022, roughness: 0.72 }),
    metalness: 0.24,
    envMapIntensity: 0.92
  })
  skins.set(key, mat)
  return mat
}

// Pressed steel alternates between broad flat ribs and recessed channels. The
// raised crest follows the cover boundary so the player's view agrees with hits.
function corrugatedFace(p, face, w, d, h, paint) {
  const points = [],
    uv = [],
    indices = []
  const ribs = Math.round(w / 0.32),
    pitch = w / ribs
  const section = [
    [0, 0],
    [0.17, -0.036],
    [0.43, -0.036],
    [0.6, 0],
    [1, 0]
  ]
  for (let i = 0; i < ribs; i++) {
    for (let j = 0; j < section.length - 1; j++) {
      const offset = points.length / 3
      const [a, za] = section[j],
        [b, zb] = section[j + 1]
      const xa = (i + a) * pitch - w / 2,
        xb = (i + b) * pitch - w / 2
      points.push(
        face * xa,
        0.061,
        face * (d / 2 + za),
        face * xb,
        0.061,
        face * (d / 2 + zb),
        face * xa,
        h - 0.06,
        face * (d / 2 + za),
        face * xb,
        h - 0.06,
        face * (d / 2 + zb)
      )
      uv.push((i + a) / ribs, 0, (i + b) / ribs, 0, (i + a) / ribs, 1, (i + b) / ribs, 1)
      indices.push(offset, offset + 1, offset + 2, offset + 1, offset + 3, offset + 2)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(indices)
  g.computeVertexNormals()
  p.add(new T.Mesh(g, skin(paint, false)))
}
export function container(parent, x, y, z, w, d, h, paint, distant = false) {
  const p = group(parent, x, y, z)
  if (d > w) {
    ;[w, d] = [d, w]
    p.rotation.y = Math.PI / 2
  }
  const body = solid(paints[paint])
  // Keep the inner structural core safely inset from outer textured panels and corrugated troughs
  // with zero coplanar overlap so distant views never z-fight or shimmer.
  box(p, 0, h / 2 - 0.04, 0, w - 0.1, h - 0.08, distant ? d - 0.1 : d - 0.16, body)
  box(
    p,
    0,
    distant ? h - 0.03 : h - 0.045,
    0,
    distant ? w - 0.02 : w - 0.12,
    0.06,
    distant ? d - 0.02 : d - 0.1,
    body
  )
  for (const face of [-1, 1]) {
    if (distant)
      panel(p, 0, h / 2, face * (d / 2), w, h, skin(paint, false), face === 1 ? 0 : Math.PI)
    else corrugatedFace(p, face, w, d, h, paint)
    panel(p, face * (w / 2), h / 2, 0, d, h, skin(paint, true), (face * Math.PI) / 2)
    if (distant) continue
    for (const yy of [0.07, h - 0.07]) box(p, 0, yy, (face * d) / 2, w + 0.04, 0.14, 0.09, body)
    for (const zz of [-0.35, -0.16, 0.16, 0.35]) {
      const xx = face * (w / 2 + 0.035)
      box(p, xx, h / 2, zz * d, 0.055, h * 0.95, 0.046, rail)
      box(p, xx + face * 0.03, h * 0.34, zz * d + 0.085, 0.05, 0.055, 0.19, dark)
    }
    for (const edge of [-1, 1]) {
      box(p, (face * w) / 2, h / 2, (edge * d) / 2, 0.12, h, 0.12, body)
      for (const yy of [0.1, h - 0.1])
        box(p, (face * w) / 2, yy, (edge * d) / 2, 0.22, 0.2, 0.2, rail)
    }
  }
  for (let xx = 0.36 - w / 2; !distant && xx < w / 2; xx += 0.44)
    box(p, xx, h + 0.012, 0, 0.065, 0.035, d * 0.94, body)
}
const coverPaints = new Map()
export function coverPaint(crate) {
  const key = crate ? 'crate' : 'barrier'
  if (coverPaints.has(key)) return coverPaints.get(key)
  const random = seeded(crate ? 281 : 911)
  const cw = crate ? 512 : 1024
  const ch = crate ? 512 : 384
  let heightCanvas = null
  const map = canvasSurface(cw, ch, (c, w, h) => {
    if (typeof document !== 'undefined') {
      heightCanvas = document.createElement('canvas')
      heightCanvas.width = w
      heightCanvas.height = h
    }
    const hc = heightCanvas ? heightCanvas.getContext('2d') : null
    if (hc) {
      hc.fillStyle = '#848484'
      hc.fillRect(0, 0, w, h)
    }
    c.fillStyle = crate ? '#a08660' : '#aba99b'
    c.fillRect(0, 0, w, h)
    if (crate) {
      const planks = 7
      const ph = h / planks
      for (let p = 0; p < planks; p++) {
        const y0 = p * ph
        const tone = Math.round((random() - 0.5) * 24)
        c.fillStyle = `rgb(${158 + tone},${133 + Math.round(tone * 0.85)},${95 + Math.round(tone * 0.7)})`
        c.fillRect(0, y0, w, ph)
        if (hc) {
          const hp = 132 + Math.round((random() - 0.5) * 18)
          hc.fillStyle = `rgb(${hp},${hp},${hp})`
          hc.fillRect(0, y0, w, ph)
        }
        // Individual organic wood grain fibers & knots along each board
        for (let g = 0; g < 22; g++) {
          const gy = y0 + 2 + random() * (ph - 4)
          const cy1 = gy + (random() - 0.5) * 8
          const cy2 = gy + (random() - 0.5) * 8
          c.strokeStyle = g % 3 === 0 ? '#5c452c34' : '#e6ca9c26'
          c.lineWidth = 0.8 + random() * 1.8
          c.beginPath()
          c.moveTo(0, gy)
          c.bezierCurveTo(w * 0.33, cy1, w * 0.66, cy2, w, gy)
          c.stroke()
          if (hc) {
            hc.strokeStyle = g % 3 === 0 ? '#6868683a' : '#a4a4a428'
            hc.lineWidth = 1.2
            hc.beginPath()
            hc.moveTo(0, gy)
            hc.bezierCurveTo(w * 0.33, cy1, w * 0.66, cy2, w, gy)
            hc.stroke()
          }
        }
        if (random() > 0.45) {
          const kx = 120 + random() * (w - 240)
          const ky = y0 + ph * (0.28 + random() * 0.44)
          const kr = 5 + random() * 8
          c.fillStyle = '#4c382452'
          c.beginPath()
          c.ellipse(kx, ky, kr * 1.7, kr * 0.75, (random() - 0.5) * 0.2, 0, Math.PI * 2)
          c.fill()
        }
        // Deep dark recessed bevel groove & lit upper plank edge
        c.fillStyle = '#2d231b'
        c.fillRect(0, y0, w, 3.5)
        c.fillStyle = '#ead0a888'
        c.fillRect(0, y0 + 4, w, 1.8)
        if (hc) {
          hc.fillStyle = '#202020'
          hc.fillRect(0, y0, w, 4)
          hc.fillStyle = '#bdbdbd'
          hc.fillRect(0, y0 + 4, w, 2)
        }
        // Galvanized nail heads near board ends
        for (const nx of [20, 36, w - 36, w - 20]) {
          c.fillStyle = '#2b2824b8'
          c.beginPath()
          c.arc(nx, y0 + ph * 0.3, 2.4, 0, Math.PI * 2)
          c.arc(nx, y0 + ph * 0.7, 2.4, 0, Math.PI * 2)
          c.fill()
          if (hc) {
            hc.fillStyle = '#505050'
            hc.beginPath()
            hc.arc(nx, y0 + ph * 0.3, 2.6, 0, Math.PI * 2)
            hc.arc(nx, y0 + ph * 0.7, 2.6, 0, Math.PI * 2)
            hc.fill()
          }
        }
      }
      // Centered tactical cargo stencil placed cleanly between vertical wooden frame battens
      c.fillStyle = '#2f251b9e'
      c.textAlign = 'center'
      c.font = '800 22px Condensed, sans-serif'
      c.fillText('PORT AUTH · 420KG', w * 0.5, 198)
      c.font = '700 14px Barlow, sans-serif'
      c.fillText('SECTOR 04 / DRY CARGO', w * 0.5, 224)
      c.textAlign = 'left'
    } else {
      // Landscape 1024x384 precast concrete barrier (square world-space pixels, zero stretch!)
      for (let i = 0; i < 14000; i++) {
        const gx = random() * w,
          gy = random() * h,
          sz = 1.0 + random() * 2.8
        c.fillStyle = i % 3 === 0 ? '#6e6d6338' : i % 3 === 1 ? '#dad6c634' : '#3a393228'
        c.fillRect(gx, gy, sz, sz)
        if (hc && i % 2 === 0) {
          hc.fillStyle = i % 3 === 0 ? '#66666642' : '#9e9e9e38'
          hc.fillRect(gx, gy, sz, sz)
        }
      }
      // Subtle precast concrete formwork seams & recessed forklift lifting slots
      c.fillStyle = '#4c4b4458'
      c.fillRect(0, 128, w, 2.5)
      c.fillRect(0, 266, w, 2.5)
      if (hc) {
        hc.fillStyle = '#3c3c3c'
        hc.fillRect(0, 128, w, 3)
        hc.fillRect(0, 266, w, 3)
      }
      for (const sx of [175, w - 255]) {
        c.fillStyle = '#2e2f2c92'
        c.fillRect(sx, 206, 80, 18)
        if (hc) {
          hc.fillStyle = '#242424'
          hc.fillRect(sx, 206, 80, 18)
        }
      }
      // Fine realistic hairline concrete weathering cracks (organic short segments, carved into height!)
      c.strokeStyle = '#33343062'
      c.lineWidth = 1.3
      if (hc) {
        hc.strokeStyle = '#40404096'
        hc.lineWidth = 1.6
      }
      for (let k = 0; k < 4; k++) {
        let cx = 70 + random() * (w - 140)
        let cy = 96 + random() * 190
        let ang = Math.PI * 0.5 + (random() - 0.5) * 0.8
        c.beginPath()
        c.moveTo(cx, cy)
        if (hc) {
          hc.beginPath()
          hc.moveTo(cx, cy)
        }
        for (let s = 0; s < 14; s++) {
          ang += (random() - 0.5) * 0.65
          cx += Math.cos(ang) * 7
          cy += Math.sin(ang) * 7
          c.lineTo(cx, cy)
          if (hc) hc.lineTo(cx, cy)
        }
        c.stroke()
        if (hc) hc.stroke()
      }
      // Flat painted hazard stripe & stencil (never embossed into heightCanvas!)
      c.fillStyle = '#c49048'
      c.fillRect(0, 20, w, 66)
      c.save()
      c.beginPath()
      c.rect(0, 20, w, 66)
      c.clip()
      c.fillStyle = '#2e3532'
      for (let x = -80; x < w + 60; x += 112) {
        c.beginPath()
        c.moveTo(x, 86)
        c.lineTo(x + 48, 86)
        c.lineTo(x + 114, 20)
        c.lineTo(x + 66, 20)
        c.fill()
      }
      c.restore()
      // Flaking paint chips exposing raw concrete along hazard stripe
      for (let i = 0; i < 85; i++) {
        c.fillStyle = '#aba99b9c'
        c.fillRect(random() * w, 18 + random() * 70, 2 + random() * 12, 1.5 + random() * 4.5)
      }
      c.font = '800 38px Condensed,sans-serif'
      c.fillStyle = '#474f49cc'
      c.fillText('PC  /  QUAY', 72, 260)
    }
    for (let i = 0; i < 4500; i++) {
      c.fillStyle = i % 2 ? '#45352522' : '#f9ead124'
      c.fillRect(random() * w, random() * h, random() * (crate ? 38 : 3.5), 0.5 + random() * 2)
    }
    const baseDirt = c.createLinearGradient(0, h * 0.72, 0, h)
    baseDirt.addColorStop(0, '#221c1500')
    baseDirt.addColorStop(1, '#1d181270')
    c.fillStyle = baseDirt
    c.fillRect(0, h * 0.72, w, h * 0.28)
  })
  map.anisotropy = 8
  const { normalMap, roughnessMap } = pbrMapsFromCanvas(heightCanvas || map.image, {
    normalStrength: crate ? 3.0 : 2.6,
    roughMin: crate ? 0.66 : 0.72,
    roughMax: 0.96,
    invertRough: true
  })
  const mat = new T.MeshStandardMaterial({
    map,
    ...(normalMap
      ? {
          normalMap,
          normalScale: new T.Vector2(crate ? 1.0 : 0.9, crate ? 1.0 : 0.9),
          roughnessMap,
          roughness: 1.0
        }
      : { bumpMap: map, bumpScale: crate ? 0.028 : 0.02, roughness: crate ? 0.84 : 0.88 }),
    metalness: 0.02,
    envMapIntensity: 0.76
  })
  coverPaints.set(key, mat)
  return mat
}
export function crane(parent, x, z, scale, yaw) {
  const c = group(parent, x, 0, z)
  c.scale.setScalar(scale)
  c.rotation.y = yaw
  const paint = solid('#bc603b'),
    light = solid('#d07c4d')
  for (const a of [-1, 1])
    for (const b of [-1, 1]) {
      rod(c, [a * 5, 0, b * 4], [a * 3.2, 15, b * 3], 0.44, paint)
      box(c, a * 5, 0.75, b * 4, 1.4, 1.5, 2.7, steel)
      rod(c, [a * 4.7, 3, b * 3.8], [-a * 3.4, 12.8, b * 3], 0.18, paint)
    }
  box(c, 0, 14.6, 0, 8.6, 1.7, 7.4, paint)
  box(c, -2.3, 17, 0, 3.6, 3, 4.1, light)
  box(c, 3.7, 14.4, 2.6, 1.9, 2.3, 2.2, solid('#e8c79a'))
  box(c, 3.7, 14.7, 3.72, 1.5, 0.86, 0.02, steel)
  for (const side of [-1, 1]) {
    const zz = side * 1.22
    rod(c, [-6, 18, zz], [21, 24, zz], 0.16, paint)
    rod(c, [-6, 19.8, zz], [21, 25.4, zz], 0.15, light)
    rod(c, [-3, 18, zz], [0, 27, zz], 0.19, paint)
    rod(c, [0, 27, zz], [18, 24, zz], 0.047, steel)
    for (let j = 0; j < 12; j++) {
      const xx = -6 + j * 2.25,
        yy = 18 + j * 0.5
      rod(c, [xx, yy, zz], [xx + 2.25, yy + 2.05, zz], 0.075, light)
      rod(c, [xx, yy + 1.75, zz], [xx, yy, zz], 0.072, light)
    }
    rod(c, [20.7, 24, zz], [20.7, 9, zz], 0.032, steel)
  }
  box(c, 20.7, 8.9, 0, 4.4, 0.52, 2.8, warm)
}
export function dockLighting(scene, extent = 39, gl = null, presetKey = 'drydock') {
  const preset = SKY_PRESETS[presetKey] || SKY_PRESETS.drydock
  scene.fog = new T.FogExp2(preset.fogHex, preset.fogDensity)
  const skyDome = createSkyDome(presetKey)
  scene.add(skyDome)
  if (gl) {
    scene.environment = arenaEnvMap(gl, presetKey)
    scene.environmentIntensity = 0.95
  }
  scene.add(new T.HemisphereLight('#cce3f5', '#877d6b', 1.05))
  const sun = new T.DirectionalLight('#ffdcb0', 2.85)
  sun.position.copy(SUN_DIR).multiplyScalar(extent * 1.48)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, {
    left: -extent,
    right: extent,
    top: extent + 4,
    bottom: -extent,
    near: 1,
    far: extent * 3.4
  })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.018
  sun.shadow.radius = 2.0
  scene.add(sun)
  // Subtle opposite-azimuth sky bounce fill so shadow sides have rich cool-blue depth
  const skyFill = new T.DirectionalLight('#9bc2df', 0.52)
  skyFill.position.set(-SUN_DIR.x * 40, 22, -SUN_DIR.z * 40)
  scene.add(skyFill)
  return { sun, skyFill, skyDome }
}
export function buildYard(scene, gl) {
  const { sun, skyDome } = dockLighting(scene, 39, gl, 'drydock')
  const p = group(scene),
    backdrop = group(scene),
    random = seeded(617)
  const floor = box(scene, 37, -0.13, 0, 115.2, 0.25, 165, quayPaving())
  floor.receiveShadow = true
  box(p, -20.38, -1.45, 0, 0.55, 2.92, 56, concrete)
  box(p, -16, -1.63, -44, 88, 3.1, 29, concrete)
  box(p, -30, -1.33, -61, 128, 2.75, 4.5, rail)
  quayFloor(p)
  const lines = solid('#b6a076'),
    seams = solid('#4f5050')
  for (const side of [-1, 1]) {
    for (let z = -20; z <= 20; z += 4) box(p, side * 7.5, 0.006, z, 0.12, 0.018, 1.65, lines)
    const parapet = side < 0 ? 0.44 : 1.18
    box(p, side * (yard.x + 0.28), parapet / 2, 0, 0.56, parapet, yard.z * 2 + 1.1, concrete)
    box(p, 0, 1.38, side * (yard.z + 0.28), yard.x * 2, 2.76, 0.56, concrete)
    for (let z = -yard.z; z <= yard.z; z += 3.65) {
      box(p, side * (yard.x + 0.25), parapet + 0.54, z, 0.095, 1.08, 0.11, rail)
      box(p, side * (yard.x + 0.24), parapet + 1.06, z + 1.8, 0.047, 0.06, 3.65, rail)
      box(p, side * (yard.x + 0.24), parapet + 0.52, z + 1.8, 0.047, 0.04, 3.65, rail)
    }
    for (let x = 1 - yard.x; x < yard.x; x += 3) {
      box(p, x, 1.38, side * (yard.z - 0.005), 0.035, 2.73, 0.025, seams)
      box(p, x, 0.26, side * (yard.z - 0.03), 2.82, 0.34, 0.04, x % 2 ? warm : dark)
    }
    sign(
      p,
      side === 1 ? 'EMBER   /   SOUTH' : 'TIDE   /   NORTH',
      0,
      1.62,
      side * (yard.z - 0.05),
      6.2,
      0.65,
      '#414c4b',
      side === 1 ? Math.PI : 0,
      { brightness: 0.9 }
    )
  }
  const wood = coverPaint(true),
    stripe = coverPaint(false)
  for (const b of covers) {
    if (b.landmark === 'dispatch') dispatchCabin(p, b)
    else if (b.landmark === 'bay') deploymentBay(p, b)
    else if (b.landmark === 'power') powerCabinet(p, b)
    else if (paints[b.paint]) container(p, b.x, 0, b.z, b.w, b.d, b.h, b.paint)
    else if (b.paint === 'crate') {
      const frame = solid('#5a5446'),
        face = solid('#a48d67')
      box(p, b.x, b.h / 2, b.z, b.w - 0.06, b.h, b.d - 0.06, face)
      for (const s of [-1, 1]) {
        panel(p, b.x, b.h / 2, b.z + s * (b.d / 2), b.w, b.h, wood, s > 0 ? 0 : Math.PI)
        panel(p, b.x + s * (b.w / 2), b.h / 2, b.z, b.d, b.h, wood, (s * Math.PI) / 2)
        box(p, b.x + s * b.w * 0.33, b.h / 2, b.z, 0.085, b.h + 0.05, b.d + 0.045, frame)
        for (const yy of [0.1, b.h - 0.1])
          box(p, b.x, yy, b.z + (s * b.d) / 2, b.w, 0.14, 0.07, frame)
      }
      for (const side of [-1, 1]) {
        rod(
          p,
          [b.x - b.w * 0.44, 0.16, b.z + side * (b.d / 2 + 0.025)],
          [b.x + b.w * 0.44, b.h - 0.16, b.z + side * (b.d / 2 + 0.025)],
          0.068,
          face,
          4
        )
      }
      panel(p, b.x + 0.18, b.h * 0.6, b.z + b.d / 2 + 0.028, 0.46, 0.34, solid('#dacfb0'))
    } else {
      box(p, b.x, b.h / 2, b.z, b.w, b.h, b.d - 0.06, concrete)
      for (const s of [-1, 1])
        panel(p, b.x, b.h / 2, b.z + s * (b.d / 2), b.w, b.h, stripe, s > 0 ? 0 : Math.PI)
    }
  }
  const tide = harborWater(scene, gl, harbor(p))
  turbineHall(p)
  signalBridge(p)
  // The working port continues beyond the playable quay (separate non-shadow-casting backdrop batch for faster shadow passes!).
  for (let i = 0; i < 32; i++) {
    const x = -47 + (i % 8) * 12.2,
      z = -30 - Math.floor(i / 8) * 6
    const palette = ['teal', 'bone', 'oxide']
    for (let level = 0, count = 1 + Math.floor(random() * 3); level < count; level++)
      container(backdrop, x, level * 3.15, z, 11.7, 3.4, 3.15, palette[Math.floor(random() * 3)], true)
  }
  for (const side of [-1, 1]) {
    for (const z of [-20, 17]) {
      rod(p, [side * (yard.x + 2), 0, z], [side * (yard.x + 2), 11, z], 0.13, steel)
      box(p, side * (yard.x + 2), 11, z, 2.35, 0.27, 0.64, steel)
      box(p, side * (yard.x + 2), 10.84, z + 0.02, 2.15, 0.08, 0.6, neon('#ffe8c4', 1.45))
    }
  }
  crane(backdrop, 11, -34, 1.03, 0.17)
  crane(backdrop, -37, -51, 1.3, -0.46)
  crane(backdrop, 43, 31, 0.94, 2.75)
  // Sculpted 3D coastal headland ridges across the harbor channel (replacing flat cutout)
  createCoastalRidge(scene, {
    x: -118,
    z: -12,
    width: 240,
    depth: 58,
    height: 19,
    yaw: Math.PI / 2,
    seed: 619,
    rockColor: '#5c6b69',
    scrubColor: '#66756b',
    peakColor: '#7b8781'
  })
  createCoastalRidge(scene, {
    x: -158,
    z: -35,
    width: 310,
    depth: 74,
    height: 31,
    yaw: Math.PI / 2,
    seed: 913,
    rockColor: '#677776',
    scrubColor: '#6d7b74',
    peakColor: '#88948e'
  })
  const skylineTone = [solid('#758481'), solid('#687775'), solid('#828c85')]
  for (let i = 0; i < 36; i++) {
    const x = 27 + random() * 58,
      z = -67 + random() * 124,
      w = 4.5 + random() * 7.5,
      h = 3.5 + random() ** 2 * 16.5,
      d = 5.4 + random() * 4.5
    box(backdrop, x, h / 2 - 0.3, z, w, h, d, skylineTone[i % skylineTone.length])
    box(backdrop, x, h - 0.2, z, w + 0.25, 0.28, d + 0.25, dark)
    if (h > 8) box(backdrop, x - w * 0.18, h + 0.45, z, w * 0.34, 0.9, d * 0.36, rail)
  }
  bake(p, true)
  p.traverse((o) => {
    if (!o.isMesh) return
    o.castShadow = o.receiveShadow = true
    if (o.material.userData.batch === 'matte' || o.material.userData.batch === 'metal')
      o.material = weatheredPaint(o.material)
    if (o.material.isMeshPhongMaterial) o.material.flatShading = false
  })
  bake(backdrop, true)
  backdrop.traverse((o) => {
    if (!o.isMesh) return
    o.castShadow = false
    o.receiveShadow = true
    if (o.material.userData.batch === 'matte' || o.material.userData.batch === 'metal')
      o.material = weatheredPaint(o.material)
    if (o.material.isMeshPhongMaterial) o.material.flatShading = false
  })
  const updateBirds = createSeabirds(scene, { x: -24, y: 23, z: -8, radius: 32, count: 5 })
  const update = (s, now, time) => {
    tide.value = time
    if (skyDome.material.uniforms?.uTime) skyDome.material.uniforms.uTime.value = time % 2400
    updateBirds(time)
  }
  update.setQuality = (level) => {
    const shadowSize = level === 'low' ? 1024 : level === 'high' ? 2048 : 1536
    if (sun.shadow.mapSize.x !== shadowSize) {
      sun.shadow.mapSize.set(shadowSize, shadowSize)
      sun.shadow.map?.dispose()
      sun.shadow.map = null
    }
  }
  return update
}
