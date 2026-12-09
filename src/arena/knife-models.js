import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { weaponFinishes } from './weapon-finishes.js'
import { DEFAULT_KNIFE_ID, KNIVES, knifeById, sanitizeKnife } from '../../shared/knives.js'

const unitSphere = new T.SphereGeometry(0.5, 12, 9)
const cylCache = new Map()
const upVec = new T.Vector3(0, 1, 0)
function group(parent, x = 0, y = 0, z = 0) {
  const g = new T.Group()
  g.position.set(x, y, z)
  parent.add(g)
  return g
}
function ball(parent, x, y, z, w, h, d, material) {
  const mesh = new T.Mesh(unitSphere, material)
  mesh.position.set(x, y, z)
  mesh.scale.set(w, h, d)
  parent.add(mesh)
  return mesh
}
function rod(parent, a, b, r, material, n = 10) {
  if (!cylCache.has(n)) cylCache.set(n, new T.CylinderGeometry(0.5, 0.5, 1, n))
  const start = new T.Vector3(...a)
  const end = new T.Vector3(...b)
  const v = end.clone().sub(start)
  const len = v.length()
  const mesh = new T.Mesh(cylCache.get(n), material)
  mesh.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2)
  mesh.scale.set(r * 2, len, r * 2)
  if (len > 1e-6) mesh.quaternion.setFromUnitVectors(upVec, v.normalize())
  parent.add(mesh)
  return mesh
}

const skinMaterialCache = new Map()
const knifePrototypeCache = new Map()
let sharedKnifeEnv = null

export function setKnifeEnvMap(envMap) {
  sharedKnifeEnv = envMap
  if (!envMap) return
  for (const mats of skinMaterialCache.values()) {
    for (const mat of Object.values(mats)) {
      if (mat?.isMeshStandardMaterial) {
        mat.envMap = envMap
        mat.needsUpdate = true
      }
    }
  }
}

// Fast deterministic value noise + FBM for procedural knife PBR skins (zero DOM dependency).
function hash2(ix, iy, seed) {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041)
  n = (n ^ (n >>> 13)) >>> 0
  n = Math.imul(n, 1274126177) >>> 0
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

function smoothNoise(x, y, seed) {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const ux = fx * fx * (3 - 2 * fx)
  const uy = fy * fy * (3 - 2 * fy)
  const a = hash2(ix, iy, seed)
  const b = hash2(ix + 1, iy, seed)
  const c = hash2(ix, iy + 1, seed)
  const d = hash2(ix + 1, iy + 1, seed)
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy
}

function fbm(x, y, seed, octaves = 4) {
  let sum = 0
  let amp = 0.5
  let freq = 1
  for (let i = 0; i < octaves; i++) {
    sum += smoothNoise(x * freq, y * freq, seed + i * 31) * amp
    freq *= 2.02
    amp *= 0.5
  }
  return sum
}

function lerp(a, b, t) {
  return a + (b - a) * t
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

function mixRgb(a, b, t) {
  const f = clamp01(t)
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]
}

function sampleStops(stops, t) {
  const x = clamp01(t)
  for (let i = 0; i < stops.length - 1; i++) {
    const [t0, c0] = stops[i]
    const [t1, c1] = stops[i + 1]
    if (x <= t1 || i === stops.length - 2) {
      return mixRgb(c0, c1, (x - t0) / Math.max(1e-5, t1 - t0))
    }
  }
  return stops[stops.length - 1][1]
}

function makeDataTex(raw, size, isColor) {
  const tex = new T.DataTexture(raw, size, size, T.RGBAFormat)
  tex.colorSpace = isColor ? T.SRGBColorSpace : T.NoColorSpace
  tex.wrapS = tex.wrapT = T.ClampToEdgeWrapping
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.magFilter = T.LinearFilter
  tex.generateMipmaps = true
  tex.anisotropy = 8
  tex.needsUpdate = true
  return tex
}

// Generate matched procedural Albedo + Sobel Normal + Roughness + optional Emissive PBR maps per knife skin.
export function generateKnifeSkinPBR(skinId, size = 256) {
  const albedo = new Uint8ClampedArray(size * size * 4)
  const rough = new Uint8Array(size * size * 4)
  const normal = new Uint8Array(size * size * 4)
  const height = new Float32Array(size * size)
  const needsEmissive =
    skinId === 'kunai_neon' || skinId === 'kukri_magma' || skinId === 'sovereign_void'
  const emissive = needsEmissive ? new Uint8ClampedArray(size * size * 4) : null

  // Precompute Voronoi crystal seeds for Arctic Prism
  let crystalSites = null
  if (skinId === 'skeleton_glacier') {
    crystalSites = []
    for (let i = 0; i < 34; i++) {
      crystalSites.push([
        hash2(i, 3, 71),
        hash2(i, 19, 71),
        hash2(i, 41, 71)
      ])
    }
  }

  for (let py = 0; py < size; py++) {
    const v = py / (size - 1)
    for (let px = 0; px < size; px++) {
      const u = px / (size - 1)
      const idx = py * size + px
      const p4 = idx * 4

      let r = 135,
        g = 142,
        b = 148,
        h = 0.5,
        rg = 0.32,
        er = 0,
        eg = 0,
        eb = 0

      if (skinId === 'tactical') {
        // Parkerized gunmetal with directional CNC satin brush + sharp gleaming lower edge grind
        const brush =
          Math.sin(u * 210 + Math.sin(v * 14) * 0.4) * 7 +
          (hash2(px, py >> 1, 11) - 0.5) * 14
        const patina = (fbm(u * 6, v * 6, 13, 3) - 0.5) * 18
        const edgeBand = clamp01((0.18 - v) / 0.14)
        const base = 92 + brush + patina + edgeBand * 96
        r = base * 0.96
        g = base * 1.0
        b = base * 1.04
        h = 0.5 + brush * 0.012 + edgeBand * 0.18
        rg = 0.42 - edgeBand * 0.26 + (hash2(px, py, 17) - 0.5) * 0.06
      } else if (skinId === 'karambit_fade') {
        // Mirror anodized Solar Fade: Royal Violet -> Hot Magenta -> Fiery Coral -> Sunburst Gold
        const grad = clamp01(u * 0.88 + v * 0.24 - 0.06 + (fbm(u * 4, v * 4, 21, 3) - 0.5) * 0.08)
        const col = sampleStops(
          [
            [0.0, [68, 42, 198]],
            [0.32, [196, 44, 152]],
            [0.64, [252, 98, 52]],
            [0.9, [255, 206, 72]],
            [1.0, [255, 238, 154]]
          ],
          grad
        )
        const sheen = Math.sin(u * 180 + v * 40) * 6
        const edgeGleam = clamp01((0.14 - v) / 0.12) * 34
        r = col[0] + sheen + edgeGleam
        g = col[1] + sheen + edgeGleam
        b = col[2] + sheen + edgeGleam
        h = 0.52 + sheen * 0.008 + edgeGleam * 0.004
        rg = 0.15 - edgeGleam * 0.0018
      } else if (skinId === 'butterfly_doppler') {
        // Domain-warped liquid Sapphire Nebula Doppler
        const wx = fbm(u * 4.8 + 1.3, v * 4.8 + 2.1, 37, 4)
        const wy = fbm(u * 4.8 + 5.7, v * 4.8 + 3.4, 53, 4)
        const swirl = fbm(u * 6.2 + wx * 2.5, v * 6.2 + wy * 2.5, 61, 4)
        const ribbon = Math.pow(Math.abs(Math.sin((u * 3.4 + v * 2.2 + swirl * 2.8) * Math.PI)), 2.2)
        const col = sampleStops(
          [
            [0.0, [8, 14, 42]],
            [0.34, [18, 46, 158]],
            [0.65, [34, 114, 252]],
            [0.86, [98, 214, 255]],
            [1.0, [215, 248, 255]]
          ],
          clamp01(swirl * 0.72 + ribbon * 0.42)
        )
        const sparkle = hash2(px, py, 67) > 0.994 ? 52 : 0
        r = col[0] + sparkle
        g = col[1] + sparkle
        b = col[2] + sparkle
        h = 0.5 + swirl * 0.25 + ribbon * 0.14
        rg = 0.14 + (1 - ribbon) * 0.11
      } else if (skinId === 'm9_crimson') {
        // Anodized blood-crimson steel with sharp radial & concentric obsidian spiderwebs!
        const n = fbm(u * 6, v * 6, 83, 3)
        let col = mixRgb([138, 14, 24], [218, 28, 42], clamp01(0.32 + n * 0.65 + (1 - v) * 0.22))
        // Two spiderweb hubs along the blade
        let webMask = 0
        for (const [cx, cy] of [
          [0.34, 0.52],
          [0.74, 0.48]
        ]) {
          const dx = u - cx
          const dy = (v - cy) * 0.72
          const dist = Math.hypot(dx, dy)
          const ang = Math.atan2(dy, dx)
          const spokes = Math.abs(Math.sin(ang * 7 + dist * 4.5))
          const spokeLine = spokes < 0.065 && dist < 0.48 ? 1 - spokes / 0.065 : 0
          const ringPhase = (dist * 15 + Math.sin(ang * 7) * 0.18) % 1
          const ringDist = Math.min(ringPhase, 1 - ringPhase)
          const ringLine = ringDist < 0.07 && dist > 0.04 && dist < 0.45 ? 1 - ringDist / 0.07 : 0
          webMask = Math.max(webMask, spokeLine, ringLine * 0.92)
        }
        col = mixRgb(col, [18, 16, 20], webMask * 0.92)
        const edgeSilver = clamp01((0.11 - v) / 0.09) * (1 - webMask * 0.5)
        col = mixRgb(col, [215, 220, 224], edgeSilver * 0.65)
        r = col[0]
        g = col[1]
        b = col[2]
        h = 0.54 - webMask * 0.26 + n * 0.08
        rg = 0.24 + webMask * 0.34 - edgeSilver * 0.12
      } else if (skinId === 'kunai_neon') {
        // Matte obsidian-carbon blade with glowing cyan & magenta geometric cyber circuits!
        const weave = ((px >> 2) + (py >> 2)) % 2 ? 9 : -6
        const base = 24 + weave + (fbm(u * 10, v * 10, 97, 2) - 0.5) * 10
        r = base * 0.92
        g = base * 1.02
        b = base * 1.24
        // Symmetrical center energy conduit + angled chevron circuit traces + energized edge
        const centerDist = Math.abs(v - 0.5)
        const coreLine = clamp01(1 - centerDist / 0.042) * clamp01((0.92 - u) * 8) * clamp01((u - 0.06) * 8)
        const diag1 = Math.abs(((u * 5.5 - centerDist * 3.2) % 1 + 1) % 1 - 0.5)
        const chevron = diag1 < 0.045 && centerDist > 0.09 && centerDist < 0.36 ? 1 - diag1 / 0.045 : 0
        const edgeGlow = clamp01((0.08 - Math.min(v, 1 - v)) / 0.075)
        const cyanAmt = clamp01(coreLine * 1.15 + edgeGlow * 0.95)
        const magAmt = clamp01(chevron * 0.95)
        r += cyanAmt * 38 + magAmt * 228
        g += cyanAmt * 232 + magAmt * 42
        b += cyanAmt * 255 + magAmt * 188
        er = clamp01(cyanAmt * 0.18 + magAmt * 0.95) * 255
        eg = clamp01(cyanAmt * 0.94 + magAmt * 0.2) * 255
        eb = clamp01(cyanAmt * 1.0 + magAmt * 0.76) * 255
        h = 0.5 + weave * 0.012 + (cyanAmt + magAmt) * 0.2
        rg = 0.36 - (cyanAmt + magAmt) * 0.22
      } else if (skinId === 'tanto_damascus') {
        // True layered Damascus steel waves with inlaid 24k gold striations!
        const w1 = fbm(u * 5.2, v * 5.2, 113, 4)
        const w2 = fbm(u * 9.5 + w1 * 1.9, v * 9.5 - w1 * 1.6, 127, 3)
        const band = 0.5 + 0.5 * Math.sin((u * 14 + v * 8 + w1 * 5.2 + w2 * 2.4) * Math.PI)
        const sharpBand = Math.pow(band, 1.55)
        const goldRidge = clamp01((sharpBand - 0.72) / 0.24)
        const col = sampleStops(
          [
            [0.0, [26, 28, 34]],
            [0.38, [74, 80, 90]],
            [0.68, [164, 170, 178]],
            [0.84, [238, 192, 82]],
            [1.0, [255, 228, 146]]
          ],
          sharpBand
        )
        const edgeGleam = clamp01((0.12 - v) / 0.1)
        const finalCol = mixRgb(col, [242, 232, 206], edgeGleam * 0.65)
        r = finalCol[0]
        g = finalCol[1]
        b = finalCol[2]
        h = 0.35 + sharpBand * 0.45 + goldRidge * 0.15
        rg = 0.38 - sharpBand * 0.24 - goldRidge * 0.08
      } else if (skinId === 'skeleton_glacier') {
        // Faceted Voronoi Glacial Ice Prism with razor crystal planes
        let d1 = 99
        let d2 = 99
        let bestId = 0
        for (let i = 0; i < crystalSites.length; i++) {
          const s = crystalSites[i]
          const d = Math.hypot(u - s[0], v - s[1])
          if (d < d1) {
            d2 = d1
            d1 = d
            bestId = i
          } else if (d < d2) {
            d2 = d
          }
        }
        const edgeDist = d2 - d1
        const facetCrack = clamp01((0.022 - edgeDist) / 0.022)
        const tone = crystalSites[bestId][2]
        const frost = fbm(u * 14, v * 14, 149, 3)
        let col = sampleStops(
          [
            [0.0, [42, 118, 184]],
            [0.42, [104, 198, 240]],
            [0.78, [188, 238, 255]],
            [1.0, [244, 252, 255]]
          ],
          clamp01(tone * 0.72 + (1 - v) * 0.22 + frost * 0.18)
        )
        col = mixRgb(col, [255, 255, 255], facetCrack * 0.85)
        r = col[0]
        g = col[1]
        b = col[2]
        h = 0.3 + tone * 0.52 + facetCrack * 0.24
        rg = 0.12 + (1 - tone) * 0.16 - facetCrack * 0.06
      } else if (skinId === 'kukri_magma') {
        // Cracked rough volcanic basalt-obsidian split by white-hot molten magma veins!
        const w = fbm(u * 4.5, v * 4.5, 173, 4)
        const ridge1 = Math.abs(fbm(u * 7.2 + w * 2.1, v * 7.2 - w * 1.8, 181, 4) - 0.5) * 2
        const ridge2 = Math.abs(fbm(u * 13.5 - w * 1.4, v * 13.5 + w * 1.7, 193, 3) - 0.5) * 2
        const vein = Math.max(clamp01((0.15 - ridge1) / 0.15), clamp01((0.095 - ridge2) / 0.095) * 0.78)
        const hotEdge = clamp01((0.14 - v) / 0.12) * 0.75
        const heat = clamp01(Math.max(vein, hotEdge))
        const rock = 24 + fbm(u * 16, v * 16, 199, 3) * 22
        const lavaCol = sampleStops(
          [
            [0.0, [rock * 1.05, rock * 0.94, rock * 1.02]],
            [0.28, [156, 26, 10]],
            [0.62, [255, 94, 18]],
            [0.86, [255, 196, 64]],
            [1.0, [255, 248, 196]]
          ],
          heat
        )
        r = lavaCol[0]
        g = lavaCol[1]
        b = lavaCol[2]
        const em = Math.pow(heat, 1.35)
        er = em * 255
        eg = Math.pow(heat, 2.0) * 200
        eb = Math.pow(heat, 3.2) * 110
        h = 0.68 - heat * 0.45 + (hash2(px, py, 211) - 0.5) * 0.08
        rg = 0.72 - heat * 0.48
      } else if (skinId === 'stiletto_emerald') {
        // Luminous jewel-grade Emerald Viper Gamma Doppler
        const wx = fbm(u * 5.0 + 2.1, v * 5.0 + 0.7, 223, 4)
        const wy = fbm(u * 5.0 + 4.8, v * 5.0 + 6.2, 229, 4)
        const swirl = fbm(u * 6.5 + wx * 2.2, v * 6.5 + wy * 2.2, 239, 4)
        const wave = 0.5 + 0.5 * Math.sin((u * 5.0 + v * 3.0 + swirl * 3.4) * Math.PI)
        const col = sampleStops(
          [
            [0.0, [6, 46, 28]],
            [0.35, [16, 146, 82]],
            [0.68, [46, 232, 138]],
            [0.9, [152, 255, 204]],
            [1.0, [224, 255, 238]]
          ],
          clamp01(swirl * 0.62 + wave * 0.46)
        )
        r = col[0]
        g = col[1]
        b = col[2]
        h = 0.5 + swirl * 0.22 + wave * 0.14
        rg = 0.12 + (1 - wave) * 0.1
      } else if (skinId === 'sovereign_void') {
        // Astral Obsidian & Liquid Gold with luminous amethyst void veins
        const f1 = fbm(u * 5.2, v * 5.2, 131)
        const f2 = fbm(u * 9.5 + f1 * 2.1, v * 9.5 - f1 * 1.9, 137)
        const goldVein = Math.pow(Math.max(0, 1 - Math.abs(Math.sin((u * 3.4 + v * 2.2 + f1 * 2.4) * Math.PI)) * 6.5), 2.2)
        const voidCrack = Math.pow(Math.max(0, 1 - Math.abs(f2 - 0.5) * 9.0), 2.6)
        const shimmer = 0.5 + 0.5 * Math.sin((u * 7.0 - v * 5.0 + f1 * 3.0) * Math.PI)
        // Deep royal obsidian base -> luminous violet nebula -> 24k liquid gold veins
        r = 16 + shimmer * 16 + voidCrack * 135 + goldVein * 238
        g = 11 + shimmer * 10 + voidCrack * 58 + goldVein * 196
        b = 34 + shimmer * 32 + voidCrack * 245 + goldVein * 72
        er = voidCrack * 170 + goldVein * 140
        eg = voidCrack * 66 + goldVein * 108
        eb = voidCrack * 255 + goldVein * 26
        h = 0.45 + goldVein * 0.34 - voidCrack * 0.28 + f1 * 0.12
        rg = 0.32 - goldVein * 0.22 - voidCrack * 0.14
      }

      height[idx] = h
      albedo[p4] = Math.max(0, Math.min(255, Math.round(r)))
      albedo[p4 + 1] = Math.max(0, Math.min(255, Math.round(g)))
      albedo[p4 + 2] = Math.max(0, Math.min(255, Math.round(b)))
      albedo[p4 + 3] = 255

      const rv = Math.max(20, Math.min(255, Math.round(clamp01(rg) * 255)))
      rough[p4] = rough[p4 + 1] = rough[p4 + 2] = rv
      rough[p4 + 3] = 255

      if (emissive) {
        emissive[p4] = Math.max(0, Math.min(255, Math.round(er)))
        emissive[p4 + 1] = Math.max(0, Math.min(255, Math.round(eg)))
        emissive[p4 + 2] = Math.max(0, Math.min(255, Math.round(eb)))
        emissive[p4 + 3] = 255
      }
    }
  }

  // Sobel tangent-space Normal Map from procedural heightfield
  const strength =
    skinId === 'skeleton_glacier'
      ? 3.8
      : skinId === 'tanto_damascus'
        ? 2.8
        : skinId === 'kukri_magma'
          ? 3.1
          : skinId === 'm9_crimson'
            ? 2.4
            : 1.7
  const hAt = (x, y) => height[Math.max(0, Math.min(size - 1, y)) * size + Math.max(0, Math.min(size - 1, x))]
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = hAt(x - 1, y - 1)
      const t = hAt(x, y - 1)
      const tr = hAt(x + 1, y - 1)
      const l = hAt(x - 1, y)
      const r = hAt(x + 1, y)
      const bl = hAt(x - 1, y + 1)
      const b = hAt(x, y + 1)
      const br = hAt(x + 1, y + 1)
      const gx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength
      const gy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength
      const invLen = 1 / Math.hypot(gx, gy, 1)
      const p4 = (y * size + x) * 4
      normal[p4] = Math.round((-gx * invLen * 0.5 + 0.5) * 255)
      normal[p4 + 1] = Math.round((-gy * invLen * 0.5 + 0.5) * 255)
      normal[p4 + 2] = Math.round((invLen * 0.5 + 0.5) * 255)
      normal[p4 + 3] = 255
    }
  }

  return {
    map: makeDataTex(albedo, size, true),
    normalMap: makeDataTex(normal, size, false),
    roughnessMap: makeDataTex(rough, size, false),
    emissiveMap: emissive ? makeDataTex(emissive, size, true) : null
  }
}

function getKnifeSkinMaterials(rawId) {
  const id = sanitizeKnife(rawId)
  if (skinMaterialCache.has(id)) return skinMaterialCache.get(id)
  const wf = weaponFinishes()
  const envMap = sharedKnifeEnv || wf.blue?.envMap || null
  const pbr = generateKnifeSkinPBR(id, 256)

  const bladeCfg = {
    tactical: { metalness: 0.88, roughness: 0.42, env: 1.55, nScale: 0.35, edge: '#cfd8dc', guard: '#394045', handle: '#2a302c', accent: '#c9a466' },
    karambit_fade: { metalness: 0.96, roughness: 0.16, env: 2.15, nScale: 0.22, edge: '#fff2cc', guard: '#23262c', handle: '#1c2026', accent: '#ffd35c' },
    butterfly_doppler: { metalness: 0.94, roughness: 0.18, env: 2.1, nScale: 0.28, edge: '#c8f0ff', guard: '#b8c8d8', handle: '#19202e', accent: '#58b4ff' },
    m9_crimson: { metalness: 0.85, roughness: 0.28, env: 1.75, nScale: 0.42, edge: '#dce2e6', guard: '#252629', handle: '#1e1f22', accent: '#d92232' },
    kunai_neon: { metalness: 0.82, roughness: 0.28, env: 1.8, nScale: 0.44, emissive: '#ffffff', emissiveIntensity: 1.75, edge: '#5bf8ff', guard: '#1b2430', handle: '#151b24', accent: '#ff3cb8', accentGlow: true },
    tanto_damascus: { metalness: 0.92, roughness: 0.24, env: 1.95, nScale: 0.48, edge: '#f5ebd0', guard: '#e0b650', handle: '#7a1c24', accent: '#f0c862' },
    skeleton_glacier: { metalness: 0.84, roughness: 0.16, env: 2.1, nScale: 0.58, edge: '#eefbff', guard: '#74c6eb', handle: '#254a66', accent: '#a8f0ff' },
    kukri_magma: { metalness: 0.48, roughness: 0.62, env: 1.45, nScale: 0.65, emissive: '#ffffff', emissiveIntensity: 1.85, edge: '#ff9038', guard: '#402c22', handle: '#211c1d', accent: '#ff6e20', accentGlow: true },
    stiletto_emerald: { metalness: 0.95, roughness: 0.15, env: 2.15, nScale: 0.26, edge: '#d8ffeb', guard: '#e5be58', handle: '#10291e', accent: '#42f29c' },
    sovereign_void: { metalness: 0.88, roughness: 0.22, env: 2.2, nScale: 0.52, emissive: '#ffffff', emissiveIntensity: 1.85, edge: '#ffe88a', guard: '#efc248', handle: '#160f26', accent: '#a86bff', accentGlow: true }
  }[id]

  const blade = new T.MeshStandardMaterial({
    color: '#ffffff',
    map: pbr.map,
    normalMap: pbr.normalMap,
    normalScale: new T.Vector2(bladeCfg.nScale, bladeCfg.nScale),
    roughnessMap: pbr.roughnessMap,
    metalness: bladeCfg.metalness,
    roughness: bladeCfg.roughness,
    envMap,
    envMapIntensity: bladeCfg.env,
    ...(pbr.emissiveMap
      ? {
          emissive: new T.Color(bladeCfg.emissive || '#ffffff'),
          emissiveMap: pbr.emissiveMap,
          emissiveIntensity: bladeCfg.emissiveIntensity || 1.6
        }
      : {})
  })

  const edge = new T.MeshStandardMaterial({
    color: bladeCfg.edge,
    metalness: bladeCfg.accentGlow ? 0.65 : 0.96,
    roughness: bladeCfg.accentGlow ? 0.18 : 0.11,
    envMap,
    envMapIntensity: 2.1,
    ...(bladeCfg.accentGlow
      ? { emissive: new T.Color(bladeCfg.edge), emissiveIntensity: 1.15 }
      : {})
  })

  const guard = new T.MeshStandardMaterial({
    color: bladeCfg.guard,
    metalness: 0.88,
    roughness: 0.24,
    envMap,
    envMapIntensity: 1.65,
    ...(wf.blue?.normalMap
      ? { normalMap: wf.blue.normalMap, normalScale: new T.Vector2(0.22, 0.22) }
      : {})
  })

  const handle = new T.MeshStandardMaterial({
    color: bladeCfg.handle,
    metalness: 0.14,
    roughness: 0.68,
    envMap,
    envMapIntensity: 0.9,
    ...(wf.grip?.normalMap
      ? {
          map: wf.grip.map,
          normalMap: wf.grip.normalMap,
          normalScale: new T.Vector2(0.55, 0.55),
          roughnessMap: wf.grip.roughnessMap
        }
      : {})
  })

  const accent = new T.MeshStandardMaterial({
    color: bladeCfg.accent,
    metalness: bladeCfg.accentGlow ? 0.4 : 0.9,
    roughness: bladeCfg.accentGlow ? 0.2 : 0.22,
    envMap,
    envMapIntensity: 1.8,
    ...(bladeCfg.accentGlow
      ? { emissive: new T.Color(bladeCfg.accent), emissiveIntensity: 1.45 }
      : {})
  })

  const dark = new T.MeshStandardMaterial({
    color: '#191d20',
    metalness: 0.62,
    roughness: 0.44,
    envMap,
    envMapIntensity: 1.1
  })

  const set = { blade, edge, guard, handle, accent, dark }
  skinMaterialCache.set(id, set)
  return set
}

function addPart(parent, geom, mat, x = 0, y = 0, z = 0) {
  const m = new T.Mesh(geom, mat)
  m.position.set(x, y, z)
  parent.add(m)
  return m
}

function addPad(parent, x, y, z, w, h, d, mat, radius = 0.002) {
  return addPart(parent, new RoundedBoxGeometry(w, h, d, 1, radius), mat, x, y, z)
}

// Planar Y-Z silhouette extrusion with clean UVs mapped 0..1 across blade bounding box
function extrudeProfile(parent, outline, width, mat, bevel = 0.0014, cutouts = []) {
  const trace = (path, pts) => {
    path.moveTo(pts[0][0], pts[0][1])
    for (let i = 1; i < pts.length; i++) path.lineTo(pts[i][0], pts[i][1])
    path.closePath()
    return path
  }
  const shape = trace(new T.Shape(), outline)
  shape.holes = cutouts.map((pts) => trace(new T.Path(), pts))
  const geom = new T.ExtrudeGeometry(shape, {
    depth: width,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 10
  })
  geom.translate(0, 0, -width / 2)
  geom.rotateY(-Math.PI / 2)
  // Normalize UVs onto 0..1 across Y-Z silhouette so bespoke knife skins map cleanly
  geom.computeBoundingBox()
  const bb = geom.boundingBox
  const zSpan = Math.max(1e-4, bb.max.z - bb.min.z)
  const ySpan = Math.max(1e-4, bb.max.y - bb.min.y)
  const pos = geom.attributes.position
  const uv = geom.attributes.uv
  for (let i = 0; i < pos.count; i++) {
    const u = (bb.max.z - pos.getZ(i)) / zSpan
    const v = (pos.getY(i) - bb.min.y) / ySpan
    uv.setXY(i, clamp01(u), clamp01(v))
  }
  uv.needsUpdate = true
  return addPart(parent, geom, mat)
}

// True 3D diamond/hollow-grind knife blade with sharp bevel ridges and razor cutting edge.
// Each station is [z, ySpine, yEdge, halfThick, ridgeFrac = 0.56, spineFrac = 0.42]
// Ordered from bolster/base (larger Z) toward tip (more negative Z).
function sculptBlade(parent, stations, bladeMat, edgeMat = null) {
  let zMin = Infinity,
    zMax = -Infinity,
    yMin = Infinity,
    yMax = -Infinity
  for (const st of stations) {
    if (st[0] < zMin) zMin = st[0]
    if (st[0] > zMax) zMax = st[0]
    if (st[1] > yMax) yMax = st[1]
    if (st[2] > yMax) yMax = st[2]
    if (st[1] < yMin) yMin = st[1]
    if (st[2] < yMin) yMin = st[2]
  }
  const zSpan = Math.max(1e-4, zMax - zMin)
  const ySpan = Math.max(1e-4, yMax - yMin)

  const rings = stations.map(([z, ySpine, yEdge, ht, rf = 0.56, sf = 0.42]) => {
    const yRidge = yEdge + (ySpine - yEdge) * rf
    const sw = ht * sf
    return [
      [sw, ySpine, z], // 0: top-right spine
      [ht, yRidge, z], // 1: right grind ridge
      [0, yEdge, z], // 2: razor cutting edge
      [-ht, yRidge, z], // 3: left grind ridge
      [-sw, ySpine, z] // 4: top-left spine
    ]
  })

  const positions = []
  const uvs = []
  const edgePositions = []
  const edgeUvs = []

  const pushTri = (arrP, arrUv, a, b, c) => {
    arrP.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2])
    for (const p of [a, b, c]) {
      arrUv.push(clamp01((zMax - p[2]) / zSpan), clamp01((p[1] - yMin) / ySpan))
    }
  }

  for (let i = 0; i < rings.length - 1; i++) {
    const r0 = rings[i]
    const r1 = rings[i + 1]
    for (let k = 0; k < 5; k++) {
      const kn = (k + 1) % 5
      const a = r0[k],
        b = r0[kn],
        c = r1[k],
        d = r1[kn]
      // Keep sharp bevel crease between upper flats (k=0,3,4) and lower cutting bevels (k=1,2)
      const isEdgeBevel = edgeMat && (k === 1 || k === 2)
      const dstP = isEdgeBevel ? edgePositions : positions
      const dstUv = isEdgeBevel ? edgeUvs : uvs
      pushTri(dstP, dstUv, a, b, c)
      pushTri(dstP, dstUv, b, d, c)
    }
  }

  // Cap base (faces +Z outward)
  const base = rings[0]
  pushTri(positions, uvs, base[0], base[4], base[3])
  pushTri(positions, uvs, base[0], base[3], base[2])
  pushTri(positions, uvs, base[0], base[2], base[1])

  const makeMesh = (posArr, uvArr, mat) => {
    const geom = new T.BufferGeometry()
    geom.setAttribute('position', new T.Float32BufferAttribute(posArr, 3))
    geom.setAttribute('uv', new T.Float32BufferAttribute(uvArr, 2))
    geom.computeVertexNormals()
    return addPart(parent, geom, mat)
  }

  makeMesh(positions, uvs, bladeMat)
  if (edgeMat && edgePositions.length) {
    makeMesh(edgePositions, edgeUvs, edgeMat)
  }
}

// ============================================================================
// 9 DISTINCT 3D KNIFE DESIGNS (1 Default + 8 Super-Cool Sculpted Variants)
// ============================================================================

// 1. DEFAULT: K-09 Field Knife (rugged drop-point combat knife)
function buildTacticalKnife(g, s) {
  sculptBlade(
    g,
    [
      [-0.048, 0.019, -0.015, 0.0046, 0.48, 0.56],
      [-0.088, 0.019, -0.016, 0.0045, 0.45, 0.54],
      [-0.155, 0.018, -0.015, 0.0042, 0.44, 0.5],
      [-0.205, 0.012, -0.011, 0.0034, 0.46, 0.44],
      [-0.244, 0.003, -0.003, 0.0018, 0.5, 0.35],
      [-0.268, 0.004, 0.004, 0.0002, 0.5, 0.1]
    ],
    s.blade
  )
  // Fuller groove + spine jimping serrations
  for (const side of [-1, 1]) {
    addPad(g, side * 0.0036, 0.009, -0.118, 0.0014, 0.0045, 0.105, s.dark, 0.0005)
  }
  for (let i = 0; i < 6; i++) {
    addPad(g, 0, 0.0205, -0.056 - i * 0.0065, 0.0052, 0.0028, 0.003, s.dark, 0.0005)
  }
  // Dual steel crossguard
  addPad(g, 0, 0.001, -0.044, 0.026, 0.056, 0.011, s.guard, 0.0025)
  // Contoured ribbed G10 tactical handle + brass pins + pommel lanyard eyelet
  addPad(g, 0, 0, 0.016, 0.022, 0.032, 0.112, s.handle, 0.0065)
  for (let i = 0; i < 5; i++) {
    addPad(g, 0, 0, -0.024 + i * 0.019, 0.0245, 0.0345, 0.006, s.dark, 0.002)
  }
  for (const z of [-0.015, 0.042]) {
    rod(g, [-0.012, 0, z], [0.012, 0, z], 0.0032, s.accent, 10)
  }
  addPad(g, 0, 0, 0.078, 0.02, 0.028, 0.016, s.guard, 0.003)
  const eyelet = addPart(g, new T.TorusGeometry(0.0085, 0.0024, 8, 16), s.guard, 0, -0.004, 0.09)
  eyelet.rotation.y = Math.PI / 2
}

// 2. Karambit · Solar Fade (ring-centered tiger-claw hawkbill with finger guard & sculpted grooves)
// Built with its retention ring centered strictly at (0, 0, 0) and ring hole along the X axis
// so first-person finger-in-ring spins pivot with true mechanical accuracy around the index finger!
function buildKarambit(g, s) {
  // Dramatic sweeping tiger-claw hawkbill blade with gleaming razor inner cutting edge
  sculptBlade(
    g,
    [
      [-0.114, 0.019, -0.011, 0.0045, 0.44, 0.5],
      [-0.146, 0.021, -0.005, 0.0044, 0.44, 0.48],
      [-0.182, 0.014, -0.011, 0.0041, 0.46, 0.44],
      [-0.214, -0.002, -0.027, 0.0035, 0.48, 0.4],
      [-0.24, -0.026, -0.051, 0.0027, 0.5, 0.34],
      [-0.256, -0.056, -0.074, 0.0017, 0.52, 0.24],
      [-0.259, -0.086, -0.087, 0.0002, 0.5, 0.1]
    ],
    s.blade,
    s.edge
  )
  // Machined ricasso spine collar & thumb/finger jimping ridge at blade root
  const innerSpine = [
    [-0.112, 0.017],
    [-0.136, 0.025],
    [-0.144, 0.02],
    [-0.12, 0.011]
  ]
  extrudeProfile(g, innerSpine, 0.006, s.guard, 0.0009)

  // Ergonomic curved Karambit handle with 3 sculpted finger grooves (middle, ring, pinky)
  // and protective front/rear finger-guard horns flanking the grip!
  const gripOutline = [
    [-0.016, 0.013],
    [-0.04, 0.022],
    [-0.074, 0.024],
    [-0.106, 0.02],
    [-0.119, 0.014],
    [-0.118, -0.014],
    [-0.11, -0.018],
    [-0.095, -0.007],
    [-0.082, -0.015],
    [-0.068, -0.007],
    [-0.055, -0.015],
    [-0.042, -0.007],
    [-0.027, -0.016],
    [-0.017, -0.011]
  ]
  extrudeProfile(g, gripOutline, 0.015, s.handle, 0.003)

  // Gold Torx scale pins & contoured carbon cheek grip accents
  for (const [z, y] of [
    [-0.042, 0.008],
    [-0.069, 0.009],
    [-0.1, 0.006]
  ]) {
    rod(g, [-0.0098, y, z], [0.0098, y, z], 0.0032, s.accent, 12)
  }

  // Signature machined index-finger retention ring centered strictly at (0, 0, 0)!
  // Inner hole radius = 0.0136m (diameter 2.72cm) gives a realistic snug tactical fit around the gloved index finger.
  const ring = addPart(g, new T.TorusGeometry(0.018, 0.0044, 14, 28), s.guard, 0, 0, 0)
  ring.name = 'KarambitRing'
  ring.rotation.y = Math.PI / 2
  for (const side of [-1, 1]) {
    const ringTrim = addPart(
      g,
      new T.TorusGeometry(0.018, 0.0016, 8, 28),
      s.accent,
      side * 0.0029,
      0,
      0
    )
    ringTrim.rotation.y = Math.PI / 2
  }
  // Protective armored pommel spur & finger-shield collar wrapping the outer rear rim of the ring
  const ringGuard = [
    [0.018, 0.01],
    [0.0265, 0.0035],
    [0.0265, -0.007],
    [0.0175, -0.012],
    [0.0195, -0.003],
    [0.0195, 0.005]
  ]
  extrudeProfile(g, ringGuard, 0.01, s.guard, 0.0014)
}

// 3. Balisong · Sapphire Doppler (articulated twin split butterfly handles!)
function buildButterflyKnife(g, s) {
  // Curved Bowie-clip spear blade
  sculptBlade(
    g,
    [
      [-0.044, 0.015, -0.014, 0.0042, 0.5, 0.45],
      [-0.095, 0.018, -0.015, 0.0041, 0.48, 0.44],
      [-0.155, 0.016, -0.013, 0.0036, 0.48, 0.42],
      [-0.205, 0.009, -0.008, 0.0026, 0.5, 0.35],
      [-0.242, 0.004, 0.004, 0.0002, 0.5, 0.1]
    ],
    s.blade
  )
  // Twin tang pins + bolster ears
  addPad(g, 0, 0.001, -0.044, 0.01, 0.032, 0.014, s.guard, 0.002)
  rod(g, [-0.01, 0.012, -0.044], [0.01, 0.012, -0.044], 0.0026, s.accent, 10)
  rod(g, [-0.01, -0.011, -0.044], [0.01, -0.011, -0.044], 0.0026, s.accent, 10)

  // Articulated SafeHandle (upper) & BiteHandle (lower) pivoted at the tang pins!
  const makeChannelHandle = (name, pivotY, dir) => {
    const h = group(g, 0, pivotY, -0.04)
    h.name = name
    // Pivot collar screw
    rod(h, [-0.0115, 0, 0], [0.0115, 0, 0], 0.0054, s.guard, 14)
    rod(h, [-0.0122, 0, 0], [0.0122, 0, 0], 0.0025, s.accent, 10)
    // Twin side scales forming U-channel around blade slot
    for (const side of [-1, 1]) {
      addPad(h, side * 0.0072, dir * 0.001, 0.068, 0.0046, 0.0145, 0.142, s.handle, 0.0018)
      // Milled skeletonized oval weight-reduction slots with sapphire accent glow
      for (let i = 0; i < 4; i++) {
        addPad(h, side * 0.0096, dir * 0.001, 0.025 + i * 0.027, 0.0014, 0.0062, 0.015, s.accent, 0.0006)
      }
    }
    // Outer spine spacer bar
    addPad(h, 0, dir * 0.0075, 0.072, 0.016, 0.0038, 0.132, s.guard, 0.0012)
    return h
  }

  const safeH = makeChannelHandle('SafeHandle', 0.0105, 1)
  const biteH = makeChannelHandle('BiteHandle', -0.0105, -1)
  // T-Latch at pommel of bite handle
  addPad(biteH, 0, 0.009, 0.144, 0.007, 0.018, 0.012, s.guard, 0.002)
  // Slight resting open splay so split butterfly silhouette reads unmistakably even at rest
  safeH.rotation.x = 0.015
  biteH.rotation.x = -0.015
}

// 4. M9 Bayonet · Crimson Web (iconic sawback teeth + wire-cutter blade slot + muzzle ring)
function buildM9Bayonet(g, s) {
  // Broad heavy Bowie clip-point blade with genuine wire-cutter slot cutout
  const m9Outline = [
    [-0.048, 0.022],
    [-0.196, 0.022],
    [-0.224, 0.015],
    [-0.265, 0.008],
    [-0.292, 0.005],
    [-0.264, -0.012],
    [-0.21, -0.021],
    [-0.048, -0.021]
  ]
  // Rectangular wire-cutter mounting lug hole right through the blade!
  const lugCutout = [
    [-0.155, 0.005],
    [-0.184, 0.005],
    [-0.184, -0.004],
    [-0.155, -0.004]
  ]
  extrudeProfile(g, m9Outline, 0.0056, s.blade, 0.0022, [lugCutout])
  // Razor ground edge bevel strip along lower belly
  sculptBlade(
    g,
    [
      [-0.052, -0.008, -0.0235, 0.0042, 0.72, 0.65],
      [-0.165, -0.008, -0.0235, 0.004, 0.72, 0.65],
      [-0.232, -0.004, -0.0185, 0.0034, 0.7, 0.6],
      [-0.294, 0.005, 0.005, 0.0002, 0.5, 0.1]
    ],
    s.blade,
    s.edge
  )
  // 8 aggressive sawback teeth along the spine!
  for (let i = 0; i < 8; i++) {
    const tooth = addPad(g, 0, 0.024, -0.068 - i * 0.0145, 0.0052, 0.0072, 0.0065, s.guard, 0.0008)
    tooth.rotation.x = 0.42
  }
  // Crimson fuller accent stripe
  for (const side of [-1, 1]) {
    addPad(g, side * 0.0042, 0.007, -0.105, 0.0012, 0.0048, 0.088, s.accent, 0.0005)
  }
  // Heavy bayonet crossguard + upper rifle barrel-mounting ring!
  addPad(g, 0, 0.002, -0.044, 0.028, 0.068, 0.011, s.guard, 0.002)
  const muzzleRing = addPart(g, new T.TorusGeometry(0.013, 0.0036, 10, 20), s.guard, 0, 0.044, -0.044)
  muzzleRing.rotation.y = Math.PI / 2
  // Grooved cylindrical combat grip with 5 deep grip ribs + heavy steel pommel cap
  const gripCyl = addPart(g, new T.CylinderGeometry(0.0155, 0.0165, 0.118, 16), s.handle, 0, 0, 0.02)
  gripCyl.rotation.x = Math.PI / 2
  for (let i = 0; i < 5; i++) {
    const rib = addPart(g, new T.TorusGeometry(0.0168, 0.0032, 8, 18), s.dark, 0, 0, -0.02 + i * 0.02)
    rib.rotation.y = 0
  }
  addPad(g, 0, 0, 0.085, 0.026, 0.036, 0.018, s.guard, 0.003)
  addPad(g, 0, 0, 0.095, 0.016, 0.016, 0.006, s.accent, 0.001)
}

// 5. Cyber Kunai · Voltage (symmetrical leaf spearhead + glowing conduits + oversized spin ring)
function buildCyberKunai(g, s) {
  // Double-edged diamond spearhead blade (both top and bottom edges are razor-sharp!)
  const stations = [
    [-0.045, 0.008, -0.008, 0.0045, 0.5, 0.12],
    [-0.088, 0.027, -0.027, 0.0062, 0.5, 0.06],
    [-0.142, 0.021, -0.021, 0.0052, 0.5, 0.06],
    [-0.205, 0.011, -0.011, 0.0032, 0.5, 0.06],
    [-0.268, 0.0, 0.0, 0.0002, 0.5, 0.02]
  ]
  sculptBlade(g, stations, s.blade)
  // Glowing central plasma conduit core running along both faces of the kunai
  for (const side of [-1, 1]) {
    addPad(g, side * 0.0054, 0, -0.128, 0.0018, 0.0052, 0.135, s.edge, 0.0007)
    addPad(g, side * 0.0064, 0, -0.092, 0.0016, 0.011, 0.022, s.accent, 0.0008)
  }
  // Hexagonal armored collar guard
  const collar = addPart(g, new T.CylinderGeometry(0.018, 0.015, 0.018, 6), s.guard, 0, 0, -0.038)
  collar.rotation.x = Math.PI / 2
  const collarRing = addPart(g, new T.TorusGeometry(0.016, 0.0022, 8, 6), s.edge, 0, 0, -0.044)
  collarRing.rotation.z = Math.PI / 6

  // Slim wrapped cord grip with neon magenta diamond ties
  const shaft = addPart(g, new T.CylinderGeometry(0.0105, 0.0115, 0.106, 12), s.handle, 0, 0, 0.022)
  shaft.rotation.x = Math.PI / 2
  for (let i = 0; i < 6; i++) {
    const wrap = addPart(g, new T.TorusGeometry(0.012, 0.0024, 6, 12), i % 2 === 0 ? s.dark : s.accent, 0, 0, -0.018 + i * 0.016)
    wrap.rotation.x = i % 2 === 0 ? 0.25 : -0.25
  }
  // Oversized beveled spinning Kunai pommel ring with glowing inner cyan liner!
  const spinRing = addPart(g, new T.TorusGeometry(0.024, 0.0048, 12, 24), s.guard, 0, 0, 0.098)
  spinRing.rotation.y = Math.PI / 2
  const glowRing = addPart(g, new T.TorusGeometry(0.0215, 0.0019, 8, 24), s.edge, 0, 0, 0.098)
  glowRing.rotation.y = Math.PI / 2
}

// 6. Tanto · Gold Damascus (crisp angular chisel-tip + gold tsuba + crimson silk wrap)
function buildTanto(g, s) {
  // Classic geometric Neo-Tanto silhouette with crisp angled yokote chisel tip
  sculptBlade(
    g,
    [
      [-0.044, 0.018, -0.016, 0.0046, 0.56, 0.58],
      [-0.125, 0.018, -0.016, 0.0044, 0.56, 0.54],
      [-0.212, 0.017, -0.015, 0.004, 0.55, 0.5],
      [-0.236, 0.0165, -0.001, 0.003, 0.62, 0.45],
      [-0.278, 0.016, 0.016, 0.0002, 0.5, 0.1]
    ],
    s.blade
  )
  // Gold habaki (blade collar) + brushed 24k gold rectangular tsuba handguard
  addPad(g, 0, 0.001, -0.046, 0.014, 0.036, 0.014, s.accent, 0.0015)
  addPad(g, 0, 0.001, -0.034, 0.028, 0.056, 0.0085, s.guard, 0.0022)
  addPad(g, 0, 0.001, -0.034, 0.031, 0.042, 0.005, s.accent, 0.0015)

  // Traditional oval katana tsuka with crimson diamond criss-cross wrap & gold menuki ornaments
  addPad(g, 0, 0.001, 0.028, 0.018, 0.031, 0.116, s.dark, 0.005)
  for (let i = 0; i < 6; i++) {
    const z = -0.016 + i * 0.018
    const bandA = addPad(g, 0, 0.001, z, 0.0215, 0.0335, 0.007, s.handle, 0.0018)
    bandA.rotation.x = 0.34
    const bandB = addPad(g, 0, 0.001, z + 0.005, 0.0215, 0.0335, 0.007, s.handle, 0.0018)
    bandB.rotation.x = -0.34
  }
  for (const side of [-1, 1]) {
    addPad(g, side * 0.0112, 0.001, 0.022, 0.0022, 0.01, 0.024, s.accent, 0.0008)
  }
  // Ornate gold kashira pommel cap
  addPad(g, 0, 0.001, 0.09, 0.021, 0.033, 0.016, s.guard, 0.0035)
}

// 7. Skeleton · Arctic Prism (one-piece CNC-machined stealth blade with genuine through-cutouts!)
function buildSkeletonKnife(g, s) {
  // Single monolithic skeletonized silhouette with circular ring cutout + 2 geometric tang slots
  const bodyOutline = [
    [0.095, 0.008],
    [0.088, 0.016],
    [0.045, 0.017],
    [-0.01, 0.024],
    [-0.055, 0.022],
    [-0.145, 0.017],
    [-0.22, 0.012],
    [-0.266, 0.001],
    [-0.228, -0.016],
    [-0.15, -0.022],
    [-0.072, -0.021],
    [-0.042, -0.014],
    [-0.012, -0.022],
    [0.032, -0.019],
    [0.074, -0.016],
    [0.095, -0.006]
  ]
  // Circular finger hole at the handle center
  const fingerHole = []
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2
    fingerHole.push([0.018 + Math.cos(a) * 0.0125, Math.sin(a) * 0.0125])
  }
  // Geometric rear tang cutout + blade fuller cutout
  const rearSlot = [
    [0.046, 0.007],
    [0.078, 0.005],
    [0.078, -0.005],
    [0.046, -0.007]
  ]
  const frontSlot = [
    [-0.046, 0.007],
    [-0.012, 0.008],
    [-0.012, -0.006],
    [-0.046, -0.005]
  ]
  extrudeProfile(g, bodyOutline, 0.0062, s.blade, 0.0024, [fingerHole, rearSlot, frontSlot])
  // Razor crystalline lower edge facet bevel
  sculptBlade(
    g,
    [
      [-0.068, -0.006, -0.024, 0.0046, 0.72, 0.65],
      [-0.155, -0.005, -0.0245, 0.0044, 0.7, 0.6],
      [-0.225, -0.003, -0.018, 0.0032, 0.65, 0.5],
      [-0.27, 0.001, 0.001, 0.0002, 0.5, 0.1]
    ],
    s.blade,
    s.edge
  )
  // Frost-blue CNC chamfered grip wrap accents on top/bottom tang edges
  addPad(g, 0, 0.018, 0.06, 0.01, 0.0055, 0.042, s.handle, 0.0015)
  addPad(g, 0, -0.018, 0.06, 0.01, 0.0055, 0.042, s.handle, 0.0015)
  const holeTrim = addPart(g, new T.TorusGeometry(0.013, 0.0022, 8, 20), s.accent, 0, 0, 0.018)
  holeTrim.rotation.y = Math.PI / 2
}

// 8. Kukri · Obsidian Magma (forward-swept heavy blade + Kaudi notch + armored knuckle bow)
function buildKukri(g, s) {
  // Forward-curved heavy chopping belly rising then plunging downward into a brutal point!
  sculptBlade(
    g,
    [
      [-0.042, 0.017, -0.013, 0.0052, 0.52, 0.6],
      [-0.088, 0.028, -0.006, 0.0054, 0.5, 0.58],
      [-0.145, 0.032, -0.014, 0.0056, 0.46, 0.55],
      [-0.205, 0.024, -0.032, 0.005, 0.44, 0.48],
      [-0.252, 0.006, -0.036, 0.0036, 0.48, 0.4],
      [-0.286, -0.018, -0.018, 0.0002, 0.5, 0.1]
    ],
    s.blade
  )
  // Glowing molten fuller ridge along the spine curve
  for (const side of [-1, 1]) {
    const bar1 = addPad(g, side * 0.005, 0.022, -0.115, 0.0016, 0.004, 0.082, s.accent, 0.0006)
    bar1.rotation.x = 0.14
    const bar2 = addPad(g, side * 0.0048, 0.018, -0.185, 0.0016, 0.004, 0.072, s.accent, 0.0006)
    bar2.rotation.x = -0.22
  }
  // Scorched bronze bolster + armored knuckle-bow handguard!
  addPad(g, 0, 0.003, -0.042, 0.025, 0.048, 0.012, s.guard, 0.0025)
  const knuckleBow = [
    [-0.042, -0.02],
    [-0.034, -0.048],
    [0.056, -0.048],
    [0.078, -0.018],
    [0.068, -0.014],
    [0.05, -0.039],
    [-0.026, -0.039],
    [-0.033, -0.018]
  ]
  extrudeProfile(g, knuckleBow, 0.013, s.guard, 0.002)

  // Rugged contoured volcanic grip with ember-bronze rivets
  addPad(g, 0, 0, 0.022, 0.023, 0.033, 0.118, s.handle, 0.007)
  for (const z of [-0.012, 0.022, 0.056]) {
    rod(g, [-0.013, 0, z], [0.013, 0, z], 0.0038, s.accent, 10)
  }
  addPad(g, 0, -0.004, 0.084, 0.026, 0.042, 0.016, s.guard, 0.003)
}

// 9. Stiletto · Emerald Viper (slim Italian switchblade + gold S-guard + firing button)
function buildStiletto(g, s) {
  // Ultra-slim symmetrical needle-sharp dagger blade
  sculptBlade(
    g,
    [
      [-0.042, 0.0105, -0.0105, 0.0036, 0.5, 0.15],
      [-0.125, 0.0095, -0.0095, 0.0034, 0.5, 0.12],
      [-0.215, 0.007, -0.007, 0.0026, 0.5, 0.1],
      [-0.278, 0.0, 0.0, 0.0002, 0.5, 0.04]
    ],
    s.blade
  )
  // Gleaming S-curved Italian switchblade filigree crossguard bolsters!
  const sGuard = [
    [-0.046, 0.035],
    [-0.035, 0.036],
    [-0.032, 0.014],
    [-0.032, -0.014],
    [-0.045, -0.036],
    [-0.054, -0.032],
    [-0.043, -0.012],
    [-0.043, 0.012]
  ]
  extrudeProfile(g, sGuard, 0.015, s.guard, 0.0022)
  // Slim tapered switchblade handle with emerald-veined scales & brass liners
  addPad(g, 0, 0, 0.032, 0.014, 0.022, 0.144, s.guard, 0.003)
  for (const side of [-1, 1]) {
    addPad(g, side * 0.0068, 0, 0.032, 0.0045, 0.0195, 0.122, s.handle, 0.002)
  }
  // Iconic circular brass firing push-button + slide safety switch!
  rod(g, [-0.0112, 0.002, -0.008], [0.0112, 0.002, -0.008], 0.0048, s.guard, 14)
  addPad(g, -0.0105, -0.002, 0.024, 0.003, 0.0055, 0.014, s.accent, 0.0008)
  // Decorative gold pins & rear pommel bolster
  for (const z of [0.052, 0.082]) {
    rod(g, [-0.01, 0, z], [0.01, 0, z], 0.0022, s.guard, 10)
  }
  addPad(g, 0, 0, 0.106, 0.016, 0.023, 0.018, s.guard, 0.004)
}

// 10. SOVEREIGN · VOID RELIC (Admin Special — ceremonial relic blade, crescent guard & levitating void crystal)
function buildSovereignVoid(g, s) {
  // Sweeping leaf-profile double-edged relic blade with gilded bevel spine
  sculptBlade(
    g,
    [
      [-0.044, 0.017, -0.017, 0.0048, 0.5, 0.22],
      [-0.095, 0.024, -0.024, 0.0052, 0.5, 0.26],
      [-0.165, 0.022, -0.022, 0.0046, 0.5, 0.22],
      [-0.235, 0.014, -0.014, 0.0034, 0.5, 0.16],
      [-0.292, 0.0, 0.0, 0.0003, 0.5, 0.04]
    ],
    s.blade
  )
  // Twin burnished gold filigree edge ribs along the lower ricasso
  for (const side of [-1, 1]) {
    addPad(g, side * 0.0046, 0, -0.115, 0.0022, 0.007, 0.125, s.edge, 0.0008)
  }
  // Ornate crescent-winged 24k gold crossguard cradling the void core
  const crescentGuard = [
    [-0.068, 0.046],
    [-0.046, 0.042],
    [-0.032, 0.019],
    [-0.032, -0.019],
    [-0.046, -0.042],
    [-0.068, -0.046],
    [-0.056, -0.026],
    [-0.046, -0.014],
    [-0.046, 0.014],
    [-0.056, 0.026]
  ]
  extrudeProfile(g, crescentGuard, 0.016, s.guard, 0.0024)
  // Floating glowing Astral Void Core crystal mounted inside the crossguard chamber!
  const core = group(g, 0, 0, -0.056)
  core.name = 'VoidCore'
  const crystalGeo = new T.OctahedronGeometry(0.0125, 0)
  const crystal = new T.Mesh(crystalGeo, s.accent)
  crystal.scale.set(0.75, 0.95, 1.35)
  core.add(crystal)
  const haloGeo = new T.TorusGeometry(0.0165, 0.0018, 8, 24)
  const halo = new T.Mesh(haloGeo, s.guard)
  halo.rotation.y = Math.PI / 2
  core.add(halo)

  // Sculpted ceremonial obsidian grip with inlaid gold crown collars & astral accent rings
  addPad(g, 0, 0, 0.028, 0.0165, 0.024, 0.132, s.handle, 0.004)
  for (const z of [-0.024, 0.006, 0.036, 0.066]) {
    addPad(g, 0, 0, z, 0.0185, 0.026, 0.007, s.guard, 0.0015)
    addPad(g, 0, 0, z + 0.011, 0.0176, 0.0248, 0.004, s.accent, 0.001)
  }
  // Sovereign spiked crown pommel with glowing relic jewel
  addPad(g, 0, 0, 0.102, 0.018, 0.026, 0.024, s.guard, 0.004)
  const pommelGem = new T.Mesh(new T.OctahedronGeometry(0.009, 0), s.accent)
  pommelGem.position.set(0, 0, 0.118)
  pommelGem.scale.set(0.8, 0.8, 1.3)
  g.add(pommelGem)
}

const KNIFE_BUILDERS = {
  tactical: buildTacticalKnife,
  karambit_fade: buildKarambit,
  butterfly_doppler: buildButterflyKnife,
  m9_crimson: buildM9Bayonet,
  kunai_neon: buildCyberKunai,
  tanto_damascus: buildTanto,
  skeleton_glacier: buildSkeletonKnife,
  kukri_magma: buildKukri,
  stiletto_emerald: buildStiletto,
  sovereign_void: buildSovereignVoid
}

// Bespoke articulated Karambit reverse-grip right hand:
// - Closed gloved fist tightly encloses the entire curved handle from all sides (palm + under-cup + wrapped fingers)
// - Index finger threads snugly DEAD-CENTER through the open retention ring at (0, 0, 0) along X
// - Thumb (KnifeThumb) seals over the ring collar & index knuckle, lifting cleanly during finger spins
// - Lower 3 fingers (KnifeLowerFingers) wrap seamlessly shoulder-to-shoulder around the handle and open clear on spin
function addKarambitRightHand(root, m) {
  const rHand = group(root, 0, 0, 0)
  rHand.name = 'KnifeRightHand'

  // Tactical palm & under-palm heel cup seated FLUSH against the handle spine (zero floating gap!)
  // Shifts smoothly outward (+X) only during finger spins so the blade orbits with full clearance.
  const palm = group(rHand, 0, 0, 0)
  palm.name = 'KnifePalm'
  const palmCore = ball(palm, 0.024, -0.036, -0.046, 0.046, 0.06, 0.116, m.glove)
  palmCore.rotation.x = -0.38
  // Under-palm cup hugging the curved bottom spine of the handle so the handle sits deeply INSIDE the hand
  const palmCup = ball(palm, 0.006, -0.056, -0.058, 0.038, 0.032, 0.098, m.glove)
  palmCup.rotation.x = -0.38
  const backArmor = ball(palm, 0.043, -0.032, -0.048, 0.018, 0.05, 0.094, m.leather)
  backArmor.rotation.x = -0.38
  // Seamless index-knuckle shoulder & wrist heel bridge into forearm
  ball(palm, 0.024, -0.008, -0.004, 0.028, 0.028, 0.032, m.glove)
  const wristBridge = ball(palm, 0.028, -0.036, 0.02, 0.052, 0.056, 0.062, m.glove)
  wristBridge.rotation.x = 0.2

  // INDEX FINGER threaded snugly straight through the Karambit ring hole at (0, 0, 0) along X!
  const indexFinger = group(rHand, 0, 0, 0)
  indexFinger.name = 'KnifeIndexFinger'
  ball(indexFinger, 0.023, -0.002, 0.0, 0.024, 0.024, 0.025, m.leather)
  rod(indexFinger, [0.023, -0.002, 0.0], [0.007, 0.0, 0.0], 0.0104, m.glove, 14)
  rod(indexFinger, [0.007, 0.0, 0.0], [-0.016, 0.0, -0.001], 0.0101, m.glove, 14)
  ball(indexFinger, -0.016, 0.0, -0.001, 0.02, 0.02, 0.021, m.leather)
  // Distal phalanx curling snugly down and back into the closed fist on the camera-facing -X side
  rod(indexFinger, [-0.016, 0.0, -0.001], [-0.021, -0.017, -0.013], 0.0094, m.glove, 12)
  ball(indexFinger, -0.021, -0.018, -0.014, 0.0185, 0.0185, 0.019, m.leather)
  rod(indexFinger, [-0.021, -0.018, -0.014], [-0.01, -0.028, -0.021], 0.0086, m.glove, 10)

  // THUMB pivoted at upper-inner palm base: arches cleanly OVER the upper rim of the ring (never blocking the hole!)
  // and braces firmly onto the front-left ring collar & curled index finger!
  const thumb = group(rHand, 0.022, 0.006, 0.018)
  thumb.name = 'KnifeThumb'
  ball(thumb, 0.006, -0.014, -0.002, 0.032, 0.03, 0.038, m.glove)
  rod(thumb, [0.004, -0.002, 0.002], [-0.012, 0.022, -0.012], 0.0106, m.glove, 12)
  ball(thumb, -0.012, 0.022, -0.012, 0.021, 0.02, 0.021, m.leather)
  rod(thumb, [-0.012, 0.022, -0.012], [-0.038, 0.014, -0.036], 0.0098, m.glove, 12)
  ball(thumb, -0.039, 0.013, -0.037, 0.019, 0.0185, 0.02, m.leather)

  // LOWER 3 FINGERS (middle, ring, pinky): thick shoulder-to-shoulder gloved fingers wrapping a full C-curl
  // over the grooves, down the -X handle cheek, and curling underneath into the palm so the handle sits INSIDE the fist!
  const lowerFingers = group(rHand, 0.024, -0.024, -0.064)
  lowerFingers.name = 'KnifeLowerFingers'
  const fingerSpecs = [
    [0.015, 0.022, 1.03], // Middle finger -> Groove 1
    [0.005, -0.002, 0.98], // Ring finger   -> Groove 2
    [-0.005, -0.026, 0.9] // Pinky finger  -> Groove 3
  ]
  for (const [gy, gz, sc] of fingerSpecs) {
    // Knuckle joint merged cleanly with outer palm
    ball(lowerFingers, 0.002, gy - 0.006, gz + 0.004, 0.025 * sc, 0.024 * sc, 0.025 * sc, m.leather)
    // Proximal phalanx seated directly inside the sculpted finger groove on top (+Y) of the handle
    rod(
      lowerFingers,
      [0.002, gy - 0.006, gz + 0.004],
      [-0.031, gy + 0.006, gz - 0.002],
      0.0114 * sc,
      m.glove,
      12
    )
    ball(lowerFingers, -0.032, gy + 0.005, gz - 0.002, 0.022 * sc, 0.022 * sc, 0.023 * sc, m.leather)
    // Middle phalanx hugging flush down the camera-facing -X cheek of the handle
    rod(
      lowerFingers,
      [-0.032, gy + 0.005, gz - 0.002],
      [-0.039, gy - 0.015, gz + 0.002],
      0.0106 * sc,
      m.glove,
      12
    )
    ball(lowerFingers, -0.039, gy - 0.016, gz + 0.002, 0.02 * sc, 0.02 * sc, 0.021 * sc, m.leather)
    // Distal fingertip curling underneath (-Y) the handle right back into the palm cup!
    rod(
      lowerFingers,
      [-0.039, gy - 0.016, gz + 0.002],
      [-0.022, gy - 0.025, gz + 0.005],
      0.0094 * sc,
      m.glove,
      10
    )
    ball(lowerFingers, -0.021, gy - 0.025, gz + 0.005, 0.018 * sc, 0.0175 * sc, 0.019 * sc, m.leather)
  }

  // Right tactical forearm sleeve extending seamlessly from wrist bridge off bottom-right of screen
  const rArm = group(rHand, 0.056, -0.064, 0.132)
  rArm.rotation.set(0.24, 0.22, -0.18)
  addPart(rArm, new T.CylinderGeometry(0.038, 0.048, 0.3, 14), m.sleeve, 0, 0, 0).rotation.x = Math.PI / 2
  addPart(rArm, new T.CylinderGeometry(0.039, 0.041, 0.038, 14), m.leather, 0, 0, -0.125).rotation.x =
    Math.PI / 2
  addPad(rArm, 0.036, 0, -0.121, 0.008, 0.022, 0.022, m.rubber, 0.002)
}

// First-person tactical gloved hands tailored to the knife's grip style (standard / reverse / butterfly / kunai)
function addKnifeHands(root, gripStyle) {
  const m = weaponFinishes()

  if (gripStyle === 'reverse') {
    addKarambitRightHand(root, m)
  } else {
    // Right weapon-holding gloved hand wrapped securely around the handle
    const rHand = group(root, 0.014, -0.018, 0.026)
    rHand.name = 'KnifeRightHand'
    if (gripStyle === 'kunai') {
      rHand.position.set(0.015, -0.014, 0.026)
      rHand.rotation.set(0.18, -0.18, 0.2)
    } else {
      rHand.rotation.set(0.16, -0.14, 0.22)
    }
    ball(rHand, 0.008, 0.0, 0.012, 0.058, 0.082, 0.076, m.glove)
    ball(rHand, 0.028, -0.002, 0.016, 0.032, 0.064, 0.056, m.leather)
    for (let i = 0; i < 4; i++) {
      const fz = -0.024 + i * 0.019
      ball(rHand, -0.014, -0.005, fz, 0.048, 0.024, 0.021, m.glove).rotation.z = 0.22
      ball(rHand, -0.03, 0.004, fz, 0.02, 0.02, 0.019, m.leather)
    }
    // Thumb braced along spine/bolster
    ball(rHand, -0.014, 0.028, -0.01, 0.024, 0.024, 0.064, m.glove).rotation.y = 0.36
    // Right tactical forearm sleeve extending naturally off bottom-right of screen
    const rArm = group(rHand, 0.028, -0.045, 0.145)
    rArm.rotation.set(0.38, 0.22, -0.18)
    addPart(rArm, new T.CylinderGeometry(0.038, 0.048, 0.29, 14), m.sleeve, 0, 0, 0).rotation.x = Math.PI / 2
    addPart(rArm, new T.CylinderGeometry(0.039, 0.041, 0.036, 14), m.leather, 0, 0, -0.125).rotation.x =
      Math.PI / 2
    addPad(rArm, 0.036, 0, -0.122, 0.008, 0.022, 0.022, m.rubber, 0.002)
  }

  // Left off-hand tactical balance guard (lower-left corner, dynamically animated during slashes & inspect!)
  const lHand = group(root, -0.34, -0.115, 0.055)
  lHand.name = 'KnifeLeftHand'
  lHand.rotation.set(0.24, 0.42, -0.32)
  ball(lHand, 0, 0, 0, 0.056, 0.076, 0.072, m.glove)
  ball(lHand, -0.02, 0, 0.008, 0.03, 0.06, 0.052, m.leather)
  for (let i = 0; i < 4; i++) {
    const fy = 0.024 - i * 0.015
    ball(lHand, 0.02, fy, -0.026 + i * 0.004, 0.044, 0.017, 0.024, m.glove).rotation.z = -0.2
  }
  ball(lHand, 0.016, 0.026, -0.014, 0.022, 0.022, 0.058, m.glove).rotation.y = -0.45
  const lArm = group(lHand, -0.046, -0.058, 0.155)
  lArm.rotation.set(0.36, -0.32, 0.24)
  addPart(lArm, new T.CylinderGeometry(0.038, 0.048, 0.3, 14), m.sleeve, 0, 0, 0).rotation.x = Math.PI / 2
  addPart(lArm, new T.CylinderGeometry(0.039, 0.041, 0.034, 14), m.leather, 0, 0, -0.128).rotation.x =
    Math.PI / 2
}

// Build or clone a 3D knife model (with optional first-person gloved hands).
export function knifeModel(parent, rawId = DEFAULT_KNIFE_ID, hands = false) {
  const id = sanitizeKnife(rawId)
  const key = `${id}-${hands ? 'view' : 'world'}`
  if (!knifePrototypeCache.has(key)) {
    const root = new T.Group()
    const info = knifeById(id)
    const skins = getKnifeSkinMaterials(id)
    const bladeGroup = group(root)
    bladeGroup.name = 'KnifeBladePivot'
    const builder = KNIFE_BUILDERS[id] || buildTacticalKnife

    if (hands) {
      if (info.gripStyle === 'reverse') {
        // Authentic reverse-grip Karambit orientation: flip concave claw upward-forward around
        // ring center (0, 0, 0) while keeping ring hole axis strictly aligned with the index finger X-axis!
        const orient = group(bladeGroup)
        orient.rotation.z = Math.PI
        builder(orient, skins)
        bladeGroup.rotation.set(-0.38, 0, 0)
      } else {
        builder(bladeGroup, skins)
        bladeGroup.rotation.set(0.14, 0.1, -0.18)
      }
      addKnifeHands(root, info.gripStyle)
    } else {
      builder(bladeGroup, skins)
      // Slightly scale up for clear 3rd-person world readability
      bladeGroup.scale.setScalar(1.22)
    }
    knifePrototypeCache.set(key, root)
  }
  const instance = knifePrototypeCache.get(key).clone()
  if (parent) parent.add(instance)
  return instance
}

// Per-knife studio framing tweaks so every silhouette fills the 3D turntable cleanly.
export function knifeStudioFraming(rawId) {
  const id = sanitizeKnife(rawId)
  if (id === 'karambit_fade') return { targetLen: 0.72, tiltZ: 0.12, yawOff: -0.1 }
  if (id === 'stiletto_emerald') return { targetLen: 0.92, tiltZ: -0.06, yawOff: -0.14 }
  if (id === 'kukri_magma') return { targetLen: 0.88, tiltZ: 0.05, yawOff: -0.14 }
  if (id === 'm9_crimson') return { targetLen: 0.9, tiltZ: -0.06, yawOff: -0.14 }
  if (id === 'kunai_neon') return { targetLen: 0.86, tiltZ: -0.05, yawOff: -0.12 }
  if (id === 'sovereign_void') return { targetLen: 0.9, tiltZ: -0.04, yawOff: -0.14 }
  return { targetLen: 0.84, tiltZ: -0.07, yawOff: -0.14 }
}

export { KNIVES }
