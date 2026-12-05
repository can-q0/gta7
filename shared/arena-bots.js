import {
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
const navFloor = (x, z, map, y = 0) =>
  map === alpine.id
    ? alpineOpen(x, z, y) && Math.abs((alpineFloorAt(x, z, y)?.y ?? -99) - y) < 0.3
    : map === blackwater.id
      ? blackwaterOpen(x, z, y) && Math.abs((blackwaterFloorAt(x, z, y)?.y ?? -99) - y) < 0.3
      : openFloor(x, z, map) &&
        (map !== 'breakwater' || dryLand(x, z)) &&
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
  const count = Math.ceil(Math.hypot(dx, dz) / 0.3)
  for (let i = 1; i <= count; i++)
    if (!navFloor(a.x + (dx * i) / count, a.z + (dz * i) / count, map)) return false
  return true
}
const grids = new Map()
function layeredNavData(mapId, levels, ramps, minX, maxX, minZ, maxZ) {
  const grid = []
  const byKey = new Map()
  const keyOf = (x, lvl, z) => `${x},${lvl},${z}`
  for (let lvl = 0; lvl < levels.length; lvl++) {
    const y = levels[lvl]
    for (let x = minX; x <= maxX; x += 2) {
      for (let z = minZ; z <= maxZ; z += 2) {
        if (navFloor(x, z, mapId, y)) {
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
    const mid = { x: r.x, y: (r.yLow + r.yHigh) / 2, z: (r.lowEnd + r.highEnd) / 2, links: [] }
    const highEnd = { x: r.x, y: r.yHigh, z: r.highEnd, links: [] }
    const highApproach = { x: r.x, y: r.yHigh, z: r.highEnd + dir * 1.1, links: [] }
    const chain = [lowApproach, lowEnd, mid, highEnd, highApproach]
    for (let i = 0; i < chain.length - 1; i++) linkPair(chain[i], chain[i + 1])
    for (const n of chain) grid.push(n)
    connectToFloor(lowApproach, r.yLow)
    connectToFloor(lowEnd, r.yLow)
    connectToFloor(highEnd, r.yHigh)
    connectToFloor(highApproach, r.yHigh)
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
function route(start, goal, map) {
  const { grid, layered } = navData(map)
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
  if (clearPath(start, goal, map)) return [goal]
  const nearest = (p) => {
    let best = null,
      bestD = Infinity
    const py = p.y ?? 0
    for (const n of localGridNodes(p, layered ? 8 : 6, map)) {
      const d = (n.x - p.x) ** 2 + (n.z - p.z) ** 2 + ((n.y ?? 0) - py) ** 2 * 6
      if (d <= (layered ? 64 : 36) && d < bestD && clearPath(p, n, map)) {
        bestD = d
        best = n
      }
    }
    if (!best && layered) {
      for (const n of grid) {
        const d = (n.x - p.x) ** 2 + (n.z - p.z) ** 2 + ((n.y ?? 0) - py) ** 2 * 9
        if (d < bestD) {
          bestD = d
          best = n
        }
      }
    }
    return best
  }
  const a = nearest(start),
    b = nearest(goal)
  if (!a || !b) return []
  const queue = [a],
    prev = new Map([[a, null]])
  for (let i = 0; i < queue.length && !prev.has(b); i++) {
    for (const n of queue[i].links)
      if (!prev.has(n)) {
        prev.set(n, queue[i])
        queue.push(n)
      }
  }
  if (!prev.has(b)) return []
  const path = [{ x: goal.x, y: goal.y ?? b.y ?? 0, z: goal.z }]
  for (let n = b; n; n = prev.get(n)) path.push(n)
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

// Patrol landmarks come from the map. Squadmates take different lanes.
function patrol(s, bot) {
  const lane = Math.floor(bot.slot / 2)
  const side = (lane + s.round) % 2 ? -1 : 1
  const effectiveTeam = s.sidesSwapped ? 1 - bot.team : bot.team
  const front = effectiveTeam ? 1 : -1
  if (s.map === blackwater.id) {
    const siteA = blackwater.sites[0]
    const siteB = blackwater.sites[1]
    const atk = isBlackwaterAttacker(s, bot)
    if (atk) {
      return lane % 2 === 0
        ? [
            point(-19.0, 18.0, BLACKWATER_Y_GROUND), // Industrial Hall South entry
            point(siteA.x + 2.0, siteA.z, BLACKWATER_Y_GROUND), // Industrial Hall Site A
            point(-20.0, -29.0, BLACKWATER_Y_GROUND), // Panoramic Terrace flank
            point(siteB.x, siteB.z + 3.0, BLACKWATER_Y_UPPER) // Operations L2 Site B
          ]
        : [
            point(19.0, 18.0, BLACKWATER_Y_GROUND), // Maintenance Workshop South entry
            point(15.5, 1.0, BLACKWATER_Y_UPPER), // Maintenance L2 Pipe Gallery
            point(0, 1.0, BLACKWATER_Y_UPPER), // Upper Crossover Bridge
            point(siteB.x, siteB.z + 3.0, BLACKWATER_Y_UPPER)
          ]
    }
    return lane % 2 === 0
      ? [
          point(24.0, -25.0, BLACKWATER_Y_UPPER), // Operations L2 Site B
          point(-11.0, -22.5, BLACKWATER_Y_UPPER), // Panoramic Terrace L2 overlook
          point(-15.0, 1.0, BLACKWATER_Y_UPPER) // Industrial Hall East Catwalk
        ]
      : [
          point(-24.0, -1.0, BLACKWATER_Y_GROUND), // Industrial Hall Site A
          point(0, -10.0, BLACKWATER_Y_GROUND), // Central Courtyard North
          point(24.0, -12.0, BLACKWATER_Y_GROUND) // Maintenance Workshop North
        ]
  }
  if (s.map === alpine.id) {
    const siteA = alpine.sites[0]
    const siteB = alpine.sites[1]
    const atk = isAlpineAttacker(s, bot)
    if (atk) {
      return lane % 2 === 0
        ? [
            point(25, 10, ALPINE_Y_HIGH), // Observation Deck L2
            point(0, 5, ALPINE_Y_HIGH), // Skybridge L2
            point(siteA.x, siteA.z + 2, ALPINE_Y_HIGH) // Command L2 Site A
          ]
        : [
            point(-20, 14, ALPINE_Y_MID), // Cable West Courtyard L1
            point(siteB.x + 2, siteB.z, ALPINE_Y_MID), // Power Station Site B
            point(0, -4, ALPINE_Y_LOW), // Maintenance Workshop B1
            point(siteA.x, siteA.z + 2, ALPINE_Y_HIGH)
          ]
    }
    return lane % 2 === 0
      ? [
          point(side * 4, -18, ALPINE_Y_HIGH), // Command Center L2
          point(0, 4, ALPINE_Y_HIGH), // Skybridge overlook
          point(24, 9, ALPINE_Y_HIGH) // Observation Deck
        ]
      : [
          point(-24, -4, ALPINE_Y_MID), // Power Station L1
          point(0, -4, ALPINE_Y_LOW), // Maintenance B1 flank
          point(6, 4, ALPINE_Y_MID) // Central Courtyard
        ]
  }
  if (s.map === blacktop.id) {
    const core = blacktop.sites[0]
    return isAttacker(s, bot)
      ? [point(core.x, core.z), point(side * 14, -6), point(0, -20)]
      : [
          point(core.x + side * 8, core.z + (lane % 2 ? 7 : -7)),
          point(side * 16, -8),
          point(core.x, core.z - 4)
        ]
  }
  if (s.map !== landing.id)
    return [
      [side * 4, -front * 14],
      [side * 5, front * 4],
      [side * 5, front * 20],
      [-side * 7, front * 21],
      [-side * 16, front * 5],
      [-side * 5, -front * 12]
    ].map(([x, z]) => point(x, z))
  const pier = landing.piers[lane % 2]
  return !isBreakwaterRaider(s, bot)
    ? [
        point(pier.x, pier.tip - 2),
        lane === 3 ? point(41, -24) : point(landing.piers[1 - (lane % 2)].x, 9.6),
        point(side * 18, -17)
      ]
    : [
        point(-8 + side * 3.4, 8.8),
        point(side * 14, -18),
        point(side * 11, -47),
        point(-side * 10, -59)
      ]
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
    for (const height of precise ? [1.04, 0.79] : [0.79, 1.02]) {
      const y = p.y + eyeHeight(p) * height
      if (
        Math.abs(Math.atan2(y - eye[1], range) - bot.pitch) > 0.63 ||
        !clearSight(eye, p.x, y, p.z, s.map) ||
        smokeBlocksSight(s, eye, [p.x, y, p.z], now)
      )
        continue
      const score = range * (p.id === current ? 0.65 : 1)
      if (score < bestScore) {
        bestScore = score
        best = { id: p.id, x: p.x, y, z: p.z, range, yaw }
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

      // Planting the bomb at Site A or Site B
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
        if (!inSite && !planterBusy && (botIdx === 0 || !aliveTeam[0] || aliveTeam[0].bot)) {
          this.blacktopGoal = point(targetSite.x, targetSite.z)
        } else {
          // Cover escort holds angles near the bomb site
          const flank = botIdx % 2 ? 5.5 : -5.5
          this.blacktopGoal = point(
            clamp(targetSite.x + flank, -48, 48),
            clamp(targetSite.z + (botIdx % 2 ? -4 : 4), -48, 48)
          )
        }
      } else if (isHeliGuard) {
        // Clever strategy: stay near the helicopter guarding exfil until bomb is planted!
        this.blacktopGoal = point(
          clamp(heli.x + (heli.x > 0 ? -4.5 : 4.5), -48, 48),
          clamp(heli.z + (heli.z > 0 ? -4.5 : 4.5), -48, 48)
        )
      } else if (bomb.state === 'planted') {
        // Cover the planted bomb from defenders trying to defuse!
        const flank = botIdx % 2 ? 6.5 : -6.5
        this.blacktopGoal = point(
          clamp(bomb.x + flank, -48, 48),
          clamp(bomb.z + (botIdx % 2 ? 5 : -5), -48, 48)
        )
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
        this.blacktopGoal = point(bomb.x, bomb.z)
      } else {
        // Guard the central Reactor Core from multiple angles and track incoming helicopter!
        const core = blacktop.sites[0]
        if (botIdx === 0) this.blacktopGoal = point(core.x - 9, core.z - 6)
        else if (botIdx === 1) this.blacktopGoal = point(core.x + 9, core.z + 6)
        else if (onCompoundGround(heli.x, heli.z))
          this.blacktopGoal = point(clamp(heli.x, -46, 46), clamp(heli.z, -46, 46))
        else this.blacktopGoal = point(core.x, core.z - 10)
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
    const botIdx = aliveTeam.findIndex((p) => p.id === bot.id)
    const targetSite = alpine.sites[(s.round - 1) % alpine.sites.length]

    if (atk) {
      if (bomb.state === 'carried') {
        const inSite = nearAlpineBombSite(bot, s)
        const planterBusy = bomb.planterId && bomb.planterId !== bot.id
        if (inSite && !planterBusy) {
          const threat = visibleContact(s, bot, this.target, now, false)
          if (!threat || threat.range > 12 || bomb.planterId === bot.id) {
            cmd.interact = true
            cmd.forward = cmd.side = 0
            return cmd
          }
        }
        // First attacker bot pushes to plant; squadmates flank vertically via Skybridge/Maintenance/Courtyard
        if (!inSite && !planterBusy && (botIdx === 0 || aliveTeam.length <= 2)) {
          this.alpineGoal = point(targetSite.x, targetSite.z + 2.4, targetSite.y)
        } else {
          const flanks = [
            point(0, 5, ALPINE_Y_HIGH), // Skybridge
            point(25, 8, ALPINE_Y_HIGH), // Observation Deck
            point(0, -2, ALPINE_Y_LOW), // Maintenance Level
            point(-24, 4, ALPINE_Y_MID) // Power Station entry
          ]
          this.alpineGoal = flanks[(botIdx + s.round) % flanks.length]
        }
      } else if (bomb.state === 'planted') {
        // Hold vertical crossfire near planted C4
        const hold =
          bomb.siteId === 'A'
            ? botIdx % 2 === 0
              ? point(-4, -17, ALPINE_Y_HIGH)
              : point(4, -17, ALPINE_Y_HIGH)
            : botIdx % 2 === 0
              ? point(-24, -1, ALPINE_Y_MID)
              : point(-20, 2, ALPINE_Y_HIGH)
        this.alpineGoal = hold
      }
      return null
    }

    // Defenders: rotate across floors to detach C4, or split coverage across Site A (L2) & Site B (L1)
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
      this.alpineGoal = point(bomb.x, bomb.z, bomb.y ?? 0)
    } else {
      const holds = [
        point(-4, -18, ALPINE_Y_HIGH), // Command L2 Site A
        point(-26, -4, ALPINE_Y_MID), // Power Station L1 Site B
        point(3, 5, ALPINE_Y_HIGH), // Skybridge mid control
        point(0, -2, ALPINE_Y_LOW) // Maintenance Level anchor
      ]
      this.alpineGoal = holds[botIdx % holds.length]
    }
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
        if (!inSite && !planterBusy && (botIdx === 0 || aliveTeam.length <= 2)) {
          this.blackwaterGoal = point(
            targetSite.id === 'A' ? targetSite.x + 1.8 : targetSite.x,
            targetSite.id === 'A' ? targetSite.z : targetSite.z + 3.0,
            targetSite.y
          )
        } else {
          const flanks = [
            point(-15.0, 1.0, BLACKWATER_Y_UPPER), // Industrial Hall L2 Catwalk
            point(0, 1.0, BLACKWATER_Y_UPPER), // Upper Crossover Bridge
            point(-20.0, -29.0, BLACKWATER_Y_GROUND), // Panoramic Terrace L1
            point(28.0, -4.0, BLACKWATER_Y_GROUND) // Maintenance Workshop L1
          ]
          this.blackwaterGoal = flanks[(botIdx + s.round) % flanks.length]
        }
      } else if (bomb.state === 'planted') {
        const hold =
          bomb.siteId === 'A'
            ? botIdx % 2 === 0
              ? point(-15.0, -1.0, BLACKWATER_Y_UPPER)
              : point(-23.0, -11.0, BLACKWATER_Y_GROUND)
            : botIdx % 2 === 0
              ? point(19.0, -25.0, BLACKWATER_Y_UPPER)
              : point(30.0, -25.0, BLACKWATER_Y_UPPER)
        this.blackwaterGoal = hold
      }
      return null
    }

    // Defenders: rotate across both floors to detach C4, or split coverage across Industrial Hall (A) & Operations (B)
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
      this.blackwaterGoal = point(bomb.x, bomb.z, bomb.y ?? 0)
    } else {
      const holds = [
        point(-24.0, -1.0, BLACKWATER_Y_GROUND), // Industrial Hall Site A
        point(24.0, -25.0, BLACKWATER_Y_UPPER), // Operations Building Site B
        point(0, 1.0, BLACKWATER_Y_UPPER), // Upper Crossover Bridge mid control
        point(28.0, -10.0, BLACKWATER_Y_GROUND) // Maintenance Workshop anchor
      ]
      this.blackwaterGoal = holds[botIdx % holds.length]
    }
    return null
  }
  hear(origin, bot, now) {
    if (Math.hypot(origin[0] - bot.x, origin[2] - bot.z) > 38) return
    // A gunshot is an approximate area at the time of firing.
    const clue = { x: Math.round(origin[0] / 7) * 7, z: Math.round(origin[2] / 7) * 7, at: now }
    if (origin[1] < -1.2) clue.y = ALPINE_Y_LOW
    else if (origin[1] >= 2.6) clue.y = origin[1] >= 4.1 ? BLACKWATER_Y_UPPER : ALPINE_Y_HIGH
    this.sound = clue
  }
  navigate(cmd, bot, goal, s, speed, now) {
    if (!goal) return
    const is3D = isLayeredMap(s.map)
    const movedGoal = !this.destination || (is3D ? distance3(this.destination, goal) : distance(this.destination, goal)) > 1.5
    if (movedGoal || now >= this.repath) {
      this.path = route(bot, goal, s.map)
      this.destination = point(goal.x, goal.z, goal.y ?? 0)
      this.repath = now + 1600
    }
    while (this.path.length > 1 && clearPath(bot, this.path[1], s.map)) this.path.shift()
    const next = this.path[0]
    if (!next) return
    const reach = is3D ? distance3(next, bot) : distance(next, bot)
    if (reach < 0.45) {
      this.path.shift()
      const after = this.path[0]
      if (!after) return
      steer(cmd, bot, after, speed)
      return heading(bot, after)
    }
    steer(cmd, bot, next, speed)
    return heading(bot, next)
  }
  input(s, bot, now) {
    if (s.round !== this.round || s.roundStarted !== this.roundStarted) {
      this.round = s.round
      this.roundStarted = s.roundStarted
      this.patrol = patrol(s, bot)
      this.leg = 0
      this.dockLeg = 0
      this.target = this.seen = this.sound = this.destination = this.cover = null
      this.nextCover = 0
      this.nextScan = 0
      this.nextNadeAt = now + 3500 + (bot.slot % 4) * 900
      this.cachedContact = null
      this.ally = null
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
    const gun = guns[cmd.gun === 1 ? 1 : bot.primary || 0]
    // Teammates are on the same radar the player sees. Escort a moving human,
    // then resume the lane patrol if they stay put.
    const humans = s.players.filter((p) => p !== bot && !p.bot && p.team === bot.team && p.hp > 0)
    const partner = humans[Math.floor(bot.slot / 2) % (humans.length || 1)]
    if (
      partner &&
      (!this.ally || this.ally.id !== partner.id || distance(partner, this.ally) > 1.2)
    ) {
      const moved = this.ally?.id === partner.id
      this.ally = { id: partner.id, x: partner.x, z: partner.z, at: moved ? now : -Infinity }
    }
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
        if (
          Math.abs(angleDelta(bot.yaw, yaw)) <= 0.95 &&
          Math.abs(Math.atan2(y - eye[1], range) - bot.pitch) <= 0.63 &&
          clearSight(eye, liveTarget.x, y, liveTarget.z, s.map) &&
          !smokeBlocksSight(s, eye, [liveTarget.x, y, liveTarget.z], now)
        ) {
          contact = { id: liveTarget.id, x: liveTarget.x, y, z: liveTarget.z, range, yaw }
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
      this.seen = { ...contact, at: now }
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
      const sound = this.sound && now - this.sound.at < skill.memory ? this.sound : null
      const clue = memory && sound ? (memory.at > sound.at ? memory : sound) : memory || sound
      const escort =
        !clue && partner && !partner.riding && !partner.swimming && now - this.ally.at < 4000
      const flank = bot.slot % 4 < 2 ? -2.8 : 2.8
      const rally = escort
        ? point(
            partner.x + flank * Math.cos(partner.yaw),
            partner.z - flank * Math.sin(partner.yaw),
            partner.y ?? 0
          )
        : null
      const objGoal =
        s.map === blacktop.id
          ? this.blacktopGoal
          : s.map === alpine.id
            ? this.alpineGoal
            : s.map === blackwater.id
              ? this.blackwaterGoal
              : null
      destination = clue || objGoal || rally || this.patrol[this.leg]
      const closeEnough = isLayeredMap(s.map)
        ? distance3(bot, destination) < 1.5
        : distance(bot, destination) < 1.35
      if (closeEnough) {
        if (clue) look = heading(bot, clue) + Math.sin(phase * 2) * 0.85
        else if (!escort && !objGoal)
          this.leg = (this.leg + 1) % this.patrol.length
        destination = clue || escort || objGoal ? null : this.patrol[this.leg]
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
      if (!dryLand(bot.x + dx * 0.25, bot.z + dz * 0.25)) cmd.forward = cmd.side = 0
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
  }
  listen(s, events, now) {
    for (const event of events) {
      const origin = event.origin || (event.kind !== 'nade-bounce' ? event.pos : null)
      if (!origin) continue
      const shooter = s.players.find((p) => p.id === event.id)
      for (const p of s.players)
        if (p.bot && p.hp && shooter && shooter.team !== p.team)
          this.brains.get(p.id)?.hear(origin, p, now)
    }
  }
  step(s, now, events) {
    if (!canWalk(s)) return
    const first = events.length
    for (const p of s.players) {
      if (!p.bot || !p.hp) continue
      if (!this.brains.has(p.id)) this.brains.set(p.id, new ArenaBot())
      const ai = this.brains.get(p.id)
      applyInput(s, p, ai.input(s, p, now), now, events)
    }
    this.listen(s, events.slice(first), now)
  }
}
