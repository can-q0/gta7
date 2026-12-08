import { cloudOrigin, siteOrigin } from '../shared/network.js'
import { GAME_VERSION } from '../shared/telemetry-schema.js'

const STORAGE_SID = 'ns.telemetry.sid'
const STORAGE_DID = 'ns.telemetry.did'
const COOKIE_DID = 'ns_did'
const FLUSH_INTERVAL_MS = 12000
const HEARTBEAT_INTERVAL_MS = 30000
const QUICK_FLUSH_MS = 1800
const MAX_BATCH = 14
const MAX_QUEUE = 80
const AFK_THRESHOLD_MS = 45000

let initialized = false
let lifecycleBound = false
let flushTimer = null
let heartbeatTimer = null
let quickTimer = null
let queue = []
let endedSent = false

let currentActivity = 'menu'
let activityAt = 0
let lastUserInputAt = 0
let currentPage = ''
let pageEnteredAt = 0
const timeAcc = { gameplaySec: 0, queueSec: 0, menuSec: 0, inactiveSec: 0 }

let rageTarget = null
let rageClicks = 0
let rageWindowStart = 0

const state = {
  sessionId: '',
  deviceId: '',
  playerKey: '',
  playerName: '',
  entryMode: 'arena',
  referrer: '',
  invitedBy: '',
  device: 'desktop',
  browser: '',
  os: '',
  screen: '',
  hwScreen: '',
  timezone: '',
  language: '',
  gameVersion: GAME_VERSION,
  quality: '',
  webdriver: false,
  headless: false,
  noLanguages: false,
  humanInput: false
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

function readDeviceCookie() {
  try {
    if (typeof document === 'undefined' || typeof document.cookie !== 'string') return ''
    const parts = document.cookie.split(';')
    for (const part of parts) {
      const [k, ...rest] = part.trim().split('=')
      if (k === COOKIE_DID) {
        const val = decodeURIComponent(rest.join('='))
        if (/^[a-zA-Z0-9_-]{8,48}$/.test(val)) return val
      }
    }
  } catch {}
  return ''
}

function writeDeviceCookie(id) {
  try {
    if (typeof document === 'undefined') return
    const secure = typeof location !== 'undefined' && location.protocol === 'https:' ? '; Secure' : ''
    document.cookie = `${COOKIE_DID}=${encodeURIComponent(id)}; Max-Age=31536000; Path=/; SameSite=Lax${secure}`
  } catch {}
}

export function getTelemetryDeviceId() {
  if (!isBrowser()) return ''
  try {
    let existing = ''
    try {
      const fromLs = localStorage.getItem(STORAGE_DID)
      if (fromLs && /^[a-zA-Z0-9_-]{8,48}$/.test(fromLs)) existing = fromLs
    } catch {}
    if (!existing) existing = readDeviceCookie()
    const id = existing || randomId()
    try {
      localStorage.setItem(STORAGE_DID, id)
    } catch {}
    writeDeviceCookie(id)
    state.deviceId = id
    return id
  } catch {
    return state.deviceId || ''
  }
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

function rollActivityTime(now = Date.now()) {
  if (!activityAt) {
    activityAt = now
    return
  }
  const sec = Math.max(0, Math.min(120, (now - activityAt) / 1000))
  activityAt = now
  const isAfk = lastUserInputAt > 0 && now - lastUserInputAt > AFK_THRESHOLD_MS && currentActivity !== 'gameplay'
  if (isAfk) timeAcc.inactiveSec += sec
  else if (currentActivity === 'gameplay') timeAcc.gameplaySec += sec
  else if (currentActivity === 'queue') timeAcc.queueSec += sec
  else timeAcc.menuSec += sec
}

function timeSummary() {
  rollActivityTime()
  return {
    gameplaySec: Math.round(timeAcc.gameplaySec),
    queueSec: Math.round(timeAcc.queueSec),
    menuSec: Math.round(timeAcc.menuSec),
    inactiveSec: Math.round(timeAcc.inactiveSec)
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
    else if (/Chrome\/|CriOS/i.test(ua)) state.browser = 'Chrome'
    else if (/Safari/i.test(ua)) state.browser = 'Safari'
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
    const sw = Math.round(window.screen?.width || 0)
    const sh = Math.round(window.screen?.height || 0)
    if (sw && sh) state.hwScreen = `${sw}x${sh}@${dpr}x`

    try {
      state.timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || ''
    } catch {}
    state.language = (navigator.language || '').slice(0, 16)
    state.webdriver = Boolean(navigator.webdriver)
    state.headless = Boolean(
      /HeadlessChrome|PhantomJS|Playwright|Puppeteer|Selenium/i.test(ua) ||
        window.__playwright ||
        window._phantom ||
        window.callPhantom ||
        window.__nightmare ||
        window.domAutomation ||
        window.domAutomationController ||
        window.Cypress
    )
    state.noLanguages = Array.isArray(navigator.languages) && navigator.languages.length === 0

    try {
      const params = new URL(location.href).searchParams
      const refCode = params.get('ref') || (params.get('arena') && params.get('arena') !== '1' ? params.get('arena') : '')
      if (refCode) state.invitedBy = refCode.slice(0, 64)
    } catch {}

    if (document.referrer) {
      try {
        const refHost = new URL(document.referrer).hostname
        if (refHost && refHost !== location.hostname) state.referrer = refHost.slice(0, 80)
      } catch {}
    }
  } catch {}
}

function captureLoadPerf() {
  if (!isBrowser()) return
  try {
    setTimeout(() => {
      try {
        const nav = performance.getEntriesByType?.('navigation')?.[0]
        if (nav) {
          const loadMs = Math.round(nav.loadEventEnd || nav.domComplete || performance.now())
          const ttiMs = Math.round(nav.domInteractive || loadMs)
          if (loadMs > 0 && loadMs < 60000) {
            trackEvent('perf_load', { value: loadMs, meta: { ttiMs } })
          }
        }
        const mem = performance.memory?.usedJSHeapSize
        if (mem > 0) trackEvent('memory_sample', { value: Math.round(mem / 1048576) })
      } catch {}
    }, 1500)
  } catch {}
}

function bindLifecycle() {
  if (lifecycleBound || !isBrowser()) return
  lifecycleBound = true
  try {
    const touchInput = () => {
      lastUserInputAt = Date.now()
      state.humanInput = true
    }
    window.addEventListener('pointerdown', touchInput, { passive: true })
    window.addEventListener('keydown', touchInput, { passive: true })
    window.addEventListener('pointermove', touchInput, { passive: true, once: true })
    window.addEventListener('touchstart', touchInput, { passive: true, once: true })

    // Silent rage-click detection on UI elements (never canvas gameplay clicks)
    window.addEventListener(
      'click',
      (e) => {
        try {
          const t = e.target
          if (!t || t.tagName === 'CANVAS') return
          const now = Date.now()
          if (t === rageTarget && now - rageWindowStart < 800) {
            rageClicks++
            if (rageClicks === 4) {
              const label = t.id || t.dataset?.arena || t.tagName
              trackEvent('rage_click', { meta: { target: String(label).slice(0, 48) } })
            }
          } else {
            rageTarget = t
            rageClicks = 1
            rageWindowStart = now
          }
        } catch {}
      },
      { passive: true }
    )

    // Silent JS exception & unhandled rejection telemetry
    window.addEventListener('error', (e) => {
      try {
        trackEvent('js_exception', {
          meta: {
            message: String(e?.message || 'Script error').slice(0, 96),
            line: Number(e?.lineno) || 0
          }
        })
      } catch {}
    })
    window.addEventListener('unhandledrejection', (e) => {
      try {
        const msg = e?.reason?.message || String(e?.reason || 'Unhandled rejection')
        trackEvent('client_error', { meta: { message: msg.slice(0, 96) } })
      } catch {}
    })

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        rollActivityTime()
        if (queue.length) flushTelemetry(true)
      } else {
        activityAt = Date.now()
        lastUserInputAt = Date.now()
      }
    })
    window.addEventListener('pagehide', () => {
      if (!endedSent) {
        endedSent = true
        if (currentPage && pageEnteredAt) {
          queue.push({
            event: 'page_exit',
            at: Date.now(),
            value: Math.max(1, Math.round((Date.now() - pageEnteredAt) / 1000)),
            meta: { page: currentPage }
          })
        }
        queue.push({
          event: 'session_end',
          at: Date.now(),
          meta: { ...timeSummary(), reason: 'pagehide' }
        })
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
  if (!heartbeatTimer) {
    heartbeatTimer = setInterval(() => {
      if (document.hidden) return
      trackEvent('heartbeat', { meta: timeSummary() })
      const mem = performance.memory?.usedJSHeapSize
      if (mem > 0) trackEvent('memory_sample', { value: Math.round(mem / 1048576) })
    }, HEARTBEAT_INTERVAL_MS)
  }
}

export function initTelemetry({ entryMode, playerKey, playerName, quality } = {}) {
  if (!isBrowser()) return
  try {
    if (!initialized) {
      initialized = true
      state.sessionId = getOrCreateSessionId()
      state.deviceId = getTelemetryDeviceId()
      activityAt = Date.now()
      lastUserInputAt = Date.now()
      detectPlatform()
      bindLifecycle()
      ensureTimers()
      captureLoadPerf()
      if (state.invitedBy) trackEvent('invite_accepted', { meta: { code: state.invitedBy } })
    }
    if (entryMode === 'city' || entryMode === 'arena') state.entryMode = entryMode
    setTelemetryIdentity({ playerKey, playerName, quality })
    setTelemetryPage(state.entryMode === 'city' ? 'city' : 'arena_home')
  } catch {}
}

export function setTelemetryIdentity({ playerKey, playerName, quality } = {}) {
  try {
    if (typeof playerKey === 'string' && playerKey) state.playerKey = playerKey.slice(0, 64)
    if (typeof playerName === 'string' && playerName) state.playerName = playerName.slice(0, 32)
    if (typeof quality === 'string' && quality) state.quality = quality.slice(0, 16)
  } catch {}
}

export function setTelemetryActivity(next) {
  if (!isBrowser()) return
  try {
    rollActivityTime()
    if (['menu', 'queue', 'gameplay', 'spectating'].includes(next)) currentActivity = next
  } catch {}
}

export function setTelemetryPage(page) {
  if (!isBrowser() || !page) return
  try {
    const clean = String(page).slice(0, 32)
    const now = Date.now()
    if (currentPage === clean) return
    if (currentPage && pageEnteredAt) {
      const sec = Math.max(1, Math.round((now - pageEnteredAt) / 1000))
      trackEvent('page_exit', { value: sec, meta: { page: currentPage } })
    }
    currentPage = clean
    pageEnteredAt = now
    trackEvent('page_view', { meta: { page: clean } })
  } catch {}
}

export function trackEvent(event, { map = '', mode = '', value = 0, meta = null } = {}) {
  if (!isBrowser() || !event) return
  try {
    if (!initialized) initTelemetry()
    const entry = {
      event: String(event).slice(0, 36),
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
    const events = queue.splice(0, 48)
    const body = JSON.stringify({
      sessionId: state.sessionId || getOrCreateSessionId(),
      deviceId: state.deviceId || getTelemetryDeviceId(),
      playerKey: state.playerKey,
      playerName: state.playerName,
      entryMode: state.entryMode,
      referrer: state.referrer,
      invitedBy: state.invitedBy,
      device: state.device,
      browser: state.browser,
      os: state.os,
      screen: state.screen,
      hwScreen: state.hwScreen,
      timezone: state.timezone,
      language: state.language,
      gameVersion: state.gameVersion,
      quality: state.quality,
      botSignals: {
        webdriver: state.webdriver,
        headless: state.headless,
        noLanguages: state.noLanguages,
        humanInput: state.humanInput
      },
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
