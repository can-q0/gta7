import * as T from 'three'
import { seeded } from '../random.js'

// Shared golden late-afternoon coastal sun vector across all Arena maps, sky, water & IBL.
export const SUN_DIR = new T.Vector3(-0.62, 0.45, -0.64).normalize()
export const SUN_DIR_GLSL = `normalize(vec3(${SUN_DIR.x.toFixed(4)}, ${SUN_DIR.y.toFixed(4)}, ${SUN_DIR.z.toFixed(4)}))`

const SKY_VERT = `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position = clip.xyww;
}
`

function skyFragment({ zenith, mid, horizon, ground, sunTint, fogHex, cloudCover = 0.52 }) {
  const zc = new T.Color(zenith)
  const mc = new T.Color(mid)
  const hc = new T.Color(horizon)
  const gc = new T.Color(ground)
  const st = new T.Color(sunTint)
  const fc = new T.Color(fogHex)
  const vec3 = (c) => `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`
  return `
varying vec3 vDir;
float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 5; i++) {
    v += a * noise(p);
    p = rot * p * 2.03 + vec2(17.1, 31.7);
    a *= 0.5;
  }
  return v;
}
void main() {
  vec3 d = normalize(vDir);
  vec3 s = ${SUN_DIR_GLSL};
  float y = d.y;
  float h = max(y, 0.0);

  // Rayleigh vertical sky gradient with subtle coastal atmospheric depth
  vec3 col = mix(${vec3(hc)}, ${vec3(mc)}, pow(smoothstep(0.0, 0.34, h), 0.78));
  col = mix(col, ${vec3(zc)}, smoothstep(0.18, 0.86, h));

  // Warm solar scattering band toward the sun azimuth (Mie forward scatter)
  float sunCos = max(dot(d, s), 0.0);
  float horizonBand = exp(-h * 5.2);
  float sunAzimuth = pow(max(dot(normalize(vec3(d.x, 0.0, d.z)), normalize(vec3(s.x, 0.0, s.z))), 0.0), 2.5);
  col += ${vec3(st)} * (0.28 * horizonBand * sunAzimuth + 0.14 * pow(sunCos, 5.0));

  // Layered sunlit cumulus clouds with directional self-shadowing & silver lining
  if (y > 0.008) {
    vec2 plane = d.xz / (h + 0.175);
    vec2 warp = vec2(fbm(plane * 0.55 + vec2(2.3, -1.7)), fbm(plane * 0.55 + vec2(-3.1, 4.2)));
    vec2 cp = plane * 1.18 + (warp - 0.5) * 0.52;
    float base = fbm(cp);
    float detail = fbm(cp * 2.6 + vec2(7.4, -3.2));
    float density = smoothstep(${(1.0 - cloudCover).toFixed(3)}, ${(1.0 - cloudCover + 0.34).toFixed(3)}, base * 0.78 + detail * 0.28);

    // Sample slightly toward the sun for realistic cloud top highlight vs cool base shadow
    vec2 sunStep = s.xz * 0.14;
    float litSample = fbm(cp + sunStep);
    float selfShade = clamp((base - litSample) * 2.8 + 0.52, 0.0, 1.0);

    vec3 cloudShadow = mix(vec3(0.24, 0.31, 0.38), ${vec3(fc)} * 0.82, horizonBand * 0.65);
    vec3 cloudLit = vec3(1.18, 1.09, 0.96) + ${vec3(st)} * 0.25;
    vec3 cloudCol = mix(cloudShadow, cloudLit, smoothstep(0.12, 0.88, selfShade));
    // Mie silver lining when clouds pass near the sun
    cloudCol += ${vec3(st)} * pow(sunCos, 9.0) * (1.0 - density * 0.55) * 0.85;

    float fade = smoothstep(0.015, 0.17, h) * (1.0 - smoothstep(0.76, 0.98, h) * 0.25);
    col = mix(col, cloudCol, density * fade * 0.88);

    // High wispy cirrus streaks
    vec2 cirrusUV = d.xz / (h + 0.28) * vec2(1.4, 3.6);
    float cirrus = smoothstep(0.58, 0.82, fbm(cirrusUV + warp * 0.35)) * smoothstep(0.08, 0.32, h) * (1.0 - density * 0.7);
    col = mix(col, vec3(1.05, 0.97, 0.88), cirrus * 0.26);
  }

  // Sun aureole and crisp HDR solar disc
  col += ${vec3(st)} * (0.48 * pow(sunCos, 28.0) + 1.35 * pow(sunCos, 220.0));
  col += vec3(3.4, 2.85, 1.95) * smoothstep(0.99915, 0.99965, sunCos);

  // Seamless atmospheric fog horizon blend + natural ground hemisphere below y=0
  float mist = exp(-abs(y) * 14.0);
  col = mix(col, ${vec3(fc)}, mist * 0.62);
  if (y < 0.0) {
    vec3 lower = mix(${vec3(fc)} * 0.88, ${vec3(gc)}, smoothstep(0.0, -0.25, y));
    col = mix(col, lower, smoothstep(0.0, -0.055, y));
  }

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`
}

export const SKY_PRESETS = {
  drydock: {
    zenith: '#1d4c73',
    mid: '#6492b0',
    horizon: '#dfbe94',
    ground: '#4a5251',
    sunTint: '#ffbe78',
    fogHex: '#b9c0b9',
    fogDensity: 0.0068,
    cloudCover: 0.50
  },
  breakwater: {
    zenith: '#184b76',
    mid: '#5a90b3',
    horizon: '#e3c79e',
    ground: '#2d4d57',
    sunTint: '#ffc582',
    fogHex: '#b7c7c5',
    fogDensity: 0.0038,
    cloudCover: 0.48
  },
  blacktop: {
    zenith: '#163f66',
    mid: '#5a87a4',
    horizon: '#ecc696',
    ground: '#5b564b',
    sunTint: '#ffc478',
    fogHex: '#c9c6b8',
    fogDensity: 0.00175,
    cloudCover: 0.48
  }
}

export function createSkyDome(presetKey = 'drydock') {
  const preset = SKY_PRESETS[presetKey] || SKY_PRESETS.drydock
  const mesh = new T.Mesh(
    new T.SphereGeometry(420, 48, 32),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      vertexShader: SKY_VERT,
      fragmentShader: skyFragment(preset)
    })
  )
  mesh.renderOrder = -10
  mesh.frustumCulled = false
  return mesh
}

// Generate a physically-matched HDR PMREM environment map once per renderer for crisp PBR reflections.
const envCache = new WeakMap()
export function arenaEnvMap(gl, presetKey = 'drydock') {
  if (!gl) return null
  let byPreset = envCache.get(gl)
  if (!byPreset) {
    byPreset = new Map()
    envCache.set(gl, byPreset)
  }
  if (byPreset.has(presetKey)) return byPreset.get(presetKey)

  const pmrem = new T.PMREMGenerator(gl)
  pmrem.compileEquirectangularShader()
  const envScene = new T.Scene()
  const preset = SKY_PRESETS[presetKey] || SKY_PRESETS.drydock
  const dome = new T.Mesh(
    new T.SphereGeometry(40, 32, 20),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: skyFragment(preset)
    })
  )
  envScene.add(dome)
  const target = pmrem.fromScene(envScene, 0.02)
  dome.geometry.dispose()
  dome.material.dispose()
  pmrem.dispose()
  byPreset.set(presetKey, target.texture)
  return target.texture
}

// Sculpted 3D coastal mountain/headland ridges with realistic rock & scrub elevation shading.
export function createCoastalRidge(
  parent,
  {
    x = 0,
    z = 0,
    width = 260,
    depth = 75,
    height = 28,
    yaw = 0,
    seed = 404,
    rockColor = '#666760',
    scrubColor = '#6e7562',
    peakColor = '#7d7a70'
  } = {}
) {
  const rand = seeded(seed)
  const segX = 48
  const segZ = 14
  const geo = new T.PlaneGeometry(width, depth, segX, segZ)
  geo.rotateX(-Math.PI / 2)
  const pos = geo.attributes.position
  const phase1 = rand() * 10
  const phase2 = rand() * 10
  const phase3 = rand() * 10

  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i)
    const pz = pos.getZ(i)
    const nx = px / (width * 0.5) // -1..1
    const nz = pz / (depth * 0.5) // -1..1
    const edgeX = Math.max(0, 1 - nx * nx * 0.92)
    const edgeZ = Math.max(0, 1 - nz * nz)
    const env = Math.pow(edgeX, 0.72) * Math.pow(edgeZ, 0.85)
    const primary =
      0.55 +
      0.32 * Math.sin(nx * 5.2 + phase1) +
      0.24 * Math.cos(nx * 9.8 + nz * 2.4 + phase2) +
      0.16 * Math.sin(nx * 17.5 - nz * 4.1 + phase3)
    const ridgeCrest = 1 - Math.abs(Math.sin(nx * 6.4 + nz * 1.9 + phase1 * 0.7)) * 0.42
    const crag = (rand() - 0.5) * 0.08
    const y = Math.max(-1.2, env * height * (primary * ridgeCrest + crag) - 0.8)
    pos.setY(i, y)
  }
  geo.computeVertexNormals()

  const norm = geo.attributes.normal
  const colors = new Float32Array(pos.count * 3)
  const cRock = new T.Color(rockColor)
  const cScrub = new T.Color(scrubColor)
  const cPeak = new T.Color(peakColor)
  const tmp = new T.Color()

  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i)
    const ny = norm.getY(i)
    const hFrac = Math.max(0, Math.min(1, y / Math.max(1, height)))
    const steep = Math.max(0, Math.min(1, (0.94 - ny) * 3.8))
    tmp.copy(cScrub).lerp(cRock, steep)
    tmp.lerp(cPeak, hFrac * 0.45)
    const shade = 0.82 + 0.24 * hFrac + (rand() - 0.5) * 0.06
    tmp.multiplyScalar(shade)
    colors[i * 3] = tmp.r
    colors[i * 3 + 1] = tmp.g
    colors[i * 3 + 2] = tmp.b
  }
  geo.setAttribute('color', new T.BufferAttribute(colors, 3))

  const mat = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.02,
    envMapIntensity: 0.55
  })
  const mesh = new T.Mesh(geo, mat)
  mesh.position.set(x, -0.4, z)
  mesh.rotation.y = yaw
  parent.add(mesh)
  return mesh
}

// Subtle gliding coastal seabirds circling high above harbor maps.
export function createSeabirds(scene, { x = -18, y = 26, z = -6, radius = 34, count = 6 } = {}) {
  const flock = new T.Group()
  const wingGeo = new T.PlaneGeometry(0.42, 0.13)
  const birdMat = new T.MeshStandardMaterial({
    color: '#ebe7dc',
    roughness: 0.78,
    metalness: 0.0,
    side: T.DoubleSide
  })
  const birds = []
  for (let i = 0; i < count; i++) {
    const g = new T.Group()
    const left = new T.Mesh(wingGeo, birdMat)
    left.rotation.x = -Math.PI / 2
    left.position.x = -0.2
    const right = new T.Mesh(wingGeo, birdMat)
    right.rotation.x = -Math.PI / 2
    right.position.x = 0.2
    g.add(left, right)
    flock.add(g)
    birds.push({
      g,
      left,
      right,
      angle: (i / count) * Math.PI * 2 + i * 0.6,
      r: radius * (0.65 + (i % 3) * 0.26),
      h: y + (i % 4) * 2.8,
      speed: 0.11 + (i % 3) * 0.025,
      flap: 2.8 + (i % 4) * 0.45,
      phase: i * 1.9
    })
  }
  scene.add(flock)
  return (time) => {
    for (const b of birds) {
      const a = b.angle + time * b.speed
      b.g.position.set(
        x + Math.cos(a) * b.r,
        b.h + Math.sin(time * 0.7 + b.phase) * 1.1,
        z + Math.sin(a) * b.r * 0.78
      )
      b.g.rotation.y = -a
      const flapCycle = Math.sin(time * b.flap + b.phase)
      const glide = Math.max(0, Math.sin(time * 0.35 + b.phase))
      const angle = (0.14 + flapCycle * 0.42) * glide + 0.12 * (1 - glide)
      b.left.rotation.z = angle
      b.right.rotation.z = -angle
    }
  }
}
