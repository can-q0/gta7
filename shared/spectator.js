// Authoritative client-side Spectator Controller for Port Calder Arena:
// Supports 1st-Person POV, wall-safe 3rd-Person Orbit, and smooth Free-Cam Drone,
// effortless target cycling & direct selection, death-hold beat on elimination,
// and competitive anti-ghosting safeguards during live online ranked rounds.
import { clamp } from '../src/random.js'
import { arenaMap } from './arena.js'

export const SPECTATOR_MODES = ['first', 'third', 'free']
export const SPECTATOR_MODE_LABELS = {
  first: '1ST POV',
  third: '3RD ORBIT',
  free: 'FREE CAM'
}
export const DEATH_HOLD_MS = 1150

export function isCompetitiveLiveLock(match, practice = false) {
  return !!(
    !practice &&
    match?.mode === 'competitive' &&
    (match.phase === 'live' || match.phase === 'countdown')
  )
}

export function allowedSpectatorModes(match, practice = false) {
  return isCompetitiveLiveLock(match, practice) ? ['first', 'third'] : ['first', 'third', 'free']
}

export function spectatorCandidates(match, me, practice = false) {
  if (!match?.players?.length || !me) return []
  const lockTeam = isCompetitiveLiveLock(match, practice)
  const alive = match.players.filter((p) => p.hp > 0 && p.id !== me.id)
  const teammates = alive
    .filter((p) => p.team === me.team)
    .sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0))
  if (lockTeam) return teammates
  const others = alive
    .filter((p) => p.team !== me.team)
    .sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0))
  return [...teammates, ...others]
}

export function freeCamBounds(mapId) {
  const m = arenaMap(mapId)
  const pad = 18
  const minX = (m.minX ?? -m.x) - pad
  const maxX = (m.maxX ?? m.x) + pad
  const minZ = (m.minZ ?? -m.z) - pad
  const maxZ = (m.maxZ ?? m.z) + pad
  const maxY =
    m.id === 'blacktop' ? 62 : m.id === 'alpine' || m.id === 'blackwater' ? 54 : 38
  return { minX, maxX, minY: 1.0, maxY, minZ, maxZ }
}

export class SpectatorController {
  constructor() {
    this.mode = 'first'
    this.followMode = 'first'
    this.targetId = null
    this.orbitYaw = 0
    this.orbitPitch = -0.24
    this.orbitDist = 3.8
    this.freePos = { x: 0, y: 7, z: 16 }
    this.freeYaw = 0
    this.freePitch = -0.25
    this.freeSpeed = 14
    this.freeVel = { x: 0, y: 0, z: 0 }
    this.deathHoldId = null
    this.deathHoldUntil = 0
    this.deathHoldPos = null
    this.deathHoldName = ''
    this.deathHoldTeam = 0
    this.lastRound = 0
    this.wasActive = false
    this.lastTargetPos = null
  }

  reset(keepMode = false) {
    if (!keepMode) {
      this.mode = 'first'
      this.followMode = 'first'
    }
    this.targetId = null
    this.deathHoldId = null
    this.deathHoldUntil = 0
    this.deathHoldPos = null
    this.deathHoldName = ''
    this.deathHoldTeam = 0
    this.freeVel.x = this.freeVel.y = this.freeVel.z = 0
    this.wasActive = false
    this.lastTargetPos = null
  }

  isActive(match, me) {
    return !!(
      match &&
      me &&
      !me.hp &&
      (match.phase === 'live' || match.phase === 'countdown' || match.phase === 'result')
    )
  }

  _seedOrbitFrom(target) {
    if (!target) return
    this.orbitYaw = target.yaw || 0
    this.orbitPitch = -0.24
  }

  _seedFreeFrom(currentEye, fallbackTarget, me, mapId) {
    const b = freeCamBounds(mapId)
    if (currentEye && Number.isFinite(currentEye.x)) {
      this.freePos.x = clamp(currentEye.x, b.minX, b.maxX)
      this.freePos.y = clamp(Math.max(1.6, currentEye.y + 0.5), b.minY, b.maxY)
      this.freePos.z = clamp(currentEye.z, b.minZ, b.maxZ)
      if (Number.isFinite(currentEye.yaw)) this.freeYaw = currentEye.yaw
      if (Number.isFinite(currentEye.pitch))
        this.freePitch = clamp(currentEye.pitch, -1.35, 1.35)
    } else if (fallbackTarget) {
      const yaw = fallbackTarget.yaw || 0
      this.freePos.x = clamp(fallbackTarget.x + Math.sin(yaw) * 4.5, b.minX, b.maxX)
      this.freePos.y = clamp((fallbackTarget.y || 0) + 3.6, b.minY, b.maxY)
      this.freePos.z = clamp(fallbackTarget.z + Math.cos(yaw) * 4.5, b.minZ, b.maxZ)
      this.freeYaw = yaw
      this.freePitch = -0.25
    } else if (me) {
      this.freePos.x = clamp(me.x || 0, b.minX, b.maxX)
      this.freePos.y = clamp((me.y || 0) + 5.0, b.minY, b.maxY)
      this.freePos.z = clamp((me.z || 0) + 4.0, b.minZ, b.maxZ)
      this.freeYaw = me.yaw || 0
      this.freePitch = -0.35
    }
    this.freeVel.x = this.freeVel.y = this.freeVel.z = 0
  }

  sync(match, me, practice = false, now = 0, currentEye = null) {
    if (!this.isActive(match, me)) {
      if (this.wasActive || this.targetId || this.deathHoldId) {
        this.reset(true)
      }
      this.lastRound = match?.round || 0
      return {
        active: false,
        mode: this.mode,
        target: null,
        deadHold: null,
        candidates: [],
        allowedModes: allowedSpectatorModes(match, practice),
        orbitYaw: this.orbitYaw,
        orbitPitch: this.orbitPitch,
        orbitDist: this.orbitDist,
        freePos: { ...this.freePos },
        freeYaw: this.freeYaw,
        freePitch: this.freePitch,
        freeSpeed: this.freeSpeed
      }
    }

    if (match.round !== this.lastRound) {
      this.deathHoldId = null
      this.deathHoldUntil = 0
      this.deathHoldPos = null
      this.targetId = null
      this.lastTargetPos = null
      this.lastRound = match.round
    }

    const allowed = allowedSpectatorModes(match, practice)
    if (!allowed.includes(this.mode)) {
      this.mode = allowed[0]
    }
    if (this.mode !== 'free') this.followMode = this.mode

    const candidates = spectatorCandidates(match, me, practice)

    // First frame entering spectator mode after death
    if (!this.wasActive) {
      this.wasActive = true
      this.deathHoldId = null
      this.deathHoldUntil = 0
      this.deathHoldPos = null
      this.freeVel.x = this.freeVel.y = this.freeVel.z = 0
      if (candidates.length) {
        this.targetId = candidates[0].id
        this._seedOrbitFrom(candidates[0])
      } else {
        this.targetId = null
      }
      this._seedFreeFrom(currentEye, candidates[0] || null, me, match.map)
    }

    // Check if our current watched target is alive or just eliminated
    let target = this.targetId ? candidates.find((p) => p.id === this.targetId) || null : null
    if (!target && this.targetId && !this.deathHoldId) {
      const deadP = match.players.find((p) => p.id === this.targetId)
      if (deadP && !deadP.hp) {
        this.deathHoldId = deadP.id
        this.deathHoldUntil = now + DEATH_HOLD_MS
        this.deathHoldName = deadP.name || 'Player'
        this.deathHoldTeam = deadP.team ?? 0
        this.deathHoldPos = this.lastTargetPos
          ? { ...this.lastTargetPos }
          : { x: deadP.x || 0, y: deadP.y || 0, z: deadP.z || 0, yaw: deadP.yaw || 0 }
      }
    }

    let deadHold = null
    if (this.deathHoldId) {
      if (now < this.deathHoldUntil && this.mode !== 'free') {
        deadHold = {
          id: this.deathHoldId,
          name: this.deathHoldName,
          team: this.deathHoldTeam,
          pos: this.deathHoldPos
        }
      } else {
        this.deathHoldId = null
        this.deathHoldUntil = 0
        this.deathHoldPos = null
        if (candidates.length) {
          this.targetId = candidates[0].id
          target = candidates[0]
          this._seedOrbitFrom(target)
        } else {
          this.targetId = null
        }
      }
    } else if (!target && candidates.length) {
      this.targetId = candidates[0].id
      target = candidates[0]
      this._seedOrbitFrom(target)
    }

    if (target) {
      this.lastTargetPos = { x: target.x || 0, y: target.y || 0, z: target.z || 0, yaw: target.yaw || 0 }
    }

    // If no player is available to follow and free-cam is allowed, gracefully use free-cam
    let effectiveMode = this.mode
    if (!target && !deadHold && allowed.includes('free')) {
      effectiveMode = 'free'
    }

    return {
      active: true,
      mode: effectiveMode,
      target,
      deadHold,
      candidates,
      allowedModes: allowed,
      orbitYaw: this.orbitYaw,
      orbitPitch: this.orbitPitch,
      orbitDist: this.orbitDist,
      freePos: { ...this.freePos },
      freeYaw: this.freeYaw,
      freePitch: this.freePitch,
      freeSpeed: this.freeSpeed
    }
  }

  _clearDeathHold() {
    this.deathHoldId = null
    this.deathHoldUntil = 0
    this.deathHoldPos = null
  }

  cycleTarget(match, me, practice = false, delta = 1, now = 0) {
    if (!this.isActive(match, me)) return null
    const candidates = spectatorCandidates(match, me, practice)
    if (!candidates.length) return null
    this._clearDeathHold()
    const allowed = allowedSpectatorModes(match, practice)
    if (this.mode === 'free') {
      this.mode = allowed.includes(this.followMode) ? this.followMode : 'first'
    }
    const idx = candidates.findIndex((p) => p.id === this.targetId)
    const nextIdx =
      idx < 0
        ? delta >= 0
          ? 0
          : candidates.length - 1
        : (idx + delta + candidates.length) % candidates.length
    const next = candidates[nextIdx]
    this.targetId = next.id
    this._seedOrbitFrom(next)
    this.lastTargetPos = { x: next.x || 0, y: next.y || 0, z: next.z || 0, yaw: next.yaw || 0 }
    return next
  }

  selectTarget(match, me, practice = false, playerId, now = 0) {
    if (!this.isActive(match, me)) return null
    const candidates = spectatorCandidates(match, me, practice)
    const found = candidates.find((p) => p.id === playerId)
    if (!found) return null
    this._clearDeathHold()
    const allowed = allowedSpectatorModes(match, practice)
    if (this.mode === 'free') {
      this.mode = allowed.includes(this.followMode) ? this.followMode : 'first'
    }
    this.targetId = found.id
    this._seedOrbitFrom(found)
    this.lastTargetPos = { x: found.x || 0, y: found.y || 0, z: found.z || 0, yaw: found.yaw || 0 }
    return found
  }

  selectIndex(match, me, practice = false, index, now = 0) {
    if (!this.isActive(match, me)) return null
    const candidates = spectatorCandidates(match, me, practice)
    if (index < 0 || index >= candidates.length) return null
    return this.selectTarget(match, me, practice, candidates[index].id, now)
  }

  setMode(mode, match, me, practice = false, now = 0, currentEye = null) {
    if (!this.isActive(match, me)) return this.mode
    const allowed = allowedSpectatorModes(match, practice)
    if (!allowed.includes(mode)) return this.mode
    const prev = this.mode
    this.mode = mode
    if (mode !== 'free') this.followMode = mode
    const candidates = spectatorCandidates(match, me, practice)
    const target = candidates.find((p) => p.id === this.targetId) || candidates[0] || null
    if (mode === 'third' && prev !== 'third') {
      if (target) {
        this.targetId = target.id
        this._seedOrbitFrom(target)
      }
    } else if (mode === 'free' && prev !== 'free') {
      this._clearDeathHold()
      this._seedFreeFrom(currentEye, target, me, match.map)
    } else if (mode === 'first' && !this.targetId && target) {
      this.targetId = target.id
    }
    return this.mode
  }

  cycleMode(match, me, practice = false, now = 0, currentEye = null) {
    if (!this.isActive(match, me)) return this.mode
    const allowed = allowedSpectatorModes(match, practice)
    const idx = allowed.indexOf(this.mode)
    const next = allowed[(idx + 1) % allowed.length]
    return this.setMode(next, match, me, practice, now, currentEye)
  }

  look(dx, dy, sensitivity = 0.0032) {
    if (this.mode === 'third') {
      this.orbitYaw = Math.atan2(
        Math.sin(this.orbitYaw - dx * sensitivity),
        Math.cos(this.orbitYaw - dx * sensitivity)
      )
      this.orbitPitch = clamp(this.orbitPitch - dy * sensitivity, -1.25, 0.72)
    } else if (this.mode === 'free') {
      this.freeYaw = Math.atan2(
        Math.sin(this.freeYaw - dx * sensitivity),
        Math.cos(this.freeYaw - dx * sensitivity)
      )
      this.freePitch = clamp(this.freePitch - dy * sensitivity, -1.42, 1.42)
    }
  }

  zoom(deltaY) {
    const dir = Math.sign(deltaY)
    if (!dir) return
    if (this.mode === 'third') {
      this.orbitDist = clamp(this.orbitDist + dir * 0.45, 2.2, 7.6)
    } else if (this.mode === 'free') {
      this.freeSpeed = clamp(this.freeSpeed - dir * 2.2, 6, 36)
    }
  }

  stepFreeCam(dt, input, mapId) {
    if (this.mode !== 'free' || dt <= 0) return
    const forward = clamp(input?.forward || 0, -1, 1)
    const side = clamp(input?.side || 0, -1, 1)
    const vertical = clamp((input?.up ? 1 : 0) - (input?.down ? 1 : 0), -1, 1)
    const speed = this.freeSpeed * (input?.boost ? 1.75 : 1)

    // Full 3D look-aligned forward + horizontal right + world up (smooth drone feel!)
    const cosP = Math.cos(this.freePitch)
    const sinP = Math.sin(this.freePitch)
    const sinY = Math.sin(this.freeYaw)
    const cosY = Math.cos(this.freeYaw)

    const fx = -sinY * cosP
    const fy = sinP
    const fz = -cosY * cosP
    const rx = cosY
    const rz = -sinY

    let vx = fx * forward + rx * side
    let vy = fy * forward + vertical
    let vz = fz * forward + rz * side
    const mag = Math.hypot(vx, vy, vz)
    if (mag > 1) {
      vx /= mag
      vy /= mag
      vz /= mag
    }
    const targetVx = vx * speed
    const targetVy = vy * speed
    const targetVz = vz * speed
    const blend = 1 - Math.exp(-dt * 11)
    this.freeVel.x += (targetVx - this.freeVel.x) * blend
    this.freeVel.y += (targetVy - this.freeVel.y) * blend
    this.freeVel.z += (targetVz - this.freeVel.z) * blend

    const b = freeCamBounds(mapId)
    this.freePos.x = clamp(this.freePos.x + this.freeVel.x * dt, b.minX, b.maxX)
    this.freePos.y = clamp(this.freePos.y + this.freeVel.y * dt, b.minY, b.maxY)
    this.freePos.z = clamp(this.freePos.z + this.freeVel.z * dt, b.minZ, b.maxZ)
  }
}
