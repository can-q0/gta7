import { clamp } from '../random.js'
import { STEP, canWalk, primaries, guns, equipped, KNIFE_SLOT } from '../../shared/arena.js'
import { byId } from './screen.js'
import {
  BASE_ADS_RAD,
  BASE_LOOK_RAD,
  PointerLookFilter,
  loadSavedSensitivity,
  saveSensitivity
} from './mouse-filter.js'

export class ArenaControls {
  constructor(game) {
    this.game = game
    this.canvas = byId('world')
    this.cursor = byId('menu-cursor')
    this.cursorX = innerWidth / 2
    this.cursorY = innerHeight / 2
    this.lastMouseX = null
    this.lastMouseY = null
    this.lockPending = false
    this.lockUnsupported = false
    this.unadjustedUnsupported = false
    this.lastUnlockAt = 0
    this.marketClosedByUnlockAt = 0
    this.menuStageDrag = false
    this.menuStageDragged = false
    this.hovered = null
    this.suppressMenuHover = false
    this.sensitivity = loadSavedSensitivity()
    this.lookFilter = new PointerLookFilter()
    this.keys = new Set()
    this.gun = 0
    this.lastGun = 0
    this.nade = null
    this.pendingThrow = null
    this.yaw = this.pitch = 0
    this.clear()
    window.addEventListener('keydown', (e) => this.key(e, true))
    window.addEventListener('keyup', (e) => this.key(e, false))
    window.addEventListener('blur', () => {
      this.clear()
      if (game.practice && game.playing && !game.overlay) game.menu('pause')
    })
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.clear()
        if (game.practice && game.playing) game.menu('pause')
      }
    })
    document.addEventListener('pointerlockchange', () => {
      const hadLock = this.locked
      this.locked = document.pointerLockElement === this.canvas
      this.lockPending = false
      this.lookFilter.onLockChange(this.locked)
      if (this.locked) {
        this.drag = null
        if (this.menuPointer && this.lastMouseX != null) {
          this.cursorX = clamp(this.lastMouseX, 0, innerWidth - 1)
          this.cursorY = clamp(this.lastMouseY, 0, innerHeight - 1)
        }
      } else if (hadLock) {
        this.lastUnlockAt = performance.now()
        this.endMenuStageDrag()
      }
      if (hadLock && !this.locked && game.match && !game.overlay && game.marketOpen) {
        this.marketClosedByUnlockAt = performance.now()
        game.setMarket(false, false)
        return
      }
      this.syncCursor()
      if (hadLock && !this.locked && game.match && canWalk(game.match) && !game.overlay)
        game.menu('pause')
    })
    this.canvas.addEventListener('click', (e) => {
      if (!this.menuPointer || e.button !== 0) return
      if (this.menuStageDragged) {
        this.menuStageDragged = false
        return
      }
      const hit = document.elementFromPoint(this.cursorX, this.cursorY)
      const button = hit?.closest('button')
      if (button && game.root.contains(button)) {
        button.click()
        return
      }
      if (game.marketOpen && hit?.id === 'ar-market-overlay') {
        game.setMarket(false, true)
      }
    })
    this.canvas.addEventListener(
      'wheel',
      (e) => {
        if (this.menuPointer) {
          const panel = document
            .elementFromPoint(this.cursorX, this.cursorY)
            ?.closest('#ar-room,#ar-market-body,#ar-loadout')
          if (panel) {
            e.preventDefault()
            panel.scrollTop +=
              e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? panel.clientHeight : 1)
            this.syncCursor()
          }
          return
        }
        if (this.isWatchingMatch && !game.overlay && !game.marketOpen) {
          e.preventDefault()
          game.spectatorZoom(e.deltaY)
        }
      },
      { passive: false }
    )
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault())
    this.canvas.addEventListener('pointerdown', (e) => {
      if (!game.playing || game.overlay || game.marketOpen || this.menuPointer) return
      this.canvas.focus({ preventScroll: true })
      game.audio.unlock()
      if (this.isSpectating && !this.isWatchingMatch) {
        if (e.pointerType === 'touch') {
          e.preventDefault()
          game.spectatorCycle(1)
        }
        return
      }
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY }
      if (!this.locked) this.canvas.setPointerCapture(e.pointerId)
      if (e.pointerType === 'touch') e.preventDefault()
    })
    // Mouse events report each button press, including a shot while the aim button is held.
    this.canvas.addEventListener('mousedown', (e) => {
      if (this.menuPointer && !e.sourceCapabilities?.firesTouchEvents) {
        if (e.button === 0) {
          const hit = document.elementFromPoint(this.cursorX, this.cursorY)
          if (hit?.closest('#ar-inspect-stage') && !hit.closest('button')) {
            this.menuStageDrag = true
            this.menuStageDragged = false
            byId('inspect-stage')?.classList.add('is-dragging')
            game.view?.studio?.().setDragging(true)
          }
        }
        return
      }
      if (
        !game.playing ||
        game.overlay ||
        game.marketOpen ||
        this.menuPointer ||
        e.sourceCapabilities?.firesTouchEvents
      )
        return
      if (this.isSpectating) {
        if (this.isWatchingMatch && e.button === 1) {
          e.preventDefault()
          game.spectatorToggleFreeCam()
        } else if (e.button === 0) game.spectatorCycle(1)
        else if (e.button === 2) game.spectatorCycle(-1)
        this.capture()
        return
      }
      // Re-capturing desktop pointer lock should never waste a bullet or throw a grenade.
      if (!this.locked && this.canPointerLock()) {
        if (e.button === 0) {
          this.capture()
          return
        }
        if (e.button === 2) {
          this.capture()
        }
      }
      if (this.nade) {
        if (e.button === 0) {
          this.pendingThrow = { type: this.nade, lob: false }
          this.nade = null
          this.capture()
        } else if (e.button === 2) {
          this.pendingThrow = { type: this.nade, lob: true }
          this.nade = null
        }
        return
      }
      this.focus = !!(e.buttons & 2)
      if (e.button === 2 && this.gun === KNIFE_SLOT) {
        this.altTap = true
        this.capture()
      }
      if (e.button === 0) {
        this.fireDown = this.tap = true
        this.capture()
      }
    })
    window.addEventListener('mouseup', (e) => {
      if (e.sourceCapabilities?.firesTouchEvents) return
      this.endMenuStageDrag()
      this.fireDown = !!(e.buttons & 1)
      this.focus = !!(e.buttons & 2)
    })
    window.addEventListener('pointermove', (e) => {
      if (e.isPrimary === false) return
      if (!this.locked && e.pointerType === 'mouse') {
        this.lastMouseX = clamp(e.clientX, 0, innerWidth - 1)
        this.lastMouseY = clamp(e.clientY, 0, innerHeight - 1)
      }
      if (this.menuPointer) {
        const mdx = Number.isFinite(e.movementX) ? clamp(e.movementX, -140, 140) : 0
        const mdy = Number.isFinite(e.movementY) ? clamp(e.movementY, -140, 140) : 0
        if (this.menuStageDrag) {
          if (Math.hypot(mdx, mdy) > 0) this.menuStageDragged = true
          game.view?.studio?.().nudgeDrag(mdx, mdy)
          return
        }
        if (Math.hypot(mdx, mdy) > 0) this.suppressMenuHover = false
        this.cursorX = clamp(this.cursorX + mdx, 0, innerWidth - 1)
        this.cursorY = clamp(this.cursorY + mdy, 0, innerHeight - 1)
        this.syncCursor()
        return
      }
      if (!game.playing || game.overlay || game.marketOpen) return
      if (this.isWatchingMatch) {
        if (this.locked) {
          const { dx, dy, dropped } = this.lookFilter.filter(e.movementX, e.movementY)
          if (!dropped && (dx || dy)) game.spectatorLook(dx * this.sensitivity, dy * this.sensitivity)
        } else if (this.drag && this.drag.id === e.pointerId) {
          const dx = clamp(e.clientX - this.drag.x, -480, 480)
          const dy = clamp(e.clientY - this.drag.y, -480, 480)
          game.spectatorLook(dx * this.sensitivity, dy * this.sensitivity)
          this.drag.x = e.clientX
          this.drag.y = e.clientY
        }
        return
      }
      if (this.isSpectating) return
      if (this.locked) {
        const { dx, dy, dropped } = this.lookFilter.filter(e.movementX, e.movementY)
        if (!dropped && (dx || dy)) this.turn(dx, dy)
      } else if (this.drag && this.drag.id === e.pointerId) {
        const dx = clamp(e.clientX - this.drag.x, -480, 480)
        const dy = clamp(e.clientY - this.drag.y, -480, 480)
        this.turn(dx, dy)
        this.drag.x = e.clientX
        this.drag.y = e.clientY
      }
    })
    const finish = (e) => {
      this.endMenuStageDrag()
      if (this.drag && this.drag.id === e.pointerId) this.drag = null
      if (e.pointerType !== 'touch') {
        this.fireDown = !!(e.buttons & 1)
        this.focus = !!(e.buttons & 2)
      }
    }
    window.addEventListener('pointerup', finish)
    window.addEventListener('pointercancel', finish)
    const stick = byId('stick'),
      knob = stick.firstElementChild
    const steer = (e) => {
      const rect = stick.getBoundingClientRect(),
        r = rect.width * 0.36
      const x = (e.clientX - rect.left - rect.width / 2) / r
      const y = (e.clientY - rect.top - rect.height / 2) / r
      const n = Math.max(1, Math.hypot(x, y))
      this.side = x / n
      this.forward = -y / n
      knob.style.transform = 'translate(' + this.side * r + 'px,' + -this.forward * r + 'px)'
    }
    stick.onpointerdown = (e) => {
      if (this.stickId != null) return
      e.preventDefault()
      this.stickId = e.pointerId
      stick.setPointerCapture(e.pointerId)
      steer(e)
    }
    stick.onpointermove = (e) => {
      if (e.pointerId === this.stickId) steer(e)
    }
    stick.onlostpointercapture = () => {
      this.stickId = null
      this.side = this.forward = 0
      knob.style.transform = ''
    }
    byId('fire').onpointerdown = (e) => {
      e.preventDefault()
      byId('fire').setPointerCapture(e.pointerId)
      if (this.nade) {
        this.pendingThrow = { type: this.nade, lob: false }
        this.nade = null
        return
      }
      this.fireDown = this.tap = true
    }
    byId('fire').onlostpointercapture = () => {
      this.fireDown = false
    }
    const bindHold = (id, prop) => {
      const el = byId(id)
      if (!el) return
      el.onpointerdown = (e) => {
        e.preventDefault()
        el.setPointerCapture(e.pointerId)
        this[prop] = true
      }
      el.onlostpointercapture = () => {
        this[prop] = false
      }
    }
    bindHold('touch-up', 'upHold')
    bindHold('touch-down', 'downHold')
    bindHold('touch-plant', 'interactHold')
  }
  get isWatchingMatch() {
    return !!(this.game.playing && this.game.match && this.game.watchingMatch)
  }
  get isSpectating() {
    return !!(
      this.game.playing &&
      this.game.match &&
      (this.game.watchingMatch || (this.game.player && !this.game.player.hp))
    )
  }
  freeCamInput() {
    const k = (code) => Number(this.keys.has(code))
    return {
      forward: clamp(this.forward + k('KeyW') - k('KeyS'), -1, 1),
      side: clamp(this.side + k('KeyD') - k('KeyA'), -1, 1),
      up: this.upHold || this.keys.has('Space') || this.keys.has('KeyE'),
      down: this.downHold || this.keys.has('KeyC') || this.keys.has('KeyQ'),
      boost: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
      lookX: k('ArrowRight') - k('ArrowLeft'),
      lookY: k('ArrowDown') - k('ArrowUp')
    }
  }
  get menuPointer() {
    return (
      this.locked &&
      this.game.match &&
      (this.game.marketOpen || !this.game.playing) &&
      !this.game.overlay
    )
  }
  get hideOsCursor() {
    return !!(this.game.playing && !this.game.overlay && !this.game.marketOpen)
  }
  canPointerLock() {
    return (
      !this.lockUnsupported &&
      typeof this.canvas?.requestPointerLock === 'function' &&
      !matchMedia('(pointer:coarse)').matches
    )
  }
  clearMenuHover(suppressUntilMove = true) {
    this.hovered?.classList.remove('ar-hover')
    this.hovered = null
    if (suppressUntilMove) this.suppressMenuHover = true
  }
  endMenuStageDrag() {
    if (!this.menuStageDrag) return
    this.menuStageDrag = false
    byId('inspect-stage')?.classList.remove('is-dragging')
    this.game.view?.marketStudio?.setDragging?.(false)
  }
  syncCursor({ suppressHover = false } = {}) {
    const menu = this.menuPointer
    if (this.wasMenuPointer && !menu) this.lookFilter.resetMotion()
    this.wasMenuPointer = !!menu
    this.cursor.hidden = !menu
    if (menu) this.cursor.style.transform = `translate(${this.cursorX}px,${this.cursorY}px)`
    else this.endMenuStageDrag()
    document.documentElement?.classList.toggle('ar-cursor-hidden', this.hideOsCursor)
    if (suppressHover) this.suppressMenuHover = true
    if (!menu || this.suppressMenuHover) {
      if (this.hovered) {
        this.hovered.classList.remove('ar-hover')
        this.hovered = null
        this.game.onMenuHover?.(null)
      }
      return
    }
    const button = document.elementFromPoint(this.cursorX, this.cursorY)?.closest('button') || null
    if (button !== this.hovered) {
      this.hovered?.classList.remove('ar-hover')
      button?.classList.add('ar-hover')
      this.hovered = button
      this.game.onMenuHover?.(button)
    }
  }
  setSensitivity(value) {
    this.sensitivity = saveSensitivity(value)
    return this.sensitivity
  }
  turn(dx, dy) {
    const gear = this.game.player && guns[equipped(this.game.player)]
    const base =
      this.focus && gear && !gear.melee ? (BASE_ADS_RAD * gear.aimFov) / 54 : BASE_LOOK_RAD
    const speed = base * this.sensitivity
    this.yaw -= dx * speed
    this.pitch = clamp(this.pitch - dy * speed, -1.36, 1.36)
  }
  capture() {
    if (
      this.locked ||
      this.lockPending ||
      !this.game.match ||
      this.game.overlay ||
      !this.canPointerLock()
    )
      return false
    this.canvas.focus({ preventScroll: true })
    const tryPlainLock = () => {
      this.lookFilter.setRawInput(false)
      try {
        const res = this.canvas.requestPointerLock()
        if (res && typeof res.then === 'function') {
          this.lockPending = true
          res
            .then(() => {
              this.lockPending = false
            })
            .catch((err) => {
              this.lockPending = false
              const name = err?.name || ''
              if (name === 'NotSupportedError' || /sandbox/i.test(err?.message || ''))
                this.lockUnsupported = true
            })
        }
        return true
      } catch (err) {
        this.lockPending = false
        if (err?.name === 'NotSupportedError' || /sandbox/i.test(err?.message || ''))
          this.lockUnsupported = true
        return false
      }
    }
    if (this.unadjustedUnsupported) return tryPlainLock()
    try {
      // Request raw hardware HID input (bypasses OS acceleration & cursor-warp glitches on Chrome/Edge Windows).
      const result = this.canvas.requestPointerLock({ unadjustedMovement: true })
      if (result && typeof result.then === 'function') {
        this.lockPending = true
        result
          .then(() => {
            this.lockPending = false
            this.lookFilter.setRawInput(true)
          })
          .catch((err) => {
            this.lockPending = false
            const name = err?.name || ''
            if (name === 'NotSupportedError' || name === 'TypeError') {
              // Browser/OS (e.g. macOS Chrome or Safari) doesn't support unadjustedMovement -> fall back cleanly.
              this.unadjustedUnsupported = true
              tryPlainLock()
              return
            }
            if (/sandbox/i.test(err?.message || '')) this.lockUnsupported = true
          })
      } else {
        // Older non-Promise browsers ignore the options argument and grant standard pointer lock.
        this.lookFilter.setRawInput(false)
      }
      return true
    } catch (err) {
      this.lockPending = false
      if (err?.name === 'NotSupportedError' || err instanceof TypeError) {
        this.unadjustedUnsupported = true
        return tryPlainLock()
      }
      if (/sandbox/i.test(err?.message || '')) this.lockUnsupported = true
      return false
    }
  }
  clear() {
    this.endMenuStageDrag()
    this.keys.clear()
    this.drag = null
    this.stickId = null
    this.crouchToggle = false
    this.jumpBufferedUntil = 0
    this.forward = this.side = 0
    this.pendingThrow = null
    this.fireDown =
      this.tap =
      this.altTap =
      this.reload =
      this.jump =
      this.focus =
      this.drive =
      this.upHold =
      this.downHold =
      this.interactHold =
        false
    const stick = byId('stick')
    if (stick) stick.firstElementChild.style.transform = ''
  }
  key(e, down) {
    if (
      e.ctrlKey ||
      e.altKey ||
      e.metaKey ||
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLSelectElement
    )
      return
    if (e.code === 'KeyM' || e.code === 'KeyN') {
      if (down && !e.repeat) this.game.action(e.code === 'KeyM' ? 'music' : 'music-next')
      return
    }
    if (!this.game.match) return
    if (
      !this.game.overlay &&
      !this.game.watchingMatch &&
      (e.code === 'KeyB' || (e.code === 'Escape' && this.game.marketOpen))
    ) {
      e.preventDefault()
      if (down && !e.repeat) {
        if (e.code === 'Escape') this.game.setMarket(false, false)
        else this.game.action('market')
      }
      return
    }
    if (this.game.marketOpen && !this.game.overlay && e.code === 'KeyQ') {
      e.preventDefault()
      if (down && !e.repeat) {
        this.game.setMarketTab?.(this.game.marketTab === 'knives' ? 'weapons' : 'knives')
      }
      return
    }
    if (this.game.marketOpen && !this.game.overlay && /^Digit[1-8]$/.test(e.code)) {
      e.preventDefault()
      if (down && !e.repeat) {
        const primary = primaries[Number(e.code.slice(-1)) - 1]
        if (typeof this.game.selectMarketPrimary === 'function')
          this.game.selectMarketPrimary(primary, { close: true })
        else
          this.game.root
            .querySelector('.ar-gun-card[data-primary="' + primary + '"]')
            ?.click()
      }
      return
    }
    if (!this.game.playing || this.game.marketOpen) return
    if (e.code === 'Escape') {
      if (down && !e.repeat) {
        if (performance.now() - this.marketClosedByUnlockAt < 120) return
        this.game.overlay ? this.game.resume(false) : this.game.menu('pause')
      }
      return
    }
    if (e.code === 'Tab' && (!this.game.overlay || this.game.overlay === 'tab')) {
      e.preventDefault()
      if (down && !e.repeat) this.game.menu('tab')
      if (!down && this.game.overlay === 'tab') this.game.resume(false)
      return
    }
    if (this.isWatchingMatch && !this.game.overlay) {
      if (!/^(Key[WASDCQEFV]|Arrow(Up|Down|Left|Right)|Space|ShiftLeft|ShiftRight)$/.test(e.code))
        return
      e.preventDefault()
      if (!down) {
        this.keys.delete(e.code)
        return
      }
      this.keys.add(e.code)
      if (e.repeat) return
      this.game.audio.unlock()
      if (e.code === 'KeyF' || e.code === 'KeyV') {
        this.game.spectatorToggleFreeCam()
        return
      }
      if (e.code === 'Space' && this.game.spectator?.mode !== 'free') {
        this.game.spectatorToggleFreeCam()
        return
      }
      return
    }
    if (
      this.game.overlay ||
      this.isSpectating ||
      !/^(Key[WASDFRCEQGVT]|Arrow(Up|Down|Left|Right)|Digit[1-5]|Space|ShiftLeft|ShiftRight)$/.test(
        e.code
      )
    )
      return
    if (e.target instanceof HTMLButtonElement && e.code === 'Space' && !this.game.player?.piloting)
      return
    e.preventDefault()
    if (!down) {
      this.keys.delete(e.code)
      return
    }
    this.keys.add(e.code)
    if (e.repeat) return
    this.game.audio.unlock()
    if (!this.locked && this.canPointerLock()) this.capture()
    if (e.code === 'KeyF') {
      if (this.nade) {
        this.pendingThrow = { type: this.nade, lob: false }
        this.nade = null
      } else this.tap = true
    }
    if (e.code === 'KeyR') {
      if (this.gun === KNIFE_SLOT && !this.nade) {
        this.game.inspectKnife?.()
      } else {
        this.nade = null
        this.reload = true
      }
    }
    if (e.code === 'KeyT') {
      if (!this.nade) {
        if (this.gun === KNIFE_SLOT) this.game.inspectKnife?.()
        else this.game.inspectWeapon?.()
      }
    }
    if (e.code === 'KeyE') this.drive = true
    if (e.code === 'Space') {
      this.jump = true
      this.jumpBufferedUntil = performance.now() + 130
    }
    if (e.code === 'Digit1' || e.code === 'Digit2') {
      this.nade = null
      this.gun = Number(e.code.slice(-1)) - 1
      this.lastGun = this.gun
    }
    if ((e.code === 'KeyQ' && !this.game.player?.piloting) || e.code === 'KeyV') {
      this.equipKnife(true)
    }
    if (e.code === 'Digit3') this.equipNade('smoke')
    if (e.code === 'Digit4') this.equipNade('flash')
    if (e.code === 'Digit5') this.equipNade('frag')
    if (e.code === 'KeyG') this.quickThrow()
  }
  equipKnife(toggle = true) {
    this.nade = null
    if (toggle && this.gun === KNIFE_SLOT) {
      const me = this.game.practice ? this.game.player : this.game.predicted || this.game.player
      const fallback = me?.primaryLost ? 1 : this.lastGun === 1 ? 1 : 0
      this.gun = fallback
      this.focus = false
      return
    }
    if (this.gun === 0 || this.gun === 1) this.lastGun = this.gun
    this.gun = KNIFE_SLOT
    this.focus = false
    this.game.audio?.play?.('knife-draw', false)
  }
  equipNade(type) {
    const me = this.game.practice ? this.game.player : this.game.predicted || this.game.player
    if (!me?.hp || (me.nades?.[type] || 0) <= 0) return
    this.nade = this.nade === type ? null : type
    if (this.nade) this.focus = false
  }
  quickThrow() {
    const me = this.game.practice ? this.game.player : this.game.predicted || this.game.player
    if (!me?.hp) return
    if (this.nade && (me.nades?.[this.nade] || 0) > 0) {
      this.pendingThrow = { type: this.nade, lob: false }
      this.nade = null
      return
    }
    const pick = ['frag', 'flash', 'smoke'].find((t) => (me.nades?.[t] || 0) > 0)
    if (pick) {
      this.pendingThrow = { type: pick, lob: false }
      this.nade = null
    }
  }
  command(round, seq) {
    const key = (code) => Number(this.keys.has(code))
    this.yaw += (key('ArrowLeft') - key('ArrowRight')) * STEP * 1.9
    this.yaw = Math.atan2(Math.sin(this.yaw), Math.cos(this.yaw))
    this.pitch = clamp(this.pitch + (key('ArrowUp') - key('ArrowDown')) * STEP * 1.35, -1.36, 1.36)
    const me = this.game.practice ? this.game.player : this.game.predicted || this.game.player
    const activeBomb = this.game.practice ? this.game.match?.bomb : this.game.predictedBomb || this.game.match?.bomb
    const busyBomb = !!(me && activeBomb && (activeBomb.planterId === me.id || activeBomb.defuserId === me.id))
    if (busyBomb) {
      this.focus = false
      this.nade = null
      this.pendingThrow = null
      this.reload = false
    }
    if (this.nade && (!me?.hp || (me.nades?.[this.nade] || 0) <= 0)) this.nade = null
    const throwReq = this.pendingThrow
    const holdingNade = !!this.nade || !!throwReq
    const interactNow = this.interactHold || this.keys.has('KeyE')
    if (interactNow && this.nade) {
      // Holding E to plant/defuse stows any held grenade so the bomb kit takes immediate priority
      this.nade = null
    }
    const c = {
      seq,
      round,
      yaw: this.yaw,
      pitch: this.pitch,
      gun: this.gun,
      forward: clamp(this.forward + key('KeyW') - key('KeyS'), -1, 1),
      side: clamp(this.side + key('KeyD') - key('KeyA'), -1, 1),
      focus:
        holdingNade || busyBomb
          ? false
          : this.gun === KNIFE_SLOT
            ? !!(this.focus || this.altTap)
            : this.focus,
      crouch: this.crouchToggle || this.keys.has('KeyC'),
      jump: this.jump || (this.jumpBufferedUntil > performance.now()),
      fire: holdingNade || busyBomb ? false : this.fireDown || this.tap || !!key('KeyF'),
      reload: holdingNade || busyBomb ? false : this.reload,
      drive: this.drive,
      up: this.upHold || this.keys.has('Space'),
      down:
        this.downHold ||
        this.keys.has('KeyC') ||
        this.keys.has('KeyQ') ||
        this.keys.has('ShiftLeft') ||
        this.keys.has('ShiftRight'),
      interact: interactNow,
      throwNade: busyBomb ? null : throwReq?.type || null,
      lob: !!throwReq?.lob
    }
    this.tap = this.altTap = this.jump = this.reload = this.drive = false
    this.pendingThrow = null
    return c
  }
}
