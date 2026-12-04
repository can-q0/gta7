// Shared authoritative tactical grenade simulation:
// Smoke Grenade (volumetric LOS-blocking cloud), Flash Grenade (LOS + look-angle blinding),
// and Frag Bomb (high-explosive shrapnel blast with cover occlusion & kill credit).
// Used identically by local practice, bots, client prediction, and Cloudflare ArenaRoom.
import { clamp } from '../src/random.js'

export const GRENADE_TYPES = ['smoke', 'flash', 'frag']

export const GRENADES = {
  smoke: {
    id: 'smoke',
    name: 'Smoke Grenade',
    short: 'SMOKE',
    key: '3',
    icon: 'smoke',
    count: 1,
    fuse: 1650,
    speed: 18.4,
    lobSpeed: 9.2,
    radius: 6.2,
    duration: 10000,
    bounce: 0.34,
    color: '#58c9b9'
  },
  flash: {
    id: 'flash',
    name: 'Flash Grenade',
    short: 'FLASH',
    key: '4',
    icon: 'flash',
    count: 1,
    fuse: 1450,
    speed: 19.6,
    lobSpeed: 10.2,
    radius: 24.0,
    maxBlindMs: 5200,
    bounce: 0.48,
    color: '#a8ecff'
  },
  frag: {
    id: 'frag',
    name: 'Frag Bomb',
    short: 'BOMB',
    key: '5',
    icon: 'frag',
    count: 1,
    fuse: 2050,
    speed: 18.0,
    lobSpeed: 9.4,
    radius: 7.8,
    maxDamage: 98,
    minDamage: 12,
    bounce: 0.42,
    color: '#ff8a47'
  }
}

export const GRENADE_GRAVITY = 17.5
const NADE_RADIUS = 0.085

export function defaultGrenades() {
  return {
    smoke: GRENADES.smoke.count,
    flash: GRENADES.flash.count,
    frag: GRENADES.frag.count
  }
}

export function validGrenadeType(type) {
  return type === 'smoke' || type === 'flash' || type === 'frag'
}

// Smooth optical flashbang blindness intensity (0..1) for HUD whiteout & AI impairment
export function flashIntensity(p, now) {
  if (!p || !p.flashUntil || now >= p.flashUntil) return 0
  const start = p.flashAt ?? p.flashUntil - 1000
  const dur = Math.max(1, p.flashUntil - start)
  const f = clamp((now - start) / dur, 0, 1)
  const peak = clamp(p.flashPeak ?? 1, 0, 1)
  // Hold full dazzling whiteout for the first 48% of duration, then linger gradually back to clarity
  if (f <= 0.48) return peak
  const decay = 1 - (f - 0.48) / 0.52
  return peak * Math.pow(clamp(decay, 0, 1), 1.35)
}

// Effective expanding/fading radius of an active smoke cloud at timestamp `now`
export function smokeRadiusAt(sm, now) {
  if (!sm || now < sm.startAt || now >= sm.endAt) return 0
  const age = now - sm.startAt
  const left = sm.endAt - now
  const grow = age < 520 ? 1 - Math.pow(1 - age / 520, 3) : 1
  const fade = left < 1400 ? clamp(left / 1400, 0, 1) : 1
  return sm.radius * grow * (0.5 + 0.5 * fade)
}

export function smokeOpacityAt(sm, now) {
  if (!sm || now < sm.startAt || now >= sm.endAt) return 0
  const age = now - sm.startAt
  const left = sm.endAt - now
  const grow = clamp(age / 340, 0, 1)
  const fade = left < 1400 ? clamp(left / 1400, 0, 1) : 1
  return grow * fade
}

// Segment-vs-sphere smoke occlusion test (blocks bot vision & flashbang LOS through active smoke!)
export function smokeBlocksSight(s, origin, target, now) {
  const smokes = s?.smokes
  if (!smokes?.length) return false
  const ox = origin[0],
    oy = origin[1],
    oz = origin[2]
  const dx = target[0] - ox,
    dy = target[1] - oy,
    dz = target[2] - oz
  const len2 = dx * dx + dy * dy + dz * dz
  if (len2 < 1e-6) return false
  for (let i = 0; i < smokes.length; i++) {
    const sm = smokes[i]
    const op = smokeOpacityAt(sm, now)
    if (op < 0.14) continue
    const r = smokeRadiusAt(sm, now) * 0.98
    if (r < 0.8) continue
    const cx = sm.x,
      cy = sm.y + sm.radius * 0.42,
      cz = sm.z
    const t = clamp(((cx - ox) * dx + (cy - oy) * dy + (cz - oz) * dz) / len2, 0, 1)
    const px = ox + dx * t - cx
    const py = oy + dy * t - cy
    const pz = oz + dz * t - cz
    if (px * px + py * py + pz * pz <= r * r) return true
  }
  return false
}

// Smooth 0..1 dense haze factor when camera eye is physically inside an active smoke volume
export function insideSmokeAmount(s, x, y, z, now) {
  const smokes = s?.smokes
  if (!smokes?.length) return 0
  let best = 0
  for (let i = 0; i < smokes.length; i++) {
    const sm = smokes[i]
    const op = smokeOpacityAt(sm, now)
    if (op <= 0.01) continue
    const r = smokeRadiusAt(sm, now)
    if (r < 0.5) continue
    const cy = sm.y + sm.radius * 0.42
    const d = Math.hypot(x - sm.x, (y - cy) * 1.05, z - sm.z)
    if (d < r * 1.08) {
      const amt = clamp((1 - d / (r * 1.08)) * 3.4, 0, 1) * op
      if (amt > best) best = amt
    }
  }
  return best
}

// 3D swept ray-vs-AABB slab intersection returning both hit distance AND outward surface normal
function rayBoxHit(ox, oy, oz, dx, dy, dz, lx, ly, lz, hx, hy, hz, maxDist) {
  let tMin = 0,
    tMax = maxDist
  let nx = 0,
    ny = 0,
    nz = 0

  if (Math.abs(dx) < 1e-8) {
    if (ox < lx || ox > hx) return null
  } else {
    const inv = 1 / dx
    let t1 = (lx - ox) * inv
    let t2 = (hx - ox) * inv
    let sign = -1
    if (t1 > t2) {
      const tmp = t1
      t1 = t2
      t2 = tmp
      sign = 1
    }
    if (t1 > tMin) {
      tMin = t1
      nx = sign
      ny = 0
      nz = 0
    }
    if (t2 < tMax) tMax = t2
    if (tMax < tMin) return null
  }

  if (Math.abs(dy) < 1e-8) {
    if (oy < ly || oy > hy) return null
  } else {
    const inv = 1 / dy
    let t1 = (ly - oy) * inv
    let t2 = (hy - oy) * inv
    let sign = -1
    if (t1 > t2) {
      const tmp = t1
      t1 = t2
      t2 = tmp
      sign = 1
    }
    if (t1 > tMin) {
      tMin = t1
      nx = 0
      ny = sign
      nz = 0
    }
    if (t2 < tMax) tMax = t2
    if (tMax < tMin) return null
  }

  if (Math.abs(dz) < 1e-8) {
    if (oz < lz || oz > hz) return null
  } else {
    const inv = 1 / dz
    let t1 = (lz - oz) * inv
    let t2 = (hz - oz) * inv
    let sign = -1
    if (t1 > t2) {
      const tmp = t1
      t1 = t2
      t2 = tmp
      sign = 1
    }
    if (t1 > tMin) {
      tMin = t1
      nx = 0
      ny = 0
      nz = sign
    }
    if (t2 < tMax) tMax = t2
    if (tMax < tMin) return null
  }

  // If origin started inside expanded AABB, pick shallowest push-out normal
  if (tMin <= 0) {
    const dlx = Math.abs(ox - lx),
      dhx = Math.abs(hx - ox)
    const dly = Math.abs(oy - ly),
      dhy = Math.abs(hy - oy)
    const dlz = Math.abs(oz - lz),
      dhz = Math.abs(hz - oz)
    const m = Math.min(dlx, dhx, dly, dhy, dlz, dhz)
    if (m === dhy) return { dist: 0, nx: 0, ny: 1, nz: 0 }
    if (m === dly) return { dist: 0, nx: 0, ny: -1, nz: 0 }
    if (m === dlx) return { dist: 0, nx: -1, ny: 0, nz: 0 }
    if (m === dhx) return { dist: 0, nx: 1, ny: 0, nz: 0 }
    if (m === dlz) return { dist: 0, nx: 0, ny: 0, nz: -1 }
    return { dist: 0, nx: 0, ny: 0, nz: 1 }
  }
  return { dist: tMin, nx, ny, nz }
}

function sweepGrenade(ox, oy, oz, dx, dy, dz, maxDist, map, boxes, floorY) {
  let best = null
  let limit = maxDist
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i]
    const hit = rayBoxHit(
      ox,
      oy,
      oz,
      dx,
      dy,
      dz,
      b[0] - NADE_RADIUS,
      b[1] - NADE_RADIUS,
      b[2] - NADE_RADIUS,
      b[3] + NADE_RADIUS,
      b[4] + NADE_RADIUS,
      b[5] + NADE_RADIUS,
      limit
    )
    if (hit && hit.dist < limit) {
      limit = hit.dist
      best = hit
    }
  }
  // Map horizontal perimeter walls
  const minX = (map.minX ?? -map.x) + NADE_RADIUS
  const maxX = (map.maxX ?? map.x) - NADE_RADIUS
  const minZ = (map.minZ ?? -map.z) + NADE_RADIUS
  const maxZ = (map.maxZ ?? map.z) - NADE_RADIUS
  if (Math.abs(dx) > 1e-8) {
    const wallX = dx > 0 ? maxX : minX
    const d = (wallX - ox) / dx
    if (d >= 0 && d < limit) {
      limit = d
      best = { dist: d, nx: dx > 0 ? -1 : 1, ny: 0, nz: 0 }
    }
  }
  if (Math.abs(dz) > 1e-8) {
    const wallZ = dz > 0 ? maxZ : minZ
    const d = (wallZ - oz) / dz
    if (d >= 0 && d < limit) {
      limit = d
      best = { dist: d, nx: 0, ny: 0, nz: dz > 0 ? -1 : 1 }
    }
  }
  // Local floor / ramp deck support plane
  const ground = floorY + NADE_RADIUS
  if (dy < -1e-6 && oy >= ground - 0.12) {
    const d = (ground - oy) / dy
    if (d >= 0 && d < limit) {
      limit = d
      best = { dist: d, nx: 0, ny: 1, nz: 0 }
    }
  }
  return best
}

export function throwGrenade(s, p, type, lob, now, ctx, events) {
  if (!validGrenadeType(type) || !p || !p.hp) return false
  if (p.driving || p.piloting || p.swimming || p.inCableCar || p.inApc) return false
  p.nades ||= defaultGrenades()
  if ((p.nades[type] || 0) <= 0) return false
  if (now < (p.nextNadeAt || 0)) return false

  const spec = GRENADES[type]
  const eye = [p.x, (p.y || 0) + ctx.eyeHeight(p), p.z]
  const aimPitch = clamp((p.pitch || 0) + (lob ? 0.22 : 0.14), -1.25, 1.32)
  const dir = ctx.lookVector(p.yaw, aimPitch)
  const rightX = Math.cos(p.yaw)
  const rightZ = -Math.sin(p.yaw)
  const off = [dir[0] * 0.42 + rightX * 0.13, dir[1] * 0.42 - 0.06, dir[2] * 0.42 + rightZ * 0.13]
  const offLen = Math.max(1e-5, Math.hypot(off[0], off[1], off[2]))
  const offUnit = [off[0] / offLen, off[1] / offLen, off[2] / offLen]
  const clear = Math.max(0, Math.min(offLen, ctx.wallDistance(eye, offUnit, s.map) - 0.12))
  const sx = eye[0] + offUnit[0] * clear
  const sy = eye[1] + offUnit[1] * clear
  const sz = eye[2] + offUnit[2] * clear

  const spd = lob ? spec.lobSpeed : spec.speed
  s.grenades ||= []
  s.nadeSeq = (s.nadeSeq || 0) + 1
  const g = {
    id: s.nadeSeq,
    type,
    owner: p.id,
    team: p.team,
    x: sx,
    y: sy,
    z: sz,
    vx: dir[0] * spd,
    vy: dir[1] * spd + (lob ? 1.4 : 2.1),
    vz: dir[2] * spd,
    spin: 0,
    thrownAt: now,
    detonateAt: now + spec.fuse,
    bounces: 0,
    settled: false
  }
  s.grenades.push(g)
  p.nades[type]--
  p.reloadAt = 0
  p.nextNadeAt = now + 680
  p.nextShot = Math.max(p.nextShot || 0, now + 420)
  p.throwAt = now
  p.throwType = type

  events?.push({
    kind: 'nade-throw',
    id: p.id,
    team: p.team,
    nadeId: g.id,
    type,
    lob: !!lob,
    pos: [sx, sy, sz]
  })
  return true
}

function detonateSmoke(s, g, now, events) {
  const spec = GRENADES.smoke
  s.smokes ||= []
  s.smokes.push({
    id: g.id,
    owner: g.owner,
    team: g.team,
    x: g.x,
    y: g.y,
    z: g.z,
    radius: spec.radius,
    startAt: now,
    endAt: now + spec.duration
  })
  events?.push({
    kind: 'nade-smoke',
    id: g.owner,
    team: g.team,
    nadeId: g.id,
    pos: [g.x, g.y, g.z],
    radius: spec.radius,
    duration: spec.duration
  })
}

function detonateFlash(s, g, now, ctx, events) {
  const spec = GRENADES.flash
  const fx = g.x,
    fy = g.y + 0.22,
    fz = g.z
  const flashPos = [fx, fy, fz]
  const affected = []

  for (const q of s.players) {
    if (!q.hp || !ctx.deployed(s, q, now) || q.inCableCar || q.inApc) continue
    const eye = [q.x, (q.y || 0) + ctx.eyeHeight(q), q.z]
    const dx = fx - eye[0],
      dy = fy - eye[1],
      dz = fz - eye[2]
    const dist = Math.hypot(dx, dy, dz)
    if (dist > spec.radius) continue
    if (dist > 0.25) {
      const dir = [dx / dist, dy / dist, dz / dist]
      const wall = ctx.wallDistance(eye, dir, s.map)
      if (wall < dist - 0.18) continue
      if (smokeBlocksSight(s, eye, flashPos, now)) continue
      const look = ctx.lookVector(q.yaw, q.pitch)
      const facing = look[0] * dir[0] + look[1] * dir[1] + look[2] * dir[2]
      const distFactor = clamp(1 - Math.max(0, dist - 2.5) / (spec.radius - 2.5), 0.25, 1)
      let angleScale, peak
      if (facing > 0.32) {
        // Looking straight at the flashbang -> full whiteout!
        angleScale = 1.0
        peak = clamp(0.62 + distFactor * 0.45, 0.62, 1.0)
      } else if (facing > -0.18) {
        // Peripheral vision -> strong partial flash
        const t = (facing + 0.18) / 0.5
        angleScale = 0.48 + t * 0.44
        peak = clamp(0.42 + distFactor * 0.45 * (0.65 + 0.35 * t), 0.38, 0.92)
      } else {
        // Turned away cleanly -> short glance glare (tactical counterplay!)
        angleScale = 0.22
        peak = clamp(0.2 + distFactor * 0.22, 0.18, 0.4)
      }
      const durMs = Math.round(spec.maxBlindMs * distFactor * angleScale)
      if (durMs < 200) continue
      const prevLeft = Math.max(0, (q.flashUntil || 0) - now)
      if (durMs > prevLeft || peak > (q.flashPeak || 0)) {
        q.flashAt = now
        q.flashUntil = Math.max(q.flashUntil || 0, now + durMs)
        q.flashPeak = Math.max(flashIntensity(q, now), peak)
      }
      affected.push({ id: q.id, strength: peak, durMs })
    } else {
      // Point-blank detonation right in face
      q.flashAt = now
      q.flashUntil = Math.max(q.flashUntil || 0, now + spec.maxBlindMs)
      q.flashPeak = 1
      affected.push({ id: q.id, strength: 1, durMs: spec.maxBlindMs })
    }
  }

  events?.push({
    kind: 'nade-flash',
    id: g.owner,
    team: g.team,
    nadeId: g.id,
    pos: [fx, fy, fz],
    affected
  })
}

function detonateFrag(s, g, now, ctx, events) {
  const spec = GRENADES.frag
  const bx = g.x,
    by = g.y + 0.26,
    bz = g.z
  const origin = [bx, by, bz]
  const thrower = s.players.find((p) => p.id === g.owner) || null
  const allowFriendly = !!s.rules?.friendlyFire
  let someoneDied = false
  let vehicleDestroyed = false

  const hits = []
  for (const q of s.players) {
    if (!q.hp || !ctx.deployed(s, q, now) || q.inCableCar || q.inApc) continue
    const isSelf = q.id === g.owner
    const isAlly = q.team === g.team && !isSelf
    if (isAlly && !allowFriendly) continue

    const qy = q.y || 0
    const dx = q.x - bx,
      dy = qy + 0.9 - by,
      dz = q.z - bz
    const dist = Math.hypot(dx, dy, dz)
    if (dist > spec.radius) continue

    // Check 3D cover occlusion against both torso and head so solid walls shield players!
    let exposed = dist < 0.45
    if (!exposed) {
      for (const hOff of [0.95, ctx.eyeHeight(q)]) {
        const vx = q.x - bx,
          vy = qy + hOff - by,
          vz = q.z - bz
        const d = Math.hypot(vx, vy, vz)
        if (d < 0.01) {
          exposed = true
          break
        }
        if (ctx.wallDistance(origin, [vx / d, vy / d, vz / d], s.map) >= d - 0.16) {
          exposed = true
          break
        }
      }
    }
    if (!exposed) continue

    const frac = clamp((dist - 1.5) / (spec.radius - 1.5), 0, 1)
    const raw = spec.maxDamage + frac * (spec.minDamage - spec.maxDamage)
    const scale = isSelf ? 0.65 : q.inHeli ? 0.65 : 1.0
    const dmg = Math.min(q.hp, Math.max(1, Math.round(raw * scale)))
    q.hp -= dmg
    const out = !q.hp

    // Directional hit indicator relative to victim's facing yaw
    const relX = bx - q.x,
      relZ = bz - q.z
    const cos = Math.cos(q.yaw),
      sin = Math.sin(q.yaw)
    const lx = relX * cos - relZ * sin
    const lz = relX * sin + relZ * cos
    const angle = Math.atan2(lx, -lz)
    const side = ['front', 'right', 'back', 'left'][(Math.round(angle / (Math.PI / 2)) + 4) % 4]

    if (out) {
      someoneDied = true
      ctx.onKill?.(s, thrower, q)
    }
    hits.push({
      hit: q.id,
      damage: dmg,
      out,
      side
    })
  }

  // Also damage Breakwater assault boat or Blacktop helicopter if caught inside the frag blast!
  let boatHit = false,
    boatDamage = 0,
    boatSunk = false
  if (s.map === 'breakwater' && s.boat && !s.boat.sinking && ctx.damageBoat) {
    const dBoat = Math.hypot((s.boat.x || 0) - bx, (s.boat.z || 0) - bz)
    if (dBoat < spec.radius + 3.2) {
      const f = clamp(1 - dBoat / (spec.radius + 3.2), 0.15, 1)
      boatDamage = Math.round(85 * f)
      boatHit = true
      boatSunk = ctx.damageBoat(s, boatDamage, now)
    }
  }
  let heliHit = false,
    heliDamage = 0,
    heliDestroyed = false
  if (s.map === 'blacktop' && s.heli && !s.heli.destroyed && !s.heli.extracted && ctx.damageHeli) {
    const dHeli = Math.hypot((s.heli.x || 0) - bx, (s.heli.y || 0) + 1.2 - by, (s.heli.z || 0) - bz)
    if (dHeli < spec.radius + 3.0) {
      const f = clamp(1 - dHeli / (spec.radius + 3.0), 0.15, 1)
      heliDamage = Math.round(90 * f)
      heliHit = true
      heliDestroyed = ctx.damageHeli(s, heliDamage, now)
      if (heliDestroyed) vehicleDestroyed = true
    }
  }

  events?.push({
    kind: 'nade-frag',
    id: g.owner,
    team: g.team,
    nadeId: g.id,
    pos: [bx, by, bz],
    radius: spec.radius,
    hits,
    ...(boatHit ? { boatHit: true, boatDamage, boatHp: s.boat?.hp ?? 0, boatSunk } : {}),
    ...(heliHit ? { heliHit: true, heliDamage, heliHp: s.heli?.hp ?? 0, heliDestroyed } : {})
  })
  if (someoneDied || vehicleDestroyed) ctx.onSurvivors?.(s, now)
}

export function stepGrenades(s, now, dt, ctx, events) {
  if (s.smokes?.length) {
    s.smokes = s.smokes.filter((sm) => now < sm.endAt)
  }
  if (!s.grenades?.length) return

  const map = ctx.arenaMap(s.map)
  const boxes = ctx.mapBoxes(map)
  const remaining = []

  for (let i = 0; i < s.grenades.length; i++) {
    const g = s.grenades[i]
    const spec = GRENADES[g.type] || GRENADES.frag

    if (!g.settled) {
      g.vy -= GRENADE_GRAVITY * dt
      let rem = dt
      for (let iter = 0; iter < 2 && rem > 1e-4; iter++) {
        const speed = Math.hypot(g.vx, g.vy, g.vz)
        const moveDist = speed * rem
        if (moveDist < 1e-5) break
        const dx = g.vx / speed,
          dy = g.vy / speed,
          dz = g.vz / speed
        const floorY = ctx.floorYAt(s.map, g.x, g.z, g.y)
        const hit = sweepGrenade(g.x, g.y, g.z, dx, dy, dz, moveDist, map, boxes, floorY)
        if (!hit) {
          g.x += g.vx * rem
          g.y += g.vy * rem
          g.z += g.vz * rem
          g.spin = (g.spin || 0) + speed * rem * 2.8
          rem = 0
        } else {
          const advance = Math.max(0, hit.dist - 0.004)
          g.x += dx * advance
          g.y += dy * advance
          g.z += dz * advance
          rem = Math.max(0, rem - advance / Math.max(0.01, speed))

          const vn = g.vx * hit.nx + g.vy * hit.ny + g.vz * hit.nz
          const impactSpeed = -vn
          const onFloor = hit.ny > 0.65
          const rest = onFloor ? spec.bounce * 0.78 : spec.bounce
          if (vn < 0) {
            g.vx -= (1 + rest) * vn * hit.nx
            g.vy -= (1 + rest) * vn * hit.ny
            g.vz -= (1 + rest) * vn * hit.nz
          }
          // Tangential friction when skidding on floor so canisters roll smoothly to a halt
          const damp = onFloor ? 0.68 : 0.84
          g.vx *= damp
          g.vz *= damp
          g.bounces = (g.bounces || 0) + 1
          if (impactSpeed > 1.75) {
            events?.push({
              kind: 'nade-bounce',
              nadeId: g.id,
              type: g.type,
              pos: [g.x, g.y, g.z],
              intensity: clamp(impactSpeed / 12, 0.2, 1)
            })
          }
          if (onFloor && Math.abs(g.vy) < 0.75 && Math.hypot(g.vx, g.vz) < 0.75) {
            g.vx = g.vy = g.vz = 0
            g.settled = true
            // Smoke canisters ignite briskly once they settle on the ground!
            if (g.type === 'smoke') {
              g.detonateAt = Math.min(g.detonateAt, now + 260)
            }
            break
          }
        }
      }
      // Keep Breakwater water splashes gentle instead of falling forever
      if (s.map === 'breakwater' && g.y < -1.1) {
        g.y = -1.1
        g.vx *= 0.55
        g.vy = 0
        g.vz *= 0.55
        g.settled = true
        if (g.type === 'smoke') g.detonateAt = Math.min(g.detonateAt, now + 180)
      }
    }

    if (now >= g.detonateAt) {
      if (g.type === 'smoke') detonateSmoke(s, g, now, events)
      else if (g.type === 'flash') detonateFlash(s, g, now, ctx, events)
      else detonateFrag(s, g, now, ctx, events)
    } else {
      remaining.push(g)
    }
  }
  s.grenades = remaining
}
