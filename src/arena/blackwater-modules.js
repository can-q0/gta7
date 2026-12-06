// Reusable modular brutalist hydroelectric / industrial asset kit for Blackwater Dam:
// Concrete/steel structures, yellow overhead bridge crane, hydro-turbines, workshop props,
// modern administrative desks, detailed 6x6 armored personnel carriers (APCs) with interior
// & hinged rear doors, instanced swaying pine forest, and the monumental hydroelectric dam.
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { bake, box, cylinder, flare, group, neon, panel, point, rod, solid } from '../geometry.js'
import { canvasSurface } from '../art.js'
import { SKY_PRESETS, SUN_DIR_GLSL } from './atmosphere.js'
import { blackwaterArchitecturalPBR, blackwaterWindowGlass } from './quay-materials.js'

export const BLACKWATER_PALETTE = {
  concrete: solid('#72797a'),
  concreteDark: solid('#4b5255'),
  concreteLight: solid('#8e9698'),
  officeWall: solid('#979ea0'),
  charcoal: solid('#1f2528'),
  steelDark: solid('#232b2f', 'metal'),
  steelMid: solid('#3c464b', 'metal'),
  steelLight: solid('#6f7b80', 'metal'),
  cladding: solid('#2a3236', 'metal'),
  forestMetal: solid('#27392c', 'metal'),
  apcOlive: solid('#2f3f33', 'metal'),
  apcCharcoal: solid('#293135', 'metal'),
  apcInterior: solid('#5a676b', 'metal'),
  apcFloor: solid('#4a5559', 'metal'),
  apcSeat: solid('#2d3336'),
  industrialYellow: solid('#c99c38'),
  mutedYellow: solid('#b58b2d', 'metal'),
  toolRed: solid('#8d362b', 'metal'),
  copper: solid('#9c6b42', 'metal'),
  pipeGreen: solid('#354f3d', 'metal'),
  pipeYellow: solid('#c29836', 'metal'),
  warmGlow: neon('#ffad4d', 1.9),
  warmSoft: neon('#ffc478', 1.35),
  officeLight: neon('#e0f0ee', 1.55),
  headlight: neon('#fff2d6', 2.8),
  cyanScreen: neon('#65d6c5', 1.2),
  amberScreen: neon('#e3ad4b', 1.15),
  redBeacon: neon('#ff3b30', 2.3)
}

const signCache = new Map()

// Crisp fictional BLACKWATER HYDROELECTRIC / SECTOR BW-04 signage texture (cached per text/style)
export function blackwaterSignPanel(
  parent,
  {
    code = 'BW-04',
    title = 'INDUSTRIAL HALL',
    sub = 'SECTOR A · TURBINE FLOOR',
    accent = '#c99c38',
    x = 0,
    y = 0,
    z = 0,
    w = 3.4,
    h = 0.74,
    rotY = 0
  }
) {
  const key = `${code}|${title}|${sub}|${accent}`
  let mat = signCache.get(key)
  if (!mat) {
    const tex = canvasSurface(512, 128, (c, cw, ch) => {
      c.fillStyle = '#181e20'
      c.fillRect(0, 0, cw, ch)
      c.fillStyle = accent
      c.fillRect(0, 0, 14, ch)
      c.fillRect(0, ch - 6, cw, 6)
      // Industrial hazard stripes on right end
      c.fillStyle = '#242c2f'
      c.fillRect(24, 18, 98, ch - 40)
      c.fillStyle = accent
      c.font = '800 33px Condensed, sans-serif'
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.fillText(code, 73, ch * 0.49)
      c.textAlign = 'left'
      c.fillStyle = '#e7ecea'
      c.font = '800 40px Condensed, sans-serif'
      c.fillText(title, 138, 52, cw - 154)
      c.fillStyle = '#9aa8a4'
      c.font = '600 20px Barlow, sans-serif'
      c.fillText(sub, 138, 92, cw - 154)
    })
    mat = new T.MeshStandardMaterial({
      map: tex,
      roughness: 0.44,
      metalness: 0.16,
      emissive: new T.Color('#1a2224'),
      emissiveMap: tex,
      emissiveIntensity: 0.36
    })
    signCache.set(key, mat)
  }
  return panel(parent, x, y, z, w, h, mat, rotY)
}

// Reusable industrial stepped staircase matching any shared ramp spec 1:1
export function blackwaterStaircase(parent, r) {
  const g = group(parent)
  const steps = Math.max(10, Math.round(Math.abs(r.yHigh - r.yLow) / 0.24))
  const spanZ = r.highEnd - r.lowEnd
  const stepZ = spanZ / steps
  const stepH = (r.yHigh - r.yLow) / steps
  const treadMat =
    r.surface === 'concrete' || r.surface === 'wet-concrete'
      ? BLACKWATER_PALETTE.concreteDark
      : BLACKWATER_PALETTE.steelMid

  for (let i = 0; i < steps; i++) {
    const f = (i + 0.5) / steps
    const sy = r.yLow + (r.yHigh - r.yLow) * f
    const sz = r.lowEnd + spanZ * f
    box(g, r.x, sy - stepH * 0.5, sz, r.w - 0.16, stepH, Math.abs(stepZ), treadMat)
    // Muted industrial yellow safety nosing strictly above tread top
    box(
      g,
      r.x,
      sy + 0.014,
      sz - Math.sign(spanZ) * Math.abs(stepZ) * 0.4,
      r.w - 0.28,
      0.024,
      0.075,
      i === 0 || i === steps - 1 ? BLACKWATER_PALETTE.industrialYellow : BLACKWATER_PALETTE.steelLight
    )
  }
  for (const side of [-1, 1]) {
    const sx = r.x + side * (r.w / 2 - 0.06)
    rod(g, [sx, r.yLow - 0.16, r.lowEnd], [sx, r.yHigh - 0.16, r.highEnd], 0.1, BLACKWATER_PALETTE.steelDark, 6)
    rod(g, [sx, r.yLow + 0.98, r.lowEnd], [sx, r.yHigh + 0.98, r.highEnd], 0.036, BLACKWATER_PALETTE.mutedYellow, 6)
    rod(g, [sx, r.yLow + 0.52, r.lowEnd], [sx, r.yHigh + 0.52, r.highEnd], 0.024, BLACKWATER_PALETTE.steelMid, 6)
    for (let k = 0; k <= 3; k++) {
      const f = k / 3
      const py = r.yLow + (r.yHigh - r.yLow) * f
      const pz = r.lowEnd + spanZ * f
      box(g, sx, py + 0.49, pz, 0.055, 0.96, 0.055, BLACKWATER_PALETTE.steelDark)
    }
  }
  return g
}

// Reusable brutalist concrete/steel safety railing segment (zero corner z-fighting)
export function blackwaterRailing(parent, b, glassMat = null) {
  const g = group(parent)
  const isX = b.w >= b.d
  const len = isX ? b.w : b.d
  const h = b.y1 - b.y0
  const baseY = b.y0
  const curbH = b.paint === 'concrete' ? 0.42 : 0.24
  box(g, b.x, baseY + curbH / 2, b.z, b.w, curbH, b.d, BLACKWATER_PALETTE.concreteDark)
  box(g, b.x, b.y1 - 0.04, b.z, isX ? len : 0.11, 0.08, isX ? 0.11 : len, BLACKWATER_PALETTE.steelDark)
  box(
    g,
    b.x,
    baseY + curbH + (h - curbH) * 0.5,
    b.z,
    isX ? len - 0.14 : 0.045,
    0.045,
    isX ? 0.045 : len - 0.14,
    b.zone === 'Industrial Hall' || b.zone === 'Maintenance Workshop'
      ? BLACKWATER_PALETTE.mutedYellow
      : BLACKWATER_PALETTE.steelLight
  )
  const postH = Math.max(0.1, h - curbH - 0.08)
  const postY = baseY + curbH + postH / 2
  const count = Math.max(2, Math.round(len / 2.3))
  for (let i = 0; i <= count; i++) {
    const t = -0.5 + i / count
    const px = isX ? b.x + t * (len - 0.16) : b.x
    const pz = isX ? b.z : b.z + t * (len - 0.16)
    box(g, px, postY, pz, 0.08, postH, 0.08, BLACKWATER_PALETTE.steelDark)
  }
  if (glassMat && h > 0.85) {
    const pane = new T.Mesh(new T.PlaneGeometry(Math.max(0.2, len - 0.2), postH - 0.02), glassMat)
    pane.position.set(b.x, postY, b.z)
    if (!isX) pane.rotation.y = Math.PI / 2
    pane.renderOrder = 3
    return { g, pane }
  }
  return { g, pane: null }
}

// Reusable heavy industrial doorway surround strictly inset inside opening (zero coplanar wall overlap!)
export function blackwaterDoorFrame(
  parent,
  x,
  y,
  z,
  width,
  height,
  rotY = 0,
  accent = BLACKWATER_PALETTE.industrialYellow,
  thick = 0.72
) {
  const g = group(parent, x, y, z)
  g.rotation.y = rotY
  const jambW = Math.min(0.26, width * 0.11)
  box(g, -width / 2 + jambW / 2 + 0.005, height / 2, 0, jambW, height, thick, BLACKWATER_PALETTE.steelDark)
  box(g, width / 2 - jambW / 2 - 0.005, height / 2, 0, jambW, height, thick, BLACKWATER_PALETTE.steelDark)
  box(g, 0, height + 0.16, 0, width - 0.01, 0.32, thick + 0.08, BLACKWATER_PALETTE.steelMid)
  box(g, 0, height + 0.16, thick / 2 + 0.075, width * 0.65, 0.08, 0.04, accent)
  box(g, 0, height + 0.16, -thick / 2 - 0.075, width * 0.65, 0.08, 0.04, accent)
  return g
}

// Reusable architectural window strip with single-plane rain-tinted glass & vertical mullions
export function blackwaterWindowStrip(
  glassGroup,
  frameGroup,
  x,
  y0,
  y1,
  z,
  len,
  axis = 'x',
  glassMat = blackwaterWindowGlass()
) {
  const h = y1 - y0
  const cy = (y0 + y1) / 2
  const isX = axis === 'x'
  const pane = new T.Mesh(new T.PlaneGeometry(len, h - 0.02), glassMat)
  pane.position.set(x, cy, z)
  if (!isX) pane.rotation.y = Math.PI / 2
  pane.renderOrder = 3
  glassGroup.add(pane)
  const bays = Math.max(2, Math.round(len / 3.2))
  for (let i = 0; i <= bays; i++) {
    const t = -0.5 + i / bays
    const mx = isX ? x + t * (len - 0.14) : x
    const mz = isX ? z : z + t * (len - 0.14)
    box(frameGroup, mx, cy, mz, isX ? 0.12 : 0.2, h - 0.02, isX ? 0.2 : 0.12, BLACKWATER_PALETTE.steelDark)
  }
  box(frameGroup, x, y0 + h * 0.66, z, isX ? len - 0.04 : 0.1, 0.075, isX ? 0.1 : len - 0.04, BLACKWATER_PALETTE.steelDark)
}

// Recessed stormwater drainage channel grate on wet concrete courtyards & terrace
export function blackwaterDrainGrate(parent, x, y, z, w, d) {
  box(parent, x, y + 0.012, z, w, 0.024, d, BLACKWATER_PALETTE.steelDark)
  const alongZ = d >= w
  const count = Math.max(4, Math.round((alongZ ? d : w) / 0.35))
  for (let i = 0; i < count; i++) {
    const f = -0.45 + (i / Math.max(1, count - 1)) * 0.9
    box(
      parent,
      alongZ ? x : x + f * w,
      y + 0.028,
      alongZ ? z + f * d : z,
      alongZ ? w - 0.1 : 0.06,
      0.014,
      alongZ ? 0.06 : d - 0.1,
      BLACKWATER_PALETTE.steelLight
    )
  }
}

// Monumental fictional hydro-generator turbine assembly inside Industrial Hall (matches solid hitbox)
export function blackwaterTurbine(parent, b, beacons = null) {
  const g = group(parent)
  const h = b.y1 - b.y0
  // Heavy concrete isolation plinth
  box(g, b.x, b.y0 + 0.22, b.z, b.w, 0.44, b.d, BLACKWATER_PALETTE.concreteDark)
  // Dark metallic generator stator body + muted yellow safety band
  box(g, b.x, b.y0 + h * 0.48, b.z, b.w - 0.24, h * 0.56, b.d - 0.28, BLACKWATER_PALETTE.steelMid)
  box(g, b.x, b.y0 + 0.56, b.z, b.w - 0.14, 0.16, b.d - 0.18, BLACKWATER_PALETTE.industrialYellow)
  // Giant horizontal cylindrical turbine rotor drum & copper exciter collar
  const drum = cylinder(
    g,
    b.x,
    b.y0 + h * 0.72,
    b.z,
    b.w * 0.68,
    b.d * 0.76,
    BLACKWATER_PALETTE.steelDark,
    1,
    16
  )
  drum.rotation.x = Math.PI / 2
  const collar = cylinder(
    g,
    b.x,
    b.y0 + h * 0.72,
    b.z,
    b.w * 0.72,
    0.55,
    BLACKWATER_PALETTE.copper,
    1,
    16
  )
  collar.rotation.x = Math.PI / 2
  // Twin vertical high-pressure penstock intake manifolds & yellow service pipes
  for (const sz of [-0.32, 0.32]) {
    cylinder(g, b.x - b.w * 0.28, b.y1 + 0.55, b.z + sz * b.d, 0.44, 1.2, BLACKWATER_PALETTE.steelLight, 0.95, 12)
  }
  rod(
    g,
    [b.x + b.w * 0.32, b.y1 + 0.18, b.z - b.d * 0.42],
    [b.x + b.w * 0.32, b.y1 + 0.18, b.z + b.d * 0.42],
    0.1,
    BLACKWATER_PALETTE.pipeYellow,
    8
  )
  if (beacons) {
    const bMat = neon('#ffad38', 2.2)
    const lamp = new T.Mesh(new T.SphereGeometry(0.12, 10, 8), bMat)
    lamp.position.set(b.x + b.w * 0.32, b.y1 + 0.32, b.z)
    beacons.push({ mesh: lamp, mat: bMat, phase: b.z * 0.6, speed: 3.4, color: new T.Color('#ffad38') })
    return lamp
  }
  return null
}

// Animated yellow double-girder overhead bridge crane spanning the double-height Industrial Hall!
export function blackwaterOverheadCrane(animParent, centerX, railY, spanW = 21.6) {
  const bridge = group(animParent, centerX, railY, 0)
  const yellowMat = new T.MeshStandardMaterial({ color: '#c99c38', roughness: 0.44, metalness: 0.32 })
  const darkSteel = new T.MeshStandardMaterial({ color: '#242c30', roughness: 0.38, metalness: 0.72 })
  const cableMat = new T.MeshStandardMaterial({ color: '#58646a', roughness: 0.4, metalness: 0.8 })
  // Twin yellow box-girders spanning hall width
  for (const gz of [-0.72, 0.72]) {
    box(bridge, 0, 0, gz, spanW, 0.85, 0.44, yellowMat)
    box(bridge, 0, 0.46, gz, spanW - 0.4, 0.1, 0.52, darkSteel)
  }
  // End trucks riding the east & west wall crane rails
  for (const gx of [-spanW / 2 + 0.25, spanW / 2 - 0.25]) {
    box(bridge, gx, -0.05, 0, 0.65, 0.95, 2.6, darkSteel)
  }
  // Yellow catwalk service rail & underslung operator cab
  box(bridge, -spanW * 0.32, -1.05, 0.85, 1.9, 1.35, 1.4, yellowMat)
  box(bridge, -spanW * 0.32, -0.95, 0.14, 1.45, 0.72, 0.06, neon('#84b8be', 0.45))

  // Animated hoist trolley sliding gently East-West along the girders + hanging hook block
  const trolley = group(bridge, 0, 0.55, 0)
  box(trolley, 0, 0.12, 0, 2.2, 0.48, 1.85, darkSteel)
  cylinder(trolley, 0, 0.25, 0, 0.75, 1.4, yellowMat, 1, 12).rotation.z = Math.PI / 2
  // Twin steel hoist cables descending 3.1m to yellow heavy hook block (always cleanly above L2 headroom!)
  for (const cx of [-0.28, 0.28]) {
    rod(trolley, [cx, -0.1, 0], [cx, -2.85, 0], 0.028, cableMat, 6)
  }
  box(trolley, 0, -2.95, 0, 0.92, 0.52, 0.46, yellowMat)
  box(trolley, 0, -3.32, 0, 0.24, 0.32, 0.22, darkSteel)

  return {
    bridge,
    trolley,
    update(time) {
      // Slow smooth decorative industrial travel along the high ceiling (cleanly above L2 headroom)
      bridge.position.z = 1.0 + Math.sin(time * 0.085) * 12.0
      trolley.position.x = Math.cos(time * 0.13) * (spanW * 0.22)
    }
  }
}

// Weathered dark forest-green & charcoal shipping/equipment container for Central Courtyard
export function blackwaterContainer(parent, b) {
  const g = group(parent)
  const h = b.y1 - b.y0
  const cy = b.y0 + h / 2
  const bodyMat = b.x < 0 ? BLACKWATER_PALETTE.forestMetal : BLACKWATER_PALETTE.cladding
  box(g, b.x, cy, b.z, b.w - 0.1, h - 0.12, b.d - 0.1, bodyMat)
  box(g, b.x, b.y0 + 0.06, b.z, b.w, 0.12, b.d, BLACKWATER_PALETTE.steelDark)
  box(g, b.x, b.y1 - 0.06, b.z, b.w, 0.12, b.d, BLACKWATER_PALETTE.steelDark)
  // Corrugated vertical steel ribs proudly recessed on long sides + muted yellow stencil stripe
  const ribs = Math.max(4, Math.round(b.d / 0.85))
  for (let i = 0; i < ribs; i++) {
    const rz = b.z - b.d / 2 + 0.45 + (i / Math.max(1, ribs - 1)) * (b.d - 0.9)
    for (const sx of [-1, 1]) {
      box(g, b.x + sx * (b.w / 2 - 0.02), cy, rz, 0.06, h - 0.34, 0.16, BLACKWATER_PALETTE.steelMid)
    }
  }
  box(g, b.x, b.y0 + h * 0.72, b.z, b.w + 0.02, 0.14, b.d * 0.32, BLACKWATER_PALETTE.industrialYellow)
  return g
}

// Industrial maintenance workbench with steel top, tool rack & lower storage shelf
export function blackwaterWorkbench(parent, b) {
  const g = group(parent)
  const h = b.y1 - b.y0
  // Corner legs + lower shelf + thick oiled steel worktop
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      box(g, b.x + sx * (b.w / 2 - 0.12), b.y0 + h * 0.42, b.z + sz * (b.d / 2 - 0.12), 0.14, h * 0.84, 0.14, BLACKWATER_PALETTE.steelDark)
    }
  }
  box(g, b.x, b.y0 + 0.34, b.z, b.w - 0.24, 0.1, b.d - 0.24, BLACKWATER_PALETTE.steelMid)
  box(g, b.x, b.y1 - 0.1, b.z, b.w, 0.2, b.d, BLACKWATER_PALETTE.steelLight)
  box(g, b.x, b.y0 + h * 0.62, b.z, b.w - 0.4, h * 0.3, b.d - 0.32, BLACKWATER_PALETTE.toolRed)
  return g
}

// Industrial mechanics tool cabinets & metal storage shelving
export function blackwaterToolCabinet(parent, b) {
  const g = group(parent)
  const h = b.y1 - b.y0
  box(g, b.x, b.y0 + h / 2, b.z, b.w - 0.1, h - 0.12, b.d - 0.1, BLACKWATER_PALETTE.steelDark)
  box(g, b.x, b.y1 - 0.06, b.z, b.w, 0.12, b.d, BLACKWATER_PALETTE.steelMid)
  // Stacked red & yellow tool drawer fronts along inner face
  const bays = Math.max(2, Math.round(b.d / 1.8))
  for (let i = 0; i < bays; i++) {
    const bz = b.z - b.d / 2 + 0.9 + i * (b.d / bays)
    box(
      g,
      b.x - b.w / 2 + 0.02,
      b.y0 + h * 0.45,
      bz,
      0.08,
      h * 0.7,
      1.35,
      i % 2 === 0 ? BLACKWATER_PALETTE.toolRed : BLACKWATER_PALETTE.industrialYellow
    )
  }
  return g
}

// Fictional hydraulic pump / press assembly inside Maintenance Workshop
export function blackwaterMachinery(parent, b, beacons = null) {
  const g = group(parent)
  const h = b.y1 - b.y0
  box(g, b.x, b.y0 + 0.2, b.z, b.w, 0.4, b.d, BLACKWATER_PALETTE.concreteDark)
  box(g, b.x, b.y0 + h * 0.52, b.z, b.w - 0.35, h * 0.68, b.d - 0.35, BLACKWATER_PALETTE.forestMetal)
  box(g, b.x, b.y1 - 0.22, b.z, b.w - 0.2, 0.24, b.d - 0.2, BLACKWATER_PALETTE.industrialYellow)
  cylinder(g, b.x, b.y1 + 0.22, b.z, 0.65, 0.5, BLACKWATER_PALETTE.steelLight, 1, 12)
  if (beacons) {
    const bMat = neon('#ffad38', 2.0)
    const lamp = new T.Mesh(new T.SphereGeometry(0.1, 8, 6), bMat)
    lamp.position.set(b.x + b.w * 0.3, b.y1 + 0.18, b.z)
    beacons.push({ mesh: lamp, mat: bMat, phase: b.x * 0.5, speed: 3.1, color: new T.Color('#ffad38') })
    return lamp
  }
  return null
}

// Modern Operations Building hydro-control console island with glowing displays
export function blackwaterControlDesk(parent, b) {
  const g = group(parent)
  const h = b.y1 - b.y0
  const baseH = h * 0.68
  box(g, b.x, b.y0 + baseH / 2, b.z, b.w - 0.24, baseH, b.d - 0.24, BLACKWATER_PALETTE.charcoal)
  box(g, b.x, b.y0 + baseH + 0.06, b.z, b.w, 0.12, b.d, BLACKWATER_PALETTE.steelLight)
  const count = Math.max(2, Math.round(b.w / 1.2))
  for (let i = 0; i < count; i++) {
    const t = -0.5 + (i + 0.5) / count
    const mx = b.x + t * (b.w - 0.6)
    box(g, mx, b.y0 + h * 0.92, b.z, 0.82, 0.36, 0.09, BLACKWATER_PALETTE.charcoal)
    box(g, mx, b.y0 + h * 0.93, b.z + 0.06, 0.72, 0.26, 0.025, i % 2 ? BLACKWATER_PALETTE.cyanScreen : BLACKWATER_PALETTE.amberScreen)
    box(g, mx, b.y0 + h * 0.93, b.z - 0.06, 0.72, 0.26, 0.025, BLACKWATER_PALETTE.cyanScreen)
  }
  return g
}

// Sleek administrative conference table for Operations L1 meeting room
export function blackwaterConferenceTable(parent, b) {
  const g = group(parent)
  const h = b.y1 - b.y0
  box(g, b.x - b.w * 0.32, b.y0 + h * 0.42, b.z, 0.36, h * 0.84, b.d * 0.62, BLACKWATER_PALETTE.steelDark)
  box(g, b.x + b.w * 0.32, b.y0 + h * 0.42, b.z, 0.36, h * 0.84, b.d * 0.62, BLACKWATER_PALETTE.steelDark)
  box(g, b.x, b.y1 - 0.08, b.z, b.w, 0.16, b.d, BLACKWATER_PALETTE.cladding)
  box(g, b.x, b.y1 + 0.02, b.z, b.w * 0.55, 0.04, b.d * 0.32, BLACKWATER_PALETTE.cyanScreen)
  return g
}

// Operations telemetry server rack bank
export function blackwaterServerRack(parent, b) {
  const g = group(parent)
  const h = b.y1 - b.y0
  const bodyH = Math.max(0.2, h - 0.16)
  box(g, b.x, b.y0 + bodyH / 2, b.z, b.w - 0.08, bodyH, b.d - 0.08, BLACKWATER_PALETTE.charcoal)
  box(g, b.x, b.y1 - 0.08, b.z, b.w, 0.16, b.d, BLACKWATER_PALETTE.steelMid)
  const alongZ = b.d >= b.w
  const count = Math.max(2, Math.round((alongZ ? b.d : b.w) / 1.15))
  for (let i = 0; i < count; i++) {
    const t = -0.5 + (i + 0.5) / count
    const rx = alongZ ? b.x : b.x + t * (b.w - 0.28)
    const rz = alongZ ? b.z + t * (b.d - 0.28) : b.z
    for (const side of [-1, 1]) {
      const ox = alongZ ? side * (b.w / 2 - 0.005) : 0
      const oz = alongZ ? 0 : side * (b.d / 2 - 0.005)
      box(
        g,
        rx + ox,
        b.y0 + h * 0.72,
        rz + oz,
        alongZ ? 0.04 : 0.46,
        0.07,
        alongZ ? 0.46 : 0.04,
        i % 2 ? BLACKWATER_PALETTE.cyanScreen : BLACKWATER_PALETTE.amberScreen
      )
    }
  }
  return g
}

// Industrial ruggedized equipment crate
export function blackwaterCrate(parent, b) {
  const g = group(parent)
  const h = b.y1 - b.y0
  const cy = b.y0 + h / 2
  const innerH = Math.max(0.2, h - 0.32)
  const bodyMat = Math.abs(Math.round(b.x + b.z)) % 2 === 0 ? BLACKWATER_PALETTE.forestMetal : BLACKWATER_PALETTE.steelMid
  box(g, b.x, b.y0 + 0.08, b.z, b.w, 0.16, b.d, BLACKWATER_PALETTE.steelDark)
  box(g, b.x, b.y1 - 0.08, b.z, b.w, 0.16, b.d, BLACKWATER_PALETTE.steelDark)
  box(g, b.x, cy, b.z, b.w - 0.18, Math.max(0.16, innerH - 0.02), b.d - 0.18, bodyMat)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      box(g, b.x + sx * (b.w / 2 - 0.07), cy, b.z + sz * (b.d / 2 - 0.07), 0.14, innerH, 0.14, BLACKWATER_PALETTE.steelDark)
    }
  }
  box(g, b.x, cy + innerH * 0.14, b.z, b.w - 0.08, 0.12, b.d * 0.28, BLACKWATER_PALETTE.industrialYellow)
  return g
}

// Industrial HVAC exhaust ventilation unit with animated rotating fan blades
export function blackwaterVentUnit(staticParent, animParent, x, y, z, scale = 1, rotY = 0) {
  const g = group(staticParent, x, y, z)
  g.rotation.y = rotY
  box(g, 0, 0.62 * scale, 0, 2.2 * scale, 1.24 * scale, 1.8 * scale, BLACKWATER_PALETTE.steelMid)
  box(g, 0, 1.26 * scale, 0, 2.28 * scale, 0.08 * scale, 1.88 * scale, BLACKWATER_PALETTE.steelDark)
  cylinder(g, 0, 0.65 * scale, 0.92 * scale, 0.98 * scale, 0.14 * scale, BLACKWATER_PALETTE.steelDark, 1, 14).rotation.x = Math.PI / 2

  const fan = group(animParent, x, y + 0.65 * scale, z)
  fan.rotation.y = rotY
  const rotor = group(fan, 0, 0, 0.94 * scale)
  const bladeMat = new T.MeshStandardMaterial({ color: '#1b2225', roughness: 0.44, metalness: 0.72 })
  for (let i = 0; i < 4; i++) {
    const bw = group(rotor)
    bw.rotation.z = (i * Math.PI) / 2
    box(bw, 0.22 * scale, 0, 0, 0.4 * scale, 0.13 * scale, 0.025 * scale, bladeMat).rotation.x = 0.28
  }
  return rotor
}

// Hooded industrial floodlight with soft additive wet-air bloom halo
export function blackwaterFloodlight(staticParent, glowParent, x, y, z, rotY = 0, size = 2.6, color = '#ffad4d') {
  const g = group(staticParent, x, y, z)
  g.rotation.y = rotY
  box(g, 0, 0, 0, 0.74, 0.22, 0.34, BLACKWATER_PALETTE.steelDark)
  box(g, 0, -0.1, 0.04, 0.58, 0.08, 0.24, neon(color, 2.2))
  flare(glowParent, x, y - 0.14, z, color, size, 0.34)
}

// ============================================================================
// DETAILED 6x6 ARMORED PERSONNEL CARRIER (APC) WITH SPACIOUS WALK-IN INTERIOR,
// LARGE ARMORED VIEWPORTS, HINGED REAR DOUBLE-DOORS & DEPLOYING BOARDING RAMP!
// Local frame matches parked apcCollider 1:1:
//   Nose: z = -3.6, Cab bulkhead: z = -1.4, Rear doors: z = +3.6, Ramp: z = +3.6..+4.92
//   Width: ±1.55 (inner walls ±1.25), Interior floor top: y = 0.36, Ceiling: y = 2.58, Roof top: y = 2.85
// ============================================================================
export function blackwaterAPC(scene, { id = 'BW-01', accent = '#c99c38', darkTone = false } = {}) {
  const root = group(scene)
  const bodySusp = group(root) // Suspension pitch, roll & road bounce group
  const hull = group(bodySusp)
  const armorMat = darkTone ? BLACKWATER_PALETTE.apcCharcoal : BLACKWATER_PALETTE.apcOlive
  const accentMat = solid(accent)
  const glassMat = blackwaterWindowGlass()

  // Lower armored V-hull belly & walk-in troop deck (floor top strictly at y = 0.36 = BLACKWATER_APC_FLOOR_Y!)
  box(hull, 0, 0.26, -0.05, 2.74, 0.18, 7.0, BLACKWATER_PALETTE.steelDark)
  box(hull, 0, 0.35, 1.1, 2.52, 0.02, 5.0, BLACKWATER_PALETTE.apcFloor) // Walk-in anti-slip metal troop deck
  // High-visibility muted-yellow interior aisle exit strips guiding riders cleanly out the rear doors!
  for (const ax of [-0.46, 0.46]) {
    box(hull, ax, 0.365, 1.1, 0.07, 0.01, 4.6, BLACKWATER_PALETTE.industrialYellow)
  }
  // Rear boarding threshold plate (z = 3.55, y = 0.365)
  box(hull, 0, 0.366, 3.52, 2.38, 0.016, 0.16, BLACKWATER_PALETTE.industrialYellow)

  // Forward armored engine bay & sloped ballistic cab nose (z: -3.6 .. -1.4, matches front apcCollider!)
  box(hull, 0, 1.14, -2.5, 3.04, 1.56, 2.18, armorMat)
  const glacis = box(hull, 0, 1.98, -2.98, 2.76, 0.22, 1.42, armorMat)
  glacis.rotation.x = 0.3
  // Armored forward driver cabin upper armor (z: -2.35 .. -1.38)
  box(hull, 0, 2.34, -1.86, 2.86, 0.94, 1.02, armorMat)
  // Reinforced armored cab windshield (tinted reflective armor glass)
  const wind = box(hull, 0, 2.34, -2.4, 2.3, 0.54, 0.08, neon('#7fa6ad', 0.54))
  wind.rotation.x = -0.22
  // Heavy front ram bumper, grille louvres, tow hooks & bright LED headlights!
  box(hull, 0, 0.72, -3.64, 3.12, 0.38, 0.26, BLACKWATER_PALETTE.steelDark)
  box(hull, 0, 1.38, -3.6, 1.54, 0.52, 0.08, BLACKWATER_PALETTE.charcoal)
  for (const sx of [-1.08, 1.08]) {
    box(hull, sx, 1.38, -3.62, 0.42, 0.22, 0.1, BLACKWATER_PALETTE.headlight)
    box(hull, sx, 0.68, -3.78, 0.18, 0.18, 0.14, accentMat)
  }

  // Spacious 5.0m Troop Compartment Side Armor Walls (z: -1.4 .. +3.6, x: ±1.40, thick 0.28)
  // Two huge eye-level ballistic side windows per side (z: -0.55..1.15 & 1.55..3.20, y: 1.38..2.22)!
  for (const sx of [-1.4, 1.4]) {
    const signX = Math.sign(sx)
    // Lower side ballistic hull & recessed wheel-arch skirts (y: 0.36..1.38)
    box(hull, sx, 0.87, 1.1, 0.26, 1.02, 5.0, armorMat)
    // Bright legible tactical interior wall liner below & above side windows (so inside-car POV pops!)
    box(hull, sx - signX * 0.135, 0.87, 1.1, 0.03, 1.0, 4.92, BLACKWATER_PALETTE.apcInterior)
    box(hull, sx - signX * 0.135, 2.395, 1.1, 0.03, 0.35, 4.92, BLACKWATER_PALETTE.apcInterior)
    // Exterior muted yellow/forest convoy stripe cleanly proud of side armor
    box(hull, sx + signX * 0.145, 1.2, 1.1, 0.04, 0.16, 4.7, accentMat)
    // Upper armored cant rail (y: 2.22..2.58)
    box(hull, sx, 2.4, 1.1, 0.26, 0.36, 5.0, armorMat)
    // Armored side pillars framing the two large 1.7m panoramic troop windows!
    box(hull, sx, 1.8, -0.975, 0.26, 0.84, 0.85, armorMat)
    box(hull, sx, 1.8, 1.35, 0.26, 0.84, 0.4, armorMat)
    box(hull, sx, 1.8, 3.4, 0.26, 0.84, 0.4, armorMat)
    // Interior bright steel window surround trim so window frames silhouette cleanly from inside!
    box(hull, sx - signX * 0.135, 1.8, 1.35, 0.04, 0.84, 0.36, BLACKWATER_PALETTE.steelLight)
    box(hull, sx - signX * 0.135, 1.8, 3.4, 0.04, 0.84, 0.36, BLACKWATER_PALETTE.steelLight)
    // Exterior side stowage rails & rear red tail lamps
    rod(hull, [sx + signX * 0.18, 2.52, -1.2], [sx + signX * 0.18, 2.52, 3.42], 0.032, BLACKWATER_PALETTE.steelLight, 6)
    box(hull, sx * 0.96, 1.24, 3.63, 0.24, 0.18, 0.08, BLACKWATER_PALETTE.redBeacon)

    // --- HIGH-DETAIL WALK-IN TROOP INTERIOR ---
    // Folding tactical side benches tucked neatly along inner walls (x = ±1.04, leaves wide 1.72m center aisle!)
    box(hull, sx - signX * 0.36, 0.78, 1.05, 0.38, 0.08, 4.15, BLACKWATER_PALETTE.apcSeat)
    box(hull, sx - signX * 0.2, 1.1, 1.05, 0.08, 0.46, 4.15, BLACKWATER_PALETTE.apcSeat)
    for (const lz of [-0.7, 0.5, 1.7, 2.9]) {
      box(hull, sx - signX * 0.36, 0.56, lz, 0.07, 0.38, 0.07, BLACKWATER_PALETTE.steelLight)
    }
    // Interior vertical armored ribs & brushed aluminum overhead grab rails with hanging straps!
    for (const rz of [-0.55, 1.35, 3.35]) {
      box(hull, sx - signX * 0.16, 1.5, rz, 0.08, 2.15, 0.12, BLACKWATER_PALETTE.steelDark)
    }
    rod(hull, [sx - signX * 0.68, 2.34, -1.0], [sx - signX * 0.68, 2.34, 3.3], 0.028, BLACKWATER_PALETTE.steelLight, 6)
    for (const sz of [-0.2, 0.9, 2.0, 3.0]) {
      box(hull, sx - signX * 0.68, 2.22, sz, 0.035, 0.2, 0.05, BLACKWATER_PALETTE.industrialYellow)
    }
  }

  // Interior forward separation bulkhead (z = -1.36) with bright tactical convoy telemetry displays!
  box(hull, 0, 1.48, -1.36, 2.52, 2.24, 0.12, BLACKWATER_PALETTE.apcInterior)
  box(hull, 0, 1.78, -1.28, 1.1, 0.52, 0.05, BLACKWATER_PALETTE.charcoal)
  box(hull, 0, 1.78, -1.25, 0.96, 0.4, 0.02, BLACKWATER_PALETTE.amberScreen)
  box(hull, -0.78, 1.78, -1.26, 0.32, 0.34, 0.03, BLACKWATER_PALETTE.cyanScreen)
  box(hull, 0.78, 1.78, -1.26, 0.32, 0.34, 0.03, BLACKWATER_PALETTE.cyanScreen)

  // Armored Roof (y: 2.58..2.85, matches apcCollider roof 1:1!), bright interior ceiling ribs & warm LED strips!
  box(hull, 0, 2.715, 0.75, 3.08, 0.27, 5.7, armorMat)
  box(hull, 0, 2.575, 1.1, 2.52, 0.02, 4.98, BLACKWATER_PALETTE.apcInterior) // Bright ceiling liner
  for (const rz of [-0.6, 0.45, 1.5, 2.55, 3.46]) {
    box(hull, 0, 2.51, rz, 2.52, 0.1, 0.14, BLACKWATER_PALETTE.steelDark)
  }
  // Low-profile rooftop comms hatch & dual flexible whip antennas
  cylinder(hull, 0, 2.96, -0.3, 1.38, 0.26, BLACKWATER_PALETTE.steelDark, 0.9, 12)
  rod(hull, [-1.22, 2.85, 3.1], [-1.35, 4.45, 3.35], 0.02, BLACKWATER_PALETTE.steelLight, 5)
  rod(hull, [1.22, 2.85, 3.1], [1.32, 4.2, 3.28], 0.02, BLACKWATER_PALETTE.steelLight, 5)
  // Warm interior overhead cabin light strips (clearly visible framing the roof in inside-car POV!)
  box(hull, 0, 2.54, 0.0, 0.28, 0.04, 1.35, BLACKWATER_PALETTE.warmSoft)
  box(hull, 0, 2.54, 2.05, 0.28, 0.04, 1.35, BLACKWATER_PALETTE.warmSoft)
  // Rear doorway armored header lintel (y: 2.38..2.58, leaving clean 2.02m tall x 2.48m wide rear exit!)
  box(hull, 0, 2.48, 3.56, 2.52, 0.2, 0.16, BLACKWATER_PALETTE.steelDark)
  box(hull, 0, 2.39, 3.46, 2.2, 0.05, 0.04, BLACKWATER_PALETTE.industrialYellow)

  // Side tactical ID placards
  blackwaterSignPanel(hull, {
    code: id,
    title: 'BLACKWATER CONVOY',
    sub: 'ARMORED TRANSPORT · 6x6',
    accent,
    x: -1.56,
    y: 0.88,
    z: 1.1,
    w: 2.3,
    h: 0.4,
    rotY: -Math.PI / 2
  })
  blackwaterSignPanel(hull, {
    code: id,
    title: 'BLACKWATER CONVOY',
    sub: 'ARMORED TRANSPORT · 6x6',
    accent,
    x: 1.56,
    y: 0.88,
    z: 1.1,
    w: 2.3,
    h: 0.4,
    rotY: Math.PI / 2
  })

  // Heavy-duty 6x6 axle differentials & coil suspension arms under chassis
  const axleZs = [-2.25, 0.35, 2.32]
  for (const az of axleZs) {
    rod(hull, [-1.2, 0.54, az], [1.2, 0.54, az], 0.09, BLACKWATER_PALETTE.steelDark, 8)
    for (const sx of [-1, 1]) {
      rod(hull, [sx * 1.05, 0.56, az], [sx * 0.88, 1.0, az], 0.065, BLACKWATER_PALETTE.mutedYellow, 6)
    }
  }

  bake(hull, true)
  hull.traverse((o) => {
    if (!o.isMesh) return
    o.castShadow = o.receiveShadow = true
    if (['matte', 'metal'].includes(o.material.userData.batch)) {
      o.material = blackwaterArchitecturalPBR(o.material, { wetWall: true, localSpace: true })
    }
  })

  // Bright, warm, cinematic troop-bay interior illumination so every bench, wall, window & squadmate reads cleanly!
  point(bodySusp, '#ffb464', 8.5, 8.2, 0, 2.34, 0.3)
  point(bodySusp, '#ffbe78', 8.0, 8.2, 0, 2.34, 2.4)
  flare(bodySusp, -1.08, 1.38, -3.7, '#fff0cc', 2.8, 0.56)
  flare(bodySusp, 1.08, 1.38, -3.7, '#fff0cc', 2.8, 0.56)

  // Diegetic rear-door status beacon lamp above rear exit (glows amber in transit -> turns crisp green when doors open!)
  const doorLampMat = neon('#ff9d38', 2.2)
  const doorLamp = new T.Mesh(new T.BoxGeometry(0.46, 0.09, 0.08), doorLampMat)
  doorLamp.position.set(0, 2.38, 3.42)
  bodySusp.add(doorLamp)

  // Large panoramic side ballistic viewport glass panes (single-plane -> zero sorting flicker!)
  for (const sx of [-1.4, 1.4]) {
    for (const [vz, vw] of [
      [0.3, 1.7],
      [2.375, 1.65]
    ]) {
      const pane = new T.Mesh(new T.PlaneGeometry(vw, 0.84), glassMat)
      pane.position.set(sx, 1.8, vz)
      pane.rotation.y = Math.PI / 2
      pane.renderOrder = 3
      bodySusp.add(pane)
    }
  }

  // Six rugged rotating 6x6 off-road armored wheels (radius 0.54m matches wheelSpin = dist / 0.54 exactly!)
  const wheels = []
  const tireMat = new T.MeshStandardMaterial({ color: '#171b1c', roughness: 0.82, metalness: 0.08 })
  const hubMat = new T.MeshStandardMaterial({ color: '#424e52', roughness: 0.42, metalness: 0.72 })
  const lugMat = new T.MeshStandardMaterial({ color: '#262d30', roughness: 0.74, metalness: 0.16 })
  for (const az of axleZs) {
    for (const sx of [-1.52, 1.52]) {
      const wPivot = group(root, sx, 0.54, az)
      const tire = new T.Mesh(new T.CylinderGeometry(0.54, 0.54, 0.38, 18), tireMat)
      tire.rotation.z = Math.PI / 2
      tire.castShadow = tire.receiveShadow = true
      wPivot.add(tire)
      const hub = new T.Mesh(new T.CylinderGeometry(0.3, 0.3, 0.41, 10), hubMat)
      hub.rotation.z = Math.PI / 2
      wPivot.add(hub)
      const bar = new T.Mesh(new T.BoxGeometry(0.44, 0.48, 0.1), lugMat)
      wPivot.add(bar)
      wheels.push(wPivot)
    }
  }

  // Animated hinged heavy armored rear double-doors with LARGE eye-level ballistic windows!
  // Clear 2.48m doorway (hinges at ±1.24, z = 3.60) so players walk straight out unobstructed!
  const doorArmorMat = new T.MeshStandardMaterial({
    color: darkTone ? '#283034' : '#2f3f33',
    roughness: 0.46,
    metalness: 0.62
  })
  const doorInnerMat = new T.MeshStandardMaterial({
    color: '#5a676b',
    roughness: 0.52,
    metalness: 0.38
  })
  const doorTrimMat = new T.MeshStandardMaterial({ color: '#1f262a', roughness: 0.44, metalness: 0.72 })
  const stripeMat = new T.MeshStandardMaterial({ color: accent, roughness: 0.48, metalness: 0.18 })
  const makeRearDoor = (side) => {
    const hinge = group(bodySusp, side * 1.24, 1.37, 3.6)
    const leaf = group(hinge, -side * 0.61, 0, 0)
    // Lower solid ballistic plate (y local: -1.01..-0.01 -> world 0.36..1.36)
    box(leaf, 0, -0.51, 0, 1.2, 1.0, 0.12, doorArmorMat)
    // Bright interior armor panel & bright yellow hydraulic release bar clearly visible inside the cabin!
    box(leaf, 0, -0.51, -0.068, 1.12, 0.92, 0.02, doorInnerMat)
    box(leaf, -side * 0.22, -0.18, -0.095, 0.54, 0.075, 0.045, stripeMat)
    // Upper header (y local: +0.85..+1.02 -> world 2.22..2.39) & slim window side posts
    box(leaf, 0, 0.93, 0, 1.2, 0.18, 0.12, doorArmorMat)
    box(leaf, -side * 0.51, 0.42, 0, 0.18, 0.86, 0.12, doorArmorMat)
    box(leaf, side * 0.51, 0.42, 0, 0.18, 0.86, 0.12, doorArmorMat)
    // Interior bright frame trim around rear window
    box(leaf, 0, 0.93, -0.066, 1.12, 0.14, 0.02, doorInnerMat)
    // Exterior convoy accent stripe + rear handle
    box(leaf, 0, -0.2, 0.072, 1.12, 0.14, 0.025, stripeMat)
    box(leaf, -side * 0.38, -0.2, 0.09, 0.08, 0.28, 0.05, doorTrimMat)
    // Large 0.86m x 0.84m ballistic observation window (clear sightline out the rear even before doors open!)
    const rearGlass = new T.Mesh(new T.PlaneGeometry(0.86, 0.84), glassMat)
    rearGlass.position.set(0, 0.42, 0)
    rearGlass.renderOrder = 3
    leaf.add(rearGlass)
    return hinge
  }
  const doorLeft = makeRearDoor(-1)
  const doorRight = makeRearDoor(1)

  // Deploying heavy ribbed steel rear boarding ramp (slides out from under floor & tilts down to tarmac y=0.0!)
  // Matches shared/blackwater.js ramps[6..7] (z: 29.1..30.4, y: 0.0..0.36) 1:1 when deployed!
  const rampPivot = group(bodySusp, 0, 0.36, 3.6)
  const rampDeck = group(rampPivot, 0, 0, 0)
  const rampSteelMat = new T.MeshStandardMaterial({ color: '#394348', roughness: 0.58, metalness: 0.65 })
  const rampRibMat = new T.MeshStandardMaterial({ color: '#242b2e', roughness: 0.65, metalness: 0.72 })
  box(rampDeck, 0, -0.03, 0.68, 2.34, 0.06, 1.36, rampSteelMat)
  for (let i = 0; i < 5; i++) {
    box(rampDeck, 0, 0.008, 0.18 + i * 0.25, 2.18, 0.018, 0.055, rampRibMat)
  }
  for (const sx of [-1.12, 1.12]) {
    box(rampDeck, sx, 0.014, 0.68, 0.08, 0.028, 1.32, stripeMat)
  }

  return {
    root,
    bodySusp,
    setState({ x, z, yaw, wheelSpin = 0, doorOpen = 1, bounce = 0, pitch = 0, roll = 0 }) {
      root.position.set(x, 0, z)
      root.rotation.y = yaw
      bodySusp.position.y = bounce
      bodySusp.rotation.x = pitch
      bodySusp.rotation.z = roll
      for (let i = 0; i < wheels.length; i++) {
        wheels[i].rotation.x = -wheelSpin
      }
      const d = Math.max(0, Math.min(1, doorOpen))
      const smoothD = d * d * (3 - 2 * d)
      const swing = smoothD * 2.02
      doorLeft.rotation.y = -swing
      doorRight.rotation.y = swing
      // Boarding ramp telescopes cleanly out from under floor deck and lowers onto wet tarmac!
      const rampSlide = Math.min(1, smoothD * 1.45)
      const rampTilt = Math.max(0, (smoothD - 0.15) / 0.85)
      rampPivot.position.z = 2.22 + rampSlide * 1.38
      rampPivot.position.y = 0.28 + rampSlide * 0.08
      rampPivot.rotation.x = rampTilt * 0.265
      rampPivot.visible = rampSlide > 0.02
      // Diegetic cabin door status beacon: amber while driving -> crisp emerald green once doors unlock!
      doorLampMat.color.set(d > 0.35 ? '#48e68a' : '#ff9d38').multiplyScalar(2.2)
    }
  }
}

// ============================================================================
// INSTANCED SWAYING PINE FOREST (500+ VARIED CONIFERS IN ONLY 2 DRAW CALLS!)
// ============================================================================
export function blackwaterPineForest(scene, trees = []) {
  if (!trees.length) return { setQuality() {}, update() {} }
  const count = trees.length

  // 1. Dark wet bark trunk geometry
  const trunkGeo = new T.CylinderGeometry(0.14, 0.34, 1.0, 6)
  trunkGeo.translate(0, 0.5, 0)
  const trunkMat = new T.MeshStandardMaterial({
    color: '#2e251e',
    roughness: 0.94,
    metalness: 0.02,
    envMapIntensity: 0.4
  })

  // 2. Multi-tiered realistic conifer pine crown merged into 1 indexed buffer geometry
  const tiers = [
    { r: 1.0, h: 0.46, y: 0.38 },
    { r: 0.8, h: 0.42, y: 0.62 },
    { r: 0.56, h: 0.38, y: 0.84 },
    { r: 0.32, h: 0.28, y: 1.02 }
  ]
  const tierGeos = tiers.map((t) => {
    const g = new T.ConeGeometry(t.r, t.h, 7, 1)
    g.translate(0, t.y, 0)
    return g.toNonIndexed()
  })
  const crownGeo = mergeGeometries(tierGeos, false)
  tierGeos.forEach((g) => g.dispose())

  const uTime = { value: 0 }
  const crownMat = new T.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.80,
    metalness: 0.02,
    envMapIntensity: 0.56
  })
  // GPU vertex wind sway + organic rain-damp conifer needle shading & inner branch self-shadowing!
  crownMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uTime
    shader.vertexShader =
      'uniform float uTime; varying vec3 vPinePos; varying float vPineH;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vPineH = transformed.y;
        float swayH = max(0.0, transformed.y - 0.25);
        vec3 instOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        float windPh = instOrigin.x * 0.13 + instOrigin.z * 0.11;
        transformed.x += sin(uTime * 1.35 + windPh) * 0.032 * swayH * swayH;
        transformed.z += cos(uTime * 1.05 + windPh * 1.3) * 0.024 * swayH * swayH;
        vPinePos = (instanceMatrix * vec4(transformed, 1.0)).xyz;`
      )
    shader.fragmentShader =
      'varying vec3 vPinePos; varying float vPineH;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float boughBand = fract(vPineH * 5.2);
        float branchAO = 0.62 + 0.38 * smoothstep(0.05, 0.72, boughBand);
        float needleTex = sin(vPinePos.x * 9.5 + vPinePos.z * 7.8) * cos(vPinePos.y * 12.0 - vPinePos.x * 6.2);
        float crownLift = 0.74 + 0.36 * clamp(vPineH, 0.0, 1.15);
        diffuseColor.rgb *= branchAO * crownLift * (1.0 + needleTex * 0.14);`
      )
  }
  crownMat.customProgramCacheKey = () => 'BlackwaterPineSwayV2'

  const trunkInst = new T.InstancedMesh(trunkGeo, trunkMat, count)
  const crownInst = new T.InstancedMesh(crownGeo, crownMat, count)
  trunkInst.castShadow = false
  trunkInst.receiveShadow = true
  crownInst.castShadow = false
  crownInst.receiveShadow = true

  const palette = [
    new T.Color('#182c1f'),
    new T.Color('#1e3625'),
    new T.Color('#25402c'),
    new T.Color('#1c3328'),
    new T.Color('#2b4630')
  ]
  const dummy = new T.Object3D()
  const col = new T.Color()

  for (let i = 0; i < count; i++) {
    const tr = trees[i]
    const h = tr.h
    const r = tr.r
    // Trunk
    dummy.position.set(tr.x, tr.y, tr.z)
    dummy.rotation.set(tr.leanX || 0, tr.rot || 0, tr.leanZ || 0)
    dummy.scale.set(r * 0.42, h * 0.48, r * 0.42)
    dummy.updateMatrix()
    trunkInst.setMatrixAt(i, dummy.matrix)
    // Crown
    dummy.scale.set(r, h, r)
    dummy.updateMatrix()
    crownInst.setMatrixAt(i, dummy.matrix)
    col.copy(palette[i % palette.length]).multiplyScalar(tr.shade || 1)
    crownInst.setColorAt(i, col)
  }
  trunkInst.instanceMatrix.needsUpdate = true
  crownInst.instanceMatrix.needsUpdate = true
  if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true
  scene.add(trunkInst, crownInst)

  return {
    trunkInst,
    crownInst,
    setQuality(level) {
      const frac = level === 'low' ? 0.45 : level === 'high' ? 1.0 : 0.74
      const n = Math.max(1, Math.floor(count * frac))
      trunkInst.count = n
      crownInst.count = n
    },
    update(time) {
      uTime.value = time % 1200
    }
  }
}

// ============================================================================
// MONUMENTAL CONCRETE HYDROELECTRIC DAM, ANIMATED SPILLWAYS & RESERVOIR WATER
// Purely decorative background landmark towering north of the complex (z ~ -102)!
// ============================================================================
export function blackwaterDamMonolith(scene, glowParent) {
  const damGroup = group(scene)
  const fogC = new T.Color(SKY_PRESETS.blackwater.fogHex)
  const fogVec = `vec3(${fogC.r.toFixed(4)}, ${fogC.g.toFixed(4)}, ${fogC.b.toFixed(4)})`

  // 1. Curved Massive Brutalist Concrete Gravity-Arch Dam Wall (17 segmented monolith piers!)
  // Spans x = -192..+192, curving smoothly north-inward around z = -118, rising y = -28..+48 (76m tall!)
  const segments = 17
  const spanX = 384
  const baseY = -28
  const crestY = 48
  const damH = crestY - baseY // 76m!
  const damArchZ = (x) => -118 - (1 - Math.pow(Math.min(1, Math.abs(x) / 196), 2)) * 20

  for (let i = 0; i < segments; i++) {
    const f = (i + 0.5) / segments - 0.5
    const x = f * spanX
    const z = damArchZ(x)
    const segW = spanX / segments + 1.4
    // Tangent yaw along the arch curve
    const dzdx = (damArchZ(x + 2) - damArchZ(x - 2)) / 4
    const yaw = -Math.atan(dzdx)

    const pier = group(damGroup, x, 0, z)
    pier.rotation.y = yaw
    // Stepped battered downstream concrete monolith (wider at base, monumental upward taper)
    box(pier, 0, baseY + damH * 0.24, 3.6, segW, damH * 0.48, 22, BLACKWATER_PALETTE.concreteDark)
    box(pier, 0, baseY + damH * 0.62, 0.8, segW, damH * 0.42, 16, BLACKWATER_PALETTE.concrete)
    box(pier, 0, crestY - 6.0, -1.6, segW, 12.0, 11.5, BLACKWATER_PALETTE.concreteLight)
    // Vertical architectural concrete buttress ribs between monolith blocks
    box(pier, -segW * 0.46, baseY + damH * 0.5, 4.8, 2.2, damH, 8.2, BLACKWATER_PALETTE.concreteDark)
    // Upper crest roadway deck, guard parapets & warm yellow dam crest floodlights
    box(pier, 0, crestY + 0.6, -1.8, segW + 0.2, 1.2, 12.8, BLACKWATER_PALETTE.steelDark)
    box(pier, 0, crestY + 1.7, 4.2, segW + 0.2, 1.1, 0.7, BLACKWATER_PALETTE.concreteLight)
    if (i % 2 === 1) {
      // Warm amber crest roadway light standards visible through early-morning mist
      box(pier, 0, crestY + 4.4, 3.5, 0.35, 5.2, 0.35, BLACKWATER_PALETTE.steelMid)
      box(pier, 0, crestY + 6.9, 3.8, 1.1, 0.38, 0.55, BLACKWATER_PALETTE.warmGlow)
    }
    // Lower powerhouse turbine gallery windows along dam toe
    if (Math.abs(i - 8) >= 3 && Math.abs(i - 8) <= 6) {
      box(pier, 0, baseY + 11.5, 14.9, segW * 0.72, 5.2, 0.6, BLACKWATER_PALETTE.steelDark)
      box(pier, 0, baseY + 11.5, 15.25, segW * 0.58, 2.4, 0.3, BLACKWATER_PALETTE.warmSoft)
    }
  }

  // Monumental crest intake gatehouse & yellow gantry crane atop Blackwater Dam crest
  const gateZ = damArchZ(0) - 2.0
  box(damGroup, 0, crestY + 5.2, gateZ, 32, 9.2, 10.5, BLACKWATER_PALETTE.concrete)
  box(damGroup, 0, crestY + 10.1, gateZ, 33, 0.9, 11.2, BLACKWATER_PALETTE.steelDark)
  box(damGroup, 0, crestY + 5.8, gateZ + 5.4, 24, 2.4, 0.3, BLACKWATER_PALETTE.warmSoft)
  // Iconic yellow dam crest gantry crane towering at x = -48
  const crX = -48
  const crZ = damArchZ(crX) - 1.5
  box(damGroup, crX, crestY + 6.5, crZ, 9.5, 11.5, 7.5, BLACKWATER_PALETTE.industrialYellow)
  box(damGroup, crX, crestY + 12.6, crZ, 12.5, 1.4, 8.2, BLACKWATER_PALETTE.steelDark)

  // High-voltage transmission towers atop dam wings carrying power cables across canyon
  for (const tx of [-95, 95]) {
    const tz = damArchZ(tx) - 2.5
    rod(damGroup, [tx - 2.4, crestY + 1, tz], [tx - 0.8, crestY + 24, tz], 0.25, BLACKWATER_PALETTE.steelMid, 5)
    rod(damGroup, [tx + 2.4, crestY + 1, tz], [tx + 0.8, crestY + 24, tz], 0.25, BLACKWATER_PALETTE.steelMid, 5)
    box(damGroup, tx, crestY + 18, tz, 9.5, 0.55, 0.55, BLACKWATER_PALETTE.steelLight)
    box(damGroup, tx, crestY + 23, tz, 7.2, 0.55, 0.55, BLACKWATER_PALETTE.steelLight)
  }

  // Soft warm glow halos along the dam crest & powerhouse visible from Panoramic Terrace & Courtyard
  for (const fx of [-84, -42, 0, 42, 84]) {
    flare(glowParent, fx, crestY + 6.8, damArchZ(fx) + 4.5, '#ffbe6c', 12.5, 0.34)
  }

  bake(damGroup, true)
  damGroup.traverse((o) => {
    if (!o.isMesh) return
    o.receiveShadow = true
    if (['matte', 'metal'].includes(o.material.userData.batch)) {
      o.material = blackwaterArchitecturalPBR(o.material, { wetWall: true, localSpace: false })
    }
  })

  // 2. Animated Cascading Spillway Waterfalls (4 massive chutes plunging down the central dam face!)
  const uTime = { value: 0 }
  const waterfallMat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    uniforms: { uTime },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vWorld;
      uniform float uTime;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      void main() {
        vec2 uv = vec2(vUv.x * 5.0, vUv.y * 10.0 + uTime * 3.8);
        float flow1 = noise(uv);
        float flow2 = noise(uv * 2.2 + vec2(1.7, uTime * 2.4));
        float streak = smoothstep(0.24, 0.78, flow1 * 0.62 + flow2 * 0.42);
        // Thick frothy whitewater near spillway lip & plunge base
        float lipFoam = smoothstep(0.84, 1.0, vUv.y) * 0.65;
        float baseFoam = (1.0 - smoothstep(0.0, 0.28, vUv.y)) * 0.85;
        float edge = smoothstep(0.0, 0.14, vUv.x) * (1.0 - smoothstep(0.86, 1.0, vUv.x));
        vec3 col = mix(vec3(0.42, 0.52, 0.54), vec3(0.86, 0.92, 0.93), clamp(streak + lipFoam + baseFoam, 0.0, 1.0));
        float dist = length(cameraPosition - vWorld);
        float fogAmt = 1.0 - exp(-pow(dist * ${SKY_PRESETS.blackwater.fogDensity.toFixed(4)}, 1.75));
        col = mix(col, ${fogVec}, clamp(fogAmt, 0.0, 0.92));
        float alpha = edge * (0.62 + 0.32 * streak + baseFoam * 0.25);
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.94));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  })
  const chuteGeo = new T.PlaneGeometry(12.5, 72, 4, 8)
  for (const sx of [-32, -11, 11, 32]) {
    const cz = damArchZ(sx) + 8.6
    const chute = new T.Mesh(chuteGeo, waterfallMat)
    chute.position.set(sx, 9.5, cz)
    chute.rotation.x = -0.155
    chute.renderOrder = 2
    scene.add(chute)
  }

  // 3. Lightweight Reflective Overcast Reservoir & Tailrace River Water (1 shader, zero render-to-texture cost!)
  const waterMat = new T.ShaderMaterial({
    uniforms: { uTime },
    vertexShader: `
      varying vec3 vWorld;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec3 vWorld;
      uniform float uTime;
      void main() {
        vec2 p = vWorld.xz;
        vec3 toCam = cameraPosition - vWorld;
        float dist = length(toCam);
        vec3 v = toCam / max(dist, 0.001);
        float nearF = 1.0 - smoothstep(40.0, 260.0, dist);
        // Gentle overcast ripples & downstream river flow
        vec2 r1 = vec2(sin(p.x * 0.55 + p.y * 0.42 - uTime * 1.4), cos(p.x * 0.48 - p.y * 0.62 - uTime * 1.6));
        vec2 r2 = vec2(sin(p.x * 1.8 - p.y * 1.4 - uTime * 2.5), cos(p.x * 1.6 + p.y * 2.1 - uTime * 2.2));
        vec3 n = normalize(vec3(0.0, 1.0, 0.0) + vec3(r1.x, 0.0, r1.y) * 0.055 * nearF + vec3(r2.x, 0.0, r2.y) * 0.025 * nearF);
        float ndv = max(0.0, dot(n, v));
        float fresnel = 0.03 + 0.97 * pow(1.0 - ndv, 4.2);
        vec3 reflDir = reflect(-v, n);
        // Dark overcast slate-green reservoir body reflecting misty dawn clouds
        vec3 deepWater = vec3(0.042, 0.072, 0.068);
        vec3 skyRefl = mix(vec3(0.46, 0.53, 0.53), vec3(0.18, 0.25, 0.28), smoothstep(0.0, 0.55, max(reflDir.y, 0.0)));
        vec3 c = mix(deepWater, skyRefl, clamp(fresnel * 1.05, 0.0, 0.88));
        // Subtle soft morning highlight
        vec3 halfV = normalize(v + ${SUN_DIR_GLSL});
        c += vec3(0.32, 0.36, 0.36) * pow(max(dot(n, halfV), 0.0), 48.0);
        // Churning whitewater plunge foam immediately downstream of the 4 spillways (z ~ -124..-100)
        float plunge = (1.0 - smoothstep(0.0, 26.0, abs(p.y + 112.0))) * (1.0 - smoothstep(30.0, 58.0, abs(p.x))) * step(vWorld.y, 0.0);
        float foamNoise = 0.5 + 0.5 * sin(p.x * 0.9 + p.y * 1.1 - uTime * 3.4);
        c = mix(c, vec3(0.74, 0.80, 0.80), clamp(plunge * (0.45 + 0.45 * foamNoise), 0.0, 0.85));

        float fogAmt = 1.0 - exp(-pow(dist * ${SKY_PRESETS.blackwater.fogDensity.toFixed(4)}, 1.75));
        c = mix(c, ${fogVec}, clamp(fogAmt, 0.0, 0.96));
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  })
  // Giant high reservoir lake behind the dam (y = +38, z = -128..-490)
  const reservoir = new T.Mesh(new T.PlaneGeometry(580, 380), waterMat)
  reservoir.rotation.x = -Math.PI / 2
  reservoir.position.set(0, 38.0, -310)
  scene.add(reservoir)
  // Deep forested gorge tailrace river flowing below the Panoramic Terrace & dam base (y = -25.5)
  const tailrace = new T.Mesh(new T.PlaneGeometry(360, 260), waterMat)
  tailrace.rotation.x = -Math.PI / 2
  tailrace.position.set(-18, -25.5, -26)
  scene.add(tailrace)

  return {
    update(time) {
      uTime.value = time % 1200
    }
  }
}
