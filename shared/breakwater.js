// North is negative Z. Dock tops are at zero, with the landing deck just below.
// Breakwater is open to the sea on 2 of its 4 sides: South (z > shore) and East (x > eastShore).
export const landing = {
  id: 'breakwater',
  name: 'Breakwater',
  x: 96,
  z: 108,
  minX: -43,
  maxX: 96,
  minZ: -65,
  maxZ: 108,
  landX: 43,
  landZ: 65,
  shore: 10,
  eastShore: 43,
  teams: ['Raiders', 'Defenders'],
  swapAfter: 4,
  winScore: 5,
  launchDelay: 1000,
  approach: 12000,
  defenderDelay: 2500,
  launchZ: 88,
  water: -1.23,
  swimY: -2.45,
  deckY: -0.2,
  piers: [
    { x: -8, width: 12, tip: 23 },
    { x: 15, width: 9, tip: 19 }
  ],
  eastPiers: [{ z: -24, width: 10, tip: 56 }],
  ladders: [
    { x: -11.4, z: 23, face: 'south' },
    { x: -4.6, z: 23, face: 'south' },
    { x: 15, z: 19, face: 'south' },
    { x: -23, z: 10, face: 'south' },
    { x: 3, z: 10, face: 'south' },
    { x: 26, z: 10, face: 'south' },
    { x: 43, z: -6, face: 'east' },
    { x: 56, z: -24, face: 'east' },
    { x: 43, z: -46, face: 'east' }
  ]
}
export const BOAT_MAX_HP = 360
export const BOAT_HELM = { x: 1.65, z: 3.15 }
export const BOAT_DRIVER_SEAT = { x: 1.55, z: 3.68 }

export function newBoat(now = 0) {
  return {
    x: -8,
    z: landing.launchZ,
    yaw: 0,
    speed: 0,
    steer: 0,
    throttle: 0,
    hp: BOAT_MAX_HP,
    maxHp: BOAT_MAX_HP,
    driver: null,
    manual: false,
    botDocked: false,
    sinking: false,
    sinkAt: 0,
    sinkDepth: 0,
    bumpAt: 0,
    lastAt: now
  }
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
  cover(7.5, -55, 11, 3.1, 3.15, 'oxide'),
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
  {
    x: (landing.minX + landing.eastShore) / 2,
    z: (landing.shore + landing.minZ) / 2,
    w: landing.eastShore - landing.minX,
    d: landing.shore - landing.minZ
  },
  ...landing.piers.map((p) => ({
    x: p.x,
    z: (p.tip + landing.shore) / 2,
    w: p.width,
    d: p.tip - landing.shore
  })),
  ...landing.eastPiers.map((p) => ({
    x: (landing.eastShore + p.tip) / 2,
    z: p.z,
    w: p.tip - landing.eastShore,
    d: p.width
  }))
]
export function dryLand(x, z) {
  return (
    (x <= landing.eastShore && z <= landing.shore) ||
    landing.piers.some((p) => Math.abs(x - p.x) <= p.width / 2 && z <= p.tip) ||
    landing.eastPiers.some(
      (p) => Math.abs(z - p.z) <= p.width / 2 && x >= landing.eastShore && x <= p.tip
    )
  )
}
const glideMs = 850
export function boatLaunchAt(s) {
  if (s?.arrival == null) return 0
  return s.arrival - landing.approach + landing.launchDelay
}
export function boatHeld(s, now) {
  return s?.arrival != null && now < boatLaunchAt(s)
}
export function boatThrottle(s, now) {
  if (s?.boat?.sinking) return 0
  if (boatHeld(s, now)) return 0
  if (s?.boat?.manual) return Math.min(1, Math.max(0, s.boat.throttle || 0))
  if (s?.arrival == null || now < boatLaunchAt(s)) return 0
  return Math.max(0, Math.min(1, (s.arrival + glideMs - now) / glideMs))
}
export function boatZ(s, now) {
  if (s?.boat && (s.boat.manual || s.boat.sinking)) return s.boat.z
  if (s?.arrival == null) return 27
  const launchAt = boatLaunchAt(s)
  if (now <= launchAt) return landing.launchZ
  if (now < s.arrival) {
    const travel = Math.max(1, landing.approach - landing.launchDelay)
    const progress = Math.max(0, 1 - (s.arrival - now) / travel)
    return (
      landing.launchZ - (landing.launchZ - 27.65) * (progress + 0.22 * progress * (1 - progress))
    )
  }
  // The bow is within jumping distance at zero, then glides the final 65 cm.
  return 27 + 0.65 * boatThrottle(s, now) ** 2
}
export function boatState(s, now) {
  if (s?.boat) {
    if (!s.boat.manual && !s.boat.sinking) {
      return {
        ...s.boat,
        x: -8,
        z: boatZ(s, now),
        yaw: 0,
        throttle: boatThrottle(s, now)
      }
    }
    return s.boat
  }
  return {
    ...newBoat(now),
    z: boatZ(s, now),
    throttle: boatThrottle(s, now)
  }
}
export function boatWorld(boat, lx, lz) {
  const c = Math.cos(boat.yaw || 0),
    sn = Math.sin(boat.yaw || 0)
  return {
    x: boat.x + lx * c + lz * sn,
    z: boat.z - lx * sn + lz * c
  }
}
export function boatLocal(boat, wx, wz) {
  const c = Math.cos(boat.yaw || 0),
    sn = Math.sin(boat.yaw || 0)
  const dx = wx - boat.x,
    dz = wz - boat.z
  return {
    x: dx * c - dz * sn,
    z: dx * sn + dz * c
  }
}
export function aboard(x, z, centerOrBoat) {
  let lx, lz
  if (centerOrBoat && typeof centerOrBoat === 'object') {
    if (centerOrBoat.sinking && (centerOrBoat.sinkDepth || 0) >= 0.72) return false
    const local = boatLocal(centerOrBoat, x, z)
    lx = local.x
    lz = local.z
  } else {
    lx = x + 8
    lz = z - centerOrBoat
  }
  return lz >= -4 && lz <= 4 && Math.abs(lx) <= Math.min(2.12, 1.05 + (lz + 4) * 0.82)
}
export function isBreakwaterRaider(s, p) {
  if (!p) return false
  return p.team === (s?.attackTeam ?? 0)
}
export function nearHelm(p, s, now) {
  if (!p || !isBreakwaterRaider(s, p) || !p.riding || !p.hp || s?.map !== landing.id) return false
  const boat = boatState(s, now)
  if (boat.sinking) return false
  if (boat.driver && boat.driver !== p.id) return false
  const local = boatLocal(boat, p.x, p.z)
  return Math.hypot(local.x - BOAT_HELM.x, local.z - BOAT_HELM.z) <= 3.1
}
const hullCheckPoints = [
  [0, -4.35],
  [-1.55, -3.1],
  [1.55, -3.1],
  [-2.22, -0.5],
  [2.22, -0.5],
  [-2.22, 2.2],
  [2.22, 2.2],
  [-2.1, 4.25],
  [2.1, 4.25],
  [0, 4.4]
]
export function boatCanPlace(x, z, yaw) {
  const probe = { x, z, yaw }
  for (const [lx, lz] of hullCheckPoints) {
    const w = boatWorld(probe, lx, lz)
    if (
      w.x < landing.minX + 0.8 ||
      w.x > landing.maxX - 0.8 ||
      w.z < landing.minZ + 0.8 ||
      w.z > landing.maxZ - 0.8 ||
      dryLand(w.x, w.z)
    )
      return false
  }
  return true
}
function syncRiderToBoat(p, boat) {
  if (p.boatLx == null || p.boatLz == null) {
    const local = boatLocal(boat, p.x, p.z)
    p.boatLx = local.x
    p.boatLz = local.z
  }
  const w = boatWorld(boat, p.boatLx, p.boatLz)
  p.x = w.x
  p.z = w.z
  p.boatZ = boat.z
}
export function carryRider(p, centerOrBoat) {
  if (!p.riding) return
  if (centerOrBoat && typeof centerOrBoat === 'object') {
    if (centerOrBoat.manual || centerOrBoat.sinking) {
      syncRiderToBoat(p, centerOrBoat)
      return
    }
    const center = centerOrBoat.z
    const next = Math.min(p.boatZ ?? center, center)
    p.z += next - (p.boatZ ?? center)
    p.boatZ = next
    p.boatLx = p.x - centerOrBoat.x
    p.boatLz = p.z - next
    return
  }
  // A historical input in a batch must not carry its rider backwards.
  const next = Math.min(p.boatZ, centerOrBoat)
  p.z += next - p.boatZ
  p.boatZ = next
}
export function seaSpawn(p, s, now) {
  const i = Math.floor(p.slot / 2)
  if (!isBreakwaterRaider(s, p))
    return {
      x: [-10, 3, 12, -20][i],
      z: -63.4 + (i % 2) * 0.4,
      y: 0,
      yaw: Math.PI,
      riding: false,
      driving: false,
      swimming: false
    }
  const center = boatZ(s, now)
  const lx = (i % 2 ? 1 : -1) * 0.84
  const lz = i < 2 ? -0.85 : 1.05
  return {
    x: -8 + lx,
    z: center + lz,
    y: landing.deckY,
    yaw: 0,
    riding: true,
    driving: false,
    swimming: false,
    boatZ: center,
    boatLx: lx,
    boatLz: lz
  }
}
function mirrorRider(src, dst) {
  if (!dst || dst === src) return
  dst.x = src.x
  dst.y = src.y
  dst.z = src.z
  dst.vy = src.vy
  dst.riding = src.riding
  dst.driving = src.driving
  dst.crouch = src.crouch
  dst.boatZ = src.boatZ
  dst.boatLx = src.boatLx
  dst.boatLz = src.boatLz
}
export function toggleDrive(s, p, now) {
  if (!s || s.map !== landing.id || !s.boat || s.boat.sinking) return false
  if (!p || !isBreakwaterRaider(s, p) || !p.hp) return false
  const boat = s.boat
  const inList = s.players?.find((q) => q.id === p.id)
  if (boat.driver === p.id) {
    boat.driver = null
    p.driving = false
    p.riding = true
    boat.throttle = 0
    // Step slightly inboard from the stern helm so the player can move/jump immediately.
    p.boatLx = 0.65
    p.boatLz = 2.55
    p.y = landing.deckY
    p.vy = 0
    syncRiderToBoat(p, boat)
    mirrorRider(p, inList)
    return true
  }
  if (!boat.driver && nearHelm(p, s, now)) {
    if (!boat.manual) {
      // Transition cleanly from autopilot position to manual control.
      boat.x = -8
      boat.z = boatZ(s, now)
      boat.yaw = 0
      boat.speed = boatThrottle(s, now) * 6.2
      boat.throttle = boatThrottle(s, now)
      boat.manual = true
      boat.lastAt = now
      for (const q of s.players || []) {
        if (q.riding) {
          const local = boatLocal(boat, q.x, q.z)
          q.boatLx = local.x
          q.boatLz = local.z
          q.boatZ = boat.z
        }
      }
    }
    boat.driver = p.id
    p.driving = true
    p.riding = true
    p.crouch = false
    p.boatLx = BOAT_DRIVER_SEAT.x
    p.boatLz = BOAT_DRIVER_SEAT.z
    p.y = landing.deckY
    p.vy = 0
    syncRiderToBoat(p, boat)
    mirrorRider(p, inList)
    return true
  }
  return false
}
export function damageBoat(s, amount, now) {
  if (!s?.boat || s.boat.sinking || amount <= 0) return false
  s.boat.hp = Math.max(0, Math.round(s.boat.hp - amount))
  if (s.boat.hp <= 0) {
    s.boat.sinking = true
    s.boat.sinkAt = now
    s.boat.throttle = 0
    if (s.boat.driver) {
      const driver = s.players?.find((p) => p.id === s.boat.driver)
      if (driver) driver.driving = false
      s.boat.driver = null
    }
    return true
  }
  return false
}
function normalizeYaw(a) {
  return Math.atan2(Math.sin(a), Math.cos(a))
}
export function stepBoat(s, now, driverCmd = null, fixedDt = null, driverRef = null) {
  if (!s || s.map !== landing.id || !s.boat) return 0
  const boat = s.boat
  const dt =
    fixedDt != null
      ? Math.max(0, Math.min(0.12, fixedDt))
      : Math.max(0, Math.min(0.12, (now - (boat.lastAt ?? now)) / 1000))
  // Validate current driver is alive & aboard (preferring prediction ref when provided)
  if (boat.driver) {
    const drv =
      driverRef && driverRef.id === boat.driver
        ? driverRef
        : s.players?.find((p) => p.id === boat.driver)
    if (!drv || !drv.hp || !drv.riding || boat.sinking) {
      if (drv) drv.driving = false
      const listDrv = s.players?.find((p) => p.id === boat.driver)
      if (listDrv) listDrv.driving = false
      boat.driver = null
    }
  }
  if (boat.sinking) {
    const sinkAge = Math.max(0, (now - (boat.sinkAt || now)) / 1000)
    boat.sinkDepth = Math.min(2.85, sinkAge * 0.72)
    if (dt > 0) {
      boat.speed *= Math.exp(-2.6 * dt)
      boat.steer *= Math.exp(-3 * dt)
      boat.throttle = 0
    }
    boat.lastAt = now
    if (boat.sinkDepth >= 0.72) {
      const dump = (p) => {
        if (!p?.riding) return
        p.riding = false
        p.driving = false
        p.swimming = true
        p.y = landing.water - 0.15
        p.vy = -1.2
        p.swimVx = 0
        p.swimVz = 0
        p.waterEntry = { at: now, x: p.x, z: p.z }
        p.floatAt = now
        p.onLadder = false
        losePrimary(p)
      }
      for (const p of s.players || []) dump(p)
      if (driverRef && !s.players?.includes(driverRef)) dump(driverRef)
    }
    return 0
  }
  if (!boat.manual) {
    const nextZ = boatZ(s, now)
    boat.speed = dt > 0 ? (boat.z - nextZ) / dt : 0
    boat.x = -8
    boat.z = nextZ
    boat.yaw = 0
    boat.steer = 0
    boat.throttle = boatThrottle(s, now)
    boat.lastAt = now
    return 0
  }
  if (!dt) return 0
  const side = driverCmd ? Math.max(-1, Math.min(1, driverCmd.side || 0)) : 0
  boat.steer += (side - boat.steer) * (1 - Math.exp(-dt * 11.5))
  // Hold the hull stationary during the opening 1-second launch window even if a driver is at the helm.
  if (boatHeld(s, now)) {
    boat.speed = 0
    boat.throttle = 0
    const syncHeld = (p) => {
      if (!p?.riding) return
      if (p.id === boat.driver) {
        p.boatLx = BOAT_DRIVER_SEAT.x
        p.boatLz = BOAT_DRIVER_SEAT.z
        p.y = landing.deckY
        p.vy = 0
      }
      syncRiderToBoat(p, boat)
    }
    for (const p of s.players || []) syncHeld(p)
    if (driverRef && !s.players?.includes(driverRef)) syncHeld(driverRef)
    boat.lastAt = now
    return 0
  }
  const fwd = driverCmd ? Math.max(-1, Math.min(1, driverCmd.forward || 0)) : 0
  const targetThrottle = driverCmd ? Math.max(Math.abs(fwd), Math.abs(side) * 0.35) : 0
  boat.throttle += (targetThrottle - boat.throttle) * (1 - Math.exp(-dt * 8.5))
  if (fwd > 0) boat.speed = Math.min(13.2, boat.speed + fwd * 11.4 * dt)
  else if (fwd < 0) boat.speed = Math.max(-5.2, boat.speed + fwd * 8.4 * dt)
  boat.speed *= Math.exp(-dt * (fwd ? 0.38 : Math.abs(side) > 0.1 ? 0.95 : 1.55))
  if (!fwd && Math.abs(boat.speed) < 0.04) boat.speed = 0

  const prevYaw = boat.yaw
  const prevSpeed = boat.speed
  const turnSign = boat.speed < -0.35 ? -0.75 : 1
  const turnAuth = Math.min(1, 0.58 + Math.abs(boat.speed) / 6.0)
  const candYaw = normalizeYaw(boat.yaw - boat.steer * 1.42 * turnAuth * turnSign * dt)
  const fx = -Math.sin(candYaw),
    fz = -Math.cos(candYaw)
  const nextX = boat.x + fx * boat.speed * dt
  const nextZ = boat.z + fz * boat.speed * dt
  let collided = false
  if (boatCanPlace(nextX, nextZ, candYaw)) {
    boat.x = nextX
    boat.z = nextZ
    boat.yaw = candYaw
  } else if (boatCanPlace(nextX, boat.z, candYaw)) {
    boat.x = nextX
    boat.yaw = candYaw
    boat.speed *= 0.9
    collided = true
  } else if (boatCanPlace(boat.x, nextZ, candYaw)) {
    boat.z = nextZ
    boat.yaw = candYaw
    boat.speed *= 0.9
    collided = true
  } else if (boatCanPlace(nextX, nextZ, boat.yaw)) {
    boat.x = nextX
    boat.z = nextZ
    collided = true
  } else if (boatCanPlace(nextX, boat.z, boat.yaw)) {
    boat.x = nextX
    boat.speed *= 0.9
    collided = true
  } else if (boatCanPlace(boat.x, nextZ, boat.yaw)) {
    boat.z = nextZ
    boat.speed *= 0.9
    collided = true
  } else if (boatCanPlace(boat.x, boat.z, candYaw)) {
    boat.yaw = candYaw
    boat.speed *= 0.35
    collided = true
  } else {
    collided = true
    boat.speed *= -0.12
  }
  // Only high-speed head-on impacts deal hull damage, with a cooldown so docking/sliding never sinks the boat.
  if (collided && Math.abs(prevSpeed) > 7.4 && now - (boat.bumpAt || 0) >= 900) {
    boat.bumpAt = now
    damageBoat(s, Math.round((Math.abs(prevSpeed) - 6.8) * 5.5), now)
  }
  const dyaw = normalizeYaw(boat.yaw - prevYaw)
  const syncOne = (p) => {
    if (!p?.riding) return
    if (p.id === boat.driver) {
      p.boatLx = BOAT_DRIVER_SEAT.x
      p.boatLz = BOAT_DRIVER_SEAT.z
      p.y = landing.deckY
      p.vy = 0
    }
    syncRiderToBoat(p, boat)
    if (dyaw && p.id !== boat.driver) p.yaw = normalizeYaw(p.yaw + dyaw)
  }
  for (const p of s.players || []) syncOne(p)
  if (driverRef && !s.players?.includes(driverRef)) syncOne(driverRef)
  boat.lastAt = now
  return dyaw
}

// Keep the approach between the two rows of fairway buoys clear, even when the boat is berthed.
export const boatLane = { x: -8, halfWidth: 2.85, bow: 23, stern: landing.launchZ + 5 }
function clearFairway(p, s) {
  if (s?.boat && (s.boat.manual || s.boat.sinking)) return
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
export function surfaceOffset(x, z, t, center, sinceDock, boatX = -8, boatYaw = 0) {
  const c = Math.cos(boatYaw),
    sn = Math.sin(boatYaw)
  const dx = x - boatX,
    dz = z - center
  const lx = dx * c - dz * sn
  const lz = dx * sn + dz * c
  const aft = lz + 3.6,
    sailed = landing.launchZ - center
  const base = swell(x, z, t)
  if (aft <= -1 || aft >= Math.max(24, sailed) + 10 || sinceDock > 28) return base
  const smooth = (v) => {
    v = Math.max(0, Math.min(1, v))
    return v * v * (3 - 2 * v)
  }
  const travel = Math.max(0, Math.min(26, aft)),
    after = Math.max(0, sinceDock)
  const edge = Math.abs(lx) - (1.32 + 0.31 * travel + Math.min(after, 10) * 0.78)
  const envelope =
    smooth((aft + 1) / 2.6) *
    (1 - smooth((aft - Math.max(18, sailed) - 4) / 6)) *
    Math.exp(-0.065 * travel - 0.2 * after - 0.69 * Math.abs(edge))
  return base + 0.35 * envelope * Math.cos(edge * 3.5 + 0.24 * Math.sin(aft * 0.81 - t * 1.1))
}
export function boatPose(zOrBoat, t, throttle) {
  const isObj = zOrBoat && typeof zOrBoat === 'object'
  const bx = isObj ? zOrBoat.x : -8
  const bz = isObj ? zOrBoat.z : zOrBoat
  const yaw = isObj ? zOrBoat.yaw || 0 : 0
  const steer = isObj ? zOrBoat.steer || 0 : 0
  const speed = isObj ? zOrBoat.speed || 0 : 0
  const sinkDepth = isObj ? zOrBoat.sinkDepth || 0 : 0
  const sinkProgress = Math.min(1, sinkDepth / 2.6)
  const bowPt = boatWorld({ x: bx, z: bz, yaw }, 0, -3)
  const sternPt = boatWorld({ x: bx, z: bz, yaw }, 0, 3)
  const portPt = boatWorld({ x: bx, z: bz, yaw }, -2, 0)
  const stbdPt = boatWorld({ x: bx, z: bz, yaw }, 2, 0)
  const bow = swell(bowPt.x, bowPt.z, t),
    stern = swell(sternPt.x, sternPt.z, t)
  const bankRoll = -steer * Math.min(1, Math.abs(speed) / 8.5) * 0.14
  return {
    heave: (bow + stern) * 0.5 - sinkDepth,
    pitch: (bow - stern) / 6 + 0.024 * throttle + sinkProgress * 0.36,
    roll: (swell(stbdPt.x, stbdPt.z, t) - swell(portPt.x, portPt.z, t)) / 4 + bankRoll + sinkProgress * 0.26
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
  clearFairway(p, s)
  if (!p.primaryLost) losePrimary(p)
  if (p.onLadder) return
  const dt = Math.max(0, (now - (p.floatAt ?? now - 1000 / 30)) / 1000)
  if (!dt) return
  const t = seaTime(s, now)
  const boat = boatState(s, now)
  const sinceDock = boat.manual ? 0 : (now - s.arrival) / 1000
  const target =
    landing.swimY +
    surfaceOffset(p.x, p.z, t, boat.z, sinceDock, boat.x, boat.yaw) +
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
  const boat = boatState(s, now)
  // Handle Drive toggle ([E] or touch Drive button)
  const toggled = cmd.drive ? toggleDrive(s, p, now) : false
  if (toggled && !p.driving) return
  // If this player is actively driving the boat, WASD drives & steers the boat!
  if (p.driving && s.boat?.driver === p.id && !s.boat.sinking) {
    if (cmd.jump) {
      // Jumping leaves the helm cleanly onto the deck
      toggleDrive(s, p, now)
      return
    }
    stepBoat(s, now, cmd, dt, p)
    return
  }
  if (p.driving && s.boat?.driver !== p.id) p.driving = false
  carryRider(p, boat)
  const deckBoat = p.riding && !boat.manual ? { ...boat, z: p.boatZ } : boat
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
  if (!p.riding && p.y < landing.deckY - 0.035) clearFairway(p, s)
  const ladder = landing.ladders.find((l) =>
    l.face === 'east'
      ? Math.abs(p.z - l.z) < 0.91 && p.x >= l.x - 0.03 && p.x < l.x + 0.75
      : Math.abs(p.x - l.x) < 0.91 && p.z >= l.z - 0.03 && p.z < l.z + 0.75
  )
  const climbingTowardDock = ladder && (ladder.face === 'east' ? dx < -0.001 : dz < -0.001)
  if (ladder && swimming && climbingTowardDock && p.y < -0.2) {
    p.onLadder = true
    p.floatAt = now
    p.vy = 0
    p.y = Math.min(0, p.y + dt * 1.85)
    if (p.y >= -0.22) {
      if (ladder.face === 'east') p.x = ladder.x - 0.16
      else p.z = ladder.z - 0.16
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
  const onHull = !land && aboard(p.x, p.z, deckBoat) && p.y >= landing.deckY - 0.035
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
  if (onHull) {
    p.boatZ = deckBoat.z
    const local = boatLocal(deckBoat, p.x, p.z)
    p.boatLx = local.x
    p.boatLz = local.z
  }
  if (!land && !onHull && p.y < landing.deckY - 0.035) clearFairway(p, s)
  const sinceDock = boat.manual ? 0 : (now - s.arrival) / 1000
  if (
    !land &&
    !onHull &&
    p.y <= landing.water + surfaceOffset(p.x, p.z, t, boat.z, sinceDock, boat.x, boat.yaw)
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
