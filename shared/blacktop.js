// Blacktop — large helicopter assault, bomb-plant & aerial extraction compound.
// Attackers approach from 2 open airspace sides (South & East), land the helicopter,
// plant the bomb at Site A or Site B, and extract at least 1 living attacker out of the
// airspace in the helicopter before detonation.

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
  maxRounds: 6,
  swapAfter: 4, // Switch attackers and defenders after round 4
  winScore: 4,
  roundSec: 110,
  sites: [
    { id: 'A', name: 'Site A · Reactor', x: -16, z: -16, radius: 4.5 },
    { id: 'B', name: 'Site B · Vault', x: 18, z: 8, radius: 4.5 }
  ],
  pads: [
    { id: 'H1', name: 'South Pad', x: -24, z: 36, radius: 7.5 },
    { id: 'H2', name: 'East Pad', x: 36, z: -18, radius: 7.5 },
    { id: 'H3', name: 'North-West Pad', x: -34, z: -34, radius: 7.5 }
  ]
}

export const HELI_MAX_HP = 520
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

// Spacious 104m x 104m compound with clear helicopter landing pads (H1, H2, H3),
// two distinct bomb sites (A & B), and rich tactical lanes & pinch points.
blacktop.covers = [
  // Central command bunker separating Site A and Site B
  cover(0, -4, 9.5, 4.2, 4.2, 'bone', 'command'),
  cover(2, -16, 4.0, 9.0, 3.6, 'teal'),
  cover(-8, 12, 8.2, 3.4, 3.4, 'oxide'),

  // Site A (Reactor, -16, -16) perimeter walls & pinch-point cover
  cover(-24, -16, 2.8, 10.5, 3.3, 'teal'),
  cover(-16, -25, 10.5, 2.8, 3.3, 'bone'),
  cover(-9, -20, 2.2, 4.0, 1.5, 'barrier'),
  cover(-20, -8, 4.8, 1.8, 1.4, 'barrier'),
  cover(-13, -10, 2.1, 2.1, 1.6, 'crate'),

  // Site B (Vault, 18, 8) perimeter walls & pinch-point cover
  cover(27, 8, 2.8, 11.0, 3.4, 'oxide'),
  cover(18, 18, 10.2, 2.8, 3.4, 'bone'),
  cover(10, 4, 2.4, 5.2, 2.6, 'crate'),
  cover(19, -1, 5.0, 1.7, 1.4, 'barrier'),
  cover(14, 13, 2.2, 2.2, 1.55, 'crate'),

  // South approach lane & cover between H1 (-24, 36) and compound core
  cover(-12, 27, 6.8, 2.8, 3.1, 'teal'),
  cover(-34, 22, 6.2, 2.8, 3.1, 'oxide'),
  cover(-24, 19, 3.8, 1.6, 1.35, 'barrier'),
  cover(6, 30, 8.4, 3.2, 3.3, 'bone'),
  cover(26, 32, 7.6, 3.2, 3.2, 'teal'),
  cover(38, 20, 3.2, 9.4, 3.3, 'oxide'),

  // East approach lane & cover between H2 (36, -18) and compound core
  cover(22, -16, 6.8, 3.0, 3.2, 'teal'),
  cover(20, -32, 8.5, 3.2, 3.4, 'bone'),
  cover(35, -36, 7.4, 3.0, 3.1, 'oxide'),
  cover(28, -8, 3.8, 1.6, 1.35, 'barrier'),
  cover(42, 4, 2.8, 6.4, 2.4, 'crate'),

  // North & West flanks (around H3 -34, -34 and defender spawn staging)
  cover(-40, 2, 3.2, 11.0, 3.4, 'teal'),
  cover(-40, -18, 3.2, 8.0, 3.1, 'oxide'),
  cover(-20, -39, 9.2, 3.2, 3.5, 'bone'),
  cover(2, -38, 8.8, 3.2, 3.4, 'teal'),
  cover(-6, -29, 3.4, 2.2, 1.6, 'crate'),
  cover(10, -26, 3.8, 1.6, 1.35, 'barrier'),
  cover(-30, 6, 3.0, 4.4, 2.2, 'crate'),
  cover(0, 20, 3.6, 1.8, 1.35, 'barrier')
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
    z: 0,
    plantedAt: 0,
    detonateAt: 0,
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

export function nearBombSite(p, s) {
  if (!p || !p.hp || p.inHeli || !s || s.map !== blacktop.id) return null
  if (!isAttacker(s, p) || s.bomb?.state !== 'carried') return null
  for (const site of blacktop.sites) {
    if (Math.hypot(p.x - site.x, p.z - site.z) <= site.radius) return site
  }
  return null
}

export function nearPlantedBomb(p, s) {
  if (!p || !p.hp || p.inHeli || !s || s.map !== blacktop.id) return false
  if (isAttacker(s, p) || s.bomb?.state !== 'planted') return false
  return Math.hypot(p.x - s.bomb.x, p.z - s.bomb.z) <= 4.1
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
    // Defenders spawn across tactical defensive positions inside the compound.
    const spots = [
      { x: -12, z: -22, yaw: 0.2 },
      { x: 14, z: 4, yaw: -0.4 },
      { x: 4, z: -28, yaw: Math.PI },
      { x: -6, z: 2, yaw: Math.PI }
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

  // Vertical collective thrust (hover gently if airborne without pilot so passengers stay safe)
  let targetVy = 0
  if (hasPilot) {
    targetVy = climb * 8.2
  } else if (heli.y > 0.05) {
    // Auto-settle gently toward ground if pilot exits while hovering low
    targetVy = heli.y < 3.0 ? -2.2 : 0
  }
  heli.vy += (targetVy - (heli.vy || 0)) * (1 - Math.exp(-dt * 6.5))

  // Horizontal flight velocity (only translate horizontally once lifted off > 0.35m)
  const airAuth = heli.y > 0.35 ? 1 : 0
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

export function stepBombInteraction(s, p, cmd, now, dt) {
  if (!s || s.map !== blacktop.id || !s.bomb || !p || !p.hp || p.inHeli) return false
  const bomb = s.bomb
  const atk = isAttacker(s, p)

  // Attacker planting the bomb at Site A or Site B
  if (atk && bomb.state === 'carried') {
    const site = nearBombSite(p, s)
    if (site && cmd.interact) {
      if (bomb.planterId && bomb.planterId !== p.id) return false
      bomb.planterId = p.id
      bomb.plantProgress = Math.min(1, (bomb.plantProgress || 0) + (dt * 1000) / BOMB_PLANT_MS)
      if (bomb.plantProgress >= 1) {
        bomb.state = 'planted'
        bomb.siteId = site.id
        bomb.x = p.x
        bomb.z = p.z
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
    }
  }

  // Defender detaching / defusing the planted bomb
  if (!atk && bomb.state === 'planted') {
    if (nearPlantedBomb(p, s) && cmd.interact) {
      if (bomb.defuserId && bomb.defuserId !== p.id) return false
      bomb.defuserId = p.id
      bomb.defuseProgress = Math.min(1, (bomb.defuseProgress || 0) + (dt * 1000) / BOMB_DEFUSE_MS)
      if (bomb.defuseProgress >= 1) {
        bomb.state = 'defused'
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
  const bomb = s.bomb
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
  const busyBomb = stepBombInteraction(s, p, cmd, now, dt)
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
