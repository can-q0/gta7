// High-resolution procedural architectural PBR surfaces (512x512 seamless DataTextures)
// and close-up physically-lit bullet impact decal maps (256x256 Albedo + Sobel Normal + Roughness).
// Zero DOM dependency for core DataTextures (Node-safe & cached singletons -> zero runtime GC).
import * as T from 'three'

function hash2i(ix, iy, seed) {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041)
  n = (n ^ (n >>> 13)) >>> 0
  n = Math.imul(n, 1274126177) >>> 0
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

function makeNoiseGrid(freq, seed) {
  const g = new Float32Array(freq * freq)
  for (let y = 0; y < freq; y++) {
    const off = y * freq
    for (let x = 0; x < freq; x++) {
      g[off + x] = hash2i(x, y, seed)
    }
  }
  return g
}

// Fast tileable 2D value noise evaluated row-by-row from precomputed lattice tables (~5x faster than per-pixel hashing)
function fillPeriodicNoise(out, size, freq, seed, weight, add = false) {
  const grid = makeNoiseGrid(freq, seed)
  const step = freq / size
  const x0Arr = new Int32Array(size)
  const x1Arr = new Int32Array(size)
  const sxArr = new Float32Array(size)
  for (let x = 0; x < size; x++) {
    const gx = x * step
    const ix = gx | 0
    const fx = gx - ix
    x0Arr[x] = ix % freq
    x1Arr[x] = (ix + 1) % freq
    sxArr[x] = fx * fx * (3 - 2 * fx)
  }
  for (let y = 0; y < size; y++) {
    const gy = y * step
    const iy = gy | 0
    const fy = gy - iy
    const sy = fy * fy * (3 - 2 * fy)
    const r0 = (iy % freq) * freq
    const r1 = ((iy + 1) % freq) * freq
    const rowOff = y * size
    const invSy = 1 - sy
    for (let x = 0; x < size; x++) {
      const ix0 = x0Arr[x]
      const ix1 = x1Arr[x]
      const sx = sxArr[x]
      const n00 = grid[r0 + ix0]
      const n10 = grid[r0 + ix1]
      const n01 = grid[r1 + ix0]
      const n11 = grid[r1 + ix1]
      const v = ((n00 + (n10 - n00) * sx) * invSy + (n01 + (n11 - n01) * sx) * sy) * weight
      out[rowOff + x] = add ? out[rowOff + x] + v : v
    }
  }
}

function buildFbmBuffer(size, baseFreq, octaves, seed) {
  const buf = new Float32Array(size * size)
  let amp = 0.5
  let norm = 0
  let f = baseFreq
  for (let o = 0; o < octaves; o++) {
    norm += amp
    amp *= 0.5
  }
  amp = 0.5
  for (let o = 0; o < octaves; o++) {
    fillPeriodicNoise(buf, size, f, seed + o * 97, amp / norm, o > 0)
    amp *= 0.5
    f *= 2
  }
  return buf
}

function periodicNoise(u, v, freq, seed) {
  const x = u * freq
  const y = v * freq
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const sx = fx * fx * (3 - 2 * fx)
  const sy = fy * fy * (3 - 2 * fy)
  const x0 = ((ix % freq) + freq) % freq
  const y0 = ((iy % freq) + freq) % freq
  const x1 = (x0 + 1) % freq
  const y1 = (y0 + 1) % freq
  const n00 = hash2i(x0, y0, seed)
  const n10 = hash2i(x1, y0, seed)
  const n01 = hash2i(x0, y1, seed)
  const n11 = hash2i(x1, y1, seed)
  return (n00 + (n10 - n00) * sx) * (1 - sy) + (n01 + (n11 - n01) * sx) * sy
}

function periodicFbm(u, v, baseFreq, octaves, seed) {
  let sum = 0
  let amp = 0.5
  let norm = 0
  let f = baseFreq
  for (let o = 0; o < octaves; o++) {
    sum += periodicNoise(u, v, f, seed + o * 97) * amp
    norm += amp
    amp *= 0.5
    f *= 2
  }
  return sum / norm
}

function buildVoronoiGrid(cells, seed) {
  const n = cells * cells
  const px = new Float32Array(n)
  const py = new Float32Array(n)
  const tone = new Float32Array(n)
  for (let cy = 0; cy < cells; cy++) {
    for (let cx = 0; cx < cells; cx++) {
      const idx = cy * cells + cx
      px[idx] = 0.14 + hash2i(cx, cy, seed) * 0.72
      py[idx] = 0.14 + hash2i(cx, cy, seed + 53) * 0.72
      tone[idx] = hash2i(cx, cy, seed + 131)
    }
  }
  return { cells, px, py, tone }
}

function sampleVoronoiGrid(u, v, grid, out) {
  const cells = grid.cells
  const gx = u * cells
  const gy = v * cells
  const ix = Math.floor(gx)
  const iy = Math.floor(gy)
  let d1Sq = 99
  let d2Sq = 99
  let cellTone = 0.5
  const pxArr = grid.px
  const pyArr = grid.py
  const tArr = grid.tone
  for (let dy = -1; dy <= 1; dy++) {
    const cy = (((iy + dy) % cells) + cells) % cells
    const rowOff = cy * cells
    const by = iy + dy
    for (let dx = -1; dx <= 1; dx++) {
      const cx = (((ix + dx) % cells) + cells) % cells
      const gIdx = rowOff + cx
      const vx = gx - (ix + dx + pxArr[gIdx])
      const vy = gy - (by + pyArr[gIdx])
      const dSq = vx * vx + vy * vy
      if (dSq < d1Sq) {
        d2Sq = d1Sq
        d1Sq = dSq
        cellTone = tArr[gIdx]
      } else if (dSq < d2Sq) {
        d2Sq = dSq
      }
    }
  }
  out.edge = Math.sqrt(d2Sq) - Math.sqrt(d1Sq)
  out.tone = cellTone
}

function clamp01(x) {
  return x < 0 ? 0 : x > 1 ? 1 : x
}

function smoothstep(e0, e1, x) {
  const t = clamp01((x - e0) / (e1 - e0))
  return t * t * (3 - 2 * t)
}

function packHeightRoughToRGBA(size, height, rough, normalStrength, wrap = true) {
  const data = new Uint8Array(size * size * 4)
  const sampleH = (x, y) => {
    const sx = wrap ? ((x % size) + size) % size : Math.max(0, Math.min(size - 1, x))
    const sy = wrap ? ((y % size) + size) % size : Math.max(0, Math.min(size - 1, y))
    return height[sy * size + sx]
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x
      const tl = sampleH(x - 1, y - 1)
      const t = sampleH(x, y - 1)
      const tr = sampleH(x + 1, y - 1)
      const l = sampleH(x - 1, y)
      const r = sampleH(x + 1, y)
      const bl = sampleH(x - 1, y + 1)
      const b = sampleH(x, y + 1)
      const br = sampleH(x + 1, y + 1)
      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * normalStrength
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * normalStrength
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + 1)
      const nx = -dx * invLen
      const ny = -dy * invLen
      const o = idx * 4
      data[o] = Math.round(clamp01(height[idx]) * 255)
      data[o + 1] = Math.round(clamp01(nx * 0.5 + 0.5) * 255)
      data[o + 2] = Math.round(clamp01(ny * 0.5 + 0.5) * 255)
      data[o + 3] = Math.round(clamp01(rough[idx]) * 255)
    }
  }
  const tex = new T.DataTexture(data, size, size, T.RGBAFormat)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.anisotropy = 8
  tex.colorSpace = T.NoColorSpace
  tex.needsUpdate = true
  return tex
}

// Carve deterministic seamless hairline cracks into a periodic Float32 height buffer
function carvePeriodicCracks(size, height, rough, count, seed, depth, roughBoost) {
  let s = seed >>> 0
  const rand = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
  for (let c = 0; c < count; c++) {
    let x = rand() * size
    let y = rand() * size
    let ang = rand() * Math.PI * 2
    const steps = 95 + Math.floor(rand() * 140)
    for (let st = 0; st < steps; st++) {
      ang += (rand() - 0.5) * 0.42
      x += Math.cos(ang) * 1.15
      y += Math.sin(ang) * 1.15
      const fade = Math.sin((st / steps) * Math.PI)
      const w = st % 7 === 0 ? 1 : 0
      const px = ((Math.round(x) % size) + size) % size
      const py = ((Math.round(y) % size) + size) % size
      for (let oy = -w; oy <= w; oy++) {
        for (let ox = -w; ox <= w; ox++) {
          const sx = (px + ox + size) % size
          const sy = (py + oy + size) % size
          const fall = ox === 0 && oy === 0 ? 1 : 0.48
          const idx = sy * size + sx
          height[idx] = Math.max(0.04, height[idx] - depth * fade * fall)
          rough[idx] = Math.min(0.98, rough[idx] + roughBoost * fade * fall)
        }
      }
    }
  }
}

let cachedConcreteTex = null
let cachedMetalTex = null
let cachedPavingTex = null

// 1. Poured architectural concrete (512x512 seamless RGBA):
//    Aggregate pores, horizontal formwork seams, recessed tie-rod cone holes & micro-cracks.
export function worldConcreteTexture() {
  if (cachedConcreteTex) return cachedConcreteTex
  const size = 512
  const n = size * size
  const height = new Float32Array(n)
  const rough = new Float32Array(n)
  const macroBuf = buildFbmBuffer(size, 4, 3, 101)
  const midBuf = buildFbmBuffer(size, 16, 3, 211)
  const fineBuf = new Float32Array(n)
  fillPeriodicNoise(fineBuf, size, 64, 307, 0.65, false)
  fillPeriodicNoise(fineBuf, size, 128, 409, 0.35, true)
  const poreBuf = new Float32Array(n)
  fillPeriodicNoise(poreBuf, size, 96, 521, 1, false)
  const invSize = 1 / size
  for (let y = 0; y < size; y++) {
    const v = y * invSize
    const seamDist = Math.min(Math.abs(((v * 2) % 1) - 0.5), 0.5)
    const formSeam = 1 - smoothstep(0.004, 0.015, Math.abs(((v * 2 + 0.5) % 1) - 0.5))
    const boardGrain = Math.sin(v * Math.PI * 2 * 18) * 0.018
    const dv = (v % 0.5) - 0.25
    const dvSq = dv * dv
    const dripV = (v + 0.25) % 0.5
    const dripActive = dripV < 0.16
    const dripFactor = dripActive ? 1 - dripV / 0.16 : 0
    const rowOff = y * size
    const seamRough = formSeam * 0.16 + (0.5 - seamDist) * 0.04
    const seamHeight = boardGrain - formSeam * 0.19
    for (let x = 0; x < size; x++) {
      const u = x * invSize
      const idx = rowOff + x
      const macro = macroBuf[idx]
      const mid = midBuf[idx]
      const fine = fineBuf[idx]
      const poreRaw = poreBuf[idx]
      const pore = poreRaw < 0.09 ? (0.09 - poreRaw) * 4.4 : 0

      // Recessed formwork tie-rod cone holes centered cleanly inside each panel (0.25 & 0.75) with faint water stain
      const du = (u % 0.5) - 0.25
      const dSq = du * du + dvSq
      let tieDimple = 0
      if (dSq < 0.000484) {
        tieDimple = (1 - smoothstep(0.006, 0.021, Math.sqrt(dSq))) * 0.42
      }
      let tieDrip = 0
      if (dripActive) {
        const absDu = du < 0 ? -du : du
        if (absDu < 0.014) tieDrip = dripFactor * (1 - absDu / 0.014) * 0.07
      }

      const h =
        0.54 +
        (macro - 0.5) * 0.24 +
        (mid - 0.5) * 0.22 +
        (fine - 0.5) * 0.24 +
        seamHeight -
        pore -
        tieDimple -
        tieDrip * 0.35
      const r =
        0.74 +
        (0.5 - macro) * 0.2 +
        (0.5 - fine) * 0.16 +
        pore * 0.35 +
        seamRough +
        tieDimple * 0.25
      height[idx] = clamp01(h)
      rough[idx] = clamp01(r)
    }
  }
  carvePeriodicCracks(size, height, rough, 5, 7717, 0.26, 0.18)
  cachedConcreteTex = packHeightRoughToRGBA(size, height, rough, 2.5, true)
  return cachedConcreteTex
}

// 2. Riveted brushed industrial steel cladding (512x512 seamless RGBA):
//    Modular steel plates, recessed welded seams, perimeter rivets, anisotropic brushed grain & edge wear.
export function worldMetalTexture() {
  if (cachedMetalTex) return cachedMetalTex
  const size = 512
  const n = size * size
  const height = new Float32Array(n)
  const rough = new Float32Array(n)
  const microBuf = buildFbmBuffer(size, 8, 3, 811)
  const brushA = makeNoiseGrid(32, 701)
  const brushB = makeNoiseGrid(32, 739)
  const scratchGrid = makeNoiseGrid(48, 883)
  const cols = 4
  const rows = 2
  const invSize = 1 / size
  const plateTones = new Float32Array(cols * rows)
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      plateTones[r * cols + c] = (hash2i(c, r, 613) - 0.5) * 0.075
    }
  }
  const sampleAniso = (grid, freq, ux, vy) => {
    const gx = ux * freq
    const gy = vy * freq
    const ix = gx | 0
    const iy = gy | 0
    const fx = gx - ix
    const fy = gy - iy
    const sx = fx * fx * (3 - 2 * fx)
    const sy = fy * fy * (3 - 2 * fy)
    const x0 = ix % freq
    const x1 = (x0 + 1) % freq
    const y0 = (iy % freq) * freq
    const y1 = ((iy + 1) % freq) * freq
    const n00 = grid[y0 + x0]
    const n10 = grid[y0 + x1]
    const n01 = grid[y1 + x0]
    const n11 = grid[y1 + x1]
    return (n00 + (n10 - n00) * sx) * (1 - sy) + (n01 + (n11 - n01) * sx) * sy
  }
  for (let y = 0; y < size; y++) {
    const v = y * invSize
    const py = (v * rows) % 1
    const rowId = (v * rows) | 0
    const distY = py < 0.5 ? py : 1 - py
    const seamY = 1 - smoothstep(0.008, 0.022, distY)
    const bevelY = (1 - smoothstep(0.018, 0.045, distY)) * (1 - seamY)
    const ry = Math.min(Math.abs(py - 0.065), Math.abs(py - 0.935)) * (1 / rows)
    const ryMid = Math.abs(py - 0.5) * (1 / rows)
    const rySq = ry * ry
    const ryMidSq = ryMid * ryMid
    const rowStagger = (rowId & 1) * 0.5
    const rowOff = y * size
    const toneRowOff = rowId * cols
    for (let x = 0; x < size; x++) {
      const u = x * invSize
      const uCols = u * cols + rowStagger
      const px = uCols % 1
      const colId = (uCols | 0) % cols
      const distX = px < 0.5 ? px : 1 - px
      const seamX = 1 - smoothstep(0.012, 0.03, distX)
      const bevelX = (1 - smoothstep(0.026, 0.06, distX)) * (1 - seamX)
      const seam = seamX > seamY ? seamX : seamY
      const edgeWear = bevelX > bevelY ? bevelX : bevelY

      const plateTone = plateTones[toneRowOff + colId]
      const brush =
        sampleAniso(brushA, 32, u * 0.5, v * 4.0) * 0.55 +
        sampleAniso(brushB, 32, u * 0.5, v * 8.0) * 0.45
      const idx = rowOff + x
      const micro = microBuf[idx]

      let rivet = 0
      const rx = Math.min(Math.abs(px - 0.085), Math.abs(px - 0.915)) * (1 / cols)
      const rxSq = rx * rx
      const rDistSq = Math.min(rxSq + rySq, rxSq + ryMidSq)
      if (rDistSq < 0.000225) {
        const rDist = Math.sqrt(rDistSq)
        const dome = 1 - smoothstep(0.002, 0.011, rDist)
        const ring = smoothstep(0.008, 0.011, rDist) * (1 - smoothstep(0.011, 0.015, rDist))
        rivet = dome * 0.24 - ring * 0.14
      }

      const scratch = sampleAniso(scratchGrid, 48, u * 2, v * 0.5)
      const scratchMask = scratch > 0.87 ? (scratch - 0.87) * 2.2 : 0

      const h =
        0.56 +
        plateTone +
        (brush - 0.5) * 0.11 +
        (micro - 0.5) * 0.14 -
        seam * 0.34 +
        edgeWear * 0.045 +
        rivet -
        scratchMask * 0.12
      const r =
        0.44 +
        (micro - 0.5) * 0.24 +
        (brush - 0.5) * 0.08 +
        seam * 0.36 -
        edgeWear * 0.18 -
        scratchMask * 0.24 -
        (rivet > 0 ? rivet * 0.22 : 0)
      height[idx] = clamp01(h)
      rough[idx] = clamp01(r)
    }
  }
  cachedMetalTex = packHeightRoughToRGBA(size, height, rough, 2.35, true)
  return cachedMetalTex
}

// 3. Crushed-stone aggregate asphalt & troweled concrete paving (512x512 seamless RGBA):
//    Fine realistic asphalt/concrete aggregate grit, subtle stone flecks, troweled variation & hairline cracks.
export function worldPavingTexture() {
  if (cachedPavingTex) return cachedPavingTex
  const size = 512
  const n = size * size
  const height = new Float32Array(n)
  const rough = new Float32Array(n)
  // Compute dual Voronoi stone facets at 256x256 (4x faster) and combine with full 512x512 mineral grit!
  const vSize = 256
  const pebbleHalf = new Float32Array(vSize * vSize)
  const coarseGrid = buildVoronoiGrid(48, 919)
  const fineGrid = buildVoronoiGrid(112, 1021)
  const coarse = { edge: 0, tone: 0 }
  const fine = { edge: 0, tone: 0 }
  const invV = 1 / vSize
  for (let y = 0; y < vSize; y++) {
    const v = y * invV
    const rowOff = y * vSize
    for (let x = 0; x < vSize; x++) {
      const u = x * invV
      sampleVoronoiGrid(u, v, coarseGrid, coarse)
      sampleVoronoiGrid(u, v, fineGrid, fine)
      const stoneA = smoothstep(0.02, 0.2, coarse.edge) * (0.72 + 0.28 * coarse.tone)
      const stoneB = smoothstep(0.03, 0.22, fine.edge) * (0.75 + 0.25 * fine.tone)
      pebbleHalf[rowOff + x] = stoneA * 0.42 + stoneB * 0.58
    }
  }
  const macroBuf = buildFbmBuffer(size, 4, 3, 1117)
  const midBuf = buildFbmBuffer(size, 16, 3, 1181)
  const gritBuf = new Float32Array(n)
  fillPeriodicNoise(gritBuf, size, 128, 1231, 0.55, false)
  fillPeriodicNoise(gritBuf, size, 256, 1307, 0.45, true)
  const vMask = vSize - 1
  for (let y = 0; y < size; y++) {
    const vy0 = y >> 1
    const vy1 = (vy0 + 1) & vMask
    const fy = (y & 1) * 0.5
    const r0 = vy0 * vSize
    const r1 = vy1 * vSize
    const rowOff = y * size
    for (let x = 0; x < size; x++) {
      const vx0 = x >> 1
      const vx1 = (vx0 + 1) & vMask
      const fx = (x & 1) * 0.5
      const p00 = pebbleHalf[r0 + vx0]
      const p10 = pebbleHalf[r0 + vx1]
      const p01 = pebbleHalf[r1 + vx0]
      const p11 = pebbleHalf[r1 + vx1]
      const pebble = (p00 + (p10 - p00) * fx) * (1 - fy) + (p01 + (p11 - p01) * fx) * fy
      const idx = rowOff + x
      const macro = macroBuf[idx]
      const mid = midBuf[idx]
      const grit = gritBuf[idx]
      const h = 0.4 + pebble * 0.22 + (macro - 0.5) * 0.16 + (mid - 0.5) * 0.16 + (grit - 0.5) * 0.22
      const r = 0.88 - pebble * 0.18 + (0.5 - macro) * 0.14 + (0.5 - grit) * 0.12
      height[idx] = clamp01(h)
      rough[idx] = clamp01(r)
    }
  }
  carvePeriodicCracks(size, height, rough, 4, 3391, 0.26, 0.14)
  cachedPavingTex = packHeightRoughToRGBA(size, height, rough, 2.05, true)
  return cachedPavingTex
}

// ============================================================================
// CLOSE-UP 3D BULLET IMPACT DECALS (256x256 Albedo+Alpha, Sobel Normal, Roughness)
// ============================================================================

function angularNoise(theta, seed) {
  let sum = 0
  let amp = 0.5
  let norm = 0
  for (let k = 1; k <= 5; k++) {
    const freq = k * 2 + 1
    const ph = hash2i(k, seed, 41) * Math.PI * 2
    sum += Math.sin(theta * freq + ph) * amp
    norm += amp
    amp *= 0.54
  }
  return sum / norm
}

function buildDecalTriplet(size, kind) {
  const n = size * size
  const albedo = new Uint8Array(n * 4)
  const height = new Float32Array(n)
  const rough = new Float32Array(n)
  height.fill(0.5)
  rough.fill(0.85)

  // Deterministic radial crack rays for concrete/metal
  const cracks = []
  const seed = kind === 'concrete' ? 401 : kind === 'metal' ? 709 : 977
  const crackCount = kind === 'concrete' ? 7 : kind === 'metal' ? 6 : 0
  for (let i = 0; i < crackCount; i++) {
    const baseAng = (i / crackCount) * Math.PI * 2 + (hash2i(i, 1, seed) - 0.5) * 0.45
    const len = (kind === 'concrete' ? 0.46 : 0.36) + hash2i(i, 2, seed) * (kind === 'concrete' ? 0.38 : 0.24)
    const width = (kind === 'concrete' ? 0.011 : 0.008) + hash2i(i, 3, seed) * 0.007
    const wiggle = (hash2i(i, 4, seed) - 0.5) * 0.22
    const freq = 9 + hash2i(i, 5, seed) * 8
    cracks.push({ baseAng, len, width, wiggle, freq })
  }

  // Precompute periodic noise tables once per decal (~6x faster than per-pixel FBM hashing -> <10ms per decal!)
  const nFineBuf = buildFbmBuffer(size, 8, 3, seed + 17)
  const nMicroBuf = new Float32Array(n)
  fillPeriodicNoise(nMicroBuf, size, 48, seed + 61, 1, false)
  const woodBandGrid = kind === 'wood' ? makeNoiseGrid(24, seed + 83) : null
  const woodRidgeGrid = kind === 'wood' ? makeNoiseGrid(28, seed + 127) : null
  const woodSplitGrid = kind === 'wood' ? makeNoiseGrid(28, seed + 173) : null
  const sampleWood = (grid, freq, ux, vy) => {
    const gx = ux * freq
    const gy = vy * freq
    const ix = gx | 0
    const iy = gy | 0
    const fx = gx - ix
    const fy = gy - iy
    const sx = fx * fx * (3 - 2 * fx)
    const sy = fy * fy * (3 - 2 * fy)
    const x0 = ix % freq
    const x1 = (x0 + 1) % freq
    const y0 = (iy % freq) * freq
    const y1 = ((iy + 1) % freq) * freq
    const n00 = grid[y0 + x0]
    const n10 = grid[y0 + x1]
    const n01 = grid[y1 + x0]
    const n11 = grid[y1 + x1]
    return (n00 + (n10 - n00) * sx) * (1 - sy) + (n01 + (n11 - n01) * sx) * sy
  }

  const invSize = 1 / size
  const invSpan = 2 / (size - 1)
  for (let y = 0; y < size; y++) {
    const ny = y * invSpan - 1
    const v = y * invSize
    const rowOff = y * size
    for (let x = 0; x < size; x++) {
      const nx = x * invSpan - 1
      const u = x * invSize
      const rSq = nx * nx + ny * ny
      const idx = rowOff + x
      const o = idx * 4
      if (rSq > 0.92) {
        albedo[o + 3] = 0
        continue
      }
      const r = Math.sqrt(rSq)
      const ang = Math.atan2(ny, nx)
      const nFine = nFineBuf[idx]
      const nMicro = nMicroBuf[idx]
      const jag = angularNoise(ang, seed + 9)
      const jag2 = angularNoise(ang * 1.7 + 1.1, seed + 29)

      if (kind === 'concrete') {
        const coreR = 0.115 + jag * 0.028 + (nFine - 0.5) * 0.022
        const spallR = 0.285 + jag * 0.055 + jag2 * 0.035 + (nFine - 0.5) * 0.055
        const rimR = spallR + 0.055

        const inCore = 1 - smoothstep(coreR - 0.022, coreR + 0.024, r)
        const inSpall = (1 - smoothstep(spallR - 0.045, spallR + 0.032, r)) * (1 - inCore * 0.7)
        const onRim = smoothstep(spallR - 0.03, spallR + 0.01, r) * (1 - smoothstep(spallR + 0.01, rimR + 0.03, r))
        const scorch =
          Math.pow(clamp01(1 - (r - 0.12) / (0.68 + jag * 0.11)), 2.2) *
          (0.65 + 0.35 * nFine) *
          (1 - smoothstep(0.74, 0.91, r))

        let crackMask = 0
        if (r > coreR * 0.9 && r < 0.88) {
          for (let c = 0; c < cracks.length; c++) {
            const cr = cracks[c]
            if (r > cr.len) continue
            let dAng = ang - (cr.baseAng + Math.sin(r * cr.freq) * cr.wiggle)
            if (dAng > Math.PI) dAng -= Math.PI * 2
            if (dAng < -Math.PI) dAng += Math.PI * 2
            const perp = Math.abs(dAng) * r
            const wHere = cr.width * (1 - (r / cr.len) * 0.62)
            const hitC = (1 - smoothstep(wHere * 0.35, wHere, perp)) * (1 - smoothstep(cr.len * 0.72, cr.len, r))
            if (hitC > crackMask) crackMask = hitC
          }
        }

        const craterDepth = clamp01((r - coreR) / Math.max(0.01, spallR - coreR))
        let h = 0.5
        if (r < spallR + 0.04) {
          const bowl = 0.05 + Math.pow(craterDepth, 0.72) * 0.41
          h = h * (1 - inSpall - inCore) + bowl * Math.min(1, inSpall + inCore)
        }
        h = h * (1 - inCore) + 0.02 * inCore
        h += onRim * (0.095 + (nFine - 0.5) * 0.06)
        h += inSpall * (nMicro - 0.5) * 0.095
        h -= crackMask * 0.24

        const grit = 0.8 + 0.36 * nMicro + (nFine - 0.5) * 0.24
        let cr = 46 * grit
        let cg = 44 * grit
        let cb = 41 * grit
        const spallAmt = clamp01(inSpall * (0.92 - smoothstep(coreR * 1.4, spallR, r) * 0.22))
        const paleR = 160 * grit
        const paleG = 156 * grit
        const paleB = 148 * grit
        cr = cr * (1 - spallAmt) + paleR * spallAmt
        cg = cg * (1 - spallAmt) + paleG * spallAmt
        cb = cb * (1 - spallAmt) + paleB * spallAmt
        cr = cr * (1 - inCore) + 12 * inCore
        cg = cg * (1 - inCore) + 11 * inCore
        cb = cb * (1 - inCore) + 10 * inCore
        cr = cr * (1 - crackMask * 0.88) + 16 * crackMask * 0.88
        cg = cg * (1 - crackMask * 0.88) + 15 * crackMask * 0.88
        cb = cb * (1 - crackMask * 0.88) + 14 * crackMask * 0.88

        const edgeFade = 1 - smoothstep(0.82, 0.94, r)
        const alpha = clamp01(Math.max(inCore, inSpall * 0.9, crackMask * 0.9, scorch * 0.62) * edgeFade)

        albedo[o] = Math.round(clamp01(cr / 255) * 255)
        albedo[o + 1] = Math.round(clamp01(cg / 255) * 255)
        albedo[o + 2] = Math.round(clamp01(cb / 255) * 255)
        albedo[o + 3] = Math.round(alpha * 255)
        height[idx] = clamp01(h)
        rough[idx] = clamp01(0.92 + inCore * 0.08 - onRim * 0.08 + (0.5 - nMicro) * 0.08)
      } else if (kind === 'metal') {
        const coreR = 0.125 + jag * 0.025 + (nFine - 0.5) * 0.018
        const bareR = 0.295 + jag * 0.048 + jag2 * 0.028 + (nFine - 0.5) * 0.04
        const inCore = 1 - smoothstep(coreR - 0.02, coreR + 0.02, r)
        const bareLip =
          smoothstep(coreR - 0.01, coreR + 0.035, r) * (1 - smoothstep(bareR - 0.045, bareR + 0.035, r))
        const scorch =
          Math.pow(clamp01(1 - (r - 0.14) / (0.64 + jag * 0.08)), 2.3) *
          (0.62 + 0.38 * nFine) *
          (1 - smoothstep(0.72, 0.9, r))

        let scratchMask = 0
        if (r > coreR && r < 0.72) {
          for (let c = 0; c < cracks.length; c++) {
            const cr = cracks[c]
            if (r > cr.len) continue
            let dAng = ang - cr.baseAng
            if (dAng > Math.PI) dAng -= Math.PI * 2
            if (dAng < -Math.PI) dAng += Math.PI * 2
            const perp = Math.abs(dAng) * r
            const hitS = (1 - smoothstep(cr.width * 0.3, cr.width * 1.1, perp)) * (1 - smoothstep(cr.len * 0.55, cr.len, r))
            if (hitS > scratchMask) scratchMask = hitS
          }
        }

        let h = 0.5
        h -= (1 - smoothstep(0.08, 0.42, r)) * 0.16
        h = h * (1 - inCore) + 0.02 * inCore
        h += bareLip * (0.21 + jag2 * 0.05)
        h += scratchMask * 0.045

        const brushed = 0.86 + 0.24 * nMicro
        let cr = 34 * brushed
        let cg = 32 * brushed
        let cb = 33 * brushed
        const shinySteel = clamp01(Math.max(bareLip * 1.15, scratchMask * 0.72))
        cr = cr * (1 - shinySteel) + 212 * brushed * shinySteel
        cg = cg * (1 - shinySteel) + 219 * brushed * shinySteel
        cb = cb * (1 - shinySteel) + 226 * brushed * shinySteel
        cr = cr * (1 - inCore) + 10 * inCore
        cg = cg * (1 - inCore) + 11 * inCore
        cb = cb * (1 - inCore) + 13 * inCore

        const edgeFade = 1 - smoothstep(0.8, 0.93, r)
        const alpha = clamp01(Math.max(inCore, bareLip * 0.96, scratchMask * 0.78, scorch * 0.74) * edgeFade)

        albedo[o] = Math.round(clamp01(cr / 255) * 255)
        albedo[o + 1] = Math.round(clamp01(cg / 255) * 255)
        albedo[o + 2] = Math.round(clamp01(cb / 255) * 255)
        albedo[o + 3] = Math.round(alpha * 255)
        height[idx] = clamp01(h)
        rough[idx] = clamp01(0.88 - shinySteel * 0.7 + inCore * 0.1)
      } else {
        const ex = nx * 0.76
        const ey = ny * 1.24
        const er = Math.sqrt(ex * ex + ey * ey)
        const coreR = 0.165 + jag * 0.032 + (nFine - 0.5) * 0.025
        const inCore = 1 - smoothstep(coreR - 0.022, coreR + 0.026, er)
        const darkRim = smoothstep(coreR - 0.01, coreR + 0.03, er) * (1 - smoothstep(coreR + 0.04, coreR + 0.14, er))

        const fiberBand = sampleWood(woodBandGrid, 24, u * 0.35, v * 3.8)
        const splinLen = 0.44 + fiberBand * 0.42 + jag * 0.08
        const splinY = Math.abs(ny)
        const splinX = Math.abs(nx)
        const splinterEnv =
          (1 - smoothstep(0.08, 0.28 + fiberBand * 0.09, splinY)) *
          (1 - smoothstep(splinLen * 0.55, splinLen, splinX))
        const fiberRidge = smoothstep(0.28, 0.74, sampleWood(woodRidgeGrid, 28, u * 0.25, v * 5.5))
        const splitCrack =
          splinterEnv *
          (1 - smoothstep(0.18, 0.36, sampleWood(woodSplitGrid, 28, u * 0.3, v * 6.5))) *
          (1 - inCore)
        const splinterMask = clamp01(splinterEnv * (0.42 + 0.68 * fiberRidge)) * (1 - inCore)
        const charHalo = Math.pow(clamp01(1 - er / 0.56), 2.0) * (0.65 + 0.35 * nFine)

        let h = 0.5
        h = h * (1 - inCore) + 0.02 * inCore
        h += splinterMask * (0.16 * (fiberRidge - 0.3))
        h -= splitCrack * 0.22

        const grain = 0.85 + 0.3 * nMicro
        let cr = 42 * grain
        let cg = 30 * grain
        let cb = 20 * grain
        cr = cr * (1 - splinterMask) + 224 * grain * splinterMask
        cg = cg * (1 - splinterMask) + 190 * grain * splinterMask
        cb = cb * (1 - splinterMask) + 136 * grain * splinterMask
        cr = cr * (1 - darkRim * 0.65) + 34 * darkRim * 0.65
        cg = cg * (1 - darkRim * 0.65) + 23 * darkRim * 0.65
        cb = cb * (1 - darkRim * 0.65) + 15 * darkRim * 0.65
        cr = cr * (1 - splitCrack * 0.82) + 22 * splitCrack * 0.82
        cg = cg * (1 - splitCrack * 0.82) + 16 * splitCrack * 0.82
        cb = cb * (1 - splitCrack * 0.82) + 11 * splitCrack * 0.82
        cr = cr * (1 - inCore) + 14 * inCore
        cg = cg * (1 - inCore) + 10 * inCore
        cb = cb * (1 - inCore) + 7 * inCore

        const edgeFade = 1 - smoothstep(0.8, 0.93, r)
        const alpha = clamp01(Math.max(inCore, darkRim * 0.92, splitCrack * 0.9, splinterMask * 0.92, charHalo * 0.68) * edgeFade)

        albedo[o] = Math.round(clamp01(cr / 255) * 255)
        albedo[o + 1] = Math.round(clamp01(cg / 255) * 255)
        albedo[o + 2] = Math.round(clamp01(cb / 255) * 255)
        albedo[o + 3] = Math.round(alpha * 255)
        height[idx] = clamp01(h)
        rough[idx] = clamp01(0.9 - splinterMask * 0.1 + inCore * 0.08)
      }
    }
  }

  // Generate tangent-space Sobel normalMap (RGB) and physical roughnessMap (RGBA grayscale)
  const normalData = new Uint8Array(n * 4)
  const roughData = new Uint8Array(n * 4)
  const normalStr = kind === 'metal' ? 4.4 : kind === 'concrete' ? 4.2 : 3.6
  const sampleH = (x, y) => {
    const sx = x < 0 ? 0 : x >= size ? size - 1 : x
    const sy = y < 0 ? 0 : y >= size ? size - 1 : y
    return height[sy * size + sx]
  }
  for (let y = 0; y < size; y++) {
    const rowOff = y * size
    for (let x = 0; x < size; x++) {
      const idx = rowOff + x
      const tl = sampleH(x - 1, y - 1)
      const t = sampleH(x, y - 1)
      const tr = sampleH(x + 1, y - 1)
      const l = sampleH(x - 1, y)
      const r = sampleH(x + 1, y)
      const bl = sampleH(x - 1, y + 1)
      const b = sampleH(x, y + 1)
      const br = sampleH(x + 1, y + 1)
      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * normalStr
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * normalStr
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + 1)
      const o = idx * 4
      normalData[o] = Math.round((-dx * invLen * 0.5 + 0.5) * 255)
      normalData[o + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255)
      normalData[o + 2] = Math.round((invLen * 0.5 + 0.5) * 255)
      normalData[o + 3] = 255

      const rv = Math.round(clamp01(rough[idx]) * 255)
      roughData[o] = roughData[o + 1] = roughData[o + 2] = rv
      roughData[o + 3] = 255
    }
  }

  const map = new T.DataTexture(albedo, size, size, T.RGBAFormat)
  map.colorSpace = T.SRGBColorSpace
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.anisotropy = 8
  map.needsUpdate = true

  const normalMap = new T.DataTexture(normalData, size, size, T.RGBAFormat)
  normalMap.colorSpace = T.NoColorSpace
  normalMap.magFilter = T.LinearFilter
  normalMap.minFilter = T.LinearMipmapLinearFilter
  normalMap.generateMipmaps = true
  normalMap.anisotropy = 8
  normalMap.needsUpdate = true

  const roughnessMap = new T.DataTexture(roughData, size, size, T.RGBAFormat)
  roughnessMap.colorSpace = T.NoColorSpace
  roughnessMap.magFilter = T.LinearFilter
  roughnessMap.minFilter = T.LinearMipmapLinearFilter
  roughnessMap.generateMipmaps = true
  roughnessMap.anisotropy = 8
  roughnessMap.needsUpdate = true

  return { map, normalMap, roughnessMap }
}

let cachedBulletDecals = null
const decalKindsCache = {}

export function prewarmBulletDecalKind(kind) {
  if (!decalKindsCache[kind]) decalKindsCache[kind] = buildDecalTriplet(256, kind)
  return decalKindsCache[kind]
}

export function bulletDecalTextures() {
  if (cachedBulletDecals) return cachedBulletDecals
  cachedBulletDecals = {
    concrete: prewarmBulletDecalKind('concrete'),
    metal: prewarmBulletDecalKind('metal'),
    wood: prewarmBulletDecalKind('wood')
  }
  return cachedBulletDecals
}

// ============================================================================
// BROWSER CANVAS -> SOBEL NORMAL MAP & PHYSICAL ROUGHNESS MAP HELPER
// Upgrades shipping containers, wooden crates, concrete barriers, brick & steel shutters!
// ============================================================================

export function pbrMapsFromCanvas(
  sourceCanvas,
  {
    normalStrength = 2.6,
    roughMin = 0.42,
    roughMax = 0.92,
    invertRough = true,
    repeat = null,
    wrap = false,
    maxSize = 512
  } = {}
) {
  if (!sourceCanvas || typeof document === 'undefined' || !sourceCanvas.getContext) {
    return { normalMap: null, roughnessMap: null }
  }
  let w = sourceCanvas.width
  let h = sourceCanvas.height
  if (!w || !h) return { normalMap: null, roughnessMap: null }
  let sampleCanvas = sourceCanvas
  if (maxSize && (w > maxSize || h > maxSize)) {
    const scale = maxSize / Math.max(w, h)
    w = Math.max(16, Math.round(w * scale))
    h = Math.max(16, Math.round(h * scale))
    const down = document.createElement('canvas')
    down.width = w
    down.height = h
    const dc = down.getContext('2d', { willReadFrequently: true })
    if (dc) {
      dc.drawImage(sourceCanvas, 0, 0, w, h)
      sampleCanvas = down
    }
  }
  const srcCtx = sampleCanvas.getContext('2d', { willReadFrequently: true })
  if (!srcCtx) return { normalMap: null, roughnessMap: null }
  const src = srcCtx.getImageData(0, 0, w, h).data

  const lum = new Float32Array(w * h)
  for (let i = 0, p = 0; i < lum.length; i++, p += 4) {
    lum[i] = (src[p] * 0.299 + src[p + 1] * 0.587 + src[p + 2] * 0.114) / 255
  }

  const normalData = new Uint8Array(w * h * 4)
  const roughData = new Uint8Array(w * h * 4)
  const sample = (x, y) => {
    const sx = wrap ? ((x % w) + w) % w : x < 0 ? 0 : x >= w ? w - 1 : x
    const sy = wrap ? ((y % h) + h) % h : y < 0 ? 0 : y >= h ? h - 1 : y
    return lum[sy * w + sx]
  }
  const rSpan = roughMax - roughMin
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x
      const tl = sample(x - 1, y - 1)
      const t = sample(x, y - 1)
      const tr = sample(x + 1, y - 1)
      const l = sample(x - 1, y)
      const r = sample(x + 1, y)
      const bl = sample(x - 1, y + 1)
      const b = sample(x, y + 1)
      const br = sample(x + 1, y + 1)
      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * normalStrength
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * normalStrength
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + 1)
      const o = idx * 4
      normalData[o] = Math.round((-dx * invLen * 0.5 + 0.5) * 255)
      normalData[o + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255)
      normalData[o + 2] = Math.round((invLen * 0.5 + 0.5) * 255)
      normalData[o + 3] = 255

      const v = lum[idx]
      const rf = roughMin + (invertRough ? 1 - v : v) * rSpan
      const rb = Math.round(clamp01(rf) * 255)
      roughData[o] = roughData[o + 1] = roughData[o + 2] = rb
      roughData[o + 3] = 255
    }
  }

  const normalMap = new T.DataTexture(normalData, w, h, T.RGBAFormat)
  normalMap.colorSpace = T.NoColorSpace
  normalMap.magFilter = T.LinearFilter
  normalMap.minFilter = T.LinearMipmapLinearFilter
  normalMap.generateMipmaps = true
  normalMap.anisotropy = 8
  normalMap.flipY = true
  if (wrap) normalMap.wrapS = normalMap.wrapT = T.RepeatWrapping
  if (repeat) normalMap.repeat.set(repeat[0], repeat[1])
  normalMap.needsUpdate = true

  const roughnessMap = new T.DataTexture(roughData, w, h, T.RGBAFormat)
  roughnessMap.colorSpace = T.NoColorSpace
  roughnessMap.magFilter = T.LinearFilter
  roughnessMap.minFilter = T.LinearMipmapLinearFilter
  roughnessMap.generateMipmaps = true
  roughnessMap.anisotropy = 8
  roughnessMap.flipY = true
  if (wrap) roughnessMap.wrapS = roughnessMap.wrapT = T.RepeatWrapping
  if (repeat) roughnessMap.repeat.set(repeat[0], repeat[1])
  roughnessMap.needsUpdate = true

  return { normalMap, roughnessMap }
}
