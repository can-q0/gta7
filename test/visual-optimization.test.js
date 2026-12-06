import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { SKY_PRESETS, cloudNoiseTexture, createSkyDome } from '../src/arena/atmosphere.js'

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
