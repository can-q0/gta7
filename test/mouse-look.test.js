import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import {
  BASE_LOOK_RAD,
  DEFAULT_SENSITIVITY,
  PointerLookFilter,
  detectChromium,
  sanitizeSensitivity
} from '../src/arena/mouse-filter.js'

register(
  'data:text/javascript,' +
    encodeURIComponent(
      'export async function load(url, ctx, next) { if (url.endsWith(".webp")) return { format: "module", shortCircuit: true, source: "export default \\"\\";" }; return next(url, ctx); }'
    )
)

test('PointerLookFilter drops post-lock warp jumps and sudden mid-match 180-360° OS spikes while keeping intentional flicks smooth', () => {
  const f = new PointerLookFilter({ isChromium: false, getDpr: () => 1 })

  // 1. Entering pointer lock drops bogus cursor-to-center warp event immediately
  f.onLockChange(true, 1000)
  const warpOnEnter = f.filter(1420, -680, 1008)
  assert.equal(warpOnEnter.dropped, true)
  assert.equal(warpOnEnter.dx, 0)
  assert.equal(warpOnEnter.dy, 0)

  // Medium bogus jump right after lock (within 90ms warmup window) is also dropped
  const secondWarp = f.filter(-110, 0, 1020)
  assert.equal(secondWarp.dropped, true)
  assert.equal(secondWarp.dx, 0)

  // Normal small movements pass cleanly after warmup
  const calm1 = f.filter(6, -2, 1120)
  assert.equal(calm1.dropped, false)
  assert.equal(calm1.dx, 6)
  assert.equal(calm1.dy, -2)

  const calm2 = f.filter(8, 1, 1136)
  assert.equal(calm2.dropped, false)
  assert.equal(calm2.dx, 8)

  // 2. Sudden huge OS cursor-recentering warp spike (would have been >180° spin!) is rejected completely
  const hugeSpike = f.filter(1850, 0, 1144)
  assert.equal(hugeSpike.dropped, true)
  assert.equal(hugeSpike.dx, 0)

  // 3. Sudden medium outlier spike from calm slow aiming is also rejected
  const medSpike = f.filter(-180, 0, 1160)
  assert.equal(medSpike.dropped, true)
  assert.equal(medSpike.dx, 0)

  // 4. Genuine intentional fast flick ramps continuously -> NOT falsely dropped!
  let totalFlickDx = 0
  const flickDeltas = [24, 52, 92, 138, 165, 140, 88, 36]
  let t = 1200
  for (const d of flickDeltas) {
    t += 8
    const out = f.filter(d, 0, t)
    assert.equal(out.dropped, false, `continuous flick step ${d} should not be dropped`)
    totalFlickDx += out.dx
  }
  assert.equal(totalFlickDx, flickDeltas.reduce((a, b) => a + b, 0))

  // 5. Non-finite deltas are safely dropped
  assert.equal(f.filter(NaN, 10, 1400).dropped, true)
  assert.equal(f.filter(Infinity, 0, 1408).dropped, true)
})

test('PointerLookFilter never locks out fast mouse flicks from standstill, high-DPI mice, or 30-60Hz coalesced frames', () => {
  // Scenario A: Fast 180° flick directly from standstill on standard Pointer Lock (non-raw).
  // Previously, every frame >135px while recentMag<18 was dropped without updating recentMag,
  // and every frame >300px was dropped outright -> resulting in 0° of turning!
  const standard = new PointerLookFilter({ isChromium: false, getDpr: () => 1 })
  standard.onLockChange(true, 0)
  let totalStandardDx = 0
  const fastSwipe = [240, 380, 460, 310, 140]
  let t = 300
  for (const d of fastSwipe) {
    t += 16
    const out = standard.filter(d, 0, t)
    totalStandardDx += out.dx
  }
  assert.equal(
    totalStandardDx,
    fastSwipe.reduce((a, b) => a + b, 0),
    'fast 180° flick from standstill preserves 100% of total horizontal rotation'
  )

  // Immediate reverse snap-back right after the fast flick also turns immediately with zero drop
  const reverseSnap = standard.filter(-360, 12, t + 16)
  assert.equal(reverseSnap.dropped, false)
  assert.equal(reverseSnap.dx, -360)
  assert.equal(reverseSnap.dy, 12)

  // Scenario B: High-DPI gaming mouse (1600-3200 DPI) on Windows Chrome raw HID (unadjustedMovement: true).
  // Raw hardware HID bypasses OS cursor recentering warps, so every fast frame must apply immediately.
  const rawHid = new PointerLookFilter({ isChromium: true, getDpr: () => 1 })
  rawHid.onLockChange(true, 0)
  rawHid.setRawInput(true)
  const rawSwipe = [420, 780, 960, 640, 290]
  let totalRawDx = 0
  let tr = 300
  for (const d of rawSwipe) {
    tr += 16
    const out = rawHid.filter(d, -10, tr)
    assert.equal(out.dropped, false, `raw HID fast step ${d} must never be dropped`)
    assert.equal(out.dx, d, `raw HID fast step ${d} must not be clipped`)
    totalRawDx += out.dx
  }
  assert.equal(totalRawDx, rawSwipe.reduce((a, b) => a + b, 0))

  // Scenario C: Low-sensitivity / 3200 DPI fast flick hitting a 33ms (30fps) coalesced frame hitch
  const hitch = new PointerLookFilter({ isChromium: false, getDpr: () => 1 })
  hitch.onLockChange(true, 0)
  const h1 = hitch.filter(320, 0, 400) // held 1 frame for confirmation
  const h2 = hitch.filter(680, 0, 433) // 33ms coalesced follow-up confirms and replays both
  const h3 = hitch.filter(1480, 0, 466) // 33ms coalesced peak during active fast swipe
  const h4 = hitch.filter(520, 0, 499)
  assert.equal(h1.dx + h2.dx + h3.dx + h4.dx, 320 + 680 + 1480 + 520)

  // Scenario D: Isolated same-direction mid-aim OS glitch (not followed by fast motion) is STILL dropped
  const glitchGuard = new PointerLookFilter({ isChromium: false, getDpr: () => 1 })
  glitchGuard.onLockChange(true, 0)
  assert.equal(glitchGuard.filter(6, 0, 300).dx, 6)
  assert.equal(glitchGuard.filter(8, 0, 316).dx, 8)
  const isolated = glitchGuard.filter(260, 0, 332)
  assert.equal(isolated.dropped, true)
  assert.equal(isolated.dx, 0)
  // Next frame is back to calm aiming -> held glitch is discarded cleanly
  const afterCalm = glitchGuard.filter(7, 0, 348)
  assert.equal(afterCalm.dropped, false)
  assert.equal(afterCalm.dx, 7)

  // Scenario E: Huge 1850px single-event OS teleport from calm aiming is STILL rejected
  const giantWarp = glitchGuard.filter(1850, 0, 364)
  assert.equal(giantWarp.dropped, true)
  assert.equal(giantWarp.dx, 0)
})

test('PointerLookFilter normalizes Chromium physical-pixel Retina/high-DPI movementX without double-scaling raw HID or Firefox/Safari', () => {
  assert.equal(detectChromium('Mozilla/5.0 Chrome/134.0.0.0 Safari/537.36'), true)
  assert.equal(detectChromium('Mozilla/5.0 Edg/134.0.0.0'), true)
  assert.equal(detectChromium('Mozilla/5.0 Gecko/20100101 Firefox/135.0'), false)
  assert.equal(detectChromium('Mozilla/5.0 AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15'), false)

  // Chromium on 2x Retina without unadjustedMovement -> divides by 2
  const chromeRetina = new PointerLookFilter({ isChromium: true, getDpr: () => 2 })
  chromeRetina.onLockChange(true, 0)
  const r1 = chromeRetina.filter(20, -10, 200)
  assert.equal(r1.dropped, false)
  assert.equal(r1.dx, 10)
  assert.equal(r1.dy, -5)

  // Chromium with unadjustedMovement raw HID active -> scale stays 1
  chromeRetina.setRawInput(true)
  const r2 = chromeRetina.filter(20, -10, 216)
  assert.equal(r2.dx, 20)
  assert.equal(r2.dy, -10)

  // Safari / Firefox on 2x Retina -> already CSS pixels, scale stays 1
  const safariRetina = new PointerLookFilter({ isChromium: false, getDpr: () => 2 })
  safariRetina.onLockChange(true, 0)
  const r3 = safariRetina.filter(20, -10, 200)
  assert.equal(r3.dx, 20)
  assert.equal(r3.dy, -10)

  // Sensitivity sanitization clamps cleanly to 0.2..2.5 in 0.05 steps
  assert.equal(sanitizeSensitivity('bad'), DEFAULT_SENSITIVITY)
  assert.equal(sanitizeSensitivity(0.01), 0.2)
  assert.equal(sanitizeSensitivity(9.9), 2.5)
  assert.equal(sanitizeSensitivity(0.63), 0.65)
})

test('ArenaControls falls back from unadjustedMovement, blocks unlocked movementX snaps, filters locked spikes, and applies sensitivity', async () => {
  const makeTarget = () => {
    const listeners = new Map()
    const classes = new Set()
    return {
      style: {},
      hidden: false,
      firstElementChild: { style: {} },
      classList: {
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        toggle: (c, f) => (f ? classes.add(c) : classes.delete(c)),
        contains: (c) => classes.has(c)
      },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, [])
        listeners.get(type).push(fn)
      },
      dispatch(type, e = {}) {
        for (const fn of listeners.get(type) || []) fn(e)
      },
      focus() {},
      setPointerCapture() {},
      contains: () => false
    }
  }

  const prev = {
    window: globalThis.window,
    document: globalThis.document,
    innerWidth: globalThis.innerWidth,
    innerHeight: globalThis.innerHeight,
    matchMedia: globalThis.matchMedia,
    localStorage: globalThis.localStorage
  }

  const win = makeTarget()
  const doc = makeTarget()
  const canvas = makeTarget()
  const cursor = makeTarget()
  const stick = makeTarget()
  const fire = makeTarget()
  let pointerLockElement = null
  const lockCalls = []
  canvas.requestPointerLock = (opts) => {
    lockCalls.push(opts || null)
    if (opts?.unadjustedMovement) {
      const err = new Error('unadjustedMovement unsupported on macOS')
      err.name = 'NotSupportedError'
      return Promise.reject(err)
    }
    pointerLockElement = canvas
    doc.dispatch('pointerlockchange')
    return Promise.resolve()
  }
  const elements = {
    'ar-world': canvas,
    'ar-menu-cursor': cursor,
    'ar-stick': stick,
    'ar-fire': fire
  }
  const store = new Map()
  Object.defineProperty(doc, 'pointerLockElement', {
    get: () => pointerLockElement,
    configurable: true
  })
  doc.hidden = false
  doc.documentElement = makeTarget()
  doc.getElementById = (id) => elements[id] || null
  doc.elementFromPoint = () => null

  globalThis.window = Object.assign(win, { devicePixelRatio: 1 })
  globalThis.document = doc
  globalThis.innerWidth = 1280
  globalThis.innerHeight = 720
  globalThis.matchMedia = () => ({ matches: false })
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v))
  }

  try {
    const { ArenaControls } = await import('../src/arena/controls.js')
    const game = {
      playing: true,
      practice: true,
      overlay: '',
      marketOpen: false,
      watchingMatch: false,
      match: { phase: 'live', map: 'drydock' },
      player: { id: 'p1', hp: 100, gun: 0, primary: 0 },
      root: makeTarget(),
      audio: { unlock() {} }
    }
    const controls = new ArenaControls(game)

    // 1. Unlocked mouse movement on canvas MUST NOT snap yaw before pointer lock!
    win.dispatch('pointermove', {
      pointerType: 'mouse',
      isPrimary: true,
      target: canvas,
      clientX: 900,
      clientY: 400,
      movementX: 900,
      movementY: -200
    })
    assert.equal(controls.yaw, 0, 'unlocked canvas pointermove does not spin character')

    // 2. capture() tries { unadjustedMovement: true } and automatically falls back to standard pointer lock
    controls.capture()
    await new Promise((r) => setTimeout(r, 15))
    assert.equal(lockCalls.length, 2)
    assert.deepEqual(lockCalls[0], { unadjustedMovement: true })
    assert.equal(lockCalls[1], null)
    assert.equal(controls.locked, true)
    assert.equal(controls.unadjustedUnsupported, true)
    assert.equal(controls.lookFilter.rawInputActive, false)

    // 3. First post-lock warp spike (1600px) is completely dropped (zero 180-360° spin!)
    win.dispatch('pointermove', { pointerType: 'mouse', isPrimary: true, movementX: 1600, movementY: 0 })
    assert.equal(controls.yaw, 0, 'post-lock 1600px warp spike is dropped')

    // 4. Advance beyond warmup window, normal small move turns accurately at BASE_LOOK_RAD * sensitivity
    controls.lookFilter.warmupEvents = 0
    controls.lookFilter.warmupUntil = 0
    controls.setSensitivity(0.5)
    assert.equal(store.get('nightshift.arena.sensitivity'), '0.5')
    win.dispatch('pointermove', { pointerType: 'mouse', isPrimary: true, movementX: 10, movementY: 0 })
    const expectedScale = controls.lookFilter.movementScale()
    assert.ok(
      Math.abs(controls.yaw - -(10 / expectedScale) * BASE_LOOK_RAD * 0.5) < 1e-9,
      'normal movement applies exact calibrated sensitivity'
    )

    // 5. Mid-match sudden warp spike (1900px) is also dropped with zero camera spin
    const yawBeforeSpike = controls.yaw
    win.dispatch('pointermove', { pointerType: 'mouse', isPrimary: true, movementX: 1900, movementY: -800 })
    assert.equal(controls.yaw, yawBeforeSpike, 'mid-match 1900px warp spike leaves yaw unchanged')

    // 6. Real fast mouse swipe directly from standstill turns the character the full distance
    controls.lookFilter.resetMotion()
    const yawBeforeSwipe = controls.yaw
    const swipe = [260, 410, 520, 340, 180]
    for (const dx of swipe) {
      win.dispatch('pointermove', { pointerType: 'mouse', isPrimary: true, movementX: dx, movementY: 0 })
    }
    const expectedSwipeDelta =
      -(swipe.reduce((a, b) => a + b, 0) / expectedScale) * BASE_LOOK_RAD * 0.5
    assert.ok(
      Math.abs(controls.yaw - (yawBeforeSwipe + expectedSwipeDelta)) < 1e-9,
      'fast mouse swipe turns the character by the exact full angle without dropping frames'
    )
  } finally {
    globalThis.window = prev.window
    globalThis.document = prev.document
    globalThis.innerWidth = prev.innerWidth
    globalThis.innerHeight = prev.innerHeight
    globalThis.matchMedia = prev.matchMedia
    globalThis.localStorage = prev.localStorage
  }
})
