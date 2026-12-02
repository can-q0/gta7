import { eyeHeight, STEP, openFloor, wallDistance, yard } from '../../shared/arena.js'
import { angleDelta, clamp } from '../random.js'

function clearPath(a, b) {
  const dx = b.x - a.x,
    dz = b.z - a.z
  const count = Math.ceil(Math.hypot(dx, dz) / 0.3)
  for (let i = 1; i <= count; i++)
    if (!openFloor(a.x + (dx * i) / count, a.z + (dz * i) / count)) return false
  return true
}
let grid
function nodes() {
  if (grid) return grid
  grid = []
  for (let x = -yard.x + 1; x < yard.x; x += 2)
    for (let z = -yard.z + 1; z < yard.z; z += 2)
      if (openFloor(x, z)) grid.push({ x, z, links: [] })
  for (const a of grid)
    for (const b of grid)
      if (a !== b && Math.hypot(a.x - b.x, a.z - b.z) < 2.85 && clearPath(a, b)) a.links.push(b)
  return grid
}
function route(start, goal) {
  if (clearPath(start, goal)) return [goal]
  const nearest = (p) =>
    nodes().reduce(
      (best, n) => {
        const d = Math.hypot(n.x - p.x, n.z - p.z)
        return d < best.d && clearPath(p, n) ? { n, d } : best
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
      wallDistance([bot.x, bot.y + eyeHeight(bot), bot.z], [dx / dist, dy / dist, dz / dist]) >=
        dist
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
    if (s.phase !== 'live' || !bot.hp || !target.hp) {
      this.spotted = 0
      return cmd
    }
    if (visible) {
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
        this.path = route(bot, target)
        this.repath = now + 850
      }
      // Skip nodes already passed, including the nearest node behind the bot.
      while (this.path.length > 1 && clearPath(bot, this.path[1])) this.path.shift()
      if (this.path.length) {
        const n = this.path[0]
        cmd.yaw = -Math.atan2(n.x - bot.x, -(n.z - bot.z))
        cmd.pitch = 0
        cmd.forward = 0.83
      }
      cmd.reload = bot.mags[0] < 10
    }
    if (bot.mags[0] + bot.reserves[0] === 0) {
      cmd.gun = 1
      cmd.fire &&= !bot.trigger
    }
    return cmd
  }
}
