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

function skyFragment({ zenith, mid, horizon, ground, sunTint, fogHex, cloudCover = 0.52, overcast = false }) {
  const zc = new T.Color(zenith)
  const mc = new T.Color(mid)
  const hc = new T.Color(horizon)
  const gc = new T.Color(ground)
  const st = new T.Color(sunTint)
  const fc = new T.Color(fogHex)
  const vec3 = (c) => `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`
  return `
uniform float uTime;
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

  // Rayleigh vertical sky gradient with subtle coastal atmospheric depth (NaN-safe pow/normalize guards!)
  vec3 col = mix(${vec3(hc)}, ${vec3(mc)}, pow(max(smoothstep(0.0, 0.34, h), 1e-4), 0.78));
  col = mix(col, ${vec3(zc)}, smoothstep(0.18, 0.86, h));

  // Warm solar scattering band toward the sun azimuth (Mie forward scatter)
  float sunCos = max(dot(d, s), 1e-4);
  float horizonBand = exp(-h * 5.2);
  vec2 dHoriz = d.xz;
  float dHorizLen = length(dHoriz);
  vec2 dHorizDir = dHorizLen > 1e-4 ? dHoriz / dHorizLen : vec2(0.0, 1.0);
  float sunAzimuth = pow(max(dot(dHorizDir, normalize(s.xz)), 1e-4), 2.5);
  col += ${vec3(st)} * (0.28 * horizonBand * sunAzimuth + 0.14 * pow(sunCos, 5.0));

  // Layered sunlit cumulus clouds (or moody drifting overcast stratus on rainy maps)
  if (y > 0.008) {
    vec2 plane = d.xz / (h + 0.175) + vec2(uTime * 0.0045, -uTime * 0.0022);
    vec2 warp = vec2(fbm(plane * 0.55 + vec2(2.3, -1.7)), fbm(plane * 0.55 + vec2(-3.1, 4.2)));
    vec2 cp = plane * 1.18 + (warp - 0.5) * 0.52;
    float base = fbm(cp);
    float detail = fbm(cp * 2.6 + vec2(7.4, -3.2));
    float density = smoothstep(${(1.0 - cloudCover).toFixed(3)}, ${(1.0 - cloudCover + 0.34).toFixed(3)}, base * 0.78 + detail * 0.28);

    // Sample slightly toward the sun for realistic cloud top highlight vs cool base shadow
    vec2 sunStep = s.xz * 0.14;
    float litSample = fbm(cp + sunStep);
    float selfShade = clamp((base - litSample) * 2.8 + 0.52, 0.0, 1.0);

    vec3 cloudShadow = ${
      overcast
        ? `mix(vec3(0.18, 0.23, 0.25), ${vec3(fc)} * 0.76, horizonBand * 0.65)`
        : `mix(vec3(0.24, 0.31, 0.38), ${vec3(fc)} * 0.82, horizonBand * 0.65)`
    };
    vec3 cloudLit = ${
      overcast
        ? `vec3(0.68, 0.74, 0.75) + ${vec3(st)} * 0.14`
        : `vec3(1.18, 1.09, 0.96) + ${vec3(st)} * 0.25`
    };
    vec3 cloudCol = mix(cloudShadow, cloudLit, smoothstep(0.12, 0.88, selfShade));
    // Mie silver lining when clouds pass near the sun
    cloudCol += ${vec3(st)} * pow(sunCos, 9.0) * (1.0 - density * 0.55) * ${overcast ? '0.28' : '0.85'};

    float fade = smoothstep(0.015, 0.17, h) * (1.0 - smoothstep(0.76, 0.98, h) * 0.25);
    col = mix(col, cloudCol, density * fade * ${overcast ? '0.94' : '0.88'});

    // High wispy cirrus streaks
    vec2 cirrusUV = d.xz / (h + 0.28) * vec2(1.4, 3.6);
    float cirrus = smoothstep(0.58, 0.82, fbm(cirrusUV + warp * 0.35)) * smoothstep(0.08, 0.32, h) * (1.0 - density * 0.7);
    col = mix(col, ${overcast ? 'vec3(0.74, 0.79, 0.80)' : 'vec3(1.05, 0.97, 0.88)'}, cirrus * 0.26);
  }

  // Sun aureole and crisp HDR solar disc (soft diffused morning glow under overcast stratus)
  ${
    overcast
      ? `col += ${vec3(st)} * (0.20 * pow(sunCos, 10.0) + 0.24 * pow(sunCos, 45.0));`
      : `col += ${vec3(st)} * (0.48 * pow(sunCos, 28.0) + 1.35 * pow(sunCos, 220.0));
  col += vec3(3.4, 2.85, 1.95) * smoothstep(0.99915, 0.99965, sunCos);`
  }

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
  },
  alpine: {
    zenith: '#133157',
    mid: '#527c9f',
    horizon: '#cedee8',
    ground: '#4a5c6b',
    sunTint: '#ffe3bd',
    fogHex: '#b9cbd8',
    fogDensity: 0.00185,
    cloudCover: 0.42
  },
  blackwater: {
    zenith: '#25333a',
    mid: '#54666b',
    horizon: '#94a4a1',
    ground: '#1d2b24',
    sunTint: '#c8d2ce',
    fogHex: '#7c8d8b',
    fogDensity: 0.00215,
    cloudCover: 0.82,
    overcast: true
  }
}

export function createSkyDome(presetKey = 'drydock') {
  const preset = SKY_PRESETS[presetKey] || SKY_PRESETS.drydock
  const mat = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: SKY_VERT,
    fragmentShader: skyFragment(preset)
  })
  const mesh = new T.Mesh(new T.SphereGeometry(420, 48, 32), mat)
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
      uniforms: { uTime: { value: 0 } },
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

// Sculpted 3D jagged high-altitude snow-capped alpine peaks (2,500–3,000m scale)
export function createAlpinePeak(
  parent,
  {
    x = 0,
    y = -70,
    z = 0,
    width = 240,
    depth = 160,
    height = 145,
    yaw = 0,
    seed = 2840,
    snowLine = 0.24
  } = {}
) {
  const rand = seeded(seed)
  const segX = 44
  const segZ = 24
  const geo = new T.PlaneGeometry(width, depth, segX, segZ)
  geo.rotateX(-Math.PI / 2)
  const pos = geo.attributes.position
  const p1 = rand() * 10
  const p2 = rand() * 10
  const p3 = rand() * 10

  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i)
    const pz = pos.getZ(i)
    const nx = px / (width * 0.5)
    const nz = pz / (depth * 0.5)
    const edgeX = Math.max(0, 1 - nx * nx * 0.96)
    const edgeZ = Math.max(0, 1 - nz * nz * 0.96)
    const env = Math.pow(edgeX, 0.75) * Math.pow(edgeZ, 0.78)
    // Sharp pyramidal alpine ridges (1 - |sin| creates authentic glacial arêtes)
    const r1 = 1 - Math.abs(Math.sin(nx * 2.8 + nz * 1.1 + p1))
    const r2 = 1 - Math.abs(Math.sin(nx * 6.4 - nz * 3.2 + p2))
    const r3 = 1 - Math.abs(Math.cos(nx * 12.2 + nz * 7.8 + p3))
    const spire = Math.pow(0.42 + 0.42 * r1 + 0.22 * r2 + 0.1 * r3, 1.38)
    const h = env * height * spire
    pos.setY(i, h)
  }
  geo.computeVertexNormals()

  const norm = geo.attributes.normal
  const colors = new Float32Array(pos.count * 3)
  const cGranite = new T.Color('#39434d')
  const cSlate = new T.Color('#53606c')
  const cSnow = new T.Color('#e8f1f7')
  const cSnowShade = new T.Color('#9db4c7')
  const tmp = new T.Color()

  for (let i = 0; i < pos.count; i++) {
    const py = pos.getY(i)
    const ny = norm.getY(i)
    const nx = norm.getX(i)
    const hFrac = Math.max(0, Math.min(1, py / Math.max(1, height)))
    // Snow clings to flatter ledges & upper summits; sheer cliff walls expose dark alpine granite
    const snowMask = Math.max(
      0,
      Math.min(1, (ny - 0.54) * 3.4 + (hFrac - snowLine) * 1.65)
    )
    const rockCol = tmp.copy(cGranite).lerp(cSlate, Math.min(1, hFrac * 0.7 + (rand() - 0.5) * 0.12))
    const sunFace = Math.max(0, Math.min(1, 0.5 + (nx * -0.55 + ny * 0.45)))
    const snowCol = new T.Color().copy(cSnowShade).lerp(cSnow, sunFace)
    rockCol.lerp(snowCol, snowMask)
    const valleyFade = 0.74 + 0.28 * Math.min(1, hFrac * 1.6)
    rockCol.multiplyScalar(valleyFade)
    colors[i * 3] = rockCol.r
    colors[i * 3 + 1] = rockCol.g
    colors[i * 3 + 2] = rockCol.b
  }
  geo.setAttribute('color', new T.BufferAttribute(colors, 3))

  const mat = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.03,
    envMapIntensity: 0.62
  })
  const mesh = new T.Mesh(geo, mat)
  mesh.position.set(x, y, z)
  mesh.rotation.y = yaw
  parent.add(mesh)
  return mesh
}

// Sculpted 3D densely forested Pacific-Northwest / highland mountain valley ridges (Blackwater Dam)
export function createForestedRidge(
  parent,
  {
    x = 0,
    y = -32,
    z = 0,
    width = 280,
    depth = 160,
    height = 110,
    yaw = 0,
    seed = 4040
  } = {}
) {
  const rand = seeded(seed)
  const segX = 44
  const segZ = 22
  const geo = new T.PlaneGeometry(width, depth, segX, segZ)
  geo.rotateX(-Math.PI / 2)
  const pos = geo.attributes.position
  const p1 = rand() * 10
  const p2 = rand() * 10
  const p3 = rand() * 10

  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i)
    const pz = pos.getZ(i)
    const nx = px / (width * 0.5)
    const nz = pz / (depth * 0.5)
    const edgeX = Math.max(0, 1 - nx * nx * 0.94)
    const edgeZ = Math.max(0, 1 - nz * nz * 0.94)
    const env = Math.pow(edgeX, 0.72) * Math.pow(edgeZ, 0.8)
    const r1 = 0.55 + 0.35 * Math.sin(nx * 3.8 + nz * 1.4 + p1)
    const r2 = 0.24 * Math.cos(nx * 7.6 - nz * 3.5 + p2)
    const r3 = 0.14 * Math.sin(nx * 14.5 + nz * 6.8 + p3)
    const h = Math.max(0, env * height * (r1 + r2 + r3))
    pos.setY(i, h)
  }
  geo.computeVertexNormals()

  const norm = geo.attributes.normal
  const colors = new Float32Array(pos.count * 3)
  const cForestDeep = new T.Color('#182a20')
  const cForestPine = new T.Color('#253d2c')
  const cWetRock = new T.Color('#3b4244')
  const cMistCrest = new T.Color('#5a6768')
  const tmp = new T.Color()

  for (let i = 0; i < pos.count; i++) {
    const py = pos.getY(i)
    const ny = norm.getY(i)
    const hFrac = Math.max(0, Math.min(1, py / Math.max(1, height)))
    const steep = Math.max(0, Math.min(1, (0.86 - ny) * 3.6))
    tmp.copy(cForestDeep).lerp(cForestPine, Math.min(1, 0.35 + hFrac * 0.55 + (rand() - 0.5) * 0.18))
    // Sheer cliff facets reveal dark wet granite rock
    tmp.lerp(cWetRock, steep * 0.85)
    // High misty rocky ridge tops pick up cool early-morning overcast cloud haze
    tmp.lerp(cMistCrest, Math.pow(hFrac, 2.2) * 0.52)
    const shade = 0.82 + 0.22 * hFrac + (rand() - 0.5) * 0.06
    tmp.multiplyScalar(shade)
    colors[i * 3] = tmp.r
    colors[i * 3 + 1] = tmp.g
    colors[i * 3 + 2] = tmp.b
  }
  geo.setAttribute('color', new T.BufferAttribute(colors, 3))

  const mat = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
    envMapIntensity: 0.5
  })
  const mesh = new T.Mesh(geo, mat)
  mesh.position.set(x, y, z)
  mesh.rotation.y = yaw
  parent.add(mesh)
  return mesh
}

// Lightweight single-draw-call GPU light rainfall streaks wrapped around camera,
// automatically masked out inside roofed buildings so interiors stay dry while rain falls outside windows!
export function createRainfall(scene, maxCount = 2000, indoorBoxes = []) {
  const rand = seeded(4044)
  const positions = new Float32Array(maxCount * 6) // 2 vertices per streak
  const seeds = new Float32Array(maxCount * 6)
  const ends = new Float32Array(maxCount * 2)
  const span = 54
  const height = 26
  for (let i = 0; i < maxCount; i++) {
    const rx = (rand() - 0.5) * span
    const ry = rand() * height
    const rz = (rand() - 0.5) * span
    const spd = 0.8 + rand() * 0.5
    const len = 0.42 + rand() * 0.38
    const ph = rand() * Math.PI * 2
    for (let k = 0; k < 2; k++) {
      const idx = (i * 2 + k) * 3
      positions[idx] = rx
      positions[idx + 1] = ry
      positions[idx + 2] = rz
      seeds[idx] = spd
      seeds[idx + 1] = len
      seeds[idx + 2] = ph
      ends[i * 2 + k] = k // 0 = top of streak, 1 = bottom tip
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(positions, 3))
  geo.setAttribute('aSeed', new T.BufferAttribute(seeds, 3))
  geo.setAttribute('aEnd', new T.BufferAttribute(ends, 1))
  geo.setDrawRange(0, Math.floor(maxCount * 0.65) * 2)

  // Compile indoor roofed building mask checks directly into GLSL (zero CPU work per frame!)
  const boxChecks = indoorBoxes
    .map(
      ([x0, x1, y0, y1, z0, z1]) =>
        `if (p.x > ${x0.toFixed(2)} && p.x < ${x1.toFixed(2)} && p.y > ${y0.toFixed(2)} && p.y < ${y1.toFixed(2)} && p.z > ${z0.toFixed(2)} && p.z < ${z1.toFixed(2)}) inRoof = 1.0;`
    )
    .join('\n        ')

  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uCenter: { value: new T.Vector3() },
      uSpan: { value: span },
      uHeight: { value: height },
      uOpacity: { value: 0.24 }
    },
    vertexShader: `
      attribute vec3 aSeed;
      attribute float aEnd;
      uniform float uTime;
      uniform vec3 uCenter;
      uniform float uSpan;
      uniform float uHeight;
      varying float vAlpha;
      void main() {
        vec3 p = position;
        float speed = aSeed.x * 16.5;
        float streakLen = aSeed.y;
        p.x = mod(p.x - uCenter.x + uTime * 1.4, uSpan) - uSpan * 0.5 + uCenter.x;
        p.y = mod(p.y - uCenter.y - uTime * speed, uHeight) - uHeight * 0.30 + uCenter.y;
        p.z = mod(p.z - uCenter.z + uTime * 0.75, uSpan) - uSpan * 0.5 + uCenter.z;
        // Extend streak tail downward along subtle rain slant
        p.x += aEnd * 0.065 * streakLen;
        p.y -= aEnd * streakLen;
        p.z += aEnd * 0.035 * streakLen;
        float inRoof = 0.0;
        ${boxChecks}
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float dist = max(1.0, -mv.z);
        float rangeFade = smoothstep(2.0, 5.5, dist) * (1.0 - smoothstep(22.0, 34.0, dist));
        vAlpha = rangeFade * (1.0 - inRoof) * (0.45 + 0.55 * aEnd);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      varying float vAlpha;
      void main() {
        if (vAlpha < 0.01) discard;
        gl_FragColor = vec4(0.76, 0.84, 0.85, vAlpha * uOpacity);
      }
    `
  })
  const lines = new T.LineSegments(geo, mat)
  lines.frustumCulled = false
  lines.renderOrder = 5
  scene.add(lines)
  return {
    lines,
    setQuality(level) {
      const frac = level === 'low' ? 0.28 : level === 'high' ? 1.0 : 0.65
      geo.setDrawRange(0, Math.floor(maxCount * frac) * 2)
      mat.uniforms.uOpacity.value = level === 'low' ? 0.16 : level === 'high' ? 0.25 : 0.21
    },
    update(time, camPos) {
      mat.uniforms.uTime.value = time % 1200
      if (camPos) mat.uniforms.uCenter.value.copy(camPos)
    }
  }
}

// Slow-drifting valley mist layers positioned deep below playable elevation (never obscures combat).
export function createValleyFog(scene, { y = -26, size = 560, color = '#c4d6e3', opacity = 0.34 } = {}) {
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new T.Color(color) },
      uOpacity: { value: opacity }
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vWorld;
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uOpacity;
      float hash(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0, a = 0.5;
        for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.02; a *= 0.5; }
        return v;
      }
      void main() {
        vec2 uv = vWorld.xz * 0.0085 + vec2(uTime * 0.014, -uTime * 0.009);
        float cloud = fbm(uv) * 0.65 + fbm(uv * 2.1 - vec2(uTime * 0.02, 0.0)) * 0.35;
        float edge = 1.0 - smoothstep(0.28, 0.5, length(vUv - 0.5));
        float alpha = smoothstep(0.32, 0.78, cloud) * edge * uOpacity;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(uColor, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  })
  const mesh = new T.Mesh(new T.PlaneGeometry(size, size), mat)
  mesh.rotation.x = -Math.PI / 2
  mesh.position.set(0, y, 36)
  mesh.renderOrder = 1
  scene.add(mesh)
  return {
    mesh,
    mat,
    update(time) {
      mat.uniforms.uTime.value = time % 1200
    }
  }
}

// Lightweight single-draw-call GPU snowfall wrapped around the active camera with adjustable quality.
export function createSnowfall(scene, maxCount = 1800) {
  const rand = seeded(2845)
  const positions = new Float32Array(maxCount * 3)
  const seeds = new Float32Array(maxCount * 3)
  const span = 56
  const height = 28
  for (let i = 0; i < maxCount; i++) {
    positions[i * 3] = (rand() - 0.5) * span
    positions[i * 3 + 1] = rand() * height
    positions[i * 3 + 2] = (rand() - 0.5) * span
    seeds[i * 3] = 0.55 + rand() * 0.9
    seeds[i * 3 + 1] = rand() * Math.PI * 2
    seeds[i * 3 + 2] = 0.65 + rand() * 0.85
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(positions, 3))
  geo.setAttribute('aSeed', new T.BufferAttribute(seeds, 3))
  geo.setDrawRange(0, Math.floor(maxCount * 0.62))

  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uCenter: { value: new T.Vector3() },
      uSpan: { value: span },
      uHeight: { value: height },
      uOpacity: { value: 0.42 }
    },
    vertexShader: `
      attribute vec3 aSeed;
      uniform float uTime;
      uniform vec3 uCenter;
      uniform float uSpan;
      uniform float uHeight;
      varying float vAlpha;
      void main() {
        vec3 p = position;
        float speed = aSeed.x * 2.1;
        float phase = aSeed.y;
        p.x = mod(p.x - uCenter.x + uTime * 1.45 + sin(uTime * 0.9 + phase) * 0.9, uSpan) - uSpan * 0.5 + uCenter.x;
        p.y = mod(p.y - uCenter.y - uTime * speed, uHeight) - uHeight * 0.35 + uCenter.y;
        p.z = mod(p.z - uCenter.z + uTime * 0.55 + cos(uTime * 0.75 + phase) * 0.7, uSpan) - uSpan * 0.5 + uCenter.z;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float dist = max(1.0, -mv.z);
        vAlpha = smoothstep(2.4, 6.5, dist) * (1.0 - smoothstep(24.0, 36.0, dist));
        gl_PointSize = clamp((28.0 * aSeed.z) / dist, 1.1, 4.2);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float soft = smoothstep(0.5, 0.08, d);
        gl_FragColor = vec4(0.92, 0.96, 1.0, soft * vAlpha * uOpacity);
      }
    `
  })
  const points = new T.Points(geo, mat)
  points.frustumCulled = false
  points.renderOrder = 4
  scene.add(points)
  return {
    points,
    setQuality(level) {
      const frac = level === 'low' ? 0.28 : level === 'high' ? 1.0 : 0.62
      geo.setDrawRange(0, Math.floor(maxCount * frac))
      mat.uniforms.uOpacity.value = level === 'low' ? 0.3 : level === 'high' ? 0.46 : 0.4
    },
    update(time, camPos) {
      mat.uniforms.uTime.value = time % 1200
      if (camPos) mat.uniforms.uCenter.value.copy(camPos)
    }
  }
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
