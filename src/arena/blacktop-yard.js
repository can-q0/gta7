import * as T from 'three'
import { bake, ball, blobTexture, box, cylinder, flare, group, neon, rod, sign, solid } from '../geometry.js'
import { blacktop } from '../../shared/blacktop.js'
import { container, coverPaint, dockLighting } from './yard.js'
import { dispatchCabin } from './dockworks.js'
import { blacktopPaving, coastalTerrain, dockGlass, weatheredPaint } from './quay-materials.js'
import { createCoastalRidge, createSeabirds } from './atmosphere.js'

const concrete = solid('#a7a397'),
  curb = solid('#bbb6a8'),
  roadPaint = solid('#cfd0c4'),
  slate = solid('#293338'),
  darkAlloy = solid('#1d2428', 'metal'),
  hullArmor = solid('#303d44', 'metal'),
  oliveMetal = solid('#3d4c50', 'metal'),
  steel = solid('#899492', 'metal'),
  copper = solid('#9e744f', 'metal'),
  amber = solid('#d49a48'),
  rust = solid('#a8543d'),
  carbon = solid('#171b1e')
const signOpts = { brightness: 0.9 }

function heliMesh(scene) {
  const root = group(scene)
  root.rotation.order = 'YXZ'
  const body = group(root)
  const canopyGlass = dockGlass()

  // Heavy tubular twin landing skids with swept front toes and angled cross-struts
  for (const side of [-1, 1]) {
    rod(body, [side * 1.24, 0.08, -2.55], [side * 1.24, 0.08, 2.25], 0.056, darkAlloy, 10)
    rod(body, [side * 1.24, 0.08, -2.55], [side * 1.24, 0.34, -3.02], 0.052, darkAlloy, 10)
    rod(body, [side * 1.24, 0.08, -1.25], [side * 0.88, 0.56, -1.15], 0.046, steel, 10)
    rod(body, [side * 1.24, 0.08, 1.35], [side * 0.88, 0.56, 1.25], 0.046, steel, 10)
    box(body, side * 1.31, 0.24, 0.55, 0.15, 0.036, 1.85, darkAlloy)
  }

  // Sculpted armored belly pan, tapered nose & chin FLIR sensor gimbal
  box(body, 0, 0.55, -0.35, 1.98, 0.22, 4.95, darkAlloy)
  box(body, 0, 0.68, -2.95, 1.56, 0.38, 1.25, hullArmor)
  ball(body, 0, 0.66, -3.65, 1.22, 0.5, 1.15, hullArmor)
  cylinder(body, 0, 0.36, -3.35, 0.21, 0.14, darkAlloy, 1, 12)
  ball(body, 0, 0.26, -3.42, 0.32, 0.28, 0.34, carbon)
  ball(body, 0, 0.26, -3.56, 0.12, 0.12, 0.06, solid('#385a60', 'metal'))

  // Cockpit frame, armored windshield, instrument console & subtle avionics display
  box(body, 0, 0.92, -2.55, 1.62, 0.42, 0.92, slate)
  box(body, 0, 1.05, -2.28, 1.26, 0.22, 0.28, carbon)
  for (const sx of [-0.36, 0, 0.36])
    box(body, sx, 1.08, -2.14, 0.24, 0.14, 0.03, neon('#58c9b8', 0.95))
  rod(body, [0, 0.66, -1.78], [0, 1.02, -1.94], 0.022, steel, 8)
  const windshield = box(body, 0, 1.46, -2.42, 1.66, 0.88, 0.065, canopyGlass)
  windshield.rotation.x = -0.62
  for (const side of [-1, 1]) {
    rod(body, [side * 0.82, 1.1, -2.86], [side * 0.78, 1.88, -2.02], 0.048, darkAlloy, 8)
    rod(body, [side * 0.92, 1.02, -2.05], [side * 0.86, 1.88, -1.62], 0.052, hullArmor, 8)
    box(body, side * 0.94, 0.92, -1.98, 0.16, 0.56, 1.48, hullArmor)
    box(body, side * 0.92, 1.45, -1.95, 0.075, 0.58, 1.02, canopyGlass)
  }
  box(body, 0, 1.94, -1.75, 1.72, 0.18, 1.15, hullArmor)

  // Open-door troop cabin floor, rear bulkhead, ceiling & internal seats
  box(body, 0, 0.66, 0.85, 2.02, 0.12, 2.95, solid('#455054'))
  box(body, 0, 1.36, 2.28, 1.98, 1.45, 0.32, hullArmor)
  box(body, 0, 2.02, 0.65, 1.96, 0.24, 3.25, hullArmor)
  for (const side of [-1, 1]) {
    box(body, side * 1.08, 1.28, 2.12, 0.11, 1.18, 1.24, oliveMetal)
    box(body, side * 1.12, 1.48, 2.12, 0.05, 0.44, 0.78, canopyGlass)
    box(body, side * 1.06, 0.94, 2.12, 0.12, 0.09, 1.25, amber)
    box(body, side * 0.74, 0.84, 1.02, 0.42, 0.12, 1.85, slate)
    box(body, side * 0.92, 1.12, 1.02, 0.1, 0.46, 1.85, slate)
    // Stub stabilizer pylons & realistic navigation lamps
    box(body, side * 1.45, 1.46, 0.72, 0.92, 0.13, 0.52, darkAlloy).rotation.z = -side * 0.12
    box(
      body,
      side * 1.91,
      1.42,
      0.72,
      0.12,
      0.08,
      0.16,
      neon(side < 0 ? '#e85242' : '#58d994', 1.1)
    )
    box(body, side * 1.02, 0.84, -1.85, 0.055, 0.09, 1.4, amber)
    sign(
      body,
      'H-04',
      side * 1.05,
      1.26,
      2.12,
      0.72,
      0.2,
      '#e9dfc8',
      (side * Math.PI) / 2,
      signOpts
    )
  }

  // Twin turbine engine nacelles, intakes, titanium exhausts & main rotor mast housing
  for (const side of [-1, 1]) {
    box(body, side * 0.52, 2.26, 0.45, 0.66, 0.44, 2.45, oliveMetal)
    cylinder(body, side * 0.52, 2.26, -0.82, 0.24, 0.34, darkAlloy, 1, 14).rotation.x = Math.PI / 2
    cylinder(body, side * 0.52, 2.28, 1.76, 0.21, 0.42, steel, 0.82, 14).rotation.x = Math.PI / 2
    box(body, side * 0.52, 2.28, 1.96, 0.28, 0.24, 0.1, carbon)
  }
  cylinder(body, 0, 2.38, -0.05, 0.34, 0.54, darkAlloy, 0.78, 14)

  // Swept aerodynamic tail boom, horizontal stabilizer wings & vertical fin
  rod(body, [0, 1.56, 2.35], [0, 1.72, 6.75], 0.33, hullArmor, 12)
  box(body, 0, 1.72, 5.15, 2.65, 0.1, 0.62, oliveMetal)
  for (const side of [-1, 1])
    box(body, side * 1.32, 1.78, 5.2, 0.09, 0.56, 0.72, darkAlloy)
  const fin = box(body, 0, 2.32, 6.68, 0.22, 1.65, 0.92, hullArmor)
  fin.rotation.x = 0.26
  box(body, 0, 2.32, 6.68, 0.23, 0.18, 0.93, amber).rotation.x = 0.26
  const lowerFin = box(body, 0, 1.18, 6.52, 0.14, 0.72, 0.52, darkAlloy)
  lowerFin.rotation.x = -0.22
  // Aviation details: fast-rope deployment bars, tail whip antennas & cockpit pilot seatbacks
  for (const side of [-1, 1]) {
    rod(body, [side * 1.15, 1.98, 0.1], [side * 1.15, 1.98, 1.55], 0.032, steel, 8)
    rod(body, [side * 0.95, 1.98, 0.2], [side * 1.15, 1.98, 0.2], 0.028, steel, 6)
    rod(body, [side * 0.95, 1.98, 1.45], [side * 1.15, 1.98, 1.45], 0.028, steel, 6)
    box(body, side * 0.42, 1.16, -1.42, 0.42, 0.68, 0.11, slate)
  }
  rod(body, [0, 1.85, 3.85], [0, 2.68, 4.15], 0.014, steel, 6)
  rod(body, [0, 1.48, 4.65], [0, 0.92, 4.82], 0.014, steel, 6)
  bake(body, true)
  body.traverse((o) => {
    if (!o.isMesh) return
    o.castShadow = o.receiveShadow = true
    if (['matte', 'metal'].includes(o.material.userData.batch)) o.material = weatheredPaint(o.material, true)
  })

  // Subtle flashing aviation anti-collision tail beacon
  const beaconMat = neon('#ff4d3c', 2.2)
  const beacon = new T.Mesh(new T.SphereGeometry(0.085, 10, 8), beaconMat)
  beacon.position.set(0, 3.14, 6.9)
  root.add(beacon)

  // Animated 4-blade Main Rotor + realistic dark motion-blur disc
  const mainRotor = group(root, 0, 2.86, -0.05)
  const rotorSteel = new T.MeshStandardMaterial({ color: '#8a9492', roughness: 0.34, metalness: 0.78 })
  const rotorCarbon = new T.MeshStandardMaterial({ color: '#1b2024', roughness: 0.52, metalness: 0.22 })
  const rotorTip = new T.MeshStandardMaterial({ color: '#d89f48', roughness: 0.45, metalness: 0.18 })
  cylinder(mainRotor, 0, -0.1, 0, 0.14, 0.38, rotorSteel, 1, 14)
  cylinder(mainRotor, 0, 0.08, 0, 0.36, 0.16, rotorCarbon, 1, 14)
  for (let i = 0; i < 4; i++) {
    const bladeWrap = group(mainRotor)
    bladeWrap.rotation.y = (i * Math.PI) / 2
    const blade = box(bladeWrap, 2.75, 0.03, 0, 5.25, 0.045, 0.28, rotorCarbon)
    blade.rotation.x = 0.09
    blade.castShadow = true
    box(bladeWrap, 5.18, 0.035, 0, 0.32, 0.05, 0.285, rotorTip).rotation.x = 0.09
  }
  const blurMat = new T.MeshBasicMaterial({
    color: '#1b2124',
    opacity: 0.15,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide
  })
  const rotorDisc = new T.Mesh(new T.RingGeometry(0.65, 5.38, 40), blurMat)
  rotorDisc.rotation.x = -Math.PI / 2
  rotorDisc.position.y = 0.05
  mainRotor.add(rotorDisc)

  // Animated 4-blade Tail Rotor
  const tailRotor = group(root, 0.26, 2.52, 6.82)
  cylinder(tailRotor, 0, 0, 0, 0.12, 0.16, rotorSteel, 1, 12).rotation.z = Math.PI / 2
  for (let i = 0; i < 4; i++) {
    const tw = group(tailRotor)
    tw.rotation.x = (i * Math.PI) / 2
    box(tw, 0.04, 0.48, 0, 0.03, 0.88, 0.12, rotorCarbon)
    box(tw, 0.045, 0.85, 0, 0.035, 0.12, 0.122, rotorTip)
  }

  // Soft altitude-responsive ground contact shadow & swirling rotor-wash dust ring
  const groundShadeMat = new T.MeshBasicMaterial({
    map: blobTexture(),
    color: '#0e1315',
    opacity: 0.46,
    transparent: true,
    depthWrite: false
  })
  const groundShade = new T.Mesh(new T.PlaneGeometry(11.5, 13.5), groundShadeMat)
  groundShade.rotation.x = -Math.PI / 2
  scene.add(groundShade)

  const washMat = new T.MeshBasicMaterial({
    color: '#c9bfa8',
    opacity: 0,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide
  })
  const washRing = new T.Mesh(new T.RingGeometry(3.2, 6.6, 36), washMat)
  washRing.rotation.x = -Math.PI / 2
  scene.add(washRing)

  return { root, mainRotor, tailRotor, blurMat, beacon, groundShade, groundShadeMat, washRing, washMat }
}

// Realistic industrial substation & reactor core (the unmarked central bomb objective).
function reactorCore(parent) {
  const g = group(parent, 0, 0, -6)
  // Concrete equipment pad flush with tarmac + subtle weathered safety curbing
  box(g, 0, 0.02, 0, 12.6, 0.04, 11.4, solid('#7e7d74'))
  for (const side of [-1, 1]) {
    box(g, side * 6.25, 0.05, 0, 0.16, 0.08, 11.4, curb)
    box(g, 0, 0.05, side * 5.65, 12.6, 0.08, 0.16, curb)
  }
  // Overhead steel gantry bridge spanning the turbine yard (high enough to walk cleanly under)
  for (const sx of [-6.0, 6.0]) {
    for (const sz of [-4.4, 4.4]) {
      box(g, sx, 2.5, sz, 0.34, 5.0, 0.34, steel)
    }
    box(g, sx, 4.95, 0, 0.28, 0.32, 9.1, darkAlloy)
  }
  for (const sz of [-4.4, 0, 4.4]) {
    box(g, 0, 5.05, sz, 12.3, 0.34, 0.32, steel)
  }
  // Overhead insulated high-voltage busbars & ceramic bushings
  for (const x of [-3.2, 0, 3.2]) {
    rod(g, [x, 5.35, -4.6], [x, 5.35, 4.6], 0.05, copper, 8)
    for (const sz of [-4.4, 4.4]) cylinder(g, x, 5.3, sz, 0.14, 0.48, solid('#c7c0b0'), 0.8, 10)
  }
  // Realistic turbine generator housings along the back edge of the core bay (north side, clear of center floor)
  for (const tx of [-2.4, 2.4]) {
    cylinder(g, tx, 1.35, -5.2, 1.15, 2.7, hullArmor, 0.92, 18)
    cylinder(g, tx, 2.75, -5.2, 0.82, 0.35, darkAlloy, 1, 14)
    cylinder(g, tx, 3.15, -5.2, 0.28, 0.85, steel, 1, 12)
    // Cooling pipe manifolds connecting turbines to overhead gantry
    rod(g, [tx, 2.6, -5.2], [tx, 4.85, -4.4], 0.11, steel, 8)
  }
  // Central armored steel power switchgear & control console (flanked by open walkable floor)
  box(g, 0, 0.95, -5.3, 2.2, 1.9, 1.25, slate)
  box(g, 0, 1.25, -4.64, 1.65, 0.72, 0.08, darkAlloy)
  box(g, -0.42, 1.3, -4.58, 0.38, 0.24, 0.03, neon('#62c4b4', 0.85))
  box(g, 0.36, 1.3, -4.58, 0.32, 0.14, 0.03, amber)
  sign(g, 'SUBSTATION 01 · HIGH VOLTAGE', 0, 5.05, 4.58, 5.4, 0.42, '#e8e0cc', 0, signOpts)
}

function substationPier(parent, b) {
  const g = group(parent, b.x, 0, b.z)
  box(g, 0, b.h / 2, 0, b.w, b.h, b.d, concrete)
  box(g, 0, b.h + 0.08, 0, b.w + 0.16, 0.16, b.d + 0.16, darkAlloy)
  // Steel transformer cooling fins along the inward face
  const face = b.x < 0 ? 1 : -1
  for (let zz = -b.d * 0.38; zz <= b.d * 0.38; zz += 0.95) {
    box(g, face * (b.w / 2 + 0.1), b.h * 0.52, zz, 0.22, b.h * 0.72, 0.12, slate)
  }
  // Insulator stacks on roof
  for (const zz of [-2.4, 0, 2.4]) {
    cylinder(g, 0, b.h + 0.55, zz, 0.18, 0.95, solid('#cfc8b8'), 0.82, 10)
    cylinder(g, 0, b.h + 1.08, zz, 0.24, 0.12, steel, 1, 10)
  }
}

function hangarBlock(parent, b) {
  const g = group(parent, b.x, 0, b.z)
  const cladding = b.paint === 'teal' ? oliveMetal : solid('#6e7878')
  const glazing = dockGlass()
  box(g, 0, b.h / 2, 0, b.w, b.h, b.d, cladding)
  // Concrete plinth base & dark steel roof parapet
  box(g, 0, 0.45, 0, b.w + 0.12, 0.9, b.d + 0.12, concrete)
  box(g, 0, b.h + 0.14, 0, b.w + 0.28, 0.28, b.d + 0.28, darkAlloy)
  // Wide corrugated steel hangar bay door on south face
  box(g, 0, 2.0, b.d / 2 + 0.04, b.w * 0.58, 3.6, 0.08, slate)
  for (let y = 0.7; y < 3.6; y += 0.55)
    box(g, 0, y, b.d / 2 + 0.09, b.w * 0.56, 0.05, 0.04, steel)
  // Clerestory architectural glass strip near roofline
  box(g, 0, b.h - 0.85, b.d / 2 + 0.03, b.w * 0.82, 0.65, 0.06, glazing)
  // Rooftop HVAC unit
  box(g, b.w * 0.24, b.h + 0.65, 0, 2.4, 0.95, 1.8, steel)
}

function jerseyBarrier(parent, b) {
  const g = group(parent, b.x, 0, b.z)
  box(g, 0, b.h * 0.24, 0, b.w, b.h * 0.48, b.d, concrete)
  box(g, 0, b.h * 0.72, 0, b.w * 0.96, b.h * 0.56, b.d * 0.62, curb)
}

function fuelTankBlock(parent, b) {
  const g = group(parent, b.x, 0, b.z)
  const alongX = b.w >= b.d
  const len = (alongX ? b.w : b.d) - 1.2
  const diam = Math.min(2.35, (alongX ? b.d : b.w) * 0.78)
  const rad = diam * 0.5
  const tankY = 1.95
  const tankMat = solid('#d8d3c2')
  // Twin concrete saddle piers supporting the horizontal pressurized tank
  for (const s of [-1, 1]) {
    const off = s * len * 0.32
    if (alongX) box(g, off, 0.78, 0, 0.68, 1.56, diam * 0.92, concrete)
    else box(g, 0, 0.78, off, diam * 0.92, 1.56, 0.68, concrete)
  }
  const tank = cylinder(g, 0, tankY, 0, diam, len, tankMat, 1, 18)
  if (alongX) tank.rotation.z = Math.PI / 2
  else tank.rotation.x = Math.PI / 2
  // Domed end caps & steel retaining bands flush with the cylinder shell
  for (const s of [-1, 1]) {
    const end = s * (len / 2)
    if (alongX) {
      ball(g, end, tankY, 0, rad * 0.95, diam * 0.99, diam * 0.99, tankMat)
      cylinder(g, s * len * 0.24, tankY, 0, diam + 0.08, 0.14, rust, 1, 16).rotation.z = Math.PI / 2
    } else {
      ball(g, 0, tankY, end, diam * 0.99, diam * 0.99, rad * 0.95, tankMat)
      cylinder(g, 0, tankY, s * len * 0.24, diam + 0.08, 0.14, rust, 1, 16).rotation.x = Math.PI / 2
    }
  }
  // Top pressure relief valve, manifold riser pipe & steel inspection catwalk strip
  cylinder(g, 0, tankY + rad + 0.18, 0, 0.32, 0.36, steel, 1, 12)
  box(g, 0, tankY + rad + 0.05, 0, alongX ? len * 0.45 : 0.45, 0.06, alongX ? 0.45 : len * 0.45, darkAlloy)
  if (alongX) {
    rod(g, [-len * 0.42, 0.15, rad + 0.14], [-len * 0.42, tankY + rad, rad + 0.14], 0.045, steel, 8)
    rod(g, [-len * 0.36, 0.15, rad + 0.14], [-len * 0.36, tankY + rad, rad + 0.14], 0.045, steel, 8)
  } else {
    rod(g, [rad + 0.14, 0.15, -len * 0.42], [rad + 0.14, tankY + rad, -len * 0.42], 0.045, steel, 8)
    rod(g, [rad + 0.14, 0.15, -len * 0.36], [rad + 0.14, tankY + rad, -len * 0.36], 0.045, steel, 8)
  }
}

function truckBlock(parent, b) {
  const g = group(parent, b.x, 0, b.z)
  if (b.w > b.d) g.rotation.y = Math.PI / 2
  const len = Math.max(b.w, b.d)
  const wid = Math.min(b.w, b.d) * 0.84
  const bodyOlive = solid('#4b584d')
  const canopy = solid('#696b5c')
  const glazing = dockGlass()
  // Heavy chassis frame & bumpers
  box(g, 0, 0.72, 0, wid * 0.92, 0.28, len * 0.92, darkAlloy)
  box(g, 0, 0.65, -len * 0.47, wid * 0.98, 0.24, 0.22, steel)
  // Armored forward cab, headlights, wing mirrors & vertical exhaust stack
  box(g, 0, 1.68, -len * 0.3, wid * 0.94, 1.56, len * 0.3, bodyOlive)
  box(g, 0, 1.96, -len * 0.455, wid * 0.82, 0.58, 0.06, glazing)
  box(g, 0, 1.15, -len * 0.455, wid * 0.76, 0.46, 0.08, carbon)
  for (const side of [-1, 1]) {
    box(g, side * wid * 0.36, 1.05, -len * 0.462, 0.22, 0.13, 0.04, neon('#fff0cc', 1.35))
    box(g, side * wid * 0.54, 1.88, -len * 0.36, 0.08, 0.26, 0.06, darkAlloy)
    rod(g, [side * wid * 0.47, 1.88, -len * 0.36], [side * wid * 0.54, 1.88, -len * 0.36], 0.018, steel, 6)
  }
  rod(g, [wid * 0.48, 0.95, -len * 0.14], [wid * 0.48, 2.72, -len * 0.14], 0.055, steel, 10)
  // Rear covered cargo bed with structural rib arches
  box(g, 0, 1.24, len * 0.16, wid, 0.78, len * 0.6, bodyOlive)
  box(g, 0, 2.08, len * 0.16, wid * 0.96, 0.96, len * 0.58, canopy)
  for (let i = -2; i <= 2; i++)
    box(g, 0, 2.12, len * 0.16 + i * (len * 0.12), wid * 0.99, 1.0, 0.09, slate)
  // Six heavy rubber wheels (diameter 0.92m -> touching ground at y = 0) & steel hubs
  for (const side of [-1, 1]) {
    for (const wz of [-len * 0.32, len * 0.08, len * 0.34]) {
      const wheel = cylinder(g, side * (wid * 0.48), 0.46, wz, 0.92, 0.32, carbon, 1, 16)
      wheel.rotation.z = Math.PI / 2
      const rim = cylinder(g, side * (wid * 0.51), 0.46, wz, 0.44, 0.34, steel, 1, 12)
      rim.rotation.z = Math.PI / 2
    }
  }
}

function radarShelterBlock(parent, b) {
  const g = group(parent, b.x, 0, b.z)
  box(g, 0, b.h / 2, 0, b.w, b.h, b.d, slate)
  box(g, 0, 0.3, 0, b.w + 0.24, 0.6, b.d + 0.24, concrete)
  box(g, 0, b.h + 0.1, 0, b.w + 0.2, 0.2, b.d + 0.2, darkAlloy)
  // Steel equipment door & AC louver grilles
  box(g, 0, 1.35, b.d / 2 + 0.04, 1.25, 2.2, 0.08, steel)
  box(g, -b.w * 0.28, 1.8, b.d / 2 + 0.04, 1.1, 0.7, 0.08, darkAlloy)
  // Roof steel lattice mast & angled parabolic satellite dish
  for (const sx of [-0.45, 0.45])
    for (const sz of [-0.45, 0.45])
      rod(g, [sx, b.h, sz], [sx * 0.4, b.h + 4.2, sz * 0.4], 0.05, steel, 6)
  const dish = cylinder(g, 0, b.h + 4.45, 0.35, 2.25, 0.28, solid('#dad6c8'), 0.28, 18)
  dish.rotation.x = 0.78
  rod(g, [0, b.h + 4.45, 0.35], [0, b.h + 5.15, 1.15], 0.04, darkAlloy, 6)
  ball(g, 0, b.h + 5.18, 1.18, 0.22, 0.22, 0.22, rust)
}

function blastWallBlock(parent, b) {
  const g = group(parent, b.x, 0, b.z)
  // Authentic airfield jet-blast deflector: concrete footing + sloped corrugated steel vanes + rear struts
  box(g, 0, 0.42, 0, b.w, 0.84, b.d, concrete)
  const face = box(g, 0, b.h * 0.56, 0.12, b.w * 0.96, b.h * 0.84, 0.28, solid('#6f7978'))
  face.rotation.x = -0.34
  for (let x = -b.w * 0.4; x <= b.w * 0.4; x += b.w * 0.2) {
    rod(g, [x, 0.6, -b.d * 0.38], [x, b.h * 0.88, 0.32], 0.09, steel, 8)
    box(g, x, b.h * 0.52, -b.d * 0.18, 0.16, b.h * 0.72, b.d * 0.46, darkAlloy)
  }
}

function guardHouseBlock(parent, b) {
  const g = group(parent, b.x, 0, b.z)
  const glazing = dockGlass()
  box(g, 0, 0.65, 0, b.w, 1.3, b.d, concrete)
  box(g, 0, 1.82, 0, b.w * 0.92, 1.05, b.d * 0.92, glazing)
  // Corner window mullions & wide overhanging flat canopy roof
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      box(g, sx * (b.w * 0.46), 1.82, sz * (b.d * 0.46), 0.16, 1.12, 0.16, darkAlloy)
  box(g, 0, b.h - 0.18, 0, b.w + 0.95, 0.26, b.d + 0.95, slate)
  box(g, 0, b.h - 0.04, 0, b.w + 1.02, 0.08, b.d + 1.02, amber)
}

export function buildBlacktop(scene, gl) {
  dockLighting(scene, 105, gl, 'blacktop')
  const p = group(scene)

  // Expansive realistic compacted desert/coastal gravel plateau surrounding the airbase
  const terrain = box(scene, 0, -0.35, 0, 560, 0.6, 560, coastalTerrain())
  terrain.receiveShadow = true

  // Subtle paved access roads approaching from South & East + distant runway strip
  const tarmacMat = blacktopPaving(blacktop.covers, blacktop.compound)
  const size = blacktop.compound * 2
  const deck = box(scene, 0, -0.02, 0, size, 0.04, size, tarmacMat)
  deck.receiveShadow = true
  // Paved external aprons & access roads leading into the compound
  const southRoad = box(scene, 0, -0.04, 86, 18, 0.04, 68, tarmacMat)
  southRoad.receiveShadow = true
  const eastRoad = box(scene, 86, -0.04, -8, 68, 0.04, 18, tarmacMat)
  eastRoad.receiveShadow = true
  const runway = box(scene, -16, -0.04, -92, 170, 0.04, 24, tarmacMat)
  runway.receiveShadow = true

  // Concrete perimeter curbing around the 104m x 104m compound
  box(p, 0, -0.26, 0, size + 1.4, 0.44, size + 1.4, concrete)

  // Clean subtle painted asphalt traffic lines & crosswalk dashes inside compound
  for (let z = -44; z <= 44; z += 7) {
    box(p, -24, 0.008, z, 0.16, 0.014, 3.2, roadPaint)
    box(p, 28, 0.008, z, 0.16, 0.014, 3.2, roadPaint)
  }
  for (let x = -44; x <= 44; x += 7) {
    box(p, x, 0.008, 22, 3.2, 0.014, 0.16, roadPaint)
    box(p, x, 0.008, -26, 3.2, 0.014, 0.16, roadPaint)
  }
  // Runway centerline dashes in the north backdrop
  for (let x = -90; x <= 60; x += 14) box(p, x, 0.01, -92, 7.5, 0.015, 0.42, roadPaint)

  // Realistic low concrete retaining walls with wide open vehicle gates on South & East
  const edge = blacktop.compound + 0.35
  // North & West continuous security walls + steel posts
  box(p, 0, 0.9, -edge, size + 1.4, 1.8, 0.65, concrete)
  box(p, -edge, 0.9, 0, 0.65, 1.8, size + 1.4, concrete)
  // South wall with wide central gate gap
  box(p, -31, 0.7, edge, 42, 1.4, 0.65, concrete)
  box(p, 31, 0.7, edge, 42, 1.4, 0.65, concrete)
  // East wall with wide approach gate gap
  box(p, edge, 0.7, -36, 0.65, 1.4, 32, concrete)
  box(p, edge, 0.7, 26, 0.65, 1.4, 52, concrete)

  // Galvanized yard floodlight masts on the compound corners with warm HDR sodium lamp glow
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const mx = sx * (blacktop.compound + 1.4),
        mz = sz * (blacktop.compound + 1.4)
      rod(p, [mx, 0, mz], [mx, 13.5, mz], 0.15, steel, 8)
      box(p, mx, 13.5, mz, 2.6, 0.36, 0.75, darkAlloy)
      box(p, mx, 13.3, mz, 2.2, 0.08, 0.56, neon('#ffedd2', 1.45))
      flare(scene, mx, 13.15, mz, '#ffdfb0', 5.4, 0.32)
    }
  }

  // Centerpiece realistic unmarked Bomb Objective: Reactor & Power Substation Core (0, -6)
  reactorCore(p)

  // Architectural compound buildings, fuel silos, trucks, radar shelter, blast walls, guard booths & containers
  const crateSkin = coverPaint(true)
  for (const b of blacktop.covers) {
    if (b.landmark === 'command') dispatchCabin(p, b)
    else if (b.landmark === 'substation') substationPier(p, b)
    else if (b.landmark === 'hangar') hangarBlock(p, b)
    else if (b.landmark === 'fuelTank') fuelTankBlock(p, b)
    else if (b.landmark === 'truck') truckBlock(p, b)
    else if (b.landmark === 'radarShelter') radarShelterBlock(p, b)
    else if (b.landmark === 'blastWall') blastWallBlock(p, b)
    else if (b.landmark === 'guardHouse') guardHouseBlock(p, b)
    else if (b.paint === 'barrier') jerseyBarrier(p, b)
    else if (['teal', 'oxide', 'bone'].includes(b.paint))
      container(p, b.x, 0, b.z, b.w, b.d, b.h, b.paint)
    else {
      box(p, b.x, b.h / 2, b.z, b.w, b.h, b.d, crateSkin)
      for (const side of [-1, 1])
        box(p, b.x + side * b.w * 0.36, b.h / 2, b.z, 0.11, b.h + 0.02, b.d + 0.03, darkAlloy)
    }
  }

  // Realistic distant airfield hangars, ATC control tower & sculpted 3D coastal mountain ridges
  const distantGlaze = dockGlass()
  for (const [hx, hz, hw, hh, hd, col] of [
    [-34, -132, 42, 13, 22, '#697274'],
    [24, -134, 34, 11, 18, '#767d7a'],
    [-132, -14, 20, 11, 46, '#6d7573']
  ]) {
    box(p, hx, hh / 2, hz, hw, hh, hd, solid(col))
    box(p, hx, hh + 0.25, hz, hw + 0.6, 0.5, hd + 0.6, darkAlloy)
    box(p, hx, hh * 0.35, hz + hd / 2 + 0.08, hw * 0.52, hh * 0.65, 0.14, slate)
    box(p, hx, hh - 1.4, hz + hd / 2 + 0.08, hw * 0.78, 1.1, 0.1, distantGlaze)
  }
  // Distant airfield ATC control tower silhouette north of the runway + aviation warning beacon
  box(p, 58, 9.5, -132, 6.2, 19, 6.2, concrete)
  box(p, 58, 20.4, -132, 8.8, 3.2, 8.8, distantGlaze)
  box(p, 58, 22.3, -132, 9.6, 0.6, 9.6, darkAlloy)
  cylinder(p, 58, 24.4, -132, 2.2, 2.2, solid('#e0dcd0'), 1, 14)
  rod(p, [58, 25.5, -132], [58, 28.4, -132], 0.07, steel, 6)
  const atcBeacon = flare(scene, 58, 28.6, -132, '#ff5940', 3.4, 0.7)
  const animateBirds = createSeabirds(scene, { x: -12, y: 24, z: -28, radius: 46, count: 7 })

  // Galvanized security fence posts along the North & West perimeter walls
  for (let x = -blacktop.compound; x <= blacktop.compound; x += 6.5) {
    rod(p, [x, 1.8, -edge], [x, 2.95, -edge], 0.032, steel, 6)
  }
  for (let z = -blacktop.compound; z <= blacktop.compound; z += 6.5) {
    rod(p, [-edge, 1.8, z], [-edge, 2.95, z], 0.032, steel, 6)
  }
  rod(p, [-blacktop.compound, 2.88, -edge], [blacktop.compound, 2.88, -edge], 0.022, steel, 6)
  rod(p, [-edge, 2.88, -blacktop.compound], [-edge, 2.88, blacktop.compound], 0.022, steel, 6)

  // Sculpted 3D coastal mountain ridges far outside the 110m flight boundary (replacing flat boxes)
  createCoastalRidge(scene, {
    x: -10,
    z: -215,
    width: 440,
    depth: 95,
    height: 44,
    yaw: 0,
    seed: 307,
    rockColor: '#69685f',
    scrubColor: '#727563',
    peakColor: '#8d887b'
  })
  createCoastalRidge(scene, {
    x: -205,
    z: -35,
    width: 360,
    depth: 88,
    height: 35,
    yaw: Math.PI / 2,
    seed: 419,
    rockColor: '#6d6b61',
    scrubColor: '#757664',
    peakColor: '#8f897a'
  })
  createCoastalRidge(scene, {
    x: 215,
    z: -60,
    width: 340,
    depth: 85,
    height: 32,
    yaw: -Math.PI / 2,
    seed: 541,
    rockColor: '#656964',
    scrubColor: '#6f7467',
    peakColor: '#87887d'
  })
  createCoastalRidge(scene, {
    x: -195,
    z: 145,
    width: 260,
    depth: 78,
    height: 24,
    yaw: Math.PI / 2 + 0.25,
    seed: 677,
    rockColor: '#706e64',
    scrubColor: '#797767',
    peakColor: '#918c7d'
  })

  bake(p, true)
  p.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = o.receiveShadow = true
      if (['matte', 'metal'].includes(o.material.userData.batch))
        o.material = weatheredPaint(o.material)
    }
  })

  // Dynamic Helicopter, realistic physical C4 satchel charge (no fake sky-beam), and Multi-Layer Detonation VFX
  const heli = heliMesh(scene)
  const bombGroup = group(scene)
  const c4Pack = new T.MeshStandardMaterial({ color: '#3b4437', roughness: 0.78, metalness: 0.08 })
  const c4Case = new T.MeshStandardMaterial({ color: '#1b1f22', roughness: 0.45, metalness: 0.42 })
  box(bombGroup, 0, 0.11, 0, 0.52, 0.22, 0.34, c4Pack)
  box(bombGroup, 0, 0.23, 0, 0.34, 0.04, 0.2, c4Case)
  box(bombGroup, -0.1, 0.25, 0, 0.14, 0.025, 0.1, neon('#7bd8a8', 1.1))
  const bombLedMat = neon('#ff3b2e', 2.4)
  const bombLed = new T.Mesh(new T.SphereGeometry(0.055, 8, 6), bombLedMat)
  bombLed.position.set(0.11, 0.26, 0)
  bombGroup.add(bombLed)
  bombGroup.visible = false

  // Multi-layered realistic detonation VFX: HDR flash core + fireball lobes + rising smoke plume + shockwave ring
  const blastRoot = group(scene)
  blastRoot.visible = false
  const sphereGeo = new T.SphereGeometry(1, 18, 14)
  const coreMat = new T.MeshBasicMaterial({
    color: new T.Color('#fff1c2').multiplyScalar(2.8),
    opacity: 0,
    transparent: true,
    depthWrite: false
  })
  const fireMat = new T.MeshBasicMaterial({
    color: new T.Color('#ff7b29').multiplyScalar(1.9),
    opacity: 0,
    transparent: true,
    depthWrite: false
  })
  const smokeMat = new T.MeshStandardMaterial({
    color: '#292725',
    roughness: 0.96,
    metalness: 0.0,
    opacity: 0,
    transparent: true,
    depthWrite: false
  })
  const shockMat = new T.MeshBasicMaterial({
    color: '#e6dcc8',
    opacity: 0,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide
  })
  const blastCore = new T.Mesh(sphereGeo, coreMat)
  blastRoot.add(blastCore)
  const fireLobes = []
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    const lobe = new T.Mesh(sphereGeo, fireMat)
    lobe.userData.dir = new T.Vector3(Math.cos(a) * 0.55, 0.25 + (i % 3) * 0.28, Math.sin(a) * 0.55)
    blastRoot.add(lobe)
    fireLobes.push(lobe)
  }
  const smokeLobes = []
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.4
    const puff = new T.Mesh(sphereGeo, smokeMat)
    puff.userData.dir = new T.Vector3(Math.cos(a) * 0.48, 0.65 + (i % 3) * 0.42, Math.sin(a) * 0.48)
    blastRoot.add(puff)
    smokeLobes.push(puff)
  }
  const shockRing = new T.Mesh(new T.RingGeometry(0.84, 1.0, 48), shockMat)
  shockRing.rotation.x = -Math.PI / 2
  shockRing.position.y = 0.14
  blastRoot.add(shockRing)

  let rotorAngle = 0,
    lastTime = 0

  return (s, now, time, overrideHeli = null) => {
    const dt = Math.min(0.1, Math.max(0, time - lastTime))
    lastTime = time
    animateBirds(time)
    atcBeacon.material.opacity = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(time * 2.6))
    const h = overrideHeli || s?.heli
    if (h) {
      heli.root.visible = true
      const alt = Math.max(0, h.y || 0)
      const hoverBob = !h.landed && !h.destroyed ? Math.sin(time * 3.4) * 0.06 : 0
      heli.root.position.set(h.x, alt + hoverBob, h.z)
      heli.root.rotation.set(h.pitch || 0, h.yaw || 0, h.roll || 0, 'YXZ')
      const rpm = h.destroyed ? 0 : Math.max(0, Math.min(1, h.rpm ?? 1))
      rotorAngle += dt * (2.5 + rpm * 30)
      heli.mainRotor.rotation.y = rotorAngle
      heli.tailRotor.rotation.x = rotorAngle * 2.4
      heli.blurMat.opacity = rpm > 0.45 ? 0.15 * rpm : 0
      heli.beacon.visible = !h.destroyed && Math.floor(time * 2.2) % 2 === 0

      // Altitude-scaled soft ground contact shadow & low-hover rotor-wash dust ring
      const shadeScale = 0.85 + Math.min(1.6, alt * 0.075)
      heli.groundShade.visible = !h.destroyed
      heli.groundShade.position.set(h.x, 0.02, h.z)
      heli.groundShade.rotation.z = -(h.yaw || 0)
      heli.groundShade.scale.setScalar(shadeScale)
      heli.groundShadeMat.opacity = Math.max(0.06, 0.48 * Math.exp(-alt * 0.075))

      const washFactor = !h.destroyed && rpm > 0.45 && alt < 13 ? (1 - alt / 13) * rpm : 0
      heli.washRing.visible = washFactor > 0.02
      if (heli.washRing.visible) {
        const pulse = 1 + 0.12 * Math.sin(time * 9.5)
        heli.washRing.position.set(h.x, 0.045, h.z)
        heli.washRing.rotation.z = time * 1.4
        heli.washRing.scale.setScalar((0.88 + (1 - washFactor) * 0.55) * pulse)
        heli.washMat.opacity = washFactor * 0.14
      }
    } else {
      heli.root.visible = heli.groundShade.visible = heli.washRing.visible = false
    }

    const b = s?.bomb
    if (b && b.state === 'planted') {
      bombGroup.visible = true
      bombGroup.position.set(b.x, 0, b.z)
      const left = Math.max(0, (b.detonateAt - now) / 1000)
      const rate = left < 5 ? 10 : left < 12 ? 5 : 2.2
      const pulse = 0.5 + 0.5 * Math.sin(time * rate * Math.PI * 2)
      bombLed.visible = pulse > 0.35
    } else {
      bombGroup.visible = false
    }

    let blastAge = -1,
      blastDur = 2.6,
      blastRadius = 15,
      bx = 0,
      by = 0,
      bz = 0
    if (b && b.state === 'detonated') {
      blastAge = Math.max(0, (now - (b.detonateAt || now)) / 1000)
      blastDur = 2.8
      blastRadius = 15
      bx = b.x
      by = 0
      bz = b.z
    } else if (h && h.destroyed) {
      blastAge = Math.max(0, (now - (h.crashAt || now)) / 1000)
      blastDur = 2.1
      blastRadius = 9.5
      bx = h.x
      by = Math.max(0, h.y || 0)
      bz = h.z
    }
    if (blastAge >= 0 && blastAge < blastDur) {
      blastRoot.visible = true
      blastRoot.position.set(bx, by, bz)
      const f = blastAge / blastDur
      const grow = Math.pow(Math.min(1, f * 2.4), 0.58)
      // White-hot flash core fades quickly
      const coreFade = Math.max(0, 1 - f * 3.2)
      blastCore.scale.setScalar(1.2 + grow * blastRadius * 0.42)
      blastCore.position.y = 1.0 + blastAge * 2.4
      coreMat.opacity = coreFade * 0.92
      // Multi-lobe turbulent orange fireball
      const fireFade = Math.max(0, 1 - f * 1.45)
      fireMat.opacity = fireFade * 0.84
      for (const lobe of fireLobes) {
        const d = lobe.userData.dir
        const r = blastRadius * (0.28 + grow * 0.44)
        lobe.position.set(d.x * r, 0.8 + d.y * r + blastAge * 2.8, d.z * r)
        lobe.scale.setScalar(1.1 + grow * blastRadius * 0.34)
      }
      // Rising billowing dark smoke plume
      const smokeFade = Math.sin(Math.min(1, f * 1.2) * Math.PI * 0.5) * (1 - f)
      smokeMat.opacity = Math.max(0, smokeFade * 0.82)
      for (const puff of smokeLobes) {
        const d = puff.userData.dir
        const r = blastRadius * (0.25 + f * 0.72)
        puff.position.set(d.x * r, 1.4 + d.y * r + blastAge * 4.4, d.z * r)
        puff.scale.setScalar(1.6 + f * blastRadius * 0.52)
      }
      // Expanding ground shockwave ring
      const shockFade = Math.max(0, 1 - f * 2.1)
      shockRing.scale.setScalar(1.5 + f * blastRadius * 2.4)
      shockMat.opacity = shockFade * 0.48
    } else {
      blastRoot.visible = false
    }
  }
}
