import * as T from 'three'
import { bake, ball, box, cylinder, group, neon, rod, sign, solid } from '../geometry.js'
import { turnoutAsphalt } from '../surface-materials.js'
import { blacktop } from '../../shared/blacktop.js'
import { container, coverPaint, dockLighting } from './yard.js'
import { dispatchCabin } from './dockworks.js'
import { weatheredPaint } from './quay-materials.js'

const stone = solid('#9a9688'),
  slate = solid('#2a363c'),
  darkAlloy = solid('#1f282d', 'metal'),
  hullArmor = solid('#324249', 'metal'),
  oliveMetal = solid('#405256', 'metal'),
  steel = solid('#8c9896', 'metal'),
  amber = solid('#e2a54a'),
  cream = solid('#e8e1cc'),
  rust = solid('#b95a3f'),
  glass = solid('#5f8792', 'metal'),
  carbon = solid('#1a1f22')
const signOpts = { brightness: 0.94 }

function heliMesh(scene) {
  const root = group(scene)
  root.rotation.order = 'YXZ'
  const body = group(root)

  // Heavy tubular twin landing skids with swept front toes and cross struts
  for (const side of [-1, 1]) {
    rod(body, [side * 1.24, 0.08, -2.55], [side * 1.24, 0.08, 2.25], 0.058, darkAlloy, 10)
    rod(body, [side * 1.24, 0.08, -2.55], [side * 1.24, 0.34, -3.02], 0.054, darkAlloy, 10)
    rod(body, [side * 1.24, 0.08, -1.25], [side * 0.88, 0.56, -1.15], 0.048, steel, 10)
    rod(body, [side * 1.24, 0.08, 1.35], [side * 0.88, 0.56, 1.25], 0.048, steel, 10)
    // Footstep bar along open cabin door for quick boarding
    box(body, side * 1.32, 0.24, 0.55, 0.16, 0.04, 1.85, darkAlloy)
  }

  // Lower armored belly pan & chin FLIR sensor gimbal
  box(body, 0, 0.55, -0.35, 1.98, 0.22, 4.95, darkAlloy)
  box(body, 0, 0.68, -2.95, 1.56, 0.38, 1.25, hullArmor)
  ball(body, 0, 0.66, -3.65, 1.22, 0.52, 1.15, hullArmor)
  // Chin optical sensor turret
  cylinder(body, 0, 0.36, -3.35, 0.22, 0.14, darkAlloy, 1, 12)
  ball(body, 0, 0.26, -3.42, 0.34, 0.3, 0.36, carbon)
  ball(body, 0, 0.26, -3.57, 0.15, 0.15, 0.08, neon('#72f2e0', 1.3))

  // Cockpit frame, armored windshield, instrument console & glowing MFD screens
  box(body, 0, 0.92, -2.55, 1.62, 0.42, 0.92, slate)
  box(body, 0, 1.05, -2.28, 1.26, 0.22, 0.28, carbon)
  for (const sx of [-0.36, 0, 0.36])
    box(body, sx, 1.08, -2.14, 0.26, 0.15, 0.03, neon('#6cebd9', 1.35))
  // Pilot cyclic stick
  rod(body, [0, 0.66, -1.78], [0, 1.02, -1.94], 0.024, steel, 8)
  // Swept armored windscreen & cockpit pillars
  const windshield = box(body, 0, 1.46, -2.42, 1.66, 0.88, 0.07, glass)
  windshield.rotation.x = -0.62
  for (const side of [-1, 1]) {
    rod(body, [side * 0.82, 1.1, -2.86], [side * 0.78, 1.88, -2.02], 0.05, darkAlloy, 8)
    rod(body, [side * 0.92, 1.02, -2.05], [side * 0.86, 1.88, -1.62], 0.055, hullArmor, 8)
    box(body, side * 0.94, 0.92, -1.98, 0.16, 0.56, 1.48, hullArmor)
    box(body, side * 0.92, 1.45, -1.95, 0.08, 0.58, 1.02, glass)
  }
  // Cockpit armored roof & nose brow
  box(body, 0, 1.94, -1.75, 1.72, 0.18, 1.15, hullArmor)

  // Open-door troop cabin floor, rear bulkhead, ceiling & internal seats
  box(body, 0, 0.66, 0.85, 2.02, 0.12, 2.95, solid('#495559'))
  box(body, 0, 1.36, 2.28, 1.98, 1.45, 0.32, hullArmor)
  box(body, 0, 2.02, 0.65, 1.96, 0.24, 3.25, hullArmor)
  // Sliding cabin doors locked open toward the aft fuselage
  for (const side of [-1, 1]) {
    box(body, side * 1.08, 1.28, 2.12, 0.11, 1.18, 1.24, oliveMetal)
    box(body, side * 1.12, 1.48, 2.12, 0.05, 0.44, 0.78, glass)
    box(body, side * 1.06, 0.94, 2.12, 0.12, 0.12, 1.25, amber)
    // Cabin seat benches
    box(body, side * 0.74, 0.84, 1.02, 0.42, 0.12, 1.85, slate)
    box(body, side * 0.92, 1.12, 1.02, 0.1, 0.46, 1.85, slate)
    // Stub weapon/sensor pylons & wingtip navigation lamps
    box(body, side * 1.45, 1.46, 0.72, 0.92, 0.14, 0.54, darkAlloy).rotation.z = -side * 0.12
    box(
      body,
      side * 1.92,
      1.42,
      0.72,
      0.16,
      0.1,
      0.22,
      neon(side < 0 ? '#ff5946' : '#65f0a8', 1.45)
    )
    // Fuselage tactical stripe & markings
    box(body, side * 1.02, 0.84, -1.85, 0.06, 0.11, 1.4, amber)
    sign(
      body,
      'BLACKTOP · H-04',
      side * 1.05,
      1.26,
      2.12,
      1.15,
      0.19,
      '#f7d694',
      (side * Math.PI) / 2,
      signOpts
    )
  }

  // Twin turbine engine nacelles, intakes, titanium exhausts & main mast housing
  for (const side of [-1, 1]) {
    box(body, side * 0.52, 2.26, 0.45, 0.66, 0.44, 2.45, oliveMetal)
    cylinder(body, side * 0.52, 2.26, -0.82, 0.24, 0.34, darkAlloy, 1, 14).rotation.x = Math.PI / 2
    cylinder(body, side * 0.52, 2.28, 1.76, 0.21, 0.42, steel, 0.82, 14).rotation.x = Math.PI / 2
    box(body, side * 0.52, 2.28, 1.96, 0.28, 0.24, 0.1, carbon)
  }
  cylinder(body, 0, 2.38, -0.05, 0.34, 0.54, darkAlloy, 0.78, 14)

  // Swept aerodynamic tail boom, horizontal stabilizer wings & vertical fin
  rod(body, [0, 1.56, 2.35], [0, 1.72, 6.75], 0.34, hullArmor, 12)
  rod(body, [0, 1.56, 2.35], [0, 1.72, 6.75], 0.22, oliveMetal, 10)
  box(body, 0, 1.72, 5.15, 2.65, 0.1, 0.62, oliveMetal)
  for (const side of [-1, 1])
    box(body, side * 1.32, 1.78, 5.2, 0.09, 0.56, 0.72, darkAlloy)
  const fin = box(body, 0, 2.32, 6.68, 0.22, 1.65, 0.92, hullArmor)
  fin.rotation.x = 0.26
  box(body, 0, 2.32, 6.68, 0.24, 0.22, 0.94, amber).rotation.x = 0.26
  const lowerFin = box(body, 0, 1.18, 6.52, 0.14, 0.72, 0.52, darkAlloy)
  lowerFin.rotation.x = -0.22
  bake(body, true)

  // Flashing tail anti-collision beacon
  const beaconMat = neon('#ff4d3b', 1.7)
  const beacon = new T.Mesh(new T.SphereGeometry(0.11, 10, 8), beaconMat)
  beacon.position.set(0, 3.16, 6.9)
  root.add(beacon)

  // Animated 4-blade Main Rotor + translucent motion-blur disc
  const mainRotor = group(root, 0, 2.86, -0.05)
  cylinder(mainRotor, 0, -0.1, 0, 0.12, 0.36, steel, 1, 12)
  cylinder(mainRotor, 0, 0.08, 0, 0.32, 0.14, darkAlloy, 1, 12)
  for (let i = 0; i < 4; i++) {
    const bladeWrap = group(mainRotor)
    bladeWrap.rotation.y = (i * Math.PI) / 2
    const blade = box(bladeWrap, 2.75, 0.03, 0, 5.25, 0.045, 0.28, carbon)
    blade.rotation.x = 0.09
    box(bladeWrap, 5.18, 0.035, 0, 0.38, 0.05, 0.29, amber).rotation.x = 0.09
  }
  const blurMat = new T.MeshBasicMaterial({
    color: '#c8d6d4',
    opacity: 0.16,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide
  })
  const rotorDisc = new T.Mesh(new T.RingGeometry(0.55, 5.4, 36), blurMat)
  rotorDisc.rotation.x = -Math.PI / 2
  rotorDisc.position.y = 0.05
  mainRotor.add(rotorDisc)

  // Animated 4-blade Tail Rotor
  const tailRotor = group(root, 0.26, 2.52, 6.82)
  cylinder(tailRotor, 0, 0, 0, 0.12, 0.16, steel, 1, 10).rotation.z = Math.PI / 2
  for (let i = 0; i < 4; i++) {
    const tw = group(tailRotor)
    tw.rotation.x = (i * Math.PI) / 2
    box(tw, 0.04, 0.48, 0, 0.03, 0.88, 0.12, carbon)
    box(tw, 0.045, 0.85, 0, 0.035, 0.14, 0.125, amber)
  }

  return { root, mainRotor, tailRotor, blurMat, beacon }
}

function helipadMark(parent, pad) {
  const g = group(parent, pad.x, 0.015, pad.z)
  const padMat = solid('#4b5859')
  const ring = new T.Mesh(new T.RingGeometry(pad.radius - 0.55, pad.radius, 32), amber)
  ring.rotation.x = -Math.PI / 2
  g.add(ring)
  const fill = new T.Mesh(new T.CircleGeometry(pad.radius - 0.55, 32), padMat)
  fill.rotation.x = -Math.PI / 2
  fill.position.y = -0.005
  g.add(fill)
  // Bold yellow 'H'
  box(g, -1.65, 0.01, 0, 0.65, 0.02, 4.8, amber)
  box(g, 1.65, 0.01, 0, 0.65, 0.02, 4.8, amber)
  box(g, 0, 0.01, 0, 3.3, 0.02, 0.65, amber)
  // Green landing zone corner lights
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      box(g, sx * (pad.radius + 0.35), 0.18, sz * (pad.radius + 0.35), 0.34, 0.36, 0.34, darkAlloy)
      box(
        g,
        sx * (pad.radius + 0.35),
        0.4,
        sz * (pad.radius + 0.35),
        0.24,
        0.12,
        0.24,
        neon('#6ef2b4', 1.4)
      )
    }
}

function bombSiteMark(parent, site) {
  const g = group(parent, site.x, 0, site.z)
  const accent = site.id === 'A' ? '#ff9f5a' : '#72e3d4'
  const ring = new T.Mesh(new T.RingGeometry(site.radius - 0.25, site.radius, 36), neon(accent, 1.15))
  ring.rotation.x = -Math.PI / 2
  ring.position.y = 0.02
  g.add(ring)
  // Landmark prop offset slightly from center so players can plant right inside the zone
  if (site.id === 'A') {
    cylinder(g, 0, 1.1, -2.4, 1.25, 2.2, hullArmor, 0.85, 16)
    cylinder(g, 0, 2.35, -2.4, 0.72, 0.45, neon('#ffab5e', 1.35), 1, 14)
    sign(g, 'SITE A · REACTOR', 0, 2.85, -2.4, 3.6, 0.55, '#ffe0a8', 0, signOpts)
  } else {
    box(g, 2.35, 1.15, 0, 1.65, 2.3, 2.6, slate)
    box(g, 1.5, 1.35, 0, 0.08, 0.8, 1.4, neon('#72e3d4', 1.3))
    sign(g, 'SITE B · VAULT', 2.35, 2.8, 0, 3.4, 0.55, '#cffaf4', -Math.PI / 2, signOpts)
  }
}

export function buildBlacktop(scene) {
  dockLighting(scene, 95)
  scene.fog = new T.FogExp2('#bfc6c1', 0.0036)
  const p = group(scene)

  // Vast surrounding desert/tarmac basin & raised concrete compound
  const outer = box(scene, 0, -0.35, 0, 420, 0.6, 420, solid('#787567'))
  outer.receiveShadow = true
  const size = blacktop.compound * 2
  const deck = box(scene, 0, -0.02, 0, size, 0.04, size, turnoutAsphalt(new T.Vector2(4, -5)))
  deck.receiveShadow = true
  box(p, 0, -0.26, 0, size + 1.2, 0.44, size + 1.2, stone)

  // Low tactical compound curbing & floodlight masts (kept low on South & East for clean helicopter flight)
  for (const side of [-1, 1]) {
    box(p, side * (blacktop.compound + 0.35), 0.55, 0, 0.7, 1.1, size + 1.2, stone)
    box(p, 0, 0.55, side * (blacktop.compound + 0.35), size + 1.2, 1.1, 0.7, stone)
    // Tall North-West security towers (background framing)
    for (const z of [-44, 0, 44]) {
      const x = side * (blacktop.compound + 1.2)
      rod(p, [x, 0, z], [x, 11, z], 0.14, steel, 8)
      box(p, x, 11, z, 2.4, 0.34, 0.7, darkAlloy)
      box(p, x, 10.8, z, 2.1, 0.08, 0.56, neon('#ffe7be', 1.35))
    }
  }

  // Helipads (H1, H2, H3) and Bomb Sites (A & B)
  for (const pad of blacktop.pads) helipadMark(p, pad)
  for (const site of blacktop.sites) bombSiteMark(p, site)

  // Extraction Airspace Perimeter Beacons at ±84m so pilots clearly see where extraction triggers
  const ext = blacktop.extractRadius
  for (let d = -ext; d <= ext; d += 24) {
    for (const [bx, bz] of [
      [d, ext],
      [d, -ext],
      [ext, d],
      [-ext, d]
    ]) {
      cylinder(p, bx, 1.6, bz, 0.32, 3.2, darkAlloy, 0.7, 8)
      ball(p, bx, 3.4, bz, 0.65, 0.65, 0.65, neon('#ffb457', 1.45))
    }
  }

  // Compound tactical covers
  const crateSkin = coverPaint(true),
    concreteSkin = coverPaint(false)
  for (const b of blacktop.covers) {
    if (b.landmark === 'command') dispatchCabin(p, b)
    else if (['teal', 'oxide', 'bone'].includes(b.paint))
      container(p, b.x, 0, b.z, b.w, b.d, b.h, b.paint)
    else {
      const crate = b.paint === 'crate'
      box(p, b.x, b.h / 2, b.z, b.w, b.h, b.d, crate ? crateSkin : concreteSkin)
      for (const side of [-1, 1]) {
        box(
          p,
          b.x + side * b.w * 0.36,
          b.h / 2,
          b.z,
          0.11,
          b.h + 0.02,
          b.d + 0.03,
          crate ? darkAlloy : amber
        )
      }
    }
  }

  // Distant backdrop hangar & mesas outside flight airspace
  box(p, -24, 7.5, -124, 34, 15, 18, solid('#6c7b7c'))
  box(p, 26, 6.5, -126, 28, 13, 16, solid('#7a847e'))
  box(p, -126, 6, -12, 18, 12, 42, solid('#6e7b7a'))

  bake(p, true)
  p.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = o.receiveShadow = true
      if (['matte', 'metal'].includes(o.material.userData.batch))
        o.material = weatheredPaint(o.material)
    }
  })

  // Dynamic Helicopter, Planted Bomb Charge, and Blast Fireball
  const heli = heliMesh(scene)
  const bombGroup = group(scene)
  box(bombGroup, 0, 0.14, 0, 0.56, 0.28, 0.38, darkAlloy)
  box(bombGroup, 0, 0.29, 0, 0.42, 0.05, 0.24, rust)
  const bombLedMat = neon('#ff4433', 1.8)
  const bombLed = new T.Mesh(new T.SphereGeometry(0.14, 10, 8), bombLedMat)
  bombLed.position.set(0, 0.38, 0)
  bombGroup.add(bombLed)
  const bombBeamMat = new T.MeshBasicMaterial({
    color: '#ff523d',
    opacity: 0.28,
    transparent: true,
    depthWrite: false
  })
  const bombBeam = new T.Mesh(new T.CylinderGeometry(0.14, 0.45, 14, 10, 1, true), bombBeamMat)
  bombBeam.position.set(0, 7, 0)
  bombGroup.add(bombBeam)
  bombGroup.visible = false

  const blastMat = new T.MeshBasicMaterial({
    color: '#ff9842',
    opacity: 0,
    transparent: true,
    depthWrite: false
  })
  const blast = new T.Mesh(new T.SphereGeometry(1, 18, 14), blastMat)
  blast.visible = false
  scene.add(blast)

  let rotorAngle = 0,
    lastTime = 0

  return (s, now, time, overrideHeli = null) => {
    const dt = Math.min(0.1, Math.max(0, time - lastTime))
    lastTime = time
    const h = overrideHeli || s?.heli
    if (h) {
      heli.root.visible = true
      const hoverBob = !h.landed && !h.destroyed ? Math.sin(time * 3.4) * 0.07 : 0
      heli.root.position.set(h.x, (h.y || 0) + hoverBob, h.z)
      heli.root.rotation.set(h.pitch || 0, h.yaw || 0, h.roll || 0, 'YXZ')
      const rpm = h.destroyed ? 0 : Math.max(0, Math.min(1, h.rpm ?? 1))
      rotorAngle += dt * (2.5 + rpm * 30)
      heli.mainRotor.rotation.y = rotorAngle
      heli.tailRotor.rotation.x = rotorAngle * 2.4
      heli.blurMat.opacity = rpm > 0.45 ? 0.16 * rpm : 0
      heli.beacon.visible = !h.destroyed && Math.floor(time * 2.4) % 2 === 0
    } else {
      heli.root.visible = false
    }

    const b = s?.bomb
    if (b && b.state === 'planted') {
      bombGroup.visible = true
      bombGroup.position.set(b.x, 0, b.z)
      const left = Math.max(0, (b.detonateAt - now) / 1000)
      const rate = left < 5 ? 10 : left < 12 ? 5 : 2.2
      const pulse = 0.5 + 0.5 * Math.sin(time * rate * Math.PI * 2)
      bombLed.scale.setScalar(0.85 + pulse * 0.75)
      bombBeamMat.opacity = 0.12 + pulse * 0.22
    } else {
      bombGroup.visible = false
    }

    if (b && b.state === 'detonated') {
      const age = Math.max(0, (now - (b.detonateAt || now)) / 1000)
      if (age < 2.4) {
        blast.visible = true
        blast.position.set(b.x, 1.2 + age * 4, b.z)
        blast.scale.setScalar(1.5 + age * 14)
        blastMat.opacity = Math.max(0, 0.85 * (1 - age / 2.4))
      } else {
        blast.visible = false
      }
    } else if (h && h.destroyed) {
      const age = Math.max(0, (now - (h.crashAt || now)) / 1000)
      if (age < 1.8) {
        blast.visible = true
        blast.position.set(h.x, (h.y || 0) + 1.2, h.z)
        blast.scale.setScalar(1.2 + age * 8.5)
        blastMat.opacity = Math.max(0, 0.8 * (1 - age / 1.8))
      } else {
        blast.visible = false
      }
    } else {
      blast.visible = false
    }
  }
}
