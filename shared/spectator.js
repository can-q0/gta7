// Spectator Controller for Port Calder Arena:
// 1. Dead teammate spectating (external = false): strict 1st-Person POV on alive teammates only,
//    LMB/RMB mouse-button switching, zero Free-Cam, brief elimination death-hold.
// 2. External match spectating / Watch Match (external = true): Free-Cam 3D flying drone +
//    1st-Person POV on any alive player from either team, seamless toggle & smooth bounds clamping.
import { clamp } from '../src/random.js'
import { arenaMap } from './arena.js'

export const DEATH_HOLD_MS = 1150

export function spectatorCandidates(match, me = null, external = false) {
  if (!match?.players?.length) return []
  const alive = match.players.filter((p) => p.hp > 0 && (!me || p.id !== me.id))
  if (external || !me) {
    return alive.sort((a, b) => (a.team - b.team) || ((a.slot ?? 0) - (b.slot ?? 0)))
  }
  return alive
    .filter((p) => p.team === me.team)
    .sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0))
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

export function defaultFreeCamPose(mapId) {
  const id = arenaMap(mapId).id
  if (id === 'breakwater') return { x: 16, y: 9.5, z: 48, yaw: 0.34, pitch: -0.22 }
  if (id === 'blacktop') return { x: -26, y: 11.5, z: 44, yaw: -0.44, pitch: -0.24 }
  if (id === 'alpine') return { x: 26, y: 15.5, z: 48, yaw: 0.52, pitch: -0.26 }
  if (id === 'blackwater') return { x: 18, y: 14.5, z: 48, yaw: 0.24, pitch: -0.22 }
  return { x: 14, y: 7.5, z: 21, yaw: 0.56, pitch: -0.26 }
}

export class SpectatorController {
  constructor() {
    this.mode = 'first'
    this.external = false
    this.targetId = null
    this.freePos = { x: 14, y: 7.5, z: 21 }
    this.freeYaw = 0.56
    this.freePitch = -0.26
    this.freeSpeed = 15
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

  reset() {
    this.mode = 'first'
    this.external = false
    this.targetId = null
    this.freeVel.x = this.freeVel.y = this.freeVel.z = 0
    this.deathHoldId = null
    this.deathHoldUntil = 0
    this.deathHoldPos = null
    this.deathHoldName = ''
    this.deathHoldTeam = 0
    this.wasActive = false
    this.lastTargetPos = null
  }

  isActive(match, me = null, external = false) {
    if (!match) return false
    const inRound = match.phase === 'live' || match.phase === 'countdown' || match.phase === 'result'
    if (external) return inRound
    return !!(me && !me.hp && inRound)
  }

  _clearDeathHold() {
    this.deathHoldId = null
    this.deathHoldUntil = 0
    this.deathHoldPos = null
  }

  _seedFreeFrom(currentEye, fallbackTarget, mapId) {
    const b = freeCamBounds(mapId)
    if (currentEye && Number.isFinite(currentEye.x)) {
      this.freePos.x = clamp(currentEye.x, b.minX, b.maxX)
      this.freePos.y = clamp(Math.max(1.5, currentEye.y + 0.4), b.minY, b.maxY)
      this.freePos.z = clamp(currentEye.z, b.minZ, b.maxZ)
      if (Number.isFinite(currentEye.yaw)) this.freeYaw = currentEye.yaw
      if (Number.isFinite(currentEye.pitch)) this.freePitch = clamp(currentEye.pitch, -1.4, 1.4)
    } else if (fallbackTarget) {
      const yaw = fallbackTarget.yaw || 0
      this.freePos.x = clamp(fallbackTarget.x + Math.sin(yaw) * 4.5, b.minX, b.maxX)
      this.freePos.y = clamp((fallbackTarget.y || 0) + 3.6, b.minY, b.maxY)
      this.freePos.z = clamp(fallbackTarget.z + Math.cos(yaw) * 4.5, b.minZ, b.maxZ)
      this.freeYaw = yaw
      this.freePitch = -0.25
    } else {
      const d = defaultFreeCamPose(mapId)
      this.freePos.x = d.x
      this.freePos.y = d.y
      this.freePos.z = d.z
      this.freeYaw = d.yaw
      this.freePitch = d.pitch
    }
    this.freeVel.x = this.freeVel.y = this.freeVel.z = 0
  }

  sync(match, me = null, now = 0, external = false, currentEye = null) {
    this.external = !!external
    if (!this.isActive(match, me, external)) {
      if (this.wasActive || this.targetId || this.deathHoldId) {
        this.reset()
      }
      this.lastRound = match?.round || 0
      return {
        active: false,
        external: !!external,
        mode: external ? 'free' : 'first',
        target: null,
        deadHold: null,
        candidates: [],
        freePos: { ...this.freePos },
        freeYaw: this.freeYaw,
        freePitch: this.freePitch,
        freeSpeed: this.freeSpeed
      }
    }

    // Dead teammates NEVER get Free-Cam — strictly 1st-person POV
    if (!external) this.mode = 'first'

    if (match.round !== this.lastRound) {
      this._clearDeathHold()
      this.targetId = null
      this.lastTargetPos = null
      this.lastRound = match.round
      if (external && !this.wasActive) {
        this._seedFreeFrom(null, null, match.map)
      }
    }

    const candidates = spectatorCandidates(match, me, external)

    if (!this.wasActive) {
      this.wasActive = true
      this._clearDeathHold()
      if (external) {
        this.mode = 'free'
        this.targetId = candidates[0]?.id || null
        this._seedFreeFrom(null, null, match.map)
      } else {
        this.mode = 'first'
        this.targetId = candidates[0]?.id || null
      }
    }

    let target = this.targetId ? candidates.find((p) => p.id === this.targetId) || null : null
    if (this.mode === 'first' && !target && this.targetId && !this.deathHoldId) {
      const deadP = match.players.find((p) => p.id === this.targetId)
      if (deadP && !deadP.hp) {
        this.deathHoldId = deadP.id
        this.deathHoldUntil = now + DEATH_HOLD_MS
        this.deathHoldName = deadP.name || 'Player'
        this.deathHoldTeam = deadP.team ?? me?.team ?? 0
        this.deathHoldPos = this.lastTargetPos
          ? { ...this.lastTargetPos }
          : { x: deadP.x || 0, y: deadP.y || 0, z: deadP.z || 0, yaw: deadP.yaw || 0 }
      }
    }

    let deadHold = null
    if (this.deathHoldId && this.mode === 'first') {
      if (now < this.deathHoldUntil) {
        deadHold = {
          id: this.deathHoldId,
          name: this.deathHoldName,
          team: this.deathHoldTeam,
          pos: this.deathHoldPos
        }
      } else {
        this._clearDeathHold()
        this.targetId = candidates[0]?.id || null
        target = candidates[0] || null
      }
    } else if (this.mode === 'first' && !target && candidates.length) {
      this.targetId = candidates[0].id
      target = candidates[0]
    }

    if (target) {
      this.lastTargetPos = {
        x: target.x || 0,
        y: target.y || 0,
        z: target.z || 0,
        yaw: target.yaw || 0
      }
    }

    // In external watch mode, gracefully fall back to Free-Cam if no alive players remain
    let effectiveMode = external ? this.mode : 'first'
    if (external && effectiveMode === 'first' && !target && !deadHold) {
      effectiveMode = 'free'
    }

    return {
      active: true,
      external: !!external,
      mode: effectiveMode,
      target: effectiveMode === 'free' ? null : target,
      deadHold: effectiveMode === 'free' ? null : deadHold,
      candidates,
      freePos: { ...this.freePos },
      freeYaw: this.freeYaw,
      freePitch: this.freePitch,
      freeSpeed: this.freeSpeed
    }
  }

  cycleTarget(match, me = null, delta = 1, external = false) {
    if (!this.isActive(match, me, external)) return null
    const candidates = spectatorCandidates(match, me, external)
    if (!candidates.length) return null
    this._clearDeathHold()
    const wasFree = external && this.mode === 'free'
    this.mode = 'first'
    const idx = candidates.findIndex((p) => p.id === this.targetId)
    const nextIdx =
      idx < 0 || wasFree
        ? delta >= 0
          ? 0
          : candidates.length - 1
        : (idx + delta + candidates.length) % candidates.length
    const next = candidates[nextIdx]
    this.targetId = next.id
    this.lastTargetPos = {
      x: next.x || 0,
      y: next.y || 0,
      z: next.z || 0,
      yaw: next.yaw || 0
    }
    return next
  }

  toggleFreeCam(match, me = null, external = false, currentEye = null) {
    if (!external || !this.isActive(match, me, true)) return this.mode
    if (this.mode === 'free') {
      const candidates = spectatorCandidates(match, me, true)
      if (!candidates.length) return 'free'
      this._clearDeathHold()
      this.mode = 'first'
      if (!this.targetId || !candidates.some((p) => p.id === this.targetId)) {
        this.targetId = candidates[0].id
      }
      return 'first'
    }
    this._clearDeathHold()
    this.mode = 'free'
    const target = match.players?.find((p) => p.id === this.targetId) || null
    this._seedFreeFrom(currentEye, target, match.map)
    return 'free'
  }

  look(dx, dy, sensitivity = 0.0026) {
    if (!this.external || this.mode !== 'free') return
    this.freeYaw = Math.atan2(
      Math.sin(this.freeYaw - dx * sensitivity),
      Math.cos(this.freeYaw - dx * sensitivity)
    )
    this.freePitch = clamp(this.freePitch - dy * sensitivity, -1.42, 1.42)
  }

  zoom(deltaY) {
    if (!this.external || this.mode !== 'free') return
    const dir = Math.sign(deltaY)
    if (!dir) return
    this.freeSpeed = clamp(this.freeSpeed - dir * 2.2, 6, 36)
  }

  stepFreeCam(dt, input, mapId) {
    if (!this.external || this.mode !== 'free' || dt <= 0) return
    const forward = clamp(input?.forward || 0, -1, 1)
    const side = clamp(input?.side || 0, -1, 1)
    const vertical = clamp((input?.up ? 1 : 0) - (input?.down ? 1 : 0), -1, 1)
    const speed = this.freeSpeed * (input?.boost ? 1.8 : 1)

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
    const blend = 1 - Math.exp(-dt * 11)
    this.freeVel.x += (vx * speed - this.freeVel.x) * blend
    this.freeVel.y += (vy * speed - this.freeVel.y) * blend
    this.freeVel.z += (vz * speed - this.freeVel.z) * blend

    const b = freeCamBounds(mapId)
    this.freePos.x = clamp(this.freePos.x + this.freeVel.x * dt, b.minX, b.maxX)
    this.freePos.y = clamp(this.freePos.y + this.freeVel.y * dt, b.minY, b.maxY)
    this.freePos.z = clamp(this.freePos.z + this.freeVel.z * dt, b.minZ, b.maxZ)
  }
}
