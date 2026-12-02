// North is negative Z. Dock tops are at zero, with the landing deck just below.
export const landing = {
  id: 'breakwater',
  name: 'Breakwater',
  x: 43,
  z: 65,
  shore: 10,
  teams: ['Raiders', 'Defenders'],
  approach: 8000,
  defenderDelay: 1500,
  launchZ: 51,
  water: -1.23,
  swimY: -2.45,
  deckY: -0.2,
  piers: [
    { x: -8, width: 12, tip: 23 },
    { x: 15, width: 9, tip: 19 }
  ],
  ladders: [
    { x: -11.4, z: 23 },
    { x: -4.6, z: 23 },
    { x: 15, z: 19 },
    { x: -23, z: 10 },
    { x: 3, z: 10 },
    { x: 26, z: 10 }
  ]
}
const cover = (x, z, w, d, h, paint, landmark) => ({ x, z, w, d, h, paint, landmark })
export const tower = cover(-14, -60, 5.8, 4.2, 15, 'bone', 'watchtower')
// Keep the same player-radius allowance for a roof edge and its supporting walls.
export const onTowerDeck = (p) =>
  Math.abs(p.x - tower.x) <= tower.w / 2 + 0.34 &&
  Math.abs(p.z - tower.z) <= tower.d / 2 + 0.34 &&
  p.y >= tower.h - 0.04
const ladderZ = tower.z - tower.d / 2
landing.covers = [
  tower,
  cover(-12.6, 19.2, 1.7, 2.4, 1.55, 'crate'),
  cover(-4.3, 13.7, 2.2, 2.2, 2.65, 'crate'),
  cover(12.7, 16, 1.65, 2.1, 1.75, 'crate'),
  cover(-8.2, 7, 3.9, 1.5, 1.2, 'barrier'),
  cover(-25, 6, 4.8, 2.5, 2.4, 'crate'),
  cover(24, 6, 5.2, 1.4, 1.3, 'barrier'),
  cover(-35, -3, 3.1, 9, 3.15, 'teal'),
  cover(35, -12, 6, 3.2, 3.15, 'oxide'),
  cover(-32, -29, 7, 3.2, 3.15, 'bone'),
  cover(32, -47, 3.1, 10, 3.1, 'teal'),
  cover(6, -55, 8, 3.1, 3.15, 'oxide'),
  cover(-18, -58, 6.2, 2.8, 2.2, 'crate'),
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
    return (
      landing.launchZ - (landing.launchZ - 27.65) * (progress + 0.22 * progress * (1 - progress))
    )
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
      x: [-10, 3, 12, -20][i],
      z: -63.4 + (i % 2) * 0.4,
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
// Keep the approach between the two rows of fairway buoys clear, even when the boat is berthed.
export const boatLane = { x: -8, halfWidth: 2.85, bow: 23, stern: landing.launchZ + 5 }
function clearFairway(p) {
  const lane = boatLane,
    offset = p.x - lane.x
  if (p.z < lane.bow || p.z >= lane.stern || Math.abs(offset) >= lane.halfWidth) return
  if (lane.stern - p.z < lane.halfWidth - Math.abs(offset)) {
    p.z = lane.stern
    p.swimVz = Math.max(0, p.swimVz || 0)
  } else {
    const side = offset < 0 ? -1 : 1
    p.x = lane.x + side * lane.halfWidth
    p.swimVx = side * Math.max(0, side * (p.swimVx || 0))
  }
}
export function swimLean(p) {
  if (!p.swimming || p.onLadder) return 0
  const immersion = Math.max(0, Math.min(1, (landing.water - p.y) / 0.95))
  return -immersion * (0.32 + 0.77 * Math.min(1, Math.hypot(p.swimVx || 0, p.swimVz || 0) / 1.6))
}
export function seaTime(s, now) {
  return s?.arrival == null ? 0 : (now - s.arrival + landing.approach) / 1000
}
export function swell(x, z, t) {
  return (
    0.07 * Math.sin(0.72 * x + 0.54 * z - 1.55 * t + 0.68 * Math.sin(0.23 * z + 0.13 * x)) +
    0.043 * Math.sin(0.19 * x - 0.84 * z + 1.13 * t + 0.56 * Math.cos(0.29 * x - 0.14 * z))
  )
}
// Keep afloat bodies on the same wake crests as the water mesh.
export function surfaceOffset(x, z, t, center, sinceDock) {
  const aft = z - center + 3.6,
    sailed = landing.launchZ - center
  const base = swell(x, z, t)
  if (aft <= -1 || aft >= sailed + 10 || sinceDock > 28) return base
  const smooth = (v) => {
    v = Math.max(0, Math.min(1, v))
    return v * v * (3 - 2 * v)
  }
  const travel = Math.max(0, Math.min(26, aft)),
    after = Math.max(0, sinceDock)
  const edge = Math.abs(x + 8) - (1.32 + 0.31 * travel + Math.min(after, 10) * 0.78)
  const envelope =
    smooth((aft + 1) / 2.6) *
    (1 - smooth((aft - sailed - 4) / 6)) *
    Math.exp(-0.065 * travel - 0.2 * after - 0.69 * Math.abs(edge))
  return base + 0.35 * envelope * Math.cos(edge * 3.5 + 0.24 * Math.sin(aft * 0.81 - t * 1.1))
}
export function boatPose(z, t, throttle) {
  const bow = swell(-8, z - 3, t),
    stern = swell(-8, z + 3, t)
  return {
    heave: (bow + stern) * 0.5,
    pitch: (bow - stern) / 6 + 0.024 * throttle,
    roll: (swell(-6, z, t) - swell(-10, z, t)) / 4
  }
}
function losePrimary(p) {
  p.primaryLost = true
  p.gun = 1
  p.reloadAt = 0
  p.crouch = false
  p.mags = [0, p.mags[1]]
  p.reserves = [0, p.reserves[1]]
}
// The shared clock also settles idle network swimmers between input packets.
export function floatSwimmer(p, s, now) {
  clearFairway(p)
  if (!p.primaryLost) losePrimary(p)
  if (p.onLadder) return
  const dt = Math.max(0, (now - (p.floatAt ?? now - 1000 / 30)) / 1000)
  if (!dt) return
  const t = seaTime(s, now)
  const target =
    landing.swimY +
    surfaceOffset(p.x, p.z, t, boatZ(s, now), (now - s.arrival) / 1000) +
    0.035 * Math.cos(t * 5.4)
  // Closed-form critically damped spring. Long packet gaps settle without overshoot.
  const offset = p.y - target,
    rate = p.vy + 5 * offset,
    decay = Math.exp(-5 * dt)
  p.y = target + (offset + rate * dt) * decay
  p.vy = (p.vy - 5 * rate * dt) * decay
  p.floatAt = now
}
export function moveLanding(p, s, cmd, now, dx, dz, dt, open) {
  const center = boatZ(s, now)
  carryRider(p, center)
  const deck = p.riding ? p.boatZ : center
  const swimming = p.swimming
  const t = seaTime(s, now)
  if (swimming) {
    // Strokes accelerate the swimmer. Water drag carries the body between strokes.
    const stroke = 1.72 + 0.49 * Math.cos(t * 5.4)
    const norm = Math.hypot(dx, dz)
    const effort = Math.min(1, Math.hypot(cmd.side, cmd.forward))
    const drive = norm > 0 ? (stroke * effort) / norm : 0
    const response = 1 - Math.exp(-dt * (norm ? 4.8 : 2.9))
    p.swimVx = (p.swimVx || 0) * (1 - response) + dx * drive * response
    p.swimVz = (p.swimVz || 0) * (1 - response) + dz * drive * response
    dx = p.swimVx * dt
    dz = p.swimVz * dt
  }
  // The yellow ladder is fixed to the back face. Forward climbs and reverse descends.
  const atTowerLadder =
    Math.abs(p.x - tower.x) < 0.76 && p.z >= ladderZ - 0.85 && p.z <= ladderZ + 0.38
  const climbUp = atTowerLadder && dz > 0.001 && p.y < tower.h && !cmd.jump
  const climbDown = atTowerLadder && dz < -0.001 && p.y > 0 && p.y <= tower.h + 0.02 && !cmd.jump
  if (climbUp || climbDown || (p.towerLadder && !cmd.jump && Math.abs(dx) < 0.045)) {
    p.towerLadder = true
    p.x = tower.x
    p.z = ladderZ - 0.4
    p.vy = 0
    p.y = Math.max(0, Math.min(tower.h, p.y + (climbUp ? 4.9 : climbDown ? -4.9 : 0) * dt))
    if (p.y === tower.h || p.y === 0) {
      p.towerLadder = false
      p.z = ladderZ + (p.y ? 0.32 : -0.6)
    }
    return
  }
  p.towerLadder = false
  const canEnter = (x, z) =>
    open(x, z, landing.id, p.y) && (!dryLand(x, z) || (!swimming && p.y >= -0.23))
  if (canEnter(p.x + dx, p.z)) p.x += dx
  if (canEnter(p.x, p.z + dz)) p.z += dz
  if (!p.riding && p.y < landing.deckY - 0.035) clearFairway(p)
  const ladder = landing.ladders.find(
    (l) => Math.abs(p.x - l.x) < 0.91 && p.z >= l.z - 0.03 && p.z < l.z + 0.75
  )
  if (ladder && swimming && dz < -0.001 && p.y < -0.2) {
    p.onLadder = true
    p.floatAt = now
    p.vy = 0
    p.y = Math.min(0, p.y + dt * 1.85)
    if (p.y >= -0.22) {
      p.z = ladder.z - 0.16
      p.y = 0
      p.onLadder = false
      p.swimming = false
      p.swimVx = p.swimVz = 0
    }
    return
  }
  if (swimming) {
    p.onLadder = false
    floatSwimmer(p, s, now)
    return
  }
  const land = dryLand(p.x, p.z)
  const onHull = !land && aboard(p.x, p.z, deck) && p.y >= landing.deckY - 0.035
  const onTower = onTowerDeck(p)
  const floor = onTower ? tower.h : land ? 0 : onHull ? landing.deckY : -Infinity
  if (cmd.jump && !p.crouch && p.y <= floor + 0.02) p.vy = 5.4
  p.vy -= 15 * dt
  p.y = Math.max(floor, p.y + p.vy * dt)
  if (p.y === floor) {
    if (land && p.vy < -12) {
      const damage = Math.min(p.hp, Math.max(1, Math.round((-p.vy - 12) * 4.7)))
      p.hp -= damage
      p.fallHit = { at: now, damage }
    }
    p.vy = 0
  }
  p.riding = onHull
  if (onHull) p.boatZ = deck
  if (!land && !onHull && p.y < landing.deckY - 0.035) clearFairway(p)
  if (
    !land &&
    !onHull &&
    p.y <= landing.water + surfaceOffset(p.x, p.z, t, center, (now - s.arrival) / 1000)
  ) {
    p.swimming = true
    p.swimVx = (dx / dt) * 0.23
    p.swimVz = (dz / dt) * 0.23
    p.waterEntry = { at: now, x: p.x, z: p.z }
    p.vy = Math.max(-3.3, p.vy)
    p.floatAt = now
    p.onLadder = false
    losePrimary(p)
  }
}
