import { clamp, seeded } from './random.js'

// Coordinates are metres. North is negative Z, the ocean is east.
export const WORLD_SIZE = 4000
export const EDGE = WORLD_SIZE / 2
export const CELL_SIZE = 250
export const CELL_COUNT = WORLD_SIZE / CELL_SIZE
export const coastX = (z) => 1810 + 33 * Math.sin(z / 344) + 17 * Math.cos(z / 166)
export const beachX = (z) => coastX(z) - 255
export const isWater = (x, z) => x > coastX(z) + 2
export const downtown = (x, z) => Math.abs(x) < 46 && Math.abs(z) < 50
export const floorHeight = (x, z) => (downtown(x, z) && Math.abs(x) > 6.75 ? 0.13 : 0)
export const beachTurnout = { x: 1794, z: 302, width: 32, depth: 15.6 }

function onPier(x, z) {
  return (
    (Math.abs(x - 1845) < 16 && z > 193 && z < 245) ||
    (x >= 1632 && x <= 1950 && Math.abs(z - 245) <= 5.4)
  )
}

export function pierHeight(x, z) {
  return onPier(x, z) ? 2.4 * clamp((x - 1632) / 25, 0, 1) : 0
}

export const newPlaces = [
  {
    id: 'highway',
    name: 'Shoreline Freeway',
    category: 'Route 8 · Eastbound',
    icon: 'road',
    color: '#ffc77b',
    x: 130,
    z: -160,
    arrival: [130, -160, -1.48],
    parking: [130, -166.6, Math.PI / 2],
  },
  {
    id: 'beach',
    name: 'Solana Beach',
    category: 'Beachfront & pier',
    icon: 'wave',
    color: '#7ee9e3',
    x: 1814,
    z: 294,
    arrival: [1814, 294, -0.47],
    parking: [1794, 300, 2.56],
  },
  {
    id: 'port',
    name: 'Port Calder',
    category: 'Drydock & Breakwater arenas',
    icon: 'anchor',
    color: '#a6b7f5',
    x: -1283,
    z: 1166,
    arrival: [-1283, 1166, 2.65],
    parking: [-1283, 1166, -Math.PI / 2],
  },
  {
    id: 'arcade',
    name: 'Pulse Yard',
    category: 'Hologram targets',
    icon: 'target',
    color: '#ed9fd2',
    x: 83,
    z: 108,
    arrival: [83, 108, 0],
    parking: [85, 121, Math.PI / 2],
  },
]
export const routes = []
function road(name, kind, width, points) {
  const path = points.map(([x, z]) => ({ x, z }))
  const r = { name, kind, width, path }
  routes.push(r)
  return r
}
const highway = road('Shoreline Freeway', 'highway', 31, [
  [-2000, -620],
  [-1380, -620],
  [-1000, -563],
  [-760, -462],
  [-520, -325],
  [-300, -232],
  [-130, -187],
  [0, -180],
  [400, -180],
  [590, -157],
  [775, -82],
  [1020, 58],
  [1275, 188],
  [1430, 238],
  [1510, 245],
])
road('Neon Mile', 'avenue', 13.4, [
  [0, -2000],
  [0, 2000],
])
road('Ocean Drive', 'avenue', 19, [
  [1510, -2000],
  [1510, 2000],
])
road('Pier Approach', 'street', 13, [
  [1510, 245],
  [1603, 245],
  [1636, 245],
])
road('Harbor Way', 'avenue', 21, [
  [-1320, -2000],
  [-1320, 2000],
])
for (const x of [-1820, -950, -600, -300, 310, 625, 955, 1220]) {
  road('Cross-city avenue', 'street', x === 625 ? 16 : 13, [
    [x, -2000],
    [x, 2000],
  ])
}
for (const z of [-1820, -1410, -1020, -780, -380, 124, 475, 825, 1160, 1500, 1840]) {
  road(
    z === 1160 ? 'Calder Boulevard' : 'District connector',
    z === 1160 ? 'avenue' : 'street',
    z === 1160 ? 20 : 14,
    [
      [-2000, z],
      [1510, z],
    ]
  )
}
for (const x of [-165, 165])
  road('Downtown street', 'street', 12, [
    [x, -380],
    [x, 475],
  ])
road('Eclipse Avenue', 'street', 13, [
  [-600, -82],
  [625, -82],
])
road('Marina Link', 'street', 13, [
  [1510, 475],
  [1603, 475],
])
road('Dune Access', 'street', 7, [
  [1603, 324],
  [1670, 324],
  [1733, 312],
  [1789, 300],
  [1800, 300],
])
road('Beachfront promenade', 'street', 10, [
  [1603, -940],
  [1603, 940],
])

road('Eclipse eastbound ramp', 'street', 9, [
  [0, -82],
  [7, -102],
  [34, -128],
  [76, -149],
  [122, -163],
  [168, -169],
  [220, -180],
])
road('Harbor interchange', 'street', 10, [
  [-1380, -620],
  [-1352, -597],
  [-1334, -563],
  [-1320, -514],
])
road('Ocean Drive exit', 'street', 10, [
  [1275, 188],
  [1324, 219],
  [1390, 253],
  [1455, 274],
  [1510, 281],
])

const bin = (n) => Math.floor((n + EDGE) / CELL_SIZE)
const key = (i, j) => i + ':' + j
const buckets = new Map()
export const segments = []
for (const r of routes) {
  let distance = 0
  for (let i = 1; i < r.path.length; i++) {
    const a = r.path[i - 1],
      b = r.path[i],
      dx = b.x - a.x,
      dz = b.z - a.z,
      len = Math.hypot(dx, dz)
    const s = { road: r, a, b, dx, dz, len, distance }
    segments.push(s)
    distance += len
    const pad = r.width / 2 + 64
    for (let ix = bin(Math.min(a.x, b.x) - pad); ix <= bin(Math.max(a.x, b.x) + pad); ix++)
      for (let iz = bin(Math.min(a.z, b.z) - pad); iz <= bin(Math.max(a.z, b.z) + pad); iz++) {
        const k = key(ix, iz)
        if (!buckets.has(k)) buckets.set(k, [])
        buckets.get(k).push(s)
      }
  }
}
function along(x, z, s) {
  return clamp(((x - s.a.x) * s.dx + (z - s.a.z) * s.dz) / (s.len * s.len), 0, 1)
}
export function nearbyRoad(x, z, margin = 0) {
  let best = null,
    edge = Infinity
  for (const s of buckets.get(key(bin(x), bin(z))) || []) {
    const t = along(x, z, s),
      d = Math.hypot(x - s.a.x - s.dx * t, z - s.a.z - s.dz * t) - s.road.width * 0.5
    if (d <= margin && d < edge) {
      edge = d
      best = s.road
    }
  }
  return best
}

// Test raised surfaces first. Dune Access, the car park and the pier all overlap beach sand.
export function drivingSurface(x, z) {
  if (onPier(x, z)) return 'timber'
  if (isWater(x, z)) return 'water'
  if (
    Math.abs(x - beachTurnout.x) <= beachTurnout.width / 2 &&
    Math.abs(z - beachTurnout.z) <= beachTurnout.depth / 2
  )
    return 'turnout'
  if (floorHeight(x, z)) return 'sidewalk'
  const road = nearbyRoad(x, z)
  if (road) return road.kind
  const shore = coastX(z) - x
  if (shore < 15) return 'wetSand'
  return shore <= 255 ? 'sand' : 'ground'
}

const surfaceElevations = {
  highway: 0.006,
  avenue: -0.003,
  street: -0.012,
  turnout: 0.019,
  sidewalk: 0.13,
}
export function surfaceHeight(surface, x, z) {
  return surface === 'timber' ? pierHeight(x, z) : (surfaceElevations[surface] ?? -0.065)
}
export function district(x, z) {
  if (x >= beachX(z) - 45) return isWater(x, z) ? 'Vesper Bay' : 'Solana Beach'
  if (nearbyRoad(x, z, 3) === highway) return 'Shoreline Freeway'
  if (z > 730 && x < -650) return 'Port Calder'
  if (Math.abs(x) < 370 && Math.abs(z) < 390) return 'Neon Mile'
  if (x > 1000) return 'Ocean Drive'
  return z < -690 ? 'North Heights' : x < -420 ? 'West Terrace' : 'Palm Gardens'
}

export function reserved(x, z, r = 0) {
  return (
    (Math.abs(x) < 52 + r && Math.abs(z) < 65 + r) ||
    (Math.abs(x - 83) < 22 + r && Math.abs(z - 94) < 20 + r) ||
    (Math.abs(x + 1310) < 187 + r && Math.abs(z - 1080) < 127 + r) ||
    (Math.abs(x - 1620) < 112 + r && Math.abs(z - 245) < 122 + r)
  )
}
// Deterministic lots are shared by the renderer and collision queries.
export function makeCell(ix, iz) {
  const random = seeded(7361 + ix * 7823 + iz * 19211),
    buildings = [],
    trees = [],
    palms = [],
    boxes = []
  const x0 = -EDGE + ix * CELL_SIZE,
    z0 = -EDGE + iz * CELL_SIZE
  for (let j = 0; j < 5; j++)
    for (let i = 0; i < 5; i++) {
      const x = x0 + (i + 0.5) * 50 + (random() - 0.5) * 12,
        z = z0 + (j + 0.5) * 50 + (random() - 0.5) * 12
      const city = Math.hypot(x * 0.9, z) < 610,
        industrial = z > 730 && x < -650
      const w = city ? 19 + random() * 17 : 13 + random() * 16,
        d = city ? 18 + random() * 16 : 12 + random() * 14
      const radius = Math.hypot(w, d) * 0.5
      if (x > beachX(z) - 20 || reserved(x, z, radius) || nearbyRoad(x, z, radius + 3)) continue
      if (random() < (city ? 0.85 : industrial ? 0.71 : 0.41)) {
        const h = city
          ? 16 + random() ** 1.4 * 87
          : industrial
            ? 5 + random() * 9
            : 4 + random() ** 1.6 * 23
        const lot = { x, z, w, d, h, variant: Math.floor(random() * 6) }
        buildings.push(lot)
        boxes.push({ x, z, hw: w * 0.5, hd: d * 0.5 })
      } else trees.push({ x, z, h: 4 + random() * 4 })
    }
  for (let n = 0; n < 5; n++) {
    const x = x0 + random() * CELL_SIZE,
      z = z0 + random() * CELL_SIZE
    if (
      x > coastX(z) - 31 ||
      reserved(x, z, 2) ||
      nearbyRoad(x, z, 3) ||
      boxes.some((b) => Math.abs(x - b.x) < b.hw + 2 && Math.abs(z - b.z) < b.hd + 2)
    )
      continue
    if (x > 1380 || random() < 0.3) palms.push({ x, z, h: 4.6 + random() * 4.5 })
  }
  return { buildings, trees, palms, boxes }
}
export function cellIndex(n) {
  return clamp(bin(n), 0, CELL_COUNT - 1)
}

// Split streets at their actual junctions. Map guidance uses the same pavements as driving.
const nodes = [],
  nodeKeys = new Map(),
  links = segments.map(() => [])
function node(x, z) {
  const k = Math.round(x * 100) + ':' + Math.round(z * 100)
  if (!nodeKeys.has(k)) {
    nodeKeys.set(k, nodes.length)
    nodes.push({ x, z, edges: [] })
  }
  return nodeKeys.get(k)
}
segments.forEach((s, i) => {
  links[i].push([0, node(s.a.x, s.a.z)], [1, node(s.b.x, s.b.z)])
})
for (let i = 0; i < segments.length; i++)
  for (let j = i + 1; j < segments.length; j++) {
    const a = segments[i],
      b = segments[j],
      det = a.dx * b.dz - a.dz * b.dx
    if (Math.abs(det) < 1e-8) continue
    const dx = b.a.x - a.a.x,
      dz = b.a.z - a.a.z,
      t = (dx * b.dz - dz * b.dx) / det,
      u = (dx * a.dz - dz * a.dx) / det
    if (t < 0 || t > 1 || u < 0 || u > 1) continue
    const id = node(a.a.x + t * a.dx, a.a.z + t * a.dz)
    links[i].push([t, id])
    links[j].push([u, id])
  }
const edges = []
for (const list of links) {
  list.sort((a, b) => a[0] - b[0])
  for (let i = 1; i < list.length; i++) {
    const a = list[i - 1][1],
      b = list[i][1]
    if (a === b) continue
    const dx = nodes[b].x - nodes[a].x,
      dz = nodes[b].z - nodes[a].z,
      len = Math.hypot(dx, dz)
    nodes[a].edges.push([b, len])
    nodes[b].edges.push([a, len])
    edges.push({ a, b, dx, dz, len })
  }
}
function snap(point) {
  let best = null,
    dist = Infinity
  for (const e of edges) {
    const a = nodes[e.a],
      t = clamp(((point.x - a.x) * e.dx + (point.z - a.z) * e.dz) / (e.len * e.len), 0, 1)
    const x = a.x + t * e.dx,
      z = a.z + t * e.dz,
      d = (x - point.x) ** 2 + (z - point.z) ** 2
    if (d < dist) {
      best = { x, z, t, e }
      dist = d
    }
  }
  return best
}
export function roadRoute(start, end) {
  const a = snap(start),
    b = snap(end)
  if (a.e === b.e) return [start, a, b, end]
  const costs = new Map([
      [a.e.a, a.e.len * a.t],
      [a.e.b, a.e.len * (1 - a.t)],
    ]),
    prev = new Map(),
    queue = new Set(costs.keys())
  while (queue.size) {
    let id
    for (const n of queue) if (id === undefined || costs.get(n) < costs.get(id)) id = n
    queue.delete(id)
    for (const [n, len] of nodes[id].edges) {
      const cost = costs.get(id) + len
      if (cost < (costs.get(n) ?? Infinity)) {
        costs.set(n, cost)
        prev.set(n, id)
        queue.add(n)
      }
    }
  }
  let id = costs.get(b.e.a) + b.e.len * b.t < costs.get(b.e.b) + b.e.len * (1 - b.t) ? b.e.a : b.e.b
  const path = []
  while (id !== undefined) {
    path.push(nodes[id])
    id = prev.get(id)
  }
  return [{ x: start.x, z: start.z }, a, ...path.reverse(), b, { x: end.x, z: end.z }]
}

// Barrier spans leave space where slip roads and cross streets join the carriageways.
export const barriers = []
const barrierBins = new Map()
for (const s of segments.filter((s) => s.road === highway)) {
  const count = Math.ceil(s.len / 13),
    len = s.len / count,
    dx = s.dx / s.len,
    dz = s.dz / s.len
  for (let i = 0; i < count; i++)
    for (const side of [-1, 0, 1]) {
      const lane = side * 16.4,
        x = s.a.x + dx * (i + 0.5) * len + dz * lane,
        z = s.a.z + dz * (i + 0.5) * len - dx * lane
      const joined = (buckets.get(key(bin(x), bin(z))) || []).some((other) => {
        if (other.road === highway) return false
        const t = along(x, z, other)
        return (
          Math.hypot(x - other.a.x - t * other.dx, z - other.a.z - t * other.dz) <
          other.road.width / 2 + 9
        )
      })
      if (joined) continue
      const b = { x, z, dx, dz, len: len - 0.34, side }
      barriers.push(b)
      for (let ix = bin(x - 12); ix <= bin(x + 12); ix++)
        for (let iz = bin(z - 12); iz <= bin(z + 12); iz++) {
          const k = key(ix, iz)
          if (!barrierBins.has(k)) barrierBins.set(k, [])
          barrierBins.get(k).push(b)
        }
    }
}
export function barrierClear(x, z, r) {
  return !(barrierBins.get(key(bin(x), bin(z))) || []).some((b) => {
    const dx = x - b.x,
      dz = z - b.z
    return (
      Math.abs(dx * b.dx + dz * b.dz) < b.len / 2 + r &&
      Math.abs(dx * b.dz - dz * b.dx) < (b.side ? 0.12 : 0.41) + r
    )
  })
}
