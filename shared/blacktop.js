// Blacktop — large helicopter assault, bomb-plant & aerial extraction compound.
// Attackers approach from 2 open airspace sides (South & East), land the helicopter,
// plant the bomb at Site A or Site B, and extract at least 1 living attacker out of the
// airspace in the helicopter before detonation.

import { placeBombInFront, segmentBlockedByBoxes } from './bomb-utils.js'

export const blacktop = {
  id: 'blacktop',
  name: 'Blacktop',
  x: 110,
  z: 110,
  minX: -110,
  maxX: 110,
  minZ: -110,
  maxZ: 110,
  compound: 52, // Ground playable compound: x in [-52, 52], z in [-52, 52]
  extractRadius: 84, // Fly outside |x| >= 84 or |z| >= 84 after planting to extract
  teams: ['Raiders', 'Defenders'],
  swapAfter: 4, // Switch attackers and defenders after round 4
  winScore: 5,
  roundSec: 110,
  // Single realistic central industrial objective (Reactor Substation Core) — no artificial painted rings.
  sites: [{ id: 'CORE', name: 'Reactor Core', x: 0, z: -6, radius: 6.5 }],
  // Internal open-tarmac clearings used only by bot pilots (no painted helipads; players can land anywhere open).
  pads: [
    { id: 'S', x: -24, z: 36, radius: 7.5 },
    { id: 'E', x: 36, z: -18, radius: 7.5 },
    { id: 'NW', x: -34, z: -34, radius: 7.5 }
  ]
}

export const HELI_MAX_HP = 620
export const HELI_MAX_Y = 20
export const HELI_CRUISE_Y = 12
export const HELI_PILOT_SEAT = { x: 0, y: 0.72, z: -1.45 }
export const HELI_CABIN_SEATS = [
  { x: -0.92, y: 0.65, z: 0.45 },
  { x: 0.92, y: 0.65, z: 0.45 },
  { x: -0.92, y: 0.65, z: 1.55 },
  { x: 0.92, y: 0.65, z: 1.55 }
]
export const BOMB_PLANT_MS = 3000
export const BOMB_DEFUSE_MS = 4500
export const BOMB_FUSE_MS = 35000

const cover = (x, z, w, d, h, paint, landmark) => ({ x, z, w, d, h, paint, landmark })

// Rich, densely covered 104m x 104m industrial airbase & substation compound.
// Many distinct realistic structure types break long sightlines and shelter helicopter landing zones.
blacktop.covers = [
  // Central Reactor Core structural transformer piers & close-in pinch barriers (0, -6)
  cover(-7.5, -6, 2.4, 8.2, 3.6, 'bone', 'substation'),
  cover(7.5, -6, 2.4, 8.2, 3.6, 'bone', 'substation'),
  cover(0, -13.5, 9.6, 2.6, 3.4, 'teal'),
  cover(-4.2, 1.8, 3.8, 1.5, 1.35, 'barrier'),
  cover(4.2, 1.8, 3.8, 1.5, 1.35, 'barrier'),
  cover(-12.5, -6, 2.2, 3.4, 1.65, 'crate'),
  cover(12.5, -6, 2.2, 3.4, 1.65, 'crate'),

  // North Hangars, Radar Comms Shelter & Command Office
  cover(-18, -39, 13.0, 5.4, 5.4, 'bone', 'hangar'),
  cover(15, -39, 12.6, 5.2, 5.2, 'teal', 'hangar'),
  cover(-2, -31, 6.4, 3.2, 3.6, 'bone', 'command'),
  cover(32, -36, 5.6, 4.4, 3.5, 'slate', 'radarShelter'),
  cover(-14, -23, 4.6, 2.2, 1.65, 'crate'),
  cover(14, -23, 4.8, 2.2, 1.65, 'crate'),
  cover(-2, -21, 4.2, 1.5, 1.4, 'barrier'),
  cover(24, -27, 3.0, 6.8, 2.8, 'olive', 'truck'),

  // West Industrial Fuel Farm & Logistics Yard (protects NW landing apron -34, -34)
  cover(-36, -19, 8.4, 3.2, 3.3, 'cream', 'fuelTank'),
  cover(-36, -12, 8.4, 3.2, 3.3, 'cream', 'fuelTank'),
  cover(-22, -16, 3.2, 7.6, 3.2, 'teal'),
  cover(-43, -4, 3.0, 9.2, 3.3, 'bone'),
  cover(-32, 4, 3.2, 10.2, 3.4, 'oxide'),
  cover(-20, 4, 6.6, 2.8, 3.2, 'bone'),
  cover(-24, -4, 4.2, 1.6, 1.4, 'barrier'),
  cover(-13, 8, 2.6, 4.2, 2.1, 'crate'),
  cover(-42, 14, 3.2, 7.2, 2.8, 'olive', 'truck'),
  cover(-28, 17, 7.2, 2.2, 3.0, 'concrete', 'blastWall'),

  // East Apron, Blast Deflectors, Trucks & Checkpoint (shelters East landing zone 36, -18)
  cover(22, -12, 3.2, 8.6, 3.3, 'oxide'),
  cover(26, -2, 7.0, 2.2, 3.0, 'concrete', 'blastWall'),
  cover(43, -4, 3.8, 3.4, 2.9, 'bone', 'guardHouse'),
  cover(22, 10, 8.4, 3.2, 3.4, 'bone'),
  cover(35, 10, 3.2, 7.4, 2.8, 'olive', 'truck'),
  cover(42, 22, 3.2, 9.4, 3.3, 'teal'),
  cover(14, 21, 7.4, 3.0, 3.2, 'oxide'),
  cover(14, 4, 2.4, 4.6, 1.65, 'crate'),
  cover(28, 22, 5.2, 2.4, 2.1, 'crate'),
  cover(34, 34, 8.2, 3.2, 3.3, 'cream', 'fuelTank'),

  // South Courtyard, Blast Deflectors, Trucks & Gatehouse (shelters South landing zone -24, 36)
  cover(0, 12, 7.8, 2.8, 3.2, 'teal'),
  cover(-10, 22, 7.4, 2.2, 3.0, 'concrete', 'blastWall'),
  cover(4, 26, 6.8, 2.8, 2.8, 'olive', 'truck'),
  cover(-6, 36, 6.8, 2.8, 3.2, 'oxide'),
  cover(-38, 28, 6.4, 2.8, 3.2, 'teal'),
  cover(18, 36, 7.2, 2.8, 3.2, 'bone'),
  cover(-10, 44, 3.8, 3.4, 2.9, 'bone', 'guardHouse'),
  cover(10, 44, 4.6, 1.6, 1.4, 'barrier')
]

export function isAttacker(s, p) {
  if (!s || !p) return false
  const atk = s.attackTeam ?? 0
  return p.team === atk
}

export function onCompoundGround(x, z) {
  return Math.abs(x) <= blacktop.compound && Math.abs(z) <= blacktop.compound
}

export function newHeli(round = 1, now = 0) {
  // Attackers alternate between 2 open airspace sides: South (odd rounds) & East (even rounds).
  const eastApproach = round % 2 === 0
  return {
    x: eastApproach ? 92 : 0,
    y: HELI_CRUISE_Y,
    z: eastApproach ? -8 : 92,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: eastApproach ? Math.PI / 2 : 0,
    pitch: 0,
    roll: 0,
    rpm: 1,
    hp: HELI_MAX_HP,
    maxHp: HELI_MAX_HP,
    pilot: null,
    destroyed: false,
    crashAt: 0,
    extracted: false,
    extractedCount: 0,
    landed: false,
    lastAt: now
  }
}

export function newBomb() {
  return {
    state: 'carried', // 'carried' | 'planted' | 'defused' | 'detonated'
    siteId: null,
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    plantedAt: 0,
    detonateAt: 0,
    defusedAt: 0,
    planterId: null,
    plantProgress: 0,
    defuserId: null,
    defuseProgress: 0
  }
}

function normalizeYaw(a) {
  return Math.atan2(Math.sin(a), Math.cos(a))
}

export function heliWorld(heli, lx, ly, lz) {
  const c = Math.cos(heli.yaw || 0),
    sn = Math.sin(heli.yaw || 0)
  return {
    x: heli.x + lx * c + lz * sn,
    y: Math.max(0, (heli.y || 0) + ly),
    z: heli.z - lx * sn + lz * c
  }
}

export function heliLocal(heli, wx, wz) {
  const c = Math.cos(heli.yaw || 0),
    sn = Math.sin(heli.yaw || 0)
  const dx = wx - heli.x,
    dz = wz - heli.z
  return {
    x: dx * c - dz * sn,
    z: dx * sn + dz * c
  }
}

export function nearHeli(p, s) {
  if (!p || !p.hp || !s?.heli || s.heli.destroyed || s.heli.extracted) return false
  if (!isAttacker(s, p)) return false
  if (p.inHeli) return true
  const h = s.heli
  if (h.y > 2.8) return false
  return Math.hypot(p.x - h.x, p.z - h.z) <= 5.4
}

let cachedCoverBoxes = null
function blacktopCoverBoxes() {
  if (!cachedCoverBoxes) {
    cachedCoverBoxes = blacktop.covers.map((c) => [
      c.x - c.w / 2,
      0,
      c.z - c.d / 2,
      c.x + c.w / 2,
      c.h,
      c.z + c.d / 2
    ])
  }
  return cachedCoverBoxes
}

export function nearBombSite(p, s) {
  if (!p || !p.hp || p.inHeli || !s || s.map !== blacktop.id) return null
  if (!isAttacker(s, p) || s.bomb?.state !== 'carried') return null
  if (Math.abs(p.y || 0) > 1.8) return null
  for (const site of blacktop.sites) {
    if (Math.hypot(p.x - site.x, p.z - site.z) <= site.radius) return site
  }
  return null
}

export function nearPlantedBomb(p, s) {
  if (!p || !p.hp || p.inHeli || !s || s.map !== blacktop.id) return false
  if (isAttacker(s, p) || s.bomb?.state !== 'planted') return false
  if (Math.abs((p.y || 0) - (s.bomb.y || 0)) > 1.8) return false
  if (Math.hypot(p.x - s.bomb.x, p.z - s.bomb.z) > 4.1) return false
  return !segmentBlockedByBoxes(
    p.x,
    (p.y || 0) + 1.15,
    p.z,
    s.bomb.x,
    (s.bomb.y || 0) + 0.34,
    s.bomb.z,
    blacktopCoverBoxes()
  )
}

export function heliCanLandAt(x, z) {
  if (Math.abs(x) > blacktop.compound - 3.6 || Math.abs(z) > blacktop.compound - 3.6) return false
  const padR = 3.2
  for (const b of blacktop.covers) {
    if (Math.abs(x - b.x) < b.w / 2 + padR && Math.abs(z - b.z) < b.d / 2 + padR) return false
  }
  return true
}

function heliObstacleFloor(x, z) {
  let roof = 0
  const r = 3.0
  for (const b of blacktop.covers) {
    if (Math.abs(x - b.x) < b.w / 2 + r && Math.abs(z - b.z) < b.d / 2 + r) {
      if (b.h > roof) roof = b.h
    }
  }
  return roof
}

export function heliCanPlace(x, y, z, allowExtract = false, curX = 0, curZ = 0) {
  const maxHard = blacktop.x - 2
  const baseLimit = allowExtract ? maxHard : blacktop.extractRadius - 1.5
  const limX = Math.min(maxHard, Math.max(baseLimit, Math.abs(curX) + 0.2))
  const limZ = Math.min(maxHard, Math.max(baseLimit, Math.abs(curZ) + 0.2))
  if (Math.abs(x) > limX || Math.abs(z) > limZ) return false
  if (y < 0 || y > HELI_MAX_Y) return false
  // Below cover roof height, require clear ground inside the compound
  if (y < 4.5) {
    const roof = heliObstacleFloor(x, z)
    if (roof > 0 && y < roof + 0.45) return false
  }
  return true
}

function syncOccupantToHeli(p, heli) {
  if (!p?.inHeli) return
  const seat = p.piloting
    ? HELI_PILOT_SEAT
    : HELI_CABIN_SEATS[(p.heliSeat || 0) % HELI_CABIN_SEATS.length]
  const w = heliWorld(heli, seat.x, seat.y, seat.z)
  p.x = w.x
  p.y = w.y
  p.z = w.z
  p.vy = 0
}

function mirrorOccupant(src, dst) {
  if (!dst || dst === src) return
  dst.x = src.x
  dst.y = src.y
  dst.z = src.z
  dst.vy = src.vy
  dst.inHeli = src.inHeli
  dst.piloting = src.piloting
  dst.heliSeat = src.heliSeat
  dst.extracted = src.extracted
  dst.crouch = src.crouch
}

function findExitPoint(heli, sideSign = 1) {
  const candidates = [
    [sideSign * 3.1, 0.4],
    [-sideSign * 3.1, 0.4],
    [0, -4.2],
    [0, 4.2],
    [sideSign * 3.6, -2.0],
    [-sideSign * 3.6, 2.0]
  ]
  for (const [lx, lz] of candidates) {
    const w = heliWorld(heli, lx, 0, lz)
    if (
      onCompoundGround(w.x, w.z) &&
      !blacktop.covers.some(
        (b) => Math.abs(w.x - b.x) < b.w / 2 + 0.5 && Math.abs(w.z - b.z) < b.d / 2 + 0.5
      )
    ) {
      return w
    }
  }
  return {
    x: Math.max(-blacktop.compound + 1, Math.min(blacktop.compound - 1, heli.x)),
    y: 0,
    z: Math.max(-blacktop.compound + 1, Math.min(blacktop.compound - 1, heli.z))
  }
}

export function blacktopSpawn(p, s, now) {
  const atk = isAttacker(s, p)
  const teamMembers = (s.players || [])
    .filter((q) => q.team === p.team)
    .sort((a, b) => a.slot - b.slot)
  const idx = Math.max(0, teamMembers.findIndex((q) => q.id === p.id))
  if (!atk) {
    // Defenders spawn across realistic defensive positions guarding the central Reactor Core.
    const spots = [
      { x: -12, z: -18, yaw: 0.2 },
      { x: 13, z: -18, yaw: -0.3 },
      { x: 0, z: -24, yaw: Math.PI },
      { x: 12, z: 4, yaw: Math.PI }
    ]
    const spot = spots[idx % spots.length]
    return {
      x: spot.x,
      y: 0,
      z: spot.z,
      yaw: spot.yaw,
      inHeli: false,
      piloting: false,
      heliSeat: 0,
      extracted: false
    }
  }
  const heli = s.heli || newHeli(s.round, now)
  // First human attacker (or first attacker bot if all bots) takes the pilot seat at round start.
  const humanAttackers = teamMembers.filter((q) => !q.bot)
  const pilotCandidate = humanAttackers[0] || teamMembers[0]
  const isPilot = pilotCandidate && pilotCandidate.id === p.id
  if (isPilot && s.heli) s.heli.pilot = p.id
  const seatIdx = idx % HELI_CABIN_SEATS.length
  const seat = isPilot ? HELI_PILOT_SEAT : HELI_CABIN_SEATS[seatIdx]
  const w = heliWorld(heli, seat.x, seat.y, seat.z)
  return {
    x: w.x,
    y: w.y,
    z: w.z,
    yaw: heli.yaw,
    inHeli: true,
    piloting: !!isPilot,
    heliSeat: seatIdx,
    extracted: false
  }
}

export function toggleHeli(s, p) {
  if (!s || s.map !== blacktop.id || !s.heli || s.heli.destroyed || s.heli.extracted) return false
  if (!p || !p.hp || !isAttacker(s, p)) return false
  const heli = s.heli
  const inList = s.players?.find((q) => q.id === p.id)

  if (p.inHeli) {
    // Can only disembark when landed or hovering very low over the compound!
    if (heli.y > 2.6 || !onCompoundGround(heli.x, heli.z)) return false
    if (heli.pilot === p.id) {
      heli.pilot = null
      p.piloting = false
    }
    p.inHeli = false
    const exit = findExitPoint(heli, (p.slot % 2 ? 1 : -1))
    p.x = exit.x
    p.z = exit.z
    p.y = Math.max(0, heli.y)
    p.vy = 0
    mirrorOccupant(p, inList)
    return true
  }

  // Board the helicopter from the ground
  if (!nearHeli(p, s)) return false
  p.inHeli = true
  p.crouch = false
  if (!heli.pilot) {
    heli.pilot = p.id
    p.piloting = true
  } else {
    p.piloting = false
    p.heliSeat = p.slot % HELI_CABIN_SEATS.length
  }
  syncOccupantToHeli(p, heli)
  mirrorOccupant(p, inList)
  return true
}

export function damageHeli(s, amount, now) {
  if (!s?.heli || s.heli.destroyed || s.heli.extracted || amount <= 0) return false
  s.heli.hp = Math.max(0, Math.round(s.heli.hp - amount))
  if (s.heli.hp <= 0) {
    s.heli.destroyed = true
    s.heli.crashAt = now
    s.heli.pilot = null
    s.heli.rpm = 0
    for (const p of s.players || []) {
      if (p.inHeli) {
        p.inHeli = false
        p.piloting = false
        // Crash eliminates anyone still inside the airborne wreck
        p.hp = 0
        p.deaths = (p.deaths || 0) + 1
      }
    }
    return true
  }
  return false
}

export function stepHeli(s, now, pilotCmd = null, fixedDt = null, pilotRef = null) {
  if (!s || s.map !== blacktop.id || !s.heli) return 0
  const heli = s.heli
  const dt =
    fixedDt != null
      ? Math.max(0, Math.min(0.12, fixedDt))
      : Math.max(0, Math.min(0.12, (now - (heli.lastAt ?? now)) / 1000))

  if (heli.destroyed) {
    if (dt > 0 && heli.y > 0) {
      heli.vy = (heli.vy || 0) - 18 * dt
      heli.y = Math.max(0, heli.y + heli.vy * dt)
      heli.roll = Math.min(0.65, (heli.roll || 0) + dt * 0.9)
      heli.pitch = Math.min(0.4, (heli.pitch || 0) + dt * 0.5)
    }
    heli.lastAt = now
    return 0
  }

  if (heli.extracted) {
    // Keep cruising away cleanly out of the zone after extraction
    if (dt > 0) {
      heli.rpm = 1
      const fx = -Math.sin(heli.yaw || 0),
        fz = -Math.cos(heli.yaw || 0)
      heli.x = Math.max(-blacktop.x + 2, Math.min(blacktop.x - 2, heli.x + fx * 10 * dt))
      heli.z = Math.max(-blacktop.z + 2, Math.min(blacktop.z - 2, heli.z + fz * 10 * dt))
      for (const p of s.players || []) if (p.inHeli) syncOccupantToHeli(p, heli)
      if (pilotRef && !s.players?.includes(pilotRef) && pilotRef.inHeli)
        syncOccupantToHeli(pilotRef, heli)
    }
    heli.lastAt = now
    return 0
  }

  // Validate active pilot
  if (heli.pilot) {
    const drv =
      pilotRef && pilotRef.id === heli.pilot
        ? pilotRef
        : s.players?.find((p) => p.id === heli.pilot)
    if (!drv || !drv.hp || !drv.inHeli) {
      if (drv) drv.piloting = false
      const listDrv = s.players?.find((p) => p.id === heli.pilot)
      if (listDrv) listDrv.piloting = false
      heli.pilot = null
    }
  }

  if (!dt) return 0

  const hasPilot = !!heli.pilot && !!pilotCmd
  const fwd = hasPilot ? Math.max(-1, Math.min(1, pilotCmd.forward || 0)) : 0
  const side = hasPilot ? Math.max(-1, Math.min(1, pilotCmd.side || 0)) : 0
  const climb = hasPilot ? (pilotCmd.up ? 1 : 0) - (pilotCmd.down ? 1 : 0) : 0

  const targetRpm = hasPilot || heli.y > 0.25 ? 1 : 0.22
  heli.rpm += (targetRpm - heli.rpm) * (1 - Math.exp(-dt * 4.5))

  const prevYaw = heli.yaw || 0
  const yawRate = heli.y > 0.4 ? 1.55 : 0.45
  heli.yaw = normalizeYaw(prevYaw - side * yawRate * dt)

  const fx = -Math.sin(heli.yaw),
    fz = -Math.cos(heli.yaw)

  // Vertical collective thrust: Space ascends, Shift/C/Q descends.
  // Pressing W/S while landed automatically lifts gently off the skids so moving feels effortless!
  let targetVy = 0
  if (hasPilot) {
    if (climb !== 0) targetVy = climb * 9.0
    else if (Math.abs(fwd) > 0.15 && heli.y < 1.6) targetVy = 4.2
  } else if (heli.y > 0.05) {
    // Auto-settle gently toward ground if pilot exits while hovering low
    targetVy = heli.y < 3.0 ? -2.2 : 0
  }
  heli.vy += (targetVy - (heli.vy || 0)) * (1 - Math.exp(-dt * 7.2))

  // Horizontal flight velocity
  const airAuth = heli.y > 0.18 || Math.abs(fwd) > 0.15 ? 1 : 0
  const speedCap = 24
  const targetVx = fx * fwd * speedCap * airAuth
  const targetVz = fz * fwd * speedCap * airAuth
  const accelRate = fwd ? 3.8 : 2.6
  heli.vx += (targetVx - (heli.vx || 0)) * (1 - Math.exp(-dt * accelRate))
  heli.vz += (targetVz - (heli.vz || 0)) * (1 - Math.exp(-dt * accelRate))

  const allowExtract = s.bomb?.state === 'planted'
  const nextX = heli.x + heli.vx * dt
  const nextZ = heli.z + heli.vz * dt
  let nextY = Math.max(0, Math.min(HELI_MAX_Y, heli.y + heli.vy * dt))

  // Keep helicopter above ground obstacles when descending
  const floorY = heliObstacleFloor(nextX, nextZ)
  if (floorY > 0 && nextY < floorY + 0.5) {
    if (heli.y >= floorY + 0.45) {
      nextY = floorY + 0.5
      heli.vy = Math.max(0, heli.vy)
    }
  }

  if (heliCanPlace(nextX, nextY, nextZ, allowExtract, heli.x, heli.z)) {
    heli.x = nextX
    heli.y = nextY
    heli.z = nextZ
  } else if (heliCanPlace(nextX, nextY, heli.z, allowExtract, heli.x, heli.z)) {
    heli.x = nextX
    heli.y = nextY
    heli.vz *= 0.2
  } else if (heliCanPlace(heli.x, nextY, nextZ, allowExtract, heli.x, heli.z)) {
    heli.y = nextY
    heli.z = nextZ
    heli.vx *= 0.2
  } else if (heliCanPlace(heli.x, nextY, heli.z, allowExtract, heli.x, heli.z)) {
    heli.y = nextY
    heli.vx *= 0.2
    heli.vz *= 0.2
  } else {
    heli.vx *= 0.2
    heli.vz *= 0.2
    heli.vy = Math.max(0, heli.vy)
  }

  // Snap cleanly to ground when hovering right on the tarmac
  if (heli.y < 0.08 && climb <= 0 && floorY === 0 && onCompoundGround(heli.x, heli.z)) {
    heli.y = 0
    heli.vy = 0
    heli.vx *= Math.exp(-dt * 8)
    heli.vz *= Math.exp(-dt * 8)
  }
  heli.landed = heli.y <= 0.15 && onCompoundGround(heli.x, heli.z)

  // Smooth aerodynamic pitch & roll banking
  const targetPitch = heli.landed ? 0 : -fwd * 0.22
  const targetRoll = heli.landed ? 0 : -side * 0.26
  heli.pitch += (targetPitch - (heli.pitch || 0)) * (1 - Math.exp(-dt * 7.5))
  heli.roll += (targetRoll - (heli.roll || 0)) * (1 - Math.exp(-dt * 7.5))

  // Check mission extraction! Once the bomb is planted, flying past the perimeter extracts everyone aboard!
  if (
    allowExtract &&
    !heli.extracted &&
    heli.y >= 2.0 &&
    (Math.abs(heli.x) >= blacktop.extractRadius || Math.abs(heli.z) >= blacktop.extractRadius)
  ) {
    let count = 0
    for (const p of s.players || []) {
      if (p.inHeli && p.hp > 0 && isAttacker(s, p)) {
        p.extracted = true
        count++
      }
    }
    if (pilotRef && pilotRef.inHeli && pilotRef.hp > 0 && isAttacker(s, pilotRef)) {
      pilotRef.extracted = true
      if (!s.players?.includes(pilotRef)) count = Math.max(1, count)
    }
    if (count > 0) {
      heli.extracted = true
      heli.extractedCount = count
    }
  }

  const dyaw = normalizeYaw(heli.yaw - prevYaw)
  const syncOne = (p) => {
    if (!p?.inHeli) return
    syncOccupantToHeli(p, heli)
    if (dyaw && !p.piloting) p.yaw = normalizeYaw(p.yaw + dyaw)
  }
  for (const p of s.players || []) syncOne(p)
  if (pilotRef && !s.players?.includes(pilotRef)) syncOne(pilotRef)

  heli.lastAt = now
  return dyaw
}

export function stepBombInteraction(s, p, cmd, now, dt, open = null) {
  if (!s || s.map !== blacktop.id || !s.bomb || !p || !p.hp || p.inHeli) return false
  const bomb = s.bomb
  const atk = isAttacker(s, p)
  const grounded = (p.y || 0) <= 0.08 && Math.abs(p.vy || 0) <= 0.25

  if (!grounded) {
    if (bomb.planterId === p.id) {
      bomb.planterId = null
      bomb.plantProgress = 0
      bomb.siteId = null
    }
    if (bomb.defuserId === p.id) {
      bomb.defuserId = null
      bomb.defuseProgress = 0
    }
    return false
  }

  // Attacker planting the bomb at the Reactor Core
  if (atk && bomb.state === 'carried') {
    const site = nearBombSite(p, s)
    if (site && cmd.interact) {
      if (bomb.planterId && bomb.planterId !== p.id) return false
      const prevProg = bomb.planterId === p.id ? bomb.plantProgress || 0 : 0
      bomb.planterId = p.id
      bomb.siteId = site.id
      if (prevProg < 0.74) {
        const spot = placeBombInFront(
          p,
          site,
          (x, z) => onCompoundGround(x, z) && (!open || open(x, z, blacktop.id, 0)),
          0
        )
        bomb.x = spot.x
        bomb.y = spot.y
        bomb.z = spot.z
        bomb.yaw = spot.yaw
      }
      p.crouch = true
      p.reloadAt = 0
      p.trigger = false
      p.y = 0
      p.vy = 0
      p.vx = 0
      p.vz = 0
      bomb.plantProgress = Math.min(1, prevProg + (dt * 1000) / BOMB_PLANT_MS)
      if (bomb.plantProgress >= 1) {
        bomb.state = 'planted'
        bomb.siteId = site.id
        bomb.y = 0
        bomb.plantedAt = now
        bomb.detonateAt = now + BOMB_FUSE_MS
        bomb.planterId = null
        bomb.plantProgress = 1
        // Give the round clock enough room for the full fuse
        if (s.until && s.until < bomb.detonateAt + 1000) s.until = bomb.detonateAt + 1000
        p.plants = (p.plants || 0) + 1
      }
      return true
    } else if (bomb.planterId === p.id) {
      bomb.planterId = null
      bomb.plantProgress = 0
      bomb.siteId = null
    }
  }

  // Defender defusing the planted bomb
  if (!atk && bomb.state === 'planted') {
    if (nearPlantedBomb(p, s) && cmd.interact) {
      if (bomb.defuserId && bomb.defuserId !== p.id) return false
      bomb.defuserId = p.id
      p.crouch = true
      p.reloadAt = 0
      p.trigger = false
      p.y = 0
      p.vy = 0
      p.vx = 0
      p.vz = 0
      bomb.defuseProgress = Math.min(1, (bomb.defuseProgress || 0) + (dt * 1000) / BOMB_DEFUSE_MS)
      if (bomb.defuseProgress >= 1) {
        bomb.state = 'defused'
        bomb.defusedAt = now
        bomb.defuserId = null
        bomb.defuseProgress = 1
        p.defuses = (p.defuses || 0) + 1
      }
      return true
    } else if (bomb.defuserId === p.id) {
      bomb.defuserId = null
      bomb.defuseProgress = 0
    }
  }
  return false
}

export function moveBlacktop(p, s, cmd, now, dx, dz, dt, open) {
  // Handle Heli board/exit toggle ([E] when not planting/defusing)
  const canPlant = !!nearBombSite(p, s)
  const canDefuse = nearPlantedBomb(p, s)
  if (cmd.drive && !(canPlant || canDefuse)) {
    const toggled = toggleHeli(s, p)
    if (toggled) return
  }

  // Active helicopter pilot
  if (p.inHeli && p.piloting && s.heli?.pilot === p.id && !s.heli.destroyed) {
    stepHeli(s, now, cmd, dt, p)
    return
  }

  // Passenger inside the helicopter (sync to cabin seat; can shoot out of open cabin doors!)
  if (p.inHeli && s.heli && !s.heli.destroyed) {
    if (cmd.jump && s.heli.y <= 2.6 && onCompoundGround(s.heli.x, s.heli.z)) {
      toggleHeli(s, p)
      return
    }
    syncOccupantToHeli(p, s.heli)
    return
  }
  if (p.inHeli) {
    p.inHeli = false
    p.piloting = false
  }

  // Bomb planting or defusing holds the player in place while interacting
  const busyBomb = stepBombInteraction(s, p, cmd, now, dt, open)
  if (busyBomb) {
    p.vy = 0
    return
  }

  // Standard tactical ground movement restricted inside the compound perimeter
  const canStep = (x, z) => onCompoundGround(x, z) && open(x, z, blacktop.id, p.y)
  if (canStep(p.x + dx, p.z)) p.x += dx
  if (canStep(p.x, p.z + dz)) p.z += dz
  if (cmd.jump && !p.y && !p.crouch) p.vy = 5.2
  p.vy -= 15 * dt
  p.y = Math.max(0, p.y + p.vy * dt)
  if (!p.y) p.vy = 0
}
