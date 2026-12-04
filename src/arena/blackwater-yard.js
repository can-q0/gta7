// Blackwater Dam — Full 3D scene builder:
// Remote forested valley, monumental curved concrete hydroelectric dam with cascading
// spillways & reservoir, winding wet pine-forest approach road, twin animated 6x6 APCs,
// 5 distinct interconnected playable areas across 2 levels, indoor-masked GPU rainfall,
// wet concrete puddles, animated overhead crane/fans/trees, and C4 objective VFX.
import * as T from 'three'
import { bake, box, flare, group, neon, point, rod, solid } from '../geometry.js'
import { seeded } from '../random.js'
import {
  blackwater,
  APC_VEHICLES,
  BLACKWATER_Y_GROUND,
  BLACKWATER_Y_UPPER,
  FOREST_ROAD_GATE_Z,
  apcConvoyState,
  forestRoadX
} from '../../shared/blackwater.js'
import {
  SKY_PRESETS,
  SUN_DIR,
  arenaEnvMap,
  createForestedRidge,
  createRainfall,
  createSkyDome,
  createValleyFog
} from './atmosphere.js'
import {
  alpineGrateFloor,
  blackwaterArchitecturalPBR,
  blackwaterOfficeFloor,
  blackwaterWetPaving,
  blackwaterWindowGlass
} from './quay-materials.js'
import {
  BLACKWATER_PALETTE as P,
  blackwaterAPC,
  blackwaterConferenceTable,
  blackwaterContainer,
  blackwaterControlDesk,
  blackwaterCrate,
  blackwaterDamMonolith,
  blackwaterDoorFrame,
  blackwaterDrainGrate,
  blackwaterFloodlight,
  blackwaterMachinery,
  blackwaterOverheadCrane,
  blackwaterPineForest,
  blackwaterRailing,
  blackwaterServerRack,
  blackwaterSignPanel,
  blackwaterStaircase,
  blackwaterToolCabinet,
  blackwaterTurbine,
  blackwaterVentUnit,
  blackwaterWindowStrip,
  blackwaterWorkbench
} from './blackwater-modules.js'

function blackwaterLighting(scene, gl) {
  const preset = SKY_PRESETS.blackwater
  scene.fog = new T.FogExp2(preset.fogHex, preset.fogDensity)
  const skyDome = createSkyDome('blackwater')
  scene.add(skyDome)
  const envMap = arenaEnvMap(gl, 'blackwater')
  if (envMap) {
    scene.environment = envMap
    scene.environmentIntensity = 0.85
  }
  // Soft early-morning overcast natural skylight over deep green forest bounce
  scene.add(new T.HemisphereLight('#a6b9ba', '#27352c', 1.28))

  // Diffused overcast directional light casting clean soft architectural shadows
  const sun = new T.DirectionalLight('#dfe9e7', 1.72)
  sun.position.copy(SUN_DIR).multiplyScalar(92)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.bias = -0.00055
  sun.shadow.normalBias = 0.018
  const extent = 64
  Object.assign(sun.shadow.camera, {
    left: -extent,
    right: extent,
    top: extent,
    bottom: -extent,
    near: 12,
    far: 240
  })
  scene.add(sun)

  // Cool damp valley sky rim fill for clean silhouette readability in overcast rain
  const skyFill = new T.DirectionalLight('#86a0a2', 0.72)
  skyFill.position.set(-SUN_DIR.x * 55, 32, -SUN_DIR.z * 55)
  scene.add(skyFill)

  return { sun, skyDome }
}

// Build wide 2-lane winding wet asphalt pine-forest approach road (z = 43.8 -> 212) with guardrails, fencing, lights & signs
function buildForestApproachRoad(scene, staticParent, glowParent) {
  const roadMat = blackwaterWetPaving(true)
  const zMin = FOREST_ROAD_GATE_Z - 1.2
  const zMax = 212
  const segs = 68
  const roadW = 13.0

  // Continuous smooth wet asphalt 2-lane road mesh matching forestRoadX(z) 1:1
  const verts = []
  const norms = []
  const uvs = []
  const indices = []
  for (let i = 0; i <= segs; i++) {
    const f = i / segs
    const z = zMin + (zMax - zMin) * f
    const cx = forestRoadX(z)
    const cxNext = forestRoadX(z + 0.5)
    const tx = cxNext - cx
    const tz = 0.5
    const tLen = Math.hypot(tx, tz)
    const nx = tz / tLen
    const nz = -tx / tLen
    const lx = cx - nx * (roadW / 2)
    const lz = z - nz * (roadW / 2)
    const rx = cx + nx * (roadW / 2)
    const rz = z + nz * (roadW / 2)
    verts.push(lx, -0.02, lz, rx, -0.02, rz)
    norms.push(0, 1, 0, 0, 1, 0)
    uvs.push(0, f * 22, 1, f * 22)
    if (i < segs) {
      const a = i * 2
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
  }
  const roadGeo = new T.BufferGeometry()
  roadGeo.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
  roadGeo.setAttribute('normal', new T.Float32BufferAttribute(norms, 3))
  roadGeo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  roadGeo.setIndex(indices)
  const roadMesh = new T.Mesh(roadGeo, roadMat)
  roadMesh.receiveShadow = true
  scene.add(roadMesh)

  // Center yellow dashed lane divider, roadside steel guardrails, perimeter fencing & warm sodium road lamps!
  for (let i = 0; i < segs; i++) {
    const z0 = zMin + ((zMax - zMin) * i) / segs
    const z1 = zMin + ((zMax - zMin) * (i + 1)) / segs
    const x0 = forestRoadX(z0)
    const x1 = forestRoadX(z1)
    const xm = (x0 + x1) / 2
    const zm = (z0 + z1) / 2
    const yaw = -Math.atan2(x1 - x0, z1 - z0)

    if (i % 2 === 0 && zm > 48) {
      const dash = box(staticParent, xm, 0.015, zm, 0.16, 0.02, 1.75, P.industrialYellow)
      dash.rotation.y = yaw
    }
    // Guardrail beams flanking both sides of the wide 2-lane mountain road
    for (const side of [-1, 1]) {
      const off = side * 7.2
      rod(staticParent, [x0 + off, 0.68, z0], [x1 + off, 0.68, z1], 0.07, P.steelLight, 5)
      if (i % 2 === 0) {
        box(staticParent, x0 + off, 0.38, z0, 0.14, 0.76, 0.14, P.steelDark)
      }
      // Industrial perimeter fence posts & upper tension rails closer to the complex (z < 112)
      if (zm < 112 && i % 3 === 0) {
        const fOff = side * 9.8
        box(staticParent, x0 + fOff, 1.65, z0, 0.14, 3.3, 0.14, P.steelDark)
        rod(staticParent, [x0 + fOff, 2.95, z0], [x1 + fOff, 2.95, z1], 0.04, P.steelMid, 4)
        rod(staticParent, [x0 + fOff, 1.6, z0], [x1 + fOff, 1.6, z1], 0.035, P.steelMid, 4)
      }
    }

    // Alternating tall roadside amber industrial flood-lamps casting warm pools onto wet asphalt
    if (i > 1 && i % 6 === 0 && z0 < 196) {
      const side = (i / 6) % 2 === 0 ? -1 : 1
      const lx = x0 + side * 8.2
      box(staticParent, lx, 3.5, z0, 0.24, 7.0, 0.24, P.steelDark)
      box(staticParent, lx - side * 1.05, 6.9, z0, 2.2, 0.18, 0.24, P.steelMid)
      box(staticParent, lx - side * 1.95, 6.76, z0, 0.7, 0.14, 0.36, P.warmGlow)
      flare(glowParent, lx - side * 1.95, 6.65, z0, '#ffbe68', 3.6, 0.38)
    }
  }

  // Roadside industrial facility signage passed during the armored convoy approach!
  const roadSigns = [
    { z: 152, side: 1, code: 'BW-04', title: 'BLACKWATER HYDRO', sub: 'RESTRICTED ACCESS · 0.4 KM', accent: '#c99c38' },
    { z: 106, side: -1, code: 'SEC-4', title: 'DAM COMPLEX AHEAD', sub: 'TWO-LANE CONVOY ENTRY', accent: '#c99c38' },
    { z: 62, side: 1, code: 'GATE', title: 'STAGING CHECKPOINT', sub: 'TURBINE & OPS SECTOR', accent: '#65d6c5' }
  ]
  for (const rs of roadSigns) {
    const sx = forestRoadX(rs.z) + rs.side * 8.8
    box(staticParent, sx - 0.9, 1.55, rs.z, 0.12, 3.1, 0.12, P.steelDark)
    box(staticParent, sx + 0.9, 1.55, rs.z, 0.12, 3.1, 0.12, P.steelDark)
    blackwaterSignPanel(scene, {
      code: rs.code,
      title: rs.title,
      sub: rs.sub,
      accent: rs.accent,
      x: sx,
      y: 2.55,
      z: rs.z + 0.08,
      w: 3.2,
      h: 0.8,
      rotY: 0
    })
  }

  // Wide 22m heavy industrial security checkpoint overhead gantry atop the Staging Courtyard South Gate (z = 44.3)
  box(staticParent, -11.45, 5.0, 44.3, 0.85, 2.4, 0.9, P.steelDark)
  box(staticParent, 11.45, 5.0, 44.3, 0.85, 2.4, 0.9, P.steelDark)
  box(staticParent, 0, 6.4, 44.3, 23.8, 0.82, 1.12, P.steelDark)
  box(staticParent, 0, 6.02, 44.92, 21.6, 0.14, 0.08, P.industrialYellow)
  blackwaterSignPanel(scene, {
    code: 'BW-04',
    title: 'BLACKWATER HYDROELECTRIC',
    sub: 'SECTOR 04 · STAGING CHECKPOINT',
    accent: '#c99c38',
    x: 0,
    y: 6.5,
    z: 44.98,
    w: 8.6,
    h: 1.15,
    rotY: 0
  })

  return roadMat
}

// Procedurally generate ~620 varied pine trees surrounding the forest road, expanded complex & canyon slopes
function generateValleyPineTrees() {
  const rand = seeded(4049)
  const trees = []
  const tryAdd = (x, y, z, minH = 11, maxH = 24) => {
    // Keep strictly outside expanded 84m x 82m playable facility footprint + safety buffer
    if (x > -46 && x < 46 && z > -43 && z < 48) return
    // Keep generously clear of the wide 2-lane forest road & exterior tracking camera lane!
    if (z >= 44 && z <= 216) {
      const rx = forestRoadX(z)
      if (Math.abs(x - rx) < 15.2) return
    }
    // Keep a dramatic open canyon view window straight north toward Blackwater Dam & spillways!
    if (z < -36 && z > -134 && Math.abs(x) < 68) return
    const h = minH + rand() * (maxH - minH)
    const r = h * (0.2 + rand() * 0.08)
    trees.push({
      x,
      y,
      z,
      h,
      r,
      rot: rand() * Math.PI * 2,
      leanX: (rand() - 0.5) * 0.045,
      leanZ: (rand() - 0.5) * 0.045,
      shade: 0.78 + rand() * 0.36
    })
  }

  // 1. Dense pine corridor flanking BOTH sides of the winding forest approach road (hero arrival vista!)
  for (let i = 0; i < 280; i++) {
    const z = 47 + rand() * 165
    const rx = forestRoadX(z)
    const side = i % 2 === 0 ? -1 : 1
    const dist = 15.6 + Math.pow(rand(), 1.3) * 68
    const x = rx + side * dist
    const elev = Math.max(-2.5, (dist - 19) * 0.14 - 0.6)
    tryAdd(x, elev, z, 13, 28)
  }

  // 2. Dense woodland framing West of Industrial Hall & East of Maintenance Workshop (seen through windows!)
  for (let i = 0; i < 170; i++) {
    const side = i % 2 === 0 ? -1 : 1
    const x = side * (47 + rand() * 82)
    const z = -42 + rand() * 98
    const slopeY = Math.max(-4, (Math.abs(x) - 48) * 0.16 - 1.2)
    tryAdd(x, slopeY, z, 12, 26)
  }

  // 3. Steep gorge pines clinging to West & East canyon walls flanking the Blackwater Dam vista
  for (let i = 0; i < 170; i++) {
    const side = i % 2 === 0 ? -1 : 1
    const x = side * (70 + rand() * 115)
    const z = -144 + rand() * 108
    const elev = -20 + Math.min(56, (Math.abs(x) - 66) * 0.42 + rand() * 8)
    tryAdd(x, elev, z, 14, 29)
  }

  return trees
}

// Build armed C4 charge + detonation VFX (consistent with existing Attack & Defend maps)
function buildBlackwaterBombVisuals(scene) {
  const charge = group(scene)
  box(charge, 0, 0.14, 0, 0.48, 0.18, 0.34, P.charcoal)
  box(charge, 0, 0.24, 0, 0.32, 0.05, 0.2, P.steelMid)
  const ledMat = neon('#ff3b30', 2.6)
  const led = new T.Mesh(new T.SphereGeometry(0.06, 10, 8), ledMat)
  led.position.set(0.11, 0.28, 0)
  charge.add(led)
  const beacon = flare(charge, 0, 0.55, 0, '#ff4d3b', 1.9, 0.65)
  charge.visible = false

  const blast = group(scene)
  const coreMat = new T.MeshBasicMaterial({
    color: new T.Color('#fff4d4').multiplyScalar(2.6),
    transparent: true,
    opacity: 0,
    depthWrite: false
  })
  const core = new T.Mesh(new T.SphereGeometry(1, 16, 12), coreMat)
  blast.add(core)
  const lobes = []
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    const m = new T.MeshBasicMaterial({
      color: new T.Color(i % 2 ? '#ff8b38' : '#ff4d2e').multiplyScalar(1.8),
      transparent: true,
      opacity: 0,
      depthWrite: false
    })
    const mesh = new T.Mesh(new T.IcosahedronGeometry(1, 1), m)
    blast.add(mesh)
    lobes.push({ mesh, mat: m, a, r: 0.85 + (i % 3) * 0.45 })
  }
  const waveMat = new T.MeshBasicMaterial({
    color: '#ffe2b0',
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: T.DoubleSide
  })
  const wave = new T.Mesh(new T.RingGeometry(0.72, 1.0, 32), waveMat)
  wave.rotation.x = -Math.PI / 2
  blast.add(wave)
  blast.visible = false

  return { charge, ledMat, beacon, blast, core, coreMat, lobes, wave, waveMat }
}

export function buildBlackwater(scene, gl) {
  const { sun, skyDome } = blackwaterLighting(scene, gl)
  const staticArch = group(scene)
  const glassGroup = group(scene)
  const animGroup = group(scene)
  const glowGroup = group(scene)
  const glassMat = blackwaterWindowGlass()
  const wetConcreteMat = blackwaterWetPaving(false)
  const wetAsphaltMat = blackwaterWetPaving(true)
  const officeFloorMat = blackwaterOfficeFloor()
  const grateFloorMat = alpineGrateFloor()
  const indoorConcreteMat = blackwaterArchitecturalPBR(P.concreteDark, { wetWall: false })
  const fans = []
  const beacons = []

  // ============================================================================
  // 1. FORESTED MOUNTAIN VALLEY, CONCRETE BASTION & MONUMENTAL BLACKWATER DAM
  // ============================================================================
  // Brutalist concrete canyon bastion supporting the expanded 84m x 82m complex above the gorge (strictly below y=-0.34!)
  const bastionMat = solid('#454c4e')
  const rockMat = solid('#323a39')
  box(staticArch, 0, -14.17, -8.0, 85.4, 27.66, 61.4, bastionMat) // Under Main Complex (z: -38.7..22.7)
  box(staticArch, 0, -14.17, 33.6, 57.4, 27.66, 21.8, bastionMat) // Under Staging Courtyard (z: 22.7..44.5)
  // Forested ground plateaus flanking the approach road & sides of the complex (below y=-0.38!)
  const forestGroundMat = new T.MeshStandardMaterial({ color: '#213126', roughness: 0.96, metalness: 0.01 })
  const southGround = new T.Mesh(new T.PlaneGeometry(480, 260), forestGroundMat)
  southGround.rotation.x = -Math.PI / 2
  southGround.position.set(0, -0.38, 162)
  southGround.receiveShadow = true
  scene.add(southGround)
  // West & East wooded terrace embankments flanking the expanded complex (strictly outside ±42.8!)
  box(staticArch, -92, -14.2, 8, 98.4, 27.6, 94, rockMat)
  box(staticArch, 92, -14.2, 8, 98.4, 27.6, 94, rockMat)

  // Sculpted 360° forested mountain ridges encircling the remote hydroelectric valley
  const ridges = [
    // Dramatic canyon walls framing Blackwater Dam & reservoir in the North!
    { x: -215, y: -30, z: -150, width: 290, depth: 210, height: 144, yaw: 0.42, seed: 4101 },
    { x: 215, y: -30, z: -150, width: 290, depth: 210, height: 150, yaw: -0.42, seed: 4102 },
    // Towering distant northern range rising behind the vast reservoir lake
    { x: 0, y: -12, z: -405, width: 620, depth: 250, height: 196, yaw: 0.04, seed: 4103 },
    { x: -280, y: -18, z: -330, width: 360, depth: 220, height: 168, yaw: 0.55, seed: 4104 },
    { x: 290, y: -18, z: -325, width: 360, depth: 220, height: 174, yaw: -0.52, seed: 4105 },
    // Steep West & East forested slopes framing the complex & approach road
    { x: -245, y: -22, z: 55, width: 270, depth: 260, height: 124, yaw: 1.52, seed: 4106 },
    { x: 245, y: -22, z: 55, width: 270, depth: 260, height: 128, yaw: -1.52, seed: 4107 },
    // Rolling southern forested hills behind the convoy approach
    { x: -145, y: -14, z: 295, width: 340, depth: 200, height: 112, yaw: 0.25, seed: 4108 },
    { x: 155, y: -14, z: 300, width: 340, depth: 200, height: 118, yaw: -0.22, seed: 4109 }
  ]
  for (const r of ridges) createForestedRidge(scene, r)

  // Monumental Curved Concrete Hydroelectric Dam + Animated Spillways + Reservoir & River!
  const damWater = blackwaterDamMonolith(scene, glowGroup)

  // Subtle atmospheric mist layers hovering above the dam plunge pool & high reservoir (zero combat obstruction!)
  const gorgeMist = createValleyFog(scene, { y: -16, size: 460, color: '#8ea09f', opacity: 0.34 })
  gorgeMist.mesh.position.set(0, -16, -94)
  gorgeMist.mesh.renderOrder = 1
  const reservoirMist = createValleyFog(scene, { y: 42, size: 580, color: '#9ab0ae', opacity: 0.28 })
  reservoirMist.mesh.position.set(0, 42, -245)
  reservoirMist.mesh.renderOrder = 1

  // Winding wet pine-forest approach road + instanced swaying conifer forest (2 draw calls for 600+ trees!)
  const roadMat = buildForestApproachRoad(scene, staticArch, glowGroup)
  const pineForest = blackwaterPineForest(scene, generateValleyPineTrees())

  // ============================================================================
  // 2. WALKABLE FLOORS (1:1 WITH blackwater.floors) & 6 INDUSTRIAL STAIRCASES
  // ============================================================================
  for (const f of blackwater.floors) {
    if (f.vehicleDeck) continue // Animated APC vehicles render their own interior walk-in floor decks!
    const mat =
      f.surface === 'wet-concrete'
        ? wetConcreteMat
        : f.surface === 'wet-asphalt'
          ? wetAsphaltMat
          : f.surface === 'tile'
            ? officeFloorMat
            : f.surface === 'grate' || f.surface === 'metal'
              ? grateFloorMat
              : indoorConcreteMat
    const slab = new T.Mesh(new T.BoxGeometry(f.w, 0.34, f.d), mat)
    slab.position.set(f.x, f.y - 0.17, f.z)
    slab.receiveShadow = true
    slab.castShadow = f.y > 0
    scene.add(slab)
  }

  for (const r of blackwater.ramps) {
    if (r.vehicleRamp) continue // Animated APC vehicles deploy their own ribbed steel rear boarding ramps!
    blackwaterStaircase(staticArch, r)
  }

  // Stormwater drainage trench grates on wet Central Courtyard & Panoramic Terrace
  blackwaterDrainGrate(staticArch, 0, 0.0, 17.5, 16.0, 0.55)
  blackwaterDrainGrate(staticArch, 0, 0.0, -16.5, 16.0, 0.55)
  blackwaterDrainGrate(staticArch, -20, 0.0, -35.5, 30.0, 0.5)

  // ============================================================================
  // 3. ARCHITECTURAL WALLS, ROOFS, RAILINGS & PROPS (1:1 WITH blackwater.solids)
  // ============================================================================
  for (const b of blackwater.solids) {
    if (b.kind === 'slab' || b.kind === 'apcCollider') continue
    const h = b.y1 - b.y0
    const cy = b.y0 + h / 2

    if (b.kind === 'railing') {
      const useGlass = b.zone === 'Panoramic Terrace' && b.y0 >= 4.0
      const { pane } = blackwaterRailing(staticArch, b, useGlass ? glassMat : null)
      if (pane) glassGroup.add(pane)
    } else if (b.kind === 'turbine') {
      const lamp = blackwaterTurbine(staticArch, b, beacons)
      if (lamp) animGroup.add(lamp)
    } else if (b.kind === 'container') {
      blackwaterContainer(staticArch, b)
    } else if (b.kind === 'workbench') {
      blackwaterWorkbench(staticArch, b)
    } else if (b.kind === 'toolCabinet') {
      blackwaterToolCabinet(staticArch, b)
    } else if (b.kind === 'machinery') {
      const lamp = blackwaterMachinery(staticArch, b, beacons)
      if (lamp) animGroup.add(lamp)
    } else if (b.kind === 'console') {
      blackwaterControlDesk(staticArch, b)
    } else if (b.kind === 'meetingTable') {
      blackwaterConferenceTable(staticArch, b)
    } else if (b.kind === 'server') {
      blackwaterServerRack(staticArch, b)
    } else if (b.kind === 'crate') {
      blackwaterCrate(staticArch, b)
    } else if (b.kind === 'guardBooth') {
      box(staticArch, b.x, cy, b.z, b.w, h, b.d, P.concrete)
      box(staticArch, b.x, b.y1 + 0.08, b.z, b.w + 0.24, 0.16, b.d + 0.24, P.steelDark)
      box(staticArch, b.x + b.w / 2 + 0.03, b.y0 + 1.85, b.z, 0.05, 0.85, 2.2, neon('#7fa6ad', 0.55))
      box(staticArch, b.x, b.y0 + 1.85, b.z + b.d / 2 + 0.03, 1.8, 0.85, 0.05, neon('#7fa6ad', 0.55))
    } else if (b.kind === 'roof') {
      box(staticArch, b.x, cy, b.z, b.w, h, b.d, b.paint === 'concrete' ? P.concreteDark : P.cladding)
      // Perimeter roof parapet trim
      box(staticArch, b.x, b.y1 + 0.18, b.z - b.d / 2 + 0.15, b.w, 0.36, 0.28, P.steelDark)
      box(staticArch, b.x, b.y1 + 0.18, b.z + b.d / 2 - 0.15, b.w, 0.36, 0.28, P.steelDark)
    } else if (b.kind === 'switchgear' || b.kind === 'equipment') {
      box(staticArch, b.x, cy, b.z, b.w, h, b.d, P.steelMid)
      box(staticArch, b.x, b.y1 + 0.06, b.z, b.w + 0.06, 0.12, b.d + 0.06, P.steelDark)
      box(staticArch, b.x, b.y0 + 0.34, b.z, b.w + 0.06, 0.12, b.d + 0.06, P.industrialYellow)
    } else if (b.kind === 'barrier') {
      box(staticArch, b.x, cy, b.z, b.w, h, b.d, b.paint === 'steel' ? P.steelMid : P.concreteLight)
      box(staticArch, b.x, b.y1 - 0.16, b.z, b.w + 0.06, 0.12, b.d + 0.06, P.industrialYellow)
    } else {
      // Visual architectural differentiation:
      // - Operations Building L2: sleek modern charcoal steel panels & cleaner office surfaces
      // - Industrial Hall & Maintenance Workshop: massive brutalist poured concrete + dark steel
      const isModernUpper = b.zone === 'Operations Building' && b.y0 >= 4.0
      const wallMat = isModernUpper
        ? P.cladding
        : b.zone === 'Operations Building'
          ? P.officeWall
          : b.paint === 'steel'
            ? P.cladding
            : P.concrete
      box(staticArch, b.x, cy, b.z, b.w, h, b.d, wallMat)
    }
  }

  // ============================================================================
  // 4. INDUSTRIAL WINDOWS, PANORAMIC DAM CURTAIN WALLS, DOORS & OVERHEAD PIPES
  // ============================================================================
  // Industrial Hall West tall industrial forest-view windows (y: 4.4..9.4)
  blackwaterWindowStrip(glassGroup, staticArch, -42.3, 4.4, 9.4, -7.25, 11.5, 'z', glassMat)
  blackwaterWindowStrip(glassGroup, staticArch, -42.3, 4.4, 9.4, 9.25, 11.5, 'z', glassMat)
  // Industrial Hall East clerestory windows overlooking Central Courtyard (y: 5.45..8.0)
  blackwaterWindowStrip(glassGroup, staticArch, -12.0, 5.45, 8.0, -10.85, 17.5, 'z', glassMat)
  blackwaterWindowStrip(glassGroup, staticArch, -12.0, 5.45, 8.0, 12.95, 17.7, 'z', glassMat)
  // Maintenance Workshop West clerestory windows facing Central Courtyard (y: 5.45..7.5)
  blackwaterWindowStrip(glassGroup, staticArch, 12.0, 5.45, 7.5, -10.85, 17.5, 'z', glassMat)
  blackwaterWindowStrip(glassGroup, staticArch, 12.0, 5.45, 7.5, 12.95, 17.7, 'z', glassMat)
  // Upper Crossover Bridge panoramic windows facing Blackwater Dam (North) & Courtyard (South)
  blackwaterWindowStrip(glassGroup, staticArch, 0, 5.42, 7.15, -1.86, 23.2, 'x', glassMat)
  blackwaterWindowStrip(glassGroup, staticArch, 0, 5.42, 7.15, 3.86, 23.2, 'x', glassMat)
  // Operations Building L2 massive panoramic North Dam curtain wall + West Terrace & South Courtyard glazing!
  blackwaterWindowStrip(glassGroup, staticArch, 7.8, 5.35, 7.8, -38.3, 11.0, 'x', glassMat)
  blackwaterWindowStrip(glassGroup, staticArch, 22.0, 5.35, 7.8, -38.3, 14.6, 'x', glassMat)
  blackwaterWindowStrip(glassGroup, staticArch, 36.2, 5.35, 7.8, -38.3, 11.0, 'x', glassMat)
  blackwaterWindowStrip(glassGroup, staticArch, 2.0, 5.4, 7.75, -31.45, 12.7, 'z', glassMat)
  blackwaterWindowStrip(glassGroup, staticArch, 7.4, 5.4, 7.7, -20.0, 10.0, 'x', glassMat)

  // Exterior structural diagonal steel trusses cleanly outside the Crossover Bridge glazing
  for (let x = -11; x < 10.5; x += 4.4) {
    for (const z of [-2.14, 4.14]) {
      rod(staticArch, [x, 4.45, z], [x + 4.4, 7.85, z], 0.065, P.steelDark, 5)
    }
  }

  // Heavy inset industrial roll-up & security doorway frames (zero wall coplanarity!)
  blackwaterDoorFrame(staticArch, -19.0, 0, 22.3, 6.0, 3.72, 0, P.industrialYellow) // Industrial Hall South Gate
  blackwaterDoorFrame(staticArch, 19.0, 0, 22.3, 6.0, 3.72, 0, P.industrialYellow) // Maintenance South Gate
  blackwaterDoorFrame(staticArch, -12.0, 0, -9.0, 6.0, 3.72, Math.PI / 2, P.industrialYellow) // Ind Hall -> Courtyard N
  blackwaterDoorFrame(staticArch, -12.0, 0, 10.0, 6.0, 3.72, Math.PI / 2, P.industrialYellow) // Ind Hall -> Courtyard S
  blackwaterDoorFrame(staticArch, 12.0, 0, -9.0, 6.0, 3.72, Math.PI / 2, P.warmSoft) // Maint -> Courtyard N
  blackwaterDoorFrame(staticArch, 12.0, 0, 10.0, 6.0, 3.72, Math.PI / 2, P.warmSoft) // Maint -> Courtyard S
  blackwaterDoorFrame(staticArch, -33.0, 0, -20.0, 6.0, 3.72, 0, P.industrialYellow) // Ind Hall -> Terrace W
  blackwaterDoorFrame(staticArch, -16.0, 0, -20.0, 4.0, 3.72, 0, P.industrialYellow) // Ind Hall -> Terrace E
  blackwaterDoorFrame(staticArch, -16.0, 4.4, -20.0, 4.0, 3.08, 0, P.cyanScreen) // Ind Hall L2 -> Terrace L2
  blackwaterDoorFrame(staticArch, 5.5, 0, -20.0, 6.0, 3.72, 0, P.cyanScreen) // Courtyard -> Ops L1
  blackwaterDoorFrame(staticArch, 24.0, 0, -20.0, 6.0, 3.72, 0, P.warmSoft) // Maint -> Ops L1
  blackwaterDoorFrame(staticArch, 2.0, 0, -28.55, 5.1, 3.72, Math.PI / 2, P.cyanScreen) // Terrace -> Ops L1

  // Overhead industrial crane rails, penstock conduits & Maintenance ventilation ductwork
  for (const rx of [-41.7, -12.6]) {
    box(staticArch, rx, 9.0, 1.0, 0.48, 0.44, 41.0, P.steelDark)
  }
  for (const py of [10.6, 11.1]) {
    rod(staticArch, [-36.0, py, -19], [-36.0, py, 21], 0.2, P.pipeYellow, 8)
    rod(staticArch, [-22.0, py, -19], [-22.0, py, 21], 0.18, P.pipeGreen, 8)
  }
  // Galvanized rectangular HVAC air ducts along Maintenance Workshop ceiling
  box(staticArch, 27.0, 8.15, 1.0, 1.5, 0.75, 36, P.steelLight)
  box(staticArch, 34.5, 8.15, 1.0, 1.05, 0.62, 36, P.steelMid)

  // ============================================================================
  // 5. FICTIONAL FACILITY BRANDING & DIRECTIONAL SIGNAGE (BLACKWATER HYDRO)
  // ============================================================================
  const signs = [
    { code: 'A-01', title: 'INDUSTRIAL HALL · SITE A', sub: 'TURBINE BAY · LVL 01 / 02', accent: '#c99c38', x: -19.0, y: 5.5, z: 22.72, w: 5.4, h: 0.92, rotY: 0 },
    { code: 'A-01', title: 'TURBINE FLOOR · SITE A', sub: 'CRANE CLEARANCE 9.5M', accent: '#c99c38', x: -11.62, y: 3.4, z: 0.5, w: 4.6, h: 0.8, rotY: Math.PI / 2 },
    { code: 'MW-3', title: 'MAINTENANCE WORKSHOP', sub: 'ACTIVE MACHINERY · BAY E', accent: '#ff9d3b', x: 19.0, y: 5.5, z: 22.72, w: 5.4, h: 0.92, rotY: 0 },
    { code: 'MW-3', title: 'WORKSHOP BAY', sub: 'TOOLS & HYDRAULICS · LVL 01', accent: '#ff9d3b', x: 11.62, y: 3.4, z: 0.5, w: 4.4, h: 0.8, rotY: -Math.PI / 2 },
    { code: 'B-02', title: 'OPERATIONS BUILDING · SITE B', sub: 'HYDRO CONTROL DECK · LVL 02', accent: '#65d6c5', x: 14.75, y: 3.2, z: -19.62, w: 5.6, h: 0.9, rotY: 0 },
    { code: 'B-02', title: 'HYDRO CONTROL · SITE B', sub: 'DAM TELEMETRY & OPS', accent: '#65d6c5', x: 24.0, y: 8.15, z: -20.4, w: 4.8, h: 0.82, rotY: Math.PI },
    { code: 'PT-5', title: 'PANORAMIC TERRACE', sub: 'DAM OVERLOOK · NORTH RIM', accent: '#c99c38', x: -24.0, y: 3.2, z: -20.38, w: 4.8, h: 0.82, rotY: Math.PI },
    { code: 'CC-0', title: 'CENTRAL COURTYARD', sub: 'BRIDGE CONNECTOR · LVL 02', accent: '#c99c38', x: 0, y: 7.55, z: 4.18, w: 4.6, h: 0.72, rotY: 0 }
  ]
  for (const cfg of signs) blackwaterSignPanel(scene, cfg)

  // Subtle floor objective zone rings for Site A (Industrial Hall L1) & Site B (Operations Building L2)
  for (const site of blackwater.sites) {
    const ringMat = new T.MeshBasicMaterial({
      color: site.id === 'A' ? '#e3b34c' : '#65d6c5',
      transparent: true,
      opacity: 0.44,
      side: T.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2
    })
    const ring = new T.Mesh(new T.RingGeometry(site.radius - 0.16, site.radius, 36), ringMat)
    ring.rotation.x = -Math.PI / 2
    ring.position.set(site.x, site.y + 0.03, site.z)
    ring.renderOrder = 2
    scene.add(ring)
  }

  // ============================================================================
  // 6. CONTRASTING INDUSTRIAL / WARM WORKSHOP / CLEAN OPS LIGHTING & ANIMATIONS
  // ============================================================================
  const crane = blackwaterOverheadCrane(animGroup, -27.15, 9.45, 28.6)

  // Rotating industrial rooftop & workshop exhaust ventilation fans
  fans.push(blackwaterVentUnit(staticArch, animGroup, -32, 12.2, -5, 1.45, 0))
  fans.push(blackwaterVentUnit(staticArch, animGroup, 31, 9.3, -6, 1.35, 0))
  fans.push(blackwaterVentUnit(staticArch, animGroup, 31, 9.3, 10, 1.35, 0))
  fans.push(blackwaterVentUnit(staticArch, animGroup, 41.1, 4.8, 2.0, 1.0, -Math.PI / 2))

  // Strategic floodlights & interior fixtures (cool exterior rain vs warm Maintenance & crisp white Ops!)
  const floodSpots = [
    [-27, 11.1, -8, 0, 3.2, '#d8e8e6'], // Industrial Hall high-bay N
    [-27, 11.1, 10, 0, 3.2, '#d8e8e6'], // Industrial Hall high-bay S
    [27, 8.3, -8, 0, 3.2, '#ff9c3e'], // Maintenance Workshop warm amber N
    [27, 8.3, 10, 0, 3.2, '#ff9c3e'], // Maintenance Workshop warm amber S
    [24, 8.4, -29, 0, 3.0, '#e3f3f1'], // Operations L2 crisp modern white
    [24, 3.8, -29, 0, 2.6, '#e3f3f1'], // Operations L1 crisp office light
    [-9.5, 7.2, 21.6, 0, 2.8, '#ffba66'], // Staging/Courtyard sodium flood W
    [9.5, 7.2, 21.6, 0, 2.8, '#ffba66'], // Staging/Courtyard sodium flood E
    [-24, 4.2, -37.6, 0, 2.4, '#ffbe6c'], // Panoramic Terrace architectural rim glow
    [-6, 4.2, -37.6, 0, 2.4, '#ffbe6c']
  ]
  for (const [fx, fy, fz, ry, sz, col] of floodSpots) {
    blackwaterFloodlight(staticArch, glowGroup, fx, fy, fz, ry, sz, col)
  }

  // Low-cost non-shadowing interior PointLights establishing distinctive mood per landmark!
  point(scene, '#d2e4e2', 24, 40, -27.0, 9.0, 1) // Industrial Hall monumental neutral-cool
  point(scene, '#ff9838', 28, 38, 27.5, 6.8, 1) // Maintenance Workshop warm amber contrast!
  point(scene, '#e2f2f0', 22, 34, 24.0, 7.8, -29) // Operations Building L2 refined modern white
  point(scene, '#d8ecea', 16, 30, 22.0, 3.4, -29) // Operations Building L1 reception/briefing
  point(scene, '#ffb65c', 18, 36, 0, 6.6, 34) // Staging Courtyard warm checkpoint lamps

  // Bake all static architecture into minimal batched wet brutalist PBR draw calls!
  bake(staticArch, true)
  staticArch.traverse((o) => {
    if (!o.isMesh) return
    o.castShadow = true
    o.receiveShadow = true
    if (['matte', 'metal'].includes(o.material.userData.batch)) {
      o.material = blackwaterArchitecturalPBR(o.material, { wetWall: true, localSpace: false })
    }
  })

  // ============================================================================
  // 7. TWIN ARMORED PERSONNEL CARRIERS (BW-01 & BW-02) + INDOOR-MASKED RAIN + C4
  // ============================================================================
  const apcWest = blackwaterAPC(scene, { id: APC_VEHICLES[0].id, accent: APC_VEHICLES[0].accent, darkTone: false })
  const apcEast = blackwaterAPC(scene, { id: APC_VEHICLES[1].id, accent: APC_VEHICLES[1].accent, darkTone: true })
  const apcs = [apcWest, apcEast]

  // Mask out GPU rainfall cleanly inside all 4 expanded roofed volumes so interiors stay 100% dry!
  const rainfall = createRainfall(scene, 2200, [
    [-42.6, -11.7, -0.5, 12.2, -20.3, 22.6], // Industrial Hall
    [11.7, 42.6, -0.5, 9.3, -20.3, 22.6], // Maintenance Workshop
    [1.7, 42.6, -0.5, 9.4, -38.6, -19.7], // Operations Building
    [-12.2, 12.2, 4.0, 8.3, -2.2, 4.2] // Upper Crossover Bridge
  ])
  const bombVfx = buildBlackwaterBombVisuals(scene)
  let blastStart = -1
  let blastRound = -1

  // ============================================================================
  // 8. PER-FRAME DETERMINISTIC UPDATE + QUALITY CONTROLLER
  // ============================================================================
  const update = (match, now, time, _veh, camPos = null) => {
    // 1. Twin 6x6 Armored Personnel Carriers (trajectory, wheels, suspension & hinged rear doors)
    const convoy = apcConvoyState(match, now)
    for (let i = 0; i < apcs.length; i++) {
      const v = convoy.vehicles[i]
      apcs[i].setState({
        x: v.x,
        z: v.z,
        yaw: v.yaw,
        wheelSpin: v.wheelSpin,
        doorOpen: convoy.doorOpen,
        bounce: v.bounce,
        pitch: v.pitch,
        roll: v.roll
      })
    }

    // 2. Overhead yellow industrial bridge crane & slowly rotating HVAC fans
    crane.update(time)
    for (let i = 0; i < fans.length; i++) {
      fans[i].rotation.z = time * (1.75 + (i % 3) * 0.45)
    }

    // 3. Blinking equipment & machinery warning beacons
    for (const b of beacons) {
      const pulse = Math.pow(0.5 + 0.5 * Math.sin(time * b.speed + b.phase), 3.0)
      b.mat.color.copy(b.color).multiplyScalar(0.35 + 2.2 * pulse)
    }

    // 4. Drifting overcast sky clouds, dam spillways, river/reservoir water, wet puddle ripples, mist, pines & rain
    if (skyDome.material.uniforms?.uTime) skyDome.material.uniforms.uTime.value = time % 2400
    damWater.update(time)
    if (wetConcreteMat.userData.uTime) wetConcreteMat.userData.uTime.value = time % 1200
    if (wetAsphaltMat.userData.uTime) wetAsphaltMat.userData.uTime.value = time % 1200
    if (roadMat.userData.uTime) roadMat.userData.uTime.value = time % 1200
    gorgeMist.update(time)
    reservoirMist.update(time * 0.65 + 14)
    pineForest.update(time)
    rainfall.update(time, camPos)

    // 5. C4 Bomb visual & detonation shockwave
    const bomb = match?.bomb
    if (bomb && bomb.state === 'planted') {
      bombVfx.charge.visible = true
      bombVfx.charge.position.set(bomb.x, bomb.y ?? 0, bomb.z)
      const left = Math.max(0, (bomb.detonateAt - now) / 1000)
      const freq = left < 5 ? 16 : left < 12 ? 9 : 4.5
      const blink = Math.sin(time * freq) > 0.1
      bombVfx.ledMat.color.set(blink ? '#ff3b30' : '#4a1412').multiplyScalar(blink ? 2.6 : 0.4)
      bombVfx.beacon.visible = blink
    } else {
      bombVfx.charge.visible = false
    }

    if (bomb?.state === 'detonated' && match?.round !== blastRound) {
      blastRound = match.round
      blastStart = time
      bombVfx.blast.position.set(bomb.x, (bomb.y ?? 0) + 0.6, bomb.z)
    }
    if (blastStart >= 0) {
      const age = time - blastStart
      if (age < 2.2) {
        bombVfx.blast.visible = true
        const f = age / 2.2
        bombVfx.core.scale.setScalar(1.2 + Math.sin(Math.min(1, f * 3) * Math.PI * 0.5) * 6.5)
        bombVfx.coreMat.opacity = Math.max(0, 1 - f * 2.1)
        for (const l of bombVfx.lobes) {
          const rad = (1.5 + f * 9.5) * l.r
          l.mesh.position.set(Math.cos(l.a) * rad * 0.42, f * 5.2 + l.r, Math.sin(l.a) * rad * 0.42)
          l.mesh.scale.setScalar(1.4 + f * 4.8)
          l.mat.opacity = Math.max(0, (1 - f) * 0.85)
        }
        bombVfx.wave.scale.setScalar(1.5 + f * 24)
        bombVfx.waveMat.opacity = Math.max(0, (1 - f * 1.4) * 0.72)
      } else {
        bombVfx.blast.visible = false
        blastStart = -1
      }
    }
  }

  update.setQuality = (level) => {
    rainfall.setQuality(level)
    pineForest.setQuality(level)
    reservoirMist.mesh.visible = level !== 'low'
    gorgeMist.mesh.visible = true
    const shadowSize = level === 'low' ? 1024 : level === 'high' ? 2048 : 1536
    if (sun.shadow.mapSize.x !== shadowSize) {
      sun.shadow.mapSize.set(shadowSize, shadowSize)
      sun.shadow.map?.dispose()
      sun.shadow.map = null
    }
  }

  return update
}
