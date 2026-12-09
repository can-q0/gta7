import * as T from 'three'
import { ball, bake, blobTexture, box, cylinder, flare, group, neon, rod } from '../geometry.js'
import { angleDelta } from '../random.js'
import {
  arenaMap,
  equipped,
  heatAt,
  isAirborne,
  eyeHeight,
  stanceScale,
  spawnLanes,
  spawnHeading,
  guns,
  GRENADES,
  KNIFE_GUN_INDEX,
  KNIFE_SLOT,
  knifeById,
  sanitizeKnife,
  flashIntensity,
  insideSmokeAmount,
  smokeOpacityAt,
  smokeRadiusAt,
  wallDistance,
  wallSurfaceHit
} from '../../shared/arena.js'
import {
  BOAT_DRIVER_SEAT,
  landing,
  boatZ,
  boatState,
  boatLocal,
  boatWorld,
  boatThrottle,
  tower,
  onTowerDeck,
  seaTime,
  boatPose,
  swimLean,
  landRects
} from '../../shared/breakwater.js'
import {
  blacktop,
  HELI_PILOT_SEAT,
  HELI_CABIN_SEATS,
  heliWorld
} from '../../shared/blacktop.js'
import {
  alpine,
  CABLE_BAYS,
  alpineFloorAt,
  cableCarState
} from '../../shared/alpine.js'
import {
  blackwater,
  APC_VEHICLES,
  BLACKWATER_APC_FLOOR_Y,
  apcConvoyState,
  apcWorldPoint,
  blackwaterFloorAt,
  forestRoadX
} from '../../shared/blackwater.js'
import { buildLanding } from './landing-yard.js'
import { buildBlacktop } from './blacktop-yard.js'
import { buildAlpine } from './alpine-yard.js'
import { buildBlackwater } from './blackwater-yard.js'
import { buildYard } from './yard.js'
import { grenadeModel, weapon, weaponPose } from './weapon-models.js'
import { knifeModel, setKnifeEnvMap } from './knife-models.js'
import {
  KNIFE_DRAW_DUR,
  KNIFE_HEAVY_DUR,
  KNIFE_INSPECT_DUR,
  KNIFE_SLASH_DUR,
  createKnifeMotionState,
  evalKnifeDraw,
  evalKnifeInspect,
  evalKnifeSwing,
  nextKnifeComboStep,
  registerKnifeHitImpact,
  resetKnifeMotionState,
  stepKnifeSprings
} from './knife-motion.js'
import {
  GUN_DRAW_DUR,
  GUN_INSPECT_DUR,
  createGunMotionState,
  evalCarbineInspect,
  evalCarbineReload,
  evalGunDraw,
  resetGunMotionState,
  stepGunSprings,
  triggerGunKick
} from './gun-motion.js'
import { buildAvatarBombProp, buildBombViewModel } from './bomb-models.js'
import { applyRankFinish, prewarmWeaponSurface, setWeaponEnvMap, weaponFinishes } from './weapon-finishes.js'
import { MarketStudio } from './market-studio.js'
import { SKY_PRESETS, SUN_DIR, arenaEnvMap } from './atmosphere.js'
import { bulletDecalTextures, prewarmBulletDecalKind } from './world-textures.js'
import { loadSurfaceTextures } from '../surface-materials.js'

export const colors = ['#ffab68', '#75d9cd']
const tracerShape = new T.CylinderGeometry(0.38, 1, 1, 6)
const sparkShape = new T.OctahedronGeometry(0.036)
const shellGeo = new T.CylinderGeometry(0.0044, 0.0048, 0.022, 8)
const shellMat = new T.MeshStandardMaterial({
  color: '#e0bd62',
  metalness: 0.92,
  roughness: 0.18,
  envMapIntensity: 1.55
})

// Pre-allocated curved luminous slash ribbon (1 mesh, 0 runtime allocations)
function createKnifeSlashTrail() {
  const segs = 18
  const positions = []
  const colors = []
  const indices = []
  const rInner = 0.21
  const rOuter = 0.305
  for (let i = 0; i <= segs; i++) {
    const t = i / segs
    const ang = -1.08 + t * 2.16
    const widthEnv = Math.sin(t * Math.PI)
    const r0 = rInner + (1 - widthEnv) * 0.045
    const r1 = rOuter - (1 - widthEnv) * 0.02
    const c = Math.cos(ang)
    const s = Math.sin(ang)
    const zCurve = -Math.sin(t * Math.PI) * 0.045
    positions.push(c * r0, s * r0 * 0.55, zCurve)
    positions.push(c * r1, s * r1 * 0.55, zCurve - 0.012)
    // Bright hot tip fading smoothly toward trailing tail
    const intensity = Math.pow(widthEnv, 0.72) * (0.28 + 0.72 * t)
    colors.push(intensity * 0.55, intensity * 0.55, intensity * 0.55)
    colors.push(intensity, intensity, intensity)
    if (i < segs) {
      const a = i * 2
      const b = a + 1
      const d = a + 2
      const e = a + 3
      indices.push(a, b, d, b, e, d)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setIndex(indices)
  const mat = new T.MeshBasicMaterial({
    color: '#ffffff',
    vertexColors: true,
    transparent: true,
    opacity: 0,
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide
  })
  const mesh = new T.Mesh(geo, mat)
  mesh.frustumCulled = false
  mesh.visible = false
  return mesh
}
const up = new T.Vector3(0, 1, 0)
const _tmpV1 = new T.Vector3()
const _tmpV2 = new T.Vector3()
const _tmpV3 = new T.Vector3()
const _tmpV4 = new T.Vector3()
const _tmpM4 = new T.Matrix4()
const _tmpQ = new T.Quaternion()
const _tmpQ2 = new T.Quaternion()
const _zeroMat = new T.Matrix4().makeScale(0, 0, 0)
const _activeNadesSet = new Set()
const _activeSmokesSet = new Set()
const _tracerColorA = new T.Color('#ff9d47')
const _tracerColorB = new T.Color('#ffc578')
const _sparkHitColor = new T.Color('#ff8d5c')
const _sparkWallColor = new T.Color('#ffe09e')
const _sparkMetalColor = new T.Color('#fff2c4')
const _sparkWoodColor = new T.Color('#e0b376')
const _forwardZ = new T.Vector3(0, 0, 1)
const _decalOrigin = [0, 0, 0]
const _decalDir = [0, 0, 0]
const _decalHitScratch = { hit: false, distance: 0, point: [0, 0, 0], normal: [0, 1, 0], surface: 'none' }
const decalGeo = new T.PlaneGeometry(1, 1)
const MAX_DECALS_CONCRETE = 96
const MAX_DECALS_METAL = 64
const MAX_DECALS_WOOD = 32
const MAX_TRACERS = 32
const SPARKS_PER_SHOT = 6
const MAX_IMPACT_SPARKS = MAX_TRACERS * SPARKS_PER_SHOT
const MAX_SHELLS = 14
const additive = (color, opacity = 1, power = 1) =>
  new T.MeshBasicMaterial({
    color: new T.Color(color).multiplyScalar(power),
    opacity,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending
  })

let cachedSmokeTex = null
// Procedural ultra-dense opaque cumulus smoke puff texture (solid core + heavy billowing multi-lobe ridges)
function smokeCloudTexture() {
  if (cachedSmokeTex) return cachedSmokeTex
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const c = canvas.getContext('2d')
  const lobes = [
    [0.5, 0.52, 0.42, 1.0],
    [0.32, 0.48, 0.28, 1.0],
    [0.68, 0.48, 0.28, 1.0],
    [0.42, 0.32, 0.27, 1.0],
    [0.6, 0.33, 0.26, 1.0],
    [0.38, 0.66, 0.27, 1.0],
    [0.62, 0.65, 0.27, 1.0],
    [0.24, 0.56, 0.2, 0.98],
    [0.76, 0.56, 0.2, 0.98],
    [0.5, 0.48, 0.35, 1.0]
  ]
  for (const [fx, fy, fr, alpha] of lobes) {
    const x = fx * size
    const y = fy * size
    const r = fr * size
    const shade = fy < 0.42 ? 236 : fy > 0.58 ? 148 : 196
    const g = c.createRadialGradient(x, y - r * 0.16, r * 0.12, x, y, r)
    g.addColorStop(0, `rgba(${shade},${shade + 4},${shade + 6},${alpha})`)
    g.addColorStop(0.66, `rgba(${shade - 10},${shade - 6},${shade - 3},${alpha})`)
    g.addColorStop(0.84, `rgba(${shade - 24},${shade - 18},${shade - 14},${alpha * 0.92})`)
    g.addColorStop(0.95, `rgba(${shade - 34},${shade - 28},${shade - 24},${alpha * 0.36})`)
    g.addColorStop(1, `rgba(${shade - 40},${shade - 34},${shade - 30},0)`)
    c.fillStyle = g
    c.beginPath()
    c.arc(x, y, r, 0, Math.PI * 2)
    c.fill()
  }
  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  tex.generateMipmaps = false
  tex.minFilter = T.LinearFilter
  tex.magFilter = T.LinearFilter
  cachedSmokeTex = tex
  return tex
}
function buildSmokeCoreGeo() {
  const geo = new T.IcosahedronGeometry(1, 2)
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i)
    const bump =
      1 +
      0.14 * Math.sin(x * 3.7 + y * 2.9) * Math.cos(z * 3.4) +
      0.09 * Math.cos(y * 5.2 - z * 4.1) +
      0.06 * Math.sin(x * 6.3 + z * 5.7)
    pos.setXYZ(i, x * bump, y * bump, z * bump)
  }
  geo.computeVertexNormals()
  return geo
}
const smokeCoreGeo = buildSmokeCoreGeo()
const fragCoreGeo = new T.SphereGeometry(1, 10, 8)
const fragLobeGeo = new T.IcosahedronGeometry(0.8, 1)
const fragWaveGeo = new T.RingGeometry(0.76, 1.0, 24)
const flashCoreGeo = new T.SphereGeometry(0.9, 10, 8)
const sparkDummy = new T.Object3D()

function createVfxPool(scene) {
  const smokeTex = smokeCloudTexture()
  const blobTex = blobTexture()

  // 4 pre-allocated reusable Frag Blast rigs (7 draw calls peak -> 1 draw call; 1 InstancedMesh for all 14 sparks!)
  // Permanently mounted in scene & never disposed so Three.js / ANGLE-Metal NEVER delete & recompile shader PSOs.
  const frags = []
  for (let s = 0; s < 4; s++) {
    const root = group(scene)
    root.visible = false

    const coreMat = new T.MeshBasicMaterial({
      color: new T.Color('#fff4d0').multiplyScalar(2.6),
      transparent: true,
      opacity: 0,
      depthWrite: false
    })
    const core = new T.Mesh(fragCoreGeo, coreMat)
    core.frustumCulled = false
    root.add(core)

    const lobeMat = new T.MeshBasicMaterial({
      color: new T.Color('#ff6a26').multiplyScalar(1.95),
      transparent: true,
      opacity: 0,
      depthWrite: false
    })
    const lobes = []
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.35 + s * 0.4
      const mesh = new T.Mesh(fragLobeGeo, lobeMat)
      mesh.frustumCulled = false
      root.add(mesh)
      lobes.push({ mesh, a, r: 0.72 + (i % 2) * 0.28 })
    }

    const waveMat = new T.MeshBasicMaterial({
      color: '#ffe0a8',
      transparent: true,
      opacity: 0,
      depthWrite: false
    })
    const wave = new T.Mesh(fragWaveGeo, waveMat)
    wave.rotation.x = -Math.PI / 2
    wave.position.y = 0.08
    wave.frustumCulled = false
    root.add(wave)

    const sparkMat = new T.MeshBasicMaterial({
      color: new T.Color('#ffd078').multiplyScalar(2.3),
      transparent: true,
      opacity: 0,
      depthWrite: false
    })
    const sparkCount = 14
    const sparksMesh = new T.InstancedMesh(sparkShape, sparkMat, sparkCount)
    sparksMesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    sparksMesh.frustumCulled = false
    root.add(sparksMesh)
    const sparks = []
    for (let i = 0; i < sparkCount; i++) {
      sparks.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 })
      sparkDummy.position.set(0, 0, 0)
      sparkDummy.scale.setScalar(0.001)
      sparkDummy.updateMatrix()
      sparksMesh.setMatrixAt(i, sparkDummy.matrix)
    }
    sparksMesh.instanceMatrix.needsUpdate = true

    const smokeMat = new T.SpriteMaterial({
      map: smokeTex,
      color: '#343638',
      transparent: true,
      opacity: 0,
      depthWrite: false
    })
    const smoke = new T.Sprite(smokeMat)
    smoke.position.y = 0.6
    smoke.scale.setScalar(1.3)
    smoke.frustumCulled = false
    root.add(smoke)

    frags.push({
      active: false,
      age: 0,
      dur: 1.35,
      root,
      core,
      coreMat,
      lobes,
      lobeMat,
      wave,
      waveMat,
      sparksMesh,
      sparkMat,
      sparks,
      smoke,
      smokeMat
    })
  }

  // 3 pre-allocated Flashbang burst rigs
  const flashes = []
  for (let s = 0; s < 3; s++) {
    const root = group(scene)
    root.visible = false
    const coreMat = new T.MeshBasicMaterial({
      color: new T.Color('#ffffff').multiplyScalar(3.4),
      transparent: true,
      opacity: 0,
      depthWrite: false
    })
    const core = new T.Mesh(flashCoreGeo, coreMat)
    core.frustumCulled = false
    root.add(core)
    const haloMat = new T.SpriteMaterial({
      map: blobTex,
      color: '#dff8ff',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: T.AdditiveBlending
    })
    const halo = new T.Sprite(haloMat)
    halo.scale.setScalar(4.0)
    halo.frustumCulled = false
    root.add(halo)
    flashes.push({ active: false, age: 0, dur: 0.4, root, core, coreMat, halo, haloMat })
  }

  // 3 pre-allocated Smoke-pop burst rigs
  const smokePops = []
  for (let s = 0; s < 3; s++) {
    const root = group(scene)
    root.visible = false
    const popMat = new T.SpriteMaterial({
      map: blobTex,
      color: '#c8dedb',
      transparent: true,
      opacity: 0,
      depthWrite: false
    })
    const pop = new T.Sprite(popMat)
    pop.scale.setScalar(1.4)
    pop.frustumCulled = false
    root.add(pop)
    smokePops.push({ active: false, age: 0, dur: 0.65, root, pop, popMat })
  }

  // 24 pooled bullet impact puff sprites (never disposed -> zero SpriteMaterial shader churn!)
  const hitPuffs = []
  for (let i = 0; i < 24; i++) {
    const mat = new T.SpriteMaterial({
      map: blobTex,
      color: '#c6bfb0',
      opacity: 0,
      transparent: true,
      depthWrite: false
    })
    const sprite = new T.Sprite(mat)
    sprite.visible = false
    scene.add(sprite)
    hitPuffs.push(sprite)
  }

  // Zero-allocation pooled InstancedMeshes for all bullet tracers & velocity-stretched impact sparks!
  // Replaces up to ~200 per-shot Group/Mesh allocations & draw calls with just 3 batched draw calls!
  const tracerCoreMesh = new T.InstancedMesh(tracerShape, additive('#fff6d4', 1, 2.35), MAX_TRACERS)
  tracerCoreMesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  tracerCoreMesh.frustumCulled = false
  tracerCoreMesh.visible = false
  scene.add(tracerCoreMesh)

  const tracerGlowMesh = new T.InstancedMesh(tracerShape, additive('#ffffff', 0.64, 1.65), MAX_TRACERS)
  tracerGlowMesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  tracerGlowMesh.frustumCulled = false
  tracerGlowMesh.visible = false
  scene.add(tracerGlowMesh)

  const impactSparkMesh = new T.InstancedMesh(sparkShape, additive('#ffffff', 0.96, 2.05), MAX_IMPACT_SPARKS)
  impactSparkMesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  impactSparkMesh.frustumCulled = false
  impactSparkMesh.visible = false
  scene.add(impactSparkMesh)

  for (let i = 0; i < MAX_TRACERS; i++) {
    tracerCoreMesh.setMatrixAt(i, _zeroMat)
    tracerGlowMesh.setMatrixAt(i, _zeroMat)
    tracerGlowMesh.setColorAt(i, _tracerColorA)
  }
  for (let i = 0; i < MAX_IMPACT_SPARKS; i++) {
    impactSparkMesh.setMatrixAt(i, _zeroMat)
    impactSparkMesh.setColorAt(i, _sparkWallColor)
  }
  tracerCoreMesh.instanceMatrix.needsUpdate = true
  tracerGlowMesh.instanceMatrix.needsUpdate = true
  if (tracerGlowMesh.instanceColor) tracerGlowMesh.instanceColor.needsUpdate = true
  impactSparkMesh.instanceMatrix.needsUpdate = true
  if (impactSparkMesh.instanceColor) impactSparkMesh.instanceColor.needsUpdate = true

  const traceSlots = Array.from({ length: MAX_TRACERS }, (_, idx) => ({
    idx,
    active: false,
    hit: false,
    start: new T.Vector3(),
    end: new T.Vector3(),
    delta: new T.Vector3(),
    quat: new T.Quaternion(),
    distance: 0,
    age: 0,
    flight: 0.08,
    puff: null,
    sparks: Array.from({ length: SPARKS_PER_SHOT }, () => ({
      px: 0,
      py: 0,
      pz: 0,
      vx: 0,
      vy: 0,
      vz: 0
    }))
  }))

  // Pooled InstancedMesh close-up 3D PBR bullet impact marks (concrete craters, bare-steel metal dents, wood splinters).
  // 3 batched draw calls max for up to 192 persistent bullet holes per round; zero runtime allocations!
  const decalTex = bulletDecalTextures()
  const makeDecalPool = (texSet, cap, { metalness, roughness, normalScale, envMapIntensity }) => {
    const mat = new T.MeshStandardMaterial({
      map: texSet.map,
      normalMap: texSet.normalMap,
      normalScale: new T.Vector2(normalScale, normalScale),
      roughnessMap: texSet.roughnessMap,
      roughness,
      metalness,
      envMapIntensity,
      transparent: true,
      alphaTest: 0.02,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2
    })
    const mesh = new T.InstancedMesh(decalGeo, mat, cap)
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.frustumCulled = false
    mesh.castShadow = false
    mesh.receiveShadow = true
    mesh.renderOrder = 2
    mesh.visible = false
    for (let i = 0; i < cap; i++) mesh.setMatrixAt(i, _zeroMat)
    mesh.instanceMatrix.needsUpdate = true
    scene.add(mesh)
    return { mesh, cursor: 0, count: 0, cap }
  }
  const decals = {
    concrete: makeDecalPool(decalTex.concrete, MAX_DECALS_CONCRETE, {
      metalness: 0.04,
      roughness: 0.96,
      normalScale: 1.7,
      envMapIntensity: 0.72
    }),
    metal: makeDecalPool(decalTex.metal, MAX_DECALS_METAL, {
      metalness: 0.86,
      roughness: 0.92,
      normalScale: 1.9,
      envMapIntensity: 1.6
    }),
    wood: makeDecalPool(decalTex.wood, MAX_DECALS_WOOD, {
      metalness: 0.02,
      roughness: 0.94,
      normalScale: 1.55,
      envMapIntensity: 0.65
    })
  }

  return {
    frags,
    fragCursor: 0,
    flashes,
    flashCursor: 0,
    smokePops,
    smokePopCursor: 0,
    hitPuffs,
    hitPuffCursor: 0,
    tracerCoreMesh,
    tracerGlowMesh,
    impactSparkMesh,
    traceSlots,
    traceCursor: 0,
    decals
  }
}

function clearBulletDecals(pool) {
  if (!pool?.decals) return
  for (const key of ['concrete', 'metal', 'wood']) {
    const dp = pool.decals[key]
    if (!dp) continue
    if (dp.count > 0 || dp.mesh.visible) {
      for (let i = 0; i < dp.cap; i++) dp.mesh.setMatrixAt(i, _zeroMat)
      dp.mesh.instanceMatrix.needsUpdate = true
      dp.mesh.visible = false
    }
    dp.cursor = 0
    dp.count = 0
  }
}

const POST_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'
const BLOOM_FRAG = `
varying vec2 vUv;
uniform sampler2D image;
uniform vec2 direction;
uniform float extract;
vec3 tap(vec2 uv) {
  vec3 c = texture2D(image, uv).rgb;
  float v = max(c.r, max(c.g, c.b));
  if (!(v >= 0.0 && v < 65000.0)) return vec3(0.0);
  c = min(c, vec3(24.0));
  if (extract > 0.5) {
    // Karis-weighted soft HDR threshold kills specular firefly flicker while keeping lush luminous bloom
    float soft = smoothstep(1.02, 2.35, v);
    float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float karis = 1.0 / (1.0 + luma * 0.28);
    return c * soft * karis;
  }
  return c;
}
void main() {
  vec3 c = tap(vUv) * 0.227027;
  c += (tap(vUv + direction * 1.384615) + tap(vUv - direction * 1.384615)) * 0.316216;
  c += (tap(vUv + direction * 3.230769) + tap(vUv - direction * 3.230769)) * 0.070270;
  gl_FragColor = vec4(c, 1.0);
}
`
const COMPOSITE_FRAG = `
varying vec2 vUv;
uniform sampler2D image;
uniform sampler2D glowTight;
uniform sampler2D glowWide;
uniform vec2 uTexel;
uniform float uSharpness;
uniform vec2 uBloomMix;
uniform vec2 uSunScreen;
uniform float uSunGlare;
uniform vec3 uSunColor;
uniform vec3 uGradeTint;
uniform vec3 uShadowTint;
uniform float uTrauma;
uniform float uAspect;

vec3 safeRgb(vec3 c) {
  float v = max(c.r, max(c.g, c.b));
  return (v >= 0.0 && v < 65000.0) ? min(c, vec3(32.0)) : vec3(0.02, 0.025, 0.03);
}
float lumaOf(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}
vec3 acesFilm(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}
// Interleaved Gradient Noise dither eliminates 8-bit sky & fog gradient banding completely
float ignDither(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))) - 0.5;
}
void main() {
  vec2 centered = vUv - 0.5;
  vec3 base = safeRgb(texture2D(image, vUv).rgb);

  // Subtle radial explosive blast chromatic pulse at screen edges during nearby detonations
  if (uTrauma > 0.02) {
    vec2 caOff = centered * (0.0065 * uTrauma);
    base.r = safeRgb(texture2D(image, vUv + caOff).rgb).r;
    base.b = safeRgb(texture2D(image, vUv - caOff).rgb).b;
  }

  // Zero-extra-pass AMD FidelityFX CAS-inspired edge-aware luminance sharpening (anti-ringing, DRS-friendly!)
  if (uSharpness > 0.01) {
    float cL = lumaOf(base);
    float nL = lumaOf(safeRgb(texture2D(image, vUv + vec2(0.0, uTexel.y)).rgb));
    float sL = lumaOf(safeRgb(texture2D(image, vUv - vec2(0.0, uTexel.y)).rgb));
    float eL = lumaOf(safeRgb(texture2D(image, vUv + vec2(uTexel.x, 0.0)).rgb));
    float wL = lumaOf(safeRgb(texture2D(image, vUv - vec2(uTexel.x, 0.0)).rgb));
    float mC = cL / (1.0 + cL);
    float mN = nL / (1.0 + nL);
    float mS = sL / (1.0 + sL);
    float mE = eL / (1.0 + eL);
    float mW = wL / (1.0 + wL);
    float mnL = min(mC, min(min(mN, mS), min(mE, mW)));
    float mxL = max(mC, max(max(mN, mS), max(mE, mW)));
    float avgL = 0.25 * (mN + mS + mE + mW);
    float amp = clamp(min(mnL, 1.0 - mxL) / max(mxL, 1e-4), 0.0, 1.0);
    float w = sqrt(amp) * uSharpness;
    float deltaL = clamp((mC - avgL) * w, (mnL - mC) * 0.62, (mxL - mC) * 0.62);
    base *= clamp(1.0 + deltaL / max(mC, 0.04), 0.74, 1.34);
  }

  // Multi-scale dual-mip optical bloom (tight 1/4-res core + wide 1/8-res cinema halation)
  vec3 bTight = uBloomMix.x > 0.001 ? min(safeRgb(texture2D(glowTight, vUv).rgb), vec3(12.0)) : vec3(0.0);
  vec3 bWide = uBloomMix.y > 0.001 ? min(safeRgb(texture2D(glowWide, vUv).rgb), vec3(10.0)) : vec3(0.0);
  vec3 c = base + bTight * uBloomMix.x + bWide * uBloomMix.y;

  // Subtle analytical screen-space optical sun glare veil when looking toward the sun
  if (uSunGlare > 0.005) {
    vec2 sd = (vUv - uSunScreen) * vec2(uAspect, 1.0);
    float sDist = length(sd);
    float veil = exp(-sDist * 2.8) * 0.14 + exp(-sDist * 8.5) * 0.20;
    c += uSunColor * (veil * uSunGlare);
  }

  // Filmic ACES tone mapping + subtle map-matched warm-highlight / cool-shadow split grading
  c = max(c, vec3(0.0)) * 1.03;
  c = acesFilm(c);
  float luma = lumaOf(c);
  c *= mix(uShadowTint, uGradeTint, smoothstep(0.12, 0.72, luma));
  // Rich natural vibrance & clean S-curve micro-contrast without crushing shadows
  c = mix(vec3(luma), c, 1.07);
  float edge = dot(centered, centered);
  c *= 1.02 - (0.17 + 0.18 * uTrauma) * edge;
  c = clamp(c + ignDither(gl_FragCoord.xy) / 255.0, 0.0, 1.0);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}
`

function modelFor(models, parent, index, hands = false) {
  if (!models[index]) {
    const model = weapon(parent, index, hands)
    if (!hands) model.position.set(0.13, 1.28, -0.28)
    model.userData.support = model.getObjectByName('SupportHand')
    model.userData.carbineHand = model.getObjectByName('CarbineHand')
    model.userData.slide = model.getObjectByName('Slide')
    model.userData.bolt = model.getObjectByName('Bolt')
    model.userData.mag = model.getObjectByName('Mag')
    model.visible = false
    models[index] = model
  }
  return models[index]
}
function animateAction(model, player, kick, now, reloadAnim = null, extraSlideZ = 0) {
  const { slide, bolt, mag, carbineHand } = model.userData
  if (slide) {
    const isCarbine = equipped(player) === 0
    slide.position.z = Math.max((isCarbine ? 0.044 : 0.021) * kick, extraSlideZ)
  }
  if (mag) {
    if (reloadAnim) {
      mag.position.set(0, reloadAnim.magY || 0, reloadAnim.magZ || 0)
      mag.rotation.x = reloadAnim.magRx || 0
    } else {
      mag.position.set(0, 0, 0)
      mag.rotation.x = 0
    }
  }
  if (carbineHand) {
    if (reloadAnim) {
      carbineHand.position.set(reloadAnim.handX || 0, reloadAnim.handY || 0, reloadAnim.handZ || 0)
    } else {
      carbineHand.position.set(0, 0, 0)
    }
  }
  if (bolt) {
    const fraction =
      player.shotWeapon === equipped(player)
        ? (now - player.shotAt) / guns[equipped(player)].delay
        : 1
    const cycle = Math.sin(Math.PI * Math.min(1, Math.max(0, fraction)))
    bolt.position.z = 0.055 * cycle * cycle
    bolt.rotation.z = 0.88 * cycle
  }
}

const operatorPalettes = []
function operatorMaterials(team) {
  if (operatorPalettes[team]) return operatorPalettes[team]
  const wf = weaponFinishes()
  const std = (color, roughness, metalness, src = null, nScale = 0.45, env = 0.92) =>
    new T.MeshStandardMaterial({
      color,
      roughness,
      metalness,
      envMapIntensity: env,
      ...(src?.map
        ? {
            map: src.map,
            ...(src.normalMap ? { normalMap: src.normalMap, normalScale: new T.Vector2(nScale, nScale) } : {}),
            ...(src.roughnessMap ? { roughnessMap: src.roughnessMap } : {})
          }
        : {})
    })
  const isTide = !!team
  operatorPalettes[team] = {
    uniform: std(isTide ? '#334e54' : '#85583d', 0.86, 0.02, wf.sleeve, 0.55, 0.72),
    trouser: std(isTide ? '#2a3c42' : '#6c4d39', 0.88, 0.02, wf.sleeve, 0.55, 0.68),
    rig: std(isTide ? '#253136' : '#3a352c', 0.78, 0.06, wf.grip, 0.48, 0.80),
    plate: std(isTide ? '#1f2a2f' : '#2e2b25', 0.66, 0.16, wf.grip, 0.40, 0.88),
    helmet: std(isTide ? '#28363b' : '#4a4134', 0.52, 0.14, wf.grip, 0.34, 1.05),
    balaclava: std('#222628', 0.92, 0.0, wf.sleeve, 0.45, 0.55),
    boot: std('#1e2223', 0.74, 0.08, wf.grip, 0.45, 0.78),
    metal: std('#3e474b', 0.32, 0.80, wf.blue, 0.30, 1.35),
    patch: std(isTide ? '#57c9bc' : '#e89352', 0.58, 0.08, wf.sleeve, 0.35, 0.85),
    goggles: new T.MeshStandardMaterial({
      color: isTide ? '#24484d' : '#4a301e',
      emissive: new T.Color(isTide ? '#1e5b59' : '#663414'),
      emissiveIntensity: 0.52,
      roughness: 0.06,
      metalness: 0.42,
      envMapIntensity: 2.1
    })
  }
  return operatorPalettes[team]
}

const helmetDomeGeo = new T.SphereGeometry(0.148, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56)

function avatar(scene, team) {
  const root = group(scene),
    pivot = group(root, 0, 1.55, 0),
    figure = group(pivot, 0, -1.55, 0),
    body = group(figure)
  const m = operatorMaterials(team)

  // Combat shirt torso, neck collar & contoured SAPI ballistic plate carrier
  box(body, 0, 1.13, 0.01, 0.44, 0.54, 0.25, m.uniform)
  cylinder(body, 0, 1.44, 0, 0.16, 0.1, m.balaclava, 0.92, 12)
  // Front & rear armored carrier panels + beveled shoulder straps
  box(body, 0, 1.19, -0.095, 0.38, 0.36, 0.13, m.plate)
  box(body, 0, 1.19, 0.115, 0.36, 0.34, 0.1, m.plate)
  for (const s of [-1, 1]) {
    box(body, s * 0.14, 1.39, 0.01, 0.085, 0.055, 0.28, m.rig)
    box(body, s * 0.21, 1.11, 0, 0.06, 0.21, 0.22, m.rig)
  }
  // Chest MOLLE webbing & triple curved rifle magazine pouches + admin pouch
  for (let i = -1; i <= 1; i++) {
    box(body, i * 0.104, 1.03, -0.172, 0.082, 0.148, 0.058, m.rig)
    box(body, i * 0.104, 1.09, -0.178, 0.064, 0.032, 0.052, m.metal)
  }
  box(body, 0, 1.29, -0.166, 0.22, 0.082, 0.035, m.rig)
  box(body, 0, 1.29, -0.186, 0.14, 0.044, 0.014, m.patch)
  // Battle belt, buckle, hip holster & dump pouch
  box(body, 0, 0.88, 0.005, 0.45, 0.085, 0.3, m.rig)
  box(body, 0, 0.88, -0.155, 0.075, 0.062, 0.025, m.metal)
  box(body, 0.24, 0.85, -0.02, 0.065, 0.14, 0.11, m.plate)
  box(body, -0.23, 0.84, 0.06, 0.06, 0.13, 0.12, m.rig)
  // Compact tactical assault backpack + comms radio whip antenna
  box(body, 0, 1.22, 0.215, 0.33, 0.36, 0.13, m.rig)
  box(body, 0, 1.09, 0.275, 0.27, 0.15, 0.055, m.plate)
  box(body, 0, 1.32, 0.282, 0.15, 0.042, 0.016, m.patch)
  rod(body, [-0.15, 1.38, 0.21], [-0.18, 1.82, 0.25], 0.0065, m.metal, 6)

  // Sculpted head with tactical balaclava, FAST high-cut ballistic helmet, rails, NVG mount, earpro & reflective goggles
  ball(body, 0, 1.605, -0.005, 0.235, 0.285, 0.245, m.balaclava)
  box(body, 0, 1.51, -0.07, 0.145, 0.085, 0.13, m.balaclava)
  const shell = new T.Mesh(helmetDomeGeo, m.helmet)
  shell.position.set(0, 1.615, 0.005)
  shell.scale.set(1.04, 1.02, 1.12)
  body.add(shell)
  // Helmet brim, rear counterweight pouch, front NVG shroud & side ARC accessory rails
  cylinder(body, 0, 1.622, 0.006, 0.305, 0.036, m.helmet, 1.02, 16)
  box(body, 0, 1.665, -0.155, 0.068, 0.065, 0.032, m.metal)
  box(body, 0, 1.635, 0.165, 0.125, 0.065, 0.042, m.rig)
  box(body, 0, 1.755, 0.02, 0.065, 0.02, 0.095, m.patch)
  for (const s of [-1, 1]) {
    box(body, s * 0.148, 1.62, -0.015, 0.024, 0.034, 0.14, m.metal)
    // Tactical comms earcup + mic boom on left
    ball(body, s * 0.14, 1.585, 0.005, 0.052, 0.092, 0.082, m.plate)
  }
  rod(body, [-0.135, 1.56, -0.02], [-0.04, 1.515, -0.135], 0.007, m.metal, 6)
  // Wrap-around ballistic goggles with dark frame & reflective polycarbonate visor
  box(body, 0, 1.605, -0.122, 0.235, 0.086, 0.056, m.plate)
  box(body, 0, 1.605, -0.146, 0.212, 0.064, 0.024, m.goggles)

  // Articulated arms with team shoulder patches, molded elbow pads & tactical gloves
  const shoulders = []
  for (const s of [-1, 1]) {
    const joint = group(figure, s * 0.265, 1.32, 0),
      arm = group(joint, -s * 0.265, -1.32, 0)
    shoulders.push(joint)
    ball(arm, s * 0.265, 1.325, 0, 0.175, 0.175, 0.185, m.uniform)
    box(arm, s * 0.342, 1.315, 0, 0.024, 0.095, 0.105, m.patch)
    rod(arm, [s * 0.265, 1.31, 0], [s * 0.285, 1.11, -0.055], 0.082, m.uniform, 10)
    ball(arm, s * 0.29, 1.11, -0.04, 0.115, 0.11, 0.12, m.plate)
    rod(
      arm,
      [s * 0.285, 1.11, -0.055],
      [0.105 * s, 1.225, s === 1 ? -0.19 : -0.355],
      0.066,
      m.uniform,
      10
    )
    ball(arm, 0.105 * s, 1.225, s === 1 ? -0.19 : -0.355, 0.095, 0.088, 0.105, m.boot)
    bake(arm)
  }

  // Articulated legs with cargo trouser pockets, polymer knee pads & lugged combat boots
  const legs = [-1, 1].map((s) => {
    const hip = group(figure, s * 0.125, 0.87, 0)
    const thigh = group(hip)
    cylinder(thigh, 0, -0.21, 0, 0.185, 0.44, m.trouser, 0.86, 12)
    box(thigh, s * 0.088, -0.19, 0.005, 0.042, 0.16, 0.12, m.rig)
    const shin = group(thigh, 0, -0.42, 0)
    // Molded knee pad
    ball(shin, 0, 0.01, -0.085, 0.125, 0.115, 0.065, m.plate)
    cylinder(shin, 0, -0.16, -0.01, 0.155, 0.31, m.trouser, 0.82, 12)
    const foot = group(shin, 0, -0.36, 0)
    box(foot, 0, 0.02, -0.02, 0.135, 0.12, 0.22, m.boot)
    box(foot, 0, -0.045, -0.04, 0.145, 0.055, 0.265, m.plate)
    return { hip, thigh, shin, foot }
  })
  bake(body)
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true
      o.receiveShadow = true
    }
  })
  const props = []
  const knifeProps = new Map()
  const bombProp = buildAvatarBombProp(figure)
  const shade = new T.Mesh(
    new T.PlaneGeometry(1.18, 1.18),
    new T.MeshBasicMaterial({
      map: blobTexture(),
      color: '#0e1619',
      opacity: 0.44,
      transparent: true,
      depthWrite: false
    })
  )
  shade.rotation.x = -Math.PI / 2
  scene.add(shade)
  return {
    root,
    pivot,
    figure,
    shoulders,
    legs,
    props,
    knifeProps,
    bombProp,
    shade,
    kick: 0,
    meleeSwing: 0,
    meleeHeavy: false,
    stride: 0,
    speed: 0,
    motion: new T.Vector3()
  }
}

export class ArenaView {
  constructor(canvas, initialMap, { deferMap = false } = {}) {
    const gl = (this.gl = new T.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance'
    }))
    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault(), false)
    canvas.addEventListener(
      'webglcontextrestored',
      () => {
        this.resize()
        this.gl.shadowMap.needsUpdate = true
      },
      false
    )
    gl.outputColorSpace = T.SRGBColorSpace
    gl.toneMapping = T.ACESFilmicToneMapping
    gl.toneMappingExposure = 1.02
    gl.shadowMap.enabled = true
    gl.shadowMap.type = T.PCFSoftShadowMap
    gl.shadowMap.autoUpdate = false
    gl.shadowMap.needsUpdate = true
    gl.autoClear = false

    // HDR multisampled framebuffer + dual-scale optical bloom (1/4 + 1/8) + CAS + ACES Filmic composite
    const maxSamples = (this.maxSamples = gl.capabilities.maxSamples || 0)
    const rtOpts = (this.rtOpts = {
      type: gl.extensions.has('EXT_color_buffer_float') ? T.HalfFloatType : T.UnsignedByteType,
      minFilter: T.LinearFilter,
      magFilter: T.LinearFilter
    })
    this.quality = 'high'
    try {
      const savedQ = localStorage.getItem('nightshift.arena.quality')
      if (['low', 'medium', 'high'].includes(savedQ)) this.quality = savedQ
    } catch {}
    this.dynamicScale = 1.0
    this.emaDt = 1 / 60
    this.drsLowTime = 0
    this.drsHighTime = 0
    this.drsCooldown = 0
    this.decalRound = null
    this.currentPreset = SKY_PRESETS.drydock

    this.frame = new T.WebGLRenderTarget(1, 1, { ...rtOpts, samples: this.desiredMsaaSamples() })
    this.glowA = new T.WebGLRenderTarget(1, 1, { ...rtOpts, depthBuffer: false })
    this.glowB = new T.WebGLRenderTarget(1, 1, { ...rtOpts, depthBuffer: false })
    this.glowC = new T.WebGLRenderTarget(1, 1, { ...rtOpts, depthBuffer: false })
    this.glowD = new T.WebGLRenderTarget(1, 1, { ...rtOpts, depthBuffer: false })
    this.postScene = new T.Scene()
    this.postEye = new T.Camera()
    this.blurMat = new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        image: { value: null },
        direction: { value: new T.Vector2() },
        extract: { value: 1 }
      },
      vertexShader: POST_VERT,
      fragmentShader: BLOOM_FRAG
    })
    this.finishMat = new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        image: { value: this.frame.texture },
        glowTight: { value: this.glowB.texture },
        glowWide: { value: this.glowD.texture },
        uTexel: { value: new T.Vector2(1 / 1280, 1 / 720) },
        uSharpness: { value: 0.56 },
        uBloomMix: { value: new T.Vector2(0.18, 0.14) },
        uSunScreen: { value: new T.Vector2(0.5, 0.5) },
        uSunGlare: { value: 0 },
        uSunColor: { value: new T.Color('#ffc478') },
        uGradeTint: { value: new T.Vector3(1.02, 1.0, 0.97) },
        uShadowTint: { value: new T.Vector3(0.95, 0.98, 1.04) },
        uTrauma: { value: 0 },
        uAspect: { value: 1 }
      },
      vertexShader: POST_VERT,
      fragmentShader: COMPOSITE_FRAG
    })
    this.postQuad = new T.Mesh(new T.PlaneGeometry(2, 2), this.blurMat)
    this.postQuad.frustumCulled = false
    this.postScene.add(this.postQuad)
    this.frameIndex = 0

    this.environments = new Map()
    this.eye = new T.PerspectiveCamera(69, 1, 0.22, 950)
    this.cameraTarget = new T.Vector3()
    this.cameraMode = null
    this.specPrevPos = null
    this.specSpeed = 0
    this.cinematicFade = 0
    this.eye.rotation.order = 'YXZ'
    this.handScene = new T.Scene()
    this.handEye = new T.PerspectiveCamera(54, 1, 0.018, 5)
    this.rig = group(this.handScene)
    this.rig.rotation.order = 'YXZ'
    this.weapons = []
    this.knifeModels = new Map()
    this.nadeModels = {}
    this.worldNades = new Map()
    this.worldSmokes = new Map()
    this.vfxPool = null
    this.nadeThrowAge = 9
    this.nadeThrowType = null
    this.blastLight = null
    this.blastLightAge = 9
    this.blastLightDur = 0.45
    this.blastLightPeak = 0
    this.shake = 0
    this.flashOverlay = 0
    this.smokeVeil = 0
    // World-synced first-person viewmodel lighting (rotates dynamically with camera heading/pitch!)
    this.handHemi = new T.HemisphereLight('#d4e7f7', '#8f8470', 1.05)
    this.handScene.add(this.handHemi)
    this.handSun = new T.DirectionalLight('#ffddb3', 2.55)
    this.handSun.position.copy(SUN_DIR).multiplyScalar(6)
    this.handScene.add(this.handSun)
    this.handRim = new T.DirectionalLight('#9bc3e2', 1.15)
    this.handRim.position.set(2.5, 2.2, -3.2)
    this.handScene.add(this.handRim)
    // Dynamic warm muzzle-flash illumination across weapon receiver, barrel & gloves
    this.muzzleLight = new T.PointLight('#ffaa4a', 0, 1.85, 1.7)
    this.rig.add(this.muzzleLight)

    this.flash = group(this.rig)
    const flashCore = new T.Mesh(new T.OctahedronGeometry(1), neon('#fff6d1', 2.6))
    flashCore.scale.set(0.02, 0.022, 0.095)
    this.flash.add(flashCore)
    for (let i = 0; i < 4; i++) {
      const tip = new T.Mesh(flashCore.geometry, neon('#ffa447', 2.1))
      const angle = (i * Math.PI) / 2 + 0.35
      tip.position.set(Math.cos(angle) * 0.021, Math.sin(angle) * 0.021, -0.016)
      tip.scale.set(0.01, 0.011, 0.068)
      tip.rotation.set(Math.sin(angle) * 0.62, -Math.cos(angle) * 0.62, 0)
      this.flash.add(tip)
    }
    flare(this.flash, 0, 0, -0.01, '#ffbc75', 0.24, 0.72)
    this.flash.visible = false

    // Subtle rising gunsmoke wisp after firing
    this.muzzleSmoke = new T.Sprite(
      new T.SpriteMaterial({
        map: blobTexture(),
        color: '#d8d5cc',
        opacity: 0,
        transparent: true,
        depthWrite: false
      })
    )
    this.muzzleSmoke.visible = false
    this.rig.add(this.muzzleSmoke)
    this.smokeAge = 9

    // Zero-allocation InstancedMesh pool for ejecting first-person brass shell casings (1 draw call!)
    this.shellInst = new T.InstancedMesh(shellGeo, shellMat, MAX_SHELLS)
    this.shellInst.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.shellInst.frustumCulled = false
    this.shellInst.visible = false
    for (let i = 0; i < MAX_SHELLS; i++) this.shellInst.setMatrixAt(i, _zeroMat)
    this.shellInst.instanceMatrix.needsUpdate = true
    this.rig.add(this.shellInst)
    this.shellSlots = Array.from({ length: MAX_SHELLS }, () => ({
      active: false,
      age: 0,
      px: 0,
      py: 0,
      pz: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      rx: 0,
      ry: 0,
      rz: 0,
      sx: 0,
      sy: 0,
      sz: 0
    }))
    this.shellCursor = 0

    this.avatars = new Map()
    this.pendingShots = []
    this.kick = 0
    this.flinch = 0
    this.focus = 0
    this.bob = 0
    this.airborne = 0
    this.moveSway = 0
    this.aimLagX = 0
    this.aimLagY = 0
    this.lastCamYaw = null
    this.lastCamPitch = null
    this.bombRig = null
    this.bombRecoverAge = 9
    this.wasBombBusy = false
    this.handWarmed = false
    this.smoothEyeH = null
    this.finishId = 'steel'
    this.knifeId = 'tactical'
    this.knifeTime = 0
    this.knifeMotion = createKnifeMotionState()
    this.knifeTrail = createKnifeSlashTrail()
    this.handScene.add(this.knifeTrail)
    this.knifeDrawAge = 9
    this.knifeSwingAge = 9
    this.knifeSwingDur = KNIFE_SLASH_DUR
    this.knifeSwingHeavy = false
    this.knifeSwingCombo = 0
    this.knifeInspectAge = 9
    this.knifeInspectDur = KNIFE_INSPECT_DUR
    this.gunMotion = createGunMotionState()
    this.gunDrawAge = 9
    this.gunInspectAge = 9
    this.lastRigGunSlot = -1
    this.lastRigWeaponIdx = -1
    this.lastRigKnifeId = null
    this.marketStudio = null
    this.previewToken = 0
    this.idlePrewarmStarted = false
    this.sceneReady = false
    this.resize()
    if (!deferMap) this.setMap(initialMap, { forMatch: true })
  }
  ensureBombRig() {
    if (!this.bombRig) this.bombRig = buildBombViewModel(this.rig)
    return this.bombRig
  }
  ensureEnvironment(name) {
    let env = this.environments.get(name)
    if (env) return env
    const needed =
      name === landing.id ? ['wood'] : name === blacktop.id || name === alpine.id ? ['sand'] : null
    if (needed) loadSurfaceTextures(needed).catch(() => {})
    const scene = new T.Scene()
    let update
    if (name === landing.id) update = buildLanding(scene, this.gl)
    else if (name === blacktop.id) update = buildBlacktop(scene, this.gl)
    else if (name === alpine.id) update = buildAlpine(scene, this.gl)
    else if (name === blackwater.id) update = buildBlackwater(scene, this.gl)
    else update = buildYard(scene, this.gl)
    update?.setQuality?.(this.quality)
    // Pre-mount one reusable pooled explosion PointLight per scene so detonations NEVER alter light count mid-fight.
    const blastLight = new T.PointLight('#ff8c38', 0, 26, 1.5)
    scene.add(blastLight)
    env = { scene, update, blastLight, vfxPool: null, warmed: false, compiled: false }
    this.environments.set(name, env)
    return env
  }
  ensureCombatReady(env = this.environments.get(this.map)) {
    if (!env) return
    if (!env.vfxPool) {
      smokeCloudTexture()
      env.vfxPool = createVfxPool(env.scene)
    }
    this.vfxPool = env.vfxPool
    this.ensureBombRig()
    if (!env.warmed) {
      env.warmed = true
      this.warmupVfx(env.scene, env.vfxPool)
    }
    if (!this.handWarmed && this.bombRig) {
      this.handWarmed = true
      this.warmupHandBombRig()
    }
  }
  applyEnvironment(name, env, { forMatch = false } = {}) {
    this.map = name
    this.scene = env.scene
    this.blastLight = env.blastLight
    this.blastLight.intensity = 0
    this.blastLightAge = 9
    this.vfxPool = env.vfxPool
    this.updateEnvironment = env.update
    this.updateEnvironment?.setQuality?.(this.quality)
    const envPreset =
      name === landing.id
        ? 'breakwater'
        : name === blacktop.id
          ? 'blacktop'
          : name === alpine.id
            ? 'alpine'
            : name === blackwater.id
              ? 'blackwater'
              : 'drydock'
    const hdrEnv = arenaEnvMap(this.gl, envPreset)
    if (hdrEnv) {
      this.handScene.environment = hdrEnv
      setWeaponEnvMap(hdrEnv)
      setKnifeEnvMap(hdrEnv)
    }
    const preset = (this.currentPreset = SKY_PRESETS[envPreset] || SKY_PRESETS.drydock)
    this.handSun.color.set(preset.sunColor || '#ffddb3')
    this.handSun.intensity = (preset.sunIntensity || 2.85) * 0.88
    this.handRim.color.set(preset.skyRimColor || '#9bc3e2')
    this.handRim.intensity = preset.skyRimIntensity || 1.12
    this.handHemi.color.set(preset.mid || '#c4ddf2')
    this.handHemi.groundColor.set(preset.ground || '#6b6a5f')
    this.finishMat.uniforms.uSunColor.value.set(preset.sunTint || '#ffc478')
    this.finishMat.uniforms.uGradeTint.value.set(...(preset.gradeTint || [1.02, 1.0, 0.97]))
    this.finishMat.uniforms.uShadowTint.value.set(...(preset.shadowTint || [0.95, 0.98, 1.04]))
    if (forMatch) this.ensureCombatReady(env)
    for (const a of this.avatars?.values() || []) this.scene.add(a.root, a.shade)
    this.pendingShots.length = 0
    this.clearGrenadeVisuals()
    this.sceneReady = true
    this.frameIndex = 0
    this.gl.shadowMap.needsUpdate = true
  }
  setMap(id, { forMatch = false } = {}) {
    const name = arenaMap(id).id
    this.previewToken++
    if (this.map === name && this.scene) {
      if (forMatch) this.ensureCombatReady(this.environments.get(name))
      return
    }
    const env = this.ensureEnvironment(name)
    this.applyEnvironment(name, env, { forMatch })
  }
  async previewMapAsync(id) {
    const name = arenaMap(id).id
    const token = ++this.previewToken
    if (this.map === name && this.scene) return true
    // Load only the specific .webp surface tile this map actually uses (Drydock & Blackwater need 0!).
    const needed =
      name === landing.id ? ['wood'] : name === blacktop.id || name === alpine.id ? ['sand'] : null
    if (needed) await loadSurfaceTextures(needed)
    if (token !== this.previewToken) return false
    // When switching maps from an already-rendered Home screen, yield 1 frame so clicked buttons & title paint in <2ms.
    if (this.sceneReady) {
      await new Promise((r) => requestAnimationFrame(r))
      if (token !== this.previewToken) return false
    }
    const env = this.ensureEnvironment(name)
    if (token !== this.previewToken) return false
    if (!env.compiled && typeof this.gl.compileAsync === 'function') {
      try {
        await this.gl.compileAsync(env.scene, this.eye)
      } catch {}
      env.compiled = true
    }
    if (token !== this.previewToken) return false
    this.applyEnvironment(name, env, { forMatch: false })
    return true
  }
  scheduleIdlePrewarm() {
    if (this.idlePrewarmStarted) return
    this.idlePrewarmStarted = true
    const runIdle = (fn, delayMs) => {
      if (typeof requestIdleCallback === 'function') {
        setTimeout(() => requestIdleCallback(() => fn(), { timeout: 1500 }), delayMs)
      } else {
        setTimeout(fn, delayMs)
      }
    }
    // Warm match-only combat assets in tiny <12ms idle slices so lobby stays locked at 60 FPS!
    runIdle(() => { try { prewarmBulletDecalKind('concrete') } catch {} }, 550)
    runIdle(() => { try { prewarmBulletDecalKind('metal') } catch {} }, 800)
    runIdle(() => { try { prewarmBulletDecalKind('wood') } catch {} }, 1050)
    runIdle(() => { try { smokeCloudTexture() } catch {} }, 1300)
    runIdle(() => { try { prewarmWeaponSurface('metal') } catch {} }, 1500)
    runIdle(() => { try { prewarmWeaponSurface('walnut') } catch {} }, 1700)
    runIdle(() => { try { prewarmWeaponSurface('grip') } catch {} }, 1900)
    runIdle(() => { try { prewarmWeaponSurface('fabric') } catch {} }, 2100)
    runIdle(() => { try { prewarmWeaponSurface('polymer') } catch {} }, 2300)
    runIdle(() => { try { this.ensureBombRig() } catch {} }, 2550)
    runIdle(() => { loadSurfaceTextures(['sand', 'wood']).catch(() => {}) }, 2800)
  }
  desiredMsaaSamples() {
    if (this.quality === 'low') return 0
    const dpr = typeof devicePixelRatio === 'number' ? devicePixelRatio : 1
    if (this.quality === 'medium') return Math.min(2, this.maxSamples)
    // Retina displays (DPR >= 1.75) already supersample heavily; 2x MSAA + CAS matches 4x at ~35% lower bandwidth!
    return Math.min(dpr >= 1.75 ? 2 : 4, this.maxSamples)
  }
  syncFrameSamples() {
    const desired = this.desiredMsaaSamples()
    if (this.frame.samples === desired) return
    const prev = this.frame
    this.frame = new T.WebGLRenderTarget(prev.width, prev.height, { ...this.rtOpts, samples: desired })
    this.finishMat.uniforms.image.value = this.frame.texture
    prev.dispose()
  }
  setQuality(level) {
    if (!['low', 'medium', 'high'].includes(level)) return
    this.quality = level
    this.dynamicScale = 1.0
    this.drsLowTime = 0
    this.drsHighTime = 0
    this.drsCooldown = 0
    try {
      localStorage.setItem('nightshift.arena.quality', level)
    } catch {}
    for (const env of this.environments.values()) env.update?.setQuality?.(level)
    this.syncFrameSamples()
    this.resize()
    this.gl.shadowMap.needsUpdate = true
  }
  setFinish(id) {
    this.finishId = id || 'steel'
    applyRankFinish(this.finishId)
  }
  setKnife(id) {
    const next = sanitizeKnife(id)
    if (next !== this.knifeId) {
      this.knifeId = next
      if (this.lastRigGunSlot === KNIFE_SLOT) this.triggerKnifeDraw()
    }
  }
  triggerKnifeDraw() {
    this.knifeDrawAge = 0
    this.knifeInspectAge = 9
    this.knifeSwingAge = 9
  }
  triggerKnifeSwing(heavy = false) {
    this.knifeSwingAge = 0
    this.knifeSwingHeavy = !!heavy
    this.knifeSwingDur = heavy ? KNIFE_HEAVY_DUR : KNIFE_SLASH_DUR
    if (!heavy) {
      this.knifeSwingCombo = nextKnifeComboStep(this.knifeMotion, this.knifeTime)
    }
    this.knifeDrawAge = 9
    this.knifeInspectAge = 9
  }
  triggerKnifeInspect() {
    if (this.knifeSwingAge < this.knifeSwingDur * 0.65) return
    this.knifeDrawAge = 9
    this.knifeInspectAge = 0
  }
  triggerGunDraw() {
    this.gunDrawAge = 0
    this.gunInspectAge = 9
  }
  triggerGunInspect() {
    this.gunDrawAge = 9
    this.gunInspectAge = 0
  }
  ensureKnifeViewModel(rawId) {
    const id = sanitizeKnife(rawId)
    let model = this.knifeModels.get(id)
    if (!model) {
      model = knifeModel(this.rig, id, true)
      model.visible = false
      this.knifeModels.set(id, model)
    }
    return model
  }
  studio() {
    if (!this.marketStudio) this.marketStudio = new MarketStudio(this.gl)
    return this.marketStudio
  }
  warmupVfx(scene, pool) {
    // Force WebGL2 / ANGLE-Metal to compile all RGBA16F + MSAA explosion & instanced combat PSOs & upload textures
    // once at map load (microscopic sub-pixel draw) so mid-match shots & blasts have 0ms compile hitch!
    try {
      if (this.frame.width < 4 || this.frame.height < 4) this.frame.setSize(64, 64)
      const prevPos = this.eye.position.clone()
      const prevRot = this.eye.rotation.clone()
      this.eye.position.set(0, 6, 0)
      this.eye.rotation.set(0, 0, 0, 'YXZ')
      this.eye.updateMatrixWorld()

      const f0 = pool.frags[0]
      const fl0 = pool.flashes[0]
      const sp0 = pool.smokePops[0]
      const p0 = pool.hitPuffs[0]
      const warmList = [
        f0.root,
        fl0.root,
        sp0.root,
        p0,
        pool.tracerCoreMesh,
        pool.tracerGlowMesh,
        pool.impactSparkMesh,
        ...(pool.decals ? [pool.decals.concrete.mesh, pool.decals.metal.mesh, pool.decals.wood.mesh] : []),
        ...(scene.userData?.warmupMeshes || [])
      ]
      const saved = warmList.map((obj) => ({
        obj,
        vis: obj.visible,
        px: obj.position.x,
        py: obj.position.y,
        pz: obj.position.z,
        sx: obj.scale.x,
        sy: obj.scale.y,
        sz: obj.scale.z
      }))
      f0.core.visible = f0.wave.visible = f0.sparksMesh.visible = f0.smoke.visible = true
      for (const l of f0.lobes) l.mesh.visible = true
      f0.coreMat.opacity = f0.lobeMat.opacity = f0.waveMat.opacity = f0.sparkMat.opacity = f0.smokeMat.opacity = 0.05
      fl0.coreMat.opacity = fl0.haloMat.opacity = 0.05
      sp0.popMat.opacity = 0.05
      p0.material.opacity = 0.05
      sparkDummy.position.set(0, 6, -2.5)
      sparkDummy.rotation.set(0, 0, 0)
      sparkDummy.scale.setScalar(0.001)
      sparkDummy.updateMatrix()
      pool.tracerCoreMesh.setMatrixAt(0, sparkDummy.matrix)
      pool.tracerGlowMesh.setMatrixAt(0, sparkDummy.matrix)
      pool.impactSparkMesh.setMatrixAt(0, sparkDummy.matrix)
      pool.tracerCoreMesh.instanceMatrix.needsUpdate = true
      pool.tracerGlowMesh.instanceMatrix.needsUpdate = true
      pool.impactSparkMesh.instanceMatrix.needsUpdate = true
      if (pool.decals) {
        for (const dp of [pool.decals.concrete, pool.decals.metal, pool.decals.wood]) {
          dp.mesh.setMatrixAt(0, sparkDummy.matrix)
          dp.mesh.instanceMatrix.needsUpdate = true
        }
      }
      for (const item of saved) {
        item.obj.visible = true
        if (
          item.obj.parent === scene &&
          item.obj !== pool.tracerCoreMesh &&
          item.obj !== pool.tracerGlowMesh &&
          item.obj !== pool.impactSparkMesh &&
          item.obj !== pool.decals?.concrete?.mesh &&
          item.obj !== pool.decals?.metal?.mesh &&
          item.obj !== pool.decals?.wood?.mesh
        ) {
          item.obj.position.set(0, 6, -2.5)
          item.obj.scale.setScalar(0.001)
        }
      }
      const prevShadow = this.gl.shadowMap.needsUpdate
      this.gl.shadowMap.needsUpdate = false
      this.gl.setRenderTarget(this.frame)
      this.gl.clear()
      this.gl.render(scene, this.eye)
      this.gl.setRenderTarget(null)
      this.gl.shadowMap.needsUpdate = prevShadow

      pool.tracerCoreMesh.setMatrixAt(0, _zeroMat)
      pool.tracerGlowMesh.setMatrixAt(0, _zeroMat)
      pool.impactSparkMesh.setMatrixAt(0, _zeroMat)
      pool.tracerCoreMesh.instanceMatrix.needsUpdate = true
      pool.tracerGlowMesh.instanceMatrix.needsUpdate = true
      pool.impactSparkMesh.instanceMatrix.needsUpdate = true
      if (pool.decals) {
        for (const dp of [pool.decals.concrete, pool.decals.metal, pool.decals.wood]) {
          dp.mesh.setMatrixAt(0, _zeroMat)
          dp.mesh.instanceMatrix.needsUpdate = true
        }
      }
      for (const item of saved) {
        item.obj.visible = item.vis
        item.obj.position.set(item.px, item.py, item.pz)
        item.obj.scale.set(item.sx, item.sy, item.sz)
      }
      f0.coreMat.opacity = f0.lobeMat.opacity = f0.waveMat.opacity = f0.sparkMat.opacity = f0.smokeMat.opacity = 0
      fl0.coreMat.opacity = fl0.haloMat.opacity = 0
      sp0.popMat.opacity = 0
      p0.material.opacity = 0
      this.eye.position.copy(prevPos)
      this.eye.rotation.copy(prevRot)
      this.eye.updateMatrixWorld()
    } catch {
      /* Safe no-op in headless/non-WebGL environments */
    }
  }
  warmupHandBombRig() {
    // Pre-compile all 1st-person C4 planting, defusal kit & instanced shell PBR shaders once at startup!
    try {
      if (!this.bombRig) return
      if (this.frame.width < 4 || this.frame.height < 4) this.frame.setSize(64, 64)
      const prevRigPos = this.rig.position.clone()
      const prevRigScale = this.rig.scale.clone()
      const prevVis = this.bombRig.root.visible
      const prevPlantVis = this.bombRig.plantGroup.visible
      const prevDefuseVis = this.bombRig.defuseGroup.visible
      const prevShellVis = this.shellInst.visible

      this.rig.position.set(0, 0, -0.5)
      this.rig.scale.setScalar(0.001)
      this.bombRig.root.visible = true
      this.bombRig.plantGroup.visible = true
      this.bombRig.defuseGroup.visible = true
      this.shellInst.visible = true
      sparkDummy.position.set(0, 0, 0)
      sparkDummy.rotation.set(0, 0, 0)
      sparkDummy.scale.setScalar(0.01)
      sparkDummy.updateMatrix()
      this.shellInst.setMatrixAt(0, sparkDummy.matrix)
      this.shellInst.instanceMatrix.needsUpdate = true
      this.rig.updateMatrixWorld(true)

      this.gl.setRenderTarget(this.frame)
      this.gl.clear()
      this.gl.render(this.handScene, this.handEye)
      this.gl.setRenderTarget(null)

      this.shellInst.setMatrixAt(0, _zeroMat)
      this.shellInst.instanceMatrix.needsUpdate = true
      this.shellInst.visible = prevShellVis
      this.bombRig.root.visible = prevVis
      this.bombRig.plantGroup.visible = prevPlantVis
      this.bombRig.defuseGroup.visible = prevDefuseVis
      this.rig.position.copy(prevRigPos)
      this.rig.scale.copy(prevRigScale)
      this.rig.updateMatrixWorld(true)
    } catch {
      /* Safe no-op in headless/non-WebGL environments */
    }
  }
  clearGrenadeVisuals() {
    for (const item of this.worldNades?.values() || []) {
      item.mesh.removeFromParent()
    }
    this.worldNades?.clear()
    for (const sm of this.worldSmokes?.values() || []) {
      sm.root.visible = false
      sm.active = false
    }
    if (this.vfxPool) {
      for (const f of this.vfxPool.frags) {
        f.active = false
        f.root.visible = false
      }
      for (const fl of this.vfxPool.flashes) {
        fl.active = false
        fl.root.visible = false
      }
      for (const sp of this.vfxPool.smokePops) {
        sp.active = false
        sp.root.visible = false
      }
      for (const hp of this.vfxPool.hitPuffs) hp.visible = false
      for (const ts of this.vfxPool.traceSlots) {
        ts.active = false
        ts.puff = null
      }
      this.vfxPool.tracerCoreMesh.visible = false
      this.vfxPool.tracerGlowMesh.visible = false
      this.vfxPool.impactSparkMesh.visible = false
      clearBulletDecals(this.vfxPool)
    }
    if (this.blastLight) this.blastLight.intensity = 0
    this.blastLightAge = 9
    this.decalRound = null
  }
  triggerThrow(type) {
    this.nadeThrowAge = 0
    this.nadeThrowType = type || 'frag'
  }
  grenadeEffect(e) {
    if (!e?.pos || !this.scene || !this.vfxPool) return
    const [x, y, z] = e.pos
    if (e.kind === 'nade-frag') {
      const slot = this.vfxPool.frags[this.vfxPool.fragCursor]
      this.vfxPool.fragCursor = (this.vfxPool.fragCursor + 1) % this.vfxPool.frags.length
      slot.active = true
      slot.age = 0
      slot.dur = 1.35
      slot.root.position.set(x, y, z)
      slot.root.visible = true

      slot.core.visible = true
      slot.core.scale.setScalar(0.55)
      slot.coreMat.opacity = 1

      slot.lobeMat.opacity = 0.88
      for (let i = 0; i < slot.lobes.length; i++) {
        const l = slot.lobes[i]
        l.mesh.visible = true
        l.mesh.position.set(0, 0.35, 0)
        l.mesh.scale.setScalar(0.65)
      }

      slot.wave.visible = true
      slot.wave.scale.setScalar(0.75)
      slot.waveMat.opacity = 0.82

      slot.sparksMesh.visible = true
      slot.sparkMat.opacity = 1
      for (let i = 0; i < slot.sparks.length; i++) {
        const a = (i / slot.sparks.length) * Math.PI * 2 + (Math.random() - 0.5) * 0.42
        const spd = 6 + Math.random() * 9.5
        const sp = slot.sparks[i]
        sp.x = 0
        sp.y = 0.15
        sp.z = 0
        sp.vx = Math.cos(a) * spd
        sp.vy = 3.5 + Math.random() * 6.2
        sp.vz = Math.sin(a) * spd
        sparkDummy.position.set(0, 0.15, 0)
        sparkDummy.scale.setScalar(1.35)
        sparkDummy.updateMatrix()
        slot.sparksMesh.setMatrixAt(i, sparkDummy.matrix)
      }
      slot.sparksMesh.instanceMatrix.needsUpdate = true

      slot.smoke.visible = true
      slot.smoke.position.set(0, 0.55, 0)
      slot.smoke.scale.setScalar(1.35)
      slot.smokeMat.opacity = 0.62

      if (this.blastLight) {
        this.blastLight.color.set('#ff8c38')
        this.blastLight.position.set(x, y + 0.65, z)
        this.blastLight.distance = 24
        this.blastLightPeak = 30
        this.blastLightDur = 0.42
        this.blastLightAge = 0
        this.blastLight.intensity = 30
      }

      // Distance-scaled explosive camera trauma shake!
      const dist = this.eye.position.distanceTo(slot.root.position)
      if (dist < 24) {
        const amt = Math.pow(Math.max(0, 1 - dist / 24), 1.45)
        this.shake = Math.min(1.1, Math.max(this.shake, amt * 1.05))
      }
    } else if (e.kind === 'nade-flash') {
      const slot = this.vfxPool.flashes[this.vfxPool.flashCursor]
      this.vfxPool.flashCursor = (this.vfxPool.flashCursor + 1) % this.vfxPool.flashes.length
      slot.active = true
      slot.age = 0
      slot.dur = 0.4
      slot.root.position.set(x, y, z)
      slot.root.visible = true
      slot.core.scale.setScalar(0.5)
      slot.coreMat.opacity = 1
      slot.halo.scale.setScalar(4.0)
      slot.haloMat.opacity = 0.92
      if (this.blastLight) {
        this.blastLight.color.set('#e8fbff')
        this.blastLight.position.set(x, y + 0.35, z)
        this.blastLight.distance = 28
        this.blastLightPeak = 34
        this.blastLightDur = 0.34
        this.blastLightAge = 0
        this.blastLight.intensity = 34
      }
    } else if (e.kind === 'nade-smoke') {
      const slot = this.vfxPool.smokePops[this.vfxPool.smokePopCursor]
      this.vfxPool.smokePopCursor = (this.vfxPool.smokePopCursor + 1) % this.vfxPool.smokePops.length
      slot.active = true
      slot.age = 0
      slot.dur = 0.65
      slot.root.position.set(x, y + 0.15, z)
      slot.root.visible = true
      slot.pop.position.set(0, 0, 0)
      slot.pop.scale.setScalar(1.4)
      slot.popMat.opacity = 0.62
    }
  }
  syncGrenades(match, now, dt, time) {
    // 1. Flying & bouncing 3D grenade canisters (reuses scratch Set -> zero per-frame allocations!)
    const activeNades = _activeNadesSet
    activeNades.clear()
    const lerpK = 1 - Math.exp(-dt * 24)
    for (const g of match?.grenades || []) {
      activeNades.add(g.id)
      let item = this.worldNades.get(g.id)
      if (!item) {
        const mesh = grenadeModel(this.scene, g.type, false)
        mesh.position.set(g.x, g.y, g.z)
        item = { mesh, type: g.type }
        this.worldNades.set(g.id, item)
      }
      if (item.mesh.parent !== this.scene) this.scene.add(item.mesh)
      item.mesh.position.x += (g.x - item.mesh.position.x) * lerpK
      item.mesh.position.y += (g.y - item.mesh.position.y) * lerpK
      item.mesh.position.z += (g.z - item.mesh.position.z) * lerpK
      const spin = g.spin || 0
      item.mesh.rotation.set(spin, spin * 0.65, spin * 0.42)
    }
    for (const [gid, item] of this.worldNades) {
      if (!activeNades.has(gid)) {
        item.mesh.removeFromParent()
        this.worldNades.delete(gid)
      }
    }

    // 2. Ultra-thick impenetrable volumetric smoke clouds (sculpted cauliflower 3D core + dense cumulus skirt)
    const activeSmokes = _activeSmokesSet
    activeSmokes.clear()
    const puffLimit = this.quality === 'low' ? 16 : 24
    const smokeTex = smokeCloudTexture()
    for (const sm of match?.smokes || []) {
      const r = smokeRadiusAt(sm, now)
      const op = smokeOpacityAt(sm, now)
      if (op <= 0.005) continue
      activeSmokes.add(sm.id)
      let cloud = this.worldSmokes.get(sm.id)
      if (!cloud) {
        for (const [oldId, oldCloud] of this.worldSmokes) {
          if (!oldCloud.active) {
            this.worldSmokes.delete(oldId)
            cloud = oldCloud
            this.worldSmokes.set(sm.id, cloud)
            break
          }
        }
      }
      if (!cloud) {
        const root = group(this.scene, sm.x, sm.y, sm.z)
        // 3 shared Lambert shades across 9 interlocked cauliflower cloud lobes (zero see-through, early-Z occlusion!)
        const coreMats = ['#667478', '#839195', '#a4b2b5'].map(
          (col) =>
            new T.MeshLambertMaterial({
              color: col,
              transparent: true,
              opacity: 0,
              depthWrite: true,
              side: T.DoubleSide,
              forceSinglePass: true
            })
        )
        const cores = []
        const coreSpecs = [
          // Massive central cauldron
          [0, 0.34, 0, 0.74, 1],
          // 5 airtight floor-hugging base billows (zero crouch-peek gaps along the ground!)
          [0.4, 0.22, 0.14, 0.58, 0],
          [-0.38, 0.22, 0.2, 0.58, 0],
          [0.14, 0.22, -0.4, 0.58, 0],
          [-0.24, 0.22, -0.34, 0.56, 1],
          [0.24, 0.24, 0.36, 0.56, 1],
          // 3 towering upper cumulus crowns blocking jump-peeks & L2 balconies
          [0.16, 0.58, 0.1, 0.52, 2],
          [-0.18, 0.56, -0.08, 0.52, 2],
          [0.02, 0.66, -0.04, 0.48, 2]
        ]
        for (let i = 0; i < coreSpecs.length; i++) {
          const [ox, oy, oz, sc, shadeIdx] = coreSpecs[i]
          const mesh = new T.Mesh(smokeCoreGeo, coreMats[shadeIdx])
          // Render right after opaque geometry & write depth so rear tracers/puffs are 100% occluded!
          mesh.renderOrder = -1
          root.add(mesh)
          cores.push({ mesh, ox, oy, oz, sc, phase: i * 1.37 + (sm.id || 0) * 0.6 })
        }

        // 3 shared dense cumulus sprite materials across 24 thick billowing perimeter puffs
        const puffMats = ['#707e82', '#92a0a4', '#b4c2c5'].map(
          (col) =>
            new T.SpriteMaterial({
              map: smokeTex,
              color: col,
              transparent: true,
              opacity: 0,
              depthWrite: false
            })
        )
        const puffs = []
        const count = 24
        for (let i = 0; i < count; i++) {
          const tier = i < 8 ? 0 : i < 16 ? 1 : 2
          const ring = tier === 0 ? 0.34 : tier === 1 ? 0.62 : 0.84
          const a = i * 2.39996 + (sm.id || 0) * 0.7
          const elev =
            tier === 0 ? 0.14 + (i % 3) * 0.16 : tier === 1 ? 0.16 + (i % 4) * 0.15 : 0.12 + (i % 3) * 0.16
          const mat = puffMats[tier === 0 ? 0 : i % 2 ? 2 : 1]
          const sprite = new T.Sprite(mat)
          sprite.renderOrder = 1 + tier
          root.add(sprite)
          puffs.push({
            sprite,
            tier,
            ring,
            a,
            elev,
            baseScale: tier === 0 ? 1.66 : tier === 1 ? 1.48 + (i % 3) * 0.12 : 1.34 + (i % 3) * 0.12,
            phase: i * 1.13 + (sm.id || 0) * 0.9
          })
        }
        cloud = { root, cores, coreMats, puffs, puffMats }
        this.worldSmokes.set(sm.id, cloud)
      }
      if (cloud.root.parent !== this.scene) this.scene.add(cloud.root)
      cloud.root.visible = true
      cloud.active = true
      cloud.root.position.set(sm.x, sm.y, sm.z)
      const coreOp = Math.min(1, op * 1.18)
      const coreDepth = op > 0.32
      for (let i = 0; i < cloud.coreMats.length; i++) {
        cloud.coreMats[i].opacity = coreOp
        cloud.coreMats[i].depthWrite = coreDepth
      }
      for (let i = 0; i < cloud.cores.length; i++) {
        const cm = cloud.cores[i]
        const w = time * 0.28 + cm.phase
        cm.mesh.position.set(
          cm.ox * r + Math.sin(w) * 0.18,
          Math.max(0.32, cm.oy * r + Math.cos(w * 0.8) * 0.12),
          cm.oz * r + Math.cos(w) * 0.18
        )
        const s = Math.max(0.25, r * cm.sc * (0.97 + 0.045 * Math.sin(w * 1.15)))
        cm.mesh.scale.set(s, s * 0.86, s)
        cm.mesh.rotation.set(Math.sin(w * 0.35) * 0.25, w * 0.32, Math.cos(w * 0.3) * 0.2)
      }
      cloud.puffMats[0].opacity = Math.min(1, op * 1.15)
      cloud.puffMats[1].opacity = Math.min(1, op * 1.1)
      cloud.puffMats[2].opacity = Math.min(1, op * 1.04)
      for (let i = 0; i < cloud.puffs.length; i++) {
        const p = cloud.puffs[i]
        p.sprite.visible = i < puffLimit
        if (!p.sprite.visible) continue
        const swirl = time * (p.tier === 0 ? 0.2 : 0.3) + p.phase
        const rad = r * p.ring
        p.sprite.position.set(
          Math.cos(p.a + swirl * 0.22) * rad + Math.sin(swirl) * 0.28,
          Math.max(0.35, r * p.elev + Math.sin(swirl * 0.85) * 0.2),
          Math.sin(p.a + swirl * 0.22) * rad + Math.cos(swirl * 0.9) * 0.28
        )
        const s = Math.max(0.55, r * p.baseScale * (0.95 + 0.07 * Math.sin(swirl * 1.1)))
        p.sprite.scale.set(s, s * 0.9, 1)
      }
    }
    for (const [sid, cloud] of this.worldSmokes) {
      if (!activeSmokes.has(sid)) {
        cloud.root.visible = false
        cloud.active = false
        // Keep up to 3 idle smoke rigs pooled (zero shader deletion via dispose()!)
        if (this.worldSmokes.size > 4) {
          cloud.root.removeFromParent()
          for (const m of cloud.coreMats || []) m.dispose()
          for (const m of cloud.puffMats || []) m.dispose()
          this.worldSmokes.delete(sid)
        }
      }
    }

    // 3. Pooled explosion light decay (zero runtime scene light add/remove!)
    if (this.blastLight && this.blastLightAge < this.blastLightDur) {
      this.blastLightAge += dt
      const lf = Math.min(1, this.blastLightAge / Math.max(0.05, this.blastLightDur))
      this.blastLight.intensity = Math.max(0, this.blastLightPeak * Math.pow(1 - lf, 2.1))
    } else if (this.blastLight && this.blastLight.intensity > 0) {
      this.blastLight.intensity = 0
    }

    // 4. Pooled zero-allocation detonation bursts (Frag InstancedMesh sparks + early layer culling!)
    const pool = this.vfxPool
    if (pool) {
      for (const b of pool.frags) {
        if (!b.active) continue
        b.age += dt
        if (b.age >= b.dur) {
          b.active = false
          b.root.visible = false
          continue
        }
        const f = b.age / b.dur
        // Tight white-hot core flash (culled cleanly after f >= 0.28 -> zero overdraw!)
        const coreOp = Math.max(0, 1 - f * 3.6)
        b.core.visible = coreOp > 0.015
        if (b.core.visible) {
          b.core.scale.setScalar(0.55 + Math.sin(Math.min(1, f * 3.8) * Math.PI * 0.5) * 1.95)
          b.coreMat.opacity = coreOp
        }
        // 3 fiery fireball lobes (culled cleanly after f >= 0.65 -> cuts MSAA fill-rate by ~75%!)
        const lobeOp = Math.max(0, (1 - f * 1.54) * 0.86)
        const showLobes = lobeOp > 0.015
        b.lobeMat.opacity = lobeOp
        for (let j = 0; j < b.lobes.length; j++) {
          const l = b.lobes[j]
          l.mesh.visible = showLobes
          if (!showLobes) continue
          const rad = (0.55 + f * 3.4) * l.r
          l.mesh.position.set(Math.cos(l.a) * rad * 0.52, f * 2.25 + l.r * 0.55, Math.sin(l.a) * rad * 0.52)
          l.mesh.scale.setScalar(0.65 + f * 1.55)
        }
        // Crisp ground shockwave ring (culled cleanly after f >= 0.52!)
        const waveOp = Math.max(0, (1 - f * 1.92) * 0.74)
        b.wave.visible = waveOp > 0.015
        if (b.wave.visible) {
          b.wave.scale.setScalar(0.75 + f * 9.2)
          b.waveMat.opacity = waveOp
        }
        // Single InstancedMesh draw call for all 14 shrapnel sparks (culled after f >= 0.68!)
        const sparkOp = Math.max(0, 1 - f * 1.48)
        b.sparksMesh.visible = sparkOp > 0.015
        if (b.sparksMesh.visible) {
          b.sparkMat.opacity = sparkOp
          const spScale = Math.max(0.15, 1.35 * (1 - f * 0.6))
          for (let j = 0; j < b.sparks.length; j++) {
            const sp = b.sparks[j]
            sp.vy -= 14 * dt
            sp.x += sp.vx * dt
            sp.y = Math.max(0.05, sp.y + sp.vy * dt)
            sp.z += sp.vz * dt
            sparkDummy.position.set(sp.x, sp.y, sp.z)
            sparkDummy.scale.setScalar(spScale)
            sparkDummy.updateMatrix()
            b.sparksMesh.setMatrixAt(j, sparkDummy.matrix)
          }
          b.sparksMesh.instanceMatrix.needsUpdate = true
        }
        // Compact rising blast smoke puff
        const smokeOp = Math.max(0, (1 - f) * 0.58)
        b.smoke.visible = smokeOp > 0.015
        if (b.smoke.visible) {
          b.smoke.position.y += dt * 1.55
          b.smoke.scale.setScalar(1.35 + f * 3.15)
          b.smokeMat.opacity = smokeOp
        }
      }
      for (const b of pool.flashes) {
        if (!b.active) continue
        b.age += dt
        if (b.age >= b.dur) {
          b.active = false
          b.root.visible = false
          continue
        }
        const f = b.age / b.dur
        b.core.scale.setScalar(0.5 + f * 3.2)
        b.coreMat.opacity = Math.max(0, 1 - f * 1.65)
        b.halo.scale.setScalar(3.4 + f * 7.2)
        b.haloMat.opacity = Math.max(0, (1 - f) * 0.92)
      }
      for (const b of pool.smokePops) {
        if (!b.active) continue
        b.age += dt
        if (b.age >= b.dur) {
          b.active = false
          b.root.visible = false
          continue
        }
        const f = b.age / b.dur
        b.pop.position.y += dt * 1.35
        b.pop.scale.setScalar(1.3 + f * 3.6)
        b.popMat.opacity = Math.max(0, (1 - f) * 0.58)
      }
    }
  }
  resize() {
    const w = innerWidth,
      h = innerHeight,
      cap = this.quality === 'low' ? 1.0 : this.quality === 'medium' ? 1.38 : 1.8,
      baseRatio = Math.min(devicePixelRatio || 1, cap, 2160 / Math.max(1, w)),
      ratio = Math.max(0.65, baseRatio * this.dynamicScale)
    this.gl.setPixelRatio(baseRatio)
    this.gl.setSize(w, h, false)
    const rw = Math.max(1, Math.round(w * ratio)),
      rh = Math.max(1, Math.round(h * ratio))
    if (this.frame.width !== rw || this.frame.height !== rh) {
      this.frame.setSize(rw, rh)
      const bw = Math.max(1, Math.floor(rw / 4)),
        bh = Math.max(1, Math.floor(rh / 4))
      this.glowA.setSize(bw, bh)
      this.glowB.setSize(bw, bh)
      const cw = Math.max(1, Math.floor(rw / 8)),
        ch = Math.max(1, Math.floor(rh / 8))
      this.glowC.setSize(cw, ch)
      this.glowD.setSize(cw, ch)
      this.finishMat.uniforms.uTexel.value.set(1 / rw, 1 / rh)
    }
    this.finishMat.uniforms.uAspect.value = w / Math.max(1, h)
    this.eye.aspect = this.handEye.aspect = w / Math.max(1, h)
    this.eye.updateProjectionMatrix()
    this.handEye.updateProjectionMatrix()
  }
  stepDynamicResolution(dt, overview) {
    // Smooth hysteresis Dynamic Resolution Scaling (DRS): stays 100% native when FPS >= 55;
    // gently trims internal RT scale (0.76..1.0) only under sustained GPU load while CAS keeps output sharp!
    if (overview || dt <= 0.001 || dt > 0.12) return
    this.emaDt += (dt - this.emaDt) * 0.08
    this.drsCooldown = Math.max(0, this.drsCooldown - dt)
    if (this.emaDt > 1 / 46) {
      this.drsLowTime += dt
      this.drsHighTime = 0
      if (this.drsLowTime >= 1.4 && this.drsCooldown <= 0 && this.dynamicScale > 0.76) {
        this.dynamicScale = Math.max(0.76, +(this.dynamicScale - 0.08).toFixed(2))
        this.drsLowTime = 0
        this.drsCooldown = 1.6
        this.resize()
      }
    } else if (this.emaDt < 1 / 56) {
      this.drsHighTime += dt
      this.drsLowTime = 0
      if (this.drsHighTime >= 2.8 && this.drsCooldown <= 0 && this.dynamicScale < 1.0) {
        this.dynamicScale = Math.min(1.0, +(this.dynamicScale + 0.08).toFixed(2))
        this.drsHighTime = 0
        this.drsCooldown = 1.8
        this.resize()
      }
    } else {
      this.drsLowTime = Math.max(0, this.drsLowTime - dt * 0.5)
      this.drsHighTime = Math.max(0, this.drsHighTime - dt * 0.5)
    }
  }
  ejectShell(modelIndex) {
    const slot = this.shellSlots[this.shellCursor]
    this.shellCursor = (this.shellCursor + 1) % MAX_SHELLS
    const pose = weaponPose[modelIndex] || weaponPose[0]
    slot.active = true
    slot.age = 0
    slot.px = 0.032
    slot.py = pose.muzzle[1] + 0.01
    slot.pz = pose.muzzle[2] * 0.28
    slot.vx = 0.75 + Math.random() * 0.35
    slot.vy = 0.65 + Math.random() * 0.28
    slot.vz = 0.15 + Math.random() * 0.2
    slot.rx = Math.PI / 2
    slot.ry = 0.2
    slot.rz = 0.3
    slot.sx = 14 + Math.random() * 12
    slot.sy = 9 + Math.random() * 10
    slot.sz = 18 + Math.random() * 14
  }
  shot(e, local) {
    if (e.melee) {
      if (local) {
        this.triggerKnifeSwing(!!e.heavy)
      } else {
        for (const a of this.avatars.values()) {
          if (a.owner === e.id && a.root.visible) {
            a.meleeSwing = 1
            a.meleeHeavy = !!e.heavy
            break
          }
        }
      }
      if (e.hit || e.surface || e.boatHit || e.heliHit) {
        this.emitMeleeImpact(e)
      }
      return
    }
    this.pendingShots.push({ e, local })
    if (local) {
      this.kick = 1
      this.gunInspectAge = 9
      triggerGunKick(this.gunMotion, {
        isCarbine: (e.weapon ?? e.gun) === 0,
        ads: this.focus
      })
      this.flash.rotation.z = Math.random() * Math.PI * 2
      this.smokeAge = 0
      this.ejectShell(e.weapon ?? e.gun)
    }
  }
  emitMeleeImpact(e) {
    if (e.id === this.cameraOwner && (e.hit || e.surface || e.boatHit || e.heliHit)) {
      registerKnifeHitImpact(this.knifeMotion, !!e.heavy || !!e.backstab)
      this.shake = Math.max(this.shake, e.backstab ? 0.34 : e.heavy ? 0.22 : e.hit ? 0.13 : 0.08)
    }
    const pool = this.vfxPool
    if (!pool || !e.end) return
    const end = _tmpV2.set(e.end[0], e.end[1], e.end[2])
    const start = _tmpV1.set(e.origin[0], e.origin[1], e.origin[2])
    const delta = _tmpV3.copy(end).sub(start)
    const dist = delta.length()
    if (dist > 1e-4) delta.divideScalar(dist)
    else delta.set(0, 0, -1)

    const slot = pool.traceSlots[pool.traceCursor]
    pool.traceCursor = (pool.traceCursor + 1) % MAX_TRACERS
    if (slot.puff) slot.puff.visible = false
    slot.active = true
    slot.hit = !!e.hit
    slot.start.copy(end)
    slot.end.copy(end)
    slot.delta.copy(delta)
    slot.quat.identity()
    slot.distance = 0
    // Start immediately at impact phase (no bullet tracer streak!)
    slot.flight = 0
    slot.age = 0

    const sparkCol = e.hit
      ? _sparkHitColor
      : e.surface === 'metal' || e.boatHit || e.heliHit
        ? _sparkMetalColor
        : e.surface === 'wood'
          ? _sparkWoodColor
          : _sparkWallColor
    const baseIdx = slot.idx * SPARKS_PER_SHOT
    for (let i = 0; i < SPARKS_PER_SHOT; i++) {
      const sp = slot.sparks[i]
      sp.px = end.x
      sp.py = end.y
      sp.pz = end.z
      sp.vx = (Math.random() - 0.5) * 3.2 - delta.x * 1.4
      sp.vy = (0.25 + Math.random() * 0.8) * 2.8 - delta.y * 1.2
      sp.vz = (Math.random() - 0.5) * 3.2 - delta.z * 1.4
      pool.impactSparkMesh.setColorAt(baseIdx + i, sparkCol)
    }
    if (pool.impactSparkMesh.instanceColor) pool.impactSparkMesh.instanceColor.needsUpdate = true

    let puff = null
    if (pool.hitPuffs?.length) {
      puff = pool.hitPuffs[pool.hitPuffCursor]
      pool.hitPuffCursor = (pool.hitPuffCursor + 1) % pool.hitPuffs.length
      puff.material.color.set(e.hit ? '#c45b44' : e.surface === 'metal' ? '#a6b2b8' : '#cfc8ba')
      puff.material.opacity = e.hit ? 0.48 : 0.36
      puff.position.copy(end).addScaledVector(delta, -0.06)
      puff.scale.setScalar(0.12)
      puff.visible = true
    }
    slot.puff = puff
  }
  emitTracer(e, local) {
    const pool = this.vfxPool
    if (!pool) return
    const model = e.weapon ?? e.gun
    const start = _tmpV1.set(e.origin[0], e.origin[1], e.origin[2])
    const end = _tmpV2.set(e.end[0], e.end[1], e.end[2])
    if (local) {
      this.rig.updateWorldMatrix(true, false)
      start.fromArray(weaponPose[model].muzzle).applyMatrix4(this.rig.matrixWorld)
      const fovScale =
        this.handEye.projectionMatrix.elements[5] / this.eye.projectionMatrix.elements[5]
      start.x *= fovScale
      start.y *= fovScale
      // Guard point-blank shots so tracers never fire backwards (zero Matrix4/Vector3 allocation!)
      _tmpM4.copy(this.eye.matrixWorld).invert()
      const endLocal = _tmpV3.copy(end).applyMatrix4(_tmpM4)
      if (endLocal.z > start.z - 0.18) {
        if (endLocal.z > -0.22) start.set(start.x * 0.25, start.y * 0.25, -0.05)
        else start.z = endLocal.z + 0.14
      }
      start.applyMatrix4(this.eye.matrixWorld)
    } else {
      let avatar = null
      for (const a of this.avatars.values()) {
        if (a.owner === e.id && a.root.visible) {
          avatar = a
          break
        }
      }
      if (avatar) {
        modelFor(avatar.props, avatar.figure, model).localToWorld(
          start.fromArray(weaponPose[model].muzzle)
        )
        avatar.kick = 1
      }
    }
    const delta = _tmpV3.copy(end).sub(start)
    const distance = delta.length()
    if (distance < 0.01) return
    delta.divideScalar(distance)

    const slot = pool.traceSlots[pool.traceCursor]
    pool.traceCursor = (pool.traceCursor + 1) % MAX_TRACERS
    if (slot.puff) slot.puff.visible = false
    slot.active = true
    slot.hit = !!e.hit
    slot.start.copy(start)
    slot.end.copy(end)
    slot.delta.copy(delta)
    slot.quat.setFromUnitVectors(up, delta)
    slot.distance = distance
    slot.age = 0
    slot.flight = Math.min(0.13, Math.max(0.055, distance / 360))

    pool.tracerGlowMesh.setColorAt(slot.idx, e.gun ? _tracerColorB : _tracerColorA)
    if (pool.tracerGlowMesh.instanceColor) pool.tracerGlowMesh.instanceColor.needsUpdate = true

    // Stamp a close-up 3D normal-mapped bullet impact mark on static walls, buildings, containers, crates & floors
    let hitSurface = null
    let hitNx = -delta.x
    let hitNy = -delta.y
    let hitNz = -delta.z
    if (!e.hit && pool.decals) {
      const rx = e.end[0] - e.origin[0]
      const ry = e.end[1] - e.origin[1]
      const rz = e.end[2] - e.origin[2]
      const rayLen = Math.hypot(rx, ry, rz)
      if (rayLen > 0.05) {
        _decalOrigin[0] = e.origin[0]
        _decalOrigin[1] = e.origin[1]
        _decalOrigin[2] = e.origin[2]
        _decalDir[0] = rx / rayLen
        _decalDir[1] = ry / rayLen
        _decalDir[2] = rz / rayLen
        const sh = wallSurfaceHit(_decalOrigin, _decalDir, this.map, _decalHitScratch)
        if (sh.hit && Math.abs(sh.distance - rayLen) < 0.48) {
          hitSurface = sh.surface
          hitNx = sh.normal[0]
          hitNy = sh.normal[1]
          hitNz = sh.normal[2]
          const dp = pool.decals[hitSurface]
          if (dp) {
            const idx = dp.cursor
            dp.cursor = (dp.cursor + 1) % dp.cap
            if (dp.count < dp.cap) dp.count++
            const fam = guns[model]?.family
            const baseSize =
              fam === 'Sniper'
                ? 0.36
                : fam === 'SMG' || fam === 'Sidearm'
                  ? 0.24
                  : 0.29
            const sz = baseSize * (0.88 + Math.random() * 0.26)
            // Micro-stagger normal offset prevents overlapping shots from z-fighting even 15cm away
            const lift = 0.009 + (idx % 9) * 0.00055
            _tmpV1.set(
              sh.point[0] + hitNx * lift,
              sh.point[1] + hitNy * lift,
              sh.point[2] + hitNz * lift
            )
            _tmpV4.set(hitNx, hitNy, hitNz)
            _tmpQ.setFromUnitVectors(_forwardZ, _tmpV4)
            // Keep wood splinters aligned along horizontal crate planks on vertical walls
            const roll =
              hitSurface === 'wood' && Math.abs(hitNy) < 0.5
                ? (Math.random() - 0.5) * 0.36
                : Math.random() * Math.PI * 2
            _tmpQ2.setFromAxisAngle(_forwardZ, roll)
            _tmpQ.multiply(_tmpQ2)
            _tmpV2.set(sz, sz, sz)
            _tmpM4.compose(_tmpV1, _tmpQ, _tmpV2)
            dp.mesh.setMatrixAt(idx, _tmpM4)
            dp.mesh.instanceMatrix.needsUpdate = true
            dp.mesh.visible = true
          }
        }
      }
    }

    const sparkCol = e.hit
      ? _sparkHitColor
      : hitSurface === 'metal'
        ? _sparkMetalColor
        : hitSurface === 'wood'
          ? _sparkWoodColor
          : _sparkWallColor
    const sparkBounce = hitSurface === 'metal' ? 2.6 : 1.7
    const baseIdx = slot.idx * SPARKS_PER_SHOT
    for (let i = 0; i < SPARKS_PER_SHOT; i++) {
      const sp = slot.sparks[i]
      sp.px = end.x
      sp.py = end.y
      sp.pz = end.z
      sp.vx = (Math.random() - 0.5) * 3.6 + hitNx * sparkBounce
      sp.vy = (0.28 + Math.random() * 0.92) * 3.4 + hitNy * sparkBounce
      sp.vz = (Math.random() - 0.5) * 3.6 + hitNz * sparkBounce
      pool.impactSparkMesh.setColorAt(baseIdx + i, sparkCol)
    }
    if (pool.impactSparkMesh.instanceColor) pool.impactSparkMesh.instanceColor.needsUpdate = true

    let puff = null
    if (pool.hitPuffs?.length) {
      puff = pool.hitPuffs[pool.hitPuffCursor]
      pool.hitPuffCursor = (pool.hitPuffCursor + 1) % pool.hitPuffs.length
      puff.material.color.set(
        e.hit
          ? '#b35c46'
          : hitSurface === 'metal'
            ? '#9aa3a8'
            : hitSurface === 'wood'
              ? '#b89a6e'
              : '#cfc8ba'
      )
      puff.material.opacity = e.hit ? 0.52 : hitSurface === 'metal' ? 0.34 : 0.46
      puff.position.copy(end).addScaledVector(delta, -0.08)
      puff.scale.setScalar(0.14)
      puff.visible = false
    }
    slot.puff = puff
  }
  draw({ match, id, me, yaw, pitch, time, dt, move, focus, now, onBoatTurn, heldNade = null, spectator = null, marketPreview = null }) {
    if (!this.scene) return
    const overview = !match || ['lobby', 'finished'].includes(match.phase)
    if (!overview && (!this.vfxPool || !this.handWarmed)) {
      this.ensureCombatReady()
    }
    if (match?.round != null && match.round !== this.decalRound) {
      if (this.decalRound !== null) clearBulletDecals(this.vfxPool)
      this.decalRound = match.round
    }
    const raid = this.map === landing.id
    const heliMap = this.map === blacktop.id
    const alpineMap = this.map === alpine.id
    const bwMap = this.map === blackwater.id
    const alpineCar = alpineMap ? cableCarState(match, now) : null
    const bwConvoy = bwMap ? apcConvoyState(match, now) : null
    const rawBoat = raid ? boatState(match, now) : null
    const rawHeli = heliMap ? match?.heli || null : null
    let boat = rawBoat
    let heli = rawHeli
    let boatRenderDyaw = 0
    if (raid && rawBoat) {
      const resetBoat =
        !this.renderBoat ||
        this.renderBoatRound !== match?.round ||
        Math.hypot(rawBoat.x - this.renderBoat.x, rawBoat.z - this.renderBoat.z) > 12
      if (resetBoat || (!rawBoat.manual && !rawBoat.sinking)) {
        this.renderBoat = { ...rawBoat }
      } else {
        const prevRenderYaw = this.renderBoat.yaw || 0
        const bk = 1 - Math.exp(-dt * 26)
        this.renderBoat.x += (rawBoat.x - this.renderBoat.x) * bk
        this.renderBoat.z += (rawBoat.z - this.renderBoat.z) * bk
        const nextYaw = prevRenderYaw + angleDelta(prevRenderYaw, rawBoat.yaw || 0) * bk
        this.renderBoat.yaw = Math.atan2(Math.sin(nextYaw), Math.cos(nextYaw))
        boatRenderDyaw = angleDelta(prevRenderYaw, this.renderBoat.yaw)
        this.renderBoat.steer += ((rawBoat.steer || 0) - (this.renderBoat.steer || 0)) * bk
        this.renderBoat.throttle += ((rawBoat.throttle || 0) - (this.renderBoat.throttle || 0)) * bk
        this.renderBoat.sinkDepth += ((rawBoat.sinkDepth || 0) - (this.renderBoat.sinkDepth || 0)) * bk
        this.renderBoat.speed = rawBoat.speed
        this.renderBoat.driver = rawBoat.driver
        this.renderBoat.manual = rawBoat.manual
        this.renderBoat.sinking = rawBoat.sinking
        this.renderBoat.hp = rawBoat.hp
      }
      this.renderBoatRound = match?.round
      boat = this.renderBoat
    } else {
      this.renderBoat = null
      this.renderBoatRound = null
    }
    if (heliMap && rawHeli) {
      const resetHeli =
        !this.renderHeli ||
        this.renderHeliRound !== match?.round ||
        Math.hypot(rawHeli.x - this.renderHeli.x, rawHeli.z - this.renderHeli.z) > 18
      if (resetHeli) {
        this.renderHeli = { ...rawHeli }
      } else {
        const prevHeliYaw = this.renderHeli.yaw || 0
        const hk = 1 - Math.exp(-dt * 24)
        this.renderHeli.x += (rawHeli.x - this.renderHeli.x) * hk
        this.renderHeli.y += ((rawHeli.y || 0) - (this.renderHeli.y || 0)) * hk
        this.renderHeli.z += (rawHeli.z - this.renderHeli.z) * hk
        const nextYaw = prevHeliYaw + angleDelta(prevHeliYaw, rawHeli.yaw || 0) * hk
        this.renderHeli.yaw = Math.atan2(Math.sin(nextYaw), Math.cos(nextYaw))
        boatRenderDyaw = angleDelta(prevHeliYaw, this.renderHeli.yaw)
        this.renderHeli.pitch += ((rawHeli.pitch || 0) - (this.renderHeli.pitch || 0)) * hk
        this.renderHeli.roll += ((rawHeli.roll || 0) - (this.renderHeli.roll || 0)) * hk
        this.renderHeli.rpm += ((rawHeli.rpm ?? 1) - (this.renderHeli.rpm ?? 1)) * hk
        this.renderHeli.landed = rawHeli.landed
        this.renderHeli.destroyed = rawHeli.destroyed
        this.renderHeli.extracted = rawHeli.extracted
        this.renderHeli.pilot = rawHeli.pilot
        this.renderHeli.hp = rawHeli.hp
      }
      this.renderHeliRound = match?.round
      heli = this.renderHeli
    } else {
      this.renderHeli = null
      this.renderHeliRound = null
    }
    // On Blacktop's home/lobby backdrop, showcase the idling armored helicopter parked on the open South apron.
    const showcaseHeli =
      heliMap && overview && !heli
        ? {
            x: -22.5,
            y: 0,
            z: 34.5,
            yaw: 2.28,
            pitch: 0,
            roll: 0,
            rpm: 0.62,
            landed: true,
            destroyed: false,
            extracted: false
          }
        : null
    this.updateEnvironment(match, now, time, heliMap ? heli || showcaseHeli : boat, this.eye.position)
    const center = boat ? boat.z : 0
    const sea = seaTime(match, now),
      hull = raid ? boatPose(boat, sea, boat.manual ? boat.throttle || 0 : boatThrottle(match, now)) : null
    const riderLocal = (p) => {
      if (p.driving) return BOAT_DRIVER_SEAT
      if (p.boatLx != null && p.boatLz != null) return { x: p.boatLx, z: p.boatLz }
      return boatLocal(rawBoat || boat, p.x, p.z)
    }
    const deckLift = (p, localOverride = null) => {
      if (!p.riding || !raid || !boat) return 0
      const loc =
        localOverride ||
        (boat.manual ? riderLocal(p) : { x: p.x - boat.x, z: p.z - (p.boatZ ?? boat.z) })
      return hull.heave + loc.x * hull.roll - loc.z * hull.pitch
    }
    const displayedZ = (p) => p.z + (raid && p.riding && !boat?.manual ? center - p.boatZ : 0)
    const specActive = !!(spectator?.active && !overview)
    const freeCamSpec = !!(specActive && spectator.external && spectator.mode === 'free' && spectator.freePos)
    const specTarget = specActive && !freeCamSpec ? spectator.target : null
    const specDeadHold = specActive && !freeCamSpec ? spectator.deadHold : null
    const subject =
      !overview &&
      (me?.hp
        ? me
        : specActive
          ? freeCamSpec
            ? null
            : specTarget
          : match.players.find((p) => p.id !== id && p.team === me?.team && p.hp))
    const vision = !!(subject && subject.id === id)
    const firstPersonSpec = !!(specActive && !freeCamSpec && subject)
    const alpineCinematic = !!(
      alpineMap &&
      subject &&
      subject.inCableCar &&
      match?.phase === 'countdown' &&
      alpineCar
    )
    const bwCinematic = !!(
      bwMap &&
      subject &&
      subject.inApc &&
      match?.phase === 'countdown' &&
      bwConvoy
    )
    // Clean 2-phase arrival cinematics (Alpine Cable Car & Blackwater Armored Convoy):
    // Phase 1: open-air exterior tracking shot framing moving transport + landmark backdrop.
    // Brief ~260ms cinema cut masks transition into Phase 2 interior cabin ride -> automatic doors -> seamless gameplay!
    const alpineCut = match?.round <= 1 ? 0.46 : 0.24
    const alpineCutHalf = match?.round <= 1 ? 0.036 : 0.055
    const alpineExterior = !!(alpineCinematic && alpineCar.progress < alpineCut)
    const alpineInterior = !!(alpineCinematic && alpineCar.progress >= alpineCut)

    const bwCut = match?.round <= 1 ? 0.48 : 0.24
    const bwCutHalf = match?.round <= 1 ? 0.036 : 0.055
    const bwExterior = !!(bwCinematic && bwConvoy.progress < bwCut)
    const bwInterior = !!(bwCinematic && bwConvoy.progress >= bwCut)

    const cinFadeRaw = alpineCinematic
      ? Math.max(0, 1 - Math.abs(alpineCar.progress - alpineCut) / alpineCutHalf)
      : bwCinematic
        ? Math.max(0, 1 - Math.abs(bwConvoy.progress - bwCut) / bwCutHalf)
        : 0
    this.cinematicFade = cinFadeRaw * cinFadeRaw * (3 - 2 * cinFadeRaw)
    const bwDoorEase = bwConvoy
      ? bwConvoy.doorOpen * bwConvoy.doorOpen * (3 - 2 * bwConvoy.doorOpen)
      : 1
    const alpineWeaponRaise = alpineInterior
      ? Math.max(0, Math.min(1, (alpineCar.progress - alpineCut) / 0.14))
      : bwInterior
        ? Math.max(0, Math.min(1, (bwConvoy.doorOpen - 0.1) / 0.8))
        : 1
    const inHand =
      (vision || firstPersonSpec) &&
      match.phase !== 'result' &&
      !subject.driving &&
      !subject.piloting &&
      !subject.swimming &&
      !alpineExterior &&
      !bwExterior
    const k = 1 - Math.exp(-dt * 18)
    for (const a of this.avatars.values()) a.root.visible = a.shade.visible = false
    for (const p of match?.players || []) {
      const pilotingSubjectHeli = !!(heliMap && heli && p.inHeli && p.piloting)
      const hideSubjectAvatar = p.id === subject?.id && (vision || firstPersonSpec) && !pilotingSubjectHeli
      if (overview || !p.hp || hideSubjectAvatar) continue
      let a = this.avatars.get(p.slot)
      if (!a) {
        a = avatar(this.scene, p.team)
        this.avatars.set(p.slot, a)
      }
      a.root.visible = a.shade.visible = true
      a.root.scale.y += (stanceScale(p) - a.root.scale.y) * (a.round === match.round ? k : 1)
      const pos = a.root.position
      const snap = a.owner !== p.id || a.round !== match.round
      // Smooth a rider in deck coordinates. Translating or turning the boat under a still
      // teammate must neither drag their model behind the deck nor drive their gait.
      const riding = raid && p.riding
      const manualRide = !!(riding && boat?.manual)
      const loc = manualRide ? riderLocal(p) : null
      const targetX = manualRide ? loc.x : p.x
      const targetZ = manualRide ? loc.z : riding ? p.z - p.boatZ : p.z
      const motion = a.motion
      const previousX = motion.x,
        previousZ = motion.z
      const reset = snap || a.riding !== riding || a.manualRide !== manualRide
      const blend = reset ? 1 : k
      motion.x += (targetX - motion.x) * blend
      motion.y += (p.y - motion.y) * blend
      motion.z += (targetZ - motion.z) * blend
      if (heliMap && p.inHeli && heli) {
        const seat = p.piloting
          ? HELI_PILOT_SEAT
          : HELI_CABIN_SEATS[(p.heliSeat || 0) % HELI_CABIN_SEATS.length]
        const hw = heliWorld(heli, seat.x, seat.y, seat.z)
        pos.set(hw.x, hw.y, hw.z)
        motion.set(hw.x, hw.y, hw.z)
      } else if (alpineMap && p.inCableCar && alpineCar) {
        const bay = CABLE_BAYS[p.cableBay || 0] || CABLE_BAYS[0]
        const cx = bay.x + (p.cabinLx || 0)
        const cz = alpineCar.z + (p.cabinLz || 0)
        pos.set(cx, alpineCar.y, cz)
        motion.set(cx, alpineCar.y, cz)
      } else if (bwMap && p.inApc && bwConvoy) {
        // Teammates stay seated/braced inside their armored APC troop bay until live (zero auto-slide out!)
        const v = bwConvoy.vehicles[p.apcIndex || 0] || bwConvoy.vehicles[0]
        const pt = apcWorldPoint(v, p.apcLx || 0, p.apcLz || 0)
        const py = BLACKWATER_APC_FLOOR_Y + v.bounce
        pos.set(pt.x, py, pt.z)
        motion.set(pt.x, py, pt.z)
      } else if (manualRide) {
        const w = boatWorld(boat, motion.x, motion.z)
        pos.set(w.x, motion.y + deckLift(p, { x: motion.x, z: motion.z }), w.z)
      } else {
        pos.set(motion.x, motion.y + deckLift(p), motion.z + (riding ? center : 0))
      }
      const travel =
        reset || p.driving || p.inHeli || p.inApc || p.inCableCar
          ? 0
          : Math.hypot(motion.x - previousX, motion.z - previousZ)
      a.riding = riding
      a.manualRide = manualRide
      const climbing = p.towerLadder || p.onLadder
      const speed =
        climbing || reset || p.driving || p.inHeli || p.inApc || p.inCableCar
          ? 0
          : Math.min(7, travel / Math.max(0.001, dt))
      a.speed = reset ? 0 : a.speed + (speed - a.speed) * (1 - Math.exp(-dt * 9))
      a.owner = p.id
      a.round = match.round
      const targetYaw =
        p.driving && boat
          ? boat.yaw || 0
          : p.piloting && heli
            ? heli.yaw || 0
            : bwMap && p.inApc && bwConvoy
              ? (bwConvoy.vehicles[p.apcIndex || 0] || bwConvoy.vehicles[0]).rearYaw
              : p.yaw
      a.root.rotation.y += angleDelta(a.root.rotation.y, targetYaw) * (snap ? 1 : k)
      a.stride = reset ? 0 : a.stride + travel * 5.6
      const stroke = sea * 5.4 + p.slot * 0.75
      const steer = p.driving && boat ? boat.steer || 0 : 0
      const pCarSway =
        alpineMap && p.inCableCar && alpineCar
          ? alpineCar.sway * ((p.cableBay || 0) === 0 ? 1 : -0.92)
          : 0
      const pApc = bwMap && p.inApc && bwConvoy ? bwConvoy.vehicles[p.apcIndex || 0] || bwConvoy.vehicles[0] : null
      const pPlanting = !!(match?.bomb && match.bomb.state === 'carried' && match.bomb.planterId === p.id)
      const pDefusing = !!(match?.bomb && match.bomb.state === 'planted' && match.bomb.defuserId === p.id)
      const pBombBusy = pPlanting || pDefusing
      a.pivot.rotation.x =
        p.driving || p.piloting
          ? 0.08
          : pBombBusy
            ? pPlanting
              ? 0.34
              : 0.44
            : pApc
              ? -pApc.pitch * 0.55
              : pCarSway
                ? pCarSway * 0.45
                : swimLean(p)
      a.pivot.rotation.z = p.driving
        ? -steer * 0.09
        : pBombBusy
          ? Math.sin(time * (pPlanting ? 7.5 : 6.4)) * 0.032
          : pApc
            ? pApc.roll * 0.75
            : pCarSway * 0.85
      for (const [i, joint] of a.shoulders.entries()) {
        if (p.driving || p.piloting) {
          // Animated driving/piloting posture: both arms reach forward to grip controls.
          const sideSign = i === 0 ? -1 : 1
          joint.rotation.x = -1.16 + sideSign * steer * 0.28
          joint.rotation.z = sideSign * 0.16 - steer * 0.15
        } else if (pPlanting) {
          // Left arm cradles C4 satchel while right arm rhythmically taps keypad!
          const prog = match.bomb.plantProgress || 0
          const placeDown = prog > 0.78 ? (prog - 0.78) / 0.22 : 0
          if (i === 0) {
            joint.rotation.x = -0.82 - placeDown * 0.42
            joint.rotation.z = -0.22
          } else {
            joint.rotation.x = -0.94 - Math.abs(Math.sin(time * 10.5)) * 0.22 - placeDown * 0.36
            joint.rotation.z = 0.24 + Math.sin(time * 5.2) * 0.09
          }
        } else if (pDefusing) {
          // Kneeling forward: left arm holds cyber-bypass unit, right arm snips/works wires!
          if (i === 0) {
            joint.rotation.x = -1.04
            joint.rotation.z = -0.18
          } else {
            joint.rotation.x = -1.16 - Math.sin(time * 8.6) * 0.16
            joint.rotation.z = 0.22 + Math.cos(time * 6.4) * 0.11
          }
        } else {
          const armStroke = stroke + i * Math.PI
          if (p.swimming) {
            joint.rotation.x = -1.1 + 1.22 * Math.sin(armStroke)
            joint.rotation.z = (i === 0 ? -1 : 1) * (0.42 + 0.3 * Math.cos(armStroke))
          } else if (i === 1 && a.meleeSwing > 0.01) {
            // 3rd-person animated right-arm melee slash/stab swing
            const sw = Math.sin(a.meleeSwing * Math.PI)
            joint.rotation.x = a.meleeHeavy ? -1.45 * sw : -0.95 * sw
            joint.rotation.z = a.meleeHeavy ? 0.18 * sw : -0.78 * sw
          } else {
            joint.rotation.x = 0
            joint.rotation.z = 0
          }
        }
      }
      const bend = Math.acos(a.root.scale.y)
      a.legs.forEach(({ hip, thigh, shin, foot }, i) => {
        hip.scale.y = 1 / a.root.scale.y
        hip.rotation.x = p.driving || p.inHeli
          ? 0.06
          : pBombBusy
            ? i === 0
              ? 0.26
              : -0.18
            : p.swimming
              ? 0.37 * Math.sin(stroke * 1.5 + i * Math.PI)
              : climbing
                ? 0.25 * Math.sin(motion.y * 5 + i * Math.PI)
                : Math.sin(a.stride + i * Math.PI) * Math.min(0.55, a.speed * 0.11)
        thigh.rotation.x = foot.rotation.x = bend
        shin.rotation.x = -2 * bend
      })
      a.kick = snap ? 0 : a.kick * Math.exp(-dt * 20)
      a.meleeSwing = snap ? 0 : Math.max(0, a.meleeSwing - dt * (a.meleeHeavy ? 2.4 : 3.4))
      const active = equipped(p)
      const hideHeld = p.driving || p.piloting || p.swimming || pBombBusy
      if (active === KNIFE_GUN_INDEX) {
        a.props.forEach((mesh) => {
          if (mesh) mesh.visible = false
        })
        const kId = sanitizeKnife(p.knife)
        let kProp = a.knifeProps.get(kId)
        if (!kProp) {
          kProp = knifeModel(a.figure, kId, false)
          kProp.position.set(0.125, 1.24, -0.25)
          a.knifeProps.set(kId, kProp)
        }
        for (const [kid, km] of a.knifeProps) km.visible = !hideHeld && kid === kId
        const uSw = 1 - Math.max(0, Math.min(1, a.meleeSwing))
        const sw =
          a.meleeSwing > 0.004
            ? uSw < 0.22
              ? -Math.sin((uSw / 0.22) * Math.PI * 0.5) * 0.38
              : Math.sin(((uSw - 0.22) / 0.78) * Math.PI)
            : 0
        const sprintAmt = Math.min(1, Math.hypot(p.vx || 0, p.vz || 0) / 6.2)
        kProp.rotation.set(
          Math.max(-0.8, Math.min(0.8, p.pitch)) -
            (a.meleeHeavy ? 0.72 : 0.42) * sw +
            sprintAmt * Math.sin(time * 9.5) * 0.12,
          0.18 - (a.meleeHeavy ? 0.22 : 0.95) * sw + sprintAmt * 0.16,
          -0.25 - (a.meleeHeavy ? 0.16 : 0.68) * sw
        )
        kProp.scale.y = 1 / a.root.scale.y
      } else {
        for (const km of a.knifeProps.values()) km.visible = false
        const prop = modelFor(a.props, a.figure, active)
        a.props.forEach((mesh, i) => {
          if (mesh) mesh.visible = !hideHeld && i === active
        })
        prop.rotation.x +=
          (Math.max(-0.8, Math.min(0.8, p.pitch)) + 0.07 * a.kick - prop.rotation.x) * (snap ? 1 : k)
        prop.scale.y = 1 / a.root.scale.y
        animateAction(prop, p, a.kick, now)
      }
      if (pBombBusy) {
        if (!a.bombProp) a.bombProp = buildAvatarBombProp(a.figure)
        const invY = 1 / Math.max(0.55, a.root.scale.y)
        const placingInHands = pPlanting && (match.bomb.plantProgress || 0) < 0.84
        a.bombProp.plantProp.visible = placingInHands
        a.bombProp.defuseProp.visible = pDefusing
        a.bombProp.plantProp.scale.y = invY
        a.bombProp.defuseProp.scale.y = invY
        if (placingInHands) {
          const blink = Math.sin(time * 12) > 0
          a.bombProp.ledMat.color.set(blink ? '#ffae42' : '#422014').multiplyScalar(blink ? 2.2 : 0.5)
        }
      } else if (a.bombProp) {
        a.bombProp.plantProp.visible = false
        a.bombProp.defuseProp.visible = false
      }
      a.shade.visible = !p.swimming && !climbing && !p.inHeli && !p.inCableCar && !p.inApc
      a.shade.rotation.set(
        -Math.PI / 2 + (riding ? hull.pitch : 0),
        0,
        riding ? hull.roll : 0,
        'ZXY'
      )
      const layeredGroundY = alpineMap
        ? (alpineFloorAt(pos.x, pos.z, pos.y + 0.18)?.y ?? pos.y)
        : bwMap
          ? (blackwaterFloorAt(pos.x, pos.z, pos.y + 0.18)?.y ?? pos.y)
          : 0
      a.shade.position.set(
        pos.x,
        p.riding
          ? landing.deckY + deckLift(p, manualRide ? { x: motion.x, z: motion.z } : null) + 0.012
          : raid && onTowerDeck(p)
            ? tower.h + 0.012
            : alpineMap || bwMap
              ? layeredGroundY + 0.015
              : 0.012,
        pos.z
      )
    }
    const desiredCamMode = freeCamSpec
      ? 'free'
      : specDeadHold && !subject
        ? 'dead-hold'
        : subject
          ? 'first'
          : 'overview'
    const nextOwner = subject ? subject.id : freeCamSpec ? '__free__' : specDeadHold ? '__dead__' : null
    if (nextOwner !== this.cameraOwner || desiredCamMode !== this.cameraMode) {
      // Clear stale first-person transient VFX when switching spectator target or camera mode
      if (!vision) {
        this.kick = 0
        this.flinch = 0
        this.focus = 0
        this.smokeAge = 9
        for (const sh of this.shellSlots) sh.active = false
        this.shellInst.visible = false
      }
      this.aimLagX = 0
      this.aimLagY = 0
      resetKnifeMotionState(this.knifeMotion)
      resetGunMotionState(this.gunMotion)
      this.lastCamYaw = null
      this.lastCamPitch = null
      this.specPrevPos = null
      this.specSpeed = 0
    }
    this.flinch *= Math.exp(-dt * 13)
    this.kick *= Math.exp(-dt * 20)
    this.shake *= Math.exp(-dt * 7.5)
    this.nadeThrowAge += dt
    this.knifeTime += dt
    this.knifeDrawAge = Math.min(9, this.knifeDrawAge + dt)
    this.knifeSwingAge = Math.min(9, this.knifeSwingAge + dt)
    this.knifeInspectAge = Math.min(9, this.knifeInspectAge + dt)
    this.gunDrawAge = Math.min(9, this.gunDrawAge + dt)
    this.gunInspectAge = Math.min(9, this.gunInspectAge + dt)
    const subjectBombBusy = !!(
      subject &&
      match?.bomb &&
      ((match.bomb.state === 'carried' && match.bomb.planterId === subject.id) ||
        (match.bomb.state === 'planted' && match.bomb.defuserId === subject.id))
    )
    const sniperEquipped = !!(
      vision &&
      inHand &&
      !heldNade &&
      !subjectBombBusy &&
      guns[equipped(me)].family === 'Sniper'
    )
    const canScopeNow = !!(
      sniperEquipped &&
      !me.reloadAt &&
      !alpineCinematic &&
      !bwCinematic &&
      (match.phase === 'live' || match.phase === 'countdown')
    )
    const holdingKnifeMe = !!(me && equipped(me) === KNIFE_GUN_INDEX)
    const adsFocus = !!(
      vision &&
      inHand &&
      !heldNade &&
      !holdingKnifeMe &&
      !subjectBombBusy &&
      focus &&
      (!sniperEquipped || canScopeNow)
    )
    const focusLerp = sniperEquipped ? 1 - Math.exp(-dt * 28) : k
    this.focus += (Number(adsFocus) - this.focus) * focusLerp
    if (sniperEquipped && !adsFocus && this.focus < 0.02) this.focus = 0
    const interiorFovBoost = bwInterior ? 6 * (1 - bwDoorEase) : 0
    const knifeFovBoost = subject && equipped(subject) === KNIFE_GUN_INDEX ? this.knifeMotion.sprintFov : 0
    const nextFov = freeCamSpec
      ? 76
      : specDeadHold && !subject
        ? 70
        : subject
          ? 73 + interiorFovBoost + knifeFovBoost - this.focus * (73 - guns[equipped(subject)].aimFov)
          : 44
    if (Math.abs(nextFov - this.eye.fov) > 1e-4) {
      this.eye.fov = nextFov
      this.eye.updateProjectionMatrix()
    }
    // Estimate spectated player's real stride weight so 1st-person POV weapon sway feels authentic
    let specMoveWeight = 0
    if (firstPersonSpec && subject) {
      if (this.specPrevPos && dt > 0.0005) {
        const dStep = Math.hypot(subject.x - this.specPrevPos.x, subject.z - this.specPrevPos.z)
        const inst = dStep < 3.5 ? Math.min(1, dStep / dt / 5.4) : 0
        this.specSpeed += (inst - this.specSpeed) * (1 - Math.exp(-dt * 10))
      }
      this.specPrevPos = { x: subject.x, z: subject.z }
      specMoveWeight = this.specSpeed
    }
    if (freeCamSpec && spectator?.freePos) {
      const sameFree = this.cameraMode === 'free' && this.cameraRound === match.round
      this.cameraTarget.set(spectator.freePos.x, spectator.freePos.y, spectator.freePos.z)
      if (sameFree) this.eye.position.lerp(this.cameraTarget, 1 - Math.exp(-dt * 22))
      else this.eye.position.copy(this.cameraTarget)
      this.eye.rotation.set(spectator.freePitch || 0, spectator.freeYaw || 0, 0, 'YXZ')
      this.cameraOwner = '__free__'
      this.cameraMode = 'free'
      this.cameraRound = match.round
      this.cameraDeckZ = null
      this.ladderUntil = 0
    } else if (specDeadHold && !subject && specDeadHold.pos) {
      const dp = specDeadHold.pos
      const holdAngle = (dp.yaw || 0) + Math.sin(time * 0.55) * 0.35
      const rawDist = 3.4
      const pivotX = dp.x
      const pivotY = (dp.y || 0) + 1.25
      const pivotZ = dp.z
      const dirX = Math.sin(holdAngle) * 0.86
      const dirY = 0.51
      const dirZ = Math.cos(holdAngle) * 0.86
      const hitDist = wallDistance([pivotX, pivotY, pivotZ], [dirX, dirY, dirZ], match.map)
      const safeDist = Math.max(0.9, Math.min(rawDist, hitDist - 0.35))
      this.cameraTarget.set(pivotX + dirX * safeDist, pivotY + dirY * safeDist, pivotZ + dirZ * safeDist)
      this.eye.position.lerp(this.cameraTarget, 1 - Math.exp(-dt * 10))
      this.eye.lookAt(pivotX, (dp.y || 0) + 0.75, pivotZ)
      this.cameraOwner = '__dead__'
      this.cameraMode = 'dead-hold'
      this.cameraRound = match.round
      this.cameraDeckZ = null
    } else if (subject) {
      if (vision && (subject.driving || subject.piloting) && Math.abs(boatRenderDyaw) > 1e-6 && onBoatTurn) {
        yaw = onBoatTurn(boatRenderDyaw)
      }
      const climbing = !!(subject.towerLadder || subject.onLadder)
      const moveAmt = vision
        ? typeof move === 'number'
          ? Math.max(0, Math.min(1, move))
          : move
            ? 1
            : 0
        : specMoveWeight
      const walking = moveAmt > 0.05 && inHand && !subject.swimming && !climbing && !subject.inHeli
      this.bob = walking ? (this.bob + dt * (5.2 + 5.3 * moveAmt)) % (Math.PI * 2) : this.bob
      const manualOnDeck = !!(raid && boat && boat.manual && subject.riding)
      const subjLoc = manualOnDeck ? riderLocal(subject) : null
      const subjWorld = manualOnDeck ? boatWorld(boat, subjLoc.x, subjLoc.z) : null
      const pilotingHeli = !!(heliMap && heli && subject.inHeli && subject.piloting)
      const ridingHeli = !!(heliMap && heli && subject.inHeli && !subject.piloting)
      if (alpineExterior) {
        // Phase 1: Unobstructed open-air mountain tracking shot framing both ascending cabins & the cliffside outpost
        const bay = CABLE_BAYS[subject.cableBay || 0] || CABLE_BAYS[0]
        const sideSign = bay.x < 0 ? -1 : 1
        const phase1T = Math.max(0, Math.min(1, alpineCar.progress / Math.max(0.01, alpineCut)))
        const extX = bay.x + sideSign * (12.5 - phase1T * 3.8)
        const extY = alpineCar.y + 5.2 - phase1T * 1.4
        const extZ = alpineCar.z + 13.5 - phase1T * 3.5
        this.cameraTarget.set(extX, extY, extZ)
      } else if (alpineInterior) {
        // Phase 2: Exact first-person cabin eye synced to cable car suspension sway
        const bay = CABLE_BAYS[subject.cableBay || 0] || CABLE_BAYS[0]
        const carSway = alpineCar.sway * ((subject.cableBay || 0) === 0 ? 1 : -0.92)
        const eyeH = eyeHeight(subject)
        this.cameraTarget.set(
          bay.x + (subject.cabinLx || 0) - Math.sin(carSway) * eyeH,
          alpineCar.y + Math.cos(carSway) * eyeH,
          alpineCar.z + (subject.cabinLz || 0) + Math.sin(carSway * 0.45) * eyeH
        )
      } else if (bwExterior) {
        // Phase 1: Cinematic wet pine-forest tracking shot gliding smoothly along the wide 2-lane road shoulder
        // behind & alongside twin staggered 6x6 APCs, framing both vehicles & Blackwater Dam rising ahead!
        const v1 = bwConvoy.vehicles[1]
        const phase1T = Math.max(0, Math.min(1, bwConvoy.progress / Math.max(0.01, bwCut)))
        const sideSign = (subject.apcIndex || 0) === 0 ? 1 : -1
        const camZ = v1.z + 10.5 - phase1T * 1.5
        const camX = forestRoadX(camZ) + sideSign * (6.2 - phase1T * 1.1)
        const camY = 4.2 - phase1T * 0.4
        this.cameraTarget.set(camX, camY, camZ)
      } else if (bwInterior) {
        // Phase 2: Spacious first-person armored troop-bay POV seated forward looking past squadmate, benches,
        // grab bars, side windows & huge rear ballistic windows! Stays INSIDE the APC at live (manual move-out!).
        const v = bwConvoy.vehicles[subject.apcIndex || 0] || bwConvoy.vehicles[0]
        const pt = apcWorldPoint(v, subject.apcLx || 0, subject.apcLz || 0)
        const seatedEye = BLACKWATER_APC_FLOOR_Y + 1.44 + (eyeHeight(subject) - 1.44) * bwDoorEase
        this.cameraTarget.set(pt.x, seatedEye + v.bounce, pt.z)
      } else if (pilotingHeli) {
        // Elevated tactical 3rd-person chase camera behind the helicopter for clear landing & flight!
        const camYaw = vision ? yaw : heli.yaw || 0
        const camBackX = Math.sin(camYaw) * 12.2
        const camBackZ = Math.cos(camYaw) * 12.2
        this.cameraTarget.set(
          heli.x + camBackX,
          Math.max(1.8, (heli.y || 0) + 5.2 - Math.sin(vision ? pitch : -0.22) * 3.8),
          heli.z + camBackZ
        )
      } else if (ridingHeli) {
        const seat = HELI_CABIN_SEATS[(subject.heliSeat || 0) % HELI_CABIN_SEATS.length]
        const hw = heliWorld(heli, seat.x, seat.y, seat.z)
        this.cameraTarget.set(hw.x, hw.y + eyeHeight(subject) - 0.18, hw.z)
      } else {
        const targetEyeH = eyeHeight(subject)
        if (this.smoothEyeH == null || this.cameraOwner !== subject.id || this.cameraRound !== match.round) {
          this.smoothEyeH = targetEyeH
        } else {
          this.smoothEyeH += (targetEyeH - this.smoothEyeH) * (1 - Math.exp(-dt * 18))
        }
        this.cameraTarget.set(
          subjWorld ? subjWorld.x : subject.x,
          subject.y +
            deckLift(subject, subjLoc) +
            this.smoothEyeH +
            (walking ? Math.sin(this.bob * 2) * 0.016 * moveAmt : 0),
          (subjWorld ? subjWorld.z : displayedZ(subject)) - (subject.towerLadder ? 0.24 : 0)
        )
      }
      // Ease the fixed simulation steps and both ends of the ladder at render rate.
      const sameView =
        this.cameraOwner === subject.id && this.cameraMode === 'first' && this.cameraRound === match.round
      const watching = !vision && sameView
      if (climbing) this.ladderUntil = time + 0.2
      if (watching && subject.riding && !manualOnDeck && this.cameraDeckZ != null)
        this.eye.position.z += center - this.cameraDeckZ
      if ((watching && !manualOnDeck && !pilotingHeli) || (sameView && (climbing || time < this.ladderUntil)))
        this.eye.position.lerp(this.cameraTarget, 1 - Math.exp(-dt * 24))
      else this.eye.position.copy(this.cameraTarget)
      this.cameraDeckZ = subject.riding && !manualOnDeck ? center : null
      this.cameraOwner = subject.id
      this.cameraMode = 'first'
      this.cameraRound = match.round
      if (alpineExterior) {
        // Pure lookAt framing both ascending cabins, overhead cables & the illuminated cliffside outpost ahead
        const bay = CABLE_BAYS[subject.cableBay || 0] || CABLE_BAYS[0]
        const phase1T = Math.max(0, Math.min(1, alpineCar.progress / Math.max(0.01, alpineCut)))
        this.eye.lookAt(bay.x * 0.28, alpineCar.y + 2.6 + phase1T * 0.8, alpineCar.z - 22)
      } else if (bwExterior) {
        // Pure lookAt framing both rolling 6x6 APCs in separate lanes & colossal Blackwater Dam emerging ahead!
        const v0 = bwConvoy.vehicles[0]
        const v1 = bwConvoy.vehicles[1]
        const phase1T = Math.max(0, Math.min(1, bwConvoy.progress / Math.max(0.01, bwCut)))
        this.eye.lookAt((v0.x + v1.x) * 0.45, 2.6 + phase1T * 3.6, v0.z - 22)
      } else if (bwInterior) {
        const v = bwConvoy.vehicles[subject.apcIndex || 0] || bwConvoy.vehicles[0]
        // Free head-look inside cabin (±83° to view squadmate & side windows!) seamlessly locking 1:1 to player aim at live!
        const rawOff = vision ? angleDelta(0, yaw) : angleDelta(v.rearYaw, subject.yaw || v.rearYaw)
        const clampedOff = Math.max(-1.45, Math.min(1.45, rawOff))
        const lookOff = clampedOff + (rawOff - clampedOff) * bwDoorEase
        const camYaw = v.rearYaw + lookOff
        const camPitch =
          (vision ? pitch : subject.pitch) * (0.65 + 0.35 * bwDoorEase) - v.pitch * 0.65 * (1 - bwDoorEase)
        this.eye.rotation.set(camPitch, camYaw, v.roll * 0.65 * (1 - bwDoorEase), 'YXZ')
      } else if (pilotingHeli) {
        this.eye.lookAt(heli.x, (heli.y || 0) + 1.4, heli.z)
      } else {
        const carRoll = alpineInterior
          ? alpineCar.sway * ((subject.cableBay || 0) === 0 ? 1 : -0.92) * 0.65
          : 0
        const shakePitch = this.shake > 0.004 ? Math.sin(time * 54) * 0.042 * this.shake : 0
        const shakeRoll = this.shake > 0.004 ? Math.cos(time * 47) * 0.055 * this.shake : 0
        const km = this.knifeMotion
        const gm = this.gunMotion
        const holdingKnifeCam = !!(inHand && subject && equipped(subject) === KNIFE_GUN_INDEX)
        const holdingGunCam = !!(inHand && subject && equipped(subject) !== KNIFE_GUN_INDEX)
        const weaponCamPitch = holdingKnifeCam
          ? km.camPitch + km.landY * 0.14
          : holdingGunCam
            ? gm.camPitch
            : 0
        const weaponCamRoll = holdingKnifeCam
          ? km.camRoll - km.strafeRoll * 0.011
          : holdingGunCam
            ? gm.camRoll
            : 0
        this.eye.rotation.set(
          (vision
            ? pitch + heatAt(me, now) * guns[equipped(me)].climb + this.flinch * 0.012
            : watching
              ? this.eye.rotation.x + (subject.pitch - this.eye.rotation.x) * k
              : subject.pitch) +
            shakePitch +
            weaponCamPitch,
          vision
            ? yaw
            : watching
              ? this.eye.rotation.y + angleDelta(this.eye.rotation.y, subject.yaw) * k
              : subject.yaw,
          (vision ? this.flinch * 0.016 : 0) +
            shakeRoll +
            carRoll +
            weaponCamRoll +
            (subject.riding && raid
              ? hull.roll * 0.48
              : subject.swimming
                ? 0.018 * Math.sin(sea * 5.4)
                : 0),
          'YXZ'
        )
      }
    } else {
      this.cameraOwner = null
      this.cameraMode = 'overview'
      this.ladderUntil = 0
      const driftX = Math.sin(time * 0.085) * 2.4
      const driftZ = Math.cos(time * 0.065) * 1.4
      const driftY = Math.sin(time * 0.12) * 0.22
      if (raid) {
        // Low cinematic waterfront framing across the shimmering harbor, assault boat, piers & golden sky
        this.eye.position.set(17.5 + driftX * 1.1, 4.2 + driftY, 54 + driftZ)
        this.eye.lookAt(1.5, 3.8, 6)
      } else if (heliMap) {
        // Unobstructed low heroic tarmac framing across the idling armored helicopter, Reactor Core, trucks, ridges & sky
        this.eye.position.set(-29.5 + driftX * 0.7, 3.6 + driftY, 47.5 + driftZ * 0.65)
        this.eye.lookAt(-13.5, 3.9, 14)
      } else if (alpineMap) {
        // Dramatic alpine vista framing the cliffside Cable Station, twin cable cars, Observation Deck, Skybridge & 3,000m peaks
        this.eye.position.set(34 + driftX * 1.1, 14.5 + driftY * 1.2, 61 + driftZ * 0.9)
        this.eye.lookAt(-1.5, 5.2, 10)
      } else if (bwMap) {
        // Unobstructed heroic misty morning vista across Staging Courtyard, parked 6x6 APCs, Industrial Hall & colossal Blackwater Dam!
        this.eye.position.set(7.5 + driftX * 0.9, 13.2 + driftY * 0.8, 41.5 + driftZ * 0.7)
        this.eye.lookAt(-3.5, 8.2, -38)
      } else {
        // Sunlit container-yard vista clearing the South bay while framing dispatch cabin, cranes, ridges & clouds
        this.eye.position.set(15.2 + driftX * 0.85, 5.6 + driftY, 22.8 - driftZ * 0.6)
        this.eye.lookAt(-5.0, 4.4, -7)
      }
    }
    const rigHolder = subject || me
    const jumping = !!(inHand && rigHolder && isAirborne(rigHolder, match))
    const moveWeight = vision
      ? typeof move === 'number'
        ? Math.max(0, Math.min(1, move))
        : move
          ? 1
          : 0
      : specMoveWeight
    const strideAmt =
      inHand && rigHolder && !jumping && !rigHolder.swimming && !rigHolder.towerLadder && !rigHolder.onLadder
        ? moveWeight
        : 0
    this.airborne += (Number(jumping) - this.airborne) * (1 - Math.exp(-dt * 14))
    this.moveSway += (strideAmt - this.moveSway) * (1 - Math.exp(-dt * 12))
    const rigBomb = match?.bomb
    const rigPlanting = !!(
      inHand &&
      rigHolder &&
      rigBomb &&
      rigBomb.state === 'carried' &&
      rigBomb.planterId === rigHolder.id
    )
    const rigDefusing = !!(
      inHand &&
      rigHolder &&
      rigBomb &&
      rigBomb.state === 'planted' &&
      rigBomb.defuserId === rigHolder.id
    )
    const showBombKit = rigPlanting || rigDefusing
    if (showBombKit) {
      this.wasBombBusy = true
      this.bombRecoverAge = 0
    } else if (this.wasBombBusy) {
      this.wasBombBusy = false
      this.bombRecoverAge = 0
    } else {
      this.bombRecoverAge = Math.min(9, this.bombRecoverAge + dt)
    }
    const throwingNow = vision && !showBombKit && this.nadeThrowAge < 0.24
    const showNade = !!(vision && inHand && !showBombKit && (heldNade || throwingNow))
    const activeNadeType = heldNade || this.nadeThrowType || 'frag'
    if (showBombKit) {
      const aspectScale = Math.min(1, this.handEye.aspect / 1.4)
      for (const w of this.weapons) if (w) w.visible = false
      for (const km of this.knifeModels.values()) km.visible = false
      for (const nMesh of Object.values(this.nadeModels)) nMesh.visible = false
      if (!this.bombRig) this.bombRig = buildBombViewModel(this.rig)
      if (rigPlanting) {
        this.rig.position.set(0.01 * aspectScale, -0.108 + Math.sin(time * 2.1) * 0.003, -0.345)
        this.rig.rotation.set(0.05, 0, 0)
      } else {
        this.rig.position.set(0, -0.102 + Math.sin(time * 2.4) * 0.004, -0.345)
        this.rig.rotation.set(-0.08, 0, 0)
      }
      const fuseLeft = rigBomb.detonateAt ? Math.max(0, (rigBomb.detonateAt - now) / 1000) : 35
      this.bombRig.update(
        rigPlanting ? 'plant' : 'defuse',
        rigPlanting ? rigBomb.plantProgress : rigBomb.defuseProgress,
        time,
        fuseLeft
      )
      this.flash.visible = false
      this.muzzleSmoke.visible = false
      this.muzzleLight.intensity = 0
      if (this.knifeTrail) this.knifeTrail.visible = false
    } else if (showNade) {
      if (this.bombRig) this.bombRig.update(null, 0, time)
      const aspectScale = Math.min(1, this.handEye.aspect / 1.4)
      const strideSway = this.moveSway * (rigHolder.crouch ? 0.45 : 1)
      const throwT = throwingNow ? Math.min(1, this.nadeThrowAge / 0.24) : 0
      const flick = throwingNow ? Math.sin(throwT * Math.PI) : 0
      this.rig.position.set(
        0.165 * aspectScale + Math.cos(this.bob) * 0.01 * strideSway - flick * 0.07,
        -0.135 + Math.sin(time * 2.1) * 0.004 + Math.abs(Math.sin(this.bob)) * 0.007 * strideSway + flick * 0.095 - (throwT > 0.5 ? (throwT - 0.5) * 0.24 : 0),
        -0.37 - flick * 0.2
      )
      this.rig.rotation.set(
        0.16 - flick * 0.85,
        -0.14 + flick * 0.22,
        0.08 + Math.sin(this.bob) * 0.025 * strideSway
      )
      for (const w of this.weapons) if (w) w.visible = false
      for (const km of this.knifeModels.values()) km.visible = false
      if (!this.nadeModels[activeNadeType]) {
        this.nadeModels[activeNadeType] = grenadeModel(this.rig, activeNadeType, true)
      }
      for (const [tKey, nMesh] of Object.entries(this.nadeModels)) {
        nMesh.visible = tKey === activeNadeType
        if (nMesh.visible) {
          const pinHand = nMesh.getObjectByName('PinHand')
          if (pinHand) {
            pinHand.position.x = -0.068 - flick * 0.09
            pinHand.position.y = 0.024 - flick * 0.06
          }
        }
      }
      this.flash.visible = false
      this.muzzleSmoke.visible = false
      this.muzzleLight.intensity = 0
      if (this.knifeTrail) this.knifeTrail.visible = false
    } else if (inHand && rigHolder) {
      if (this.bombRig) this.bombRig.update(null, 0, time)
      for (const nMesh of Object.values(this.nadeModels)) nMesh.visible = false
      const nadeRecover =
        vision && this.nadeThrowAge >= 0.24 && this.nadeThrowAge < 0.48
          ? 1 - (this.nadeThrowAge - 0.24) / 0.24
          : 0
      const bombRecover = this.bombRecoverAge < 0.24 ? 1 - this.bombRecoverAge / 0.24 : 0
      const recoverT = Math.max(nadeRecover, bombRecover)
      const rigGunIdx = equipped(rigHolder)
      if (rigGunIdx === KNIFE_GUN_INDEX) {
        const activeKnifeId = sanitizeKnife(vision ? rigHolder.knife || this.knifeId : rigHolder.knife)
        const kInfo = knifeById(activeKnifeId)
        if (this.lastRigGunSlot !== KNIFE_SLOT || this.lastRigKnifeId !== activeKnifeId) {
          this.triggerKnifeDraw()
          this.lastRigGunSlot = KNIFE_SLOT
          this.lastRigKnifeId = activeKnifeId
        }
        for (const w of this.weapons) if (w) w.visible = false
        const kModel = this.ensureKnifeViewModel(activeKnifeId)
        for (const [kid, km] of this.knifeModels) km.visible = kid === activeKnifeId

        const aspectScale = Math.min(1, this.handEye.aspect / 1.4)
        const raiseEase = alpineWeaponRaise < 1 ? 1 - Math.pow(1 - alpineWeaponRaise, 3) : 1
        const strideSway = this.moveSway * (rigHolder.crouch ? 0.45 : 1)
        const dYaw = this.lastCamYaw != null ? angleDelta(this.lastCamYaw, this.eye.rotation.y) : 0
        const dPitch = this.lastCamPitch != null ? this.eye.rotation.x - this.lastCamPitch : 0
        this.lastCamYaw = this.eye.rotation.y
        this.lastCamPitch = this.eye.rotation.x

        const km = this.knifeMotion
        stepKnifeSprings(km, {
          dt,
          dYaw,
          dPitch,
          yaw: this.eye.rotation.y,
          vx: rigHolder.vx || 0,
          vz: rigHolder.vz || 0,
          vy: rigHolder.vy || 0,
          crouch: !!rigHolder.crouch,
          airborne: this.airborne > 0.08,
          holdingKnife: true
        })

        // Organic idle breath + dynamic tactical sprint figure-8 + spring wrist lag + strafe bank + landing dip
        const breathY = Math.sin(time * 2.15) * 0.0034 + Math.cos(time * 1.07) * 0.0014
        const breathR = Math.sin(time * 1.65) * 0.012
        const bobSin = Math.sin(this.bob)
        const bobCos = Math.cos(this.bob)
        const sprintFwd = Math.max(0, km.fwdLean)

        let px =
          0.212 * aspectScale -
          km.crouchBlend * 0.022 -
          km.strafeRoll * 0.026 -
          km.lagX * 0.48 +
          bobCos * 0.026 * strideSway
        let py =
          -0.166 +
          breathY +
          km.landY -
          km.crouchBlend * 0.024 -
          sprintFwd * 0.014 -
          (1 - raiseEase) * 0.22 -
          recoverT * 0.18 +
          Math.abs(bobSin) * 0.019 * strideSway -
          km.lagY * 0.36
        let pz =
          -0.372 -
          strideSway * 0.032 -
          sprintFwd * 0.024 +
          km.crouchBlend * 0.022
        let rx =
          0.085 +
          breathR -
          km.crouchBlend * 0.08 -
          sprintFwd * 0.095 -
          (1 - raiseEase) * 0.44 -
          recoverT * 0.38 -
          km.lagY * 0.95 +
          km.landY * 1.45
        let ry =
          0.34 +
          km.crouchBlend * 0.12 -
          km.lagX * 1.25 -
          km.strafeRoll * 0.075
        let rz =
          0.135 +
          km.crouchBlend * 0.16 +
          km.lagX * 1.08 -
          km.strafeRoll * 0.175

        if (strideSway > 0.002) {
          rx += Math.sin(this.bob * 2) * 0.034 * strideSway - 0.055 * strideSway
          ry += bobCos * 0.068 * strideSway
          rz += bobSin * 0.075 * strideSway
        }
        if (this.airborne > 0.002) {
          const airVy = Math.max(-1, Math.min(1, (rigHolder.vy || 0) / 5.4))
          py += -0.028 * airVy * this.airborne
          rx += -0.085 * airVy * this.airborne
          rz += -0.11 * this.airborne
        }

        // Signature per-knife animated sub-parts (blade spin pivot, articulated Karambit fingers, butterfly handles, VoidCore, off-hand)
        const isKarambit = kInfo.gripStyle === 'reverse'
        if (isKarambit) {
          // Hero CS2/Valorant Karambit ready stance: closed fist sits naturally in lower-right view
          // with the handle deeply enclosed in the hand, index finger cleanly inside the gold ring,
          // and the sweeping upward-hooking Solar Fade tiger-claw aimed boldly toward crosshair!
          px -= 0.022 * aspectScale
          py += 0.042
          pz += 0.008
          rx += 0.04
          ry += 0.14
          rz += 0.18
        }
        const bladePivot = kModel.getObjectByName('KnifeBladePivot')
        const safeH = kModel.getObjectByName('SafeHandle')
        const biteH = kModel.getObjectByName('BiteHandle')
        const leftHand = kModel.getObjectByName('KnifeLeftHand')
        const voidCore = kModel.getObjectByName('VoidCore')
        const lowerFingers = kModel.getObjectByName('KnifeLowerFingers')
        const thumbPivot = kModel.getObjectByName('KnifeThumb')
        const palmGroup = kModel.getObjectByName('KnifePalm')
        const baseBladeRx = isKarambit ? -0.38 : 0.14
        const baseBladeRy = isKarambit ? 0 : 0.1
        const baseBladeRz = isKarambit ? 0 : -0.18
        // Tip whip inertia: normal knives flex across wrist; Karambit swings purely around index-finger X axis!
        let bRx = isKarambit
          ? baseBladeRx - km.lagY * 0.16 - km.lagX * 0.1 + bobSin * 0.028 * strideSway
          : baseBladeRx - km.lagY * 0.24
        let bRy = isKarambit ? 0 : baseBladeRy - km.lagX * 0.32 + bobCos * 0.045 * strideSway
        let bRz = isKarambit ? 0 : baseBladeRz + km.lagX * 0.26 - km.strafeRoll * 0.08
        let sFan = 0.015
        let bFan = -0.015
        let fingerOpen = 0
        let thumbLift = 0
        let lOx = -km.strafeRoll * 0.018
        let lOy = km.landY * 0.75 + km.crouchBlend * 0.018
        let lOz = -sprintFwd * 0.028
        let lRx = 0.24 - sprintFwd * 0.12 + bobSin * 0.08 * strideSway
        let lRy = 0.42 - bobCos * 0.1 * strideSway
        let lRz = -0.32 + km.strafeRoll * 0.14
        let targetCamPitch = 0
        let targetCamRoll = 0
        let trailAlpha = 0,
          trailAngle = 0,
          trailDir = 1
        let coreBoost = 1

        // 1. Choreographed Draw / Unsheathe Flourish (0..0.56s)
        if (this.knifeDrawAge < KNIFE_DRAW_DUR) {
          const d = evalKnifeDraw(this.knifeDrawAge / KNIFE_DRAW_DUR, kInfo.inspectStyle)
          px += d.px
          py += d.py
          pz += d.pz
          rx += d.rx
          ry += d.ry
          rz += d.rz
          bRx += d.bRx
          bRy += d.bRy
          bRz += d.bRz
          sFan = d.sFan
          bFan = d.bFan
          fingerOpen = Math.max(fingerOpen, d.fingerOpen || 0)
          thumbLift = Math.max(thumbLift, d.thumbLift || 0)
          lOx += d.lOx
          lOy += d.lOy
          lOz += d.lOz
          coreBoost = Math.max(coreBoost, d.coreBoost)
        }

        // 2. 4-Phase Kinetic 3-Hit Quick Slash Combo & Lethal Corkscrew Heavy Stab
        if (this.knifeSwingAge < this.knifeSwingDur) {
          const sw = evalKnifeSwing(
            this.knifeSwingAge / this.knifeSwingDur,
            this.knifeSwingHeavy,
            this.knifeSwingCombo,
            kInfo.inspectStyle
          )
          px += sw.px
          py += sw.py
          pz += sw.pz
          rx += sw.rx
          ry += sw.ry
          rz += sw.rz
          bRx += sw.bRx
          bRy += sw.bRy
          bRz += sw.bRz
          sFan = sw.sFan
          bFan = sw.bFan
          fingerOpen = Math.max(fingerOpen, sw.fingerOpen || 0)
          thumbLift = Math.max(thumbLift, sw.thumbLift || 0)
          lOx += sw.lOx
          lOy += sw.lOy
          lOz += sw.lOz
          targetCamPitch = sw.camPitch
          targetCamRoll = sw.camRoll
          trailAlpha = sw.trailAlpha
          trailAngle = sw.trailAngle
          trailDir = sw.trailDir
          coreBoost = Math.max(coreBoost, sw.coreBoost)
        } else if (this.knifeInspectAge < this.knifeInspectDur) {
          // 3. Showcase-Grade Inspect Flourish (2.35s admiring both bevels + per-knife tricks!)
          const ins = evalKnifeInspect(this.knifeInspectAge / this.knifeInspectDur, kInfo.inspectStyle)
          px += ins.px
          py += ins.py
          pz += ins.pz
          rx += ins.rx
          ry += ins.ry
          rz += ins.rz
          bRx += ins.bRx
          bRy += ins.bRy
          bRz += ins.bRz
          sFan = ins.sFan
          bFan = ins.bFan
          fingerOpen = Math.max(fingerOpen, ins.fingerOpen || 0)
          thumbLift = Math.max(thumbLift, ins.thumbLift || 0)
          lOx += ins.lOx
          lOy += ins.lOy
          lOz += ins.lOz
          coreBoost = Math.max(coreBoost, ins.coreBoost)
        }

        // Hit-confirm physical impact shudder when blade connects on enemy or clangs off cover!
        if (km.hitRecoil > 0.004) {
          const sh = km.hitRecoil
          const vib = Math.sin(time * 95) * sh
          pz += sh * (km.hitHeavy ? 0.042 : 0.024)
          px += vib * 0.008
          rx += sh * (km.hitHeavy ? 0.16 : 0.09)
          if (isKarambit) bRx += vib * 0.18
          else bRz += vib * 0.22
        }

        // Smooth camera melee punch into state for next-frame eye rotation
        const camSmooth = 1 - Math.exp(-dt * 24)
        km.camPitch += (targetCamPitch - km.camPitch) * camSmooth
        km.camRoll += (targetCamRoll - km.camRoll) * camSmooth

        this.rig.position.set(px, py, pz)
        this.rig.rotation.set(rx, ry, rz)
        if (bladePivot) bladePivot.rotation.set(bRx, bRy, bRz)
        if (lowerFingers) {
          // At rest (fingerOpen=0), fingers wrap tightly around all 4 sides of the handle inside the fist;
          // during finger spins, they open smoothly outward (+X) so the spinning blade clears cleanly!
          lowerFingers.position.set(0.024 + fingerOpen * 0.028, -0.024 - fingerOpen * 0.012, -0.064)
          lowerFingers.rotation.set(0, fingerOpen * 0.14, fingerOpen * 1.62)
        }
        if (thumbPivot) {
          // At rest (thumbLift=0), thumb arches cleanly over the upper ring rim & braces the index collar; lifts clear during spins!
          thumbPivot.position.set(0.022 + thumbLift * 0.022, 0.006 + thumbLift * 0.014, 0.018 + thumbLift * 0.008)
          thumbPivot.rotation.set(thumbLift * 0.28, 0, -thumbLift * 1.18)
        }
        if (palmGroup) {
          palmGroup.position.set(fingerOpen * 0.024, 0, 0)
        }
        if (safeH) safeH.rotation.x = sFan
        if (biteH) biteH.rotation.x = bFan
        if (voidCore) {
          voidCore.rotation.z += dt * 2.4 * coreBoost
          voidCore.rotation.x = Math.sin(time * 2.6 * Math.min(3, coreBoost)) * 0.24
        }
        if (leftHand) {
          // Natural sprinter counter-swing on left off-hand!
          leftHand.position.set(
            -0.34 + lOx - bobCos * 0.022 * strideSway,
            -0.115 + lOy + Math.abs(bobSin) * 0.018 * strideSway - sprintFwd * 0.014,
            0.055 + lOz - bobSin * 0.028 * strideSway
          )
          leftHand.rotation.set(lRx, lRy, lRz)
        }
        if (this.knifeTrail) {
          if (trailAlpha > 0.015) {
            this.knifeTrail.visible = true
            this.knifeTrail.material.color.set(kInfo.accent || '#d8f0ff')
            this.knifeTrail.material.opacity = trailAlpha * (this.knifeSwingHeavy ? 0.58 : 0.44)
            this.knifeTrail.position.set(0.01 * trailDir, -0.025, -0.46)
            this.knifeTrail.scale.set(
              trailDir * (this.knifeSwingHeavy ? 1.15 : 1.0),
              this.knifeSwingHeavy ? 0.82 : 1.0,
              1
            )
            this.knifeTrail.rotation.set(0.12, 0.14 * trailDir, trailAngle)
          } else {
            this.knifeTrail.visible = false
          }
        }
        this.flash.visible = false
        this.muzzleSmoke.visible = false
        this.muzzleLight.intensity = 0
        this.shellInst.visible = false
      } else {
        const g = guns[rigGunIdx]
        if (this.lastRigGunSlot !== rigHolder.gun || this.lastRigWeaponIdx !== rigGunIdx) {
          this.triggerGunDraw()
          this.lastRigGunSlot = rigHolder.gun
          this.lastRigWeaponIdx = rigGunIdx
        }
        if (this.knifeTrail) this.knifeTrail.visible = false
        this.knifeMotion.sprintFov *= Math.exp(-dt * 10)
        this.knifeMotion.camPitch *= Math.exp(-dt * 16)
        this.knifeMotion.camRoll *= Math.exp(-dt * 16)
        for (const km of this.knifeModels.values()) km.visible = false
        const reload = rigHolder.reloadAt ? Math.max(0, Math.min(1, (rigHolder.reloadAt - now) / g.reload)) : 0
        const isCarbine = rigGunIdx === 0
        const rigFocus = g.family === 'Sniper' ? 0 : this.focus
        if (reload > 0 || rigFocus > 0.12) this.gunInspectAge = 9

        const dYaw = this.lastCamYaw != null ? angleDelta(this.lastCamYaw, this.eye.rotation.y) : 0
        const dPitch = this.lastCamPitch != null ? this.eye.rotation.x - this.lastCamPitch : 0
        this.lastCamYaw = this.eye.rotation.y
        this.lastCamPitch = this.eye.rotation.x

        const gm = this.gunMotion
        stepGunSprings(gm, {
          dt,
          dYaw,
          dPitch,
          focus: rigFocus,
          yaw: this.eye.rotation.y,
          vx: rigHolder.vx || 0,
          vz: rigHolder.vz || 0,
          vy: rigHolder.vy || 0,
          crouch: !!rigHolder.crouch,
          airborne: this.airborne > 0.08,
          reloading: reload > 0,
          recentlyFired: this.kick > 0.08
        })

        const weight = 1 - gm.adsEase
        const adsMid = Math.sin(gm.adsEase * Math.PI)
        const { carry, sight, muzzle, yaw: carryYaw, pitch: carryPitch = 0 } = weaponPose[rigGunIdx]
        const aspectScale = Math.min(1, this.handEye.aspect / 1.4)
        const raiseEase = alpineWeaponRaise < 1 ? 1 - Math.pow(1 - alpineWeaponRaise, 3) : 1
        const strideSway = this.moveSway * (rigHolder.crouch ? 0.45 : 1) * (0.28 + 0.72 * weight)
        const lagAmt = 0.16 + 0.84 * weight
        const sprintAmt = isCarbine ? gm.sprintCarry * weight : gm.sprintCarry * weight * 0.55

        // Base carry/ADS + second-order spring recoil, strafe bank, sprint low-ready cant, crouch brace & landing bounce
        const breathY = Math.sin(time * 1.75) * (0.0018 * (0.35 + 0.65 * weight))
        const breathX = Math.cos(time * 0.92) * (0.0009 * weight)
        const bobSin = Math.sin(this.bob)
        const bobCos = Math.cos(this.bob)

        let px =
          carry[0] * weight * aspectScale +
          breathX -
          gm.crouchBlend * 0.012 * weight -
          gm.strafeRoll * 0.02 * weight -
          sprintAmt * 0.032 +
          bobCos * (isCarbine ? 0.016 : 0.011) * strideSway -
          gm.lagX * 0.38 * lagAmt
        let py =
          carry[1] * weight -
          sight * gm.adsEase +
          breathY +
          gm.landY * (0.45 + 0.55 * weight) -
          gm.crouchBlend * 0.01 * weight -
          sprintAmt * 0.022 -
          (1 - raiseEase) * 0.24 -
          recoverT * 0.18 +
          Math.abs(bobSin) * (isCarbine ? 0.011 : 0.006) * strideSway -
          gm.lagY * 0.3 * lagAmt
        let pz =
          carry[2] +
          gm.recZ +
          gm.crouchBlend * 0.018 * weight -
          sprintAmt * 0.02 +
          adsMid * 0.016
        let rx =
          carryPitch * weight +
          gm.recPitch -
          sprintAmt * 0.085 -
          (1 - raiseEase) * 0.42 -
          recoverT * 0.38 -
          gm.lagY * 0.75 * lagAmt +
          gm.landY * 1.15 * weight
        let ry =
          carryYaw * weight * aspectScale +
          sprintAmt * 0.26 -
          gm.lagX * 1.05 * lagAmt -
          gm.strafeRoll * 0.045 * weight
        let rz =
          -0.04 * weight +
          gm.recRoll -
          adsMid * 0.13 +
          sprintAmt * 0.22 +
          gm.crouchBlend * 0.06 * weight -
          gm.strafeRoll * 0.135 * weight +
          gm.lagX * 0.9 * lagAmt

        let reloadAnim = null
        let extraSlideZ = 0
        if (reload > 0) {
          if (isCarbine) {
            reloadAnim = evalCarbineReload(1 - reload)
            px += reloadAnim.px
            py += reloadAnim.py
            pz += reloadAnim.pz
            rx += reloadAnim.rx
            ry += reloadAnim.ry
            rz += reloadAnim.rz
            extraSlideZ = Math.max(extraSlideZ, reloadAnim.slideZ)
          } else {
            const dip = Math.sin(Math.PI * reload)
            py -= dip * 0.13
            rx -= dip * 0.45
            ry += dip * 0.35
            rz -= dip * 0.59
          }
        } else if (this.gunDrawAge < GUN_DRAW_DUR) {
          const d = evalGunDraw(this.gunDrawAge / GUN_DRAW_DUR, isCarbine)
          px += d.px
          py += d.py
          pz += d.pz
          rx += d.rx
          ry += d.ry
          rz += d.rz
          extraSlideZ = Math.max(extraSlideZ, d.slideZ)
        } else if (isCarbine && this.gunInspectAge < GUN_INSPECT_DUR) {
          const ins = evalCarbineInspect(this.gunInspectAge / GUN_INSPECT_DUR)
          px += ins.px
          py += ins.py
          pz += ins.pz
          rx += ins.rx
          ry += ins.ry
          rz += ins.rz
          extraSlideZ = Math.max(extraSlideZ, ins.slideZ)
        }

        if (strideSway > 0.002) {
          rx += Math.sin(this.bob * 2) * (isCarbine ? 0.017 : 0.011) * strideSway
          ry += bobCos * (isCarbine ? 0.028 : 0.016) * strideSway
          rz += bobSin * (isCarbine ? 0.036 : 0.022) * strideSway
        }
        if (this.airborne > 0.002) {
          const airAmt = this.airborne * (0.55 + 0.45 * weight)
          const airVy = Math.max(-1, Math.min(1, (rigHolder.vy || 0) / 5.4))
          px += Math.sin(time * 9.2) * 0.014 * airAmt
          py += (-0.02 * airVy + Math.cos(time * 11.4) * 0.012) * airAmt
          rx += (-0.06 * airVy + Math.sin(time * 8.6) * 0.032) * airAmt
          ry += Math.cos(time * 7.8) * 0.038 * airAmt
          rz += (-0.075 + Math.sin(time * 6.5) * 0.045) * airAmt
        }

        this.rig.position.set(px, py, pz)
        this.rig.rotation.set(rx, ry, rz)
        const wasMissing = !this.weapons[rigGunIdx]
        const model = modelFor(this.weapons, this.rig, rigGunIdx, true)
        if (wasMissing) applyRankFinish(this.finishId)
        this.weapons.forEach((w, i) => {
          if (w) w.visible = rigGunIdx === i
        })
        const support = model.userData.support
        if (support) {
          const stroke = sea * 5.4,
            pull = rigHolder.swimming ? 1 - this.focus : 0
          support.position.set(
            -(0.32 + 0.1 * Math.cos(stroke)) * pull,
            (-0.064 + 0.1 * Math.sin(stroke)) * pull,
            (-0.08 - 0.18 * Math.cos(stroke)) * pull
          )
          support.rotation.set(-0.62 * pull, 0.58 * pull, 0.44 * pull)
          this.rig.position.y -= 0.045 * pull
        }
        animateAction(model, rigHolder, this.kick, now, reloadAnim, extraSlideZ)
        this.flash.visible = this.kick > 0.32
        this.flash.position.fromArray(muzzle)
        this.flash.scale.setScalar(this.kick * (rigHolder.gun ? 0.84 : 1.05))
        this.muzzleLight.position.set(muzzle[0], muzzle[1] + 0.03, muzzle[2] + 0.08)
        this.muzzleLight.intensity = this.kick > 0.16 ? 5.2 * this.kick * this.kick : 0
        // Rising translucent gunsmoke puff from the barrel
        this.smokeAge += dt
        if (this.smokeAge < 0.42) {
          const s = this.smokeAge / 0.42
          this.muzzleSmoke.visible = true
          this.muzzleSmoke.position.set(
            muzzle[0] + s * 0.015,
            muzzle[1] + 0.02 + s * 0.11,
            muzzle[2] - s * 0.06
          )
          this.muzzleSmoke.scale.setScalar(0.06 + s * 0.24)
          this.muzzleSmoke.material.opacity = 0.24 * (1 - s) * (1 - s)
        } else {
          this.muzzleSmoke.visible = false
        }
        // Update zero-allocation pooled InstancedMesh brass shell casings (1 draw call!)
        let anyShell = false
        let dirtyShell = false
        for (let i = 0; i < MAX_SHELLS; i++) {
          const sh = this.shellSlots[i]
          if (!sh.active) continue
          dirtyShell = true
          sh.age += dt
          if (sh.age > 0.48) {
            sh.active = false
            this.shellInst.setMatrixAt(i, _zeroMat)
            continue
          }
          anyShell = true
          sh.vy -= 5.8 * dt
          sh.px += sh.vx * dt
          sh.py += sh.vy * dt
          sh.pz += sh.vz * dt
          sh.rx += sh.sx * dt
          sh.ry += sh.sy * dt
          sh.rz += sh.sz * dt
          sparkDummy.position.set(sh.px, sh.py, sh.pz)
          sparkDummy.rotation.set(sh.rx, sh.ry, sh.rz)
          sparkDummy.scale.setScalar(1)
          sparkDummy.updateMatrix()
          this.shellInst.setMatrixAt(i, sparkDummy.matrix)
        }
        this.shellInst.visible = anyShell
        if (dirtyShell) this.shellInst.instanceMatrix.needsUpdate = true
      }
    } else {
      if (this.bombRig) this.bombRig.update(null, 0, time)
      this.muzzleLight.intensity = 0
      this.shellInst.visible = false
      if (this.knifeTrail) this.knifeTrail.visible = false
    }
    this.eye.updateMatrixWorld()
    // Sync 1st-person viewmodel sun & sky rim lights with real world camera orientation (zero allocations!)
    if (inHand && !this.scoped) {
      _tmpQ.copy(this.eye.quaternion).invert()
      _tmpV1.copy(SUN_DIR).applyQuaternion(_tmpQ).multiplyScalar(6)
      this.handSun.position.copy(_tmpV1)
      _tmpV2.set(-SUN_DIR.x, 0.52, -SUN_DIR.z).normalize().applyQuaternion(_tmpQ).multiplyScalar(5)
      this.handRim.position.copy(_tmpV2)
    }
    this.syncGrenades(match, now, dt, time)
    this.flashOverlay = vision
      ? flashIntensity(me, now)
      : firstPersonSpec
        ? flashIntensity(subject, now) * 0.72
        : 0
    this.smokeVeil =
      subject || freeCamSpec
        ? insideSmokeAmount(match, this.eye.position.x, this.eye.position.y, this.eye.position.z, now)
        : 0
    // Resolve shots only after this frame's camera, recoil and muzzle pose agree.
    for (const { e, local } of this.pendingShots) {
      const fromRig =
        inHand &&
        rigHolder &&
        (local || (firstPersonSpec && e.id === rigHolder.id)) &&
        (e.weapon ?? e.gun) === equipped(rigHolder)
      this.emitTracer(e, fromRig)
    }
    this.pendingShots.length = 0

    // Zero-allocation update of pooled InstancedMesh tracers & velocity-stretched glowing impact sparks!
    const pool = this.vfxPool
    if (pool) {
      let anyTracer = false
      let anySpark = false
      for (let i = 0; i < MAX_TRACERS; i++) {
        const fx = pool.traceSlots[i]
        if (!fx.active) continue
        const t = fx.age
        const showStreak = t < fx.flight
        if (showStreak) {
          anyTracer = true
          const front = Math.min(fx.distance, 0.72 + (t / fx.flight) * fx.distance)
          const tail = Math.min(front, Math.max(0, (t - 0.042) / fx.flight) * fx.distance)
          const len = Math.max(0.01, front - tail)
          const mid = (front + tail) * 0.5
          _tmpV1.copy(fx.start).addScaledVector(fx.delta, mid)
          _tmpV2.set(0.014, len, 0.014)
          _tmpM4.compose(_tmpV1, fx.quat, _tmpV2)
          pool.tracerCoreMesh.setMatrixAt(i, _tmpM4)
          _tmpV2.set(0.034, len, 0.034)
          _tmpM4.compose(_tmpV1, fx.quat, _tmpV2)
          pool.tracerGlowMesh.setMatrixAt(i, _tmpM4)
        } else {
          pool.tracerCoreMesh.setMatrixAt(i, _zeroMat)
          pool.tracerGlowMesh.setMatrixAt(i, _zeroMat)
        }

        const impactAge = t - fx.flight
        const showSparks = impactAge >= 0 && impactAge < 0.22
        const baseIdx = i * SPARKS_PER_SHOT
        if (showSparks) {
          anySpark = true
          const shrink = Math.max(0.05, 1 - impactAge / 0.22)
          for (let j = 0; j < SPARKS_PER_SHOT; j++) {
            const sp = fx.sparks[j]
            sp.vy -= 9.5 * dt
            sp.px += sp.vx * dt
            sp.py += sp.vy * dt
            sp.pz += sp.vz * dt
            const spd = Math.hypot(sp.vx, sp.vy, sp.vz)
            if (spd > 0.05) {
              _tmpV4.set(sp.vx / spd, sp.vy / spd, sp.vz / spd)
              _tmpQ2.setFromUnitVectors(up, _tmpV4)
            } else {
              _tmpQ2.identity()
            }
            _tmpV1.set(sp.px, sp.py, sp.pz)
            // Velocity-stretched glowing hot metal/concrete spark streaks!
            _tmpV2.set(0.65 * shrink, Math.min(3.4, 0.8 + spd * 0.36) * shrink, 0.65 * shrink)
            _tmpM4.compose(_tmpV1, _tmpQ2, _tmpV2)
            pool.impactSparkMesh.setMatrixAt(baseIdx + j, _tmpM4)
          }
        } else if (impactAge >= 0.22) {
          for (let j = 0; j < SPARKS_PER_SHOT; j++) {
            pool.impactSparkMesh.setMatrixAt(baseIdx + j, _zeroMat)
          }
        }

        if (fx.puff) {
          fx.puff.visible = impactAge >= 0 && impactAge < 0.36
          if (fx.puff.visible) {
            const pf = impactAge / 0.36
            fx.puff.position.y += dt * 0.45
            fx.puff.scale.setScalar((fx.hit ? 0.2 : 0.24) + pf * (fx.hit ? 0.36 : 0.62))
            fx.puff.material.opacity = (fx.hit ? 0.48 : 0.4) * (1 - pf) * (1 - pf)
          }
        }

        fx.age += dt
        if (t > fx.flight + 0.36) {
          fx.active = false
          if (fx.puff) {
            fx.puff.visible = false
            fx.puff = null
          }
          pool.tracerCoreMesh.setMatrixAt(i, _zeroMat)
          pool.tracerGlowMesh.setMatrixAt(i, _zeroMat)
          for (let j = 0; j < SPARKS_PER_SHOT; j++) {
            pool.impactSparkMesh.setMatrixAt(baseIdx + j, _zeroMat)
          }
        }
      }
      if (anyTracer || pool.tracerCoreMesh.visible) {
        pool.tracerCoreMesh.visible = anyTracer
        pool.tracerGlowMesh.visible = anyTracer
        pool.tracerCoreMesh.instanceMatrix.needsUpdate = true
        pool.tracerGlowMesh.instanceMatrix.needsUpdate = true
      }
      if (anySpark || pool.impactSparkMesh.visible) {
        pool.impactSparkMesh.visible = anySpark
        pool.impactSparkMesh.instanceMatrix.needsUpdate = true
      }
    }

    // Adaptive Dynamic Resolution Scaling governor keeps FPS rock-steady under heavy GPU loads
    this.stepDynamicResolution(dt, overview)

    // Smart dynamic shadow cadence (saves ~30% depth-pass GPU work in-match, and skips idle shadow rebuilds on home overview!)
    const frameIdx = this.frameIndex++
    const shadowInterval = this.quality === 'low' ? 6 : this.quality === 'medium' ? 4 : 3
    if (
      (!overview && frameIdx % shadowInterval === 0) ||
      (overview && (frameIdx === 0 || ((raid || heliMap) && frameIdx % 30 === 0)))
    ) {
      this.gl.shadowMap.needsUpdate = true
    }

    this.scoped = !!(canScopeNow && !showNade && !showBombKit && adsFocus)

    // Render world + viewmodel into linear HDR multisampled target
    this.gl.setRenderTarget(this.frame)
    this.gl.clear()
    this.gl.render(this.scene, this.eye)
    if (inHand && !this.scoped) {
      this.gl.clearDepth()
      this.gl.render(this.handScene, this.handEye)
    }

    // Dual-scale optical bloom pyramid: High = 1/4 + 1/8 wide cinema glow (1/4 single-tier in overview behind frosted glass); Med = 1/4; Low = bypassed!
    if (this.quality !== 'low') {
      this.postQuad.material = this.blurMat
      this.blurMat.uniforms.extract.value = 1
      this.blurMat.uniforms.image.value = this.frame.texture
      this.blurMat.uniforms.direction.value.set(1.45 / this.glowA.width, 0)
      this.gl.setRenderTarget(this.glowA)
      this.gl.render(this.postScene, this.postEye)

      this.blurMat.uniforms.extract.value = 0
      this.blurMat.uniforms.image.value = this.glowA.texture
      this.blurMat.uniforms.direction.value.set(0, 1.45 / this.glowB.height)
      this.gl.setRenderTarget(this.glowB)
      this.gl.render(this.postScene, this.postEye)

      if (this.quality === 'high' && !overview) {
        this.blurMat.uniforms.image.value = this.glowB.texture
        this.blurMat.uniforms.direction.value.set(2.1 / this.glowC.width, 0)
        this.gl.setRenderTarget(this.glowC)
        this.gl.render(this.postScene, this.postEye)

        this.blurMat.uniforms.image.value = this.glowC.texture
        this.blurMat.uniforms.direction.value.set(0, 2.1 / this.glowD.height)
        this.gl.setRenderTarget(this.glowD)
        this.gl.render(this.postScene, this.postEye)
        this.finishMat.uniforms.uBloomMix.value.set(0.16, 0.14)
      } else {
        this.finishMat.uniforms.uBloomMix.value.set(0.22, 0)
      }
    } else {
      this.finishMat.uniforms.uBloomMix.value.set(0, 0)
    }

    // Analytical screen-space sun glare veil (only when camera faces sun hemisphere & not overcast/scoped)
    const glareBase = this.scoped || this.quality === 'low' ? 0 : (this.currentPreset?.sunGlare ?? 0.85)
    if (glareBase > 0.02) {
      _tmpV1.set(0, 0, -1).applyQuaternion(this.eye.quaternion)
      const align = _tmpV1.dot(SUN_DIR)
      if (align > 0.35) {
        _tmpV2.copy(this.eye.position).addScaledVector(SUN_DIR, 260).project(this.eye)
        this.finishMat.uniforms.uSunScreen.value.set(_tmpV2.x * 0.5 + 0.5, _tmpV2.y * 0.5 + 0.5)
        const f = (align - 0.35) / 0.65
        this.finishMat.uniforms.uSunGlare.value = f * f * glareBase * 0.85
      } else {
        this.finishMat.uniforms.uSunGlare.value = 0
      }
    } else {
      this.finishMat.uniforms.uSunGlare.value = 0
    }
    this.finishMat.uniforms.uSharpness.value =
      this.quality === 'low' ? 0.42 : this.dynamicScale < 0.96 ? 0.68 : 0.56
    this.finishMat.uniforms.uTrauma.value = Math.min(1, this.shake * 0.95)

    if (marketPreview?.canvas) {
      const studio = this.studio()
      if (marketPreview.paintThumbs && marketPreview.thumbContainer) {
        if (marketPreview.knifeOnlyThumbs) {
          studio.paintKnifeThumbnails(marketPreview.thumbContainer)
        } else {
          studio.paintThumbnails(
            marketPreview.thumbContainer,
            marketPreview.thumbFinish || this.finishId,
            this.finishId
          )
        }
      }
      if (marketPreview.knife) {
        studio.renderKnifeStage(marketPreview.canvas, marketPreview.knife, time, dt)
      } else {
        studio.renderStage(
          marketPreview.canvas,
          marketPreview.gun,
          marketPreview.finish || this.finishId,
          this.finishId,
          time,
          dt
        )
      }
    }

    this.postQuad.material = this.finishMat
    this.gl.setRenderTarget(null)
    this.gl.render(this.postScene, this.postEye)
  }
}

function planBounds(yard, w, h) {
  const minX = yard.minX ?? -yard.x,
    maxX = yard.maxX ?? yard.x,
    minZ = yard.minZ ?? -yard.z,
    maxZ = yard.maxZ ?? yard.z
  const spanX = maxX - minX,
    spanZ = maxZ - minZ
  const cx = (minX + maxX) / 2,
    cz = (minZ + maxZ) / 2
  const scale = Math.min((w - 22) / spanX, (h - 14) / spanZ)
  return {
    minX,
    maxX,
    minZ,
    maxZ,
    scale,
    X: (x) => w / 2 + (x - cx) * scale,
    Z: (z) => h / 2 + (z - cz) * scale
  }
}
const planCache = new Map()
function planBackdrop(yard, w, h, hasPlayers) {
  const key = `${yard.id}:${w}x${h}:${hasPlayers ? 1 : 0}`
  let bg = planCache.get(key)
  if (bg) return bg
  bg = document.createElement('canvas')
  bg.width = w
  bg.height = h
  const c = bg.getContext('2d')
  const { minX, maxX, minZ, maxZ, scale, X, Z } = planBounds(yard, w, h)
  if (yard === landing) {
    // Ocean covers the entire Breakwater map; land rects sit inside on the NW corner (South & East open).
    c.fillStyle = '#3c7585'
    c.fillRect(X(minX), Z(minZ), (maxX - minX) * scale, (maxZ - minZ) * scale)
    const quay = landRects[0]
    c.fillStyle = '#3d4f50'
    c.fillRect(X(quay.x - quay.w / 2), Z(quay.z - quay.d / 2), quay.w * scale, quay.d * scale)
    c.fillStyle = '#baa888'
    for (const r of landRects.slice(1))
      c.fillRect(X(r.x - r.w / 2), Z(r.z - r.d / 2), r.w * scale, r.d * scale)
    c.fillStyle = '#f1c774'
    for (const l of landing.ladders) c.fillRect(X(l.x) - 1.25, Z(l.z) - 1, 2.5, 2.5)
  }
  if (yard === blacktop) {
    // Clean architectural plan: outer airspace, dashed exfil line, compound tarmac, central Reactor Core
    c.fillStyle = '#253034'
    c.fillRect(X(minX), Z(minZ), (maxX - minX) * scale, (maxZ - minZ) * scale)
    c.strokeStyle = '#d4b48366'
    c.setLineDash([4, 3])
    c.strokeRect(
      X(-blacktop.extractRadius),
      Z(-blacktop.extractRadius),
      blacktop.extractRadius * 2 * scale,
      blacktop.extractRadius * 2 * scale
    )
    c.setLineDash([])
    c.fillStyle = '#3b4849'
    c.fillRect(
      X(-blacktop.compound),
      Z(-blacktop.compound),
      blacktop.compound * 2 * scale,
      blacktop.compound * 2 * scale
    )
    // Subtle tactical target zone shading for the central Reactor Core (no bright gamey circles)
    for (const site of blacktop.sites) {
      c.fillStyle = '#d89b5a28'
      c.fillRect(
        X(site.x - site.radius),
        Z(site.z - site.radius),
        site.radius * 2 * scale,
        site.radius * 2 * scale
      )
      c.strokeStyle = '#e2a96888'
      c.lineWidth = 1
      c.strokeRect(
        X(site.x - site.radius),
        Z(site.z - site.radius),
        site.radius * 2 * scale,
        site.radius * 2 * scale
      )
    }
  }
  if (yard === alpine) {
    // Architectural alpine multi-tier blueprint: glacial valley, L1 compound, L2 Skybridge/Station/Deck, Sites A & B
    c.fillStyle = '#1b2833'
    c.fillRect(0, 0, w, h)
    // Snow compound ground footprint (L1)
    c.fillStyle = '#364958'
    c.fillRect(X(-34), Z(-32), 68 * scale, 52 * scale)
    // Command Center (North L1/L2)
    c.fillStyle = '#465d70'
    c.fillRect(X(-18), Z(-32), 36 * scale, 20 * scale)
    // Power Station (West L1)
    c.fillStyle = '#4a545c'
    c.fillRect(X(-34), Z(-14), 16 * scale, 25 * scale)
    // Elevated L2 structures (Cable Station, Observation Deck, Skybridge T-span)
    c.fillStyle = '#5a7891'
    c.fillRect(X(-22), Z(20), 44 * scale, 14 * scale)
    c.fillRect(X(18), Z(2), 16 * scale, 16 * scale)
    c.fillStyle = '#6d94b0'
    c.fillRect(X(-18), Z(2), 36 * scale, 6 * scale)
    c.fillRect(X(-3.2), Z(-12), 6.4 * scale, 14 * scale)
    // Twin South Cableway lines extending down from Cable Station
    c.strokeStyle = '#ffba66aa'
    c.lineWidth = 1.4
    c.beginPath()
    for (const bay of CABLE_BAYS) {
      c.moveTo(X(bay.x), Z(24))
      c.lineTo(X(bay.x), h)
    }
    c.stroke()
    // Objective Site A (Command L2) & Site B (Power L1)
    for (const site of alpine.sites) {
      c.fillStyle = site.id === 'A' ? '#6ce0f538' : '#ffad4d38'
      c.beginPath()
      c.arc(X(site.x), Z(site.z), site.radius * scale, 0, Math.PI * 2)
      c.fill()
      c.strokeStyle = site.id === 'A' ? '#6ce0f5cc' : '#ffad4dcc'
      c.lineWidth = 1.1
      c.stroke()
      c.fillStyle = '#ffffff'
      c.font = 'bold 9px sans-serif'
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.fillText(site.id, X(site.x), Z(site.z))
    }
    c.textAlign = 'left'
    c.textBaseline = 'alphabetic'
  }
  if (yard === blackwater) {
    // Architectural Blackwater Dam blueprint (expanded 84m x 82m): forested gorge, Dam North header, 5 distinct zones & Sites A/B
    c.fillStyle = '#18241e'
    c.fillRect(0, 0, w, h)
    // Decorative Hydroelectric Dam & Gorge strip along top edge
    c.fillStyle = '#2d4042'
    c.fillRect(0, 0, w, Z(-38))
    c.fillStyle = '#687374'
    c.fillRect(X(-42), 2, 84 * scale, Math.max(3, Z(-38) - 5))
    // Outdoor Courtyards & Panoramic Terrace
    c.fillStyle = '#33423d'
    c.fillRect(X(-12), Z(-20), 24 * scale, 42 * scale) // Central Courtyard
    c.fillRect(X(-42), Z(-38), 44 * scale, 18 * scale) // Panoramic Terrace
    c.fillStyle = '#2b3433'
    c.fillRect(X(-28), Z(22), 56 * scale, 22 * scale) // Staging Courtyard
    // Indoor Industrial Hall (W), Maintenance Workshop (E), Operations Building (NE) & Upper Crossover Bridge
    c.fillStyle = '#475456'
    c.fillRect(X(-42), Z(-20), 30 * scale, 42 * scale) // Industrial Hall
    c.fillStyle = '#4e4c43'
    c.fillRect(X(12), Z(-20), 30 * scale, 42 * scale) // Maintenance Workshop
    c.fillStyle = '#53686c'
    c.fillRect(X(2), Z(-38), 40 * scale, 18 * scale) // Operations Building
    c.fillStyle = '#657c7d'
    c.fillRect(X(-12), Z(-2), 24 * scale, 6 * scale) // Upper Crossover Bridge
    // South wide 2-lane forest approach road stub
    c.fillStyle = '#242b2a'
    c.fillRect(X(-6.5), Z(44), 13 * scale, h - Z(44))
    // Objective Site A (Industrial Hall L1) & Site B (Operations L2)
    for (const site of blackwater.sites) {
      c.fillStyle = site.id === 'A' ? '#e3b34c38' : '#65d6c538'
      c.beginPath()
      c.arc(X(site.x), Z(site.z), site.radius * scale, 0, Math.PI * 2)
      c.fill()
      c.strokeStyle = site.id === 'A' ? '#e3b34ccc' : '#65d6c5cc'
      c.lineWidth = 1.1
      c.stroke()
      c.fillStyle = '#ffffff'
      c.font = 'bold 9px sans-serif'
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.fillText(site.id, X(site.x), Z(site.z))
    }
    c.textAlign = 'left'
    c.textBaseline = 'alphabetic'
  }
  const step =
    yard === landing ? 6 : yard === blacktop ? 12 : yard === alpine || yard === blackwater ? 8 : 3
  c.strokeStyle = '#adc0b81b'
  c.lineWidth = 1
  c.beginPath()
  for (let x = Math.ceil(minX / step) * step; x <= maxX; x += step) {
    c.moveTo(X(x), Z(minZ))
    c.lineTo(X(x), Z(maxZ))
  }
  for (let z = Math.ceil(minZ / step) * step; z <= maxZ; z += step) {
    c.moveTo(X(minX), Z(z))
    c.lineTo(X(maxX), Z(z))
  }
  c.stroke()
  c.strokeStyle = '#b6c4b999'
  c.strokeRect(X(minX), Z(minZ), (maxX - minX) * scale, (maxZ - minZ) * scale)
  for (const b of yard.covers) {
    if ((yard === alpine || yard === blackwater) && (b.landmark === 'railing' || b.landmark === 'sill')) continue
    c.fillStyle =
      yard === alpine || yard === blackwater
        ? b.landmark === 'generator' || b.landmark === 'turbine' || b.landmark === 'console'
          ? '#c99c38'
          : '#233034'
        : b.landmark === 'dispatch'
          ? '#dbc9a4'
          : b.landmark === 'bay'
            ? b.z < 0
              ? '#63847d'
              : '#a27359'
            : b.paint === 'crate' || b.paint === 'barrier'
              ? '#929b83'
              : '#697c77'
    c.fillRect(X(b.x - b.w / 2), Z(b.z - b.d / 2), b.w * scale, b.d * scale)
  }
  if (yard === landing) {
    c.fillStyle = '#f4c77e'
    c.font = 'bold 9px sans-serif'
    c.fillText(hasPlayers ? 'T' : 'Tower', X(tower.x) + 3, Z(tower.z) + 3)
  }
  planCache.set(key, bg)
  return bg
}

export function drawPlan(canvas, match, me, now, watchTarget = null, freeCam = null, showAllTeams = false) {
  if (!canvas) return
  const yard = arenaMap(match?.map)
  const c = canvas.getContext('2d'),
    w = canvas.width,
    h = canvas.height
  const { scale, X, Z } = planBounds(yard, w, h)
  c.clearRect(0, 0, w, h)
  c.drawImage(planBackdrop(yard, w, h, !!match?.players), 0, 0)
  if (yard === landing) {
    const b = boatState(match, now ?? match?.arrival ?? 0)
    if (!b.sinking || b.sinkDepth < 2.2) {
      c.save()
      c.translate(X(b.x), Z(b.z))
      c.rotate(-(b.yaw || 0))
      c.fillStyle = b.sinking ? '#e06458' : '#f1c774'
      c.fillRect(-2 * scale, -4 * scale, 4 * scale, 8 * scale)
      c.restore()
    }
  }
  const drawBombBlip = (bomb) => {
    if (!bomb || (bomb.state !== 'planted' && bomb.state !== 'defused')) return
    const bx = X(bomb.x),
      bz = Z(bomb.z)
    const defused = bomb.state === 'defused'
    const defusing = !defused && !!bomb.defuserId
    const pulse = ((now ?? 0) % 950) / 950
    c.save()
    if (!defused) {
      c.strokeStyle = defusing ? `rgba(102,242,255,${(1 - pulse) * 0.85})` : `rgba(255,77,59,${(1 - pulse) * 0.85})`
      c.lineWidth = 1.4
      c.beginPath()
      c.arc(bx, bz, 3.6 + pulse * 6.8, 0, Math.PI * 2)
      c.stroke()
    }
    c.fillStyle = defused ? '#69e8a8' : defusing ? '#66f2ff' : '#ff4d3b'
    c.beginPath()
    c.arc(bx, bz, 3.6, 0, Math.PI * 2)
    c.fill()
    c.strokeStyle = '#11161b'
    c.lineWidth = 1
    c.stroke()
    c.restore()
  }
  if (yard === blacktop && match) {
    const h = match.heli
    if (h && !h.destroyed) {
      c.save()
      c.translate(X(h.x), Z(h.z))
      c.rotate(-(h.yaw || 0))
      c.strokeStyle = '#ffe599'
      c.lineWidth = 1.4
      c.beginPath()
      c.moveTo(-4, -4)
      c.lineTo(4, 4)
      c.moveTo(4, -4)
      c.lineTo(-4, 4)
      c.stroke()
      c.fillStyle = h.extracted ? '#7ef5a6' : '#f1c774'
      c.fillRect(-1.8, -3.4, 3.6, 6.8)
      c.restore()
    }
    drawBombBlip(match.bomb)
  }
  if (yard === alpine) {
    const car = cableCarState(match, now ?? 0)
    const clampedZ = Math.min(33.2, car.z)
    for (const [i, bay] of CABLE_BAYS.entries()) {
      c.fillStyle = i === 0 ? '#ffae52' : '#6ce0f5'
      c.fillRect(X(bay.x) - 2.6, Z(clampedZ) - 3.6, 5.2, 7.2)
    }
    drawBombBlip(match?.bomb)
  }
  if (yard === blackwater) {
    const conv = apcConvoyState(match, now ?? 0)
    for (const [i, v] of conv.vehicles.entries()) {
      const cx = X(v.x)
      const cz = Z(Math.min(43.2, v.z))
      c.save()
      c.translate(cx, cz)
      c.rotate(-v.yaw)
      c.fillStyle = i === 0 ? '#c99c38' : '#739e79'
      c.fillRect(-2.4, -4.4, 4.8, 8.8)
      c.restore()
    }
    drawBombBlip(match?.bomb)
  }
  // Render active Smoke Clouds & flying Grenade pips on the tactical radar
  if (match?.smokes?.length) {
    for (const sm of match.smokes) {
      const r = smokeRadiusAt(sm, now ?? 0)
      const op = smokeOpacityAt(sm, now ?? 0)
      if (r <= 0.2 || op <= 0.02) continue
      c.save()
      c.globalAlpha = Math.min(0.75, op * 0.68)
      c.fillStyle = '#a8bebc'
      c.beginPath()
      c.arc(X(sm.x), Z(sm.z), r * scale, 0, Math.PI * 2)
      c.fill()
      c.strokeStyle = '#dff0ee'
      c.lineWidth = 1
      c.stroke()
      c.restore()
    }
  }
  if (match?.grenades?.length) {
    for (const g of match.grenades) {
      const gx = X(g.x)
      const gz = Z(g.z)
      c.fillStyle = GRENADES[g.type]?.color || '#ff8a47'
      c.beginPath()
      c.arc(gx, gz, 2.6, 0, Math.PI * 2)
      c.fill()
    }
  }
  const markers = match?.players
    ? match.players.filter((p) => p.hp && (showAllTeams || p.team === me?.team))
    : yard === landing
      ? [
          { x: -8, z: landing.launchZ, yaw: 0, team: 0 },
          { x: 0, z: -63, yaw: Math.PI, team: 1 }
        ]
      : yard === blacktop
        ? [
            { x: 0, z: 92, yaw: 0, team: 0 },
            { x: -12, z: -22, yaw: 0, team: 1 }
          ]
        : yard === alpine
          ? [
              { x: -7.5, z: 29.5, y: 4, yaw: 0, team: 0 },
              { x: 7.5, z: 29.5, y: 4, yaw: 0, team: 0 },
              { x: -9.5, z: -27.5, y: 4, yaw: Math.PI, team: 1 },
              { x: 9.5, z: -27.5, y: 4, yaw: Math.PI, team: 1 }
            ]
          : yard === blackwater
            ? [
                { x: -14.5, z: 34.0, y: BLACKWATER_APC_FLOOR_Y, yaw: 0, team: 0 },
                { x: 14.5, z: 34.0, y: BLACKWATER_APC_FLOOR_Y, yaw: 0, team: 0 },
                { x: 24.0, z: -34.5, y: 4.4, yaw: Math.PI, team: 1 },
                { x: 18.0, z: -32.5, y: 0, yaw: Math.PI, team: 1 }
              ]
            : spawnLanes.flatMap((x) => [
                { x, z: -(yard.z - 3.2), yaw: spawnHeading(x, 1), team: 1 },
                { x, z: yard.z - 3.2, yaw: spawnHeading(x, 0), team: 0 }
              ])
  const refElevPlayer = watchTarget || me
  for (const p of markers) {
    const mx = X(p.x)
    const maxMarkerZ = yard === alpine ? 33.4 : yard === blackwater ? 43.2 : Infinity
    const mz = Z(Math.min(maxMarkerZ, p.z))
    const isWatched = !!(watchTarget && p.id && p.id === watchTarget.id)
    if (isWatched) {
      c.save()
      c.translate(mx, mz)
      c.rotate(-p.yaw)
      c.fillStyle = 'rgba(255, 245, 224, 0.22)'
      c.beginPath()
      c.moveTo(0, 0)
      c.arc(0, 0, 17, -Math.PI * 0.72, -Math.PI * 0.28)
      c.closePath()
      c.fill()
      c.strokeStyle = '#fff3cf'
      c.lineWidth = 1.5
      c.beginPath()
      c.arc(0, 0, 7.2, 0, Math.PI * 2)
      c.stroke()
      c.restore()
    }
    c.save()
    c.translate(mx, mz)
    c.rotate(-p.yaw)
    c.fillStyle = isWatched ? '#fff6dc' : colors[p.team]
    c.beginPath()
    c.moveTo(0, -6)
    c.lineTo(4.7, 4.8)
    c.lineTo(0, 3)
    c.lineTo(-4.7, 4.8)
    c.closePath()
    c.fill()
    c.restore()
    if (
      (yard === alpine || yard === blackwater) &&
      refElevPlayer &&
      p.id &&
      p.id !== refElevPlayer.id &&
      Math.abs((p.y || 0) - (refElevPlayer.y || 0)) > 1.8
    ) {
      c.fillStyle = '#ffffff'
      c.font = 'bold 8px sans-serif'
      c.fillText((p.y || 0) > (refElevPlayer.y || 0) ? '▲' : '▼', mx + 5, mz + 2)
    }
  }
  if (freeCam?.pos) {
    const fx = X(freeCam.pos.x)
    const fz = Z(freeCam.pos.z)
    c.save()
    c.translate(fx, fz)
    c.rotate(-(freeCam.yaw || 0))
    c.fillStyle = 'rgba(122, 232, 255, 0.24)'
    c.beginPath()
    c.moveTo(0, 0)
    c.arc(0, 0, 19, -Math.PI * 0.72, -Math.PI * 0.28)
    c.closePath()
    c.fill()
    c.fillStyle = '#8ef0ff'
    c.beginPath()
    c.moveTo(0, -5.5)
    c.lineTo(4.2, 4.2)
    c.lineTo(-4.2, 4.2)
    c.closePath()
    c.fill()
    c.restore()
  }
}
