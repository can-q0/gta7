// Architecture outside the playing surface and the fitted shells around solid cover.
import * as T from 'three'
import { box, cylinder, group, neon, panel, rod, sign, solid } from '../geometry.js'
import { canvasSurface } from '../art.js'
import { dockGlass } from './quay-materials.js'
import { pbrMapsFromCanvas } from './world-textures.js'
import { SKY_PRESETS, SUN_DIR_GLSL, cloudNoiseTexture } from './atmosphere.js'
import { seeded } from '../random.js'

const iron = solid('#39474a'),
  zinc = solid('#77878a'),
  soot = solid('#273333')
const cream = solid('#e0d3b3'),
  ochre = solid('#d3a24e'),
  seaGreen = solid('#386862')
const glass = dockGlass(),
  lamp = neon('#ffe5af', 1.15)
const labels = { brightness: 0.88 }
let brick, shutter

function wallFinish(kind) {
  const masonry = kind === 'brick',
    rand = seeded(masonry ? 8104 : 995)
  const repeat = masonry ? [5, 1.4] : null
  let heightCanvas = null
  const tex = canvasSurface(512, 512, (c, w, h) => {
    if (typeof document !== 'undefined') {
      heightCanvas = document.createElement('canvas')
      heightCanvas.width = w
      heightCanvas.height = h
    }
    const hc = heightCanvas ? heightCanvas.getContext('2d') : null
    c.fillStyle = masonry ? '#968b7c' : '#63736f'
    c.fillRect(0, 0, w, h)
    if (hc) {
      hc.fillStyle = masonry ? '#363636' : '#585858'
      hc.fillRect(0, 0, w, h)
    }
    if (masonry) {
      for (let row = 0; row < 32; row++)
        for (let col = -1; col < 9; col++) {
          const x = col * 64 + (row % 2) * 32,
            y = row * 16,
            shade = Math.round(rand() * 34),
            warmShift = Math.round((rand() - 0.5) * 16)
          // Occasional dark kiln-fired clinker header bricks for rich close-up variation
          const clinker = rand() > 0.88 ? -26 : 0
          c.fillStyle =
            'rgb(' +
            [
              Math.max(48, 126 + shade + warmShift + clinker),
              Math.max(38, 74 + Math.round(shade * 0.82) + clinker),
              Math.max(32, 56 + Math.round(shade * 0.65) + clinker)
            ].join(',') +
            ')'
          c.fillRect(x + 2, y + 1.5, 60, 13)
          c.fillStyle = '#3c252044'
          c.fillRect(x + 2, y + 12.5, 60, 2)
          c.fillStyle = '#f2dec322'
          c.fillRect(x + 2, y + 1.5, 60, 1.5)
          if (hc) {
            const bh = 188 + Math.round(rand() * 44)
            hc.fillStyle = `rgb(${bh},${bh},${bh})`
            hc.fillRect(x + 2, y + 2, 60, 12)
          }
        }
    } else {
      // Deeply profiled interlocking galvanized roll-up steel shutter slats
      for (let y = 0; y < h; y += 16) {
        const band = c.createLinearGradient(0, y, 0, y + 16)
        band.addColorStop(0, '#3a4643')
        band.addColorStop(0.18, '#8b9791')
        band.addColorStop(0.55, '#798680')
        band.addColorStop(0.84, '#66736e')
        band.addColorStop(1, '#3b4744')
        c.fillStyle = band
        c.fillRect(0, y, w, 16)
        if (hc) {
          const hb = hc.createLinearGradient(0, y, 0, y + 16)
          hb.addColorStop(0, '#343434')
          hb.addColorStop(0.24, '#e4e4e4')
          hb.addColorStop(0.68, '#d4d4d4')
          hb.addColorStop(1, '#343434')
          hc.fillStyle = hb
          hc.fillRect(0, y, w, 16)
        }
      }
      // Vertical steel guide seams & lower threshold handle plate
      c.fillStyle = '#252e2c64'
      c.fillRect(0, 0, 10, h)
      c.fillRect(w - 10, 0, 10, h)
    }
    for (let i = 0; i < 18000; i++) {
      const gx = rand() * w,
        gy = rand() * h,
        gw = rand() * 3.2 + 0.5,
        gh = rand() * 1.8 + 0.5
      c.fillStyle = i % 2 ? '#f2e6cf1c' : '#241a1422'
      c.fillRect(gx, gy, gw, gh)
      if (hc && i % 3 === 0) {
        hc.fillStyle = i % 2 ? '#ffffff14' : '#00000018'
        hc.fillRect(gx, gy, gw, gh)
      }
    }
    // Rain streaks, mortar efflorescence & lower oil grime
    for (let i = 0; i < 48; i++) {
      const x = rand() * w,
        y = rand() * h,
        len = 8 + rand() ** 2 * 145
      const g = c.createLinearGradient(0, y, 0, y + len)
      g.addColorStop(0, masonry && i % 4 === 0 ? '#e8e0cf24' : '#3523152a')
      g.addColorStop(1, '#35231500')
      c.fillStyle = g
      c.fillRect(x, y, 1.2 + rand() * 4.5, len)
    }
  })
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.anisotropy = 8
  if (masonry) tex.repeat.set(5, 1.4)
  const { normalMap, roughnessMap } = pbrMapsFromCanvas(heightCanvas || tex.image, {
    normalStrength: masonry ? 4.2 : 3.4,
    roughMin: masonry ? 0.74 : 0.34,
    roughMax: masonry ? 0.97 : 0.86,
    invertRough: true,
    repeat,
    wrap: true
  })
  return new T.MeshStandardMaterial({
    map: tex,
    ...(normalMap
      ? {
          normalMap,
          normalScale: new T.Vector2(masonry ? 1.35 : 1.15, masonry ? 1.35 : 1.15),
          roughnessMap,
          roughness: 1.0
        }
      : { bumpMap: tex, bumpScale: masonry ? 0.036 : 0.024, roughness: masonry ? 0.9 : 0.62 }),
    metalness: masonry ? 0.02 : 0.44,
    envMapIntensity: masonry ? 0.7 : 0.96
  })
}

function grille(p, x, y, z, w, h) {
  box(p, x, y, z, w, h, 0.052, soot)
  for (let i = 0; i < 7; i++)
    box(p, x, y - h * 0.43 + i * h * 0.14, z + 0.035, w * 0.93, 0.034, 0.05, zinc).rotation.x =
      -0.24
}

function railing(p, x, y, z, length, alongZ = false) {
  const r = group(p, x, y, z)
  if (alongZ) r.rotation.y = Math.PI / 2
  const bays = Math.ceil(length / 2.6)
  for (let i = 0; i <= bays; i++)
    box(r, -length / 2 + (length * i) / bays, 0.49, 0, 0.061, 0.98, 0.061, zinc)
  for (const h of [0.48, 0.97]) box(r, 0, h, 0, length + 0.05, 0.055, 0.055, zinc)
}

function windowBank(p, x, y, z, w, h, n) {
  box(p, x, y, z, w, h, 0.12, iron)
  for (let i = 0; i < n; i++) {
    const xx = x - w / 2 + ((i + 0.5) * w) / n
    box(p, xx, y, z + 0.07, w / n - 0.09, h - 0.13, 0.03, glass)
    box(p, xx, y + h * 0.09, z + 0.088, w / n - 0.06, 0.042, 0.024, iron)
    box(p, xx, y, z + 0.089, 0.034, h - 0.09, 0.026, iron)
  }
  box(p, x, y - h / 2 - 0.035, z + 0.04, w + 0.14, 0.1, 0.23, zinc)
}

export function dispatchCabin(p, b) {
  const g = group(p, b.x, 0, b.z)
  const { w, d, h } = b
  box(g, 0, h / 2, 0, w - 0.08, h, d - 0.08, cream)
  box(g, 0, 0.58, 0, w - 0.025, 1.16, d - 0.025, seaGreen)
  box(g, 0, 0.105, 0, w, 0.21, d, iron)
  box(g, 0, h - 0.1, 0, w, 0.16, d, iron)
  for (let i = -2; i <= 2; i++) box(g, (i * w) / 6, h - 0.014, 0, 0.032, 0.027, d - 0.085, zinc)
  for (const x of [-2.3, 2.3]) {
    box(g, x, h - 0.01, 0.02, 0.84, 0.018, 0.66, zinc)
    for (let i = 0; i < 7; i++)
      box(g, x - 0.33 + i * 0.11, h - 0.004, 0.02, 0.049, 0.008, 0.54, soot)
  }
  for (const side of [-1, 1]) {
    const f = group(g, 0, 0, side * (d / 2 - 0.09))
    if (side < 0) f.rotation.y = Math.PI
    windowBank(f, -0.48, 2.11, 0, 4.74, 0.96, 4)
    box(f, 2.48, 1.29, 0.045, 1.14, 2.53, 0.075, seaGreen)
    box(f, 2.48, 1.91, 0.09, 0.78, 0.75, 0.025, glass)
    box(f, 2.83, 1.05, 0.1, 0.07, 0.15, 0.02, zinc)
    sign(f, 'DISPATCH', -0.21, 1.32, 0.103, 2.25, 0.25, '#293b39', 0, labels)
    for (const x of [-w / 2 + 0.09, w / 2 - 0.09])
      box(f, x, h * 0.5, 0.015, 0.12, h - 0.16, 0.11, zinc)
  }
  for (const side of [-1, 1]) {
    const end = group(g, side * (w / 2 - 0.09), 0, 0)
    end.rotation.y = (side * Math.PI) / 2
    grille(end, 0, 1.89, 0.015, 1.52, 0.8)
    sign(end, 'C', -0.96, 0.72, 0.099, 0.45, 0.66, '#eddfba', 0, labels)
  }
}

export function powerCabinet(p, b) {
  const g = group(p, b.x, 0, b.z),
    { w, d, h } = b
  box(g, 0, h / 2, 0, w - 0.06, h - 0.06, d - 0.06, solid('#718078'))
  box(g, 0, 0.11, 0, w, 0.22, d, iron)
  box(g, 0, h - 0.08, 0, w, 0.16, d, zinc)
  for (const side of [-1, 1]) {
    const face = group(g, 0, 0, side * (d / 2 - 0.06))
    if (side < 0) face.rotation.y = Math.PI
    for (const x of [-0.51, 0.51]) {
      box(face, x, 1.23, 0.04, 0.97, 1.89, 0.036, seaGreen)
      grille(face, x, 0.86, 0.046, 0.7, 0.59)
      box(face, x + 0.31, 1.44, 0.069, 0.053, 0.22, 0.045, iron)
    }
    sign(face, 'HV', -0.5, 1.8, 0.08, 0.42, 0.25, '#f0cf7d', 0, {
      ...labels,
      width: 160,
      height: 96
    })
  }
  for (const side of [-1, 1]) {
    const face = group(g, side * (w / 2 - 0.08), 0, 0)
    face.rotation.y = (side * Math.PI) / 2
    for (let i = 0; i < 11; i++) box(face, -0.91 + i * 0.18, 1.32, 0.045, 0.065, 1.64, 0.15, iron)
  }
}

export function deploymentBay(p, b) {
  shutter ||= wallFinish('shutter')
  const { w, h, d } = b
  const north = b.z < 0,
    g = group(p, b.x, 0, b.z)
  const enamel = north ? solid('#50756e') : solid('#ac613e')
  box(g, 0, h / 2, 0, w - 0.08, h - 0.04, d - 0.08, solid('#a8a697'))
  for (const side of [-1, 1]) {
    const f = group(g, 0, 0, side * (d / 2 - 0.07))
    if (side < 0) f.rotation.y = Math.PI
    const dir = Math.sign(-b.x) * side,
      door = -dir * 1.04,
      pier = dir * 2.36
    panel(f, door, 1.4, 0.051, 4.55, 2.57, shutter)
    for (const x of [door - 2.29, door + 2.29]) box(f, x, 1.39, 0.055, 0.086, 2.69, 0.08, iron)
    box(f, door, 2.78, 0.045, 4.72, 0.19, 0.12, iron)
    box(f, door, 2.76, 0.104, 0.73, 0.046, 0.02, lamp)
    box(f, pier, 1.54, 0.045, 1.94, 2.97, 0.045, enamel)
    const name = (north ? 'N' : 'S') + (b.x < 0 ? '1' : '2')
    sign(f, name, pier, 1.92, 0.076, 1.53, 1.01, '#eee6ce', 0, {
      ...labels,
      width: 240,
      height: 160
    })
    for (const xx of [-0.84, 0.84]) {
      box(f, pier + xx, 0.26, 0.077, 0.065, 0.35, 0.018, ochre)
      for (const yy of [0.28, 2.84]) box(f, pier + xx, yy, 0.081, 0.047, 0.047, 0.017, zinc)
    }
    sign(f, dir > 0 ? 'EXIT   ›' : '‹   EXIT', pier, 0.97, 0.077, 1.22, 0.31, '#f6e4b9', 0, labels)
    box(f, door, 0.16, 0.06, 4.53, 0.085, 0.08, soot)
    for (const x of [-w / 2 + 0.09, w / 2 - 0.09]) box(f, x, h / 2, 0.026, 0.12, h, 0.11, iron)
  }
  box(g, 0, h - 0.09, 0, w, 0.18, d, iron)
  for (const side of [-1, 1]) {
    const end = group(g, side * (w / 2 - 0.08), 0, 0)
    end.rotation.y = (side * Math.PI) / 2
    grille(end, 0, 1.9, 0.012, 1.16, 0.67)
    box(end, 0, 0.46, 0.054, 1.78, 0.11, 0.045, enamel)
  }
}

export function turbineHall(p) {
  brick ||= wallFinish('brick')
  shutter ||= wallFinish('shutter')
  // Local +Z faces the lane. The raised clerestories break the roofline.
  const g = group(p, 30, 0, 0.8)
  g.rotation.y = -Math.PI / 2
  box(g, 0, 3.76, -0.05, 39, 7.52, 11.9, solid('#9a765d'))
  panel(g, 0, 3.78, 6.008, 39, 7.49, brick)
  box(g, 0, 0.62, 6.045, 39, 1.24, 0.16, solid('#95958b'))
  for (let i = 0; i < 7; i++) {
    const x = (i - 3) * 5.3
    box(g, x - 2.55, 3.83, 6.09, 0.34, 7.67, 0.32, solid('#976348'))
    windowBank(g, x, 5.16, 6.11, 4.44, 2.32, 4)
    if (i === 2 || i === 4) {
      panel(g, x, 1.48, 6.15, 3.46, 2.94, shutter)
      box(g, x, 3.07, 6.27, 3.86, 0.15, 0.8, iron)
    }
  }
  box(g, 0, 7.48, 0, 39.7, 0.27, 12.7, zinc)
  for (let i = -1; i <= 1; i++) {
    const x = i * 11.4
    windowBank(g, x, 8.24, 1.7, 10.7, 1.52, 8)
    const roof = box(g, x, 8.23, -2, 10.96, 0.22, 7.83, solid('#526563'))
    roof.rotation.x = -0.21
  }
  box(g, 0, 6.94, 6.25, 9.6, 0.84, 0.24, seaGreen)
  sign(g, 'TURBINE HALL', 0, 6.96, 6.4, 8.9, 0.65, '#f2e7c9', 0, labels)
  for (const x of [-14.2, 14.2]) {
    rod(g, [x, 0.2, 6.35], [x, 7.36, 6.35], 0.084, zinc, 10)
    for (const y of [1.1, 3.7, 6.9]) box(g, x, y, 6.35, 0.23, 0.07, 0.19, iron)
    cylinder(g, x, 9.7, -3, 1.12, 5, solid('#85766b'), 0.86, 16)
    cylinder(g, x, 12.16, -3, 1.09, 0.24, iron, 1, 16)
  }
}

function hull(parent) {
  // A lofted hull gives the harbor vessel a raked stem, a broad stern and a boot stripe.
  const stations = [
    [-19, 0.17],
    [-16, 2.3],
    [-12, 3.9],
    [-6, 4.4],
    [10, 4.4],
    [16, 3.85],
    [18, 2.9]
  ]
  for (const [bottom, top, lo, hi, mat] of [
    [-2.3, -0.72, 0.78, 0.96, solid('#8f503b')],
    [-0.72, 1.86, 0.96, 1, solid('#354c53')],
    [1.86, 2.06, 1, 1, cream]
  ]) {
    const v = []
    for (let i = 1; i < stations.length; i++)
      for (const side of [-1, 1]) {
        const [za, wa] = stations[i - 1],
          [zb, wb] = stations[i]
        const a = [side * wa * lo, bottom, za],
          b = [side * wb * lo, bottom, zb],
          c = [side * wa * hi, top, za],
          d = [side * wb * hi, top, zb]
        v.push(...(side > 0 ? [a, c, b, b, c, d] : [a, b, c, b, d, c]).flat())
      }
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(v, 3))
    geo.computeVertexNormals()
    geo.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array((v.length / 3) * 2), 2))
    const mesh = new T.Mesh(geo, mat.clone())
    mesh.material.side = T.DoubleSide
    delete mesh.material.userData.batch
    parent.add(mesh)
  }
  const deck = new T.Shape()
  stations.forEach(([z, w], i) => (i ? deck.lineTo(w, -z) : deck.moveTo(w, -z)))
  for (const [z, w] of [...stations].reverse()) deck.lineTo(-w, -z)
  const top = new T.Mesh(new T.ShapeGeometry(deck), iron)
  top.rotation.x = -Math.PI / 2
  top.position.y = 2.05
  parent.add(top)
  box(parent, 0, 0.66, 17.97, 5.8, 2.8, 0.06, solid('#354c53'))
}

export function harbor(p) {
  const ship = group(p, -37, -0.7, -4)
  ship.rotation.y = 0.12
  hull(ship)
  for (const side of [-1, 1]) {
    railing(ship, side * 3.96, 2.07, -0.5, 23, true)
    sign(
      ship,
      'CALDER STAR',
      side * 4.44,
      0.95,
      4,
      6.1,
      0.81,
      '#f2dec1',
      (side * Math.PI) / 2,
      labels
    )
  }
  box(ship, 0, 3.35, 8.4, 6.35, 2.6, 9.1, cream)
  box(ship, 0, 4.69, 8.4, 7.06, 0.17, 9.8, zinc)
  box(ship, 0, 5.58, 7.6, 5.66, 1.73, 6.35, cream)
  for (const side of [-1, 1]) {
    const f = group(ship, side * 2.85, 0, 7.6)
    f.rotation.y = (side * Math.PI) / 2
    windowBank(f, 0, 5.76, 0.01, 5.68, 0.87, 5)
    for (let j = 0; j < 5; j++)
      cylinder(ship, side * 3.2, 3.45, 4.9 + j * 1.46, 0.53, 0.07, soot, 1, 16).rotation.z =
        Math.PI / 2
  }
  box(ship, 0, 6.53, 7.55, 6.18, 0.18, 6.95, seaGreen)
  cylinder(ship, 0, 6.01, 12.2, 1.48, 3.2, ochre, 1, 16)
  cylinder(ship, 0, 7.43, 12.2, 1.52, 0.47, soot, 1, 16)
  rod(ship, [0, 6.55, 8.5], [0, 11.2, 8.5], 0.095, zinc)
  rod(ship, [-2, 9.3, 8.5], [2, 9.3, 8.5], 0.063, cream)
  rod(ship, [-2.8, 6.61, 5.1], [0, 10.9, 8.5], 0.021, soot)
  // Foremast, cable winch and rescue gear give the bow and deckhouse different profiles.
  rod(ship, [0, 2.04, -13], [0, 7.46, -13], 0.114, ochre, 12)
  rod(ship, [0, 6.9, -13], [0, 3.6, -7.4], 0.127, ochre, 12)
  for (const side of [-1, 1]) {
    rod(ship, [side * 2.5, 2.1, -15.5], [0, 7.45, -13], 0.027, iron, 8)
    rod(ship, [0, 7.45, -13], [side * 2.85, 2.1, -9.9], 0.025, iron, 8)
    const life = new T.Mesh(new T.TorusGeometry(0.31, 0.082, 8, 22), solid('#ce6242'))
    life.position.set(side * 3.23, 3.17, 5.9)
    life.rotation.y = (side * Math.PI) / 2
    ship.add(life)
    box(ship, side * 3.2, 3.18, 10.9, 0.07, 1.84, 0.99, seaGreen)
    box(ship, side * 3.26, 3.7, 10.9, 0.05, 0.39, 0.49, glass)
    for (let z = -5; z < 10; z += 3.4) {
      box(ship, side * 4.39, 0.58, z, 0.075, 2.53, 0.044, zinc)
      box(ship, side * 4.4, 1.6, z, 0.15, 0.17, 0.38, iron)
    }
  }
  const drum = cylinder(ship, 0, 2.5, -15, 1.0, 1.68, zinc, 1, 18)
  drum.rotation.z = Math.PI / 2
  for (const x of [-0.83, 0.83])
    cylinder(ship, x, 2.5, -15, 1.24, 0.13, iron, 1, 18).rotation.z = Math.PI / 2
  for (const z of [-9, -3]) {
    box(ship, 0, 2.31, z, 6.25, 0.52, 4.85, seaGreen)
    for (let n = -2; n <= 2; n++) box(ship, n * 1.1, 2.59, z, 0.085, 0.07, 4.6, zinc)
  }
  for (const z of [-18, -4, 12, 21]) {
    box(p, -20.77, -0.89, z, 0.7, 1.96, 0.8, soot)
    cylinder(p, -20.73, 0.12, z, 0.57, 0.51, iron, 1, 16)
    cylinder(p, -20.73, 0.38, z, 0.71, 0.13, ochre, 1, 16)
  }
  for (const [sz, qz] of [
    [-13, -18],
    [14, 21]
  ]) {
    const end = ship.localToWorld(new T.Vector3(3.32, 2.4, sz)).toArray()
    const mid = [(end[0] - 20.73) / 2, -0.42, (end[2] + qz) / 2]
    rod(p, end, mid, 0.05, solid('#80725c'), 8)
    rod(p, mid, [-20.73, 0.23, qz], 0.05, solid('#80725c'), 8)
  }
  return ship
}

export function signalBridge(p) {
  // Both trestles land outside the perimeter. Only the high truss spans the lanes.
  const g = group(p, 0, 0, -3.6)
  for (const side of [-1, 1]) {
    for (const z of [-1.18, 1.18]) {
      const foot = side * 21.7,
        shoulder = side * 19.9
      rod(g, [foot, 0, z], [shoulder, 10.4, z], 0.18, seaGreen, 8)
      box(g, foot, 0.3, z, 0.88, 0.6, 0.84, iron)
    }
    for (let j = 0; j < 3; j++) {
      const x = side * (21.7 - j * 0.55)
      rod(g, [x, j * 3.1, -1.18], [x - side * 0.53, (j + 1) * 3.1, 1.18], 0.09, seaGreen)
    }
  }
  for (const z of [-1.16, 1.16]) {
    for (const h of [9.7, 11.3]) box(g, 0, h, z, 42, 0.2, 0.18, seaGreen)
    for (let i = 0; i < 14; i++) {
      const x = -21 + i * 3
      rod(g, [x, 9.72, z], [x + 1.5, 11.28, z], 0.078, seaGreen, 8)
      rod(g, [x + 1.5, 11.28, z], [x + 3, 9.72, z], 0.078, seaGreen, 8)
    }
  }
  for (let x = -21; x <= 21; x += 3) box(g, x, 9.72, 0, 0.11, 0.14, 2.4, zinc)
  for (const z of [-0.34, 0.35])
    rod(g, [-21, 10.12, z], [21, 10.12, z], 0.22, z < 0 ? zinc : ochre, 12)
  for (const side of [-1, 1]) {
    box(g, 0, 10.47, side * 1.2, 5.6, 1.26, 0.09, seaGreen)
    sign(
      g,
      'DRYDOCK   04',
      0,
      10.47,
      side * 1.27,
      5.05,
      0.82,
      '#f4e5c4',
      side > 0 ? 0 : Math.PI,
      labels
    )
  }
}

// Render the moored vessel once. Each water fragment projects a rippled reflection
// ray onto that side view, avoiding another scene render during play.
function shipReflection(gl, ship) {
  const target = new T.WebGLRenderTarget(512, 224)
  const scene = new T.Scene(),
    copy = ship.clone()
  copy.position.set(0, 0, 0)
  copy.rotation.set(0, 0, 0)
  scene.add(copy)
  scene.add(new T.HemisphereLight('#dbe8e9', '#898e84', 1.7))
  const sun = new T.DirectionalLight('#ffe2bf', 1.75)
  sun.position.set(-1, 1, -1)
  scene.add(sun)
  const eye = new T.OrthographicCamera(-22, 22, 9, -9, 0.1, 85)
  eye.position.set(35, 4.8, 0)
  eye.lookAt(0, 4.8, 0)
  const previous = gl.getRenderTarget(),
    alpha = gl.getClearAlpha(),
    color = gl.getClearColor(new T.Color())
  const shadowUpdate = gl.shadowMap.needsUpdate
  gl.setRenderTarget(target)
  gl.setClearColor(0, 0)
  gl.clear()
  gl.render(scene, eye)
  gl.setRenderTarget(previous)
  gl.setClearColor(color, alpha)
  gl.shadowMap.needsUpdate = shadowUpdate
  return target.texture
}

export function harborWater(scene, gl, ship) {
  const t = { value: 0 }
  const fogC = new T.Color(SKY_PRESETS.drydock.fogHex)
  const fogVec = `vec3(${fogC.r.toFixed(4)}, ${fogC.g.toFixed(4)}, ${fogC.b.toFixed(4)})`
  const water = new T.Mesh(
    new T.PlaneGeometry(140, 185),
    new T.ShaderMaterial({
      uniforms: {
        clock: t,
        uCloudTex: { value: cloudNoiseTexture() },
        shipMap: { value: shipReflection(gl, ship) },
        shipOrigin: { value: ship.position.clone() },
        shipAngle: { value: ship.rotation.y }
      },
      vertexShader: `varying vec3 wp;void main(){vec4 p=modelMatrix*vec4(position,1.);wp=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}`,
      fragmentShader: `varying vec3 wp;uniform float clock; uniform sampler2D uCloudTex; uniform sampler2D shipMap; uniform vec3 shipOrigin; uniform float shipAngle;
    void main(){
      vec2 p = wp.xz;
      vec3 toCam = cameraPosition - wp;
      float dist = length(toCam);
      vec3 eye = toCam / max(dist, 0.0001);
      float nearF = 1.0 - smoothstep(14.0, 88.0, dist);

      // Multi-octave wind-driven harbor chop and fine capillary shimmer
      vec2 w1 = p + vec2(sin(p.y * 0.27 + clock * 0.22) * 0.55, sin(p.x * 0.23 - clock * 0.16) * 0.65);
      float a = sin(w1.x * 2.3 + w1.y * 0.68 + clock * 0.95) * 0.48
        + sin(w1.y * 3.1 - w1.x * 0.78 - clock * 0.74) * 0.30;
      float b = sin(w1.x * 7.8 + w1.y * 2.1 + clock * 1.42 + 1.6 * a) * 0.5
        + cos(w1.y * 9.4 - w1.x * 3.8 - clock * 1.65) * 0.5;
      float cap = sin(dot(p, vec2(15.2, 8.7)) + clock * 2.6 + b) * 0.5
        + cos(dot(p, vec2(-11.4, 16.3)) - clock * 2.2) * 0.5;
      vec3 n = normalize(vec3(
        0.095 * a + 0.048 * b + 0.022 * cap * nearF,
        1.0,
        0.072 * cos(w1.y * 2.1 - clock * 0.9) + 0.042 * b - 0.020 * cap * nearF
      ));

      // Physical Schlick Fresnel with live drifting cloud reflections and deep harbor absorption
      float ndv = max(dot(n, eye), 0.0);
      float fresnel = 0.026 + 0.974 * pow(1.0 - ndv, 4.3);
      vec3 sunDir = ${SUN_DIR_GLSL};
      vec3 reflDir = reflect(-eye, n);
      float reflH = max(reflDir.y, 0.02);
      vec3 skyRefl = mix(vec3(0.64, 0.59, 0.50), vec3(0.14, 0.31, 0.45), smoothstep(0.0, 0.55, reflH));
      vec2 cUV = reflDir.xz / (reflH + 0.22) * 0.28 + vec2(clock * 0.0038, -clock * 0.0019);
      vec2 cRef = texture2D(uCloudTex, cUV).rg;
      float cMask = smoothstep(0.46, 0.78, cRef.r * 0.65 + cRef.g * 0.35) * smoothstep(0.04, 0.24, reflH);
      skyRefl = mix(skyRefl, vec3(0.92, 0.86, 0.76), cMask * 0.38);
      vec3 deepWater = vec3(0.014, 0.064, 0.080);
      vec3 shallowScatter = vec3(0.042, 0.155, 0.148);
      float sss = pow(max(dot(-eye, sunDir + n * 0.4), 0.0), 3.0) * 0.42;
      vec3 col = mix(deepWater + shallowScatter * sss, skyRefl, clamp(fresnel * 1.08, 0.0, 0.95));

      // Crisp HDR golden sun sparkle path on ripples
      vec3 halfVec = normalize(eye + sunDir);
      float ndh = max(dot(n, halfVec), 0.0);
      col += vec3(2.25, 1.58, 0.84) * pow(ndh, 220.0) + vec3(0.48, 0.34, 0.19) * pow(ndh, 30.0) * 0.44;

      // Hull shadow & moored Calder Star rippled reflection
      float shade = smoothstep(4.0, 8.6, abs(p.x + 37.0 + 0.12 * (p.y + 4.0))) + smoothstep(15.0, 23.0, abs(p.y + 4.0));
      col *= mix(0.54, 1.0, min(1.0, shade));
      vec3 beam = vec3(cos(shipAngle), 0.0, -sin(shipAngle)), keel = vec3(sin(shipAngle), 0.0, cos(shipAngle));
      vec3 ray = reflect(-eye, normalize(vec3(n.x * 0.46, 1.0, n.z * 0.46)));
      float along = dot(shipOrigin + beam * 3.85 - wp, beam) / min(-0.001, dot(ray, beam));
      vec3 local = wp + ray * along - shipOrigin;
      vec2 uv = vec2(0.5 - dot(local, keel) / 44.0, 0.5 + (local.y - 4.8) / 18.0);
      vec4 reflection = texture2D(shipMap, clamp(uv, 0.0, 1.0));
      if (along > 0.0 && dot(ray, beam) < 0.0 && all(greaterThan(uv, vec2(0.0))) && all(lessThan(uv, vec2(1.0))))
        col = mix(col, reflection.rgb * 0.76, reflection.a * (0.22 + 0.66 * fresnel));

      // Gentle lapping shoreline foam & ambient shadow right along the east quay wall (x = -20.1)
      float wallDist = max(0.0, -20.1 - p.x);
      float wallAO = smoothstep(0.0, 2.8, wallDist);
      col *= mix(0.64, 1.0, wallAO);
      float lap = sin(p.y * 1.9 + clock * 1.8) * 0.25 + sin(p.y * 5.2 - clock * 2.4) * 0.15;
      float foam = (1.0 - smoothstep(0.08, 0.75 + lap, wallDist)) * (0.55 + 0.45 * sin(p.y * 7.5 + clock * 2.1));
      col = mix(col, vec3(0.78, 0.82, 0.79), clamp(foam * 0.66, 0.0, 0.74));

      // Match Drydock atmospheric exponential fog with subtle warm Mie sun inscattering
      float fogAmt = 1.0 - exp(-pow(dist * ${SKY_PRESETS.drydock.fogDensity.toFixed(4)}, 2.0));
      float sunInscatter = pow(max(dot(-eye, sunDir), 0.0), 4.5);
      vec3 fogCol = ${fogVec} + vec3(0.22, 0.15, 0.08) * sunInscatter;
      col = mix(col, fogCol, clamp(fogAmt, 0.0, 0.96));

      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
    })
  )
  water.rotation.x = -Math.PI / 2
  water.position.set(-88, -1.75, 0)
  scene.add(water)
  return t
}

export function quayFloor(p) {
  const grate = canvasSurface(128, 256, (c, w, h) => {
    c.fillStyle = '#4b504b'
    c.fillRect(0, 0, w, h)
    for (let y = 5; y < h; y += 13)
      for (const x of [10, 68]) {
        c.fillStyle = '#242e2d'
        c.fillRect(x, y, 49, 7)
        c.fillStyle = '#8a8a78'
        c.fillRect(x, y + 7, 49, 1)
      }
  })
  grate.wrapS = grate.wrapT = T.RepeatWrapping
  grate.repeat.set(1, 22)
  const mat = new T.MeshStandardMaterial({
    map: grate,
    bumpMap: grate,
    bumpScale: 0.03,
    roughness: 0.5,
    metalness: 0.58,
    envMapIntensity: 1.0
  })
  for (const x of [-17.54, 17.54]) {
    const strip = panel(p, x, 0.012, 0, 0.36, 47.5, mat)
    strip.rotation.x = -Math.PI / 2
  }
  for (const side of [-1, 1]) {
    const route = group(p, side * 17.9, 0.018, side * 9)
    route.rotation.x = -Math.PI / 2
    if (side < 0) route.rotation.z = Math.PI
    sign(route, side < 0 ? 'QUAY' : 'HALL', 0, 0, 0, 1.49, 0.52, '#c7b98e', 0, { brightness: 0.68 })
    for (const z of [-1, 1]) {
      const chevron = box(route, z * 0.21, 0.6, 0.001, 0.49, 0.095, 0.01, ochre)
      chevron.rotation.z = -z * 0.49
    }
  }
}
