import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { primaries } from '../shared/arena.js'

register(
  'data:text/javascript,' +
    encodeURIComponent(
      'export async function load(url, ctx, next) { if (url.endsWith(".webp")) return { format: "module", shortCircuit: true, source: "export default \\"\\";" }; return next(url, ctx); }'
    )
)

function makeClassList() {
  const set = new Set()
  return {
    add: (...names) => names.forEach((n) => set.add(n)),
    remove: (...names) => names.forEach((n) => set.delete(n)),
    toggle: (name, force) => {
      const next = force === undefined ? !set.has(name) : !!force
      if (next) set.add(name)
      else set.delete(name)
      return next
    },
    contains: (name) => set.has(name)
  }
}

function makeTarget(id = '') {
  const listeners = new Map()
  return {
    id,
    hidden: false,
    focused: false,
    style: {},
    classList: makeClassList(),
    firstElementChild: { style: {} },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, [])
      listeners.get(type).push(fn)
    },
    dispatch(type, event = {}) {
      const list = listeners.get(type) || []
      for (const fn of list) fn(event)
    },
    focus() {
      this.focused = true
    },
    setPointerCapture() {},
    closest() {
      return null
    },
    contains(el) {
      return el === this
    }
  }
}

function setupControlsEnv({ coarse = false, lockImpl } = {}) {
  const saved = {
    window: globalThis.window,
    document: globalThis.document,
    innerWidth: globalThis.innerWidth,
    innerHeight: globalThis.innerHeight,
    matchMedia: globalThis.matchMedia,
    HTMLInputElement: globalThis.HTMLInputElement,
    HTMLSelectElement: globalThis.HTMLSelectElement,
    HTMLButtonElement: globalThis.HTMLButtonElement
  }

  const win = makeTarget('window')
  const docEl = makeTarget('html')
  const canvas = makeTarget('ar-world')
  const cursor = makeTarget('ar-menu-cursor')
  const stick = makeTarget('ar-stick')
  const fire = makeTarget('ar-fire')
  const stage = makeTarget('ar-inspect-stage')
  const byIdMap = {
    'ar-world': canvas,
    'ar-menu-cursor': cursor,
    'ar-stick': stick,
    'ar-fire': fire,
    'ar-inspect-stage': stage
  }

  let lockCalls = 0
  let pointerLockElement = null
  let hitEl = null

  if (lockImpl !== null) {
    canvas.requestPointerLock = () => {
      lockCalls++
      if (typeof lockImpl === 'function') return lockImpl()
      return Promise.resolve()
    }
  }

  const doc = {
    ...makeTarget('document'),
    hidden: false,
    documentElement: docEl,
    get pointerLockElement() {
      return pointerLockElement
    },
    set pointerLockElement(v) {
      pointerLockElement = v
    },
    getElementById: (id) => byIdMap[id] || null,
    elementFromPoint: () => hitEl
  }

  globalThis.window = win
  globalThis.document = doc
  globalThis.innerWidth = 1280
  globalThis.innerHeight = 720
  globalThis.matchMedia = () => ({ matches: coarse })
  globalThis.HTMLInputElement = class {}
  globalThis.HTMLSelectElement = class {}
  globalThis.HTMLButtonElement = class {}

  return {
    win,
    doc,
    docEl,
    canvas,
    cursor,
    stage,
    getLockCalls: () => lockCalls,
    setHit: (el) => {
      hitEl = el
    },
    setPointerLock(locked) {
      pointerLockElement = locked ? canvas : null
      doc.dispatch('pointerlockchange', {})
    },
    restore() {
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete globalThis[k]
        else globalThis[k] = v
      }
    }
  }
}

test('market close hides OS cursor and unlocked canvas click re-locks without firing 1 ammo', async () => {
  const env = setupControlsEnv()
  try {
    const { ArenaControls } = await import('../src/arena/controls.js')
    const game = {
      playing: true,
      practice: true,
      overlay: '',
      marketOpen: true,
      watchingMatch: false,
      match: { phase: 'live', map: 'drydock' },
      player: { id: 'p1', hp: 100, nades: { frag: 1 } },
      root: makeTarget('arena'),
      audio: { unlock() {} },
      menuCalls: [],
      marketCalls: [],
      selectedPrimaries: [],
      menu(mode) {
        this.menuCalls.push(mode)
        this.overlay = mode
      },
      setMarket(open, capture) {
        this.marketCalls.push([open, capture])
        this.marketOpen = open
        controls.syncCursor()
      },
      selectMarketPrimary(primary) {
        this.selectedPrimaries.push(primary)
        this.setMarket(false, true)
      }
    }
    const controls = new ArenaControls(game)

    // While market is open, OS cursor is visible (not hidden)
    controls.syncCursor()
    assert.equal(env.docEl.classList.contains('ar-cursor-hidden'), false)

    // Market auto-closes (e.g. countdown -> live) while unlocked: OS cursor hides immediately
    game.marketOpen = false
    controls.syncCursor()
    assert.equal(env.docEl.classList.contains('ar-cursor-hidden'), true)
    assert.equal(env.cursor.hidden, true)

    // Clicking canvas while unlocked re-captures pointer lock WITHOUT firing a shot
    env.canvas.dispatch('mousedown', { button: 0, buttons: 1 })
    assert.equal(env.getLockCalls(), 1)
    assert.equal(controls.fireDown, false)
    assert.equal(controls.tap, false)

    // Even with a grenade armed, an unlocked re-lock click does not throw it
    controls.nade = 'frag'
    env.canvas.dispatch('mousedown', { button: 0, buttons: 1 })
    assert.equal(controls.pendingThrow, null)
    assert.equal(controls.nade, 'frag')

    // Once pointer lock engages, clicking fires normally
    env.setPointerLock(true)
    controls.nade = null
    env.canvas.dispatch('mousedown', { button: 0, buttons: 1 })
    assert.equal(controls.fireDown, true)
    assert.equal(controls.tap, true)
  } finally {
    env.restore()
  }
})

test('Escape while pointer-locked in market closes market cleanly instead of opening pause menu', async () => {
  const env = setupControlsEnv()
  try {
    const { ArenaControls } = await import('../src/arena/controls.js')
    const game = {
      playing: true,
      practice: true,
      overlay: '',
      marketOpen: true,
      watchingMatch: false,
      match: { phase: 'live', map: 'drydock' },
      player: { id: 'p1', hp: 100 },
      root: makeTarget('arena'),
      audio: { unlock() {} },
      menuCalls: [],
      marketCalls: [],
      menu(mode) {
        this.menuCalls.push(mode)
        this.overlay = mode
      },
      setMarket(open, capture) {
        this.marketCalls.push([open, capture])
        this.marketOpen = open
        controls.syncCursor()
      }
    }
    const controls = new ArenaControls(game)

    // Pointer-locked inside Market -> virtual menu cursor is shown
    env.setPointerLock(true)
    assert.equal(controls.menuPointer, true)
    assert.equal(env.cursor.hidden, false)
    assert.equal(env.docEl.classList.contains('ar-cursor-hidden'), false)

    // Browser handles Escape by exiting pointer lock
    env.setPointerLock(false)
    assert.deepEqual(game.marketCalls, [[false, false]])
    assert.deepEqual(game.menuCalls, [])
    assert.equal(env.cursor.hidden, true)
    assert.equal(env.docEl.classList.contains('ar-cursor-hidden'), true)

    // Immediate duplicate Escape keydown from the same keypress must not open pause menu
    env.win.dispatch('keydown', {
      code: 'Escape',
      repeat: false,
      preventDefault() {}
    })
    assert.deepEqual(game.menuCalls, [])
  } finally {
    env.restore()
  }
})

test('Digit1-8 in market calls selectMarketPrimary directly and WASD re-captures lock while unlocked', async () => {
  let resolveLock
  const env = setupControlsEnv({
    lockImpl: () =>
      new Promise((resolve) => {
        resolveLock = resolve
      })
  })
  try {
    const { ArenaControls } = await import('../src/arena/controls.js')
    const game = {
      playing: true,
      practice: true,
      overlay: '',
      marketOpen: true,
      watchingMatch: false,
      match: { phase: 'live', map: 'drydock' },
      player: { id: 'p1', hp: 100 },
      root: makeTarget('arena'),
      audio: { unlock() {} },
      selectedPrimaries: [],
      setMarket(open, capture) {
        this.marketOpen = open
        controls.syncCursor()
        if (capture && this.playing) controls.capture()
      },
      selectMarketPrimary(primary) {
        this.selectedPrimaries.push(primary)
        this.setMarket(false, true)
      }
    }
    const controls = new ArenaControls(game)

    env.win.dispatch('keydown', {
      code: 'Digit3',
      repeat: false,
      preventDefault() {}
    })
    assert.deepEqual(game.selectedPrimaries, [primaries[2]])
    assert.equal(game.marketOpen, false)
    assert.equal(env.getLockCalls(), 1)
    assert.equal(env.docEl.classList.contains('ar-cursor-hidden'), true)

    // Concurrent capture while first request is still pending does not double-request
    controls.capture()
    assert.equal(env.getLockCalls(), 1)

    // Resolve first request without locking (e.g. cancelled) -> pressing W re-attempts capture
    resolveLock()
    await Promise.resolve()
    env.win.dispatch('keydown', {
      code: 'KeyW',
      repeat: false,
      preventDefault() {}
    })
    assert.equal(env.getLockCalls(), 2)
  } finally {
    env.restore()
  }
})

test('fallback firing still works when browser does not support pointer lock', async () => {
  const env = setupControlsEnv({ lockImpl: null })
  try {
    const { ArenaControls } = await import('../src/arena/controls.js')
    const game = {
      playing: true,
      practice: true,
      overlay: '',
      marketOpen: false,
      watchingMatch: false,
      match: { phase: 'live', map: 'drydock' },
      player: { id: 'p1', hp: 100 },
      root: makeTarget('arena'),
      audio: { unlock() {} }
    }
    const controls = new ArenaControls(game)
    assert.equal(controls.canPointerLock(), false)
    env.canvas.dispatch('mousedown', { button: 0, buttons: 1 })
    assert.equal(controls.fireDown, true)
    assert.equal(controls.tap, true)
  } finally {
    env.restore()
  }
})

test('pointer-locked market supports 3D inspector drag and scrim click close without losing lock', async () => {
  const env = setupControlsEnv()
  try {
    const { ArenaControls } = await import('../src/arena/controls.js')
    const dragCalls = []
    let draggingState = false
    const game = {
      playing: true,
      practice: true,
      overlay: '',
      marketOpen: true,
      watchingMatch: false,
      match: { phase: 'countdown', map: 'drydock' },
      player: { id: 'p1', hp: 100 },
      root: makeTarget('arena'),
      audio: { unlock() {} },
      view: {
        marketStudio: {
          setDragging(v) {
            draggingState = v
          },
          nudgeDrag(dx, dy) {
            dragCalls.push([dx, dy])
          }
        },
        studio() {
          return this.marketStudio
        }
      },
      marketCalls: [],
      setMarket(open, capture) {
        this.marketCalls.push([open, capture])
        this.marketOpen = open
        controls.syncCursor()
      }
    }
    const controls = new ArenaControls(game)
    env.setPointerLock(true)

    // Hovering & dragging the 3D inspect stage spins preview while keeping pointer lock
    const stageHit = {
      id: 'ar-inspect-3d',
      closest: (sel) => (sel === '#ar-inspect-stage' ? env.stage : null)
    }
    env.setHit(stageHit)
    env.canvas.dispatch('mousedown', { button: 0, buttons: 1 })
    assert.equal(draggingState, true)
    env.win.dispatch('pointermove', { pointerType: 'mouse', movementX: 18, movementY: -6 })
    assert.deepEqual(dragCalls, [[18, -6]])
    env.win.dispatch('mouseup', { buttons: 0 })
    assert.equal(draggingState, false)
    // Click after drag does not close market
    env.canvas.dispatch('click', { button: 0 })
    assert.deepEqual(game.marketCalls, [])

    // Clicking the backdrop scrim closes market and hides menu cursor while staying pointer-locked
    env.setHit({ id: 'ar-market-overlay', closest: () => null })
    env.canvas.dispatch('click', { button: 0 })
    assert.deepEqual(game.marketCalls, [[false, true]])
    assert.equal(controls.locked, true)
    assert.equal(env.cursor.hidden, true)
    assert.equal(env.docEl.classList.contains('ar-cursor-hidden'), true)
  } finally {
    env.restore()
  }
})

test('Pressing Q inside open market toggles cleanly between Weapons and Knives tabs', async () => {
  const env = setupControlsEnv()
  try {
    const { ArenaControls } = await import('../src/arena/controls.js')
    const tabCalls = []
    const game = {
      playing: true,
      practice: true,
      overlay: '',
      marketOpen: true,
      marketTab: 'weapons',
      watchingMatch: false,
      match: { phase: 'countdown', map: 'drydock' },
      player: { id: 'p1', hp: 100 },
      root: makeTarget('arena'),
      audio: { unlock() {} },
      setMarketTab(next) {
        this.marketTab = next
        tabCalls.push(next)
      }
    }
    new ArenaControls(game)
    env.win.dispatch('keydown', { code: 'KeyQ', repeat: false, preventDefault() {} })
    env.win.dispatch('keydown', { code: 'KeyQ', repeat: false, preventDefault() {} })
    assert.deepEqual(tabCalls, ['knives', 'weapons'])
  } finally {
    env.restore()
  }
})

test('clearMenuHover suppresses auto-hover until real mouse movement and Market CSS prevents flex collapse', async () => {
  const env = setupControlsEnv()
  try {
    const { ArenaControls } = await import('../src/arena/controls.js')
    const { readFileSync } = await import('node:fs')
    const hoverLog = []
    const knifeBtn = makeTarget('knife-btn')
    knifeBtn.closest = (sel) => (sel === 'button' ? knifeBtn : null)
    const gunBtn = makeTarget('gun-btn')
    gunBtn.closest = (sel) => (sel === 'button' ? gunBtn : null)

    const game = {
      playing: true,
      practice: true,
      overlay: '',
      marketOpen: true,
      marketTab: 'knives',
      watchingMatch: false,
      match: { phase: 'countdown', map: 'drydock' },
      player: { id: 'p1', hp: 100 },
      root: makeTarget('arena'),
      audio: { unlock() {} },
      onMenuHover(btn) {
        hoverLog.push(btn ? btn.id : null)
      }
    }
    const controls = new ArenaControls(game)
    env.setPointerLock(true)

    // Hover a knife card in pointer-locked Market
    env.setHit(knifeBtn)
    controls.syncCursor()
    assert.equal(knifeBtn.classList.contains('ar-hover'), true)
    assert.equal(controls.hovered, knifeBtn)

    // Entering Market or switching tabs suppresses auto-hover even when syncCursor() runs before mouse moves
    controls.clearMenuHover(true)
    assert.equal(knifeBtn.classList.contains('ar-hover'), false)
    assert.equal(controls.hovered, null)
    env.setHit(gunBtn)
    controls.syncCursor()
    assert.equal(gunBtn.classList.contains('ar-hover'), false, 'must not auto-hover under cursor before pointer moves')

    // Once the player actually moves the mouse, hover activates cleanly on the target button
    env.win.dispatch('pointermove', { pointerType: 'mouse', movementX: 4, movementY: 0 })
    assert.equal(gunBtn.classList.contains('ar-hover'), true)

    // Crossing an empty gap removes .ar-hover cleanly
    env.setHit({ id: 'gap', closest: () => null })
    controls.syncCursor()
    assert.equal(gunBtn.classList.contains('ar-hover'), false)
    assert.deepEqual(hoverLog, ['knife-btn', 'gun-btn', null])

    // Verify non-collapsing Market layout + specificity guards in CSS/DOM
    const cssSrc = readFileSync(new URL('../src/arena/arena.css', import.meta.url), 'utf8')
    const screenSrc = readFileSync(new URL('../src/arena/screen.js', import.meta.url), 'utf8')
    assert.ok(screenSrc.includes('class="ar-mkt-meta-slot"'), 'inspector uses fixed-height meta slot')
    assert.ok(!screenSrc.includes('ar-mkt-knife-rail'), 'Weapons tab stays uncluttered without 10 knife pills')
    assert.ok(cssSrc.includes('height: min(670px, calc(100dvh - 24px));'), 'desktop Market keeps fixed non-collapsing height')
    assert.ok(cssSrc.includes('grid-template-rows: repeat(2, minmax(172px, 1fr));'), 'gun cards use explicit non-collapsing grid rows')
    assert.ok(cssSrc.includes('#ar-loadout button:hover:not(:disabled)'), 'global brightness hover washout is neutralized in Market')
    assert.ok(cssSrc.includes('#ar-loadout .ar-comp-detail'), 'component detail overrides #arena small specificity')
    assert.ok(cssSrc.includes('.ar-mkt-finishes[hidden] { display: none; }'))
    assert.ok(cssSrc.includes('.ar-mkt-knife-meta[hidden] { display: none; }'))
  } finally {
    env.restore()
  }
})

