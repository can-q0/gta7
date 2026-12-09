// Robust Pointer Lock mouse-look filter & sensitivity controller.
// Fixes three classic browser FPS bugs that cause sudden 180-360° camera spins:
// 1. OS cursor-recentering / multi-monitor warp spikes (single event movementX of 400-2500px)
// 2. First-event lock-entry jump immediately after pointerlockchange
// 3. Chromium high-DPI physical-pixel movementX scaling (2x sensitivity on Retina/150-200% Windows)
import { clamp } from '../random.js'

export const SENSITIVITY_STORAGE = 'nightshift.arena.sensitivity'
export const DEFAULT_SENSITIVITY = 1.0
export const MIN_SENSITIVITY = 0.2
export const MAX_SENSITIVITY = 2.5
export const BASE_LOOK_RAD = 0.0018
export const BASE_ADS_RAD = 0.00115

export function detectChromium(ua = typeof navigator !== 'undefined' ? navigator.userAgent : '') {
  if (!ua) return false
  return /\b(Chrome|Chromium|Edg|OPR|Brave)\b/.test(ua) && !/\bFirefox\b/.test(ua)
}

export function sanitizeSensitivity(value) {
  const num = Number(value)
  if (!Number.isFinite(num)) return DEFAULT_SENSITIVITY
  return Math.round(clamp(num, MIN_SENSITIVITY, MAX_SENSITIVITY) * 20) / 20
}

export function loadSavedSensitivity() {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(SENSITIVITY_STORAGE)
      if (raw != null && raw !== '') return sanitizeSensitivity(raw)
    }
  } catch {}
  return DEFAULT_SENSITIVITY
}

export function saveSensitivity(value) {
  const clean = sanitizeSensitivity(value)
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(SENSITIVITY_STORAGE, String(clean))
    }
  } catch {}
  return clean
}

export class PointerLookFilter {
  constructor({ isChromium = detectChromium(), getDpr = null } = {}) {
    this.isChromium = !!isChromium
    this.getDpr =
      getDpr || (() => (typeof window !== 'undefined' ? Number(window.devicePixelRatio) || 1 : 1))
    this.rawInputActive = false
    this.locked = false
    this.warmupEvents = 0
    this.warmupUntil = 0
    this.recentMag = 0
    this.lastEventAt = 0
    this.pendingSpike = null
  }

  setRawInput(active) {
    this.rawInputActive = !!active
    if (this.rawInputActive) this.pendingSpike = null
  }

  resetMotion() {
    this.recentMag = 0
    this.lastEventAt = 0
    this.pendingSpike = null
  }

  onLockChange(locked, now = typeof performance !== 'undefined' ? performance.now() : 0) {
    this.locked = !!locked
    this.resetMotion()
    if (this.locked) {
      // Drop synthetic cursor-to-center warp events browsers emit right when pointer lock activates.
      this.warmupEvents = 2
      this.warmupUntil = now + 90
    } else {
      this.warmupEvents = 0
      this.warmupUntil = 0
    }
  }

  movementScale() {
    // Chromium reports standard Pointer Lock movementX/Y in physical device pixels (e.g. 2x on Retina),
    // whereas Firefox/Safari report CSS pixels and raw HID unadjustedMovement reports raw mouse counts.
    if (!this.isChromium || this.rawInputActive) return 1
    const dpr = Number(this.getDpr()) || 1
    return dpr > 1.05 ? clamp(dpr, 1, 2.5) : 1
  }

  filter(rawDx, rawDy, now = typeof performance !== 'undefined' ? performance.now() : 0) {
    if (!Number.isFinite(rawDx) || !Number.isFinite(rawDy)) {
      return { dx: 0, dy: 0, dropped: true }
    }
    if (rawDx === 0 && rawDy === 0) {
      return { dx: 0, dy: 0, dropped: false }
    }

    const scale = this.movementScale()
    const dx = rawDx / scale
    const dy = rawDy / scale
    const maxAxis = Math.max(Math.abs(dx), Math.abs(dy))
    const mag = Math.hypot(dx, dy)

    const dtMs = this.lastEventAt > 0 && now > this.lastEventAt ? now - this.lastEventAt : 16.67

    // Decay recent motion magnitude smoothly when the mouse pauses, while preserving flick
    // momentum across 16-33ms frames so fast swipes never stall out.
    if (this.lastEventAt > 0 && now > this.lastEventAt) {
      const dt = Math.min(0.5, dtMs / 1000)
      this.recentMag *= Math.exp(-dt * 14)
    }

    // Expire any stale held standstill spike (confirmed as an isolated 1-frame OS glitch).
    if (this.pendingSpike && (now < this.pendingSpike.at || now - this.pendingSpike.at > 65)) {
      this.pendingSpike = null
    }

    // 1. Post-lock warmup guard: drop bogus cursor-recentering warps immediately after lock entry.
    if (now >= this.warmupUntil) {
      this.warmupEvents = 0
    } else if (this.warmupEvents > 0 || now < this.warmupUntil) {
      const firstDrop = this.warmupEvents >= 2 && maxAxis > 32
      const warmupSpike = maxAxis > 48
      if (this.warmupEvents > 0) this.warmupEvents--
      if (firstDrop || warmupSpike) {
        this.pendingSpike = null
        this.lastEventAt = now
        return { dx: 0, dy: 0, dropped: true }
      }
    }

    const pending = this.pendingSpike
    const pendingDot =
      pending && mag > 0 ? (dx * pending.dx + dy * pending.dy) / (mag * pending.mag) : 0
    const continuingPending = !this.rawInputActive && !!pending && mag >= 16 && pendingDot > 0.35

    // 2. Absolute single-event OS cursor-warp rejection:
    //    Drops impossible OS recentering teleports (e.g. 1800-3500px from calm aiming) while
    //    allowing high-DPI gaming mice (1600-6400 DPI), low sensitivity, raw HID, and coalesced
    //    30-60Hz fast flicks without ever locking out turning.
    const motionDtMs = continuingPending ? Math.max(0, now - pending.at) : dtMs
    const activeCoalesce =
      this.recentMag >= 25 || continuingPending ? clamp(motionDtMs / 16.67, 1, 2.5) : 1
    const baseWarpLimit = this.rawInputActive
      ? 3200
      : this.recentMag >= 40 || continuingPending
        ? 2600
        : 1650
    const warpLimit = baseWarpLimit * activeCoalesce
    if (maxAxis > warpLimit) {
      this.pendingSpike = null
      return { dx: 0, dy: 0, dropped: true }
    }

    // 3. Isolated single-frame spike guard (standard Pointer Lock only; raw HID bypasses OS warps).
    //    Holds a suspicious sudden standstill jump for 1 frame instead of permanently dropping:
    //    - Same-direction follow-up within 65ms confirms a genuine fast flick and replays BOTH
    //      frames seamlessly with zero lost turn.
    //    - Calm or unrelated follow-up discards the isolated glitch cleanly.
    if (!this.rawInputActive) {
      if (pending) {
        this.pendingSpike = null
        if (continuingPending) {
          const combinedLimit = 3600 * activeCoalesce
          const outDx = clamp(pending.dx + dx, -combinedLimit, combinedLimit)
          const outDy = clamp(pending.dy + dy, -combinedLimit, combinedLimit)
          this.recentMag = Math.max(this.recentMag, Math.min(Math.max(pending.mag, mag), 600))
          this.lastEventAt = now
          return { dx: outDx, dy: outDy, dropped: false }
        }
      }

      if (this.recentMag < 18 && mag > 165) {
        this.pendingSpike = { dx, dy, mag, at: now }
        return { dx: 0, dy: 0, dropped: true }
      }
    } else {
      this.pendingSpike = null
    }

    // 4. Final per-event safety clamp scaled high enough to never clip real fast flicks.
    const clampedDx = clamp(dx, -warpLimit, warpLimit)
    const clampedDy = clamp(dy, -warpLimit, warpLimit)

    this.recentMag = this.recentMag * 0.55 + Math.min(mag, 600) * 0.45
    this.lastEventAt = now

    return { dx: clampedDx, dy: clampedDy, dropped: false }
  }
}
