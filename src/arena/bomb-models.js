import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { ball, box, cylinder, flare, group, rod } from '../geometry.js'
import { weaponFinishes } from './weapon-finishes.js'

// Iconic 7-digit tactical arming sequence mapped onto the 3x4 keypad grid (row, col)
export const BOMB_CODE_DIGITS = ['7', '3', '5', '5', '6', '0', '8']
const KEY_POSITIONS = {
  '1': [-1, -1.5],
  '2': [0, -1.5],
  '3': [1, -1.5],
  '4': [-1, -0.5],
  '5': [0, -0.5],
  '6': [1, -0.5],
  '7': [-1, 0.5],
  '8': [0, 0.5],
  '9': [1, 0.5],
  '*': [-1, 1.5],
  '0': [0, 1.5],
  '#': [1, 1.5]
}
const KEY_LABELS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#']

function mesh(parent, geo, mat, x = 0, y = 0, z = 0) {
  const m = new T.Mesh(geo, mat)
  m.position.set(x, y, z)
  parent.add(m)
  return m
}

function pad(parent, x, y, z, w, h, d, mat, r = 0.004) {
  return mesh(parent, new RoundedBoxGeometry(w, h, d, 2, r), mat, x, y, z)
}

function curvedWire(parent, points, radius, mat) {
  const curve = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(p[0], p[1], p[2])))
  const geo = new T.TubeGeometry(curve, 12, radius, 6, false)
  const m = new T.Mesh(geo, mat)
  parent.add(m)
  return m
}

let cachedBombMaterials = null
function sharedBombMaterials() {
  if (!cachedBombMaterials) {
    cachedBombMaterials = {
      brick: new T.MeshStandardMaterial({ color: '#45513d', roughness: 0.84, metalness: 0.06 }),
      brickWrap: new T.MeshStandardMaterial({ color: '#333b2e', roughness: 0.9, metalness: 0.04 }),
      strap: new T.MeshStandardMaterial({ color: '#1b1f22', roughness: 0.86, metalness: 0.12 }),
      buckle: new T.MeshStandardMaterial({ color: '#6b747c', roughness: 0.34, metalness: 0.82 }),
      chassis: new T.MeshStandardMaterial({ color: '#1f252b', roughness: 0.44, metalness: 0.56 }),
      bezel: new T.MeshStandardMaterial({ color: '#111519', roughness: 0.36, metalness: 0.48 }),
      keyIdle: new T.MeshStandardMaterial({ color: '#343c44', roughness: 0.45, metalness: 0.22 }),
      brass: new T.MeshStandardMaterial({ color: '#c9a653', roughness: 0.3, metalness: 0.86 }),
      wireRed: new T.MeshStandardMaterial({ color: '#cf382b', roughness: 0.52, metalness: 0.14 }),
      wireAmber: new T.MeshStandardMaterial({ color: '#e0a02b', roughness: 0.52, metalness: 0.14 }),
      wireCyan: new T.MeshStandardMaterial({ color: '#3bc6d6', roughness: 0.46, metalness: 0.16 }),
      toolBody: new T.MeshStandardMaterial({ color: '#273038', roughness: 0.4, metalness: 0.65 }),
      toolGrip: new T.MeshStandardMaterial({ color: '#d46a29', roughness: 0.64, metalness: 0.12 }),
      steel: new T.MeshStandardMaterial({ color: '#9ca8b2', roughness: 0.28, metalness: 0.88 }),
      clamp: new T.MeshStandardMaterial({ color: '#2b3942', roughness: 0.38, metalness: 0.72 }),
      cyanGlow: new T.MeshBasicMaterial({ color: new T.Color('#5ef0ff').multiplyScalar(2.0) }),
      staticLcd: new T.MeshBasicMaterial({ color: new T.Color('#7bd8a8').multiplyScalar(1.2) })
    }
  }
  return cachedBombMaterials
}

function createLcdDisplay(width = 128, height = 52) {
  let canvas = null
  let ctx = null
  let texture = null
  if (typeof document !== 'undefined') {
    canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    ctx = canvas.getContext('2d')
    texture = new T.CanvasTexture(canvas)
    texture.colorSpace = T.SRGBColorSpace
    texture.generateMipmaps = false
    texture.minFilter = T.LinearFilter
    texture.magFilter = T.LinearFilter
  }
  const mat = new T.MeshBasicMaterial({
    map: texture || null,
    color: texture ? new T.Color(1.28, 1.28, 1.28) : new T.Color('#7bd8a8')
  })
  let lastKey = ''
  const paint = (topText, mainText, accent = '#7df0b8', bg = '#0a1914', progress = -1) => {
    // Only re-upload the CanvasTexture on discrete text or coarse bar steps (eliminates per-frame GPU texture upload stalls!)
    const barStep = progress >= 0 ? Math.round(progress * 8) : -1
    const key = `${topText}|${mainText}|${accent}|${bg}|${barStep}`
    if (key === lastKey) return
    lastKey = key
    if (!ctx || !texture) {
      mat.color.set(accent)
      return
    }
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, width, height)
    ctx.strokeStyle = accent + '55'
    ctx.lineWidth = 2
    ctx.strokeRect(2, 2, width - 4, height - 4)
    ctx.fillStyle = accent + 'bb'
    ctx.font = '700 10px monospace'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillText(topText, 7, 5)
    ctx.fillStyle = accent
    ctx.font = '700 19px monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(mainText, width * 0.5, progress >= 0 ? height * 0.54 : height * 0.62)
    if (progress >= 0) {
      const bx = 7,
        by = height - 9,
        bw = width - 14,
        bh = 4
      ctx.fillStyle = '#071014'
      ctx.fillRect(bx, by, bw, bh)
      ctx.fillStyle = accent
      ctx.fillRect(bx, by, Math.max(2, bw * Math.max(0, Math.min(1, progress))), bh)
    }
    texture.needsUpdate = true
  }
  paint('C4-M8', 'READY', '#7df0b8', '#0a1914', -1)
  return { mat, paint }
}

/**
 * Builds the detailed PBR C4 Satchel & Detonator Module.
 * Local orientation: centered horizontally on X/Z, resting cleanly on Y = 0,
 * keypad on +X/front-right, LCD on -X/front-left, facing +Z toward the operator.
 */
export function buildC4Core({ withDynamicLcd = true, withKeys = true } = {}) {
  const root = new T.Group()
  const M = sharedBombMaterials()

  // Twin side-by-side beveled olive C4 demolition blocks resting cleanly on y = 0
  pad(root, -0.095, 0.056, 0, 0.175, 0.112, 0.27, M.brick, 0.012)
  pad(root, 0.095, 0.056, 0, 0.175, 0.112, 0.27, M.brick, 0.012)
  // Central dark canvas sleeve binding both demolition bricks
  pad(root, 0, 0.056, 0, 0.042, 0.116, 0.276, M.brickWrap, 0.006)
  // End brass blasting cap sockets + rubber side bumpers
  for (const sx of [-0.14, 0.14]) {
    cylinder(root, sx, 0.056, -0.136, 0.026, 0.022, M.brass, 1, 10).rotation.x = Math.PI / 2
    pad(root, sx * 1.32, 0.056, 0, 0.016, 0.088, 0.24, M.strap, 0.004)
  }

  // Twin heavy matte-black tactical webbing cinch straps + brushed metal buckles
  for (const sz of [-0.082, 0.082]) {
    pad(root, 0, 0.058, sz, 0.376, 0.122, 0.032, M.strap, 0.004)
    pad(root, -0.186, 0.068, sz, 0.016, 0.038, 0.042, M.buckle, 0.003)
    pad(root, 0.186, 0.068, sz, 0.016, 0.038, 0.042, M.buckle, 0.003)
  }

  // Ruggedized alloy detonator chassis mounted atop the satchel
  pad(root, 0, 0.132, 0.004, 0.305, 0.038, 0.205, M.chassis, 0.007)
  // Corner protective bezel guards
  for (const sx of [-0.142, 0.142]) {
    for (const sz of [-0.092, 0.098]) {
      pad(root, sx, 0.142, sz, 0.024, 0.022, 0.024, M.buckle, 0.003)
    }
  }

  // Backlit LCD timer/code display recessed on upper-left of detonator housing
  pad(root, -0.058, 0.152, -0.044, 0.158, 0.008, 0.072, M.bezel, 0.002)
  const lcd = withDynamicLcd ? createLcdDisplay(128, 52) : null
  const lcdMat = lcd ? lcd.mat : M.staticLcd
  const lcdPlane = mesh(root, new T.PlaneGeometry(0.142, 0.058), lcdMat, -0.058, 0.157, -0.044)
  lcdPlane.rotation.x = -Math.PI / 2

  // 3x4 tactile illuminated numeric keypad on right/lower deck (all idle keys share 1 PBR material + 1 lit material!)
  const keyMeshes = {}
  const keyBaseY = 0.155
  const keyLitMat = withKeys ? new T.MeshBasicMaterial({ color: new T.Color('#ffbe55').multiplyScalar(1.85) }) : null
  let activeKeyLabel = ''
  if (withKeys) {
    pad(root, 0.068, 0.151, 0.016, 0.118, 0.006, 0.146, M.bezel, 0.002)
    const keyGeo = new RoundedBoxGeometry(0.024, 0.008, 0.022, 1, 0.002)
    for (const label of KEY_LABELS) {
      const [col, row] = KEY_POSITIONS[label]
      const kx = 0.068 + col * 0.033
      const kz = 0.016 + row * 0.031
      const km = mesh(root, keyGeo, M.keyIdle, kx, keyBaseY, kz)
      keyMeshes[label] = { mesh: km, x: kx, y: keyBaseY, z: kz }
    }
  } else {
    pad(root, 0.068, 0.153, 0.016, 0.11, 0.008, 0.138, M.bezel, 0.002)
  }

  // Armed status LED dome + brushed bezel collar + secondary telemetry micro-LED
  cylinder(root, -0.112, 0.155, 0.052, 0.036, 0.012, M.buckle, 1, 12)
  const ledMat = new T.MeshBasicMaterial({ color: new T.Color('#4a1412').multiplyScalar(0.5) })
  const led = mesh(root, new T.SphereGeometry(0.015, 10, 8), ledMat, -0.112, 0.163, 0.052)
  const auxLedMat = new T.MeshBasicMaterial({ color: new T.Color('#275447') })
  mesh(root, new T.SphereGeometry(0.008, 8, 6), auxLedMat, -0.068, 0.157, 0.052)

  // Whip antenna mast + insulated base collar on rear-right corner
  cylinder(root, 0.125, 0.155, -0.088, 0.018, 0.022, M.buckle, 1, 10)
  rod(root, [0.125, 0.162, -0.088], [0.145, 0.34, -0.118], 0.0038, M.chassis, 6)
  mesh(root, new T.SphereGeometry(0.007, 8, 6), M.wireRed, 0.145, 0.342, -0.118)

  // Intact braided detonator wires (red, amber, cyan) looping into the blasting caps
  const intactWires = group(root)
  curvedWire(
    intactWires,
    [
      [-0.14, 0.128, -0.06],
      [-0.195, 0.142, -0.115],
      [-0.165, 0.095, -0.155],
      [-0.14, 0.056, -0.136]
    ],
    0.0052,
    M.wireRed
  )
  curvedWire(
    intactWires,
    [
      [-0.08, 0.128, -0.098],
      [-0.085, 0.152, -0.145],
      [-0.02, 0.112, -0.162],
      [0.05, 0.085, -0.148],
      [0.14, 0.056, -0.136]
    ],
    0.0048,
    M.wireAmber
  )
  curvedWire(
    intactWires,
    [
      [0.08, 0.128, -0.098],
      [0.155, 0.145, -0.135],
      [0.175, 0.092, -0.158],
      [0.14, 0.056, -0.136]
    ],
    0.0046,
    M.wireCyan
  )

  // Severed/curled wire stubs shown after defusal completes!
  const cutWires = group(root)
  curvedWire(
    cutWires,
    [
      [-0.14, 0.128, -0.06],
      [-0.19, 0.155, -0.11],
      [-0.215, 0.125, -0.13]
    ],
    0.005,
    M.wireRed
  )
  curvedWire(
    cutWires,
    [
      [-0.14, 0.056, -0.136],
      [-0.16, 0.042, -0.165],
      [-0.185, 0.025, -0.155]
    ],
    0.005,
    M.wireRed
  )
  curvedWire(
    cutWires,
    [
      [0.08, 0.128, -0.098],
      [0.145, 0.155, -0.13],
      [0.165, 0.135, -0.15]
    ],
    0.0046,
    M.wireCyan
  )
  curvedWire(
    cutWires,
    [
      [0.14, 0.056, -0.136],
      [0.165, 0.04, -0.168],
      [0.19, 0.022, -0.152]
    ],
    0.0046,
    M.wireCyan
  )
  cutWires.visible = false

  // Highlighting a specific keypad button cleanly using 1 shared idle + 1 lit material (O(1), zero material churn!)
  const highlightKey = (digit, pressAmount = 0, tint = '#ffb85c') => {
    if (!keyLitMat) return
    const nextLit = digit && pressAmount > 0.02 ? digit : ''
    if (activeKeyLabel && activeKeyLabel !== nextLit) {
      const prev = keyMeshes[activeKeyLabel]
      if (prev) {
        prev.mesh.position.y = prev.y
        prev.mesh.material = M.keyIdle
      }
    }
    if (nextLit && keyMeshes[nextLit]) {
      const cur = keyMeshes[nextLit]
      cur.mesh.position.y = cur.y - 0.0038 * pressAmount
      cur.mesh.material = keyLitMat
      keyLitMat.color.set(tint).multiplyScalar(1.2 + 0.9 * pressAmount)
    }
    activeKeyLabel = nextLit
  }

  return {
    root,
    lcd,
    led,
    ledMat,
    auxLedMat,
    intactWires,
    cutWires,
    keyMeshes,
    highlightKey
  }
}

/**
 * Unified World C4 Charge + Active Defusal Bypass Clamp/Sparks + Multi-Layer Detonation VFX.
 * Shared across Blacktop, Alpine Outpost, and Blackwater Dam for 100% consistent visual craft.
 */
export function buildWorldBombVisuals(scene) {
  const charge = group(scene)
  // Scale slightly above real-world (~1.25x) so ground silhouette, LCD & LED read crisply from across site
  const c4 = buildC4Core({ withDynamicLcd: true, withKeys: true })
  c4.root.scale.setScalar(1.28)
  charge.add(c4.root)

  // Subtle floor shadow disc directly beneath the pack
  const floorRing = new T.Mesh(
    new T.RingGeometry(0.18, 0.34, 24),
    new T.MeshBasicMaterial({
      color: '#ff4d3b',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: T.DoubleSide
    })
  )
  floorRing.rotation.x = -Math.PI / 2
  floorRing.position.y = 0.015
  charge.add(floorRing)

  // Glowing HDR status halo flare + subtle local point light mounted directly on scene
  // (NEVER inside `charge`, whose visibility toggles — keeping numPointLights 100% constant so shaders never recompile!)
  const beacon = flare(charge, -0.143, 0.24, 0.066, '#ff4d3b', 0.95, 0.72)
  const localLight = new T.PointLight('#ff4630', 0, 5.2, 2)
  localLight.position.set(0, 0.38, 0)
  scene.add(localLight)

  // Active defusal bypass clamp + micro-spark burst mounted directly on the world C4 while defusing!
  const defuseRig = group(charge)
  const M = sharedBombMaterials()
  pad(defuseRig, 0.02, 0.24, -0.15, 0.14, 0.036, 0.068, M.clamp, 0.005)
  box(defuseRig, 0.02, 0.262, -0.15, 0.09, 0.008, 0.026, M.cyanGlow)
  // Dual micro-spark pools around the terminal wires
  const sparks = []
  const sparkGeo = new T.SphereGeometry(0.014, 6, 5)
  for (let i = 0; i < 6; i++) {
    const sm = new T.MeshBasicMaterial({
      color: new T.Color(i % 2 === 0 ? '#7df7ff' : '#ffd27a').multiplyScalar(2.6),
      transparent: true,
      opacity: 0.9,
      depthWrite: false
    })
    const sp = new T.Mesh(sparkGeo, sm)
    defuseRig.add(sp)
    sparks.push({ mesh: sp, mat: sm, phase: i * 1.17, angle: (i / 6) * Math.PI * 2 })
  }
  defuseRig.visible = false
  charge.visible = false

  // Multi-layered lightweight detonation VFX (zero MeshStandardMaterial overdraw, pre-warmed at map load!)
  const blast = group(scene)
  blast.visible = false
  const sphereGeo = new T.SphereGeometry(1, 12, 9)
  const coreMat = new T.MeshBasicMaterial({
    color: new T.Color('#fff2c9').multiplyScalar(2.6),
    transparent: true,
    opacity: 0,
    depthWrite: false
  })
  const core = new T.Mesh(sphereGeo, coreMat)
  blast.add(core)

  const lobeGeo = new T.IcosahedronGeometry(0.9, 1)
  const lobeMat = new T.MeshBasicMaterial({
    color: new T.Color('#ff6a28').multiplyScalar(1.9),
    transparent: true,
    opacity: 0,
    depthWrite: false
  })
  const lobes = []
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.35
    const lMesh = new T.Mesh(lobeGeo, lobeMat)
    blast.add(lMesh)
    lobes.push({ mesh: lMesh, a, r: 0.88 + (i % 2) * 0.38 })
  }

  const smokePuffs = []
  const smokeMat = new T.MeshBasicMaterial({
    color: '#2c2a28',
    transparent: true,
    opacity: 0,
    depthWrite: false
  })
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.75
    const puff = new T.Mesh(sphereGeo, smokeMat)
    blast.add(puff)
    smokePuffs.push({ mesh: puff, a, lift: 0.72 + (i % 2) * 0.36 })
  }

  const waveMat = new T.MeshBasicMaterial({
    color: '#ffe2b0',
    transparent: true,
    opacity: 0,
    depthWrite: false
  })
  const wave = new T.Mesh(new T.RingGeometry(0.76, 1.0, 28), waveMat)
  wave.rotation.x = -Math.PI / 2
  wave.position.y = 0.14
  blast.add(wave)

  if (!scene.userData.warmupMeshes) scene.userData.warmupMeshes = []
  scene.userData.warmupMeshes.push(charge, defuseRig, c4.cutWires, blast)

  let blastStart = -1
  let blastRound = -1

  const update = (match, now, time) => {
    const bomb = match?.bomb
    if (bomb?.state !== 'detonated') blastRound = -1
    const plantingDrop = !!(
      bomb &&
      bomb.state === 'carried' &&
      bomb.planterId &&
      (bomb.plantProgress || 0) >= 0.84
    )

    if (plantingDrop) {
      const dropT = Math.max(0, Math.min(1, ((bomb.plantProgress || 0) - 0.84) / 0.16))
      const ease = 1 - Math.pow(1 - dropT, 3)
      charge.visible = true
      charge.position.set(bomb.x || 0, (bomb.y || 0) + (1 - ease) * 0.24, bomb.z || 0)
      charge.rotation.set((1 - ease) * 0.22, (bomb.yaw || 0) + Math.PI, 0)
      c4.intactWires.visible = true
      c4.cutWires.visible = false
      c4.highlightKey('', 0)
      c4.lcd?.paint('ARMING', '7355608', '#ffbd59', '#1e1508', dropT)
      c4.ledMat.color.set('#ffae42').multiplyScalar(2.2)
      c4.auxLedMat.color.set('#7df0b8').multiplyScalar(1.6)
      beacon.visible = true
      beacon.material.color.set('#ffae42')
      beacon.scale.setScalar(0.55 + dropT * 0.35)
      localLight.position.set(charge.position.x, charge.position.y + 0.38, charge.position.z)
      localLight.color.set('#ffae42')
      localLight.intensity = 1.4 * dropT
      floorRing.material.color.set('#ffae42')
      floorRing.material.opacity = 0.25 * dropT
      floorRing.scale.setScalar(0.8 + dropT * 0.35)
      defuseRig.visible = false
    } else if (bomb && bomb.state === 'planted') {
      charge.visible = true
      charge.position.set(bomb.x || 0, bomb.y || 0, bomb.z || 0)
      charge.rotation.set(0, (bomb.yaw || 0) + Math.PI, 0)
      c4.intactWires.visible = true
      c4.cutWires.visible = false
      c4.highlightKey('', 0)

      const left = Math.max(0, ((bomb.detonateAt || now) - now) / 1000)
      const defusing = !!bomb.defuserId
      const freq = left < 5 ? 16 : left < 12 ? 9 : 4.2
      const pulse = 0.5 + 0.5 * Math.sin(time * freq)
      const blink = pulse > 0.32

      localLight.position.set(charge.position.x, charge.position.y + 0.38, charge.position.z)
      if (defusing) {
        const dp = Math.max(0, Math.min(1, bomb.defuseProgress || 0))
        const pctStep = Math.min(100, Math.round((dp * 100) / 5) * 5)
        c4.lcd?.paint('BYPASS', `${pctStep}%`, '#66f2ff', '#071b22', dp)
        const cyanPulse = 0.5 + 0.5 * Math.sin(time * 18)
        c4.ledMat.color.set(blink ? '#ff3b30' : '#4a1412').multiplyScalar(blink ? 2.4 : 0.45)
        c4.auxLedMat.color.set('#5ef0ff').multiplyScalar(1.4 + cyanPulse * 1.4)
        beacon.visible = true
        beacon.material.color.set(cyanPulse > 0.45 ? '#5ef0ff' : '#ff4d3b')
        beacon.scale.setScalar(0.8 + cyanPulse * 0.45)
        localLight.color.set('#5ef0ff')
        localLight.intensity = 1.6 + cyanPulse * 1.1
        floorRing.material.color.set('#5ef0ff')
        floorRing.material.opacity = 0.38 * (0.55 + 0.45 * cyanPulse)
        floorRing.scale.setScalar(1.0 + 0.22 * cyanPulse)
        defuseRig.visible = true
        for (const sp of sparks) {
          const cycle = (time * 4.4 + sp.phase) % 1
          const r = 0.03 + cycle * 0.16
          const lift = Math.sin(cycle * Math.PI) * 0.14
          sp.mesh.position.set(
            0.02 + Math.cos(sp.angle + time * 2.2) * r,
            0.22 + lift,
            -0.14 + Math.sin(sp.angle + time * 2.2) * r
          )
          sp.mesh.scale.setScalar(Math.max(0.05, 1 - cycle))
          sp.mat.opacity = (1 - cycle) * 0.95
        }
      } else {
        const crit = left < 8
        const timerStr = left >= 10 ? Math.ceil(left) + 's' : (Math.ceil(left * 2) / 2).toFixed(1) + 's'
        c4.lcd?.paint(
          crit ? 'CRITICAL' : 'C4 ARMED',
          timerStr,
          crit ? '#ff5547' : '#ff8c47',
          crit ? '#260808' : '#1f0d08',
          Math.max(0, Math.min(1, left / 35))
        )
        c4.ledMat.color.set(blink ? '#ff382b' : '#421210').multiplyScalar(blink ? 2.9 : 0.35)
        c4.auxLedMat.color.set(blink ? '#ff9944' : '#331c10').multiplyScalar(blink ? 1.5 : 0.4)
        beacon.visible = blink
        beacon.material.color.set('#ff4736')
        beacon.scale.setScalar(crit ? 1.25 : 0.92)
        localLight.color.set('#ff402c')
        localLight.intensity = blink ? (crit ? 2.8 : 1.75) : 0.15
        floorRing.material.color.set('#ff4736')
        floorRing.material.opacity = blink ? (crit ? 0.34 : 0.22) : 0.04
        floorRing.scale.setScalar(1.0 + (1 - pulse) * 0.45)
        defuseRig.visible = false
      }
    } else if (bomb && bomb.state === 'defused') {
      // Keep the disarmed C4 visibly on the floor with severed wires & emerald SAFE display!
      charge.visible = true
      charge.position.set(bomb.x || 0, bomb.y || 0, bomb.z || 0)
      charge.rotation.set(0, (bomb.yaw || 0) + Math.PI, 0)
      c4.intactWires.visible = false
      c4.cutWires.visible = true
      c4.highlightKey('', 0)
      c4.lcd?.paint('DISARMED', 'SAFE', '#69e8a8', '#081b14', 1)
      c4.ledMat.color.set('#1f3b2e').multiplyScalar(0.5)
      c4.auxLedMat.color.set('#5ee8a4').multiplyScalar(1.4)
      beacon.visible = false
      localLight.position.set(charge.position.x, charge.position.y + 0.38, charge.position.z)
      localLight.color.set('#5ee8a4')
      localLight.intensity = 0.45
      floorRing.material.color.set('#5ee8a4')
      floorRing.material.opacity = 0.14
      floorRing.scale.setScalar(0.95)
      defuseRig.visible = false
    } else {
      charge.visible = false
      localLight.intensity = 0
      defuseRig.visible = false
    }

    if (bomb?.state === 'detonated' && match?.round !== blastRound) {
      blastRound = match.round
      blastStart = time
      blast.position.set(bomb.x || 0, (bomb.y || 0) + 0.55, bomb.z || 0)
    }
    if (blastStart >= 0) {
      const age = time - blastStart
      if (age < 2.4) {
        blast.visible = true
        const f = age / 2.4
        const coreOp = Math.max(0, 1 - f * 2.8)
        core.visible = coreOp > 0.015
        if (core.visible) {
          core.scale.setScalar(1.1 + Math.sin(Math.min(1, f * 3.2) * Math.PI * 0.5) * 5.2)
          coreMat.opacity = coreOp
        }
        const lobeOp = Math.max(0, (1 - f * 1.35) * 0.85)
        lobeMat.opacity = lobeOp
        for (const l of lobes) {
          l.mesh.visible = lobeOp > 0.015
          if (!l.mesh.visible) continue
          const rad = (1.3 + f * 7.8) * l.r
          l.mesh.position.set(Math.cos(l.a) * rad * 0.42, f * 4.5 + l.r, Math.sin(l.a) * rad * 0.42)
          l.mesh.scale.setScalar(1.25 + f * 3.6)
        }
        const smokeOp = Math.max(0, Math.sin(Math.min(1, f * 1.35) * Math.PI) * 0.48)
        smokeMat.opacity = smokeOp
        for (const s of smokePuffs) {
          s.mesh.visible = smokeOp > 0.015
          if (!s.mesh.visible) continue
          const rad = 1.2 + f * 6.8
          s.mesh.position.set(Math.cos(s.a) * rad * 0.44, 0.85 + f * 7.2 * s.lift, Math.sin(s.a) * rad * 0.44)
          s.mesh.scale.setScalar(1.2 + f * 3.4)
        }
        const waveOp = Math.max(0, (1 - f * 1.65) * 0.7)
        wave.visible = waveOp > 0.015
        if (wave.visible) {
          wave.scale.setScalar(1.4 + f * 21)
          waveMat.opacity = waveOp
        }
      } else {
        blast.visible = false
        blastStart = -1
      }
    }
  }

  return { root: charge, charge, blast, update }
}

/**
 * First-Person Tactical Gloved Hands + C4 Planting Rig & Cyber-Defusal Kit Viewmodel.
 * Mounted inside ArenaView's `this.rig` so it matches the exact lighting & glove finishes of weapons/grenades.
 */
export function buildBombViewModel(parent) {
  const root = group(parent)
  root.visible = false
  const m = weaponFinishes()
  const M = sharedBombMaterials()

  // =========================================================================
  // 1. FIRST-PERSON C4 PLANTING RIG (Left hand cradles C4, right finger keys code!)
  // =========================================================================
  const plantGroup = group(root)
  const packHolder = group(plantGroup, -0.025, -0.04, -0.02)
  const c4 = buildC4Core({ withDynamicLcd: true, withKeys: true })
  // Tilt satchel naturally toward the player's eyes so LCD & keypad are super clear!
  c4.root.scale.setScalar(0.84)
  c4.root.position.set(0, -0.055, 0)
  c4.root.rotation.set(0.68, 0.08, -0.05)
  packHolder.add(c4.root)

  // Left gloved hand cradling the bottom-left edge of the C4 satchel
  const lHand = group(packHolder, -0.145, -0.068, 0.032)
  lHand.rotation.set(0.28, 0.26, -0.22)
  ball(lHand, 0, 0, 0.015, 0.044, 0.04, 0.062, m.glove)
  pad(lHand, 0.028, 0.018, -0.018, 0.04, 0.014, 0.024, m.glove, 0.004)
  pad(lHand, 0.024, -0.012, -0.022, 0.046, 0.014, 0.03, m.glove, 0.004)
  const lArm = group(lHand, -0.062, -0.085, 0.165)
  lArm.rotation.set(0.46, -0.34, 0.28)
  mesh(lArm, new T.CylinderGeometry(0.044, 0.056, 0.31, 12), m.sleeve, 0, 0, 0).rotation.x = Math.PI / 2

  // Right gloved typing hand poised directly above the 3x4 keypad with articulated index finger!
  const rTypeHand = group(packHolder, 0.078, 0.062, 0.062)
  rTypeHand.rotation.set(0.24, -0.18, 0.12)
  ball(rTypeHand, 0.02, 0.008, 0.026, 0.044, 0.038, 0.058, m.glove)
  // Curled middle/ring/pinky fingers
  for (let i = 0; i < 3; i++) {
    pad(rTypeHand, 0.022 + i * 0.011, -0.012, -0.008 + i * 0.008, 0.013, 0.024, 0.022, m.glove, 0.004)
  }
  // Extended index finger that physically taps keypad buttons!
  const indexFinger = group(rTypeHand, -0.006, 0.002, -0.004)
  pad(indexFinger, 0, -0.006, -0.026, 0.014, 0.014, 0.048, m.glove, 0.005)
  // Thumb tucked on left side
  pad(rTypeHand, -0.012, -0.014, 0.016, 0.014, 0.014, 0.034, m.glove, 0.004)
  const rArm = group(rTypeHand, 0.068, -0.095, 0.168)
  rArm.rotation.set(0.48, 0.24, -0.22)
  mesh(rArm, new T.CylinderGeometry(0.044, 0.056, 0.31, 12), m.sleeve, 0, 0, 0).rotation.x = Math.PI / 2

  // =========================================================================
  // 2. FIRST-PERSON DEFUSAL KIT RIG (Left Cyber-Bypass Receiver + Right Insulated Wire-Cutters!)
  // =========================================================================
  const defuseGroup = group(root)
  // Left handheld tactical bypass receiver with live cyan screen
  const defLeft = group(defuseGroup, -0.115, -0.055, -0.04)
  defLeft.rotation.set(0.32, 0.36, -0.14)
  pad(defLeft, 0, 0, 0, 0.112, 0.032, 0.168, M.toolBody, 0.006)
  pad(defLeft, 0, 0.018, -0.012, 0.094, 0.006, 0.088, M.bezel, 0.002)
  const defLcd = createLcdDisplay(128, 52)
  const defLcdPlane = mesh(defLeft, new T.PlaneGeometry(0.084, 0.052), defLcd.mat, 0, 0.022, -0.014)
  defLcdPlane.rotation.x = -Math.PI / 2
  const defLedMat = new T.MeshBasicMaterial({ color: new T.Color('#5ef0ff').multiplyScalar(2.0) })
  mesh(defLeft, new T.SphereGeometry(0.007, 8, 6), defLedMat, -0.03, 0.022, 0.052)
  // Twin diagnostic probe leads extending down-forward toward the bomb on the floor
  curvedWire(
    defLeft,
    [
      [-0.025, 0.004, -0.084],
      [-0.035, -0.02, -0.17],
      [0.04, -0.12, -0.25]
    ],
    0.0042,
    M.wireCyan
  )
  curvedWire(
    defLeft,
    [
      [0.025, 0.004, -0.084],
      [0.042, -0.025, -0.165],
      [0.085, -0.125, -0.24]
    ],
    0.0042,
    M.wireAmber
  )
  // Left gloved hand gripping the bypass receiver
  ball(defLeft, -0.022, -0.022, 0.035, 0.046, 0.044, 0.068, m.glove)
  const dlArm = group(defLeft, -0.068, -0.09, 0.175)
  dlArm.rotation.set(0.45, -0.26, 0.24)
  mesh(dlArm, new T.CylinderGeometry(0.044, 0.056, 0.3, 12), m.sleeve, 0, 0, 0).rotation.x = Math.PI / 2

  // Right gloved hand operating articulated tactical wire-cutters!
  const defRight = group(defuseGroup, 0.105, -0.075, -0.05)
  defRight.rotation.set(-0.22, -0.34, 0.18)
  const toolPivot = group(defRight, 0, 0.01, -0.02)
  // Insulated orange-black ergonomic handles
  const jawLeft = group(toolPivot, -0.006, 0, 0)
  pad(jawLeft, -0.012, 0, 0.045, 0.014, 0.012, 0.088, M.toolGrip, 0.004)
  pad(jawLeft, -0.005, 0, -0.036, 0.01, 0.01, 0.052, M.steel, 0.002)
  const jawRight = group(toolPivot, 0.006, 0, 0)
  pad(jawRight, 0.012, 0, 0.045, 0.014, 0.012, 0.088, M.toolGrip, 0.004)
  pad(jawRight, 0.005, 0, -0.036, 0.01, 0.01, 0.052, M.steel, 0.002)
  cylinder(toolPivot, 0, 0, -0.004, 0.016, 0.014, M.buckle, 1, 10)
  // Micro-sparks at the cutter tip!
  const vmSparks = []
  const vmSparkGeo = new T.SphereGeometry(0.007, 6, 5)
  for (let i = 0; i < 4; i++) {
    const sm = new T.MeshBasicMaterial({
      color: new T.Color(i % 2 === 0 ? '#7df7ff' : '#ffd27a').multiplyScalar(2.6),
      transparent: true,
      opacity: 0,
      depthWrite: false
    })
    const sp = new T.Mesh(vmSparkGeo, sm)
    toolPivot.add(sp)
    vmSparks.push({ mesh: sp, mat: sm, angle: (i / 4) * Math.PI * 2 + 0.3 })
  }
  // Right gloved hand gripping cutter handles
  ball(defRight, 0.018, -0.008, 0.046, 0.046, 0.044, 0.064, m.glove)
  const drArm = group(defRight, 0.064, -0.088, 0.175)
  drArm.rotation.set(0.42, 0.25, -0.22)
  mesh(drArm, new T.CylinderGeometry(0.044, 0.056, 0.3, 12), m.sleeve, 0, 0, 0).rotation.x = Math.PI / 2

  const update = (mode, progress, time, fuseLeft = 35) => {
    if (!mode) {
      root.visible = false
      return
    }
    root.visible = true
    const p = Math.max(0, Math.min(1, progress || 0))
    plantGroup.visible = mode === 'plant'
    defuseGroup.visible = mode === 'defuse'

    if (mode === 'plant') {
      // Phase 1 (0.00 -> 0.12): smooth satchel raise into frame
      // Phase 2 (0.12 -> 0.78): 7 rhythmic keypad taps entering 7-3-5-5-6-0-8
      // Phase 3 (0.78 -> 1.00): lower and firmly press armed C4 onto the floor!
      const drawEase = Math.min(1, p / 0.12)
      const drawSmooth = 1 - Math.pow(1 - drawEase, 3)
      const placeT = p > 0.78 ? Math.min(1, (p - 0.78) / 0.22) : 0
      const placeSmooth = placeT * placeT * (3 - 2 * placeT)

      packHolder.position.set(
        -0.015 + Math.sin(time * 2.2) * 0.003,
        -0.025 - (1 - drawSmooth) * 0.22 - placeSmooth * 0.26,
        -0.02 - placeSmooth * 0.12
      )
      packHolder.rotation.set(
        -(1 - drawSmooth) * 0.45 - placeSmooth * 0.72,
        Math.sin(time * 1.6) * 0.015,
        (1 - drawSmooth) * 0.16
      )

      const keyWindow = Math.max(0, Math.min(0.999, (p - 0.12) / 0.66))
      const stepFloat = keyWindow * BOMB_CODE_DIGITS.length
      const stepIdx = Math.floor(stepFloat)
      const stepFrac = stepFloat - stepIdx
      const enteredCount = p < 0.12 ? 0 : p >= 0.78 ? BOMB_CODE_DIGITS.length : stepIdx + (stepFrac > 0.35 ? 1 : 0)
      const activeDigit = p >= 0.12 && p < 0.78 ? BOMB_CODE_DIGITS[Math.min(BOMB_CODE_DIGITS.length - 1, stepIdx)] : ''
      const tapCurve = activeDigit ? Math.sin(Math.min(1, stepFrac / 0.55) * Math.PI) : 0

      // Move right hand & index finger cleanly over the current digit on the keypad!
      const [col, row] = KEY_POSITIONS[activeDigit] || [0, 0]
      const targetX = 0.056 + col * 0.027
      const targetY = 0.056 - row * 0.016 - tapCurve * 0.024 - placeSmooth * 0.03
      const targetZ = 0.048 + row * 0.02 - tapCurve * 0.012 - placeSmooth * 0.04
      rTypeHand.position.set(targetX, targetY, targetZ)
      rTypeHand.rotation.set(0.24 + tapCurve * 0.22 - placeSmooth * 0.35, -0.18 - col * 0.08, 0.12)
      indexFinger.rotation.x = 0.12 + tapCurve * 0.48

      c4.highlightKey(activeDigit, tapCurve, '#ffbe55')

      // Live LCD digits appearing one by one!
      const codeStr =
        BOMB_CODE_DIGITS.slice(0, enteredCount).join('') +
        '_'.repeat(Math.max(0, BOMB_CODE_DIGITS.length - enteredCount))
      if (p >= 0.78) {
        c4.lcd?.paint('ARMED', 'PLACING', '#ff8c42', '#220e06', p)
        c4.ledMat.color.set('#ff4536').multiplyScalar(2.6)
      } else {
        c4.lcd?.paint('ARM CODE', codeStr, '#7ef5ba', '#091b14', p)
        c4.ledMat.color.set(tapCurve > 0.3 ? '#ffbe55' : '#422014').multiplyScalar(tapCurve > 0.3 ? 2.1 : 0.5)
      }
      c4.auxLedMat.color.set('#7ef5ba').multiplyScalar(1.3 + 0.5 * Math.sin(time * 8))
    } else {
      // DEFUSAL ANIMATION: left hand steadies glowing bypass unit, right hand snips & works wires!
      const drawEase = Math.min(1, p / 0.1)
      const drawSmooth = 1 - Math.pow(1 - drawEase, 3)
      const stageFloat = p * 4
      const stageFrac = stageFloat - Math.floor(stageFloat)
      // Sharp snip pulse at 45% of each stage
      const snip = Math.exp(-Math.pow((stageFrac - 0.48) / 0.14, 2))
      const workSway = Math.sin(time * 7.2)

      defLeft.position.set(
        -0.115 + Math.sin(time * 2.1) * 0.004,
        -0.055 - (1 - drawSmooth) * 0.2 + Math.cos(time * 2.6) * 0.004,
        -0.045
      )
      defLeft.rotation.set(0.32 - (1 - drawSmooth) * 0.35, 0.36, -0.14 + Math.sin(time * 1.9) * 0.02)

      defRight.position.set(
        0.095 - snip * 0.028 + workSway * 0.009,
        -0.072 - (1 - drawSmooth) * 0.22 - snip * 0.018 + Math.abs(workSway) * 0.006,
        -0.055 - snip * 0.032
      )
      defRight.rotation.set(-0.24 - snip * 0.24, -0.34 - snip * 0.12, 0.18 + workSway * 0.06)

      // Open jaws wide before snip, snap shut sharply on snip!
      const jawOpen = 0.24 * (1 - snip)
      jawLeft.rotation.y = jawOpen
      jawRight.rotation.y = -jawOpen

      // Micro-spark burst right as cutter jaws snap!
      for (const sp of vmSparks) {
        const sparkLife = Math.max(0, (stageFrac - 0.46) / 0.26)
        const visible = stageFrac >= 0.46 && stageFrac <= 0.74
        sp.mesh.visible = visible
        if (visible) {
          const r = 0.012 + sparkLife * 0.055
          sp.mesh.position.set(
            Math.cos(sp.angle + Math.floor(stageFloat)) * r,
            Math.sin(sp.angle) * r * 0.7 + 0.005,
            -0.062 - sparkLife * 0.018
          )
          sp.mesh.scale.setScalar(Math.max(0.1, 1 - sparkLife))
          sp.mat.opacity = 1 - sparkLife
        }
      }

      const stageLabel =
        p < 0.25 ? 'SYNCING' : p < 0.5 ? 'WIRE 1/3' : p < 0.75 ? 'WIRE 2/3' : 'FINAL CUT'
      const pctStep = Math.min(100, Math.round((p * 100) / 5) * 5)
      defLcd.paint(stageLabel, `${pctStep}%`, fuseLeft < 5 ? '#ffd266' : '#66f2ff', '#071a22', p)
      defLedMat.color.set('#5ef0ff').multiplyScalar(1.4 + 1.2 * Math.abs(Math.sin(time * 12)))
    }
  }

  return { root, plantGroup, defuseGroup, update }
}

/**
 * Compact 3rd-person C4 satchel & defusal tool prop mounted on remote/spectated avatars.
 */
export function buildAvatarBombProp(parent) {
  const holder = group(parent, 0, 0.96, -0.34)
  const c4 = buildC4Core({ withDynamicLcd: false, withKeys: false })
  c4.root.scale.setScalar(0.82)
  c4.root.rotation.set(0.35, Math.PI, 0)
  holder.add(c4.root)

  const M = sharedBombMaterials()
  const tool = group(parent, 0.06, 0.88, -0.36)
  pad(tool, -0.12, 0.04, 0.02, 0.12, 0.036, 0.16, M.toolBody, 0.006)
  box(tool, -0.12, 0.062, 0.01, 0.08, 0.008, 0.09, M.cyanGlow)
  pad(tool, 0.08, 0, -0.02, 0.032, 0.024, 0.14, M.toolGrip, 0.005)
  pad(tool, 0.08, 0, -0.11, 0.022, 0.018, 0.07, M.steel, 0.003)

  holder.visible = false
  tool.visible = false
  return { plantProp: holder, defuseProp: tool, ledMat: c4.ledMat }
}
