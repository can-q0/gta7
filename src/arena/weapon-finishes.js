import * as T from 'three'

let palette

// Procedural 3-channel PBR material generator (Albedo + Sobel Tangent Normal + Roughness Map).
// Runs once at startup & caches across all 9 weapons, 1st-person hands, and 3rd-person operators.
function surfacePBR(kind, random) {
  const size = 384
  const height = new Float32Array(size * size)
  const albedoData = new Uint8ClampedArray(size * size * 4)
  const roughData = new Uint8Array(size * size * 4)
  const normalData = new Uint8Array(size * size * 4)

  // Generate seamless procedural heightfield + albedo + physical roughness per material class
  for (let y = 0; y < size; y++) {
    const rowJitter = random() - 0.5
    for (let x = 0; x < size; x++) {
      const u = (x * Math.PI * 2) / size
      const v = (y * Math.PI * 2) / size
      const idx = y * size + x
      const p4 = idx * 4
      const grit = random() - 0.5
      let r, g, b, h, rough

      if (kind === 'walnut') {
        const grain = v + 0.14 * Math.sin(u + 0.75 * Math.sin(v)) + 0.045 * Math.sin(2 * u - 3 * v)
        const ring = 0.5 + 0.5 * Math.cos(grain * 20 + 1.35 * Math.sin(grain * 3))
        const pore = Math.pow(0.5 + 0.5 * Math.cos(grain * 86 + Math.sin(u * 3)), 7)
        const fibre = Math.pow(ring, 4.5) * 26 + pore * 12
        const shade = 13 * Math.sin(grain * 3) - fibre + grit * 8
        r = 132 + shade * 1.26
        g = 82 + shade
        b = 45 + shade * 0.68
        h = 0.62 - pore * 0.42 - Math.pow(ring, 5) * 0.18 + grit * 0.06
        rough = 0.78 + pore * 0.36 + grit * 0.08
      } else if (kind === 'polymer') {
        const stipple =
          Math.sin(u * 26 + Math.cos(v * 24)) * 0.35 +
          Math.cos(v * 34 - Math.sin(u * 30)) * 0.35
        const val = 214 + grit * 15 + stipple * 6 + 2.4 * Math.sin(u * 3 + Math.cos(v * 2))
        r = g = b = val
        h = 0.5 + stipple * 0.22 + grit * 0.28
        rough = 0.90 + grit * 0.14 - stipple * 0.08
      } else if (kind === 'fabric') {
        // Woven ripstop tactical grid + fine warp/weft thread relief
        const ripX = x % 24 === 0 || x % 24 === 1 ? 1 : 0
        const ripY = y % 24 === 0 || y % 24 === 1 ? 1 : 0
        const rip = Math.max(ripX, ripY)
        const weave = ((x >> 1) + (y >> 1)) % 2 ? Math.cos(u * 96) : Math.cos(v * 96)
        const val = 186 + weave * 26 + rip * 18 + grit * 22
        r = g = b = val
        h = 0.48 + weave * 0.26 + rip * 0.28 + grit * 0.12
        rough = 0.94 - rip * 0.12 + grit * 0.10
      } else if (kind === 'grip') {
        // Deep crisp tactical diamond knurling with beveled pyramid peaks
        const period = 16
        const a = Math.abs(((x + y) % period) - period * 0.5) / (period * 0.5)
        const d = Math.abs(((x - y + size * 4) % period) - period * 0.5) / (period * 0.5)
        const pyramid = Math.max(0, 1 - Math.max(a, d))
        const val = 138 + pyramid * 92 + grit * 18
        r = g = b = val
        h = pyramid * 0.88 + grit * 0.08
        rough = 1.08 - pyramid * 0.34 + grit * 0.08
      } else {
        // Brushed & CNC-machined parkerized gunmetal with directional satin milling sheen
        const brush =
          Math.sin(v * 48 + Math.sin(u * 2) * 0.3) * 5.5 +
          Math.sin(v * 112) * 3.0 +
          rowJitter * 14
        const patina = 8 * Math.sin(u + v * 2) + 7 * Math.sin(u * 3 - v)
        const val = 204 + patina + brush + grit * 14
        r = g = b = val
        h = 0.5 + (brush / 48) + grit * 0.12
        rough = 0.88 - (brush / 110) + grit * 0.12
      }

      height[idx] = h
      albedoData[p4] = Math.max(0, Math.min(255, Math.round(r)))
      albedoData[p4 + 1] = Math.max(0, Math.min(255, Math.round(g)))
      albedoData[p4 + 2] = Math.max(0, Math.min(255, Math.round(b)))
      albedoData[p4 + 3] = 255

      const rv = Math.max(40, Math.min(255, Math.round(rough * 220)))
      roughData[p4] = roughData[p4 + 1] = roughData[p4 + 2] = rv
      roughData[p4 + 3] = 255
    }
  }

  // Subtle fine directional wear scratches on metal & walnut (baked onto both albedo & heightfield!)
  if (kind === 'metal' || kind === 'walnut') {
    const scratchCount = kind === 'metal' ? 280 : 360
    for (let s = 0; s < scratchCount; s++) {
      let sx = random() * size
      let sy = random() * size
      const len = 4 + random() * (kind === 'metal' ? 46 : 16)
      const angle = (random() - 0.5) * (kind === 'metal' ? 0.14 : 0.32)
      const dx = Math.cos(angle)
      const dy = Math.sin(angle)
      const bright = kind === 'metal' && s % 4 !== 0
      const steps = Math.ceil(len)
      for (let k = 0; k < steps; k++) {
        const px = ((Math.floor(sx + dx * k) % size) + size) % size
        const py = ((Math.floor(sy + dy * k) % size) + size) % size
        const idx = py * size + px
        const p4 = idx * 4
        if (bright) {
          albedoData[p4] = Math.min(255, albedoData[p4] + 24)
          albedoData[p4 + 1] = Math.min(255, albedoData[p4 + 1] + 24)
          albedoData[p4 + 2] = Math.min(255, albedoData[p4 + 2] + 22)
          roughData[p4] = roughData[p4 + 1] = roughData[p4 + 2] = Math.max(45, roughData[p4] - 52)
          height[idx] -= 0.08
        } else {
          albedoData[p4] = Math.max(0, albedoData[p4] - 18)
          albedoData[p4 + 1] = Math.max(0, albedoData[p4 + 1] - 16)
          albedoData[p4 + 2] = Math.max(0, albedoData[p4 + 2] - 15)
          height[idx] -= 0.12
        }
      }
    }
  }

  // Convert heightfield into crisp seamless Sobel tangent-space Normal Map!
  const strength =
    kind === 'grip' ? 3.2 : kind === 'fabric' ? 2.2 : kind === 'walnut' ? 1.8 : kind === 'polymer' ? 1.4 : 1.5
  for (let y = 0; y < size; y++) {
    const ym1 = ((y === 0 ? size - 1 : y - 1)) * size
    const y0 = y * size
    const yp1 = ((y === size - 1 ? 0 : y + 1)) * size
    for (let x = 0; x < size; x++) {
      const xm1 = x === 0 ? size - 1 : x - 1
      const xp1 = x === size - 1 ? 0 : x + 1
      const tl = height[ym1 + xm1]
      const t = height[ym1 + x]
      const tr = height[ym1 + xp1]
      const l = height[y0 + xm1]
      const r = height[y0 + xp1]
      const bl = height[yp1 + xm1]
      const b = height[yp1 + x]
      const br = height[yp1 + xp1]
      const gx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength
      const gy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength
      const invLen = 1 / Math.sqrt(gx * gx + gy * gy + 1.0)
      const p4 = (y0 + x) * 4
      normalData[p4] = (-gx * invLen * 0.5 + 0.5) * 255 + 0.5
      normalData[p4 + 1] = (-gy * invLen * 0.5 + 0.5) * 255 + 0.5
      normalData[p4 + 2] = (invLen * 0.5 + 0.5) * 255 + 0.5
      normalData[p4 + 3] = 255
    }
  }

  const makeTex = (raw, isColor) => {
    const tex = new T.DataTexture(raw, size, size, T.RGBAFormat)
    tex.colorSpace = isColor ? T.SRGBColorSpace : T.NoColorSpace
    tex.wrapS = tex.wrapT = T.RepeatWrapping
    tex.minFilter = T.LinearMipmapLinearFilter
    tex.magFilter = T.LinearFilter
    tex.generateMipmaps = true
    tex.anisotropy = 8
    tex.needsUpdate = true
    return tex
  }

  return {
    map: makeTex(albedoData, true),
    normalMap: makeTex(normalData, false),
    roughnessMap: makeTex(roughData, false)
  }
}

// Fallback HDR reflection environment if called before ArenaView binds the active map's PMREM.
function dockReflections() {
  const w = 128,
    h = 64,
    data = new Float32Array(w * h * 4)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const latitude = (y / h - 0.5) * Math.PI,
        longitude = (x / w) * Math.PI * 2
      const sky = Math.max(0, Math.sin(latitude))
      const horizon = Math.exp(-Math.pow((latitude - 0.11) / 0.12, 2))
      const sun =
        5.5 * Math.exp(-Math.pow((longitude - 4.5) / 0.28, 2) - Math.pow((latitude - 0.38) / 0.24, 2))
      const strip = Math.exp(
        -Math.pow((longitude - 1.3) / 0.45, 2) - Math.pow((latitude - 0.5) / 0.60, 2)
      )
      data.set(
        [
          0.11 + 0.55 * sky + 0.42 * horizon + sun + 0.85 * strip,
          0.1 + 0.7 * sky + 0.34 * horizon + 0.78 * sun + strip,
          0.09 + 0.95 * sky + 0.26 * horizon + 0.52 * sun + 1.35 * strip,
          1
        ],
        4 * (y * w + x)
      )
    }
  const env = new T.DataTexture(data, w, h, T.RGBAFormat, T.FloatType)
  env.mapping = T.EquirectangularReflectionMapping
  env.needsUpdate = true
  return env
}

function opticGlass() {
  if (typeof document === 'undefined') {
    return new T.MeshBasicMaterial({ color: 0x409ea2, transparent: true, opacity: 0.25, depthWrite: false })
  }
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')
  // Multi-layer anti-reflective optical lens coating (emerald-teal center + deep sapphire-magenta edge)
  const coating = ctx.createRadialGradient(54, 52, 4, 64, 64, 64)
  coating.addColorStop(0, 'rgba(138,224,212,.05)')
  coating.addColorStop(0.62, 'rgba(64,158,162,.12)')
  coating.addColorStop(0.86, 'rgba(54,116,158,.36)')
  coating.addColorStop(1, 'rgba(32,58,108,.60)')
  ctx.fillStyle = coating
  ctx.fillRect(0, 0, 128, 128)
  const sheen = ctx.createLinearGradient(10, 10, 118, 118)
  sheen.addColorStop(0, 'rgba(255,244,218,0)')
  sheen.addColorStop(0.42, 'rgba(255,246,222,.14)')
  sheen.addColorStop(0.52, 'rgba(130,235,226,.12)')
  sheen.addColorStop(0.62, 'rgba(182,148,255,.07)')
  sheen.addColorStop(1, 'rgba(255,244,218,0)')
  ctx.fillStyle = sheen
  ctx.fillRect(0, 0, 128, 128)
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  return new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false })
}

let sharedEnv = null
export function setWeaponEnvMap(envMap) {
  sharedEnv = envMap
  if (!palette || !envMap) return
  for (const mat of Object.values(palette)) {
    if (mat?.isMeshStandardMaterial) {
      mat.envMap = envMap
      mat.needsUpdate = true
    }
  }
}

const SURFACE_SEEDS = {
  metal: 23981,
  walnut: 31991,
  grip: 48271,
  fabric: 61543,
  polymer: 79117
}
const cachedPbrSets = {}

export function prewarmWeaponSurface(kind) {
  if (!SURFACE_SEEDS[kind]) return null
  if (!cachedPbrSets[kind]) {
    let seed = SURFACE_SEEDS[kind]
    const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
    cachedPbrSets[kind] = surfacePBR(kind, random)
  }
  return cachedPbrSets[kind]
}

export function weaponFinishes() {
  if (palette) return palette
  const envMap = sharedEnv || dockReflections()
  const pbrSets = Object.fromEntries(
    ['metal', 'walnut', 'grip', 'fabric', 'polymer'].map((k) => [k, prewarmWeaponSurface(k)])
  )
  function finish(color, metalness, roughness, grain, scale) {
    const set = pbrSets[grain]
    const nScale =
      grain === 'grip' ? 0.65 : grain === 'fabric' ? 0.48 : grain === 'walnut' ? 0.36 : grain === 'metal' ? 0.28 : 0.24
    const mat = new T.MeshStandardMaterial({
      color,
      metalness,
      roughness,
      envMap,
      envMapIntensity: metalness > 0.5 ? 1.48 : 0.88,
      ...(set
        ? {
            map: set.map,
            normalMap: set.normalMap,
            normalScale: new T.Vector2(nScale, nScale),
            roughnessMap: set.roughnessMap
          }
        : {})
    })
    mat.userData.tileSize = scale
    return mat
  }
  palette = {
    lens: opticGlass(),
    redDot: new T.MeshBasicMaterial({ color: new T.Color('#ff5540').multiplyScalar(2.15) }),
    sand: finish('#c29a6b', 0.44, 0.43, 'metal', 0.25),
    olive: finish('#78845e', 0.40, 0.47, 'metal', 0.25),
    chalk: finish('#c6c6b4', 0.08, 0.48, 'polymer', 0.17),
    petrol: finish('#447377', 0.08, 0.42, 'polymer', 0.15),
    amber: finish('#a76e31', 0.30, 0.28, 'metal', 0.14),
    bronze: finish('#b99560', 0.76, 0.28, 'metal', 0.13),
    nickel: finish('#c4ccd2', 0.86, 0.20, 'metal', 0.19),
    cherry: finish('#f1b494', 0.05, 0.28, 'walnut', 0.31),
    canvas: finish('#ab9a74', 0.01, 0.88, 'fabric', 0.095),
    blue: finish('#4d5458', 0.88, 0.27, 'metal', 0.22),
    satin: finish('#6d7478', 0.86, 0.22, 'metal', 0.22),
    edge: finish('#8f928e', 0.90, 0.24, 'metal', 0.22),
    dark: finish('#2a2e30', 0.70, 0.36, 'metal', 0.22),
    wood: finish('#ffffff', 0.04, 0.34, 'walnut', 0.42),
    rubber: finish('#323432', 0.03, 0.78, 'grip', 0.1),
    grip: finish('#3d3e38', 0.04, 0.64, 'grip', 0.085),
    glove: finish('#4e4b40', 0.01, 0.76, 'fabric', 0.1),
    leather: finish('#38352e', 0.03, 0.50, 'grip', 0.14),
    sleeve: finish('#5b5c4e', 0.01, 0.86, 'fabric', 0.12),
    white: finish('#e5dfc6', 0.06, 0.44),
    recess: finish('#181a1c', 0.14, 0.82)
  }
  return palette
}

const RANK_FINISH_SWATCHES = {
  steel: { blue: '#555b5e', satin: '#6f7578', edge: '#8b8c87', amber: '#a76e31', bronze: '#b99560', redDot: '#fa4c38' },
  silver: { blue: '#97a7b0', satin: '#bccbd2', edge: '#dce8ee', amber: '#cfdbe0', bronze: '#e4eef2', redDot: '#74e8ff' },
  gold: { blue: '#99742c', satin: '#c89e45', edge: '#f5d276', amber: '#ffd978', bronze: '#ffe28f', redDot: '#ffdf6b' },
  platinum: { blue: '#458e8b', satin: '#6ac4bf', edge: '#a8f2ea', amber: '#7ee6dc', bronze: '#bdfaf3', redDot: '#68fff0' },
  diamond: { blue: '#3b67b5', satin: '#5c8ee0', edge: '#a2c9ff', amber: '#7db4ff', bronze: '#bddaff', redDot: '#8cc4ff' },
  apex: { blue: '#33242b', satin: '#4c2b3a', edge: '#ff7096', amber: '#ff6f94', bronze: '#ff9bb5', redDot: '#ff5d88' }
}

export function applyRankFinish(finishId) {
  if (!palette) return
  const theme = RANK_FINISH_SWATCHES[finishId] || RANK_FINISH_SWATCHES.steel
  for (const [key, hex] of Object.entries(theme)) {
    if (palette[key]) palette[key].color.set(hex)
  }
}
