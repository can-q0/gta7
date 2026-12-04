// Reusable modular European alpine / military-industrial architectural asset kit.
// Designed for high visual fidelity, clean competitive readability, and static batching.
import * as T from 'three'
import { bake, box, cylinder, flare, group, neon, panel, rod, solid } from '../geometry.js'
import { canvasSurface } from '../art.js'
import { alpineArchitecturalPBR, alpineWindowGlass } from './quay-materials.js'

export const ALPINE_PALETTE = {
  concrete: solid('#8e9aa3'),
  concreteDark: solid('#5a6670'),
  concreteLight: solid('#aeb8c0'),
  steelDark: solid('#222c34', 'metal'),
  steelMid: solid('#3d4b56', 'metal'),
  steelLight: solid('#7c8b96', 'metal'),
  cladding: solid('#2c3640', 'metal'),
  snow: solid('#e7f0f6'),
  safetyAmber: solid('#e39736'),
  hazardDark: solid('#1e252b'),
  crateOlive: solid('#4d5e58'),
  crateSlate: solid('#546470'),
  copper: solid('#b57c4b', 'metal'),
  pipeYellow: solid('#d69f38', 'metal'),
  pipeBlue: solid('#4c7b96', 'metal'),
  warmGlow: neon('#ffa84c', 1.9),
  warmSoft: neon('#ffbe73', 1.35),
  cyanScreen: neon('#6ce0f5', 1.25),
  amberScreen: neon('#ffad52', 1.2),
  redBeacon: neon('#ff3b30', 2.4)
}

const signCache = new Map()

// Crisp fictional Helvetia Research Corp / Station K-2840 signage texture (cached per text/style)
export function alpineSignPanel(
  parent,
  {
    code = 'S-01',
    title = 'CABLE STATION',
    sub = 'LVL +01 · 2,840M',
    accent = '#e89b3c',
    x = 0,
    y = 0,
    z = 0,
    w = 3.2,
    h = 0.72,
    rotY = 0
  }
) {
  const key = `${code}|${title}|${sub}|${accent}`
  let mat = signCache.get(key)
  if (!mat) {
    const tex = canvasSurface(512, 128, (c, cw, ch) => {
      c.fillStyle = '#182128'
      c.fillRect(0, 0, cw, ch)
      c.fillStyle = accent
      c.fillRect(0, 0, 14, ch)
      c.fillRect(0, ch - 6, cw, 6)
      // Sector badge
      c.fillStyle = '#24313b'
      c.fillRect(24, 18, 96, ch - 40)
      c.fillStyle = accent
      c.font = '800 34px Condensed, sans-serif'
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.fillText(code, 72, ch * 0.49)
      // Title & subtitle
      c.textAlign = 'left'
      c.fillStyle = '#ecf3f7'
      c.font = '800 42px Condensed, sans-serif'
      c.fillText(title, 136, 52, cw - 152)
      c.fillStyle = '#9bb0be'
      c.font = '600 20px Barlow, sans-serif'
      c.fillText(sub, 136, 92, cw - 152)
    })
    mat = new T.MeshStandardMaterial({
      map: tex,
      roughness: 0.42,
      metalness: 0.18,
      emissive: new T.Color('#1d272e'),
      emissiveMap: tex,
      emissiveIntensity: 0.45
    })
    signCache.set(key, mat)
  }
  const p = panel(parent, x, y, z, w, h, mat, rotY)
  return p
}

// Reusable industrial stepped staircase matching any shared ramp spec 1:1
export function alpineStaircase(parent, r) {
  const g = group(parent)
  const steps = Math.max(8, Math.round(Math.abs(r.yHigh - r.yLow) / 0.24))
  const spanZ = r.highEnd - r.lowEnd
  const stepZ = spanZ / steps
  const stepH = (r.yHigh - r.yLow) / steps
  const treadMat =
    r.surface === 'concrete'
      ? ALPINE_PALETTE.concreteDark
      : r.surface === 'grate'
        ? ALPINE_PALETTE.steelMid
        : ALPINE_PALETTE.steelDark

  for (let i = 0; i < steps; i++) {
    const f = (i + 0.5) / steps
    const sy = r.yLow + (r.yHigh - r.yLow) * f
    const sz = r.lowEnd + spanZ * f
    // Solid tread & riser block (exact non-overlapping Z depth & Y height -> zero side-face z-fighting)
    box(g, r.x, sy - stepH * 0.5, sz, r.w - 0.16, stepH, Math.abs(stepZ), treadMat)
    // Anti-slip brushed aluminum / safety yellow leading edge strip strictly above tread top
    box(
      g,
      r.x,
      sy + 0.014,
      sz - Math.sign(spanZ) * Math.abs(stepZ) * 0.4,
      r.w - 0.28,
      0.024,
      0.075,
      i === 0 || i === steps - 1 ? ALPINE_PALETTE.safetyAmber : ALPINE_PALETTE.steelLight
    )
  }
  // Twin structural steel stringer beams & tubular safety handrails along both edges
  for (const side of [-1, 1]) {
    const sx = r.x + side * (r.w / 2 - 0.06)
    rod(g, [sx, r.yLow - 0.16, r.lowEnd], [sx, r.yHigh - 0.16, r.highEnd], 0.1, ALPINE_PALETTE.steelDark, 6)
    rod(g, [sx, r.yLow + 0.96, r.lowEnd], [sx, r.yHigh + 0.96, r.highEnd], 0.036, ALPINE_PALETTE.steelLight, 6)
    rod(g, [sx, r.yLow + 0.52, r.lowEnd], [sx, r.yHigh + 0.52, r.highEnd], 0.024, ALPINE_PALETTE.steelMid, 6)
    for (let k = 0; k <= 3; k++) {
      const f = k / 3
      const py = r.yLow + (r.yHigh - r.yLow) * f
      const pz = r.lowEnd + spanZ * f
      box(g, sx, py + 0.48, pz, 0.055, 0.94, 0.055, ALPINE_PALETTE.steelDark)
    }
  }
  return g
}

// Reusable architectural railing segment (posts + top/mid rails + optional snow rim)
export function alpineRailing(parent, b, glassMat = null) {
  const g = group(parent)
  const isX = b.w >= b.d
  const len = isX ? b.w : b.d
  const h = b.y1 - b.y0
  const baseY = b.y0
  // Concrete/steel kick curb
  box(g, b.x, baseY + 0.14, b.z, b.w, 0.28, b.d, ALPINE_PALETTE.concreteDark)
  // Top handrail & mid rail (non-coplanar widths vs posts -> zero corner z-fighting)
  box(g, b.x, b.y1 - 0.04, b.z, isX ? len : 0.11, 0.08, isX ? 0.11 : len, ALPINE_PALETTE.steelDark)
  box(g, b.x, baseY + h * 0.55, b.z, isX ? len - 0.14 : 0.045, 0.045, isX ? 0.045 : len - 0.14, ALPINE_PALETTE.steelLight)
  // Vertical stanchion posts cleanly between kick curb top (baseY+0.28) and top rail bottom (b.y1-0.08)
  const postH = Math.max(0.1, h - 0.36)
  const postY = baseY + 0.28 + postH / 2
  const count = Math.max(2, Math.round(len / 2.2))
  for (let i = 0; i <= count; i++) {
    const t = -0.5 + i / count
    const px = isX ? b.x + t * (len - 0.16) : b.x
    const pz = isX ? b.z : b.z + t * (len - 0.16)
    box(g, px, postY, pz, 0.075, postH, 0.075, ALPINE_PALETTE.steelDark)
  }
  // Single-plane frosted windbreak glass panel on exterior observation rails (no 2-wall box flicker!)
  if (glassMat && h > 0.85) {
    const pane = new T.Mesh(
      new T.PlaneGeometry(Math.max(0.2, len - 0.2), postH - 0.02),
      glassMat
    )
    pane.position.set(b.x, postY, b.z)
    if (!isX) pane.rotation.y = Math.PI / 2
    pane.renderOrder = 3
    parent.parent?.add ? g.userData.glassPane = pane : null
    return { g, pane }
  }
  return { g, pane: null }
}

// Reusable industrial airlock doorway surround with jambs cleanly inset inside the opening (zero wall coplanarity!)
export function alpineDoorFrame(
  parent,
  x,
  y,
  z,
  width,
  height,
  rotY = 0,
  accent = ALPINE_PALETTE.warmSoft,
  thick = 0.74
) {
  const g = group(parent, x, y, z)
  g.rotation.y = rotY
  const jambW = Math.min(0.26, width * 0.12)
  // Jambs sit strictly inside [-width/2, +width/2] against the wall ends -> zero overlapping faces with concrete walls!
  box(g, -width / 2 + jambW / 2 + 0.005, height / 2, 0, jambW, height, thick, ALPINE_PALETTE.steelDark)
  box(g, width / 2 - jambW / 2 - 0.005, height / 2, 0, jambW, height, thick, ALPINE_PALETTE.steelDark)
  box(g, 0, height + 0.16, 0, width - 0.01, 0.32, thick + 0.08, ALPINE_PALETTE.steelMid)
  // Status bars cleanly proud of header faces (header spans ±(thick/2+0.04))
  box(g, 0, height + 0.16, thick / 2 + 0.075, width * 0.6, 0.075, 0.04, accent)
  box(g, 0, height + 0.16, -thick / 2 - 0.075, width * 0.6, 0.075, 0.04, accent)
  return g
}

// Reusable panoramic window glazing strip with single-plane glass & non-penetrating structural mullions
export function alpineWindowStrip(glassGroup, frameGroup, x, y0, y1, z, len, axis = 'x', glassMat = alpineWindowGlass()) {
  const h = y1 - y0
  const cy = (y0 + y1) / 2
  const isX = axis === 'x'
  const pane = new T.Mesh(new T.PlaneGeometry(len, h - 0.02), glassMat)
  pane.position.set(x, cy, z)
  if (!isX) pane.rotation.y = Math.PI / 2
  pane.renderOrder = 3
  glassGroup.add(pane)
  // Mullions every ~3.4m (strictly inside y0..y1 so they never z-fight into sills or lintels)
  const bays = Math.max(2, Math.round(len / 3.4))
  for (let i = 0; i <= bays; i++) {
    const t = -0.5 + i / bays
    const mx = isX ? x + t * (len - 0.14) : x
    const mz = isX ? z : z + t * (len - 0.14)
    box(frameGroup, mx, cy, mz, isX ? 0.12 : 0.2, h - 0.02, isX ? 0.2 : 0.12, ALPINE_PALETTE.steelDark)
  }
  // Narrower horizontal transom bar (non-coplanar width vs mullions)
  box(frameGroup, x, y0 + h * 0.72, z, isX ? len - 0.04 : 0.11, 0.075, isX ? 0.11 : len - 0.04, ALPINE_PALETTE.steelDark)
}

// Reusable military-research server rack matching solid dimensions
export function alpineServerRack(parent, b) {
  const g = group(parent)
  const h = b.y1 - b.y0
  const bodyH = Math.max(0.2, h - 0.16)
  box(g, b.x, b.y0 + bodyH / 2, b.z, b.w - 0.08, bodyH, b.d - 0.08, ALPINE_PALETTE.steelDark)
  box(g, b.x, b.y1 - 0.08, b.z, b.w, 0.16, b.d, ALPINE_PALETTE.steelMid)
  // Vertical blade bay dividers + glowing telemetry indicator LEDs cleanly proud of cabinet faces
  const alongZ = b.d >= b.w
  const count = Math.max(2, Math.round((alongZ ? b.d : b.w) / 1.15))
  for (let i = 0; i < count; i++) {
    const t = -0.5 + (i + 0.5) / count
    const rx = alongZ ? b.x : b.x + t * (b.w - 0.25)
    const rz = alongZ ? b.z + t * (b.d - 0.25) : b.z
    for (const side of [-1, 1]) {
      const ox = alongZ ? side * (b.w / 2 - 0.005) : 0
      const oz = alongZ ? 0 : side * (b.d / 2 - 0.005)
      box(
        g,
        rx + ox,
        b.y0 + h * 0.72,
        rz + oz,
        alongZ ? 0.04 : 0.42,
        0.07,
        alongZ ? 0.42 : 0.04,
        i % 2 ? ALPINE_PALETTE.cyanScreen : ALPINE_PALETTE.amberScreen
      )
      box(
        g,
        rx + ox,
        b.y0 + h * 0.42,
        rz + oz,
        alongZ ? 0.04 : 0.58,
        0.55,
        alongZ ? 0.58 : 0.04,
        ALPINE_PALETTE.hazardDark
      )
    }
  }
  return g
}

// Reusable operations console / workstation island with dual glowing screens
export function alpineConsole(parent, b) {
  const g = group(parent)
  const h = b.y1 - b.y0
  // Desk pedestal base & cantilevered work surface (cleanly stacked in Y)
  const baseH = h * 0.7
  box(g, b.x, b.y0 + baseH / 2, b.z, b.w - 0.24, baseH, b.d - 0.24, ALPINE_PALETTE.steelDark)
  box(g, b.x, b.y0 + baseH + 0.07, b.z, b.w, 0.14, b.d, ALPINE_PALETTE.steelMid)
  // Top angled monitor array cleanly proud of bezel
  const count = Math.max(2, Math.round(b.w / 1.15))
  for (let i = 0; i < count; i++) {
    const t = -0.5 + (i + 0.5) / count
    const mx = b.x + t * (b.w - 0.55)
    box(g, mx, b.y0 + h * 0.94, b.z, 0.78, 0.34, 0.09, ALPINE_PALETTE.hazardDark)
    box(g, mx, b.y0 + h * 0.95, b.z + 0.062, 0.68, 0.24, 0.025, i % 2 ? ALPINE_PALETTE.cyanScreen : ALPINE_PALETTE.amberScreen)
    box(g, mx, b.y0 + h * 0.95, b.z - 0.062, 0.68, 0.24, 0.025, ALPINE_PALETTE.cyanScreen)
  }
  return g
}

// Reusable Command Center wide tactical display wall
export function alpineMonitorWall(parent, b) {
  const g = group(parent)
  const h = b.y1 - b.y0
  box(g, b.x, b.y0 + h / 2, b.z, b.w, h, b.d - 0.14, ALPINE_PALETTE.steelDark)
  // 3 large illuminated alpine topography & telemetry screens strictly proud on south face
  for (let i = -1; i <= 1; i++) {
    const sx = b.x + i * (b.w * 0.3)
    box(g, sx, b.y0 + h * 0.58, b.z + b.d / 2 - 0.045, b.w * 0.26, h * 0.52, 0.045, ALPINE_PALETTE.hazardDark)
    box(
      g,
      sx,
      b.y0 + h * 0.58,
      b.z + b.d / 2 + 0.005,
      b.w * 0.23,
      h * 0.44,
      0.03,
      i === 0 ? ALPINE_PALETTE.amberScreen : ALPINE_PALETTE.cyanScreen
    )
  }
  return g
}

// Reusable alpine diesel-electric generator turbine with coolant pipes & warning beacon
export function alpineGenerator(parent, b, beacons = null) {
  const g = group(parent)
  const h = b.y1 - b.y0
  // Heavy concrete vibration plinth
  box(g, b.x, b.y0 + 0.16, b.z, b.w, 0.32, b.d, ALPINE_PALETTE.concreteDark)
  // Main turbine casing + hazard stripe
  box(g, b.x, b.y0 + h * 0.52, b.z, b.w - 0.22, h * 0.68, b.d - 0.24, ALPINE_PALETTE.steelMid)
  box(g, b.x, b.y0 + 0.42, b.z, b.w - 0.14, 0.16, b.d - 0.16, ALPINE_PALETTE.safetyAmber)
  // Cylindrical turbine alternator drum & copper coils
  const drum = cylinder(g, b.x, b.y0 + h * 0.72, b.z, Math.min(b.w, b.d) * 0.58, Math.max(b.w, b.d) * 0.72, ALPINE_PALETTE.steelDark, 1, 14)
  if (b.d >= b.w) drum.rotation.x = Math.PI / 2
  else drum.rotation.z = Math.PI / 2
  // Twin vertical exhaust stacks & yellow coolant header pipe
  for (const s of [-0.28, 0.28]) {
    cylinder(g, b.x + b.w * 0.25, b.y1 + 0.65, b.z + s * b.d, 0.26, 1.4, ALPINE_PALETTE.steelLight, 0.9, 10)
  }
  rod(
    g,
    [b.x - b.w * 0.3, b.y1 + 0.2, b.z - b.d * 0.42],
    [b.x - b.w * 0.3, b.y1 + 0.2, b.z + b.d * 0.42],
    0.09,
    ALPINE_PALETTE.pipeYellow,
    8
  )
  // Amber warning beacon on top
  if (beacons) {
    const bMat = neon('#ff9d2e', 2.2)
    const lamp = new T.Mesh(new T.SphereGeometry(0.11, 10, 8), bMat)
    lamp.position.set(b.x + b.w * 0.32, b.y1 + 0.16, b.z)
    beacons.push({ mesh: lamp, mat: bMat, phase: b.z * 0.7, speed: 4.2, color: new T.Color('#ff9d2e') })
    return lamp
  }
  return null
}

// Reusable ruggedized insulated cold-weather equipment crate with snow cap
export function alpineCrate(parent, b, exterior = false) {
  const g = group(parent)
  const h = b.y1 - b.y0
  const cy = b.y0 + h / 2
  const innerH = Math.max(0.2, h - 0.32)
  const bodyMat = (Math.abs(Math.round(b.x + b.z)) % 2 === 0) ? ALPINE_PALETTE.crateSlate : ALPINE_PALETTE.crateOlive
  // Cleanly stacked non-coplanar crate: bottom rim, recessed core (slightly shorter in Y), corner posts, top rim
  box(g, b.x, b.y0 + 0.08, b.z, b.w, 0.16, b.d, ALPINE_PALETTE.steelDark)
  box(g, b.x, b.y1 - 0.08, b.z, b.w, 0.16, b.d, ALPINE_PALETTE.steelDark)
  box(g, b.x, cy, b.z, b.w - 0.18, Math.max(0.16, innerH - 0.02), b.d - 0.18, bodyMat)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      box(g, b.x + sx * (b.w / 2 - 0.07), cy, b.z + sz * (b.d / 2 - 0.07), 0.14, innerH, 0.14, ALPINE_PALETTE.steelDark)
    }
  }
  // Safety latch stencil band clearly proud of recessed core between corner posts
  box(g, b.x, cy + innerH * 0.14, b.z, b.w - 0.08, 0.12, b.d * 0.28, ALPINE_PALETTE.safetyAmber)
  if (exterior) {
    box(g, b.x, b.y1 + 0.055, b.z, b.w * 0.88, 0.11, b.d * 0.86, ALPINE_PALETTE.snow)
  }
  return g
}

// Reusable tracked alpine utility snowcat parked in the Central Courtyard (matches solid hitbox)
export function alpineSnowcat(parent, b) {
  const g = group(parent)
  // Twin wide articulated snow treads (left & right)
  for (const side of [-1, 1]) {
    const tx = b.x + side * (b.w * 0.34)
    box(g, tx, b.y0 + 0.42, b.z, 0.74, 0.78, b.d - 0.25, ALPINE_PALETTE.hazardDark)
    for (let k = -2; k <= 2; k++) {
      const wheel = cylinder(g, tx, b.y0 + 0.36, b.z + k * 1.05, 0.56, 0.78, ALPINE_PALETTE.steelMid, 1, 10)
      wheel.rotation.z = Math.PI / 2
    }
  }
  // Chassis deck & rear insulated equipment bed (cleanly behind forward cab -> zero overlap!)
  box(g, b.x, b.y0 + 0.96, b.z, b.w - 0.22, 0.44, b.d - 0.16, ALPINE_PALETTE.steelDark)
  box(g, b.x, b.y0 + 1.64, b.z + 1.32, b.w - 0.32, 0.92, b.d * 0.45, ALPINE_PALETTE.safetyAmber)
  box(g, b.x, b.y0 + 2.17, b.z + 1.32, b.w - 0.26, 0.14, b.d * 0.47, ALPINE_PALETTE.snow)
  // Forward armored alpine cab + windshield + snow cap
  box(g, b.x, b.y0 + 1.8, b.z - 1.35, b.w - 0.36, 1.24, 2.25, ALPINE_PALETTE.steelMid)
  box(g, b.x, b.y0 + 1.96, b.z - 2.52, b.w - 0.64, 0.56, 0.06, neon('#92bfd4', 0.55))
  box(g, b.x, b.y0 + 2.48, b.z - 1.35, b.w - 0.3, 0.12, 2.3, ALPINE_PALETTE.snow)
  // Front amber plow blade & LED headlights
  box(g, b.x, b.y0 + 0.58, b.z - b.d / 2 + 0.08, b.w + 0.12, 0.78, 0.22, ALPINE_PALETTE.safetyAmber)
  for (const s of [-0.85, 0.85]) {
    box(g, b.x + s, b.y0 + 1.24, b.z - b.d / 2 + 0.18, 0.32, 0.16, 0.08, ALPINE_PALETTE.warmGlow)
  }
  return g
}

// Reusable industrial HVAC ventilation unit with slowly rotating fan blades
export function alpineVentUnit(staticParent, animParent, x, y, z, scale = 1, rotY = 0) {
  const g = group(staticParent, x, y, z)
  g.rotation.y = rotY
  box(g, 0, 0.62 * scale, 0, 2.2 * scale, 1.24 * scale, 1.8 * scale, ALPINE_PALETTE.steelMid)
  box(g, 0, 1.26 * scale, 0, 2.28 * scale, 0.09 * scale, 1.88 * scale, ALPINE_PALETTE.snow)
  cylinder(g, 0, 0.65 * scale, 0.92 * scale, 0.98 * scale, 0.14 * scale, ALPINE_PALETTE.steelDark, 1, 14).rotation.x = Math.PI / 2

  // Animated 4-blade exhaust fan
  const fan = group(animParent, x, y + 0.65 * scale, z)
  fan.rotation.y = rotY
  const rotor = group(fan, 0, 0, 0.94 * scale)
  const bladeMat = new T.MeshStandardMaterial({ color: '#1b2329', roughness: 0.45, metalness: 0.72 })
  for (let i = 0; i < 4; i++) {
    const bw = group(rotor)
    bw.rotation.z = (i * Math.PI) / 2
    box(bw, 0.22 * scale, 0, 0, 0.4 * scale, 0.13 * scale, 0.025 * scale, bladeMat).rotation.x = 0.28
  }
  return rotor
}

// Reusable warm industrial exterior/interior sodium floodlight with soft additive glow
export function alpineFloodlight(staticParent, glowParent, x, y, z, rotY = 0, size = 2.6, color = '#ffaa4f') {
  const g = group(staticParent, x, y, z)
  g.rotation.y = rotY
  box(g, 0, 0, 0, 0.72, 0.22, 0.34, ALPINE_PALETTE.steelDark)
  box(g, 0, -0.1, 0.04, 0.58, 0.08, 0.24, neon(color, 2.2))
  flare(glowParent, x, y - 0.14, z, color, size, 0.38)
}

// Reusable heavy steel lattice cable support pylon for the mountain cableway
export function alpineCablePylon(parent, x, baseY, topY, z, spanX = 15) {
  const g = group(parent)
  const h = topY - baseY
  // Reinforced alpine concrete footings anchored into cliff rock
  for (const sx of [-1, 1]) {
    box(g, x + sx * 3.8, baseY + 1.4, z, 3.2, 3.2, 3.2, ALPINE_PALETTE.concreteDark)
  }
  // 4-leg tapered steel lattice tower with X-bracing
  const legs = [
    [-3.4, -2.4, -1.6, -1.1],
    [3.4, -2.4, 1.6, -1.1],
    [-3.4, 2.4, -1.6, 1.1],
    [3.4, 2.4, 1.6, 1.1]
  ]
  for (const [bx, bz, tx, tz] of legs) {
    rod(g, [x + bx, baseY + 2.4, z + bz], [x + tx, topY, z + tz], 0.22, ALPINE_PALETTE.steelDark, 6)
  }
  const tiers = Math.max(4, Math.round(h / 5.5))
  for (let i = 0; i < tiers; i++) {
    const f0 = i / tiers
    const f1 = (i + 1) / tiers
    const y0 = baseY + 2.4 + (h - 2.4) * f0
    const y1 = baseY + 2.4 + (h - 2.4) * f1
    const w0 = 3.4 + (1.6 - 3.4) * f0
    const w1 = 3.4 + (1.6 - 3.4) * f1
    const d0 = 2.4 + (1.1 - 2.4) * f0
    const d1 = 2.4 + (1.1 - 2.4) * f1
    // Horizontal collars & diagonal cross braces
    rod(g, [x - w0, y0, z - d0], [x + w0, y0, z - d0], 0.11, ALPINE_PALETTE.steelMid, 5)
    rod(g, [x - w0, y0, z + d0], [x + w0, y0, z + d0], 0.11, ALPINE_PALETTE.steelMid, 5)
    rod(g, [x - w0, y0, z - d0], [x + w1, y1, z - d1], 0.08, ALPINE_PALETTE.steelMid, 5)
    rod(g, [x + w0, y0, z + d0], [x - w1, y1, z + d1], 0.08, ALPINE_PALETTE.steelMid, 5)
  }
  // Wide twin-line upper crossarm truss + roller sheaves carrying both cable tracks (x = ±7.5)
  box(g, x, topY + 0.45, z, spanX + 3.4, 0.95, 1.65, ALPINE_PALETTE.steelDark)
  box(g, x, topY + 0.98, z, spanX + 3.6, 0.16, 1.75, ALPINE_PALETTE.snow)
  for (const sx of [-1, 1]) {
    const cx = x + sx * (spanX / 2)
    box(g, cx, topY + 0.55, z, 0.72, 0.72, 3.6, ALPINE_PALETTE.safetyAmber)
    for (let k = -1.2; k <= 1.2; k += 0.8) {
      const roller = cylinder(g, cx, topY + 0.88, z + k, 0.44, 0.24, ALPINE_PALETTE.steelLight, 1, 10)
      roller.rotation.z = Math.PI / 2
    }
  }
  // Top red aviation beacon on pylon crown
  box(g, x, topY + 2.2, z, 0.12, 2.2, 0.12, ALPINE_PALETTE.steelLight)
  box(g, x, topY + 3.35, z, 0.28, 0.28, 0.28, ALPINE_PALETTE.redBeacon)
  return g
}

// Reusable heavy-duty industrial mountain cable car cabin with animated sliding doors!
export function alpineCableCar(scene, label = 'K-01', accentHex = '#e69635') {
  const root = group(scene)
  const swayGroup = group(root)
  const hull = group(swayGroup)
  const glassMat = alpineWindowGlass()
  const accentMat = solid(accentHex)

  // Floor deck with anti-slip steel tread & underside bumper rails
  box(hull, 0, -0.09, 0, 3.65, 0.18, 4.7, ALPINE_PALETTE.steelDark)
  box(hull, 0, 0.025, 0, 3.32, 0.05, 4.3, ALPINE_PALETTE.steelMid)
  // Side armored skirts (y: 0..1.04), window mullions cleanly between skirt & fascia (y: 1.04..2.61), upper fascia (y: 2.61..2.94)
  for (const sx of [-1.72, 1.72]) {
    const signX = Math.sign(sx)
    for (const sz of [-2.22, -0.75, 0.75, 2.22]) {
      box(hull, sx, 1.825, sz, 0.16, 1.57, 0.16, ALPINE_PALETTE.steelDark)
    }
    // Lower armored side skirt panels (waist high y=0..1.04 -> huge panoramic windows above!)
    box(hull, sx, 0.52, 0, 0.14, 1.04, 4.58, ALPINE_PALETTE.cladding)
    // Exterior accent livery band cleanly proud of side cladding (no coplanar face!)
    box(hull, sx + signX * 0.1, 0.88, 0, 0.05, 0.18, 4.44, accentMat)
    // Interior fold-down bench along both side walls
    box(hull, sx * 0.81, 0.48, 0.25, 0.44, 0.09, 3.2, ALPINE_PALETTE.steelMid)
    // Upper structural fascia + overhead grab rail inside cabin
    box(hull, sx, 2.775, 0, 0.18, 0.33, 4.62, ALPINE_PALETTE.steelDark)
    rod(hull, [sx * 0.62, 2.48, -1.85], [sx * 0.62, 2.48, 1.85], 0.028, ALPINE_PALETTE.steelLight, 6)
  }
  // Rear cabin bulkhead (z = +2.22, width stops at ±1.64 cleanly between side skirts!)
  box(hull, 0, 0.52, 2.22, 3.28, 1.04, 0.16, ALPINE_PALETTE.cladding)
  box(hull, 0, 0.88, 2.33, 3.24, 0.18, 0.05, accentMat)
  box(hull, 0, 2.775, 2.22, 3.26, 0.33, 0.18, ALPINE_PALETTE.steelDark)
  // Front door header & side jambs (z = -2.22, width cleanly inside ±1.64; central 2.2m doorway!)
  box(hull, -1.36, 1.305, -2.22, 0.54, 2.61, 0.16, ALPINE_PALETTE.cladding)
  box(hull, 1.36, 1.305, -2.22, 0.54, 2.61, 0.16, ALPINE_PALETTE.cladding)
  box(hull, 0, 2.775, -2.22, 3.26, 0.33, 0.2, ALPINE_PALETTE.steelDark)
  // Roof deck (y: 2.94..3.16), snow cap strictly on top, warm interior ceiling LED strip & floodlamps
  box(hull, 0, 3.05, 0, 3.74, 0.22, 4.82, ALPINE_PALETTE.steelMid)
  box(hull, 0, 3.21, 0, 3.16, 0.1, 4.18, ALPINE_PALETTE.snow)
  box(hull, 0, 2.91, 0, 0.22, 0.06, 3.4, ALPINE_PALETTE.warmSoft)
  for (const sx of [-1.25, 1.25]) {
    box(hull, sx, 2.78, -2.38, 0.32, 0.14, 0.08, ALPINE_PALETTE.warmGlow)
    box(hull, sx, 2.78, 2.38, 0.24, 0.12, 0.08, ALPINE_PALETTE.redBeacon)
  }

  // Heavy industrial steel suspension hanger arm & 8-wheel overhead track-cable bogie!
  box(hull, 0, 3.33, 0, 0.9, 0.34, 1.35, ALPINE_PALETTE.steelDark)
  for (const sz of [-0.45, 0.45]) {
    rod(hull, [0, 3.36, sz], [0, 5.45, sz * 1.15], 0.14, ALPINE_PALETTE.steelDark, 8)
  }
  rod(hull, [-0.35, 3.36, 0], [0, 5.4, 0], 0.09, ALPINE_PALETTE.steelMid, 6)
  rod(hull, [0.35, 3.36, 0], [0, 5.4, 0], 0.09, ALPINE_PALETTE.steelMid, 6)
  // Articulated overhead track bogie beam + 6 steel roller sheaves riding the twin cables at y = 5.75
  box(hull, 0, 5.55, 0, 0.48, 0.44, 3.85, accentMat)
  for (let k = -1.45; k <= 1.45; k += 0.58) {
    const wheel = cylinder(hull, 0, 5.74, k, 0.38, 0.56, ALPINE_PALETTE.steelLight, 1, 10)
    wheel.rotation.z = Math.PI / 2
  }
  // Cabin side identification placard (cleanly proud of outer cladding at x = ±1.84)
  alpineSignPanel(hull, {
    code: label,
    title: 'HELVETIA LIFT',
    sub: 'MAX LOAD 12,000 KG',
    accent: accentHex,
    x: -1.84,
    y: 0.46,
    z: 0,
    w: 2.1,
    h: 0.44,
    rotY: -Math.PI / 2
  })
  alpineSignPanel(hull, {
    code: label,
    title: 'HELVETIA LIFT',
    sub: 'MAX LOAD 12,000 KG',
    accent: accentHex,
    x: 1.84,
    y: 0.46,
    z: 0,
    w: 2.1,
    h: 0.44,
    rotY: Math.PI / 2
  })

  bake(hull, true)
  hull.traverse((o) => {
    if (!o.isMesh) return
    o.castShadow = o.receiveShadow = true
    if (['matte', 'metal'].includes(o.material.userData.batch)) {
      o.material = alpineArchitecturalPBR(o.material, { snowCap: false, localSpace: true })
    }
  })

  // Large clear single-plane panoramic cabin glass panes (zero 2-wall transparent sorting flicker!)
  for (const sx of [-1.72, 1.72]) {
    const pane = new T.Mesh(new T.PlaneGeometry(4.32, 1.54), glassMat)
    pane.position.set(sx, 1.825, 0)
    pane.rotation.y = Math.PI / 2
    pane.renderOrder = 3
    swayGroup.add(pane)
  }
  const rearPane = new T.Mesh(new T.PlaneGeometry(3.26, 1.54), glassMat)
  rearPane.position.set(0, 1.825, 2.22)
  rearPane.renderOrder = 3
  swayGroup.add(rearPane)

  // Animated twin pneumatic sliding front doors mounted on exterior pocket rail (z = -2.36 -> zero z-fight when open!)
  const doorMat = new T.MeshStandardMaterial({ color: '#2b3640', roughness: 0.42, metalness: 0.65 })
  const stripeMat = new T.MeshStandardMaterial({ color: accentHex, roughness: 0.48, metalness: 0.16 })
  const makeDoor = (side) => {
    const d = group(swayGroup, side * 0.56, 1.32, -2.36)
    box(d, 0, -0.78, 0, 1.1, 1.0, 0.08, doorMat)
    box(d, 0, -0.42, -0.055, 1.04, 0.14, 0.025, stripeMat)
    box(d, 0, 1.14, 0, 1.1, 0.22, 0.08, doorMat)
    box(d, side * 0.5, 0.36, 0, 0.09, 1.34, 0.09, doorMat)
    const dGlass = new T.Mesh(new T.PlaneGeometry(0.96, 1.3), glassMat)
    dGlass.position.set(-side * 0.04, 0.36, 0)
    dGlass.renderOrder = 3
    d.add(dGlass)
    return d
  }
  const doorLeft = makeDoor(-1)
  const doorRight = makeDoor(1)

  return {
    root,
    swayGroup,
    setState({ x, y, z, doorOpen = 1, sway = 0 }) {
      root.position.set(x, y, z)
      swayGroup.rotation.z = sway
      swayGroup.rotation.x = sway * 0.45
      const slide = Math.max(0, Math.min(1, doorOpen)) * 1.08
      doorLeft.position.x = -0.56 - slide
      doorRight.position.x = 0.56 + slide
    }
  }
}

// Instanced translucent icicles hanging beneath exterior eaves & Skybridge beams (1 draw call!)
export function alpineIcicleClusters(scene, strips = []) {
  const positions = []
  for (const [x0, x1, y, z0, z1, count] of strips) {
    for (let i = 0; i < count; i++) {
      const f = (i + 0.5) / count
      const h = 0.22 + ((i * 37) % 10) * 0.055
      positions.push({
        x: x0 + (x1 - x0) * f,
        y: y - h * 0.5,
        z: z0 + (z1 - z0) * f,
        h,
        r: 0.032 + ((i * 19) % 5) * 0.008
      })
    }
  }
  if (!positions.length) return null
  const geo = new T.ConeGeometry(1, 1, 5)
  geo.rotateX(Math.PI)
  const mat = new T.MeshStandardMaterial({
    color: '#d8eefb',
    roughness: 0.12,
    metalness: 0.08,
    transparent: true,
    opacity: 0.74,
    envMapIntensity: 1.5
  })
  const inst = new T.InstancedMesh(geo, mat, positions.length)
  inst.renderOrder = 4
  const dummy = new T.Object3D()
  positions.forEach((p, i) => {
    dummy.position.set(p.x, p.y, p.z)
    dummy.scale.set(p.r, p.h, p.r)
    dummy.updateMatrix()
    inst.setMatrixAt(i, dummy.matrix)
  })
  inst.instanceMatrix.needsUpdate = true
  scene.add(inst)
  return inst
}
