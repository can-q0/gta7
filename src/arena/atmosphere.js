import * as T from 'three'
import { seeded } from '../random.js'

// Shared golden late-afternoon coastal sun vector across all Arena maps, sky, water & IBL.
export const SUN_DIR = new T.Vector3(-0.62, 0.45, -0.64).normalize()
export const SUN_DIR_GLSL = `normalize(vec3(${SUN_DIR.x.toFixed(4)}, ${SUN_DIR.y.toFixed(4)}, ${SUN_DIR.z.toFixed(4)}))`

// Precomputed seamless 256x256 4-channel tileable Cloud Noise texture (zero DOM dependency).
// R: macro FBM cloud base, G: Perlin-Worley cumulus billow puffs, B: fine edge erosion, A: high cirrus wisps.
// Replaces 30 per-pixel procedural FBM octaves with 4 hardware-filtered texture taps (~3.5x faster GPU sky!).
let cachedCloudTex = null
export function cloudNoiseTexture() {
  if (cachedCloudTex) return cachedCloudTex
  const size = 256
  const data = new Uint8Array(size * size * 4)
  const hash2 = (ix, iy, period, salt) => {
    const x = ((ix % period) + period) % period
    const y = ((iy % period) + period) % period
    let n = Math.imul(x * 374761393 + y * 668265263 + salt * 1442695041, 1274126177)
    n ^= n >>> 16
    return (n >>> 0) / 4294967296
  }
  const valueNoise = (u, v, period, salt) => {
    const gx = u * period
    const gy = v * period
    const ix = Math.floor(gx)
    const iy = Math.floor(gy)
    const fx = gx - ix
    const fy = gy - iy
    const sx = fx * fx * (3 - 2 * fx)
    const sy = fy * fy * (3 - 2 * fy)
    const n00 = hash2(ix, iy, period, salt)
    const n10 = hash2(ix + 1, iy, period, salt)
    const n01 = hash2(ix, iy + 1, period, salt)
    const n11 = hash2(ix + 1, iy + 1, period, salt)
    return (n00 + (n10 - n00) * sx) * (1 - sy) + (n01 + (n11 - n01) * sx) * sy
  }
  const fbmTile = (u, v, basePeriod, octaves, salt) => {
    let val = 0,
      amp = 0.5,
      norm = 0,
      p = basePeriod
    for (let o = 0; o < octaves; o++) {
      val += amp * valueNoise(u, v, p, salt + o * 19)
      norm += amp
      amp *= 0.5
      p *= 2
    }
    return val / norm
  }
  // Precompute tileable Worley feature points for billowy cumulus towers
  const makeWorleyGrid = (cells, salt) => {
    const pts = new Float32Array(cells * cells * 2)
    for (let y = 0; y < cells; y++) {
      for (let x = 0; x < cells; x++) {
        const idx = (y * cells + x) * 2
        pts[idx] = hash2(x, y, cells, salt)
        pts[idx + 1] = hash2(x, y, cells, salt + 73)
      }
    }
    return pts
  }
  const wGridA = makeWorleyGrid(6, 311)
  const wGridB = makeWorleyGrid(12, 619)
  const worley = (u, v, cells, pts) => {
    const gx = u * cells
    const gy = v * cells
    const ix = Math.floor(gx)
    const iy = Math.floor(gy)
    let minD2 = 9
    for (let dy = -1; dy <= 1; dy++) {
      const cy = ((iy + dy) % cells + cells) % cells
      for (let dx = -1; dx <= 1; dx++) {
        const cx = ((ix + dx) % cells + cells) % cells
        const idx = (cy * cells + cx) * 2
        const px = ix + dx + pts[idx] - gx
        const py = iy + dy + pts[idx + 1] - gy
        const d2 = px * px + py * py
        if (d2 < minD2) minD2 = d2
      }
    }
    return Math.max(0, 1 - Math.sqrt(minD2) * 1.12)
  }

  for (let y = 0; y < size; y++) {
    const v = y / size
    for (let x = 0; x < size; x++) {
      const u = x / size
      const macro = fbmTile(u, v, 4, 4, 17)
      const puff = worley(u, v, 6, wGridA) * 0.65 + worley(u, v, 12, wGridB) * 0.35
      const detail = fbmTile(u, v, 16, 3, 103)
      const cirrus = fbmTile(u, v * 0.5, 4, 3, 211) * 0.6 + fbmTile(u * 2, v, 8, 2, 277) * 0.4
      const i = (y * size + x) * 4
      data[i] = Math.min(255, Math.max(0, Math.round(macro * 255)))
      data[i + 1] = Math.min(255, Math.max(0, Math.round(puff * 255)))
      data[i + 2] = Math.min(255, Math.max(0, Math.round(detail * 255)))
      data[i + 3] = Math.min(255, Math.max(0, Math.round(cirrus * 255)))
    }
  }
  const tex = new T.DataTexture(data, size, size, T.RGBAFormat)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.magFilter = T.LinearFilter
  tex.generateMipmaps = true
  tex.needsUpdate = true
  cachedCloudTex = tex
  return tex
}

const SKY_VERT = `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position = clip.xyww;
}
`

// Single shared parameterized sky shader across all 5 maps & PMREM IBL bakes (1 program compile total!)
const SKY_FRAG = `
uniform float uTime;
uniform sampler2D uCloudTex;
uniform vec3 uZenith;
uniform vec3 uMid;
uniform vec3 uHorizon;
uniform vec3 uGround;
uniform vec3 uSunTint;
uniform vec3 uFog;
uniform float uCloudCover;
uniform float uOvercast;
uniform float uIblBoost;
varying vec3 vDir;

void main() {
  vec3 d = normalize(vDir);
  vec3 s = ${SUN_DIR_GLSL};
  float y = d.y;
  float h = max(y, 0.0);

  // Physical Rayleigh vertical sky dome with subtle zenith deepening & horizon airmass scatter
  vec3 col = mix(uHorizon, uMid, pow(max(smoothstep(0.0, 0.32, h), 1e-4), 0.72));
  col = mix(col, uZenith, smoothstep(0.16, 0.85, h));
  // Subtle anti-solar Belt-of-Venus twilight tint on opposite horizon
  float sunCos = max(dot(d, s), 1e-4);
  float horizonBand = exp(-h * 5.0);
  vec2 dHoriz = d.xz;
  float dHorizLen = length(dHoriz);
  vec2 dHorizDir = dHorizLen > 1e-4 ? dHoriz / dHorizLen : vec2(0.0, 1.0);
  float azDot = dot(dHorizDir, normalize(s.xz));
  float sunAzimuth = pow(max(azDot, 1e-4), 2.2);
  float antiSun = pow(max(-azDot, 0.0), 1.8) * horizonBand;
  col += uSunTint * (0.34 * horizonBand * sunAzimuth + 0.16 * pow(sunCos, 4.5));
  col = mix(col, col * vec3(0.92, 0.94, 1.05), antiSun * mix(0.26, 0.10, uOvercast));

  // Fast 4-tap Perlin-Worley volumetric-style cumulus clouds with Beer-Lambert + Mie silver lining
  if (y > 0.006) {
    vec2 plane = d.xz / (h + 0.165) + vec2(uTime * 0.0038, -uTime * 0.0019);
    vec2 warp = texture2D(uCloudTex, plane * 0.16 + vec2(0.13, 0.27)).rg;
    vec2 cp = plane * 0.34 + (warp - 0.5) * 0.16;
    vec4 cSamp = texture2D(uCloudTex, cp);
    float baseShape = cSamp.r * 0.62 + cSamp.g * 0.38;
    float eroded = baseShape - (1.0 - cSamp.b) * mix(0.22, 0.14, uOvercast);
    float cEdge = 0.92 - uCloudCover;
    float density = smoothstep(cEdge, cEdge + 0.32, eroded);

    // Directional optical thickness toward the sun for Beer-Lambert + powder rim lighting
    vec2 sunStep = normalize(s.xz) * 0.048;
    vec4 cLit = texture2D(uCloudTex, cp + sunStep);
    float litHeight = cLit.r * 0.62 + cLit.g * 0.38;
    float transmittance = exp(-max(0.0, litHeight - baseShape + 0.18) * mix(3.6, 2.4, uOvercast));
    float powder = 1.0 - exp(-density * 2.2);
    float lightEnergy = clamp(transmittance * (0.55 + 0.65 * powder), 0.0, 1.15);

    vec3 cloudShadow = mix(
      mix(vec3(0.22, 0.30, 0.40), uFog * 0.84, horizonBand * 0.68),
      mix(vec3(0.17, 0.22, 0.24), uFog * 0.78, horizonBand * 0.65),
      uOvercast
    );
    vec3 cloudLit = mix(
      vec3(1.24, 1.13, 0.99) + uSunTint * 0.34,
      vec3(0.72, 0.78, 0.80) + uSunTint * 0.16,
      uOvercast
    );
    vec3 cloudCol = mix(cloudShadow, cloudLit, smoothstep(0.08, 0.90, lightEnergy));
    float hg = pow(sunCos, 8.0) * 0.65 + pow(sunCos, 28.0) * 0.75;
    cloudCol += uSunTint * hg * (1.0 - density * 0.48) * mix(0.95, 0.32, uOvercast);

    float fade = smoothstep(0.012, 0.16, h) * (1.0 - smoothstep(0.78, 0.99, h) * 0.20);
    col = mix(col, cloudCol, density * fade * mix(0.90, 0.94, uOvercast));

    // High-altitude sunlit wispy ice-crystal cirrus layer
    vec2 cirrusUV = d.xz / (h + 0.30) * vec2(0.26, 0.58) + vec2(uTime * 0.0014, 0.0);
    float cirrusRaw = texture2D(uCloudTex, cirrusUV + warp * 0.08).a;
    float cirrus = smoothstep(0.56, 0.82, cirrusRaw) * smoothstep(0.07, 0.32, h) * (1.0 - density * 0.72);
    col = mix(col, mix(vec3(1.12, 1.02, 0.90), vec3(0.76, 0.81, 0.82), uOvercast), cirrus * 0.28);
  }

  // Sun aureole and crisp HDR solar disc (boosted slightly in IBL bake for crisp metallic specular)
  vec3 clearSun = uSunTint * (mix(0.52, 0.68, uIblBoost) * pow(sunCos, 26.0) + mix(1.45, 2.20, uIblBoost) * pow(sunCos, 210.0))
    + mix(vec3(3.8, 3.1, 2.05), vec3(6.5, 5.4, 3.6), uIblBoost) * smoothstep(0.9990, 0.99965, sunCos);
  vec3 overcastSun = uSunTint * (mix(0.22, 0.45, uIblBoost) * pow(sunCos, 10.0) + mix(0.26, 0.55, uIblBoost) * pow(sunCos, 45.0));
  col += mix(clearSun, overcastSun, uOvercast);

  // Seamless atmospheric fog horizon blend + natural ground hemisphere bounce below y=0
  float mist = exp(-abs(y) * 13.0);
  col = mix(col, uFog + uSunTint * sunAzimuth * mix(0.14, 0.04, uOvercast), mist * 0.64);
  if (y < 0.0) {
    vec3 lower = mix(uFog * 0.88, uGround, smoothstep(0.0, -0.25, y));
    col = mix(col, lower, smoothstep(0.0, -0.055, y));
  }

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

function skyUniforms(preset, iblBoost = false) {
  return {
    uTime: { value: 0 },
    uCloudTex: { value: cloudNoiseTexture() },
    uZenith: { value: new T.Color(preset.zenith) },
    uMid: { value: new T.Color(preset.mid) },
    uHorizon: { value: new T.Color(preset.horizon) },
    uGround: { value: new T.Color(preset.ground) },
    uSunTint: { value: new T.Color(preset.sunTint) },
    uFog: { value: new T.Color(preset.fogHex) },
    uCloudCover: { value: preset.cloudCover ?? 0.52 },
    uOvercast: { value: preset.overcast ? 1.0 : 0.0 },
    uIblBoost: { value: iblBoost ? 1.0 : 0.0 }
  }
}

export const SKY_PRESETS = {
  drydock: {
    zenith: '#18446c',
    mid: '#5d8eb0',
    horizon: '#e4be90',
    ground: '#4a5251',
    sunTint: '#ffbe76',
    fogHex: '#b9c0b9',
    fogDensity: 0.0064,
    cloudCover: 0.50,
    sunColor: '#ffdcb0',
    sunIntensity: 2.85,
    skyRimColor: '#98c4e4',
    skyRimIntensity: 1.05,
    sunGlare: 1.0,
    gradeTint: [1.02, 1.0, 0.97],
    shadowTint: [0.95, 0.98, 1.04]
  },
  breakwater: {
    zenith: '#144472',
    mid: '#538db4',
    horizon: '#e8c79a',
    ground: '#2d4d57',
    sunTint: '#ffc580',
    fogHex: '#b7c7c5',
    fogDensity: 0.0036,
    cloudCover: 0.48,
    sunColor: '#ffdfb4',
    sunIntensity: 2.9,
    skyRimColor: '#92c7e6',
    skyRimIntensity: 1.12,
    sunGlare: 1.05,
    gradeTint: [1.02, 1.01, 0.98],
    shadowTint: [0.93, 0.99, 1.05]
  },
  blacktop: {
    zenith: '#143c64',
    mid: '#5585a4',
    horizon: '#f0c692',
    ground: '#5b564b',
    sunTint: '#ffc272',
    fogHex: '#c9c6b8',
    fogDensity: 0.0017,
    cloudCover: 0.46,
    sunColor: '#ffdbb0',
    sunIntensity: 2.95,
    skyRimColor: '#96bee0',
    skyRimIntensity: 1.0,
    sunGlare: 1.1,
    gradeTint: [1.03, 1.0, 0.96],
    shadowTint: [0.95, 0.97, 1.03]
  },
  alpine: {
    zenith: '#102e56',
    mid: '#4b78a0',
    horizon: '#d2e2ed',
    ground: '#4a5c6b',
    sunTint: '#ffe6c4',
    fogHex: '#b9cbd8',
    fogDensity: 0.00175,
    cloudCover: 0.42,
    sunColor: '#fff2de',
    sunIntensity: 2.75,
    skyRimColor: '#86c0ec',
    skyRimIntensity: 1.15,
    sunGlare: 0.92,
    gradeTint: [0.99, 1.01, 1.03],
    shadowTint: [0.92, 0.98, 1.08]
  },
  blackwater: {
    zenith: '#213038',
    mid: '#4f6369',
    horizon: '#91a2a0',
    ground: '#1d2b24',
    sunTint: '#c8d6d2',
    fogHex: '#7c8d8b',
    fogDensity: 0.00205,
    cloudCover: 0.82,
    overcast: true,
    sunColor: '#ddeae8',
    sunIntensity: 1.85,
    skyRimColor: '#86a4a6',
    skyRimIntensity: 0.95,
    sunGlare: 0.22,
    gradeTint: [0.97, 1.01, 1.01],
    shadowTint: [0.94, 0.99, 1.02]
  }
}

export function createSkyDome(presetKey = 'drydock') {
  const preset = SKY_PRESETS[presetKey] || SKY_PRESETS.drydock
  const mat = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    uniforms: skyUniforms(preset, false),
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG
  })
  const mesh = new T.Mesh(new T.SphereGeometry(420, 40, 26), mat)
  mesh.renderOrder = -10
  mesh.frustumCulled = false
  return mesh
}

// Generate a physically-matched crisp HDR PMREM environment map once per renderer for metallic & wet PBR reflections.
// Reuses a single cached PMREMGenerator + sky shader across all 5 maps for near-instant map switches!
const envCache = new WeakMap()
const pmremCache = new WeakMap()
export function arenaEnvMap(gl, presetKey = 'drydock') {
  if (!gl) return null
  let byPreset = envCache.get(gl)
  if (!byPreset) {
    byPreset = new Map()
    envCache.set(gl, byPreset)
  }
  if (byPreset.has(presetKey)) return byPreset.get(presetKey)

  let pmrem = pmremCache.get(gl)
  if (!pmrem) {
    pmrem = new T.PMREMGenerator(gl)
    pmremCache.set(gl, pmrem)
  }
  const envScene = new T.Scene()
  const preset = SKY_PRESETS[presetKey] || SKY_PRESETS.drydock
  const dome = new T.Mesh(
    new T.SphereGeometry(40, 24, 16),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthTest: false,
      depthWrite: false,
      uniforms: skyUniforms(preset, true),
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG
    })
  )
  envScene.add(dome)
  // sigma = 0 preserves crisp specular reflection highlights on gunmetal, optics, water puddles & glass!
  const target = pmrem.fromScene(envScene, 0.0)
  dome.geometry.dispose()
  dome.material.dispose()
  byPreset.set(presetKey, target.texture)
  return target.texture
}

// Shared procedural tri-planar rock/snow/canopy micro-relief + aerial perspective for distant ridges & peaks
// Uses precomputed cloudNoiseTexture() -> zero extra draw calls, eliminates smooth low-poly plastic look!
function applyTerrainDetail(mat, name, { mode = 'coastal', aerialWarm = 0.20 } = {}) {
  mat.name = name
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uDetailTex = { value: cloudNoiseTexture() }
    shader.vertexShader =
      'varying vec3 tWorldPos; varying vec3 tWorldNorm;\n' +
      shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        tWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        tWorldNorm = normalize(mat3(modelMatrix) * normal);`
      )
    shader.fragmentShader =
      'varying vec3 tWorldPos; varying vec3 tWorldNorm; uniform sampler2D uDetailTex;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          vec3 _tn = normalize(tWorldNorm);
          vec2 _tuvA = tWorldPos.xz * ${mode === 'alpine' ? '0.011' : '0.014'};
          vec2 _tuvB = vec2(tWorldPos.x * 0.018 + tWorldPos.z * 0.012, tWorldPos.y * 0.036);
          vec4 _tdA = texture2D(uDetailTex, _tuvA);
          vec4 _tdB = texture2D(uDetailTex, _tuvB);
          float _tCrag = (_tdB.b - 0.5) * 0.55 + (_tdA.g - 0.5) * 0.45;
          float _tStrata = sin(tWorldPos.y * ${mode === 'alpine' ? '0.42' : '0.55'} + _tdA.r * 5.0) * 0.14;
          float _tSteep = clamp((0.86 - _tn.y) * 2.8, 0.0, 1.0);
          ${
            mode === 'alpine'
              ? `// Craggy dark granite fissures on sheer faces + bright wind-blown snow drifts on ledges
          diffuseColor.rgb *= clamp(1.0 + _tCrag * (0.28 + 0.42 * _tSteep) + _tStrata * _tSteep, 0.58, 1.32);
          float _tCrevice = smoothstep(0.52, 0.85, _tdB.g) * _tSteep;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.11, 0.15, 0.20), _tCrevice * 0.36);`
              : mode === 'forest'
                ? `// Deep damp conifer canopy dapple + wet granite cliff strata
          float _tCanopy = (_tdA.b - 0.5) * 0.48 + (_tdB.r - 0.5) * 0.34;
          diffuseColor.rgb *= clamp(1.0 + mix(_tCanopy, _tCrag + _tStrata, _tSteep), 0.62, 1.32);`
                : `// Coastal rock strata & sunlit scrubland variation
          diffuseColor.rgb *= clamp(1.0 + _tCrag * 0.42 + _tStrata * _tSteep, 0.66, 1.28);`
          }`
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          vec2 _tSlope = (vec2(_tdB.r, _tdB.b) - 0.5) * ${mode === 'alpine' ? '0.52' : '0.38'};
          normal = normalize(normal + mat3(viewMatrix) * vec3(_tSlope.x, _tSlope.y * 0.35, _tSlope.y));`
        )
        .replace(
          '#include <fog_fragment>',
          `#ifdef USE_FOG
            #ifdef FOG_EXP2
              float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
            #else
              float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
            #endif
            vec3 _fogToP = tWorldPos - cameraPosition;
            float _fogLen = max(length(_fogToP), 0.001);
            float _fogSun = pow(max(dot(_fogToP / _fogLen, ${SUN_DIR_GLSL}), 0.0), 4.5);
            vec3 _fogCol = fogColor + vec3(1.0, 0.68, 0.34) * (_fogSun * ${aerialWarm.toFixed(3)} * (1.0 - fogFactor * 0.3));
            gl_FragColor.rgb = mix( gl_FragColor.rgb, _fogCol, clamp(fogFactor, 0.0, 1.0) );
          #endif`
        )
  }
  mat.customProgramCacheKey = () => name
  return mat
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

  const mat = applyTerrainDetail(
    new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.02,
      envMapIntensity: 0.55
    }),
    'CoastalRidgeDetailPBR',
    { mode: 'coastal', aerialWarm: 0.22 }
  )
  const mesh = new T.Mesh(geo, mat)
  mesh.castShadow = false
  mesh.receiveShadow = false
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

  const mat = applyTerrainDetail(
    new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.86,
      metalness: 0.03,
      envMapIntensity: 0.65
    }),
    'AlpinePeakDetailPBR',
    { mode: 'alpine', aerialWarm: 0.16 }
  )
  const mesh = new T.Mesh(geo, mat)
  mesh.castShadow = false
  mesh.receiveShadow = false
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

  const mat = applyTerrainDetail(
    new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.02,
      envMapIntensity: 0.5
    }),
    'ForestedRidgeDetailPBR',
    { mode: 'forest', aerialWarm: 0.04 }
  )
  const mesh = new T.Mesh(geo, mat)
  mesh.castShadow = false
  mesh.receiveShadow = false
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
      uOpacity: { value: opacity },
      uCloudTex: { value: cloudNoiseTexture() }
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
      uniform sampler2D uCloudTex;
      void main() {
        vec2 uv = vWorld.xz * 0.0026 + vec2(uTime * 0.0042, -uTime * 0.0026);
        vec3 s1 = texture2D(uCloudTex, uv).rgb;
        float s2 = texture2D(uCloudTex, uv * 2.15 - vec2(uTime * 0.006, 0.0)).g;
        float cloud = s1.r * 0.52 + s1.g * 0.24 + s2 * 0.24;
        float edge = 1.0 - smoothstep(0.28, 0.5, length(vUv - 0.5));
        float alpha = smoothstep(0.28, 0.78, cloud) * edge * uOpacity;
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
