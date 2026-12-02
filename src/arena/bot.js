import { eyeHeight, STEP, openFloor, wallDistance, arenaMap, canWalk } from '../../shared/arena.js'
import { dryLand, landing } from '../../shared/breakwater.js'
import { angleDelta, clamp } from '../random.js'

const navFloor = (x, z, map) => openFloor(x, z, map) && (map !== 'breakwater' || dryLand(x, z))
function clearPath(a, b, map) {
  const dx = b.x - a.x,
    dz = b.z - a.z
  const count = Math.ceil(Math.hypot(dx, dz) / 0.3)
  for (let i = 1; i <= count; i++)
    if (!navFloor(a.x + (dx * i) / count, a.z + (dz * i) / count, map)) return false
  return true
}
const grids = new Map()
function nodes(map) {
  if (grids.has(map)) return grids.get(map)
  const yard = arenaMap(map),
    grid = [],
    byPosition = new Map()
  for (let x = -yard.x + 1; x < yard.x; x += 2)
    for (let z = -yard.z + 1; z < yard.z; z += 2)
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
  grids.set(map, grid)
  return grid
}
function route(start, goal, map) {
  if (clearPath(start, goal, map)) return [goal]
  const nearest = (p) =>
    nodes(map).reduce(
      (best, n) => {
        const d = Math.hypot(n.x - p.x, n.z - p.z)
        return d < best.d && clearPath(p, n, map) ? { n, d } : best
      },
      { n: null, d: Infinity }
    ).n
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
  const path = [{ x: goal.x, z: goal.z }]
  for (let n = b; n; n = prev.get(n)) path.push(n)
  return path.reverse()
}

export class PracticeBot {
  input(s, bot, target, now) {
    const dx = target.x - bot.x,
      dz = target.z - bot.z,
      dy = target.y + eyeHeight(target) - bot.y - eyeHeight(bot)
    const dist = Math.max(0.01, Math.hypot(dx, dy, dz)),
      t = now / 1000
    const visible =
      target.hp > 0 &&
      wallDistance(
        [bot.x, bot.y + eyeHeight(bot), bot.z],
        [dx / dist, dy / dist, dz / dist],
        s.map
      ) >= dist
    const cmd = {
      round: s.round,
      forward: 0,
      side: 0,
      fire: false,
      reload: false,
      focus: false,
      jump: false,
      gun: 0,
      yaw: bot.yaw,
      pitch: bot.pitch
    }
    if (!canWalk(s) || !bot.hp || !target.hp) {
      this.spotted = 0
      return cmd
    }
    if (
      visible &&
      s.phase === 'live' &&
      !(target.z > landing.shore && s.map === landing.id && dist > 16)
    ) {
      if (!this.spotted) this.spotted = now
      const aim = -Math.atan2(dx, -dz)
      const error = (0.28 + Math.min(dist, 25) * 0.018) / dist
      cmd.yaw += clamp(
        angleDelta(bot.yaw, aim + Math.sin(t * 3.1) * error),
        -3.5 * STEP,
        3.5 * STEP
      )
      cmd.pitch = Math.atan2(dy - 0.12, dist) + Math.sin(t * 2.5) * error * 0.37
      cmd.fire =
        now - this.spotted > 850 && Math.abs(angleDelta(cmd.yaw, aim)) < 0.085 && t % 1.35 < 0.39
      cmd.forward = dist > 14 ? 0.52 : dist < 5 ? -0.3 : 0
      cmd.side = Math.sin(t * 1.2) * 0.5
    } else {
      this.spotted = 0
      if (!this.path?.length || now >= this.repath) {
        let goal = target
        if (s.map === landing.id && !dryLand(target.x, target.z)) {
          const pier = landing.piers.reduce((a, b) =>
            Math.abs(a.x - target.x) < Math.abs(b.x - target.x) ? a : b
          )
          goal = { x: pier.x, z: pier.tip - 2 }
        }
        this.path = route(bot, goal, s.map)
        this.repath = now + 850
      }
      // Skip nodes already passed, including the nearest node behind the bot.
      while (this.path.length > 1 && clearPath(bot, this.path[1], s.map)) this.path.shift()
      if (this.path.length) {
        const n = this.path[0]
        cmd.yaw = -Math.atan2(n.x - bot.x, -(n.z - bot.z))
        cmd.pitch = 0
        cmd.forward = 0.83
      }
      cmd.reload = bot.mags[0] < 10
    }
    if (s.map === landing.id) {
      const sin = Math.sin(cmd.yaw),
        cos = Math.cos(cmd.yaw)
      const dx = (cmd.side * cos - cmd.forward * sin) * 6 * STEP,
        dz = (-cmd.forward * cos - cmd.side * sin) * 6 * STEP
      if (!dryLand(bot.x + dx, bot.z + dz)) {
        cmd.forward = 0
        cmd.side = 0
      }
    }
    if (bot.mags[0] + bot.reserves[0] === 0) {
      cmd.gun = 1
      cmd.fire &&= !bot.trigger
    }
    return cmd
  }
}
