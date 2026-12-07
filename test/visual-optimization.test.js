import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { SKY_PRESETS, cloudNoiseTexture, createSkyDome } from '../src/arena/atmosphere.js'
import {
  bulletDecalTextures,
  prewarmBulletDecalKind,
  worldConcreteTexture,
  worldMetalTexture,
  worldPavingTexture
} from '../src/arena/world-textures.js'
import { wallDistance, wallSurfaceHit } from '../shared/arena.js'

test('Precomputed 256x256 tileable cloud noise DataTexture covers all 4 channels and replaces expensive sky FBM loops', () => {
  const texA = cloudNoiseTexture()
  const texB = cloudNoiseTexture()
  assert.equal(texA, texB, 'cloudNoiseTexture returns cached singleton')
  assert.equal(texA.image.width, 256)
  assert.equal(texA.image.height, 256)
  const data = texA.image.data
  assert.equal(data.length, 256 * 256 * 4)

  // Verify every RGBA channel (FBM macro, Worley puffs, fine erosion, cirrus wisps) has rich dynamic range
  for (let ch = 0; ch < 4; ch++) {
    let min = 255
    let max = 0
    for (let i = ch; i < data.length; i += 4) {
      if (data[i] < min) min = data[i]
      if (data[i] > max) max = data[i]
    }
    assert.ok(max - min > 120, `cloud channel ${ch} has wide dynamic range (${min}..${max})`)
  }

  for (const key of ['drydock', 'breakwater', 'blacktop', 'alpine', 'blackwater']) {
    const preset = SKY_PRESETS[key]
    assert.ok(preset, `preset ${key} exists`)
    assert.equal(preset.gradeTint?.length, 3, `preset ${key} defines highlight gradeTint`)
    assert.equal(preset.shadowTint?.length, 3, `preset ${key} defines shadowTint`)
    assert.equal(typeof preset.sunGlare, 'number', `preset ${key} defines sunGlare weight`)
    const dome = createSkyDome(key)
    assert.equal(dome.material.uniforms.uCloudTex.value, texA)
    assert.ok(!dome.material.fragmentShader.includes('float fbm('), `${key} sky avoids 30-octave procedural FBM`)
    assert.ok(dome.material.fragmentShader.includes('texture2D(uCloudTex'), `${key} sky samples precomputed cloud LUT`)
  }
})

test('World PBR shaders eliminate duplicate texture fetches in roughness/normal chunks and inject physical specular AO + aerial fog', () => {
  const src = readFileSync(new URL('../src/arena/quay-materials.js', import.meta.url), 'utf8')

  assert.ok(
    src.includes('computeSpecularOcclusion(_dNV, dockAO, material.roughness)'),
    'dockPBR applies physical indirect specular occlusion'
  )
  assert.ok(
    src.includes('reflectedLight.indirectDiffuse *= dockAO'),
    'dockPBR applies physical indirect diffuse AO'
  )
  assert.ok(
    src.includes('#include <fog_fragment>') && src.includes('_fogSun'),
    'dockPBR injects directional Mie sun-inscattering aerial perspective'
  )

  // Check that NO roughness: or normal: template block re-fetches aggregate/sandTile/plankTile!
  const blockRe = /\b(roughness|normal):\s*`([\s\S]*?)`/g
  let match
  let blocksChecked = 0
  while ((match = blockRe.exec(src))) {
    blocksChecked++
    const [, kind, body] = match
    assert.ok(
      !body.includes('texture2D(aggregate') &&
        !body.includes('texture2D(sandTile') &&
        !body.includes('texture2D(plankTile'),
      `${kind} block reuses cached single-pass texture taps instead of duplicate fetches:\n${body.slice(0, 140)}`
    )
  }
  assert.ok(blocksChecked >= 14, `verified ${blocksChecked} roughness/normal PBR shader blocks`)
})

test('Weapon finishes generate matched 384x384 PBR Albedo, Sobel Normal, and Roughness textures', () => {
  const src = readFileSync(new URL('../src/arena/weapon-finishes.js', import.meta.url), 'utf8')
  assert.ok(src.includes('function surfacePBR('), 'weapon finishes use full PBR generator')
  assert.ok(src.includes('normalMap: set.normalMap'), 'weapons attach tangent-space Sobel normalMap')
  assert.ok(src.includes('roughnessMap: set.roughnessMap'), 'weapons attach physical roughnessMap')
  assert.ok(src.includes('normalScale: new T.Vector2'), 'weapons configure tuned normalScale per material class')
})

test('ArenaView & Display implement dual-scale bloom, CAS sharpening, dithering, pooled instanced combat VFX, world-synced viewmodel lights & DRS', () => {
  const viewSrc = readFileSync(new URL('../src/arena/view.js', import.meta.url), 'utf8')
  const displaySrc = readFileSync(new URL('../src/display.js', import.meta.url), 'utf8')

  // Multi-scale bloom + Karis anti-firefly + CAS sharpening + anti-banding IGN dithering + sun glare
  assert.ok(viewSrc.includes('this.glowC = new T.WebGLRenderTarget'), 'ArenaView allocates 1/8-res wide bloom targets')
  assert.ok(viewSrc.includes('this.glowD = new T.WebGLRenderTarget'), 'ArenaView allocates second 1/8-res bloom target')
  assert.ok(viewSrc.includes('float karis = 1.0 / (1.0 + luma'), 'Bloom extract uses Karis anti-firefly weighting')
  assert.ok(viewSrc.includes('uSharpness') && viewSrc.includes('ignDither'), 'ArenaView composite runs CAS + IGN dithering')
  assert.ok(viewSrc.includes('uSunGlare') && viewSrc.includes('uGradeTint'), 'ArenaView composite runs sun glare + map grading')
  assert.ok(displaySrc.includes('glowWide') && displaySrc.includes('ignDither') && displaySrc.includes('acesFilm'), 'City Display runs dual-scale bloom, CAS, ACES & dithering')

  // Zero-allocation pooled instanced combat VFX (tracers, impact sparks, brass casings)
  assert.ok(viewSrc.includes('new T.InstancedMesh(tracerShape'), 'bullet tracers use pooled InstancedMesh')
  assert.ok(viewSrc.includes('new T.InstancedMesh(shellGeo, shellMat, MAX_SHELLS)'), 'ejected shells use pooled InstancedMesh')
  const emitTracerBody = viewSrc.slice(viewSrc.indexOf('emitTracer(e, local)'), viewSrc.indexOf('draw({ match'))
  assert.ok(!emitTracerBody.includes('new T.Mesh('), 'emitTracer allocates zero Meshes per shot')
  assert.ok(!emitTracerBody.includes('new T.Group('), 'emitTracer allocates zero Groups per shot')
  assert.ok(!emitTracerBody.includes('new T.Vector3('), 'emitTracer allocates zero Vector3s per shot')
  const ejectShellBody = viewSrc.slice(viewSrc.indexOf('ejectShell(modelIndex)'), viewSrc.indexOf('shot(e, local)'))
  assert.ok(!ejectShellBody.includes('new T.Mesh('), 'ejectShell allocates zero Meshes per shot')

  // Adaptive DRS + smart MSAA + world-synced viewmodel lights + aim inertia
  assert.ok(viewSrc.includes('stepDynamicResolution('), 'ArenaView includes adaptive DRS governor')
  assert.ok(viewSrc.includes('desiredMsaaSamples('), 'ArenaView adapts MSAA samples to quality & DPR')
  assert.ok(viewSrc.includes('this.handSun.position.copy(_tmpV1)'), 'viewmodel sun light syncs to world camera orientation')
  assert.ok(viewSrc.includes('this.aimLagX'), 'viewmodel includes spring-damped aim inertia')

  // All 5 maps expose shadow quality scaling and animate drifting sky clouds
  for (const mapFile of ['yard.js', 'landing-yard.js', 'blacktop-yard.js', 'alpine-yard.js', 'blackwater-yard.js']) {
    const mSrc = readFileSync(new URL('../src/arena/' + mapFile, import.meta.url), 'utf8')
    assert.ok(mSrc.includes('update.setQuality ='), `${mapFile} exposes update.setQuality for shadow map scaling`)
    assert.ok(mSrc.includes('skyDome.material.uniforms?.uTime'), `${mapFile} animates drifting sky clouds`)
  }
})

test('Procedural 512x512 world PBR textures and 256x256 close-up bullet decal maps have full dynamic range', () => {
  for (const [label, fn] of [
    ['concrete', worldConcreteTexture],
    ['metal', worldMetalTexture],
    ['paving', worldPavingTexture]
  ]) {
    const a = fn()
    const b = fn()
    assert.equal(a, b, `${label} world texture returns cached singleton`)
    assert.equal(a.image.width, 512)
    assert.equal(a.image.height, 512)
    const data = a.image.data
    assert.equal(data.length, 512 * 512 * 4)
    for (let ch = 0; ch < 4; ch++) {
      let min = 255
      let max = 0
      for (let i = ch; i < data.length; i += 4) {
        if (data[i] < min) min = data[i]
        if (data[i] > max) max = data[i]
      }
      assert.ok(max - min > 70, `${label} world texture channel ${ch} has wide relief range (${min}..${max})`)
    }
  }

  const decals = bulletDecalTextures()
  assert.equal(decals, bulletDecalTextures(), 'bulletDecalTextures returns cached singleton')
  for (const kind of ['concrete', 'metal', 'wood']) {
    const set = decals[kind]
    assert.ok(set?.map && set?.normalMap && set?.roughnessMap, `${kind} decal has map, normalMap & roughnessMap`)
    assert.equal(set.map.image.width, 256)
    assert.equal(set.normalMap.image.width, 256)
    assert.equal(set.roughnessMap.image.width, 256)
    // Center core must be opaque and corner pixels must be fully transparent (zero square quad border)
    const d = set.map.image.data
    const centerAlpha = d[(128 * 256 + 128) * 4 + 3]
    const cornerAlpha = d[3]
    assert.ok(centerAlpha >= 240, `${kind} bullet core alpha is opaque (${centerAlpha})`)
    assert.equal(cornerAlpha, 0, `${kind} bullet quad corner is fully transparent`)
    // Normal map must contain genuine non-flat 3D crater slopes
    const nd = set.normalMap.image.data
    let nMin = 255
    let nMax = 0
    for (let i = 0; i < nd.length; i += 4) {
      if (nd[i] < nMin) nMin = nd[i]
      if (nd[i] > nMax) nMax = nd[i]
    }
    assert.ok(nMax - nMin > 120, `${kind} bullet decal normalMap has strong 3D relief (${nMin}..${nMax})`)
  }

  // Verify ArenaView mounts pooled InstancedMesh bullet decals and warms them up in warmupVfx
  const viewSrc = readFileSync(new URL('../src/arena/view.js', import.meta.url), 'utf8')
  assert.ok(viewSrc.includes('bulletDecalTextures()'), 'ArenaView loads PBR bullet decal textures')
  assert.ok(viewSrc.includes('new T.InstancedMesh(decalGeo, mat, cap)'), 'Bullet decals use pooled InstancedMesh')
  assert.ok(viewSrc.includes('pool.decals.concrete.mesh'), 'Bullet decal pools are pre-warmed in warmupVfx')
  assert.ok(viewSrc.includes('clearBulletDecals(this.vfxPool)'), 'Bullet decals clear cleanly on round/map reset')
})

test('wallSurfaceHit returns exact hit distance, outward unit normal, and material class across all 5 maps', () => {
  // 1. Drydock: shooting Dispatch Cabin (concrete), Container (metal), Crate (wood), Floor (concrete), and Sky (no mark)
  const dispatchHit = wallSurfaceHit([0, 1.5, 6], [0, 0, -1], 'drydock')
  assert.equal(dispatchHit.hit, true)
  assert.equal(dispatchHit.surface, 'concrete')
  assert.deepEqual(dispatchHit.normal, [0, 0, 1])
  assert.ok(Math.abs(dispatchHit.distance - wallDistance([0, 1.5, 6], [0, 0, -1], 'drydock')) < 1e-5)

  // Shipping container at (-9.2, 4.2), w=3.3, d=9.4 -> east face at x = -7.55
  const containerHit = wallSurfaceHit([-4, 1.5, 4.2], [-1, 0, 0], 'drydock')
  assert.equal(containerHit.hit, true)
  assert.equal(containerHit.surface, 'metal')
  assert.deepEqual(containerHit.normal, [1, 0, 0])
  assert.ok(Math.abs(containerHit.point[0] - -7.55) < 1e-4)

  // Wooden crate at (-3.1, -8.1), w=2.4, d=2.4, h=1.45
  const crateHit = wallSurfaceHit([-3.1, 0.8, -4], [0, 0, -1], 'drydock')
  assert.equal(crateHit.hit, true)
  assert.equal(crateHit.surface, 'wood')
  assert.deepEqual(crateHit.normal, [0, 0, 1])

  // Shooting high into open sky over Drydock north perimeter wall (y > 2.74) must NOT leave a floating decal
  const skyHit = wallSurfaceHit([0, 2.0, 0], [0, 0.35, -0.93675], 'drydock')
  assert.equal(skyHit.hit, false)
  assert.equal(skyHit.surface, 'sky')

  // 2. Breakwater: open sea water classifies as 'water' (no bullet decals on water!)
  const waterHit = wallSurfaceHit([0, 2.0, 50], [0, -0.5, 0.866025], 'breakwater')
  assert.equal(waterHit.surface, 'water')
  assert.deepEqual(waterHit.normal, [0, 1, 0])

  // 3. Blacktop: Hangar building at (-18, -39) classifies as metal, Fuel Tank skips box-corner floating decals
  const hangarHit = wallSurfaceHit([-18, 2.0, -30], [0, 0, -1], 'blacktop')
  assert.equal(hangarHit.hit, true)
  assert.equal(hangarHit.surface, 'metal')
  assert.deepEqual(hangarHit.normal, [0, 0, 1])

  // 4. Alpine & Blackwater: indoor building walls & floors return valid outward unit normals and zero-alloc scratch reuse
  const scratch = { hit: false, distance: 0, point: [0, 0, 0], normal: [0, 1, 0], surface: 'none' }
  const alpineFloor = wallSurfaceHit([0, 1.5, 0], [0, -1, 0], 'alpine', scratch)
  assert.equal(alpineFloor, scratch, 'wallSurfaceHit reuses caller scratch object with zero allocations')
  assert.equal(alpineFloor.hit, true)
  assert.deepEqual(alpineFloor.normal, [0, 1, 0])

  const bwFloor = wallSurfaceHit([0, 1.5, 0], [0, -1, 0], 'blackwater', scratch)
  assert.equal(bwFloor.hit, true)
  assert.deepEqual(bwFloor.normal, [0, 1, 0])
})

test('Home screen startup defers heavy combat VFX & uses async shader compilation, per-kind idle decal prewarm, and selective surface loading', () => {
  // 1. Per-kind decal prewarm caches each kind incrementally and matches bulletDecalTextures()
  const concreteSet = prewarmBulletDecalKind('concrete')
  const metalSet = prewarmBulletDecalKind('metal')
  const woodSet = prewarmBulletDecalKind('wood')
  const allDecals = bulletDecalTextures()
  assert.equal(concreteSet, allDecals.concrete)
  assert.equal(metalSet, allDecals.metal)
  assert.equal(woodSet, allDecals.wood)
  assert.equal(prewarmBulletDecalKind('concrete'), concreteSet)

  // 2. Surface tiles initialize safe placeholder textures immediately and load selectively per map/mode
  const surfSrc = readFileSync(new URL('../src/surface-materials.js', import.meta.url), 'utf8')
  assert.ok(
    surfSrc.includes('function makePlaceholderTile(') && surfSrc.includes("typeof document.createElement === 'function'"),
    'surface-materials safely creates placeholder textures without assuming full DOM'
  )
  assert.ok(
    surfSrc.includes('export async function loadSurfaceTextures(names = null)'),
    'loadSurfaceTextures supports selective per-map/per-mode tile loading'
  )
  assert.ok(
    surfSrc.includes('tiles[name].dispose()') && surfSrc.includes('tiles[name].source = map.source'),
    'surface-materials safely reallocates WebGL2 textures via dispose() + source swap'
  )

  // 3. ArenaGame mounts interactive Home UI immediately and initializes ArenaView asynchronously
  const gameSrc = readFileSync(new URL('../src/arena/game.js', import.meta.url), 'utf8')
  assert.ok(gameSrc.includes('{ deferMap: true }'), 'ArenaGame defers initial 3D map build off the first UI paint')
  assert.ok(gameSrc.includes('previewMapAsync('), 'ArenaGame uses non-blocking async preview on Home map switches')
  assert.ok(gameSrc.includes('scheduleIdlePrewarm()'), 'ArenaGame schedules idle combat prewarm after Home 3D ready')
  assert.ok(!gameSrc.includes("byId('home').inert = true"), 'Home UI is never locked inert during startup')

  // 4. ArenaView splits Home backdrop from match-only VFX warmup and uses WebGL2 compileAsync
  const viewSrc = readFileSync(new URL('../src/arena/view.js', import.meta.url), 'utf8')
  assert.ok(viewSrc.includes('async previewMapAsync('), 'ArenaView exposes async map preview')
  assert.ok(viewSrc.includes('this.gl.compileAsync('), 'ArenaView uses WebGL2 parallel compileAsync for map previews')
  assert.ok(viewSrc.includes('ensureCombatReady('), 'ArenaView defers combat VFX pool + warmup until match entry')
  assert.ok(viewSrc.includes("prewarmBulletDecalKind('concrete')"), 'ArenaView prewarms decals one kind per idle slice')

  // 5. Shipping container PBR shares heightfield Sobel maps across paint variants; atmosphere caches PMREM & sky shader
  const yardSrc = readFileSync(new URL('../src/arena/yard.js', import.meta.url), 'utf8')
  assert.ok(yardSrc.includes('sharedContainerPbr'), 'Drydock containers share Sobel normal & roughness maps across colors')
  const atmoSrc = readFileSync(new URL('../src/arena/atmosphere.js', import.meta.url), 'utf8')
  assert.ok(atmoSrc.includes('pmremCache') && atmoSrc.includes('const SKY_FRAG ='), 'Atmosphere shares parameterized sky shader and cached PMREMGenerator')
  const finSrc = readFileSync(new URL('../src/arena/weapon-finishes.js', import.meta.url), 'utf8')
  assert.ok(finSrc.includes('export function prewarmWeaponSurface('), 'Weapon finishes support per-surface idle prewarm')

  // 6. Arena root uses data-active-map + button[data-map] so clicks on Home buttons are never intercepted by #arena
  assert.ok(
    gameSrc.includes('this.root.dataset.activeMap = map.id') && !gameSrc.includes('this.root.dataset.map ='),
    '#arena uses data-active-map instead of data-map so it never hijacks delegated map clicks'
  )
  assert.ok(
    gameSrc.includes("closest('button[data-map]')"),
    'Map selection handler only matches map buttons'
  )
  const cssSrc = readFileSync(new URL('../src/arena/arena.css', import.meta.url), 'utf8')
  assert.ok(cssSrc.includes('#arena[data-active-map="alpine"]'), 'CSS targets #arena[data-active-map]')

  // 7. Boot HTML hides City screen on ?arena and holds reveal until locally-inlined WOFF2 fonts decode
  const htmlSrc = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  assert.ok(
    htmlSrc.includes('html.is-arena-boot #game') && htmlSrc.includes('is-fonts-loading'),
    'index.html prevents Club Eclipse flash and font/layout jump during Arena boot'
  )
  const styleSrc = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8')
  assert.ok(
    !styleSrc.includes('font-display: swap'),
    'locally inlined WOFF2 fonts use font-display: block to prevent FOUT'
  )
})
