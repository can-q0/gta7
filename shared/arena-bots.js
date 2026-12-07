import {
  DEFAULT_PRIMARY,
  eyeHeight,
  STEP,
  openFloor,
  wallDistance,
  arenaMap,
  canWalk,
  deployed,
  guns,
  heatAt,
  applyInput,
  flashIntensity,
  smokeBlocksSight
} from './arena.js'
import {
  BOAT_HELM,
  boatLocal,
  boatState,
  boatWorld,
  dryLand,
  isBreakwaterRaider,
  landing,
  landRects,
  nearHelm
} from './breakwater.js'
import {
  blacktop,
  isAttacker,
  nearBombSite,
  nearHeli,
  nearPlantedBomb,
  onCompoundGround
} from './blacktop.js'
import {
  alpine,
  ALPINE_Y_HIGH,
  ALPINE_Y_LOW,
  ALPINE_Y_MID,
  alpineCanStep,
  alpineFloorAt,
  alpineOpen,
  isAlpineAttacker,
  nearAlpineBombSite,
  nearAlpinePlantedBomb
} from './alpine.js'
import {
  blackwater,
  BLACKWATER_APC_FLOOR_Y,
  BLACKWATER_Y_GROUND,
  BLACKWATER_Y_UPPER,
  blackwaterCanStep,
  blackwaterFloorAt,
  blackwaterOpen,
  isBlackwaterAttacker,
  nearBlackwaterBombSite,
  nearBlackwaterPlantedBomb
} from './blackwater.js'
import { angleDelta, clamp } from '../src/random.js'

const isLayeredMap = (map) => map === alpine.id || map === blackwater.id
const safeDryLand = (x, z, m = 0.72) =>
  dryLand(x, z) &&
  dryLand(x + m, z) &&
  dryLand(x - m, z) &&
  dryLand(x, z + m) &&
  dryLand(x, z - m)
const navFloor = (x, z, map, y = 0) =>
  map === alpine.id
    ? alpineOpen(x, z, y) && Math.abs((alpineFloorAt(x, z, y)?.y ?? -99) - y) < 0.3
    : map === blackwater.id
      ? blackwaterOpen(x, z, y) && Math.abs((blackwaterFloorAt(x, z, y)?.y ?? -99) - y) < 0.3
      : openFloor(x, z, map) &&
        (map !== 'breakwater' || safeDryLand(x, z)) &&
        (map !== 'blacktop' || onCompoundGround(x, z))
function clearPath(a, b, map) {
  if (isLayeredMap(map)) {
    const canStep = map === alpine.id ? alpineCanStep : blackwaterCanStep
    const floorAt = map === alpine.id ? alpineFloorAt : blackwaterFloorAt
    const ay = a.y ?? 0,
      by = b.y ?? ay
    const dx = b.x - a.x,
      dz = b.z - a.z
    const dist = Math.hypot(dx, dz)
    if (Math.abs(by - ay) > 0.85 && dist > 6) return false
    const count = Math.max(1, Math.ceil(dist / 0.35))
    let curY = ay
    for (let i = 1; i <= count; i++) {
      const px = a.x + (dx * i) / count
      const pz = a.z + (dz * i) / count
      if (!canStep(px, pz, curY)) return false
      const sup = floorAt(px, pz, curY)
      if (!sup || Math.abs(sup.y - curY) > 0.72) return false
      curY = sup.y
    }
    return Math.abs(curY - by) <= 0.85
  }
  const dx = b.x - a.x,
    dz = b.z - a.z
  const dist = Math.hypot(dx, dz)
  const count = Math.max(1, Math.ceil(dist / 0.3))
  const startSafe = map !== 'breakwater' || safeDryLand(a.x, a.z)
  for (let i = 1; i <= count; i++) {
    const frac = i / count
    const px = a.x + dx * frac
    const pz = a.z + dz * frac
    if (map === 'breakwater' && !startSafe && dist * frac < 0.9) {
      if (!openFloor(px, pz, map) || !dryLand(px, pz)) return false
    } else if (!navFloor(px, pz, map)) {
      return false
    }
  }
  return true
}
const grids = new Map()
function layeredNavData(mapId, levels, ramps, minX, maxX, minZ, maxZ) {
  const grid = []
  const byKey = new Map()
  const keyOf = (x, lvl, z) => `${x},${lvl},${z}`
  const openAt = mapId === alpine.id ? alpineOpen : blackwaterOpen
  const floorAt = mapId === alpine.id ? alpineFloorAt : blackwaterFloorAt
  for (let lvl = 0; lvl < levels.length; lvl++) {
    const y = levels[lvl]
    for (let x = minX; x <= maxX; x += 2) {
      for (let z = minZ; z <= maxZ; z += 2) {
        // Only place grid nodes on genuine flat floor slabs (|floorY - y| < 0.08),
        // never phantom island nodes on/under sloped staircase treads (e.g. Blackwater APC y=0.36 vs stair steps).
        if (openAt(x, z, y) && Math.abs((floorAt(x, z, y)?.y ?? -99) - y) < 0.08) {
          const n = { x, y, z, lvl, links: [] }
          grid.push(n)
          byKey.set(keyOf(x, lvl, z), n)
        }
      }
    }
  }
  for (const n of grid) {
    for (const dx of [-2, 0, 2]) {
      for (const dz of [-2, 0, 2]) {
        if (!dx && !dz) continue
        if (
          dx &&
          dz &&
          (!byKey.get(keyOf(n.x + dx, n.lvl, n.z)) || !byKey.get(keyOf(n.x, n.lvl, n.z + dz)))
        )
          continue
        const other = byKey.get(keyOf(n.x + dx, n.lvl, n.z + dz))
        if (other && clearPath(n, other, mapId)) n.links.push(other)
      }
    }
  }
  const linkPair = (a, b) => {
    if (!a || !b || a === b) return
    if (!a.links.includes(b)) a.links.push(b)
    if (!b.links.includes(a)) b.links.push(a)
  }
  const connectToFloor = (pt, targetY) => {
    let best = null,
      bestD = Infinity
    for (const n of grid) {
      if (Math.abs(n.y - targetY) > 0.35) continue
      const d = (n.x - pt.x) ** 2 + (n.z - pt.z) ** 2
      if (d < bestD && d <= 20 && clearPath(pt, n, mapId)) {
        bestD = d
        best = n
      }
    }
    if (best) linkPair(pt, best)
    for (const n of grid) {
      if (Math.abs(n.y - targetY) > 0.35 || n === best) continue
      const d = (n.x - pt.x) ** 2 + (n.z - pt.z) ** 2
      if (d <= 9 && clearPath(pt, n, mapId)) linkPair(pt, n)
    }
  }
  for (const r of ramps) {
    const dir = Math.sign(r.highEnd - r.lowEnd) || 1
    const lowApproach = { x: r.x, y: r.yLow, z: r.lowEnd - dir * 1.1, links: [] }
    const lowEnd = { x: r.x, y: r.yLow, z: r.lowEnd, links: [] }
    const q1 = {
      x: r.x,
      y: r.yLow + (r.yHigh - r.yLow) * 0.25,
      z: r.lowEnd + (r.highEnd - r.lowEnd) * 0.25,
      links: []
    }
    const mid = { x: r.x, y: (r.yLow + r.yHigh) / 2, z: (r.lowEnd + r.highEnd) / 2, links: [] }
    const q3 = {
      x: r.x,
      y: r.yLow + (r.yHigh - r.yLow) * 0.75,
      z: r.lowEnd + (r.highEnd - r.lowEnd) * 0.75,
      links: []
    }
    const highEnd = { x: r.x, y: r.yHigh, z: r.highEnd, links: [] }
    const highApproach = { x: r.x, y: r.yHigh, z: r.highEnd + dir * 1.1, links: [] }
    const chain = [lowEnd, q1, mid, q3, highEnd]
    for (let i = 0; i < chain.length - 1; i++) linkPair(chain[i], chain[i + 1])
    for (const n of chain) grid.push(n)
    const attachApproach = (endNode, centerApp, targetY, appZ) => {
      if (navFloor(centerApp.x, centerApp.z, mapId, targetY)) {
        grid.push(centerApp)
        linkPair(endNode, centerApp)
        connectToFloor(centerApp, targetY)
      }
      // If a baffle or facing wall sits in front of a staircase end, add side flank approach nodes
      // both ahead (around a central baffle) and laterally beside the landing (e.g. Alpine West Cable Stair).
      if (!navFloor(centerApp.x, centerApp.z, mapId, targetY) || r.w >= 5) {
        const off = Math.min(2.3, Math.max(1.4, r.w * 0.38))
        for (const sx of [-off, off]) {
          const sideEnd = { x: r.x + sx * 0.85, y: targetY, z: endNode.z, links: [] }
          const sideApp = { x: r.x + sx, y: targetY, z: appZ, links: [] }
          if (navFloor(sideApp.x, sideApp.z, mapId, targetY) && clearPath(endNode, sideApp, mapId)) {
            if (navFloor(sideEnd.x, sideEnd.z, mapId, targetY)) {
              grid.push(sideEnd, sideApp)
              linkPair(endNode, sideEnd)
              linkPair(sideEnd, sideApp)
              connectToFloor(sideApp, targetY)
            } else {
              grid.push(sideApp)
              linkPair(endNode, sideApp)
              connectToFloor(sideApp, targetY)
            }
          }
        }
        // Lateral exits right off the open landing when a wall directly faces the stair end
        const latOff = r.w / 2 + 1.15
        for (const sx of [-latOff, latOff]) {
          const latApp = { x: r.x + sx, y: targetY, z: endNode.z, links: [] }
          if (navFloor(latApp.x, latApp.z, mapId, targetY) && clearPath(endNode, latApp, mapId)) {
            grid.push(latApp)
            linkPair(endNode, latApp)
            connectToFloor(latApp, targetY)
          }
        }
      }
    }
    attachApproach(lowEnd, lowApproach, r.yLow, r.lowEnd - dir * 1.1)
    attachApproach(highEnd, highApproach, r.yHigh, r.highEnd + dir * 1.1)
    // Only fall back to direct end-to-floor links if no approach node connected cleanly;
    // otherwise bots enter/exit strictly through the open center approach (never cutting across stairwell guardrails!).
    if (lowEnd.links.length <= 1) connectToFloor(lowEnd, r.yLow)
    if (highEnd.links.length <= 1) connectToFloor(highEnd, r.yHigh)
  }
  for (let i = 0; i < grid.length; i++) {
    const n = grid[i]
    n.idx = i
    n.costs = n.links.map((o) => Math.hypot(o.x - n.x, (o.y ?? 0) - (n.y ?? 0), o.z - n.z))
  }
  return { grid, byPosition: byKey, startX: minX, startZ: minZ, layered: true }
}
function navData(map) {
  if (grids.has(map)) return grids.get(map)
  if (map === alpine.id) {
    const data = layeredNavData(alpine.id, [ALPINE_Y_LOW, ALPINE_Y_MID, ALPINE_Y_HIGH], alpine.ramps, -33, 33, -31, 33)
    grids.set(map, data)
    return data
  }
  if (map === blackwater.id) {
    const data = layeredNavData(
      blackwater.id,
      [BLACKWATER_Y_GROUND, BLACKWATER_APC_FLOOR_Y, BLACKWATER_Y_UPPER],
      blackwater.ramps,
      -41,
      41,
      -37,
      43
    )
    grids.set(map, data)
    return data
  }
  const yard = arenaMap(map),
    grid = [],
    byPosition = new Map(),
    startX = (yard.minX ?? -yard.x) + 1,
    endX = yard.maxX ?? yard.x,
    startZ = (yard.minZ ?? -yard.z) + 1,
    endZ = yard.maxZ ?? yard.z
  for (let x = startX; x < endX; x += 2)
    for (let z = startZ; z < endZ; z += 2)
      if (navFloor(x, z, map)) {
        const n = { x, z, links: [] }
        grid.push(n)
        byPosition.set(x + ',' + z, n)
      }
  for (const n of grid)
    for (const dx of [-2, 0, 2])
      for (const dz of [-2, 0, 2]) {
        const other = byPosition.get(n.x + dx + ',' + (n.z + dz))
        if (other && other !== n && clearPath(n, other, map)) n.links.push(other)
      }
  for (let i = 0; i < grid.length; i++) {
    const n = grid[i]
    n.idx = i
    n.costs = n.links.map((o) => Math.hypot(o.x - n.x, o.z - n.z))
  }
  const data = { grid, byPosition, startX, startZ }
  grids.set(map, data)
  return data
}
function localGridNodes(p, radius, map) {
  const data = navData(map)
  if (data.layered) {
    const py = p.y ?? 0
    const r2 = radius * radius
    const out = []
    for (const n of data.grid) {
      if (Math.abs((n.y ?? 0) - py) > 1.45) continue
      const d = (n.x - p.x) ** 2 + (n.z - p.z) ** 2
      if (d <= r2) out.push(n)
    }
    return out
  }
  const { byPosition, startX, startZ } = data
  const gx = startX + Math.round((p.x - startX) / 2) * 2
  const gz = startZ + Math.round((p.z - startZ) / 2) * 2
  const span = Math.ceil(radius / 2) * 2
  const out = []
  for (let dx = -span; dx <= span; dx += 2)
    for (let dz = -span; dz <= span; dz += 2) {
      const n = byPosition.get(gx + dx + ',' + (gz + dz))
      if (n) out.push(n)
    }
  return out
}
function nearestNavNode(p, map, requireClear = true) {
  const { grid, layered } = navData(map)
  let best = null,
    bestD = Infinity
  const py = p.y ?? 0
  for (const n of localGridNodes(p, layered ? 8 : 6, map)) {
    if (!n.links.length) continue
    const d = (n.x - p.x) ** 2 + (n.z - p.z) ** 2 + ((n.y ?? 0) - py) ** 2 * 6
    if (d <= (layered ? 64 : 36) && d < bestD && (!requireClear || clearPath(p, n, map))) {
      bestD = d
      best = n
    }
  }
  if (!best && (layered || !requireClear)) {
    for (const n of grid) {
      if (!n.links.length) continue
      const d = (n.x - p.x) ** 2 + (n.z - p.z) ** 2 + ((n.y ?? 0) - py) ** 2 * 9
      if (d < bestD) {
        bestD = d
        best = n
      }
    }
  }
  return best
}
function directSegmentCongested(start, goal, map, busy) {
  if (!busy) return false
  const dist = Math.hypot(goal.x - start.x, goal.z - start.z)
  if (dist < 6.5) return false
  const sy = start.y ?? 0,
    gy = goal.y ?? sy
  const samples = Math.min(8, Math.max(2, Math.floor(dist / 3)))
  for (let i = 1; i < samples; i++) {
    const t = i / samples
    const sample = {
      x: start.x + (goal.x - start.x) * t,
      y: sy + (gy - sy) * t,
      z: start.z + (goal.z - start.z) * t
    }
    const n = nearestNavNode(sample, map, false)
    if (n && busy[n.idx] >= 3.2) return true
  }
  return false
}
function route(start, goal, map, navCtx = null) {
  const { grid, layered } = navData(map)
  const busy = navCtx?.busy || null
  const preferX = navCtx?.preferX ?? null
  const preferWeight = navCtx?.preferWeight ?? 0
  const gy = goal.y ?? 0
  if (!navFloor(goal.x, goal.z, map, gy)) {
    let nearest = null,
      best = Infinity
    const pool = localGridNodes(goal, 10, map)
    for (const n of pool.length ? pool : grid) {
      const d = (n.x - goal.x) ** 2 + (n.z - goal.z) ** 2 + ((n.y ?? 0) - gy) ** 2 * 9
      if (d < best) {
        best = d
        nearest = n
      }
    }
    if (!nearest) return []
    goal = nearest
  }
  if (clearPath(start, goal, map) && !directSegmentCongested(start, goal, map, busy)) return [goal]
  const a = nearestNavNode(start, map, true),
    b = nearestNavNode(goal, map, true)
  if (!a || !b) return []
  if (a === b) return [{ x: goal.x, y: goal.y ?? b.y ?? 0, z: goal.z }]

  // Weighted A* with soft teammate-corridor congestion costs so squadmates naturally split onto parallel lanes.
  const count = grid.length
  const gScore = new Float32Array(count)
  gScore.fill(Infinity)
  const cameFrom = new Int32Array(count)
  cameFrom.fill(-1)
  const closed = new Uint8Array(count)

  // Compact binary min-heap storing (nodeIdx, fScore)
  const heapNodes = []
  const heapF = []
  const heapPush = (idx, f) => {
    let i = heapNodes.length
    heapNodes.push(idx)
    heapF.push(f)
    while (i > 0) {
      const p = (i - 1) >> 1
      if (heapF[p] <= f) break
      heapNodes[i] = heapNodes[p]
      heapF[i] = heapF[p]
      i = p
    }
    heapNodes[i] = idx
    heapF[i] = f
  }
  const heapPop = () => {
    const top = heapNodes[0]
    const lastN = heapNodes.pop()
    const lastF = heapF.pop()
    if (heapNodes.length > 0) {
      let i = 0
      const len = heapNodes.length
      while (true) {
        let l = (i << 1) + 1
        if (l >= len) break
        let s = l
        const r = l + 1
        if (r < len && heapF[r] < heapF[l]) s = r
        if (lastF <= heapF[s]) break
        heapNodes[i] = heapNodes[s]
        heapF[i] = heapF[s]
        i = s
      }
      heapNodes[i] = lastN
      heapF[i] = lastF
    }
    return top
  }

  const hOf = (n) =>
    layered
      ? Math.hypot(b.x - n.x, (b.y ?? 0) - (n.y ?? 0), b.z - n.z)
      : Math.hypot(b.x - n.x, b.z - n.z)

  gScore[a.idx] = 0
  heapPush(a.idx, hOf(a))

  while (heapNodes.length > 0) {
    const uIdx = heapPop()
    if (closed[uIdx]) continue
    if (uIdx === b.idx) break
    closed[uIdx] = 1
    const u = grid[uIdx]
    const uG = gScore[uIdx]
    const links = u.links
    const costs = u.costs
    for (let k = 0; k < links.length; k++) {
      const v = links[k]
      const vIdx = v.idx
      if (closed[vIdx]) continue
      let cong = busy ? busy[vIdx] : 0
      if (cong > 0) {
        // Damp congestion right at start/goal so bots exit spawns & converge on bomb sites cleanly.
        const dStart = (v.x - a.x) ** 2 + (v.z - a.z) ** 2
        const dGoal = (v.x - b.x) ** 2 + (v.z - b.z) ** 2
        if (dStart < 6.25) cong *= 0.2
        else if (dGoal < 10.24) cong *= 0.25
      }
      const laneBias = preferX != null ? Math.abs(v.x - preferX) * preferWeight : 0
      const candG = uG + costs[k] + cong + laneBias
      if (candG < gScore[vIdx]) {
        gScore[vIdx] = candG
        cameFrom[vIdx] = uIdx
        heapPush(vIdx, candG + hOf(v))
      }
    }
  }

  if (cameFrom[b.idx] === -1) return []
  const path = [{ x: goal.x, y: goal.y ?? b.y ?? 0, z: goal.z }]
  for (let cur = b.idx; cur !== -1; cur = cameFrom[cur]) {
    path.push(grid[cur])
    if (cur === a.idx) break
  }
  return path.reverse()
}

const skills = {
  easy: { reaction: 720, turn: 2.5, error: 0.063, memory: 2000, burst: 310, pause: 760, pace: 0.7 },
  medium: {
    reaction: 450,
    turn: 3.6,
    error: 0.032,
    memory: 3700,
    burst: 370,
    pause: 430,
    pace: 0.9
  },
  hard: { reaction: 240, turn: 4.8, error: 0.015, memory: 5400, burst: 310, pause: 220, pace: 1 }
}
const heading = (a, b) => -Math.atan2(b.x - a.x, a.z - b.z)
const distance = (a, b) => Math.hypot(b.x - a.x, b.z - a.z)
const distance3 = (a, b) => Math.hypot(b.x - a.x, (b.y ?? 0) - (a.y ?? 0), b.z - a.z)
const point = (x, z, y = 0) => ({ x, y, z })

// Assign each squadmate a unique lane index 0..(count-1) that stays stable during a round
// and rotates cleanly between rounds so teammates split across separate routes.
function assignLane(s, bot, count = 5) {
  const squad = s.players
    .filter((p) => p.team === bot.team)
    .sort((a, b) => a.slot - b.slot)
  const rank = Math.max(0, squad.findIndex((p) => p.id === bot.id))
  const roundOffset = ((s.round || 1) - 1) * 2
  return (rank + roundOffset) % count
}

function lanePreferX(s, bot, lane) {
  const idx = ((lane ?? 0) % 5 + 5) % 5
  if (s.map === blackwater.id) return [-28, 28, -15, 16, 0][idx]
  if (s.map === alpine.id) return [24, -25, 0, 29, -8][idx]
  if (s.map === blacktop.id) return [-30, 30, -8, 12, 0][idx]
  if (s.map === landing.id) return [-19, 16, -38, 39, -1][idx]
  return [-6, 6, -17.2, 17.2, 0][idx]
}

// Helper for defender retake flank offsets around a planted bomb.
function retakeOffsetPoint(bomb, lane, mapId, radius = 8) {
  const offsets = [
    [-radius, 0],
    [radius, 0],
    [0, radius],
    [0, -radius],
    [-radius * 0.72, radius * 0.72]
  ]
  const [ox, oz] = offsets[((lane ?? 0) % offsets.length + offsets.length) % offsets.length]
  const cand = point(bomb.x + ox, bomb.z + oz, bomb.y ?? 0)
  return navFloor(cand.x, cand.z, mapId, cand.y) ? cand : point(bomb.x, bomb.z, bomb.y ?? 0)
}

// Patrol landmarks come from the map. Every squadmate gets a genuinely separate multi-waypoint route.
function patrol(s, bot, assignedLane = null) {
  const lane = assignedLane != null ? ((assignedLane % 5) + 5) % 5 : assignLane(s, bot, 5)
  const effectiveTeam = s.sidesSwapped ? 1 - bot.team : bot.team
  const front = effectiveTeam ? 1 : -1

  if (s.map === blackwater.id) {
    const siteA = blackwater.sites[0]
    const siteB = blackwater.sites[1]
    const atk = isBlackwaterAttacker(s, bot)
    if (atk) {
      // 5 genuinely distinct Blackwater attack routes (West L1, East L1, West L2 Catwalk, East L2 Pipe/Bridge, Center Courtyard)
      const routes = [
        [
          point(-19.0, 18.0, BLACKWATER_Y_GROUND), // Industrial Hall South gate
          point(-34.0, 2.0, BLACKWATER_Y_GROUND), // Industrial Hall West lane
          point(siteA.x + 1.8, siteA.z, BLACKWATER_Y_GROUND), // Site A Turbine Floor
          point(-33.0, -24.0, BLACKWATER_Y_GROUND), // Panoramic Terrace West exit
          point(-8.0, -26.0, BLACKWATER_Y_GROUND) // Terrace North push
        ],
        [
          point(19.0, 18.0, BLACKWATER_Y_GROUND), // Maintenance Workshop South gate
          point(32.0, 0.0, BLACKWATER_Y_GROUND), // Maintenance East aisle
          point(24.0, -18.0, BLACKWATER_Y_GROUND), // Maintenance North door
          point(22.0, -24.0, BLACKWATER_Y_GROUND), // Operations Lobby L1
          point(siteB.x, siteB.z + 3.0, BLACKWATER_Y_UPPER) // Operations L2 Site B
        ],
        [
          point(-19.0, 18.0, BLACKWATER_Y_GROUND), // Industrial Hall South gate -> Stair #1
          point(-34.0, 16.0, BLACKWATER_Y_UPPER), // Industrial South Crane Balcony L2
          point(-15.0, 1.0, BLACKWATER_Y_UPPER), // Industrial Hall East Catwalk L2
          point(-11.0, -22.5, BLACKWATER_Y_UPPER), // Panoramic Terrace Overlook L2
          point(6.0, -24.0, BLACKWATER_Y_UPPER) // Operations L2 West flank
        ],
        [
          point(19.0, 18.0, BLACKWATER_Y_GROUND), // Maintenance South gate -> Stair #3
          point(32.0, 14.0, BLACKWATER_Y_UPPER), // Maintenance South Control Loft L2
          point(15.5, 1.0, BLACKWATER_Y_UPPER), // Maintenance L2 Pipe Gallery
          point(0.0, -1.0, BLACKWATER_Y_UPPER), // Upper Crossover Bridge L2
          point(siteB.x, siteB.z + 3.0, BLACKWATER_Y_UPPER) // Operations L2 Site B
        ],
        [
          point(0.0, 18.0, BLACKWATER_Y_GROUND), // Central Courtyard South entry
          point(0.0, 6.0, BLACKWATER_Y_GROUND), // Central Courtyard Mid
          point(-2.0, -14.0, BLACKWATER_Y_GROUND), // Central Courtyard North
          point(6.0, -24.0, BLACKWATER_Y_GROUND), // Operations West Lobby L1
          point(siteA.x + 1.8, siteA.z, BLACKWATER_Y_GROUND) // Rotate to Site A
        ]
      ]
      return routes[lane]
    }
    // 5 distinct Blackwater defender patrol sectors across both floors
    const defRoutes = [
      [
        point(-24.0, -1.0, BLACKWATER_Y_GROUND), // Industrial Hall Site A
        point(-24.0, 10.0, BLACKWATER_Y_GROUND), // Industrial Hall South watch
        point(-23.0, -12.0, BLACKWATER_Y_GROUND) // Industrial Hall North watch
      ],
      [
        point(24.0, -25.0, BLACKWATER_Y_UPPER), // Operations L2 Site B
        point(36.0, -25.0, BLACKWATER_Y_UPPER), // Operations East desk
        point(18.0, -24.0, BLACKWATER_Y_UPPER) // Operations West entry
      ],
      [
        point(-15.0, 1.0, BLACKWATER_Y_UPPER), // Industrial Hall L2 Catwalk
        point(-11.0, -22.5, BLACKWATER_Y_UPPER), // Panoramic Terrace L2 Overlook
        point(-28.0, -28.0, BLACKWATER_Y_GROUND) // Panoramic Terrace L1 West
      ],
      [
        point(28.0, -6.0, BLACKWATER_Y_GROUND), // Maintenance Workshop Mid L1
        point(22.0, 12.0, BLACKWATER_Y_GROUND), // Maintenance South gate watch
        point(15.5, 1.0, BLACKWATER_Y_UPPER) // Maintenance L2 Pipe Gallery
      ],
      [
        point(0.0, -1.0, BLACKWATER_Y_UPPER), // Upper Crossover Bridge L2
        point(0.0, -14.0, BLACKWATER_Y_GROUND), // Central Courtyard North
        point(6.0, 6.0, BLACKWATER_Y_GROUND) // Central Courtyard South-East
      ]
    ]
    return defRoutes[lane]
  }

  if (s.map === alpine.id) {
    const siteA = alpine.sites[0]
    const siteB = alpine.sites[1]
    const atk = isAlpineAttacker(s, bot)
    if (atk) {
      // 5 distinct 3-tier Alpine attack routes (East Skybridge L2, West Power L1, Maint B1, Far East Comms L1, Center Courtyard L1)
      const routes = [
        [
          point(25, 10, ALPINE_Y_HIGH), // Observation Deck L2
          point(10, 5, ALPINE_Y_HIGH), // Skybridge East L2
          point(0, -4, ALPINE_Y_HIGH), // Skybridge North Spur L2
          point(siteA.x, siteA.z + 2.4, ALPINE_Y_HIGH) // Command L2 Site A
        ],
        [
          point(-24, 15, ALPINE_Y_MID), // West Courtyard Apron (open landing west of West Cable Stair)
          point(siteB.x + 3.0, siteB.z, ALPINE_Y_MID), // Power Station Site B
          point(-24, -16, ALPINE_Y_MID), // Power North Alley
          point(siteA.x, siteA.z + 2.4, ALPINE_Y_HIGH) // Command L2 Site A
        ],
        [
          point(4, 14, ALPINE_Y_MID), // South Courtyard approach -> Maint Stair
          point(6, 4, ALPINE_Y_LOW), // Maintenance Workshop B1 South
          point(0, -4, ALPINE_Y_LOW), // Maintenance Workshop B1 Center
          point(-7, -15, ALPINE_Y_LOW), // North Maint Landing -> Command Stair
          point(siteA.x - 4, siteA.z + 2.4, ALPINE_Y_HIGH) // Command L2 West flank
        ],
        [
          point(14, 6, ALPINE_Y_MID), // Center Stair -> East Courtyard L1
          point(30, -6, ALPINE_Y_MID), // Comms Tower Plaza East L1
          point(20, -14, ALPINE_Y_MID), // Command East Approach L1
          point(15, -24, ALPINE_Y_HIGH), // Command East Stair top L2
          point(siteA.x + 4, siteA.z + 2.4, ALPINE_Y_HIGH) // Command L2 East flank
        ],
        [
          point(0, 10, ALPINE_Y_MID), // Center Grand Stair -> Courtyard L1
          point(-8, 2, ALPINE_Y_MID), // Central Snow Courtyard West
          point(-12, -14, ALPINE_Y_MID), // Command Lobby West L1
          point(-15, -24, ALPINE_Y_HIGH), // Command West Stair top L2
          point(siteA.x, siteA.z + 2.4, ALPINE_Y_HIGH)
        ]
      ]
      return routes[lane]
    }
    // 5 distinct 3-tier Alpine defender patrol sectors
    const defRoutes = [
      [
        point(-4, -18, ALPINE_Y_HIGH), // Command L2 Site A West
        point(5, -18, ALPINE_Y_HIGH), // Command L2 Site A East
        point(0, -6, ALPINE_Y_HIGH) // Skybridge North Spur watch
      ],
      [
        point(-24, 0, ALPINE_Y_MID), // Power Station Site B
        point(-22, 6, ALPINE_Y_MID), // Power Station South Hall
        point(-20, -4, ALPINE_Y_HIGH) // Power Upper Catwalk L2
      ],
      [
        point(6, 5, ALPINE_Y_HIGH), // Skybridge East L2
        point(24, 9, ALPINE_Y_HIGH), // Observation Deck L2
        point(-6, 5, ALPINE_Y_HIGH) // Skybridge West L2
      ],
      [
        point(0, -2, ALPINE_Y_LOW), // Maintenance Workshop B1
        point(-18, 0, ALPINE_Y_LOW), // West Power Service Tunnel B1
        point(16, -2, ALPINE_Y_LOW) // East Comms Cable Tunnel B1
      ],
      [
        point(28, -6, ALPINE_Y_MID), // Comms Tower Plaza L1
        point(12, -8, ALPINE_Y_MID), // East Courtyard L1
        point(-6, -8, ALPINE_Y_MID) // Center Courtyard North L1
      ]
    ]
    return defRoutes[lane]
  }

  if (s.map === blacktop.id) {
    const core = blacktop.sites[0]
    if (isAttacker(s, bot)) {
      // 5 distinct Blacktop compound approach/flank routes around Reactor Core
      const routes = [
        [point(-30, 10), point(-30, -6), point(-16, -6), point(-8, -16)], // West Fuel Farm flank
        [point(30, 12), point(30, -6), point(16, -6), point(8, -16)], // East Apron flank
        [point(-8, 16), point(-10, 4), point(-4, -1), point(core.x, core.z)], // South-West Courtyard push
        [point(12, 16), point(10, 4), point(5, -1), point(core.x, core.z)], // South-East Courtyard push
        [point(-18, -28), point(0, -26), point(18, -28), point(0, -18)] // North Hangars / Command wrap
      ]
      return routes[lane]
    }
    // 5 distinct Blacktop defender sector patrols
    const defRoutes = [
      [point(-16, -6), point(-28, -8), point(-16, 4)], // West Fuel Farm / West Core
      [point(16, -6), point(28, -8), point(16, 4)], // East Apron / East Core
      [point(-6, 16), point(8, 14), point(0, 6)], // South Courtyard approach
      [point(-12, -26), point(12, -26), point(0, -18)], // North Command / Hangars
      [point(-26, 26), point(0, 20), point(26, 26)] // Outer South perimeter scout
    ]
    return defRoutes[lane]
  }

  if (s.map !== landing.id) {
    // Drydock: 5 genuinely separate lanes spanning the full 40m width (West-Mid, East-Mid, Far West, Far East, Center Split)
    // Every route finishes by sweeping both enemy spawn bays so solo/endgame fights never stall.
    const routes = [
      [
        [-5.6, -front * 14],
        [-5.6, -front * 4],
        [-5.6, front * 6],
        [-6.0, front * 20.5],
        [6.0, front * 20.5],
        [15.5, front * 4]
      ],
      [
        [5.6, -front * 14],
        [5.6, -front * 4],
        [5.6, front * 6],
        [6.0, front * 20.5],
        [-6.0, front * 20.5],
        [-15.5, front * 4]
      ],
      [
        [-17.2, -front * 14],
        [-17.2, -front * 2],
        [-17.2, front * 10],
        [-14.0, front * 20.5],
        [0.0, front * 21.0],
        [14.0, front * 20.5]
      ],
      [
        [17.2, -front * 14],
        [17.2, -front * 2],
        [17.2, front * 10],
        [14.0, front * 20.5],
        [0.0, front * 21.0],
        [-14.0, front * 20.5]
      ],
      [
        [0.0, -front * 14],
        [-4.8, -front * 4],
        [4.8, front * 4],
        [0.0, front * 21.0],
        [-14.0, front * 14],
        [14.0, front * 14]
      ]
    ]
    return routes[lane].map(([x, z]) => point(x, z))
  }

  // Breakwater: 5 distinct harbor lanes for Raiders and 5 distinct coastal sectors for Defenders
  if (!isBreakwaterRaider(s, bot)) {
    const defRoutes = [
      [point(-8, landing.piers[0].tip - 2), point(-11, 2), point(-14, -18)], // Pier 01 overlook & West Yard
      [point(15, landing.piers[1].tip - 2), point(14, -4), point(24, -22)], // Pier 02 overlook & East Alley
      [point(-34, 4), point(-38, -16), point(-28, -38)], // Far West coastal flank
      [point(40, -6), point(47, -24), point(39, -46)], // Far East seawall & Pier 03
      [point(1, 4), point(0, -14), point(-8, -30)] // Center dispatch crossfire
    ]
    return defRoutes[lane]
  }
  const raiderRoutes = [
    [point(-19, 6), point(-19, -18), point(-24, -46), point(-6, -59), point(18, -50)], // West Yard / Watchtower
    [point(14, 6), point(14, -12), point(26, -20), point(22, -45), point(0, -60)], // East Yard Alley
    [point(-30, 2), point(-39, -15), point(-38, -42), point(-26, -58), point(0, -60)], // Far West coastal flank
    [point(30, 3), point(39, -18), point(39, -38), point(37, -56), point(16, -60)], // Far East seawall flank
    [point(-1, 4), point(-1, -14), point(-9, -31), point(2, -46), point(-8, -60)] // Center Dispatch push
  ]
  return raiderRoutes[lane]
}

function clearSight(origin, x, y, z, map) {
  const dx = x - origin[0],
    dy = y - origin[1],
    dz = z - origin[2]
  const range = Math.hypot(dx, dy, dz)
  return range < 0.001 || wallDistance(origin, [dx / range, dy / range, dz / range], map) >= range
}
function visibleContact(s, bot, current, now, settled) {
  if (flashIntensity(bot, now) > 0.42) return null
  let best = null,
    bestScore = Infinity
  const eye = [bot.x, bot.y + eyeHeight(bot), bot.z]
  for (const p of s.players) {
    if (p.team === bot.team || !p.hp || !deployed(s, p, now)) continue
    // Armored helicopter cockpit shields pilots; bots don't snipe airborne riders before touchdown.
    if (p.piloting) continue
    if (p.inHeli && s.heli && s.heli.y > 3.5) continue
    const range = distance(bot, p),
      yaw = heading(bot, p)
    if (s.map === blacktop.id && range > 56) continue
    if (Math.abs(angleDelta(bot.yaw, yaw)) > 0.95) continue
    // Try the torso first, then the head for a player peeking over low cover.
    const precise = settled && p.id === current && range < 28
    const vFov = isLayeredMap(s.map) ? 0.95 : 0.63
    for (const height of precise ? [1.04, 0.79] : [0.79, 1.02]) {
      const y = p.y + eyeHeight(p) * height
      if (
        Math.abs(Math.atan2(y - eye[1], range) - bot.pitch) > vFov ||
        !clearSight(eye, p.x, y, p.z, s.map) ||
        smokeBlocksSight(s, eye, [p.x, y, p.z], now)
      )
        continue
      const score = range * (p.id === current ? 0.65 : 1)
      if (score < bestScore) {
        bestScore = score
        best = { id: p.id, x: p.x, y, floorY: p.y ?? 0, z: p.z, range, yaw }
      }
      break
    }
  }
  return best
}
function nearbyCover(bot, threat, map) {
  let best = null,
    nearest = 64
  for (const n of localGridNodes(bot, 8, map)) {
    const d = (bot.x - n.x) ** 2 + (bot.z - n.z) ** 2
    if (d < 1 || d >= nearest || !clearPath(bot, n, map)) continue
    if (!clearSight([threat.x, threat.y, threat.z], n.x, (n.y ?? 0) + 1.4, n.z, map)) {
      best = n
      nearest = d
    }
  }
  return best
}
function steer(cmd, from, to, speed) {
  const delta = heading(from, to) - cmd.yaw
  cmd.forward = Math.cos(delta) * speed
  cmd.side = -Math.sin(delta) * speed
}
const botDockRoutes = [
  { waypoints: [point(-8, 27.4)], shore: point(-8, 21.8) },
  { waypoints: [point(15, 34), point(15, 23.4)], shore: point(15, 17.8) },
  { waypoints: [point(68, 42), point(68, -24), point(60.4, -24)], shore: point(54.8, -24) },
  { waypoints: [point(62, 24), point(47.4, -6)], shore: point(41.8, -6) },
  { waypoints: [point(-22, 34), point(-22, 14.4)], shore: point(-22, 8.8) }
]
function botDockRoute(round) {
  return botDockRoutes[Math.max(0, (round || 1) - 1) % botDockRoutes.length]
}
function nearestLandTarget(p) {
  let best = null,
    bestD = Infinity
  for (const r of landRects) {
    const halfW = Math.max(0.5, r.w / 2 - 1.1)
    const halfD = Math.max(0.5, r.d / 2 - 1.1)
    const cx = clamp(p.x, r.x - halfW, r.x + halfW)
    const cz = clamp(p.z, r.z - halfD, r.z + halfD)
    const d = Math.hypot(cx - p.x, cz - p.z)
    if (d < bestD) {
      bestD = d
      best = point(cx, cz)
    }
  }
  return best || point(-8, landing.piers[0].tip - 1.2)
}
const boatExitLocalPoints = [
  [0, -4.0],
  [-1.55, -2.5],
  [1.55, -2.5],
  [-1.95, 0],
  [1.95, 0],
  [-1.95, 2.8],
  [1.95, 2.8],
  [0, 3.8]
]
function boatDockExit(boat) {
  let best = null
  for (const [lx, lz] of boatExitLocalPoints) {
    const edge = boatWorld(boat, lx, lz)
    const shore = nearestLandTarget(edge)
    const gap = distance(edge, shore)
    if (!best || gap < best.gap) {
      best = { lx, lz, edge, shore, gap }
    }
  }
  return best
}
function landAhead(from, to, reach = 2.6) {
  const d = distance(from, to)
  if (!d) return dryLand(from.x, from.z)
  const step = Math.min(d, reach)
  return dryLand(from.x + ((to.x - from.x) / d) * step, from.z + ((to.z - from.z) / d) * step)
}
export class ArenaBot {
  constructor() {
    this.round = -1
  }
  blacktopInput(s, bot, cmd, skill, level, now) {
    this.blacktopGoal = null
    const heli = s.heli,
      bomb = s.bomb,
      atk = isAttacker(s, bot)
    if (!heli || !bomb) return null
    if (bot.extracted) return cmd

    const aliveTeam = s.players
      .filter((p) => p.team === bot.team && p.hp > 0 && !p.extracted)
      .sort((a, b) => a.slot - b.slot)
    const botIdx = aliveTeam.findIndex((p) => p.id === bot.id)
    const hasHumanAlly = aliveTeam.some((p) => !p.bot)
    const targetPad = blacktop.pads[(s.round - 1) % blacktop.pads.length]
    const targetSite = blacktop.sites[(s.round - 1) % blacktop.sites.length]

    // 1. HELICOPTER PILOT LOGIC (Attackers)
    if (atk && bot.inHeli && bot.piloting && heli.pilot === bot.id) {
      // Phase A: Bomb already planted -> wait briefly for boarding teammates, then climb & extract!
      if (bomb.state === 'planted') {
        const fuseLeft = (bomb.detonateAt - now) / 1000
        const teammatesOutside = aliveTeam.filter((p) => !p.inHeli && p.id !== bot.id)
        const waitMore =
          heli.landed &&
          teammatesOutside.length > 0 &&
          fuseLeft > 15 &&
          heli.hp > 220 &&
          now - (bomb.plantedAt || now) < 6500
        if (waitMore) {
          cmd.yaw = heli.yaw || 0
          return cmd
        }
        // Pick the closest open extraction boundary (South/East/North/West)
        const exPoints = [
          point(heli.x, 102),
          point(102, heli.z),
          point(heli.x, -102),
          point(-102, heli.z)
        ]
        const exGoal = exPoints.reduce((a, b) => (distance(heli, a) < distance(heli, b) ? a : b))
        const desiredYaw = heading(heli, exGoal)
        const err = angleDelta(heli.yaw || 0, desiredYaw)
        cmd.yaw = heli.yaw || 0
        cmd.up = heli.y < 11
        cmd.down = heli.y > 16
        cmd.side = clamp(-err * 2.1, -1, 1)
        cmd.forward = heli.y < 3.0 ? 0.25 : Math.abs(err) > 1.1 ? 0.35 : 1
        return cmd
      }
      // Phase B: Infil -> fly to target landing pad and touch down smoothly
      const dist = distance(heli, targetPad)
      if (heli.landed && dist < 8.5) {
        // Landed at LZ! Step out to guard heli (or go plant if solo)
        cmd.drive = true
        return cmd
      }
      const desiredYaw = heading(heli, targetPad)
      const err = angleDelta(heli.yaw || 0, desiredYaw)
      cmd.yaw = heli.yaw || 0
      if (dist > 10) {
        cmd.up = heli.y < 10
        cmd.down = heli.y > 14
        cmd.side = clamp(-err * 2.0, -1, 1)
        cmd.forward = Math.abs(err) > 1.1 ? 0.35 : dist > 22 ? 1 : 0.65
      } else {
        cmd.side = clamp(-err * 1.4, -1, 1)
        cmd.forward = dist > 3.2 ? 0.32 : 0
        cmd.down = true
      }
      return cmd
    }

    // 2. PASSENGER INSIDE HELICOPTER (Attackers)
    if (atk && bot.inHeli) {
      // If bomb isn't planted yet and heli is landed/hovering low over compound, jump out!
      if (bomb.state === 'carried' && heli.y <= 2.4 && onCompoundGround(heli.x, heli.z)) {
        cmd.drive = true
        return cmd
      }
      // If nobody is piloting and no human is aboard, step into pilot seat!
      if (!heli.pilot && !hasHumanAlly) {
        heli.pilot = bot.id
        bot.piloting = true
        return cmd
      }
      // Otherwise look toward compound and engage visible defenders from cabin doors
      return null
    }

    // 3. ATTACKER ON GROUND — TACTICAL ROLES (Pilot/Guard, Planter, 2 Cover Escorts)
    if (atk) {
      const wantExfil = bomb.state === 'planted' && !heli.destroyed && !heli.extracted
      // Role assignment among ground attacker bots:
      // - If bomb is planted: pilot/guard (or closest attacker if no pilot) sprints to heli to fly out!
      // - While bomb is carried: if >=2 attackers, last bot guards the heli while others push & plant!
      const closestToHeli = aliveTeam.reduce(
        (best, p) => (!best || distance(p, heli) < distance(best, heli) ? p : best),
        null
      )
      const isHeliGuard =
        !wantExfil &&
        aliveTeam.length >= 2 &&
        botIdx === aliveTeam.length - 1 &&
        !heli.destroyed &&
        onCompoundGround(heli.x, heli.z)
      const shouldBoardHeli =
        wantExfil &&
        (!heli.pilot ? closestToHeli?.id === bot.id || botIdx === aliveTeam.length - 1 : heli.landed)

      if (shouldBoardHeli && heli.y <= 2.8) {
        if (nearHeli(bot, s)) {
          cmd.drive = true
          return cmd
        }
        const dir = this.navigate(cmd, bot, point(heli.x, heli.z), s, 1, now)
        const contact = visibleContact(s, bot, this.target, now, false)
        const look = contact ? contact.yaw : dir ?? cmd.yaw
        cmd.yaw = bot.yaw + clamp(angleDelta(bot.yaw, look), -skill.turn * STEP, skill.turn * STEP)
        return cmd
      }

      // Planting the bomb at Reactor Core: only 1 designated Planter pushes directly to plant;
      // other ground attackers take their own distinct compound flank routes!
      if (bomb.state === 'carried' && !isHeliGuard) {
        const inSite = nearBombSite(bot, s)
        const planterBusy = bomb.planterId && bomb.planterId !== bot.id
        if (inSite && !planterBusy) {
          const threat = visibleContact(s, bot, this.target, now, false)
          // Plant if clear or already started planting and threat isn't point-blank
          if (!threat || threat.range > 13 || bomb.planterId === bot.id) {
            cmd.interact = true
            cmd.forward = cmd.side = 0
            return cmd
          }
        }
        const groundBots = aliveTeam.filter((p) => p.bot && !p.inHeli)
        const planterBot = groundBots[0]
        const isPlanter = planterBot && planterBot.id === bot.id
        if (!inSite && !planterBusy && isPlanter) {
          this.blacktopGoal = point(targetSite.x, targetSite.z)
          this.urgentObjective = true
        }
        // Non-planters keep blacktopGoal = null so they execute their separate multi-waypoint patrol flank!
      } else if (isHeliGuard) {
        // Clever strategy: stay near the helicopter guarding exfil until bomb is planted!
        this.blacktopGoal = point(
          clamp(heli.x + (heli.x > 0 ? -4.5 : 4.5), -48, 48),
          clamp(heli.z + (heli.z > 0 ? -4.5 : 4.5), -48, 48)
        )
      } else if (bomb.state === 'planted') {
        // Spread across 5 distinct cover angles around the planted bomb
        const covers = [
          point(clamp(bomb.x - 8, -48, 48), clamp(bomb.z - 6, -48, 48)),
          point(clamp(bomb.x + 8, -48, 48), clamp(bomb.z - 6, -48, 48)),
          point(clamp(bomb.x - 9, -48, 48), clamp(bomb.z + 7, -48, 48)),
          point(clamp(bomb.x + 9, -48, 48), clamp(bomb.z + 7, -48, 48)),
          point(clamp(bomb.x, -48, 48), clamp(bomb.z - 12, -48, 48))
        ]
        this.blacktopGoal = covers[(this.lane ?? botIdx) % covers.length]
      }
      return null
    }

    // 4. DEFENDER ON GROUND — ROTATE & DEFUSE (DETACH) BOMB
    if (!atk) {
      if (bomb.state === 'planted') {
        const fuseLeft = (bomb.detonateAt - now) / 1000
        const defuserBusy = bomb.defuserId && bomb.defuserId !== bot.id
        if (nearPlantedBomb(bot, s) && !defuserBusy) {
          const threat = visibleContact(s, bot, this.target, now, false)
          // Stick the defuse if clear OR low on fuse time!
          if (!threat || threat.range > 11 || fuseLeft < 7.5 || bomb.defuserId === bot.id) {
            cmd.interact = true
            cmd.forward = cmd.side = 0
            return cmd
          }
        }
        const aliveDefBots = aliveTeam.filter((p) => p.bot)
        const closestDef = aliveDefBots.reduce(
          (best, p) => (!best || distance(p, bomb) < distance(best, bomb) ? p : best),
          null
        )
        if (!closestDef || closestDef.id === bot.id || distance(bot, bomb) < 11) {
          this.blacktopGoal = point(bomb.x, bomb.z)
          this.urgentObjective = closestDef?.id === bot.id
        } else {
          // Flanking defenders pinch the bomb from separate sides instead of conga-lining
          this.blacktopGoal = retakeOffsetPoint(bomb, this.lane ?? botIdx, blacktop.id, 9)
        }
      } else {
        // Pre-plant defenders patrol their 5 distinct compound sectors; at most 1 perimeter scout tracks a landed heli.
        if ((this.lane ?? botIdx) === 4 && onCompoundGround(heli.x, heli.z)) {
          this.blacktopGoal = point(
            clamp(heli.x + (heli.x > 0 ? -12 : 12), -46, 46),
            clamp(heli.z + (heli.z > 0 ? -12 : 12), -46, 46)
          )
        }
      }
    }
    return null
  }
  alpineInput(s, bot, cmd, skill, level, now) {
    this.alpineGoal = null
    const bomb = s.bomb
    if (!bomb || bot.inCableCar) return null
    const atk = isAlpineAttacker(s, bot)
    const aliveTeam = s.players
      .filter((p) => p.team === bot.team && p.hp > 0)
      .sort((a, b) => a.slot - b.slot)
    const aliveBots = aliveTeam.filter((p) => p.bot && !p.inCableCar)
    const botIdx = aliveTeam.findIndex((p) => p.id === bot.id)
    const targetSite = alpine.sites[(s.round - 1) % alpine.sites.length]

    if (atk) {
      if (bomb.state === 'carried') {
        const inSite = nearAlpineBombSite(bot, s)
        const planterBusy = bomb.planterId && bomb.planterId !== bot.id
        const planterBot = aliveBots[0]
        const isPlanter = planterBot && planterBot.id === bot.id
        if (inSite && !planterBusy && inSite.id === targetSite.id) {
          const threat = visibleContact(s, bot, this.target, now, false)
          if (!threat || threat.range > 12 || bomb.planterId === bot.id) {
            cmd.interact = true
            cmd.forward = cmd.side = 0
            return cmd
          }
        }
        // Only 1 designated Planter pushes directly to plant; all other attackers run their own 3D lane patrol!
        if ((!inSite || inSite.id !== targetSite.id) && !planterBusy && isPlanter) {
          this.alpineGoal = point(targetSite.x, targetSite.z + 2.4, targetSite.y)
          this.urgentObjective = true
        }
      } else if (bomb.state === 'planted') {
        // Hold 5 distinct vertical crossfire angles around planted C4
        const holds =
          bomb.siteId === 'A'
            ? [
                point(-6, -17, ALPINE_Y_HIGH),
                point(6, -17, ALPINE_Y_HIGH),
                point(0, -10, ALPINE_Y_HIGH),
                point(-15, -24, ALPINE_Y_HIGH),
                point(15, -24, ALPINE_Y_HIGH)
              ]
            : [
                point(-24, -1, ALPINE_Y_MID),
                point(-20, 2, ALPINE_Y_HIGH),
                point(-26, -11, ALPINE_Y_MID),
                point(-20, -10, ALPINE_Y_HIGH),
                point(-18, 0, ALPINE_Y_LOW)
              ]
        this.alpineGoal = holds[(this.lane ?? botIdx) % holds.length]
      }
      return null
    }

    // Defenders: rotate across floors to detach C4 via separate retake routes, or patrol 5 distinct 3D sectors
    if (bomb.state === 'planted') {
      const fuseLeft = (bomb.detonateAt - now) / 1000
      const defuserBusy = bomb.defuserId && bomb.defuserId !== bot.id
      if (nearAlpinePlantedBomb(bot, s) && !defuserBusy) {
        const threat = visibleContact(s, bot, this.target, now, false)
        if (!threat || threat.range > 10 || fuseLeft < 7.5 || bomb.defuserId === bot.id) {
          cmd.interact = true
          cmd.forward = cmd.side = 0
          return cmd
        }
      }
      const closestDef = aliveBots.reduce(
        (best, p) => (!best || distance3(p, bomb) < distance3(best, bomb) ? p : best),
        null
      )
      if (!closestDef || closestDef.id === bot.id || distance3(bot, bomb) < 10) {
        this.alpineGoal = point(bomb.x, bomb.z, bomb.y ?? 0)
        this.urgentObjective = closestDef?.id === bot.id
      } else {
        this.alpineGoal = retakeOffsetPoint(bomb, this.lane ?? botIdx, alpine.id, 7.5)
      }
    }
    // Pre-plant defenders keep alpineGoal = null so they actively patrol their 5 distinct 3D lanes!
    return null
  }
  blackwaterInput(s, bot, cmd, skill, level, now) {
    this.blackwaterGoal = null
    const bomb = s.bomb
    if (!bomb || bot.inApc) return null
    const atk = isBlackwaterAttacker(s, bot)
    const aliveTeam = s.players
      .filter((p) => p.team === bot.team && p.hp > 0)
      .sort((a, b) => a.slot - b.slot)
    const aliveBots = aliveTeam.filter((p) => p.bot && !p.inApc)
    const botIdx = aliveTeam.findIndex((p) => p.id === bot.id)
    const targetSite = blackwater.sites[(s.round - 1) % blackwater.sites.length]

    if (atk) {
      if (bomb.state === 'carried') {
        const inSite = nearBlackwaterBombSite(bot, s)
        const planterBusy = bomb.planterId && bomb.planterId !== bot.id
        if (inSite && !planterBusy) {
          const threat = visibleContact(s, bot, this.target, now, false)
          if (!threat || threat.range > 12 || bomb.planterId === bot.id) {
            cmd.interact = true
            cmd.forward = cmd.side = 0
            return cmd
          }
        }
        // Only 1 designated Planter pushes straight to plant; all other attackers spread across distinct lanes!
        const planterBot = aliveBots[0]
        const isPlanter = planterBot && planterBot.id === bot.id
        if (!inSite && !planterBusy && isPlanter) {
          this.blackwaterGoal = point(
            targetSite.id === 'A' ? targetSite.x + 1.8 : targetSite.x,
            targetSite.id === 'A' ? targetSite.z : targetSite.z + 3.0,
            targetSite.y
          )
          this.urgentObjective = true
        }
      } else if (bomb.state === 'planted') {
        const holds =
          bomb.siteId === 'A'
            ? [
                point(-15.0, -1.0, BLACKWATER_Y_UPPER),
                point(-23.0, -11.0, BLACKWATER_Y_GROUND),
                point(-34.0, 2.0, BLACKWATER_Y_GROUND),
                point(-22.0, 12.0, BLACKWATER_Y_GROUND),
                point(-16.0, 10.0, BLACKWATER_Y_UPPER)
              ]
            : [
                point(19.0, -25.0, BLACKWATER_Y_UPPER),
                point(30.0, -25.0, BLACKWATER_Y_UPPER),
                point(15.5, -14.0, BLACKWATER_Y_UPPER),
                point(39.0, -16.0, BLACKWATER_Y_UPPER),
                point(24.0, -24.0, BLACKWATER_Y_GROUND)
              ]
        this.blackwaterGoal = holds[(this.lane ?? botIdx) % holds.length]
      }
      return null
    }

    // Defenders: rotate across both floors via separate retake lanes to detach C4, or patrol 5 distinct sectors
    if (bomb.state === 'planted') {
      const fuseLeft = (bomb.detonateAt - now) / 1000
      const defuserBusy = bomb.defuserId && bomb.defuserId !== bot.id
      if (nearBlackwaterPlantedBomb(bot, s) && !defuserBusy) {
        const threat = visibleContact(s, bot, this.target, now, false)
        if (!threat || threat.range > 10 || fuseLeft < 7.5 || bomb.defuserId === bot.id) {
          cmd.interact = true
          cmd.forward = cmd.side = 0
          return cmd
        }
      }
      const closestDef = aliveBots.reduce(
        (best, p) => (!best || distance3(p, bomb) < distance3(best, bomb) ? p : best),
        null
      )
      if (!closestDef || closestDef.id === bot.id || distance3(bot, bomb) < 11) {
        this.blackwaterGoal = point(bomb.x, bomb.z, bomb.y ?? 0)
        this.urgentObjective = closestDef?.id === bot.id
      } else {
        this.blackwaterGoal = retakeOffsetPoint(bomb, this.lane ?? botIdx, blackwater.id, 8.5)
      }
    }
    // Pre-plant defenders keep blackwaterGoal = null so they actively patrol their 5 distinct sectors!
    return null
  }
  hear(origin, bot, now, mapId = null) {
    if (Math.hypot(origin[0] - bot.x, origin[2] - bot.z) > 38) return
    // A gunshot is an approximate area at the time of firing.
    const clue = { x: Math.round(origin[0] / 7) * 7, z: Math.round(origin[2] / 7) * 7, at: now }
    if (mapId === alpine.id) {
      if (origin[1] < -1.2) clue.y = ALPINE_Y_LOW
      else if (origin[1] >= 2.8) clue.y = ALPINE_Y_HIGH
      else clue.y = ALPINE_Y_MID
    } else if (mapId === blackwater.id) {
      clue.y = origin[1] >= 3.2 ? BLACKWATER_Y_UPPER : BLACKWATER_Y_GROUND
    } else if (!mapId) {
      // Legacy direct hear(origin, bot, now) call without mapId
      if (origin[1] < -1.2) clue.y = ALPINE_Y_LOW
      else if (origin[1] >= 2.6) clue.y = origin[1] >= 4.1 ? BLACKWATER_Y_UPPER : ALPINE_Y_HIGH
    }
    this.sound = clue
  }
  navigate(cmd, bot, goal, s, speed, now) {
    if (!goal) return
    const is3D = isLayeredMap(s.map)
    // Corner/doorway stuck detector: if actively navigating and barely moved over 750ms, repath + sidestep!
    if (speed > 0.2) {
      if (!this.moveCheck) {
        this.moveCheck = { x: bot.x, y: bot.y ?? 0, z: bot.z, at: now }
      } else if (now - this.moveCheck.at >= 750) {
        const moved = Math.hypot(
          bot.x - this.moveCheck.x,
          (bot.y ?? 0) - this.moveCheck.y,
          bot.z - this.moveCheck.z
        )
        if (moved < 0.32) {
          this.repath = 0
          this.unstuckSign = -(this.unstuckSign || (bot.slot % 2 ? 1 : -1))
          this.unstuckUntil = now + 420
        }
        this.moveCheck = { x: bot.x, y: bot.y ?? 0, z: bot.z, at: now }
      }
    }
    const movedGoal = !this.destination || (is3D ? distance3(this.destination, goal) : distance(this.destination, goal)) > 1.5
    const blockedNext =
      is3D &&
      this.path?.length > 0 &&
      now >= (this.lastBlockRepath || 0) + 250 &&
      !clearPath(bot, this.path[0], s.map)
    if (movedGoal || blockedNext || now >= this.repath) {
      const busy = this._busyProvider ? this._busyProvider() : null
      const preferX = lanePreferX(s, bot, this.lane)
      this.path = route(bot, goal, s.map, { busy, preferX, preferWeight: 0.03 })
      this.destination = point(goal.x, goal.z, goal.y ?? 0)
      this.repath = now + 1450 + (bot.slot % 5) * 140
      if (blockedNext) this.lastBlockRepath = now
    }
    while (this.path.length > 1 && clearPath(bot, this.path[1], s.map)) {
      // Don't string-pull diagonally across staircase elevation changes (keeps bots centered between handrails!)
      // and cap shortcut chords on 3D decks so combat strafes never push bots behind skipped obstacles.
      const nextPt = this.path[1]
      if (is3D && (Math.abs((bot.y ?? 0) - (nextPt.y ?? 0)) > 0.25 || distance(bot, nextPt) > 7.5)) break
      // Preserve congestion-avoidance bends when a teammate is close to the shortcut chord.
      const midX = (bot.x + nextPt.x) * 0.5
      const midZ = (bot.z + nextPt.z) * 0.5
      const midY = ((bot.y ?? 0) + (nextPt.y ?? 0)) * 0.5
      const allyOnChord = s.players.some(
        (q) =>
          q !== bot &&
          q.hp > 0 &&
          q.team === bot.team &&
          Math.abs((q.y ?? 0) - midY) < 1.3 &&
          Math.hypot(q.x - midX, q.z - midZ) < 3.4
      )
      if (allyOnChord) break
      this.path.shift()
    }
    const next = this.path[0]
    if (!next) {
      // If current patrol leg is somehow unreachable, advance immediately so bot never stalls
      if (this.patrol?.length && this.patrol[this.leg] === goal) {
        this.leg = (this.leg + 1) % this.patrol.length
        this.destination = null
      }
      return
    }
    const reached = is3D
      ? distance(next, bot) < 0.45 && Math.abs((next.y ?? 0) - (bot.y ?? 0)) < 0.85
      : distance(next, bot) < 0.45
    let target = next
    if (reached) {
      this.path.shift()
      const after = this.path[0]
      if (!after) return
      target = after
    }
    steer(cmd, bot, target, speed)
    if (now < (this.unstuckUntil || 0)) {
      const sign = this.unstuckSign || 1
      cmd.side = clamp(cmd.side + sign * 0.72 * speed, -1, 1)
    }
    // Soft teammate separation so bots don't pile up on the exact same spot while moving.
    // Skip lateral separation on narrow Breakwater piers so bots never nudge each other toward water edges.
    const onNarrowPier =
      s.map === landing.id && (bot.z > landing.shore - 1.8 || bot.x > landing.eastShore - 1.8)
    let sepX = 0,
      sepZ = 0
    if (!onNarrowPier) {
      for (const q of s.players) {
        if (
          q === bot ||
          !q.hp ||
          q.team !== bot.team ||
          q.riding ||
          q.inHeli ||
          q.inCableCar ||
          q.inApc
        )
          continue
        if (Math.abs((q.y ?? 0) - (bot.y ?? 0)) > 1.2) continue
        const dx = bot.x - q.x,
          dz = bot.z - q.z
        const d = Math.hypot(dx, dz)
        if (d > 0.05 && d < 2.35) {
          const push = (2.35 - d) / 2.35
          sepX += (dx / d) * push
          sepZ += (dz / d) * push
        }
      }
    }
    if (sepX || sepZ) {
      const mag = Math.hypot(sepX, sepZ)
      const nx = sepX / mag,
        nz = sepZ / mag
      if (navFloor(bot.x + nx * 0.85, bot.z + nz * 0.85, s.map, bot.y ?? 0)) {
        const weight = Math.min(0.45, mag * 0.42) * speed
        const sepDelta = heading(bot, { x: bot.x + nx, z: bot.z + nz }) - cmd.yaw
        cmd.forward = clamp(cmd.forward + Math.cos(sepDelta) * weight, -1, 1)
        cmd.side = clamp(cmd.side - Math.sin(sepDelta) * weight, -1, 1)
      }
    }
    return heading(bot, target)
  }
  input(s, bot, now, busyProvider = null) {
    this._busyProvider = busyProvider
    this.urgentObjective = false
    if (s.round !== this.round || s.roundStarted !== this.roundStarted) {
      this.round = s.round
      this.roundStarted = s.roundStarted
      this.lane = assignLane(s, bot, 5)
      this.patrol = patrol(s, bot, this.lane)
      this.leg = 0
      this.dockLeg = 0
      this.path = []
      this.target = this.seen = this.sound = this.destination = this.cover = null
      this.nextCover = 0
      this.nextScan = 0
      this.nextNadeAt = now + 3500 + (bot.slot % 4) * 900
      this.cachedContact = null
      this.ally = null
      this.moveCheck = null
      this.unstuckUntil = 0
    }
    const level = bot.bot || 'medium',
      skill = skills[level]
    const cmd = {
      round: s.round,
      forward: 0,
      side: 0,
      fire: false,
      reload: false,
      focus: false,
      jump: false,
      drive: false,
      up: false,
      down: false,
      interact: false,
      throwNade: null,
      lob: false,
      gun: 0,
      yaw: bot.yaw,
      pitch: bot.pitch
    }
    if (!canWalk(s) || !bot.hp || !deployed(s, bot, now)) return cmd
    if (s.map === blacktop.id) {
      const early = this.blacktopInput(s, bot, cmd, skill, level, now)
      if (early) return early
    }
    if (s.map === alpine.id) {
      const early = this.alpineInput(s, bot, cmd, skill, level, now)
      if (early) return early
    }
    if (s.map === blackwater.id) {
      const early = this.blackwaterInput(s, bot, cmd, skill, level, now)
      if (early) return early
    }
    const onHarbor = s.map === landing.id
    const harborRaider = onHarbor && isBreakwaterRaider(s, bot)
    // When no real human attacker is on the boat, a Raider bot takes the helm and drives to dock.
    if (harborRaider && bot.riding && s.boat && !s.boat.sinking) {
      const humanOnBoat = s.players.some(
        (p) => !p.bot && isBreakwaterRaider(s, p) && p.hp > 0 && p.riding
      )
      if (bot.driving && s.boat.driver === bot.id) {
        if (humanOnBoat) {
          cmd.drive = true
          return cmd
        }
        const boat = boatState(s, now)
        const dockPlan = botDockRoute(s.round)
        if (
          this.dockLeg < dockPlan.waypoints.length - 1 &&
          distance(boat, dockPlan.waypoints[this.dockLeg]) < 4.2
        ) {
          this.dockLeg++
        }
        const goal = dockPlan.waypoints[this.dockLeg]
        const dist = distance(boat, goal)
        const desiredYaw = heading(boat, goal)
        const err = angleDelta(boat.yaw || 0, desiredYaw)
        const finalLeg = this.dockLeg === dockPlan.waypoints.length - 1
        const bow = boatWorld(boat, 0, -4.35)
        const arrived =
          finalLeg &&
          (dist < 2.2 || distance(bow, dockPlan.shore) < 2.4 || boatDockExit(boat).gap < 2.2)
        cmd.yaw = boat.yaw || 0
        cmd.pitch = 0
        if (arrived) {
          if (Math.abs(boat.speed) > 1.8) {
            cmd.forward = -0.8
            cmd.side = 0
          } else {
            s.boat.botDocked = true
            cmd.drive = true
          }
          return cmd
        }
        cmd.side = clamp(-err * 1.9, -1, 1)
        cmd.forward = finalLeg
          ? dist < 5.2 && boat.speed > 4.2
            ? -0.45
            : dist < 9.5
              ? 0.34
              : Math.abs(err) > 1.0
                ? 0.35
                : 1
          : Math.abs(err) > 1.1
            ? 0.4
            : 1
        return cmd
      }
      if (!humanOnBoat && !s.boat.botDocked && !s.boat.driver) {
        const boat = boatState(s, now)
        // If a human already docked the boat right next to dry land and hopped off, disembark immediately.
        if (s.boat.manual && boatDockExit(boat).gap < 4.8) {
          s.boat.botDocked = true
        } else {
          const riders = s.players.filter(
            (p) => p.bot && isBreakwaterRaider(s, p) && p.hp > 0 && p.riding
          )
          const captain = riders.reduce(
            (best, cur) => (!best || cur.slot > best.slot ? cur : best),
            null
          )
          if (captain && captain.id === bot.id) {
            if (nearHelm(bot, s, now)) {
              cmd.drive = true
              return cmd
            }
            const helmPos = boatWorld(boat, BOAT_HELM.x, BOAT_HELM.z)
            steer(cmd, bot, helmPos, 1)
            cmd.yaw = heading(bot, helmPos)
            return cmd
          }
        }
      }
    }
    cmd.gun = bot.primaryLost || bot.mags[0] + bot.reserves[0] === 0 ? 1 : 0
    const gun = guns[cmd.gun === 1 ? 1 : (bot.primary ?? DEFAULT_PRIMARY)]
    // Stagger full LOS visibility scans across bots (~10Hz) while tracking an active target's live coordinates at 30Hz.
    const blinded = flashIntensity(bot, now) > 0.42
    let contact = null
    if (blinded) {
      this.cachedContact = null
    } else if (now >= (this.nextScan || 0)) {
      contact = visibleContact(
        s,
        bot,
        this.target,
        now,
        level === 'hard' && now - this.acquired >= 480
      )
      this.cachedContact = contact
      this.nextScan = now + 95 + (bot.slot % 4) * 8
    } else if (this.cachedContact) {
      const liveTarget = s.players.find(
        (p) =>
          p.id === this.cachedContact.id &&
          p.hp > 0 &&
          !p.piloting &&
          !(p.inHeli && s.heli && s.heli.y > 3.5) &&
          deployed(s, p, now)
      )
      if (liveTarget) {
        const range = distance(bot, liveTarget),
          yaw = heading(bot, liveTarget)
        const height =
          level === 'hard' && now - this.acquired >= 480 && range < 28 ? 1.04 : 0.79
        const y = liveTarget.y + eyeHeight(liveTarget) * height
        const eye = [bot.x, bot.y + eyeHeight(bot), bot.z]
        const vFov = isLayeredMap(s.map) ? 0.95 : 0.63
        if (
          Math.abs(angleDelta(bot.yaw, yaw)) <= 0.95 &&
          Math.abs(Math.atan2(y - eye[1], range) - bot.pitch) <= vFov &&
          clearSight(eye, liveTarget.x, y, liveTarget.z, s.map) &&
          !smokeBlocksSight(s, eye, [liveTarget.x, y, liveTarget.z], now)
        ) {
          contact = { id: liveTarget.id, x: liveTarget.x, y, floorY: liveTarget.y ?? 0, z: liveTarget.z, range, yaw }
        }
      }
      if (!contact) this.cachedContact = null
    }
    const phase = now / 1000 + bot.slot * 1.91
    let look,
      pitch = 0,
      destination
    if (contact) {
      if (this.target !== contact.id) this.acquired = now
      this.target = contact.id
      // Store target's actual floor elevation (floorY) for 3D pathfinding while preserving aimY for grenades/aim!
      this.seen = { ...contact, y: contact.floorY ?? 0, aimY: contact.y, at: now }
      this.sound = null
      const aimError = skill.error * (0.35 + 8 / Math.max(8, contact.range))
      look = contact.yaw + aimError * (Math.sin(phase * 2.7) + 0.57 * Math.sin(phase * 5.2))
      pitch =
        Math.atan2(contact.y - bot.y - eyeHeight(bot), contact.range) +
        aimError * Math.cos(phase * 2.3) * 0.55
      if (level === 'hard') pitch -= heatAt(bot, now) * gun.climb * 0.75
      const age = now - this.acquired - skill.reaction
      cmd.focus = level !== 'easy' && contact.range > 8
      cmd.fire =
        age >= 0 &&
        age % (skill.burst + skill.pause) < skill.burst &&
        Math.abs(angleDelta(bot.yaw, look)) < 0.045 &&
        Math.abs(bot.pitch - pitch) < 0.045 &&
        (gun.automatic || !bot.trigger)
      const strafe = level === 'easy' ? 0.16 : level === 'medium' ? 0.4 : 0.72
      cmd.side = Math.sin(phase * 1.7) * strafe
      cmd.forward = contact.range > 16 ? 0.8 : contact.range < 5 ? -0.35 : 0
      if (level === 'hard') {
        const obstructing = s.players.find((ally) => {
          if (ally === bot || !ally.hp || ally.team !== bot.team) return false
          const range = distance(bot, ally)
          return (
            range < contact.range &&
            Math.abs(ally.y - bot.y) < 1 &&
            Math.abs(angleDelta(contact.yaw, heading(bot, ally))) < Math.atan2(0.42, range)
          )
        })
        if (obstructing) {
          cmd.fire = false
          cmd.side = angleDelta(contact.yaw, heading(bot, obstructing)) < 0 ? -1 : 1
          cmd.focus = false
        }
      }
      if (
        level === 'hard' &&
        now >= this.nextCover &&
        (bot.reloadAt || bot.mags[cmd.gun] < 3 || bot.hp < 56)
      ) {
        this.cover = nearbyCover(bot, contact, s.map)
        this.coverUntil = now + 1800
        this.nextCover = now + 4200
      }
    } else {
      this.target = null
      const memory = this.seen && now - this.seen.at < skill.memory ? this.seen : null
      const rawSound = this.sound && now - this.sound.at < skill.memory ? this.sound : null
      // Planters/defusers stay focused on their bomb objective unless a gunshot is right next to them.
      const sound =
        rawSound && (!this.urgentObjective || distance(bot, rawSound) <= 14) ? rawSound : null
      const clue = memory && sound ? (memory.at > sound.at ? memory : sound) : memory || sound
      const objGoal =
        s.map === blacktop.id
          ? this.blacktopGoal
          : s.map === alpine.id
            ? this.alpineGoal
            : s.map === blackwater.id
              ? this.blackwaterGoal
              : null
      destination = clue || objGoal || this.patrol[this.leg]
      const closeEnough = isLayeredMap(s.map)
        ? distance3(bot, destination) < 1.5
        : distance(bot, destination) < 1.35
      if (closeEnough) {
        if (clue) look = heading(bot, clue) + Math.sin(phase * 2) * 0.85
        else if (!objGoal) this.leg = (this.leg + 1) % this.patrol.length
        destination = clue || objGoal ? null : this.patrol[this.leg]
      }
    }
    cmd.reload = bot.mags[cmd.gun] === 0 || (!contact && bot.mags[cmd.gun] < gun.mag * 0.55)
    const disembark = harborRaider && !bot.swimming && !dryLand(bot.x, bot.z)
    if (disembark || bot.swimming) {
      cmd.forward = cmd.side = 0
      if (bot.swimming) {
        cmd.fire = false
        cmd.focus = false
        cmd.reload = false
        const ladder = landing.ladders.reduce((a, b) =>
          distance(bot, a) < distance(bot, b) ? a : b
        )
        const goal =
          ladder.face === 'east'
            ? point(Math.abs(bot.z - ladder.z) < 0.6 ? ladder.x - 0.2 : ladder.x + 0.65, ladder.z)
            : point(ladder.x, Math.abs(bot.x - ladder.x) < 0.6 ? ladder.z - 0.2 : ladder.z + 0.65)
        steer(cmd, bot, goal, 1)
        look ??= heading(bot, goal)
      } else if (s.boat?.manual) {
        // Check from the boat's closest edge to land so rear-deck bots always disembark too.
        const boat = boatState(s, now)
        const exit = boatDockExit(boat)
        const boatSlow = !s.boat.driver || Math.abs(s.boat.speed) < 3.5
        if (boatSlow && (s.boat.botDocked || exit.gap < 5.2)) {
          const shore = exit.shore
          const loc = boatLocal(boat, bot.x, bot.z)
          const canJumpNow = bot.riding && landAhead(bot, shore, 2.85)
          let walkGoal = shore
          if (bot.riding && !canJumpNow) {
            // Guide rear-deck bots forward along the centerline before stepping out to the exit edge.
            const deckExit = boatWorld(boat, exit.lx * 0.72, exit.lz * 0.85)
            walkGoal =
              Math.abs(loc.x) > 0.85 && Math.abs(loc.z - exit.lz) > 2.2
                ? boatWorld(boat, 0, clamp(loc.z - Math.sign(loc.z - exit.lz) * 2.4, -3.5, 3.2))
                : distance(bot, deckExit) > 1.35
                  ? deckExit
                  : shore
          }
          steer(cmd, bot, walkGoal, 1)
          cmd.jump = canJumpNow
          look ??= heading(bot, shore)
        }
      } else if (now >= s.arrival - 350) {
        const goal = point(-8, landing.piers[0].tip - 1)
        steer(cmd, bot, goal, 1)
        cmd.jump = bot.riding && bot.z - landing.piers[0].tip < 2.9
        look ??= heading(bot, goal)
      }
    } else {
      if (level === 'hard' && this.cover && now < this.coverUntil) destination = this.cover
      if (destination) {
        if (onHarbor && !dryLand(destination.x, destination.z))
          destination = point(landing.piers[0].x, landing.piers[0].tip - 1)
        const direction = this.navigate(cmd, bot, destination, s, skill.pace, now)
        if (direction != null && look == null) look = direction + Math.sin(phase * 1.9) * 0.28
      }
    }
    const yaw =
      cmd.yaw + clamp(angleDelta(cmd.yaw, look ?? cmd.yaw), -skill.turn * STEP, skill.turn * STEP)
    // Keep world-space movement independent of turning to look.
    const turn = yaw - cmd.yaw,
      f = cmd.forward,
      r = cmd.side
    cmd.side = r * Math.cos(turn) + f * Math.sin(turn)
    cmd.forward = f * Math.cos(turn) - r * Math.sin(turn)
    cmd.yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw))
    cmd.pitch += clamp(pitch - cmd.pitch, -skill.turn * STEP, skill.turn * STEP)
    if (onHarbor && !disembark && !bot.swimming) {
      const dx = cmd.side * Math.cos(yaw) - cmd.forward * Math.sin(yaw)
      const dz = -cmd.forward * Math.cos(yaw) - cmd.side * Math.sin(yaw)
      const vx = bot.vx || 0
      const vz = bot.vz || 0
      if (
        !dryLand(bot.x + dx * 0.55, bot.z + dz * 0.55) ||
        !dryLand(bot.x + vx * 0.16 + dx * 0.3, bot.z + vz * 0.16 + dz * 0.3)
      ) {
        const safe = nearestLandTarget(bot)
        const sdx = safe.x - bot.x
        const sdz = safe.z - bot.z
        const sd = Math.hypot(sdx, sdz)
        if (sd > 0.05) {
          const ux = sdx / sd
          const uz = sdz / sd
          cmd.forward = clamp(-ux * Math.sin(yaw) - uz * Math.cos(yaw), -1, 1)
          cmd.side = clamp(ux * Math.cos(yaw) - uz * Math.sin(yaw), -1, 1)
        } else {
          cmd.forward = cmd.side = 0
        }
      }
    }
    // Tactical utility usage for medium & hard bots (smoke cover, flash breach, frag flush)
    if (
      !blinded &&
      level !== 'easy' &&
      s.phase === 'live' &&
      now >= (this.nextNadeAt || 0) &&
      now >= (bot.nextNadeAt || 0) &&
      !bot.riding &&
      !bot.swimming &&
      !bot.inHeli &&
      !bot.inCableCar &&
      !bot.inApc &&
      bot.nades
    ) {
      const mem = this.seen && now - this.seen.at < 2400 ? this.seen : null
      const allyNear = (pt, r) =>
        s.players.some(
          (q) => q !== bot && q.hp > 0 && q.team === bot.team && distance(q, pt) < r
        )
      if (
        !contact &&
        mem &&
        bot.nades.frag > 0 &&
        distance(bot, mem) >= 7.5 &&
        distance(bot, mem) <= 21 &&
        !allyNear(mem, 6.5)
      ) {
        const aimYaw = heading(bot, mem)
        if (Math.abs(angleDelta(bot.yaw, aimYaw)) < 0.45) {
          cmd.yaw = aimYaw
          cmd.pitch = clamp(0.18 + distance(bot, mem) * 0.012, 0.14, 0.48)
          cmd.throwNade = 'frag'
          cmd.fire = false
          this.nextNadeAt = now + (level === 'hard' ? 6800 : 10500)
        }
      } else if (
        bot.nades.smoke > 0 &&
        ((contact && bot.hp < 58 && contact.range >= 9 && contact.range <= 26) ||
          (s.bomb?.state === 'planted' && distance(bot, s.bomb) >= 7 && distance(bot, s.bomb) <= 18))
      ) {
        const tgt = contact || s.bomb
        const aimYaw = heading(bot, tgt)
        if (Math.abs(angleDelta(bot.yaw, aimYaw)) < 0.5) {
          cmd.yaw = aimYaw
          cmd.pitch = clamp(0.06 + distance(bot, tgt) * 0.008, 0.04, 0.34)
          cmd.throwNade = 'smoke'
          cmd.fire = false
          this.nextNadeAt = now + (level === 'hard' ? 7500 : 11500)
        }
      } else if (
        !contact &&
        mem &&
        bot.nades.flash > 0 &&
        distance(bot, mem) >= 6.5 &&
        distance(bot, mem) <= 17 &&
        !allyNear(mem, 7.5)
      ) {
        const aimYaw = heading(bot, mem)
        if (Math.abs(angleDelta(bot.yaw, aimYaw)) < 0.45) {
          cmd.yaw = aimYaw
          cmd.pitch = clamp(0.2 + distance(bot, mem) * 0.01, 0.16, 0.44)
          cmd.throwNade = 'flash'
          cmd.fire = false
          this.nextNadeAt = now + (level === 'hard' ? 6800 : 10500)
        }
      }
    }
    if (blinded && !cmd.throwNade) {
      cmd.forward = -0.65
      cmd.side = Math.sin(phase * 3.1) * 0.75
      cmd.fire = false
      cmd.focus = false
    }
    return cmd
  }
}

export class ArenaBots {
  constructor() {
    this.brains = new Map()
    this.busyBuffers = new Map()
  }
  computeBusyMap(s, bot) {
    const { grid } = navData(s.map)
    let busy = this.busyBuffers.get(s.map)
    if (!busy || busy.length !== grid.length) {
      busy = new Float32Array(grid.length)
      this.busyBuffers.set(s.map, busy)
    } else {
      busy.fill(0)
    }
    const stamp = (node, centerCost, ringCost) => {
      if (!node || node.idx == null) return
      busy[node.idx] = Math.min(26, busy[node.idx] + centerCost)
      const links = node.links
      for (let i = 0; i < links.length; i++) {
        const nb = links[i]
        busy[nb.idx] = Math.min(26, busy[nb.idx] + ringCost)
      }
    }
    for (const q of s.players) {
      if (q === bot || !q.hp || q.team !== bot.team) continue
      if (q.riding || q.inHeli || q.inCableCar || q.inApc) continue
      const posNode = nearestNavNode(q, s.map, false)
      stamp(posNode, 4.5, 2.0)
      const qBrain = q.bot ? this.brains.get(q.id) : null
      const qPath = qBrain?.path
      if (qPath && qPath.length) {
        const limit = Math.min(qPath.length, 18)
        for (let i = 0; i < limit; i++) {
          const step = qPath[i]
          const node = step.idx != null ? step : nearestNavNode(step, s.map, false)
          if (i < 10) stamp(node, 6.0, 2.6)
          else stamp(node, 3.5, 1.4)
        }
      }
    }
    return busy
  }
  listen(s, events, now) {
    for (const event of events) {
      const origin = event.origin || (event.kind !== 'nade-bounce' ? event.pos : null)
      if (!origin) continue
      const shooter = s.players.find((p) => p.id === event.id)
      if (!shooter) continue
      // Only dispatch the closest 1-2 teammates to investigate a distant gunshot so the whole squad
      // doesn't abandon separate routes and pile into one corridor (close-range <=14m still alerts).
      const listeners = []
      for (const p of s.players) {
        if (!p.bot || !p.hp || p.team === shooter.team) continue
        const d = Math.hypot(origin[0] - p.x, origin[2] - p.z)
        if (d <= 36) listeners.push({ p, d })
      }
      listeners.sort((a, b) => a.d - b.d)
      let distantDispatched = 0
      for (const { p, d } of listeners) {
        if (d <= 14) {
          this.brains.get(p.id)?.hear(origin, p, now, s.map)
          distantDispatched++
        } else if (distantDispatched === 0 || (distantDispatched === 1 && d <= 24)) {
          this.brains.get(p.id)?.hear(origin, p, now, s.map)
          distantDispatched++
        }
      }
    }
  }
  step(s, now, events) {
    if (!canWalk(s)) return
    const first = events.length
    for (const p of s.players) {
      if (!p.bot || !p.hp) continue
      if (!this.brains.has(p.id)) this.brains.set(p.id, new ArenaBot())
      const ai = this.brains.get(p.id)
      const busyProvider = () => this.computeBusyMap(s, p)
      applyInput(s, p, ai.input(s, p, now, busyProvider), now, events)
    }
    this.listen(s, events.slice(first), now)
  }
}
