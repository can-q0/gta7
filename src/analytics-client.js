import { cloudOrigin, siteOrigin } from '../shared/network.js'

const STORAGE_SID = 'ns.telemetry.sid'
const FLUSH_INTERVAL_MS = 12000
const QUICK_FLUSH_MS = 1800
const MAX_BATCH = 12
const MAX_QUEUE = 64

let initialized = false
let lifecycleBound = false
let flushTimer = null
let quickTimer = null
let queue = []
let endedSent = false

const state = {
  sessionId: '',
  playerKey: '',
  playerName: '',
  entryMode: 'arena',
  referrer: '',
  device: 'desktop',
  browser: '',
  os: '',
  screen: '',
  quality: ''
}

function isBrowser() {
  return typeof window !== 'undefined' && typeof location !== 'undefined' && typeof document !== 'undefined'
}

function resolveBase() {
  try {
    const envOrigin = typeof import.meta !== 'undefined' ? import.meta.env?.VITE_ROOM_ORIGIN : ''
    if (envOrigin) return envOrigin
    if (typeof location === 'undefined') return ''
    if (location.protocol === 'file:') return ''
    return location.origin === siteOrigin ? cloudOrigin : location.origin
  } catch {
    return ''
  }
}

function randomId() {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID().replace(/-/g, '').slice(0, 24)
    }
  } catch {}
  return (
    Date.now().toString(36) +
    Math.random().toString(36).slice(2, 10) +
    Math.random().toString(36).slice(2, 10)
  ).slice(0, 24)
}

function getOrCreateSessionId() {
  try {
    const existing = sessionStorage.getItem(STORAGE_SID)
    if (existing && /^[a-zA-Z0-9_-]{8,48}$/.test(existing)) return existing
    const fresh = randomId()
    sessionStorage.setItem(STORAGE_SID, fresh)
    return fresh
  } catch {
    return randomId()
  }
}

function detectPlatform() {
  if (!isBrowser()) return
  try {
    const ua = navigator.userAgent || ''
    const isTablet = /iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))
    const isMobile = !isTablet && /Mobi|Android|iPhone|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua)
    state.device = isMobile ? 'mobile' : isTablet ? 'tablet' : 'desktop'

    if (/Edg\//i.test(ua)) state.browser = 'Edge'
    else if (/OPR\/|Opera/i.test(ua)) state.browser = 'Opera'
    else if (/Firefox\//i.test(ua)) state.browser = 'Firefox'
    else if (/Chrome\/|CriOS\//i.test(ua)) state.browser = 'Chrome'
    else if (/Safari\//i.test(ua)) state.browser = 'Safari'
    else state.browser = 'Other'

    if (/iPhone|iPad|iPod/i.test(ua)) state.os = 'iOS'
    else if (/Android/i.test(ua)) state.os = 'Android'
    else if (/Mac OS X|Macintosh/i.test(ua)) state.os = 'macOS'
    else if (/Windows/i.test(ua)) state.os = 'Windows'
    else if (/CrOS/i.test(ua)) state.os = 'ChromeOS'
    else if (/Linux/i.test(ua)) state.os = 'Linux'
    else state.os = 'Other'

    const w = Math.round(window.innerWidth || 0)
    const h = Math.round(window.innerHeight || 0)
    const dpr = Math.round((window.devicePixelRatio || 1) * 10) / 10
    if (w && h) state.screen = `${w}x${h}@${dpr}x`

    if (document.referrer) {
      try {
        const refHost = new URL(document.referrer).hostname
        if (refHost && refHost !== location.hostname) state.referrer = refHost.slice(0, 80)
      } catch {}
    }
  } catch {}
}

function bindLifecycle() {
  if (lifecycleBound || !isBrowser()) return
  lifecycleBound = true
  try {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && queue.length) flushTelemetry(true)
    })
    window.addEventListener('pagehide', () => {
      if (!endedSent) {
        endedSent = true
        queue.push({ event: 'session_end', at: Date.now() })
      }
      flushTelemetry(true)
    })
  } catch {}
}

function ensureTimers() {
  if (!isBrowser()) return
  if (!flushTimer) {
    flushTimer = setInterval(() => {
      if (queue.length) flushTelemetry(false)
    }, FLUSH_INTERVAL_MS)
  }
}

export function initTelemetry({ entryMode, playerKey, playerName, quality } = {}) {
  if (!isBrowser()) return
  try {
    if (!initialized) {
      initialized = true
      state.sessionId = getOrCreateSessionId()
      detectPlatform()
      bindLifecycle()
      ensureTimers()
    }
    if (entryMode === 'city' || entryMode === 'arena') state.entryMode = entryMode
    setTelemetryIdentity({ playerKey, playerName, quality })
  } catch {}
}

export function setTelemetryIdentity({ playerKey, playerName, quality } = {}) {
  try {
    if (typeof playerKey === 'string' && playerKey) state.playerKey = playerKey.slice(0, 64)
    if (typeof playerName === 'string' && playerName) state.playerName = playerName.slice(0, 32)
    if (typeof quality === 'string' && quality) state.quality = quality.slice(0, 16)
  } catch {}
}

export function trackEvent(event, { map = '', mode = '', value = 0, meta = null } = {}) {
  if (!isBrowser() || !event) return
  try {
    if (!initialized) initTelemetry()
    const entry = {
      event: String(event).slice(0, 32),
      at: Date.now()
    }
    if (map) entry.map = String(map).slice(0, 24)
    if (mode) entry.mode = String(mode).slice(0, 24)
    if (Number.isFinite(value) && value !== 0) entry.value = Math.round(value * 1000) / 1000
    if (meta && typeof meta === 'object' && !Array.isArray(meta)) entry.meta = meta

    if (queue.length >= MAX_QUEUE) queue.shift()
    queue.push(entry)

    if (queue.length >= MAX_BATCH) {
      flushTelemetry(false)
    } else if (!quickTimer) {
      quickTimer = setTimeout(() => {
        quickTimer = null
        if (queue.length) flushTelemetry(false)
      }, QUICK_FLUSH_MS)
    }
  } catch {}
}

export function flushTelemetry(useBeacon = false) {
  if (!isBrowser() || !queue.length) return
  try {
    const base = resolveBase()
    if (!base) {
      queue = []
      return
    }
    const events = queue.splice(0, 32)
    const body = JSON.stringify({
      sessionId: state.sessionId || getOrCreateSessionId(),
      playerKey: state.playerKey,
      playerName: state.playerName,
      entryMode: state.entryMode,
      referrer: state.referrer,
      device: state.device,
      browser: state.browser,
      os: state.os,
      screen: state.screen,
      quality: state.quality,
      events
    })
    const url = base + '/api/telemetry/ingest'
    if (useBeacon && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([body], { type: 'text/plain;charset=UTF-8' })
      if (navigator.sendBeacon(url, blob)) return
    }
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true
    }).catch(() => {})
  } catch {}
}
