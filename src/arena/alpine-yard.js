// Alpine Outpost (2,840m) — Full 3D scene builder:
// 360° snow-capped alpine peaks, sheer cliff plinth, drifting valley mist,
// tensioned steel cableway + pylons + animated twin industrial cable cars,
// 7 distinct interconnected landmarks across 3 playable levels, animated props,
// GPU snowfall with quality settings, and objective C4/detonation VFX.
import * as T from 'three'
import { bake, ball, blobTexture, box, cylinder, flare, group, neon, point, rod, solid } from '../geometry.js'
import {
  alpine,
  ALPINE_Y_HIGH,
  ALPINE_Y_LOW,
  ALPINE_Y_MID,
  CABLE_BAYS,
  cableCarState,
  cableElevationAtZ
} from '../../shared/alpine.js'
import {
  SKY_PRESETS,
  SUN_DIR,
  arenaEnvMap,
  createAlpinePeak,
  createSkyDome,
  createSnowfall,
  createValleyFog
} from './atmosphere.js'
import {
  alpineArchitecturalPBR,
  alpineGrateFloor,
  alpineSnowPaving,
  alpineWindowGlass
} from './quay-materials.js'
import {
  ALPINE_PALETTE as P,
  alpineCableCar,
  alpineCablePylon,
  alpineConsole,
  alpineCrate,
  alpineDoorFrame,
  alpineFloodlight,
  alpineGenerator,
  alpineIcicleClusters,
  alpineMonitorWall,
  alpineRailing,
  alpineServerRack,
  alpineSignPanel,
  alpineSnowcat,
  alpineStaircase,
  alpineVentUnit,
  alpineWindowStrip
} from './alpine-modules.js'

function alpineLighting(scene, gl) {
  const preset = SKY_PRESETS.alpine
  scene.fog = new T.FogExp2(preset.fogHex, preset.fogDensity)
  scene.add(createSkyDome('alpine'))
  const envMap = arenaEnvMap(gl, 'alpine')
  if (envMap) {
    scene.environment = envMap
    scene.environmentIntensity = 0.88
  }
  // Crisp high-altitude cold hemisphere bounce (glacial blue sky + snow reflection)
  scene.add(new T.HemisphereLight('#c4e0f7', '#55687a', 1.15))

  // Primary alpine winter sun casting crisp shadows across buildings, skybridge & cable cars
  const sun = new T.DirectionalLight('#fff0da', 2.65)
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

  // Opposite-azimuth cool glacial sky fill so shaded north rock & metal read with depth
  const skyFill = new T.DirectionalLight('#86bce6', 0.85)
  skyFill.position.set(-SUN_DIR.x * 55, 28, -SUN_DIR.z * 55)
  scene.add(skyFill)

  return { sun, skyFill }
}

// Build exact 3D cableway curves matching cableElevationAtZ() 1:1 so bogie wheels stay locked to the cables!
function buildCablewayInfrastructure(parent) {
  const cableMat = P.steelDark
  const bogieOffset = 5.74
  const dockY = CABLE_BAYS[0].dockY
  const curvePoint = (z) => cableElevationAtZ(z) + bogieOffset

  for (const bay of CABLE_BAYS) {
    // Overhead anchor gantry rail inside raised Cable Station ceiling (y: 9.81..10.17, cleanly below 10.6 roof!)
    box(parent, bay.x, dockY + bogieOffset + 0.25, 28.4, 0.52, 0.36, 11.2, P.steelMid)
    // Dual parallel heavy track cables + central haul wire descending cleanly through open portals down the chasm
    const zStops = [25, 29.5, 35.0, 42, 52, 62, 78, 94, 108, 126, 144, 162]
    for (let i = 0; i < zStops.length - 1; i++) {
      const z0 = zStops[i],
        z1 = zStops[i + 1]
      const y0 = curvePoint(z0),
        y1 = curvePoint(z1)
      rod(parent, [bay.x - 0.18, y0, z0], [bay.x - 0.18, y1, z1], 0.048, cableMat, 5)
      rod(parent, [bay.x + 0.18, y0, z0], [bay.x + 0.18, y1, z1], 0.048, cableMat, 5)
      rod(parent, [bay.x, y0 - 0.34, z0], [bay.x, y1 - 0.34, z1], 0.028, P.steelLight, 4)
    }
  }

  // Three towering steel lattice cable support pylons anchored into the steep mountain slope!
  alpineCablePylon(parent, 0, -48, curvePoint(62) - 0.85, 62, 15)
  alpineCablePylon(parent, 0, -68, curvePoint(108) - 0.85, 108, 15)
  alpineCablePylon(parent, 0, -86, curvePoint(156) - 0.85, 156, 15)

  // Distant Lower Valley Base Transfer Station visible far down the chasm during cable car ascent
  const baseZ = 166
  const baseY = -36
  box(parent, 0, baseY - 6, baseZ, 38, 14, 24, P.concreteDark)
  box(parent, 0, baseY + 3.2, baseZ, 34, 6.4, 18, P.cladding)
  box(parent, 0, baseY + 6.6, baseZ, 35, 0.5, 19, P.snow)
  for (const sx of [-10, 0, 10]) {
    box(parent, sx, baseY + 3.6, baseZ - 9.2, 4.4, 2.2, 0.2, P.warmSoft)
  }
}

// Build the towering 28m Communications Tower landmark in the East Relay Yard
function buildCommsTower(staticParent, animParent, beacons) {
  const tx = 29.5,
    tz = -10.5
  const baseTop = 2.8
  const topY = 27.5
  // 4-leg tapered steel lattice antenna mast
  const legs = [
    [-1.6, -1.6, -0.45, -0.45],
    [1.6, -1.6, 0.45, -0.45],
    [-1.6, 1.6, -0.45, 0.45],
    [1.6, 1.6, 0.45, 0.45]
  ]
  for (const [bx, bz, ex, ez] of legs) {
    rod(staticParent, [tx + bx, baseTop, tz + bz], [tx + ex, topY, tz + ez], 0.14, P.steelDark, 6)
  }
  const bays = 8
  for (let i = 0; i < bays; i++) {
    const f0 = i / bays,
      f1 = (i + 1) / bays
    const y0 = baseTop + (topY - baseTop) * f0
    const y1 = baseTop + (topY - baseTop) * f1
    const s0 = 1.6 + (0.45 - 1.6) * f0
    const s1 = 1.6 + (0.45 - 1.6) * f1
    for (const side of [-1, 1]) {
      rod(staticParent, [tx - s0, y0, tz + side * s0], [tx + s0, y0, tz + side * s0], 0.065, P.steelMid, 5)
      rod(staticParent, [tx + side * s0, y0, tz - s0], [tx + side * s0, y0, tz + s0], 0.065, P.steelMid, 5)
      rod(staticParent, [tx - s0, y0, tz + side * s0], [tx + s1, y1, tz + side * s1], 0.05, P.steelLight, 4)
    }
  }
  // Upper maintenance platform ring, microwave relay drums & lightning spire
  box(staticParent, tx, 18.2, tz, 3.2, 0.25, 3.2, P.steelDark)
  box(staticParent, tx, 27.5, tz, 1.8, 0.28, 1.8, P.safetyAmber)
  rod(staticParent, [tx, 27.5, tz], [tx, 33.2, tz], 0.075, P.steelLight, 6)
  for (const ang of [0, 2.1, 4.2]) {
    const drum = cylinder(
      staticParent,
      tx + Math.cos(ang) * 1.15,
      19.2,
      tz + Math.sin(ang) * 1.15,
      1.1,
      0.55,
      P.concreteLight,
      1,
      12
    )
    drum.rotation.z = Math.PI / 2
    drum.rotation.y = ang
  }

  // Animated slowly rotating parabolic satellite dish mounted at y = 22.8!
  const dishRig = group(animParent, tx, 22.8, tz)
  const dishMat = new T.MeshStandardMaterial({ color: '#d7e2ea', roughness: 0.44, metalness: 0.28 })
  const feedMat = new T.MeshStandardMaterial({ color: '#27323b', roughness: 0.4, metalness: 0.72 })
  box(dishRig, 0, 0, 0, 0.65, 0.72, 0.65, feedMat)
  const dishCup = new T.Mesh(
    new T.SphereGeometry(2.3, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.38),
    dishMat
  )
  dishCup.rotation.x = -Math.PI * 0.34
  dishCup.position.set(0, 0.45, 1.35)
  dishRig.add(dishCup)
  const feedHorn = new T.Mesh(new T.CylinderGeometry(0.08, 0.14, 1.8, 8), feedMat)
  feedHorn.rotation.x = Math.PI * 0.66
  feedHorn.position.set(0, 0.9, 2.05)
  dishRig.add(feedHorn)

  // Blinking red aviation obstruction beacons at tower top & mid-platform
  for (const [by, phase] of [
    [33.3, 0],
    [18.8, 1.5]
  ]) {
    const bMat = neon('#ff3b30', 2.8)
    const lamp = new T.Mesh(new T.SphereGeometry(0.22, 10, 8), bMat)
    lamp.position.set(tx, by, tz)
    animParent.add(lamp)
    beacons.push({ mesh: lamp, mat: bMat, phase, speed: 2.6, color: new T.Color('#ff3b30') })
  }
  return dishRig
}

// Build armed C4 charge + detonation VFX (consistent with Blacktop objective readability)
function buildAlpineBombVisuals(scene) {
  const charge = group(scene)
  box(charge, 0, 0.14, 0, 0.48, 0.18, 0.34, P.hazardDark)
  box(charge, 0, 0.24, 0, 0.32, 0.05, 0.2, P.steelMid)
  const ledMat = neon('#ff3b30', 2.6)
  const led = new T.Mesh(new T.SphereGeometry(0.06, 10, 8), ledMat)
  led.position.set(0.11, 0.28, 0)
  charge.add(led)
  const beacon = flare(charge, 0, 0.55, 0, '#ff4d3b', 1.9, 0.65)
  charge.visible = false

  // Multi-layered detonation VFX
  const blast = group(scene)
  const coreMat = new T.MeshBasicMaterial({
    color: new T.Color('#fff5d4').multiplyScalar(2.6),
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

export function buildAlpine(scene, gl) {
  const { sun } = alpineLighting(scene, gl)
  const staticArch = group(scene)
  const glassGroup = group(scene)
  const animGroup = group(scene)
  const glowGroup = group(scene)
  const glassMat = alpineWindowGlass()
  const snowFloorMat = alpineSnowPaving()
  const grateFloorMat = alpineGrateFloor()
  const indoorConcreteMat = alpineArchitecturalPBR(P.concreteDark, { snowCap: false })
  const fans = []
  const beacons = []

  // ============================================================================
  // 1. CLIFF PLINTH & 360° 3,000M ALPINE MOUNTAIN RANGE PANORAMA
  // ============================================================================
  // Massive rocky alpine peak plinth supporting the entire outpost (strictly disjoint non-overlapping blocks!)
  const cliffRockMat = solid('#45515c')
  const cliffDarkMat = solid('#323c45')
  // Main bedrock base strictly beneath Maintenance floor slabs (y: -48..-4.0, x: -34.6..34.6, z: -32.6..20.8)
  box(staticArch, 0, -26.0, -5.9, 69.2, 44.0, 53.4, cliffRockMat)
  // South cliff bedrock under Cable Station Main Boarding Hall (z: 20.8..27.0, top = 3.60m cleanly beneath L2 slab!)
  box(staticArch, 0, -22.2, 23.9, 69.2, 51.6, 6.2, cliffRockMat)
  // Three disjoint terminal piers south of z=27.0 (z: 27.0..34.4, y: -48..3.60) carving open 5.4m-wide cable car bays!
  box(staticArch, -22.4, -22.2, 30.7, 24.4, 51.6, 7.4, cliffRockMat) // West pier (x: -34.6..-10.2)
  box(staticArch, 0, -22.2, 30.7, 9.6, 51.6, 7.4, cliffRockMat) // Center pier (x: -4.8..+4.8)
  box(staticArch, 22.4, -22.2, 30.7, 24.4, 51.6, 7.4, cliffRockMat) // East pier (x: +10.2..+34.6)
  // Deep recessed gorge bedrock beneath the two open cable car approach bays (y: -48..-10.0 -> 14m open air under cars!)
  box(staticArch, -7.5, -29.0, 30.7, 5.4, 38.0, 7.4, cliffDarkMat)
  box(staticArch, 7.5, -29.0, 30.7, 5.4, 38.0, 7.4, cliffDarkMat)
  // Outer rocky cliff skirts cleanly partitioned outside ±34.6 in X and -32.6 in Z (zero overlap with each other or walls!)
  box(staticArch, -45.0, -24.2, 0.9, 20.8, 47.6, 67.0, cliffDarkMat)
  box(staticArch, 45.0, -24.2, 0.9, 20.8, 47.6, 67.0, cliffDarkMat)
  box(staticArch, 0, -24.2, -44.0, 110.8, 47.6, 22.8, cliffRockMat)
  // Deep snowy glacial valley floor far below (y = -88m)
  const valleyFloor = new T.Mesh(
    new T.PlaneGeometry(920, 920),
    new T.MeshStandardMaterial({ color: '#9cb3c5', roughness: 0.92, metalness: 0.02 })
  )
  valleyFloor.rotation.x = -Math.PI / 2
  valleyFloor.position.set(0, -88, 30)
  scene.add(valleyFloor)

  // Sculpted 360° encircling 2,800m–3,400m alpine mountain peaks (stunning from Cable Car & Observation Deck!)
  const peaks = [
    // Dramatic South-East & South-West gorge walls framing the cable car valley ascent
    { x: -165, y: -88, z: 145, width: 250, depth: 190, height: 182, yaw: 0.35, seed: 2801 },
    { x: 170, y: -88, z: 140, width: 260, depth: 185, height: 195, yaw: -0.4, seed: 2802 },
    // Far Southern alpine range across the valley
    { x: 5, y: -92, z: 335, width: 420, depth: 200, height: 215, yaw: 0.08, seed: 2803 },
    // Towering North-West, North, and North-East summits behind Command Center
    { x: -15, y: -78, z: -210, width: 340, depth: 190, height: 192, yaw: -0.05, seed: 2804 },
    { x: -195, y: -82, z: -135, width: 270, depth: 180, height: 175, yaw: 0.68, seed: 2805 },
    { x: 205, y: -84, z: -125, width: 280, depth: 180, height: 188, yaw: -0.62, seed: 2806 },
    // West & East flanking ridges visible through Skybridge & Observation Deck
    { x: -240, y: -86, z: 15, width: 260, depth: 210, height: 168, yaw: 1.48, seed: 2807 },
    { x: 245, y: -88, z: 20, width: 270, depth: 210, height: 174, yaw: -1.52, seed: 2808 },
    // High distant outer peaks for layered atmospheric depth
    { x: -260, y: -90, z: 270, width: 320, depth: 190, height: 210, yaw: 0.52, seed: 2809 },
    { x: 275, y: -90, z: 265, width: 330, depth: 190, height: 220, yaw: -0.48, seed: 2810 }
  ]
  for (const pk of peaks) createAlpinePeak(scene, pk)

  // Drifting valley fog layers far below playable height with deterministic transparent renderOrder
  const valleyFogHigh = createValleyFog(scene, { y: -26, size: 620, color: '#c8dae6', opacity: 0.32 })
  const valleyFogLow = createValleyFog(scene, { y: -48, size: 780, color: '#adc4d6', opacity: 0.42 })
  valleyFogLow.mesh.renderOrder = 1
  valleyFogHigh.mesh.renderOrder = 2

  // ============================================================================
  // 2. WALKABLE FLOOR DECKS (1:1 WITH alpine.floors) & 10 STAIRCASES
  // ============================================================================
  for (const f of alpine.floors) {
    if (f.dockBay) continue // Open cable car docking well: visually supported by the moving cable car floor!
    const mat =
      f.surface === 'snow'
        ? snowFloorMat
        : f.surface === 'grate' || f.surface === 'metal'
          ? grateFloorMat
          : indoorConcreteMat
    const slab = new T.Mesh(new T.BoxGeometry(f.w, 0.34, f.d), mat)
    slab.position.set(f.x, f.y - 0.17, f.z)
    slab.receiveShadow = true
    slab.castShadow = f.y > 0
    scene.add(slab)
  }

  for (const r of alpine.ramps) {
    alpineStaircase(staticArch, r)
  }

  // ============================================================================
  // 3. ARCHITECTURAL WALLS, ROOFS, RAILINGS & TACTICAL COVER (1:1 WITH alpine.solids)
  // ============================================================================
  for (const b of alpine.solids) {
    if (b.kind === 'slab' || b.kind === 'cabinCollider') continue // Slabs rendered above; cabinColliders match moving car hull!
    const h = b.y1 - b.y0
    const cy = b.y0 + h / 2

    if (b.kind === 'railing') {
      const { pane } = alpineRailing(staticArch, b, b.zone === 'Observation Deck' ? glassMat : null)
      if (pane) glassGroup.add(pane)
    } else if (b.kind === 'server') {
      alpineServerRack(staticArch, b)
    } else if (b.kind === 'console') {
      alpineConsole(staticArch, b)
    } else if (b.kind === 'monitorWall') {
      alpineMonitorWall(staticArch, b)
    } else if (b.kind === 'generator') {
      const lamp = alpineGenerator(staticArch, b, beacons)
      if (lamp) animGroup.add(lamp)
    } else if (b.kind === 'crate') {
      alpineCrate(staticArch, b, b.zone === 'Central Courtyard' || b.zone === 'Observation Deck' || b.zone === 'Communications Tower')
    } else if (b.kind === 'snowcat') {
      alpineSnowcat(staticArch, b)
    } else if (b.kind === 'roof') {
      // Dark architectural standing-seam alpine steel roof + inset snow blanket cleanly between parapets!
      box(staticArch, b.x, cy, b.z, b.w, h, b.d, P.cladding)
      box(staticArch, b.x, b.y1 + 0.12, b.z, Math.max(0.4, b.w - 0.3), 0.24, Math.max(0.4, b.d - 0.7), P.snow)
      // Perimeter roof parapet trim strictly clear of inset snow cap
      box(staticArch, b.x, b.y1 + 0.16, b.z - b.d / 2 + 0.14, b.w, 0.32, 0.26, P.steelDark)
      box(staticArch, b.x, b.y1 + 0.16, b.z + b.d / 2 - 0.14, b.w, 0.32, 0.26, P.steelDark)
    } else if (b.kind === 'switchgear' || b.kind === 'equipment' || b.kind === 'workbench') {
      box(staticArch, b.x, cy, b.z, b.w, h, b.d, P.steelMid)
      box(staticArch, b.x, b.y1 + 0.06, b.z, b.w + 0.06, 0.12, b.d + 0.06, P.steelDark)
      box(staticArch, b.x, b.y0 + 0.3, b.z, b.w + 0.06, 0.12, b.d + 0.06, P.safetyAmber)
    } else if (b.kind === 'barrier') {
      box(staticArch, b.x, cy, b.z, b.w, h, b.d, b.paint === 'steel' ? P.steelMid : P.concreteLight)
      box(staticArch, b.x, b.y1 - 0.16, b.z, b.w + 0.06, 0.12, b.d + 0.06, P.safetyAmber)
      if (b.zone === 'Central Courtyard' || b.zone === 'Observation Deck') {
        box(staticArch, b.x, b.y1 + 0.055, b.z, b.w * 0.86, 0.11, b.d * 0.8, P.snow)
      }
    } else if (b.kind === 'baffle') {
      // Cable Station departure board baffle
      box(staticArch, b.x, cy, b.z, b.w, h, b.d, P.steelDark)
      box(staticArch, b.x, b.y0 + 1.85, b.z + b.d / 2 + 0.05, b.w - 0.45, 0.88, 0.04, P.amberScreen)
      box(staticArch, b.x, b.y0 + 1.85, b.z - b.d / 2 - 0.05, b.w - 0.45, 0.88, 0.04, P.cyanScreen)
    } else if (b.kind === 'towerBase') {
      box(staticArch, b.x, cy, b.z, b.w, h, b.d, P.concrete)
      box(staticArch, b.x, b.y1 + 0.08, b.z, b.w + 0.2, 0.16, b.d + 0.2, P.steelDark)
    } else {
      // Two-era alpine architecture: older brutalist concrete below, dark metallic panels on L2 extensions
      const isUpperModern =
        (b.zone === 'Command Center' && b.y0 >= 3.8) ||
        b.zone === 'Skybridge' ||
        b.paint === 'steel'
      const wallMat = isUpperModern
        ? P.cladding
        : b.zone === 'Maintenance Level'
          ? P.concreteDark
          : P.concrete
      box(staticArch, b.x, cy, b.z, b.w, h, b.d, wallMat)
    }
  }

  // ============================================================================
  // 4. PANORAMIC WINDOWS, SKYBRIDGE TRUSSES, INDUSTRIAL DOORS & PIPES
  // ============================================================================
  // Skybridge panoramic windows + exterior structural diagonal steel trusses (aligned to cleaned sills/lintels)
  alpineWindowStrip(glassGroup, staticArch, 0, 5.02, 6.65, 7.86, 34.6, 'x', glassMat)
  alpineWindowStrip(glassGroup, staticArch, -10.32, 5.02, 6.65, 2.14, 14.0, 'x', glassMat)
  alpineWindowStrip(glassGroup, staticArch, 10.32, 5.02, 6.65, 2.14, 14.0, 'x', glassMat)
  alpineWindowStrip(glassGroup, staticArch, -3.1, 5.02, 6.65, -4.85, 13.5, 'z', glassMat)
  alpineWindowStrip(glassGroup, staticArch, 3.1, 5.02, 6.65, -4.85, 13.5, 'z', glassMat)
  // Exposed diagonal steel bridge trusses cleanly outside Skybridge glazing
  for (let x = -16; x < 16; x += 4) {
    for (const z of [1.88, 8.12]) {
      rod(staticArch, [x, 4.05, z], [x + 4, 7.15, z], 0.065, P.steelDark, 5)
    }
  }

  // Command Center L2 panoramic North, South & East glass curtain walls (mountain vista!)
  alpineWindowStrip(glassGroup, staticArch, -14.35, 5.05, 6.9, -32.3, 7.1, 'x', glassMat)
  alpineWindowStrip(glassGroup, staticArch, 0, 5.05, 6.9, -32.3, 18.4, 'x', glassMat)
  alpineWindowStrip(glassGroup, staticArch, 14.35, 5.05, 6.9, -32.3, 7.1, 'x', glassMat)
  alpineWindowStrip(glassGroup, staticArch, -10.32, 5.05, 6.75, -12.0, 13.9, 'x', glassMat)
  alpineWindowStrip(glassGroup, staticArch, 10.62, 5.05, 6.75, -12.0, 14.5, 'x', glassMat)
  alpineWindowStrip(glassGroup, staticArch, 18.3, 5.1, 6.9, -14.15, 3.5, 'z', glassMat)

  // Industrial airlock doorway surrounds cleanly inset inside wall openings (zero coplanar jamb/wall z-fighting!)
  alpineDoorFrame(staticArch, 0, 0, -12.0, 10.0, 3.34, 0, P.cyanScreen) // Command L1 South main entrance
  alpineDoorFrame(staticArch, 0, 4.0, -12.0, 5.9, 2.75, 0, P.cyanScreen, 0.56) // Skybridge -> Command L2 entrance
  alpineDoorFrame(staticArch, -23, 0, 11.3, 4.0, 3.4, 0, P.warmSoft) // Power Station South entrance
  alpineDoorFrame(staticArch, -17.7, 0, -1.5, 5.0, 3.34, Math.PI / 2, P.warmSoft) // Power Station East entrance
  alpineDoorFrame(staticArch, -27, 0, -14.3, 4.0, 3.4, 0, P.warmSoft) // Power Station North entrance
  alpineDoorFrame(staticArch, -18.0, 4.0, -15.0, 2.0, 3.2, Math.PI / 2, P.cyanScreen) // West Catwalk -> Command L2
  alpineDoorFrame(staticArch, 0, 4.0, 20.2, 6.0, 3.5, 0, P.warmSoft) // Cable Station Center Grand Exit
  alpineDoorFrame(staticArch, -20, 4.0, 20.2, 4.0, 3.5, 0, P.warmSoft) // Cable Station West Exit

  // Overhead industrial steam/coolant conduits inside Power Station & Maintenance Level
  for (const py of [6.4, 6.85]) {
    rod(staticArch, [-33.5, py, -13], [-33.5, py, 10], 0.16, P.pipeYellow, 8)
    rod(staticArch, [-26, py, -13], [-26, py, 10], 0.14, P.pipeBlue, 8)
  }
  for (const px of [-9.4, 9.4]) {
    rod(staticArch, [px, -0.75, -13.5], [px, -0.75, 9.5], 0.12, P.pipeYellow, 6)
    rod(staticArch, [px, -1.05, -13.5], [px, -1.05, 9.5], 0.1, P.pipeBlue, 6)
  }

  // Cable Station bay safety markings cleanly on the concrete boarding platform & wing edges (clear of open berths!)
  for (const bay of CABLE_BAYS) {
    box(staticArch, bay.x, ALPINE_Y_HIGH + 0.02, 26.8, 5.8, 0.04, 0.32, P.safetyAmber)
    box(staticArch, bay.x - 3.25, ALPINE_Y_HIGH + 0.02, 30.25, 0.24, 0.04, 6.2, P.safetyAmber)
    box(staticArch, bay.x + 3.25, ALPINE_Y_HIGH + 0.02, 30.25, 0.24, 0.04, 6.2, P.safetyAmber)
  }

  // ============================================================================
  // 5. FICTIONAL FACILITY BRANDING & SECTOR SIGNAGE (HELVETIA RESEARCH CORP · K-2840)
  // ============================================================================
  const signs = [
    { code: 'K-2840', title: 'HELVETIA ALPINE OUTPOST', sub: 'ELEV 2,840M · RESEARCH SECTOR', accent: '#ff9f43', x: 0, y: 8.45, z: -11.32, w: 6.8, h: 1.05, rotY: 0 },
    { code: 'S-01', title: 'CABLE STATION', sub: 'BAYS K-01 / K-02 · LVL +01', accent: '#ff9f43', x: 0, y: 8.35, z: 20.58, w: 4.8, h: 0.9, rotY: 0 },
    { code: 'S-01', title: 'CABLE TERMINAL', sub: 'VALLEY TRANSIT · LVL +01', accent: '#ff9f43', x: 0, y: 8.35, z: 19.78, w: 4.8, h: 0.9, rotY: Math.PI },
    { code: 'S-02', title: 'COMMAND CENTER · SITE A', sub: 'OPERATIONS DECK · LVL +01', accent: '#6ce0f5', x: 0, y: 7.75, z: -12.38, w: 4.6, h: 0.82, rotY: Math.PI },
    { code: 'S-03', title: 'POWER STATION · SITE B', sub: 'TURBINE HALL · LVL 00', accent: '#ff9f43', x: -17.32, y: 3.1, z: -6.5, w: 3.8, h: 0.78, rotY: Math.PI / 2 },
    { code: 'S-04', title: 'OBSERVATION DECK', sub: 'EAST OVERLOOK · LVL +01', accent: '#6ce0f5', x: 26.5, y: 5.7, z: 12.88, w: 3.4, h: 0.68, rotY: 0 },
    { code: 'S-05', title: 'SKYBRIDGE', sub: 'CONNECTOR A-B · LVL +01', accent: '#6ce0f5', x: 0, y: 6.92, z: 8.08, w: 3.6, h: 0.65, rotY: 0 },
    { code: 'S-06', title: 'COMMS TOWER', sub: 'RELAY ARRAY · LVL 00', accent: '#ff9f43', x: 29.5, y: 2.1, z: -8.32, w: 3.2, h: 0.65, rotY: 0 },
    { code: 'S-07', title: 'MAINTENANCE LEVEL', sub: 'SERVICE SUB-LEVEL · LVL -01', accent: '#ff8a3d', x: 1.5, y: -1.1, z: -13.92, w: 4.2, h: 0.78, rotY: 0 }
  ]
  for (const cfg of signs) alpineSignPanel(scene, cfg)

  // Objective subtle floor stencil markers for Site A (Command L2) & Site B (Power L1)
  for (const site of alpine.sites) {
    const ringMat = new T.MeshBasicMaterial({
      color: site.id === 'A' ? '#6ce0f5' : '#ffad4d',
      transparent: true,
      opacity: 0.45,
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
  // 6. CABLEWAY INFRASTRUCTURE, ANIMATED BULLWHEELS, VENT FANS, COMMS TOWER & ICICLES
  // ============================================================================
  buildCablewayInfrastructure(staticArch)
  const commsDish = buildCommsTower(staticArch, animGroup, beacons)

  // Animated giant overhead Cable Station drive bullwheels (spin while cable cars move!)
  const bullwheels = []
  const wheelMat = new T.MeshStandardMaterial({ color: '#d89032', roughness: 0.44, metalness: 0.52 })
  const hubMat = new T.MeshStandardMaterial({ color: '#273139', roughness: 0.36, metalness: 0.75 })
  for (const bay of CABLE_BAYS) {
    const bw = group(animGroup, bay.x, ALPINE_Y_HIGH + 5.74, 24.4)
    const rim = new T.Mesh(new T.TorusGeometry(1.75, 0.16, 10, 24), wheelMat)
    rim.rotation.x = Math.PI / 2
    bw.add(rim)
    cylinder(bw, 0, 0, 0, 0.72, 0.5, hubMat, 1, 12)
    for (let k = 0; k < 6; k++) {
      const spoke = new T.Mesh(new T.BoxGeometry(3.4, 0.12, 0.14), hubMat)
      spoke.rotation.y = (k * Math.PI) / 6
      bw.add(spoke)
    }
    bullwheels.push(bw)
  }

  // Slowly rotating rooftop & facility HVAC ventilation units
  fans.push(alpineVentUnit(staticArch, animGroup, -12, 8.7, -25, 1.15, 0))
  fans.push(alpineVentUnit(staticArch, animGroup, 12, 8.7, -25, 1.15, 0))
  fans.push(alpineVentUnit(staticArch, animGroup, -26, 8.1, -6, 1.2, Math.PI / 2))
  fans.push(alpineVentUnit(staticArch, animGroup, -8, -3.55, 6, 0.85, Math.PI / 2)) // Maintenance vent

  // Warm industrial floodlights & interior bulkhead glow fixtures (cold-vs-warm contrast!)
  const floodSpots = [
    [-12, 10.35, 22, 0, 2.8, '#ffab4c'],
    [12, 10.35, 22, 0, 2.8, '#ffab4c'],
    [0, 10.35, 29, 0, 3.0, '#ffba66'],
    [-8, 6.7, -11.5, 0, 2.4, '#ffaa4f'],
    [8, 6.7, -11.5, 0, 2.4, '#ffaa4f'],
    [22, 6.4, 15, 0, 2.5, '#ffab4c'],
    [32, 6.4, 6, 0, 2.5, '#ffab4c'],
    [-26, 6.8, -4, 0, 3.0, '#ff9836'],
    [-26, 6.8, 5, 0, 2.6, '#ff9836'],
    [0, 7.8, -22, 0, 2.8, '#cdefff'],
    [0, -0.5, -2, 0, 2.6, '#ff8d36'],
    [-18, -0.5, 0, 0, 2.2, '#ff8d36'],
    [18, -0.5, -2, 0, 2.2, '#ff8d36']
  ]
  for (const [fx, fy, fz, ry, sz, col] of floodSpots) {
    alpineFloodlight(staticArch, glowGroup, fx, fy, fz, ry, sz, col)
  }

  // Strategic low-cost warm industrial PointLights (no shadows -> fast 60 FPS!)
  point(scene, '#ffaa50', 18, 28, 0, 8.3, 26) // Cable Station warm terminal
  point(scene, '#d8efff', 16, 28, 0, 7.6, -22) // Command Center L2 crisp clinical ops light
  point(scene, '#ffa04c', 14, 24, 0, 3.2, -22) // Command Center L1 warm server hall
  point(scene, '#ff9032', 22, 26, -26, 5.4, -2) // Power Station warm industrial glow
  point(scene, '#ff8730', 18, 26, 0, -0.9, -2) // Maintenance Workshop amber emergency glow
  point(scene, '#ffac52', 16, 26, 25, 6.8, 10) // Observation Deck warm exterior contrast

  // Instanced icicle clusters hanging under Skybridge, Cable Station eaves & Observation Deck (1 draw call!)
  alpineIcicleClusters(scene, [
    [-17, 17, 3.65, 8.0, 8.0, 28],
    [-17, -3.5, 3.65, 2.0, 2.0, 12],
    [3.5, 17, 3.65, 2.0, 2.0, 12],
    [-18, 18, 8.2, -11.7, -11.7, 22],
    [18.5, 33.5, 3.65, 2.0, 2.0, 14]
  ])

  // Bake all static architecture into minimal batched PBR draw calls!
  bake(staticArch, true)
  staticArch.traverse((o) => {
    if (!o.isMesh) return
    o.castShadow = true
    o.receiveShadow = true
    if (['matte', 'metal'].includes(o.material.userData.batch)) {
      o.material = alpineArchitecturalPBR(o.material, { snowCap: true, localSpace: false })
    }
  })

  // ============================================================================
  // 7. TWIN INDUSTRIAL CABLE CARS (K-01 & K-02) + GPU SNOWFALL + C4 VFX
  // ============================================================================
  const carWest = alpineCableCar(scene, 'K-01', '#e69635')
  const carEast = alpineCableCar(scene, 'K-02', '#4da8c4')
  const cars = [carWest, carEast]
  const snowfall = createSnowfall(scene, 1800)
  snowfall.points.renderOrder = 5
  const bombVfx = buildAlpineBombVisuals(scene)
  let blastStart = -1
  let blastRound = -1

  // ============================================================================
  // 8. PER-FRAME DETERMINISTIC UPDATE + QUALITY CONTROLLER
  // ============================================================================
  const update = (match, now, time, _veh, camPos = null) => {
    // 1. Twin Cable Cars trajectory, cabin sway & pneumatic doors
    const car = cableCarState(match, now)
    for (let i = 0; i < cars.length; i++) {
      const bay = CABLE_BAYS[i]
      cars[i].setState({
        x: bay.x,
        y: car.y,
        z: car.z,
        doorOpen: car.doorOpen,
        sway: car.sway * (i === 0 ? 1 : -0.92)
      })
    }

    // 2. Spinning Cable Station bullwheels (wrapped cleanly modulo 2*PI so float precision stays rock solid)
    const wheelRate = car.docked ? 0.14 : 1.65 + car.speed * 0.18
    const twoPi = Math.PI * 2
    for (let i = 0; i < bullwheels.length; i++) {
      bullwheels[i].rotation.y = (bullwheels[i].rotation.y + wheelRate * 0.016 * (i === 0 ? 1 : -1)) % twoPi
    }

    // 3. Slowly rotating HVAC ventilation fans & Comms Tower radar dish
    for (let i = 0; i < fans.length; i++) {
      fans[i].rotation.z = time * (1.85 + (i % 3) * 0.45)
    }
    commsDish.rotation.y = Math.sin(time * 0.24) * 1.15 + 0.35

    // 4. Blinking aviation & generator warning beacons
    for (const b of beacons) {
      const pulse = Math.pow(0.5 + 0.5 * Math.sin(time * b.speed + b.phase), 3.0)
      b.mat.color.copy(b.color).multiplyScalar(0.35 + 2.4 * pulse)
    }

    // 5. Drifting valley fog & GPU snowfall centered on camera
    valleyFogHigh.update(time)
    valleyFogLow.update(time * 0.72 + 12)
    snowfall.update(time, camPos)

    // 6. C4 Bomb visual & detonation shockwave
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
    snowfall.setQuality(level)
    valleyFogHigh.mesh.visible = level !== 'low'
    valleyFogLow.mesh.visible = true
    const shadowSize = level === 'low' ? 1024 : level === 'high' ? 2048 : 1536
    if (sun.shadow.mapSize.x !== shadowSize) {
      sun.shadow.mapSize.set(shadowSize, shadowSize)
      sun.shadow.map?.dispose()
      sun.shadow.map = null
    }
  }

  return update
}
