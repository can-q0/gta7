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
  }

  setRawInput(active) {
    this.rawInputActive = !!active
  }

  resetMotion() {
    this.recentMag = 0
    this.lastEventAt = 0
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

    // Decay recent motion magnitude quickly when the mouse was still between events.
    if (this.lastEventAt > 0 && now > this.lastEventAt) {
      const dt = Math.min(0.5, (now - this.lastEventAt) / 1000)
      this.recentMag *= Math.exp(-dt * 28)
    }

    // 1. Post-lock warmup guard: drop bogus cursor-recentering warps immediately after lock entry.
    if (now >= this.warmupUntil) {
      this.warmupEvents = 0
    } else if (this.warmupEvents > 0 || now < this.warmupUntil) {
      const firstDrop = this.warmupEvents >= 2 && maxAxis > 32
      const warmupSpike = maxAxis > 48
      if (this.warmupEvents > 0) this.warmupEvents--
      if (firstDrop || warmupSpike) {
        this.lastEventAt = now
        return { dx: 0, dy: 0, dropped: true }
      }
    }

    // 2. Absolute single-event OS cursor-warp rejection (e.g. Chrome/Windows 500-2500px jumps).
    if (maxAxis > 300) {
      return { dx: 0, dy: 0, dropped: true }
    }

    // 3. Sudden statistical spike rejection: catches medium 135-300px warps from standstill/slow aim
    //    while allowing continuous intentional fast flicks where recentMag ramps smoothly.
    if (this.recentMag < 18 && mag > 135) {
      return { dx: 0, dy: 0, dropped: true }
    }

    // 4. Final per-event safety clamp so no single malformed event can ever spin 180-360°.
    const clampedDx = clamp(dx, -200, 200)
    const clampedDy = clamp(dy, -200, 200)

    this.recentMag = this.recentMag * 0.55 + Math.min(mag, 160) * 0.45
    this.lastEventAt = now

    return { dx: clampedDx, dy: clampedDy, dropped: false }
  }
}
