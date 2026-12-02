// North is negative Z. Dock tops are at zero, with the landing deck just below.
export const landing = {
  id: 'breakwater',
  name: 'Breakwater',
  x: 32,
  z: 54,
  shore: 10,
  teams: ['Raiders', 'Defenders'],
  approach: 9000,
  water: -1.23,
  swimY: -2.45,
  deckY: -0.2,
  piers: [
    { x: -8, width: 7, tip: 23 },
    { x: 15, width: 5, tip: 19 }
  ],
  ladders: [
    { x: -8, z: 23 },
    { x: 15, z: 19 },
    { x: -23, z: 10 },
    { x: 3, z: 10 },
    { x: 26, z: 10 }
  ]
}
const cover = (x, z, w, d, h, paint, landmark) => ({ x, z, w, d, h, paint, landmark })
landing.covers = [
  cover(-17, 2, 8, 3, 3.1, 'teal'),
  cover(8, 4, 5.8, 2.7, 2.7, 'crate'),
  cover(20, -4, 3, 10, 3.1, 'oxide'),
  cover(-5, -6, 7.4, 3.2, 3.15, 'bone', 'dispatch'),
  cover(-24, -14, 3.1, 12, 3.15, 'oxide'),
  cover(4, -18, 3.3, 9, 3.15, 'teal'),
  cover(15, -21, 7.2, 3.1, 3.15, 'bone'),
  cover(-12, -24, 9, 3.4, 3.15, 'teal'),
  cover(-3, -35, 8.2, 3.2, 3.15, 'oxide'),
  cover(18, -37, 7.3, 3.2, 3.15, 'teal'),
  cover(-21, -39, 4.5, 2.8, 2.5, 'crate'),
  cover(-20, -5, 3, 1.6, 1.2, 'barrier'),
  cover(0, 7, 2.1, 2.2, 1.3, 'crate'),
  cover(-10.5, 15, 1.4, 2, 1.26, 'crate'),
  cover(16.5, 14, 1.2, 1.6, 1.18, 'crate'),
  cover(-3, -20, 2.6, 2.4, 1.4, 'crate'),
  cover(11, -30, 4.3, 1.7, 1.4, 'barrier'),
  cover(25, -27, 2.4, 2.4, 2.4, 'crate'),
  cover(-16, -32, 3, 1.8, 1.4, 'barrier')
]
export const landRects = [
  { x: 0, z: (landing.shore - landing.z) / 2, w: 2 * landing.x, d: landing.z + landing.shore },
  ...landing.piers.map((p) => ({
    x: p.x,
    z: (p.tip + landing.shore) / 2,
    w: p.width,
    d: p.tip - landing.shore
  }))
]
export function dryLand(x, z) {
  return (
    z <= landing.shore || landing.piers.some((p) => Math.abs(x - p.x) <= p.width / 2 && z <= p.tip)
  )
}
const glideMs = 850
export function boatThrottle(s, now) {
  if (s?.arrival == null || now < s.arrival - landing.approach) return 0
  return Math.max(0, Math.min(1, (s.arrival + glideMs - now) / glideMs))
}
export function boatZ(s, now) {
  if (s?.arrival == null) return 27
  if (now < s.arrival) {
    const progress = Math.max(0, 1 - (s.arrival - now) / landing.approach)
    return 47.5 - 19.85 * progress
  }
  // The bow is within jumping distance at zero, then glides the final 65 cm.
  return 27 + 0.65 * boatThrottle(s, now) ** 2
}
export function aboard(x, z, center) {
  const longitudinal = z - center
  return (
    longitudinal >= -4 &&
    longitudinal <= 4 &&
    Math.abs(x + 8) <= Math.min(2.12, 1.05 + (longitudinal + 4) * 0.82)
  )
}
export function carryRider(p, center) {
  if (!p.riding) return
  // A historical input in a batch must not carry its rider backwards.
  const next = Math.min(p.boatZ, center)
  p.z += next - p.boatZ
  p.boatZ = next
}
export function seaSpawn(p, s, now) {
  const i = Math.floor(p.slot / 2)
  if (p.team)
    return {
      x: [-10, 3, 15, -20][i],
      z: -41 - (i % 2) * 3,
      y: 0,
      yaw: Math.PI,
      riding: false,
      swimming: false
    }
  const center = boatZ(s, now)
  return {
    x: -8 + (i % 2 ? 1 : -1) * 0.84,
    z: center + (i < 2 ? -0.85 : 1.05),
    y: landing.deckY,
    yaw: 0,
    riding: true,
    swimming: false,
    boatZ: center
  }
}
export function moveLanding(p, s, cmd, now, dx, dz, dt, open) {
  const center = boatZ(s, now)
  carryRider(p, center)
  const deck = p.riding ? p.boatZ : center
  const swimming = p.swimming
  if (swimming) {
    dx *= 0.29
    dz *= 0.29
  }
  const bounds = (x, z) => open(x, z, landing.id)
  const canEnter = (x, z) => bounds(x, z) && (!dryLand(x, z) || p.y >= -0.23)
  const nx = p.x + dx,
    nz = p.z + dz
  if (canEnter(nx, p.z)) p.x = nx
  if (canEnter(p.x, nz)) p.z = nz
  const ladder = landing.ladders.find(
    (l) => Math.abs(p.x - l.x) < 0.91 && p.z >= l.z - 0.03 && p.z < l.z + 0.75
  )
  if (ladder && p.y < -0.2 && dz < 0 && !p.riding) {
    p.vy = 0
    p.swimming = true
    p.y = Math.min(0, p.y + dt * 1.85)
    if (p.y >= -0.22) {
      p.z = ladder.z - 0.16
      p.y = 0
      p.swimming = false
    }
    return
  }
  const land = dryLand(p.x, p.z)
  const onHull = !land && aboard(p.x, p.z, deck) && p.y >= landing.deckY - 0.035
  const floor = land ? 0 : onHull ? landing.deckY : landing.swimY
  if (cmd.jump && !p.crouch && !swimming && p.y <= floor + 0.02 && (onHull || land)) p.vy = 5.4
  p.vy -= 15 * dt
  p.y = Math.max(floor, p.y + p.vy * dt)
  if (p.y === floor) p.vy = 0
  p.riding = onHull
  if (onHull) p.boatZ = deck
  p.swimming = !land && !onHull && p.y < landing.water - 0.25
}
