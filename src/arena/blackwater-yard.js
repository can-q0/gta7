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
  const extent = 54
  Object.assign(sun.shadow.camera, {
    left: -extent,
    right: extent,
    top: extent,
    bottom: -extent,
    near: 12,
    far: 220
  })
  scene.add(sun)

  // Cool damp valley sky rim fill for clean silhouette readability in overcast rain
  const skyFill = new T.DirectionalLight('#86a0a2', 0.72)
  skyFill.position.set(-SUN_DIR.x * 55, 32, -SUN_DIR.z * 55)
  scene.add(skyFill)

  return { sun, skyDome }
}

// Build winding wet asphalt pine-forest approach road (z = 34 -> 165) with guardrails, fencing, lights & signs
function buildForestApproachRoad(scene, staticParent, glowParent) {
  const roadMat = blackwaterWetPaving(true)
  const zMin = FOREST_ROAD_GATE_Z - 1.2
  const zMax = 166
  const segs = 54
  const roadW = 9.4

  // Continuous smooth wet asphalt road mesh matching forestRoadX(z) 1:1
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
    uvs.push(0, f * 18, 1, f * 18)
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

  // Center yellow dashed road markings, roadside steel guardrails, perimeter fencing & warm sodium road lamps!
  for (let i = 0; i < segs; i++) {
    const z0 = zMin + ((zMax - zMin) * i) / segs
    const z1 = zMin + ((zMax - zMin) * (i + 1)) / segs
    const x0 = forestRoadX(z0)
    const x1 = forestRoadX(z1)
    const xm = (x0 + x1) / 2
    const zm = (z0 + z1) / 2
    const yaw = -Math.atan2(x1 - x0, z1 - z0)

    if (i % 2 === 0 && zm > 38) {
      const dash = box(staticParent, xm, 0.015, zm, 0.14, 0.02, 1.5, P.industrialYellow)
      dash.rotation.y = yaw
    }
    // Guardrail beams flanking both sides of the wet mountain road
    for (const side of [-1, 1]) {
      const off = side * 5.2
      rod(staticParent, [x0 + off, 0.68, z0], [x1 + off, 0.68, z1], 0.07, P.steelLight, 5)
      if (i % 2 === 0) {
        box(staticParent, x0 + off, 0.38, z0, 0.14, 0.76, 0.14, P.steelDark)
      }
      // Industrial perimeter fence posts & upper tension rails closer to the complex (z < 92)
      if (zm < 92 && i % 3 === 0) {
        const fOff = side * 7.4
        box(staticParent, x0 + fOff, 1.65, z0, 0.14, 3.3, 0.14, P.steelDark)
        rod(staticParent, [x0 + fOff, 2.95, z0], [x1 + fOff, 2.95, z1], 0.04, P.steelMid, 4)
        rod(staticParent, [x0 + fOff, 1.6, z0], [x1 + fOff, 1.6, z1], 0.035, P.steelMid, 4)
      }
    }

    // Alternating tall roadside amber industrial flood-lamps casting warm pools onto wet asphalt
    if (i > 1 && i % 6 === 0 && z0 < 152) {
      const side = (i / 6) % 2 === 0 ? -1 : 1
      const lx = x0 + side * 6.0
      box(staticParent, lx, 3.4, z0, 0.22, 6.8, 0.22, P.steelDark)
      box(staticParent, lx - side * 0.9, 6.7, z0, 1.9, 0.18, 0.24, P.steelMid)
      box(staticParent, lx - side * 1.65, 6.56, z0, 0.65, 0.14, 0.34, P.warmGlow)
      flare(glowParent, lx - side * 1.65, 6.45, z0, '#ffbe68', 3.4, 0.38)
    }
  }

  // Roadside industrial facility signage passed during the armored convoy approach!
  const roadSigns = [
    { z: 122, side: 1, code: 'BW-04', title: 'BLACKWATER HYDRO', sub: 'RESTRICTED ACCESS · 0.4 KM', accent: '#c99c38' },
    { z: 84, side: -1, code: 'SEC-4', title: 'DAM COMPLEX AHEAD', sub: 'CONVOY SPEED 30 KM/H', accent: '#c99c38' },
    { z: 48, side: 1, code: 'GATE', title: 'STAGING CHECKPOINT', sub: 'TURBINE & OPS SECTOR', accent: '#65d6c5' }
  ]
  for (const rs of roadSigns) {
    const sx = forestRoadX(rs.z) + rs.side * 6.5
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
      w: 3.1,
      h: 0.78,
      rotY: 0
    })
  }

  // Heavy industrial security checkpoint overhead gantry spanning the Staging Courtyard South Gate (z = 34.3)
  box(staticParent, -7.8, 2.7, 34.3, 0.75, 5.4, 0.85, P.concreteDark)
  box(staticParent, 7.8, 2.7, 34.3, 0.75, 5.4, 0.85, P.concreteDark)
  box(staticParent, 0, 5.35, 34.3, 16.4, 0.75, 1.05, P.steelDark)
  box(staticParent, 0, 5.02, 34.86, 14.8, 0.14, 0.08, P.industrialYellow)
  blackwaterSignPanel(scene, {
    code: 'BW-04',
    title: 'BLACKWATER HYDROELECTRIC',
    sub: 'SECTOR 04 · STAGING CHECKPOINT',
    accent: '#c99c38',
    x: 0,
    y: 5.45,
    z: 34.92,
    w: 7.4,
    h: 1.05,
    rotY: 0
  })

  return roadMat
}

// Procedurally generate ~560 varied pine trees surrounding the forest road, complex & canyon slopes
function generateValleyPineTrees() {
  const rand = seeded(4049)
  const trees = []
  const tryAdd = (x, y, z, minH = 11, maxH = 24) => {
    // Keep strictly outside playable facility footprint + safety buffer
    if (x > -36 && x < 36 && z > -34 && z < 38) return
    // Keep clear of the winding forest approach road corridor & exterior tracking camera lane!
    if (z >= 34 && z <= 175) {
      const rx = forestRoadX(z)
      if (Math.abs(x - rx) < 11.2) return
    }
    // Keep a dramatic open canyon view window straight north toward Blackwater Dam & spillways!
    if (z < -28 && z > -118 && Math.abs(x) < 58) return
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
  for (let i = 0; i < 240; i++) {
    const z = 37 + rand() * 134
    const rx = forestRoadX(z)
    const side = i % 2 === 0 ? -1 : 1
    const dist = 11.5 + Math.pow(rand(), 1.3) * 62
    const x = rx + side * dist
    const elev = Math.max(-2.5, (dist - 16) * 0.14 - 0.6)
    tryAdd(x, elev, z, 13, 27)
  }

  // 2. Dense woodland framing West of Industrial Hall & East of Maintenance Workshop (seen through windows!)
  for (let i = 0; i < 160; i++) {
    const side = i % 2 === 0 ? -1 : 1
    const x = side * (37 + rand() * 78)
    const z = -34 + rand() * 82
    const slopeY = Math.max(-4, (Math.abs(x) - 38) * 0.16 - 1.2)
    tryAdd(x, slopeY, z, 12, 25)
  }

  // 3. Steep gorge pines clinging to West & East canyon walls flanking the Blackwater Dam vista
  for (let i = 0; i < 160; i++) {
    const side = i % 2 === 0 ? -1 : 1
    const x = side * (60 + rand() * 110)
    const z = -128 + rand() * 98
    const elev = -20 + Math.min(54, (Math.abs(x) - 56) * 0.42 + rand() * 8)
    tryAdd(x, elev, z, 14, 28)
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
  // Brutalist concrete canyon bastion supporting the industrial complex above the gorge river (strictly below y=-0.34!)
  const bastionMat = solid('#454c4e')
  const rockMat = solid('#323a39')
  box(staticArch, 0, -14.17, -5.5, 65.4, 27.66, 48.4, bastionMat) // Under Main Complex (z: -29.7..18.7)
  box(staticArch, 0, -14.17, 26.6, 43.2, 27.66, 15.8, bastionMat) // Under Staging Courtyard (z: 18.7..34.5)
  // Forested ground plateaus flanking the approach road & sides of the complex (below y=-0.4!)
  const forestGroundMat = new T.MeshStandardMaterial({ color: '#213126', roughness: 0.96, metalness: 0.01 })
  const southGround = new T.Mesh(new T.PlaneGeometry(420, 220), forestGroundMat)
  southGround.rotation.x = -Math.PI / 2
  southGround.position.set(0, -0.38, 128)
  southGround.receiveShadow = true
  scene.add(southGround)
  // West & East wooded terrace embankments flanking the complex (strictly outside ±32.6!)
  box(staticArch, -78, -14.2, 8, 90.6, 27.6, 76, rockMat)
  box(staticArch, 78, -14.2, 8, 90.6, 27.6, 76, rockMat)

  // Sculpted 360° forested mountain ridges encircling the remote hydroelectric valley
  const ridges = [
    // Dramatic canyon walls framing Blackwater Dam & reservoir in the North!
    { x: -195, y: -30, z: -135, width: 280, depth: 200, height: 138, yaw: 0.42, seed: 4101 },
    { x: 195, y: -30, z: -135, width: 280, depth: 200, height: 145, yaw: -0.42, seed: 4102 },
    // Towering distant northern range rising behind the vast reservoir lake
    { x: 0, y: -12, z: -380, width: 580, depth: 240, height: 188, yaw: 0.04, seed: 4103 },
    { x: -260, y: -18, z: -310, width: 340, depth: 210, height: 162, yaw: 0.55, seed: 4104 },
    { x: 270, y: -18, z: -305, width: 340, depth: 210, height: 168, yaw: -0.52, seed: 4105 },
    // Steep West & East forested slopes framing the complex & approach road
    { x: -225, y: -22, z: 45, width: 260, depth: 240, height: 118, yaw: 1.52, seed: 4106 },
    { x: 225, y: -22, z: 45, width: 260, depth: 240, height: 124, yaw: -1.52, seed: 4107 },
    // Rolling southern forested hills behind the convoy approach
    { x: -135, y: -14, z: 255, width: 320, depth: 190, height: 108, yaw: 0.25, seed: 4108 },
    { x: 145, y: -14, z: 260, width: 320, depth: 190, height: 114, yaw: -0.22, seed: 4109 }
  ]
  for (const r of ridges) createForestedRidge(scene, r)

  // Monumental Curved Concrete Hydroelectric Dam + Animated Spillways + Reservoir & River!
  const damWater = blackwaterDamMonolith(scene, glowGroup)

  // Subtle atmospheric mist layers hovering above the dam plunge pool & high reservoir (zero combat obstruction!)
  const gorgeMist = createValleyFog(scene, { y: -16, size: 420, color: '#8ea09f', opacity: 0.34 })
  gorgeMist.mesh.position.set(0, -16, -82)
  gorgeMist.mesh.renderOrder = 1
  const reservoirMist = createValleyFog(scene, { y: 39, size: 540, color: '#9ab0ae', opacity: 0.28 })
  reservoirMist.mesh.position.set(0, 39, -225)
  reservoirMist.mesh.renderOrder = 1

  // Winding wet pine-forest approach road + instanced swaying conifer forest (2 draw calls for 500+ trees!)
  const roadMat = buildForestApproachRoad(scene, staticArch, glowGroup)
  const pineForest = blackwaterPineForest(scene, generateValleyPineTrees())

  // ============================================================================
  // 2. WALKABLE FLOORS (1:1 WITH blackwater.floors) & 6 INDUSTRIAL STAIRCASES
  // ============================================================================
  for (const f of blackwater.floors) {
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
    blackwaterStaircase(staticArch, r)
  }

  // Stormwater drainage trench grates on wet Central Courtyard & Panoramic Terrace
  blackwaterDrainGrate(staticArch, 0, 0.0, 14.5, 11.0, 0.55)
  blackwaterDrainGrate(staticArch, 0, 0.0, -13.5, 11.0, 0.55)
  blackwaterDrainGrate(staticArch, -15, 0.0, -27.5, 22.0, 0.5)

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
  // Industrial Hall West tall industrial forest-view windows (y: 4.2..8.6)
  blackwaterWindowStrip(glassGroup, staticArch, -32.3, 4.2, 8.6, -5.5, 8.8, 'z', glassMat)
  blackwaterWindowStrip(glassGroup, staticArch, -32.3, 4.2, 8.6, 7.5, 8.8, 'z', glassMat)
  // Industrial Hall East clerestory windows overlooking Central Courtyard (y: 5.25..7.6)
  blackwaterWindowStrip(glassGroup, staticArch, -9.0, 5.25, 7.6, -8.85, 13.5, 'z', glassMat)
  blackwaterWindowStrip(glassGroup, staticArch, -9.0, 5.25, 7.6, 10.45, 14.7, 'z', glassMat)
  // Maintenance Workshop West clerestory windows facing Central Courtyard (y: 5.25..7.2)
  blackwaterWindowStrip(glassGroup, staticArch, 9.0, 5.25, 7.2, -8.85, 13.5, 'z', glassMat)
  blackwaterWindowStrip(glassGroup, staticArch, 9.0, 5.25, 7.2, 10.45, 14.7, 'z', glassMat)
  // Upper Crossover Bridge panoramic windows facing Blackwater Dam (North) & Courtyard (South)
  blackwaterWindowStrip(glassGroup, staticArch, 0, 5.22, 6.9, -1.86, 17.2, 'x', glassMat)
  blackwaterWindowStrip(glassGroup, staticArch, 0, 5.22, 6.9, 2.86, 17.2, 'x', glassMat)
  // Operations Building L2 massive panoramic North Dam curtain wall + West Terrace & South Courtyard glazing!
  blackwaterWindowStrip(glassGroup, staticArch, 5.7, 5.15, 7.45, -29.3, 7.2, 'x', glassMat)
  blackwaterWindowStrip(glassGroup, staticArch, 17.0, 5.15, 7.45, -29.3, 12.6, 'x', glassMat)
  blackwaterWindowStrip(glassGroup, staticArch, 28.3, 5.15, 7.45, -29.3, 7.2, 'x', glassMat)
  blackwaterWindowStrip(glassGroup, staticArch, 2.0, 5.2, 7.4, -24.45, 8.7, 'z', glassMat)
  blackwaterWindowStrip(glassGroup, staticArch, 6.15, 5.2, 7.35, -16.0, 7.5, 'x', glassMat)

  // Exterior structural diagonal steel trusses cleanly outside the Crossover Bridge glazing
  for (let x = -8; x < 8; x += 4) {
    for (const z of [-2.12, 3.12]) {
      rod(staticArch, [x, 4.25, z], [x + 4, 7.55, z], 0.065, P.steelDark, 5)
    }
  }

  // Heavy inset industrial roll-up & security doorway frames (zero wall coplanarity!)
  blackwaterDoorFrame(staticArch, -14.5, 0, 18.3, 5.0, 3.55, 0, P.industrialYellow) // Industrial Hall South Gate
  blackwaterDoorFrame(staticArch, 14.5, 0, 18.3, 5.0, 3.55, 0, P.industrialYellow) // Maintenance South Gate
  blackwaterDoorFrame(staticArch, -9.0, 0, -6.5, 5.0, 3.5, Math.PI / 2, P.industrialYellow) // Ind Hall -> Courtyard N
  blackwaterDoorFrame(staticArch, -9.0, 0, 7.5, 5.0, 3.5, Math.PI / 2, P.industrialYellow) // Ind Hall -> Courtyard S
  blackwaterDoorFrame(staticArch, 9.0, 0, -6.5, 5.0, 3.5, Math.PI / 2, P.warmSoft) // Maint -> Courtyard N
  blackwaterDoorFrame(staticArch, 9.0, 0, 7.5, 5.0, 3.5, Math.PI / 2, P.warmSoft) // Maint -> Courtyard S
  blackwaterDoorFrame(staticArch, -25.5, 0, -16.0, 5.0, 3.5, 0, P.industrialYellow) // Ind Hall -> Terrace W
  blackwaterDoorFrame(staticArch, -13.0, 0, -16.0, 4.0, 3.5, 0, P.industrialYellow) // Ind Hall -> Terrace E
  blackwaterDoorFrame(staticArch, -13.0, 4.2, -16.0, 4.0, 3.1, 0, P.cyanScreen) // Ind Hall L2 -> Terrace L2
  blackwaterDoorFrame(staticArch, 5.0, 0, -16.0, 5.0, 3.5, 0, P.cyanScreen) // Courtyard -> Ops L1
  blackwaterDoorFrame(staticArch, 18.5, 0, -16.0, 5.0, 3.5, 0, P.warmSoft) // Maint -> Ops L1
  blackwaterDoorFrame(staticArch, 2.0, 0, -23.0, 4.0, 3.5, Math.PI / 2, P.cyanScreen) // Terrace -> Ops L1

  // Overhead industrial crane rails, penstock conduits & Maintenance ventilation ductwork
  for (const rx of [-31.7, -9.6]) {
    box(staticArch, rx, 7.9, 1, 0.48, 0.42, 33.4, P.steelDark)
  }
  for (const py of [9.4, 9.85]) {
    rod(staticArch, [-27.5, py, -15], [-27.5, py, 17], 0.18, P.pipeYellow, 8)
    rod(staticArch, [-18.5, py, -15], [-18.5, py, 17], 0.16, P.pipeGreen, 8)
  }
  // Galvanized rectangular HVAC air ducts along Maintenance Workshop ceiling
  box(staticArch, 22, 7.65, -2, 1.35, 0.72, 28, P.steelLight)
  box(staticArch, 28.5, 7.65, -2, 0.95, 0.58, 28, P.steelMid)

  // ============================================================================
  // 5. FICTIONAL FACILITY BRANDING & DIRECTIONAL SIGNAGE (BLACKWATER HYDRO)
  // ============================================================================
  const signs = [
    { code: 'A-01', title: 'INDUSTRIAL HALL · SITE A', sub: 'TURBINE BAY · LVL 01 / 02', accent: '#c99c38', x: -14.5, y: 5.1, z: 18.72, w: 4.8, h: 0.86, rotY: 0 },
    { code: 'A-01', title: 'TURBINE FLOOR · SITE A', sub: 'CRANE CLEARANCE 8.4M', accent: '#c99c38', x: -8.62, y: 3.3, z: 0.5, w: 4.2, h: 0.76, rotY: Math.PI / 2 },
    { code: 'MW-3', title: 'MAINTENANCE WORKSHOP', sub: 'ACTIVE MACHINERY · BAY E', accent: '#ff9d3b', x: 14.5, y: 5.1, z: 18.72, w: 4.8, h: 0.86, rotY: 0 },
    { code: 'MW-3', title: 'WORKSHOP BAY', sub: 'TOOLS & HYDRAULICS · LVL 01', accent: '#ff9d3b', x: 8.62, y: 3.3, z: 0.5, w: 4.0, h: 0.76, rotY: -Math.PI / 2 },
    { code: 'B-02', title: 'OPERATIONS BUILDING · SITE B', sub: 'HYDRO CONTROL DECK · LVL 02', accent: '#65d6c5', x: 11.75, y: 3.1, z: -15.62, w: 5.2, h: 0.86, rotY: 0 },
    { code: 'B-02', title: 'HYDRO CONTROL · SITE B', sub: 'DAM TELEMETRY & OPS', accent: '#65d6c5', x: 18.0, y: 7.75, z: -16.4, w: 4.4, h: 0.78, rotY: Math.PI },
    { code: 'PT-5', title: 'PANORAMIC TERRACE', sub: 'DAM OVERLOOK · NORTH RIM', accent: '#c99c38', x: -19.0, y: 3.1, z: -16.38, w: 4.4, h: 0.78, rotY: Math.PI },
    { code: 'CC-0', title: 'CENTRAL COURTYARD', sub: 'BRIDGE CONNECTOR · LVL 02', accent: '#c99c38', x: 0, y: 7.25, z: 3.16, w: 4.2, h: 0.68, rotY: 0 }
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
  const crane = blackwaterOverheadCrane(animGroup, -20.5, 8.35, 21.8)

  // Rotating industrial rooftop & workshop exhaust ventilation fans
  fans.push(blackwaterVentUnit(staticArch, animGroup, -25, 10.95, -4, 1.35, 0))
  fans.push(blackwaterVentUnit(staticArch, animGroup, 24, 8.9, -4, 1.25, 0))
  fans.push(blackwaterVentUnit(staticArch, animGroup, 24, 8.9, 8, 1.25, 0))
  fans.push(blackwaterVentUnit(staticArch, animGroup, 31.1, 4.6, 2.0, 0.95, -Math.PI / 2))

  // Strategic floodlights & interior fixtures (cool exterior rain vs warm Maintenance & crisp white Ops!)
  const floodSpots = [
    [-20, 9.9, -6, 0, 3.0, '#d8e8e6'], // Industrial Hall high-bay N
    [-20, 9.9, 6, 0, 3.0, '#d8e8e6'], // Industrial Hall high-bay S
    [20, 7.9, -6, 0, 3.1, '#ff9c3e'], // Maintenance Workshop warm amber N
    [20, 7.9, 6, 0, 3.1, '#ff9c3e'], // Maintenance Workshop warm amber S
    [18, 8.1, -23, 0, 2.8, '#e3f3f1'], // Operations L2 crisp modern white
    [18, 3.6, -23, 0, 2.4, '#e3f3f1'], // Operations L1 crisp office light
    [-7, 6.8, 17.6, 0, 2.6, '#ffba66'], // Staging/Courtyard sodium flood W
    [7, 6.8, 17.6, 0, 2.6, '#ffba66'], // Staging/Courtyard sodium flood E
    [-16, 4.0, -28.6, 0, 2.2, '#ffbe6c'], // Panoramic Terrace architectural rim glow
    [-4, 4.0, -28.6, 0, 2.2, '#ffbe6c']
  ]
  for (const [fx, fy, fz, ry, sz, col] of floodSpots) {
    blackwaterFloodlight(staticArch, glowGroup, fx, fy, fz, ry, sz, col)
  }

  // Low-cost non-shadowing interior PointLights establishing distinctive mood per landmark!
  point(scene, '#d2e4e2', 20, 32, -20.5, 8.2, 0) // Industrial Hall monumental neutral-cool
  point(scene, '#ff9838', 24, 30, 21.0, 6.4, 0) // Maintenance Workshop warm amber contrast!
  point(scene, '#e2f2f0', 18, 28, 18.0, 7.4, -23) // Operations Building L2 refined modern white
  point(scene, '#d8ecea', 14, 24, 17.0, 3.3, -23) // Operations Building L1 reception/briefing
  point(scene, '#ffb65c', 14, 28, 0, 6.0, 28) // Staging Courtyard warm checkpoint lamps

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

  // Mask out GPU rainfall cleanly inside all 4 roofed architectural volumes so interiors stay 100% dry!
  const rainfall = createRainfall(scene, 2000, [
    [-32.6, -8.8, -0.5, 10.9, -16.4, 18.6], // Industrial Hall
    [8.8, 32.6, -0.5, 8.9, -16.4, 18.6], // Maintenance Workshop
    [1.8, 32.6, -0.5, 9.0, -29.6, -15.6], // Operations Building
    [-9.2, 9.2, 3.8, 8.0, -2.2, 3.2] // Upper Crossover Bridge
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
