import * as T from 'three'

let palette

// These small tiles belong to the props. They repeat in model space, so a moving
// slide or a weapon carried by another player keeps the same surface detail.
function surfaceTile(kind, random) {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  const pixels = ctx.createImageData(size, size)
  for (let y = 0; y < size; y++) {
    const row = random()
    for (let x = 0; x < size; x++) {
      const u = (x * Math.PI * 2) / size,
        v = (y * Math.PI * 2) / size
      const i = (y * size + x) * 4
      let r, g, b
      const grit = random() - 0.5
      if (kind === 'walnut') {
        const grain = v + 0.13 * Math.sin(u + 0.75 * Math.sin(v)) + 0.04 * Math.sin(2 * u - 3 * v)
        const ring = 0.5 + 0.5 * Math.cos(grain * 18 + 1.3 * Math.sin(grain * 3))
        const fibre =
          Math.pow(ring, 5) * 24 +
          Math.pow(0.5 + 0.5 * Math.cos(grain * 81 + Math.sin(u * 2)), 6) * 9
        const shade = 12 * Math.sin(grain * 3) - fibre + grit * 9
        r = 128 + shade * 1.25
        g = 80 + shade
        b = 44 + shade * 0.7
      } else if (kind === 'polymer') {
        // Fine cast texture for broad surfaces; the grip inserts have a coarser weave.
        r = g = b = 213 + grit * 16 + 2.4 * Math.sin(u * 3 + Math.cos(v * 2))
      } else if (kind === 'fabric') {
        const weave = ((x >> 1) + (y >> 1)) % 2 ? Math.cos(u * 64) : Math.cos(v * 64)
        r = g = b = 187 + weave * 28 + grit * 26
      } else if (kind === 'grip') {
        const knurl = Math.abs(((x + y) % 12) - 6) + Math.abs(((x - y + size * 3) % 12) - 6)
        r = g = b = 148 + knurl * 6 + grit * 23
      } else {
        r = g = b = 202 + 8 * Math.sin(u + v * 2) + 7 * Math.sin(u * 3 - v) + 14 * row + grit * 18
      }
      pixels.data.set([r, g, b, 255], i)
    }
  }
  ctx.putImageData(pixels, 0, 0)
  if (kind === 'metal' || kind === 'walnut') {
    for (let i = 0; i < (kind === 'metal' ? 270 : 480); i++) {
      const x = random() * size,
        y = random() * size
      ctx.strokeStyle =
        kind === 'walnut'
          ? 'rgba(49,27,15,.20)'
          : i % 4
            ? 'rgba(255,255,245,.58)'
            : 'rgba(44,50,47,.48)'
      ctx.lineWidth = 0.35 + random() * 0.4
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + 2 + random() * (kind === 'metal' ? 36 : 10), y + (random() - 0.5) * 3)
      ctx.stroke()
    }
  }
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.anisotropy = 4
  return map
}

// A cool sky, dark quay and warm horizon give curved metal readable reflections
// even in the separately rendered first-person scene.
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
        4 * Math.exp(-Math.pow((longitude - 4.5) / 0.33, 2) - Math.pow((latitude - 0.38) / 0.28, 2))
      const strip = Math.exp(
        -Math.pow((longitude - 1.3) / 0.48, 2) - Math.pow((latitude - 0.5) / 0.65, 2)
      )
      data.set(
        [
          0.11 + 0.55 * sky + 0.39 * horizon + sun + 0.8 * strip,
          0.1 + 0.7 * sky + 0.32 * horizon + 0.74 * sun + strip,
          0.09 + 0.92 * sky + 0.26 * horizon + 0.5 * sun + 1.3 * strip,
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
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')
  const coating = ctx.createRadialGradient(54, 52, 4, 64, 64, 64)
  coating.addColorStop(0, 'rgba(130,210,198,.045)')
  coating.addColorStop(0.68, 'rgba(66,144,148,.10)')
  coating.addColorStop(0.9, 'rgba(42,126,138,.32)')
  coating.addColorStop(1, 'rgba(20,74,90,.54)')
  ctx.fillStyle = coating
  ctx.fillRect(0, 0, 128, 128)
  // Subtle diagonal lens sheen
  const sheen = ctx.createLinearGradient(12, 12, 116, 116)
  sheen.addColorStop(0, 'rgba(255,244,218,0)')
  sheen.addColorStop(0.45, 'rgba(255,244,218,.11)')
  sheen.addColorStop(0.55, 'rgba(140,224,220,.08)')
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

export function weaponFinishes() {
  if (palette) return palette
  let seed = 23981
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const envMap = sharedEnv || dockReflections()
  const tiles = Object.fromEntries(
    ['metal', 'walnut', 'grip', 'fabric', 'polymer'].map((k) => [k, surfaceTile(k, random)])
  )
  function finish(color, metalness, roughness, grain, scale) {
    const map = tiles[grain]
    const mat = new T.MeshStandardMaterial({
      color,
      metalness,
      roughness,
      envMap,
      envMapIntensity: metalness > 0.5 ? 1.22 : 0.78,
      ...(map
        ? {
            map,
            bumpMap: map,
            bumpScale: grain === 'fabric' ? 0.00055 : grain === 'grip' ? 0.00048 : 0.00028
          }
        : {})
    })
    mat.userData.tileSize = scale
    return mat
  }
  palette = {
    lens: opticGlass(),
    redDot: new T.MeshBasicMaterial({ color: new T.Color('#ff5540').multiplyScalar(1.85) }),
    sand: finish('#c29a6b', 0.42, 0.45, 'metal', 0.25),
    olive: finish('#78845e', 0.38, 0.49, 'metal', 0.25),
    chalk: finish('#c6c6b4', 0.08, 0.5, 'polymer', 0.17),
    petrol: finish('#447377', 0.08, 0.44, 'polymer', 0.15),
    amber: finish('#a76e31', 0.28, 0.3, 'metal', 0.14),
    bronze: finish('#b99560', 0.72, 0.32, 'metal', 0.13),
    nickel: finish('#c4ccd2', 0.82, 0.24, 'metal', 0.19),
    cherry: finish('#f1b494', 0.05, 0.3, 'walnut', 0.31),
    canvas: finish('#ab9a74', 0.01, 0.88, 'fabric', 0.095),
    blue: finish('#4d5458', 0.86, 0.3, 'metal', 0.22),
    satin: finish('#6d7478', 0.84, 0.25, 'metal', 0.22),
    edge: finish('#8f928e', 0.88, 0.28, 'metal', 0.22),
    dark: finish('#2a2e30', 0.68, 0.4, 'metal', 0.22),
    wood: finish('#ffffff', 0.04, 0.36, 'walnut', 0.42),
    rubber: finish('#323432', 0.03, 0.8, 'grip', 0.1),
    grip: finish('#3d3e38', 0.04, 0.66, 'grip', 0.085),
    glove: finish('#4e4b40', 0.01, 0.76, 'fabric', 0.1),
    leather: finish('#38352e', 0.03, 0.52, 'grip', 0.14),
    sleeve: finish('#5b5c4e', 0.01, 0.86, 'fabric', 0.12),
    white: finish('#e5dfc6', 0.06, 0.46),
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
