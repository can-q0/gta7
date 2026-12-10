import './arena.css'
import {
  DEFAULT_PRIMARY,
  STEP,
  KNIVES,
  KNIFE_GUN_INDEX,
  KNIFE_SLOT,
  KNIFE_STATS,
  addFighter,
  configureSquads,
  arenaMap,
  canWalk,
  deployed,
  eyeHeight,
  advanceMatch,
  applyInput,
  forceStart,
  isKnifeUnlocked,
  knifeById,
  lookVector,
  newMatch,
  primaryUnlockState,
  sanitizeKnife,
  sanitizeUnlockedKnife,
  selectKnife,
  selectPrimary,
  unlockedKnives,
  heatAt,
  isAirborne,
  moveSpeedFactor,
  spreadAt,
  equipped,
  guns,
  startMatch,
  walk,
  wallDistance
} from '../../shared/arena.js'
import {
  DEFAULT_RULES,
  FINISHES,
  botLevelForRp,
  rankedRivalsFor,
  sanitizeCallsign,
  sanitizeRules,
  validateEmail,
  validatePassword,
  validateUsername,
  validateVerificationCode
} from '../../shared/ranking.js'
import { boatThrottle, isBreakwaterRaider } from '../../shared/breakwater.js'
import { alpineZoneAt, cableCarState } from '../../shared/alpine.js'
import { apcConvoyState, blackwaterZoneAt } from '../../shared/blackwater.js'
import { MapTelemetry, renderMapThumbnail } from './alpine-stats.js'
import { cloudOrigin, siteOrigin, validCode } from '../../shared/network.js'
import {
  getTelemetryDeviceId,
  initTelemetry,
  setTelemetryActivity,
  setTelemetryIdentity,
  setTelemetryPage,
  trackEvent
} from '../analytics-client.js'
import { icon } from '../icons.js'
import { ArenaView, colors, drawPlan } from './view.js'
import { ArenaControls } from './controls.js'
import { ArenaBots } from '../../shared/arena-bots.js'
import { ArenaAudio } from './audio.js'
import { classifyTension } from './tension-score.js'
import { SpectatorController } from '../../shared/spectator.js'
import { ClerkBridge } from './clerk-client.js'
import {
  clearAuthSession,
  hydrateLocalProfile,
  loadAuthSession,
  loadLocalProfile,
  mergeServerProfile,
  resetGuestProfile,
  saveAuthSession,
  saveLocalProfile
} from './profile.js'
import { validateCreatorSubmission } from '../../shared/creator-program.js'
import {
  DEFAULT_FREE_DAILY_MATCHES,
  computeDailyMatchAllowance,
  normalizePremiumSettings
} from '../../shared/premium.js'
import {
  byId,
  competitiveFillNote,
  hud,
  makeScreen,
  renderAccountModal,
  renderCreatorModal,
  renderHomeRules,
  renderHubPresence,
  renderPremiumModal,
  renderProfileCard,
  renderRewardsModal,
  renderRoster,
  roomHud,
  drawReport,
  roomList,
  loadoutHud,
  inspectMarketWeapon,
  showMapLoading,
  updateCreatorCalculator,
  updateLoadoutKnifePreview,
  updateSeasonCountdown
} from './screen.js'

const base =
  import.meta.env.VITE_ROOM_ORIGIN ||
  (location.origin === siteOrigin ? cloudOrigin : location.origin)
const arenaUrl = (value, map) => {
  const url = new URL(location.href)
  url.searchParams.set('arena', value)
  if (map) url.searchParams.set('map', map)
  return url
}
function parseCode(value) {
  const text = value.trim()
  try {
    return (new URL(text).searchParams.get('arena') || '').toUpperCase()
  } catch {
    return text.toUpperCase()
  }
}
function backToCity() {
  const url = new URL(location.href)
  url.searchParams.delete('arena')
  url.searchParams.delete('map')
  if (document.referrer) {
    const previous = new URL(document.referrer)
    if (
      previous.origin === url.origin &&
      previous.pathname === url.pathname &&
      previous.search === url.search &&
      history.length > 1
    ) {
      history.back()
      return
    }
  }
  location.assign(url)
}

class ArenaGame {
  constructor(root) {
    this.root = root
    this.auth = loadAuthSession()
    this.profile = loadLocalProfile()
    if (this.auth?.account) {
      this.profile = mergeServerProfile(this.profile, {
        key: this.auth.account.playerKey || this.profile.key,
        name: this.auth.account.username
      })
    }
    this.authTab = 'register'
    this.authPendingAction = null
    this.authBusy = false
    this.presence = null
    this.homeMode = 'competitive'
    this.hubTab = 'rooms'
    this.friendlyRules = { ...DEFAULT_RULES }
    this.queueMode = null
    this.queuedAt = 0
    this.soloTicket = null
    this.localSettlement = null
    this.lastQueueTick = 0

    this.selectedMap = arenaMap(new URL(location.href).searchParams.get('map')).id
    this.telemetry = new MapTelemetry()
    this.spectator = new SpectatorController()
    this.specSnapshot = null
    this.wasSpectating = false
    this.watchingMatch = false
    this.lastDoorRound = 0
    this.stepDist = 0
    this.lastStepPos = null
    this.qualityPref = 'high'
    try {
      const savedQ = localStorage.getItem('nightshift.arena.quality')
      if (['low', 'medium', 'high'].includes(savedQ)) this.qualityPref = savedQ
    } catch {}
    this.view = null
    this.showMap(this.selectedMap, { forMatch: false })
    this.audio = new ArenaAudio()
    this.root.addEventListener('pointerdown', (e) => {
      if (!e.target?.closest?.('[data-arena="sound"]')) this.audio.unlock()
    })
    this.controls = new ArenaControls(this)
    this.seq = this.time = this.accumulator = this.localTime = 0
    this.offset = null
    this.predictedBoat = null
    this.predictedHeli = null
    this.predictedBomb = null
    this.lastBombBeepAt = 0
    this.lastDetonatedRound = 0
    this.lastBombRound = 0
    this.lastBombState = null
    this.lastBombPlanter = null
    this.lastBombDefuser = null
    this.lastBombKeyStep = -1
    this.lastBombDefuseStep = -1
    this.lastInteract = false
    this.localShotCredits = 0
    this.localShotUntil = 0
    this.localThrowCredits = 0
    this.localThrowUntil = 0
    this.localNextShot = 0
    this.localTrigger = false
    this.marketTab = 'weapons'
    this.marketInspectKnife = null
    this.marketHoverKnife = null
    this.marketInspectKitKnife = false
    this.loadoutHoverKnife = null
    this.loadoutKnifeThumbDirty = false
    const flashEl = byId('flash')
    if (flashEl) flashEl.style.opacity = '0'
    const smokeEl = byId('smoke-veil')
    if (smokeEl) smokeEl.style.opacity = '0'
    this.lastFlashOpacity = '0'
    this.lastSmokeOpacity = '0'
    this.fpsFrames = 0
    this.fpsWindowStart = 0
    this.lastFpsText = ''
    this.lastFpsState = ''
    const fpsValEl = byId('fps-val')
    if (fpsValEl) fpsValEl.textContent = '--'
    const fpsEl = byId('fps')
    if (fpsEl) fpsEl.classList.remove('is-mid', 'is-low')
    this.lastReticleGap = -1
    this.lastHurtOpacity = ''
    this.lastCinOpacity = ''
    this.lastScoped = null
    this.lastHitHidden = null
    this.lastFeedbackHidden = null
    this.lastDmgHidden = null
    this.pending = []
    this.batch = []
    this.epoch = 0
    this.last = performance.now()
    this.lastHud = this.hitUntil = this.hurtUntil = 0
    this.overlay = ''
    this.receivedHits = []
    this.latestRooms = []
    this.nextList = 0
    byId('rooms').textContent =
      location.protocol === 'file:'
        ? 'Online rooms are available on the game server.'
        : 'Finding rooms…'
    byId('acct-name-form')?.addEventListener('submit', (e) => {
      e.preventDefault()
      this.submitAccountCallsign()
    })
    byId('creator-form')?.addEventListener('submit', (e) => {
      e.preventDefault()
      this.submitCreatorClip()
    })
    byId('creator-views-range')?.addEventListener('input', (e) => {
      updateCreatorCalculator(Number(e.target.value))
    })
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape') {
        const premModal = byId('premium-modal')
        if (premModal && !premModal.hidden) {
          e.preventDefault()
          premModal.hidden = true
          return
        }
        const creatorModal = byId('creator-modal')
        if (creatorModal && !creatorModal.hidden) {
          e.preventDefault()
          creatorModal.hidden = true
          return
        }
        const authModal = byId('auth-modal')
        if (authModal && !authModal.hidden) {
          e.preventDefault()
          this.closeAuthModal()
          return
        }
        const rewardsModal = byId('rewards-modal')
        if (rewardsModal && !rewardsModal.hidden) {
          e.preventDefault()
          rewardsModal.hidden = true
        }
      }
    })
    byId('live-level').addEventListener('change', (e) =>
      this.changeSquads({ t: 'botLevel', level: e.target.value })
    )
    const syncQuality = (level) => {
      if (!['low', 'medium', 'high'].includes(level)) return
      this.qualityPref = level
      try {
        localStorage.setItem('nightshift.arena.quality', level)
      } catch {}
      this.view?.setQuality(level)
      const qTop = byId('quality')
      const qPause = byId('pause-quality')
      if (qTop) qTop.value = level
      if (qPause) qPause.value = level
      setTelemetryIdentity({ quality: level })
      trackEvent('settings_change', { meta: { setting: 'quality', value: level } })
    }
    for (const qId of ['quality', 'pause-quality']) {
      const sel = byId(qId)
      if (sel) {
        sel.value = this.qualityPref
        sel.addEventListener('change', (e) => syncQuality(e.target.value))
      }
    }
    const sensInput = byId('pause-sens')
    const sensVal = byId('pause-sens-val')
    const syncSensUi = (val) => {
      if (sensInput) sensInput.value = String(val)
      if (sensVal) sensVal.textContent = `${Number(val).toFixed(2)}×`
    }
    syncSensUi(this.controls.sensitivity)
    if (sensInput) {
      sensInput.addEventListener('input', (e) => {
        const next = this.controls.setSensitivity(e.target.value)
        syncSensUi(next)
      })
      sensInput.addEventListener('change', (e) => {
        const next = this.controls.setSensitivity(e.target.value)
        syncSensUi(next)
        trackEvent('settings_change', { meta: { setting: 'sensitivity', value: next } })
      })
    }
    this.syncSound()
    renderHomeRules(this.friendlyRules)
    this.refreshProfileUi()
    this.refreshHubUi()

    const mktOverlay = byId('market-overlay')
    if (mktOverlay) {
      mktOverlay.addEventListener('pointerover', (e) => {
        if (!this.marketOpen) return
        const btn = e.target.closest('button[data-market-finish]')
        if (btn && btn !== this.lastMarketHoverBtn) {
          this.lastMarketHoverBtn = btn
          this.onMenuHover(btn)
        } else if (!btn && this.marketHoverFinish) {
          this.lastMarketHoverBtn = null
          this.onMenuHover(null)
        }
      })
      mktOverlay.addEventListener('pointerleave', () => {
        this.lastMarketHoverBtn = null
        if (this.marketHoverFinish) {
          this.marketHoverFinish = null
          this.refreshMarketInspector()
        }
      })
    }
    const finRow = byId('mkt-finish-row')
    if (finRow) {
      finRow.addEventListener('pointerleave', () => {
        this.lastMarketHoverBtn = null
        if (this.marketHoverFinish) {
          this.marketHoverFinish = null
          this.refreshMarketInspector()
        }
      })
    }
    const stage = byId('inspect-stage')
    if (stage) {
      let dragId = null,
        lastX = 0,
        lastY = 0
      stage.addEventListener('pointerdown', (e) => {
        if (!this.marketOpen) return
        dragId = e.pointerId
        lastX = e.clientX
        lastY = e.clientY
        stage.setPointerCapture(e.pointerId)
        stage.classList.add('is-dragging')
        this.view?.studio().setDragging(true)
      })
      stage.addEventListener('pointermove', (e) => {
        if (!this.marketOpen) {
          dragId = null
          stage.classList.remove('is-dragging')
          return
        }
        if (e.pointerId !== dragId) return
        const dx = e.clientX - lastX
        const dy = e.clientY - lastY
        lastX = e.clientX
        lastY = e.clientY
        this.view?.studio().nudgeDrag(dx, dy)
      })
      const endDrag = (e) => {
        if (e.pointerId !== dragId) return
        dragId = null
        stage.classList.remove('is-dragging')
        this.view?.marketStudio?.setDragging(false)
      }
      stage.addEventListener('pointerup', endDrag)
      stage.addEventListener('pointercancel', endDrag)
    }

    const lkStage = byId('loadout-knife-stage')
    if (lkStage) {
      let dragId = null,
        lastX = 0,
        lastY = 0
      lkStage.addEventListener('pointerdown', (e) => {
        if (byId('rewards-modal')?.hidden) return
        dragId = e.pointerId
        lastX = e.clientX
        lastY = e.clientY
        lkStage.setPointerCapture(e.pointerId)
        lkStage.classList.add('is-dragging')
        this.ensureView()?.studio().setDragging(true)
      })
      lkStage.addEventListener('pointermove', (e) => {
        if (byId('rewards-modal')?.hidden) {
          dragId = null
          lkStage.classList.remove('is-dragging')
          return
        }
        if (e.pointerId !== dragId) return
        const dx = e.clientX - lastX
        const dy = e.clientY - lastY
        lastX = e.clientX
        lastY = e.clientY
        this.view?.studio().nudgeDrag(dx, dy)
      })
      const endLkDrag = (e) => {
        if (e.pointerId !== dragId) return
        dragId = null
        lkStage.classList.remove('is-dragging')
        this.view?.marketStudio?.setDragging(false)
      }
      lkStage.addEventListener('pointerup', endLkDrag)
      lkStage.addEventListener('pointercancel', endLkDrag)
    }

    const knifeGrid = byId('knife-grid')
    if (knifeGrid) {
      knifeGrid.addEventListener('pointerover', (e) => {
        if (byId('rewards-modal')?.hidden) return
        const btn = e.target.closest('[data-preview-knife]')
        if (!btn) return
        const kid = sanitizeKnife(btn.dataset.previewKnife)
        if (kid !== this.loadoutHoverKnife) {
          this.loadoutHoverKnife = kid
          this.audio.play('market-hover')
          updateLoadoutKnifePreview(kid, this.profile.loadout.knife, this.profile)
        }
      })
      knifeGrid.addEventListener('pointerleave', () => {
        if (this.loadoutHoverKnife) {
          this.loadoutHoverKnife = null
          updateLoadoutKnifePreview(this.profile.loadout.knife, this.profile.loadout.knife, this.profile)
        }
      })
    }

    root.addEventListener('dblclick', (e) => {
      if (!this.match || !this.marketOpen) return
      const card = e.target.closest('.ar-gun-card[data-primary]')
      if (card && !card.disabled) {
        this.selectMarketPrimary(Number(card.dataset.primary), { close: true })
      }
    })
    root.addEventListener('click', (e) => {
      const mktTabBtn = e.target.closest('[data-market-tab]')
      if (mktTabBtn && this.match && this.marketOpen) {
        this.setMarketTab(mktTabBtn.dataset.marketTab)
        return
      }
      const knifeCycleBtn = e.target.closest('[data-knife-cycle]')
      if (knifeCycleBtn && this.match && this.marketOpen) {
        this.cycleMarketKnife(Number(knifeCycleBtn.dataset.knifeCycle))
        return
      }
      const knifeFilterBtn = e.target.closest('[data-knife-filter]')
      if (knifeFilterBtn && this.match && this.marketOpen) {
        this.marketKnifeFilter = knifeFilterBtn.dataset.knifeFilter || 'all'
        this.audio.unlock()
        this.audio.play('market-hover')
        this.refreshMarket()
        return
      }
      const inspectKnifeBtn = e.target.closest('[data-inspect-knife]')
      if (inspectKnifeBtn && this.match && this.marketOpen) {
        this.setMarketTab('knives')
        return
      }
      const mktKnifeBtn = e.target.closest('[data-market-knife]')
      if (mktKnifeBtn && this.match && this.marketOpen) {
        this.selectMarketKnife(mktKnifeBtn.dataset.marketKnife)
        return
      }
      const equipKnifeCta = e.target.closest('[data-equip-knife]')
      if (equipKnifeCta && !equipKnifeCta.disabled && this.match && this.marketOpen) {
        this.selectMarketKnife(equipKnifeCta.dataset.equipKnife)
        return
      }
      const equip = e.target.closest('[data-equip]')?.dataset.equip
      if (equip) {
        const [kind, id] = equip.split(':')
        this.equipReward(kind, id)
        return
      }
      const map = e.target.closest('button[data-map]')?.dataset.map
      if (map && !this.match && !this.busy) {
        this.selectedMap = arenaMap(map).id
        this.showMap(this.selectedMap)
        trackEvent('map_select', { map: this.selectedMap })
        const url = arenaUrl('1', this.selectedMap)
        history.replaceState(null, '', url)
        return
      }
      const choice = e.target.closest('[data-primary]')
      if (choice && !choice.disabled && this.match && this.marketOpen) {
        const closeOnEquip = choice.dataset.closeOnEquip === '1'
        this.selectMarketPrimary(Number(choice.dataset.primary), { close: closeOnEquip })
        return
      }
      const inspectBtn = e.target.closest('[data-inspect-gun]')
      if (inspectBtn && this.match && this.marketOpen) {
        this.marketInspectKitKnife = false
        this.marketHoverKnife = null
        this.marketInspectGun = Number(inspectBtn.dataset.inspectGun)
        this.audio.unlock()
        this.audio.play('market-hover')
        this.refreshMarketInspector()
        return
      }
      const finBtn = e.target.closest('[data-market-finish]')
      if (finBtn && this.match && this.marketOpen) {
        const finId = finBtn.dataset.marketFinish
        const finObj = FINISHES.find((f) => f.id === finId)
        this.audio.unlock()
        if (finObj && this.profile.peakRp >= finObj.minRp) {
          this.marketPreviewFinish = null
          this.marketHoverFinish = null
          this.marketThumbDirty = true
          this.audio.play('market-equip')
          this.equipReward('finish', finId)
        } else if (finObj) {
          this.marketPreviewFinish = this.marketPreviewFinish === finId ? null : finId
          this.audio.play('market-hover')
          this.refreshMarketInspector()
        }
        return
      }
      if (e.target.id === 'ar-market-overlay' && this.marketOpen) {
        this.setMarket(false, true)
        return
      }
      if (e.target.id === 'ar-auth-modal') {
        this.closeAuthModal()
        return
      }
      if (e.target.id === 'ar-rewards-modal') {
        byId('rewards-modal').hidden = true
        return
      }
      if (e.target.id === 'ar-creator-modal') {
        byId('creator-modal').hidden = true
        return
      }
      if (e.target.id === 'ar-premium-modal') {
        byId('premium-modal').hidden = true
        return
      }
      const presetBtn = e.target.closest('[data-creator-views]')
      if (presetBtn) {
        updateCreatorCalculator(Number(presetBtn.dataset.creatorViews))
        return
      }
      const squad = e.target.closest('[data-squad]')
      if (squad) {
        const { squad: t, value } = squad.dataset
        return this.changeSquads({
          t,
          team: Number(value),
          id: value,
          level: byId('bot-level').value
        })
      }
      const watchRoom = e.target.closest('[data-watch-room]')?.dataset.watchRoom
      const actionBtn = e.target.closest('[data-arena]')
      const action = actionBtn?.dataset.arena
      const room = e.target.closest('[data-room]')?.dataset.room
      if (watchRoom) this.watch(watchRoom)
      else if (room) this.join(room)
      else if (action) this.action(action, actionBtn)
    })
    root.addEventListener('change', (e) => {
      const ruleAttr = e.target.dataset?.rule
      if (!ruleAttr) return
      const [scope, key] = ruleAttr.split(':')
      const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value
      this.onRuleChange(scope, key, value)
    })
    byId('code').addEventListener('input', () => {
      const merged = this.mergedRoomList()
      if (merged.length) roomList(merged, byId('code').value)
    })
    byId('join-form').onsubmit = (e) => {
      e.preventDefault()
      const raw = byId('code').value.trim()
      if (!raw) {
        const firstOpen = this.latestRooms.find((r) => r.players < r.capacity)
        if (firstOpen) return this.join(firstOpen.code)
        this.notice('Enter a room code or click Find Match Now.')
        return
      }
      const q = raw.toLowerCase()
      const exact = this.latestRooms.find((r) => r.code.toLowerCase() === q)
      if (exact) return this.join(exact.code)
      const byFilter = this.latestRooms.find(
        (r) =>
          r.players < r.capacity &&
          `${r.code} ${arenaMap(r.map).id} ${arenaMap(r.map).name} ${r.state}`.toLowerCase().includes(q)
      )
      if (byFilter && !/^[a-z0-9]{4,8}$/i.test(raw) && !raw.includes('http')) {
        return this.join(byFilter.code)
      }
      this.join(raw)
    }
    addEventListener('resize', () => this.view?.resize())
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.audio.boatEngine(0)
        this.audio.heliRotor(0)
        this.audio.alpineAmbience({ active: false })
        this.audio.blackwaterAmbience({ active: false })
      }
    })
    addEventListener('pagehide', () => {
      this.audio.boatEngine(0)
      this.audio.heliRotor(0)
      this.audio.alpineAmbience({ active: false })
      this.audio.blackwaterAmbience({ active: false })
      this.socket?.close(1000, 'Page closed')
      this.hubSocket?.close(1000, 'Page closed')
    })
    this.verifyAuthSession()
    this.clerk = new ClerkBridge(base, {
      onSignedIn: (token, user) => this.syncClerkSession(token, user),
      onSignedOut: () => this.handleClerkSignedOut()
    })
    // Defer third-party Clerk SDK download until idle so initial page load & MatchHub connect stay instant.
    const scheduleClerk = () => this.clerk.init()
    if (typeof requestIdleCallback === 'function') {
      setTimeout(() => requestIdleCallback(scheduleClerk, { timeout: 1500 }), 700)
    } else {
      setTimeout(scheduleClerk, 800)
    }
    this.connectHub()
    initTelemetry({
      entryMode: 'arena',
      playerKey: this.profile.key,
      playerName: this.activeCallsign,
      quality: this.qualityPref
    })
    trackEvent('page_load', { map: this.selectedMap })
    trackEvent('arena_enter', { map: this.selectedMap })
    trackEvent('profile_ready', { map: this.selectedMap })
    const initParams = new URL(location.href).searchParams
    const verifyTok = initParams.get('verify')
    if (verifyTok) {
      const cleanUrl = new URL(location.href)
      cleanUrl.searchParams.delete('verify')
      try {
        history.replaceState(null, '', cleanUrl)
      } catch {}
      this.verifyEmailFromLink(verifyTok)
    }
    const polarCheckoutId = initParams.get('polar_checkout')
    if (polarCheckoutId) {
      const cleanUrl = new URL(location.href)
      cleanUrl.searchParams.delete('polar_checkout')
      try {
        history.replaceState(null, '', cleanUrl)
      } catch {}
      this.pendingPolarCheckoutId = polarCheckoutId
      this.confirmPolarCheckoutIfPending()
    }
    const code = initParams.get('arena')
    if (code && code !== '1') {
      byId('code').value = code
      if (initParams.get('watch') === '1') {
        this.watch(code)
      } else {
        this.notice('Sign in or join the room to play.')
      }
    }
    // Paint the interactive Home UI FIRST (~250ms), then yield past paint before WebGL2 & live 3D backdrop init!
    requestAnimationFrame(() => {
      setTimeout(() => {
        try {
          const view = this.ensureView()
          if (!view.sceneReady) {
            this.showMap(this.match?.map || this.selectedMap, {
              forMatch: !!this.match && this.match.phase !== 'lobby'
            })
          }
        } catch (error) {
          console.error(error)
          this.root.innerHTML =
            '<section class="ar-unavailable"><h2>Port Calder arena</h2><p>Enable WebGL 2 and hardware acceleration, then reload to play.</p><button class="ar-btn ar-secondary">Back to city</button></section>'
          this.root.querySelector('button').onclick = backToCity
          return
        }
        requestAnimationFrame((t) => this.frame(t))
      }, 0)
    })
  }
  ensureView() {
    if (this.view) return this.view
    this.view = new ArenaView(byId('world'), this.selectedMap, { deferMap: true })
    if (this.qualityPref && this.view.quality !== this.qualityPref) this.view.setQuality(this.qualityPref)
    this.view.setFinish(this.profile.loadout.finish)
    this.view.setKnife(this.profile.loadout.knife)
    return this.view
  }
  mergedRoomList() {
    const byCode = new Map()
    for (const r of this.latestRooms || []) byCode.set(r.code, r)
    for (const r of this.presence?.liveMatches || []) {
      if (!byCode.has(r.code)) byCode.set(r.code, r)
      else {
        const cur = byCode.get(r.code)
        byCode.set(r.code, { ...cur, mode: r.mode || cur.mode, state: r.state || cur.state })
      }
    }
    return [...byCode.values()]
  }
  get activeCallsign() {
    return this.auth?.account?.username || this.profile.name
  }
  refreshProfileUi() {
    setTelemetryIdentity({ playerKey: this.profile.key, playerName: this.activeCallsign })
    renderProfileCard(this.profile, this.auth?.account || null, this.premiumSystem || null)
    const fin = this.profile.loadout.finish
    const knife = sanitizeKnife(this.profile.loadout.knife)
    this.view?.setFinish(fin)
    this.view?.setKnife(knife)
    if (this.marketThumbsFinish && this.marketThumbsFinish !== fin) this.marketThumbDirty = true
    if (this.marketOpen) this.refreshMarket()
    if (!byId('rewards-modal').hidden) {
      renderRewardsModal(this.profile, this.presence, Date.now(), this.loadoutHoverKnife || knife)
      this.loadoutKnifeThumbDirty = true
    }
    if (!byId('auth-modal').hidden) {
      renderAccountModal(this.profile, this.auth?.account || null, {
        tab: this.authTab,
        prompt: this.authPromptText || '',
        allowGuestSkip: !!this.authPendingAction
      })
    }
    if (byId('premium-modal') && !byId('premium-modal').hidden) {
      renderPremiumModal(this.profile, this.auth?.account || null, {
        reason: this.premiumModalReason || 'browse',
        premiumSystem: this.premiumSystem || null,
        billing: this.billingConfig || null,
        busy: Boolean(this.billingBusy),
        message: this.billingMessage || '',
        isError: Boolean(this.billingMessageIsError)
      })
    }
  }
  applyPremiumState(premiumSystem = null, dailyMatches = null) {
    if (premiumSystem) {
      this.premiumSystem = normalizePremiumSettings(premiumSystem)
    }
    const sysEnabled = this.premiumSystem
      ? this.premiumSystem.enabled
      : this.profile.premiumSystemEnabled !== false
    const limit =
      this.premiumSystem?.dailyFreeMatchLimit ??
      dailyMatches?.limit ??
      this.profile.dailyMatches?.limit ??
      DEFAULT_FREE_DAILY_MATCHES
    const nextDaily =
      dailyMatches ||
      computeDailyMatchAllowance({
        isPremium: Boolean(this.profile.isPremium),
        isAdmin: Boolean(this.profile.isAdmin),
        premiumSystemEnabled: sysEnabled,
        dailyFreeMatchLimit: limit,
        usedToday: this.profile.dailyMatches?.used || 0
      })
    const changed =
      this.profile.premiumSystemEnabled !== sysEnabled ||
      this.profile.dailyMatches?.used !== nextDaily.used ||
      this.profile.dailyMatches?.limit !== nextDaily.limit ||
      this.profile.dailyMatches?.allowed !== nextDaily.allowed
    if (changed) {
      this.profile = hydrateLocalProfile({
        ...this.profile,
        premiumSystemEnabled: sysEnabled,
        dailyMatches: nextDaily
      })
      saveLocalProfile(this.profile)
      this.refreshProfileUi()
    }
  }
  openPremiumModal(reason = 'browse') {
    this.premiumModalReason = reason
    this.billingBusy = false
    this.billingMessage = ''
    this.billingMessageIsError = false
    if (byId('auth-modal')) byId('auth-modal').hidden = true
    if (byId('creator-modal')) byId('creator-modal').hidden = true
    if (byId('rewards-modal')) byId('rewards-modal').hidden = true
    renderPremiumModal(this.profile, this.auth?.account || null, {
      reason,
      premiumSystem: this.premiumSystem || null,
      billing: this.billingConfig || null
    })
    const modal = byId('premium-modal')
    if (modal) modal.hidden = false
    const dm = this.profile.dailyMatches || {}
    trackEvent('premium_page_view', {
      meta: { reason, used: dm.used || 0, limit: dm.limit || DEFAULT_FREE_DAILY_MATCHES, isPremium: !!this.profile.isPremium }
    })
    trackEvent('premium_offer_impression', { meta: { reason } })
  }
  async startPolarCheckout() {
    if (this.billingBusy) return
    if (location.protocol === 'file:') {
      this.billingMessage = 'Checkout requires the online game server.'
      this.billingMessageIsError = true
      this.refreshProfileUi()
      return
    }
    if (!this.auth?.token) {
      if (byId('premium-modal')) byId('premium-modal').hidden = true
      this.openAuthModal(
        'register',
        'Sign in or create an account to activate Nightshift Arena Premium ($4.99/mo) across all your devices.',
        () => {
          this.openPremiumModal(this.premiumModalReason || 'browse')
          this.startPolarCheckout()
        }
      )
      return
    }
    this.billingBusy = true
    this.billingMessage = 'Creating secure Polar.sh checkout…'
    this.billingMessageIsError = false
    this.refreshProfileUi()
    trackEvent('checkout_started', { meta: { provider: 'polar' } })
    try {
      const res = await fetch(base + '/api/hub/billing/checkout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + this.auth.token
        },
        body: JSON.stringify({})
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.ok || !data.url) {
        if (data?.code === 'auth-required') {
          this.billingBusy = false
          this.openAuthModal('login', data.error || 'Sign in to continue to checkout.', () =>
            this.startPolarCheckout()
          )
          return
        }
        this.billingBusy = false
        this.billingMessage = data.error || 'Could not start Polar checkout. Try again in a moment.'
        this.billingMessageIsError = true
        this.refreshProfileUi()
        return
      }
      location.assign(data.url)
    } catch {
      this.billingBusy = false
      this.billingMessage = 'Network error reaching billing server.'
      this.billingMessageIsError = true
      this.refreshProfileUi()
    }
  }
  async openPolarPortal() {
    if (this.billingBusy || !this.auth?.token || location.protocol === 'file:') return
    this.billingBusy = true
    this.billingMessage = 'Opening Polar customer portal…'
    this.billingMessageIsError = false
    this.refreshProfileUi()
    try {
      const res = await fetch(base + '/api/hub/billing/portal', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + this.auth.token
        },
        body: JSON.stringify({})
      })
      const data = await res.json().catch(() => ({}))
      this.billingBusy = false
      if (!res.ok || !data.ok || !data.url) {
        this.billingMessage = data.error || 'Subscription portal is unavailable for this account.'
        this.billingMessageIsError = true
        this.refreshProfileUi()
        return
      }
      window.open(data.url, '_blank', 'noopener,noreferrer')
      this.billingMessage = 'Opened Polar billing portal in a new tab.'
      this.billingMessageIsError = false
      this.refreshProfileUi()
    } catch {
      this.billingBusy = false
      this.billingMessage = 'Could not reach Polar billing portal.'
      this.billingMessageIsError = true
      this.refreshProfileUi()
    }
  }
  async confirmPolarCheckoutIfPending() {
    const checkoutId = this.pendingPolarCheckoutId
    if (!checkoutId || !this.auth?.token || this.confirmingPolarCheckout || location.protocol === 'file:') return
    this.confirmingPolarCheckout = true
    this.notice('Confirming your Premium subscription…')
    try {
      const res = await fetch(base + '/api/hub/billing/confirm', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + this.auth.token
        },
        body: JSON.stringify({ checkoutId })
      })
      const data = await res.json().catch(() => ({}))
      if (data?.profile) {
        this.profile = mergeServerProfile(this.profile, data.profile)
        this.refreshProfileUi()
      }
      if (res.ok && data?.activated) {
        this.pendingPolarCheckoutId = null
        this.notice('◆ Welcome to Premium! Unlimited daily matches & Karambit · Solar Fade are now unlocked.')
        this.openPremiumModal('browse')
        this.billingMessage = '◆ Payment confirmed! Your Premium membership is active.'
        this.billingMessageIsError = false
        this.refreshProfileUi()
      } else if (res.ok && data?.checkoutStatus === 'open') {
        this.pendingPolarCheckoutId = null
      } else {
        this.pendingPolarCheckoutId = null
        if (data?.error) this.notice(data.error)
      }
    } catch {
      /* keep pending for retry if transient */
    } finally {
      this.confirmingPolarCheckout = false
    }
  }
  async enterOnlineMatch(mode, matchRef = '') {
    if (location.protocol === 'file:') return { ok: true }
    const dm = this.profile.dailyMatches
    if (dm && dm.enforced && !dm.allowed) {
      this.openPremiumModal('limit')
      return { ok: false, blocked: true }
    }
    try {
      const headers = { 'Content-Type': 'application/json' }
      if (this.auth?.token) headers.Authorization = 'Bearer ' + this.auth.token
      const res = await fetch(base + '/api/hub/match/enter', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          key: this.profile.key,
          mode,
          matchRef
        }),
        signal: AbortSignal.timeout(6000)
      })
      const data = await res.json().catch(() => ({}))
      if (data?.profile) {
        this.profile = mergeServerProfile(this.profile, data.profile)
        if (data.premiumSystem) this.premiumSystem = normalizePremiumSettings(data.premiumSystem)
        this.refreshProfileUi()
      } else if (data?.dailyMatches || data?.premiumSystem) {
        this.applyPremiumState(data.premiumSystem || null, data.dailyMatches || null)
      }
      if (res.status === 403 && data?.code === 'daily-limit-reached') {
        this.openPremiumModal('limit')
        return { ok: false, blocked: true }
      }
      return { ok: true }
    } catch {
      return { ok: true }
    }
  }
  refreshHubUi() {
    renderHubPresence(this.presence, this.profile)
    this.updateQueueUi()
    if (!this.match) {
      const merged = this.mergedRoomList()
      const sig = JSON.stringify(merged)
      if (sig !== this.listSignature && merged.length) {
        this.listSignature = sig
        roomList(merged, byId('code')?.value || '')
      }
    }
  }
  setModeTab(mode) {
    if (this.homeMode !== mode) trackEvent('mode_select', { map: this.selectedMap, mode })
    this.homeMode = mode
    const tabs = [
      ['competitive', 'tab-comp', 'panel-comp'],
      ['rivals', 'tab-rivals', 'panel-rivals'],
      ['friendly', 'tab-friendly', 'panel-friendly']
    ]
    for (const [m, tabId, panelId] of tabs) {
      const on = mode === m
      const tab = byId(tabId)
      const panel = byId(panelId)
      if (tab) {
        tab.classList.toggle('is-active', on)
        tab.setAttribute('aria-selected', String(on))
      }
      if (panel) panel.hidden = !on
    }
    this.notice('')
  }
  setHubTab(tab) {
    this.hubTab = tab
    const tiers = byId('home-tiers')
    if (tiers) tiers.hidden = tab === 'online'
    for (const key of ['ranks', 'online']) {
      const pane = byId('hub-' + key)
      if (pane) pane.hidden = key !== tab
      const btn = this.root.querySelector(`[data-arena="hub-${key}"]`)
      if (btn) btn.classList.toggle('is-active', key === tab)
    }
  }
  onRuleChange(scope, key, rawValue) {
    const val =
      key === 'friendlyFire'
        ? Boolean(rawValue)
        : ['winScore', 'roundSec', 'maxHp'].includes(key)
          ? Number(rawValue)
          : rawValue
    if (scope === 'home') {
      this.friendlyRules = sanitizeRules({ ...this.friendlyRules, [key]: val }, false)
    } else if (scope === 'room') {
      const next = sanitizeRules({ ...(this.match?.rules || {}), [key]: val }, false)
      this.changeSquads({ t: 'rules', rules: next })
    }
  }
  connectHub() {
    if (location.protocol === 'file:') return
    clearTimeout(this.hubRetry)
    const url = new URL('/api/hub/socket', base)
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    if (this.auth?.token) url.searchParams.set('token', this.auth.token)
    url.searchParams.set('key', this.profile.key)
    url.searchParams.set('name', this.activeCallsign)
    const did = getTelemetryDeviceId()
    if (did) url.searchParams.set('did', did)
    let ws
    try {
      ws = new WebSocket(url)
    } catch {
      return
    }
    this.hubSocket = ws
    ws.onmessage = (e) => {
      if (ws !== this.hubSocket) return
      let m
      try {
        m = JSON.parse(e.data)
      } catch {
        return
      }
      if (m.t === 'presence') {
        this.presence = m
        if (m.premiumSystem) {
          this.premiumSystem = normalizePremiumSettings(m.premiumSystem)
        }
        if (m.billing) {
          this.billingConfig = m.billing
        }
        if (m.account && this.auth?.token) {
          this.auth = { token: this.auth.token, account: m.account }
          saveAuthSession(this.auth.token, m.account)
        }
        if (m.profile) {
          this.profile = mergeServerProfile(this.profile, m.profile, m.history, m.seasonResults)
          this.refreshProfileUi()
        } else if (m.premiumSystem) {
          this.applyPremiumState(m.premiumSystem, null)
        }
        this.refreshHubUi()
      } else if (m.t === 'queued') {
        this.queueMode = m.mode
        this.queuedAt = performance.now()
        this.updateQueueUi()
      } else if (m.t === 'cancelled') {
        this.queueMode = null
        this.queuedAt = 0
        this.updateQueueUi()
      } else if (m.t === 'queue-error') {
        this.queueMode = null
        this.queuedAt = 0
        this.updateQueueUi()
        if (m.code === 'email-unverified') {
          this.openAuthModal(
            'account',
            'Verify your email address to enter Competitive Ranked and qualify for monthly Top 10 cash prizes.',
            () => this.startQueue('competitive')
          )
        } else if (m.code === 'daily-limit-reached') {
          this.applyPremiumState(m.premiumSystem || null, m.dailyMatches || null)
          this.openPremiumModal('limit')
        } else if (m.error) {
          this.notice(m.error)
        }
      } else if (m.t === 'pong' && this.pingSentAt) {
        const rtt = Math.max(1, Math.round(performance.now() - this.pingSentAt))
        const jitter = this.lastRttMs ? Math.abs(rtt - this.lastRttMs) : 0
        this.lastRttMs = rtt
        this.pingSentAt = 0
        trackEvent('net_latency', {
          map: this.match?.map || this.selectedMap,
          value: rtt,
          meta: { jitter }
        })
      } else if (m.t === 'matched' && validCode(m.code)) {
        const waitSec = this.queuedAt ? Math.max(0, Math.round((performance.now() - this.queuedAt) / 1000)) : 0
        trackEvent('match_found', {
          map: this.selectedMap,
          mode: m.mode || this.queueMode || 'competitive',
          value: waitSec,
          meta: { code: m.code }
        })
        this.queueMode = null
        this.queuedAt = 0
        this.updateQueueUi()
        this.notice(
          m.mode === 'competitive'
            ? 'Competitive match found! Connecting…'
            : 'Friendly match found! Connecting…'
        )
        this.connect(m.code)
      }
    }
    ws.onclose = () => {
      if (ws !== this.hubSocket) return
      this.hubSocket = null
      if (this.hubConnectedOnce) trackEvent('ws_disconnect', { meta: { target: 'hub' } })
      if (this.queueMode) {
        this.queueMode = null
        this.updateQueueUi()
        setTelemetryActivity('menu')
      }
      this.hubRetry = setTimeout(() => {
        if (this.hubConnectedOnce) trackEvent('ws_reconnect', { meta: { target: 'hub' } })
        this.connectHub()
      }, 4000)
    }
    ws.onopen = () => {
      if (ws !== this.hubSocket) return
      this.hubConnectedOnce = true
      this.pingSentAt = performance.now()
      this.sendHub({ t: 'ping' })
    }
  }
  sendHub(msg) {
    if (this.hubSocket?.readyState === WebSocket.OPEN) {
      this.hubSocket.send(JSON.stringify(msg))
      return true
    }
    return false
  }
  updateQueueUi() {
    const searching = !!this.queueMode
    byId('comp-idle').hidden = searching
    byId('queue-box').hidden = !searching
    if (!searching) return
    if (this.homeMode !== 'competitive') this.setModeTab('competitive')
    const elapsed = Math.max(0, Math.floor((performance.now() - this.queuedAt) / 1000))
    const mm = Math.floor(elapsed / 60),
      ss = String(elapsed % 60).padStart(2, '0')
    byId('queue-timer').textContent = `${mm}:${ss}`
    const isComp = this.queueMode === 'competitive'
    byId('queue-title').textContent = isComp
      ? 'Finding competitive match…'
      : 'Finding random friendly match…'
    const band = 350 + Math.floor(elapsed / 2) * 180
    const qCount = this.presence?.inQueue?.[this.queueMode] ?? 1
    const activeUsers = Math.max(1, this.presence?.activeUsers ?? 1)
    const activePlayers = this.presence?.activePlayers ?? 0
    byId('queue-meta').textContent = isComp
      ? `${qCount} in ranked queue · ${activeUsers} active users · ${activePlayers} active players · Rank window ±${band} RP`
      : `${qCount} in friendly queue · ${activeUsers} active users · Looking for open friendly lobby`
  }
  startQueue(mode, allowGuest = false) {
    if (this.busy) return
    if (location.protocol === 'file:') {
      this.notice(
        mode === 'competitive'
          ? 'Competitive ranked matches require the online game server. Try Rivals · Unranked for offline play.'
          : 'Offline build: online matchmaking requires npm run dev or the hosted game.'
      )
      return
    }
    if (mode === 'competitive' && !this.auth?.token && !allowGuest) {
      this.openAuthModal(
        'register',
        'Create a free account and verify your email to compete in Competitive Ranked and monthly Top 10 cash prizes.',
        () => this.startQueue('competitive', true)
      )
      return
    }
    if (mode === 'competitive' && this.auth?.account && !this.auth.account.emailVerified) {
      this.openAuthModal(
        'account',
        'Confirm your email address to unlock Competitive Ranked matchmaking and monthly Top 10 cash prizes.',
        () => this.startQueue('competitive')
      )
      return
    }
    if (this.profile.dailyMatches?.enforced && !this.profile.dailyMatches?.allowed) {
      this.openPremiumModal('limit')
      return
    }
    if (!this.sendHub({ t: 'queue', mode, map: this.selectedMap })) {
      this.connectHub()
      this.notice(
        mode === 'competitive'
          ? 'Connecting to matchmaker… Try again in a moment, or warm up in Rivals · Unranked.'
          : 'Connecting to matchmaker… Try again in a moment.'
      )
      return
    }
    this.queueMode = mode
    this.queuedAt = performance.now()
    setTelemetryActivity('queue')
    trackEvent('queue_start', { map: this.selectedMap, mode })
    if (mode === 'competitive') this.setModeTab('competitive')
    this.notice('')
    this.updateQueueUi()
  }
  cancelQueue() {
    if (this.queueMode) {
      const waitSec = this.queuedAt ? Math.max(0, Math.round((performance.now() - this.queuedAt) / 1000)) : 0
      trackEvent('queue_cancel', { map: this.selectedMap, mode: this.queueMode, value: waitSec })
      setTelemetryActivity('menu')
    }
    this.queueMode = null
    this.queuedAt = 0
    this.sendHub({ t: 'cancel' })
    this.updateQueueUi()
  }
  async openAuthModal(tab = 'register', prompt = '', pendingAction = null) {
    trackEvent('modal_open', { meta: { modal: 'auth', tab } })
    if (tab === 'register' && !this.auth?.account) trackEvent('registration_started')
    this.authTab = tab === 'login' ? 'login' : 'register'
    this.authPromptText = prompt || ''
    this.authPendingAction = pendingAction
    byId('rewards-modal').hidden = true
    byId('creator-modal').hidden = true
    if (!this.auth?.account) {
      const clerkReady = this.clerk?.ready || (await this.clerk?.waitReady?.(5000))
      if (clerkReady) {
        const opened = this.authTab === 'login' ? this.clerk.openSignIn() : this.clerk.openSignUp()
        if (opened) return
      }
    }
    renderAccountModal(this.profile, this.auth?.account || null, {
      tab: this.authTab,
      prompt: this.authPromptText,
      allowGuestSkip: !!pendingAction,
      error: !this.auth?.account ? this.clerk?.lastError || '' : ''
    })
    byId('auth-modal').hidden = false
    if (this.auth?.account) {
      byId('acct-name')?.focus()
    }
  }
  async syncClerkSession(clerkToken, clerkUser = null) {
    if (!clerkToken || location.protocol === 'file:') return
    try {
      const res = await fetch(base + '/api/hub/auth/clerk-sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + clerkToken
        },
        body: JSON.stringify({
          guestKey: this.profile.key,
          hint: {
            username: clerkUser?.username || '',
            firstName: clerkUser?.firstName || '',
            email: clerkUser?.primaryEmailAddress?.emailAddress || ''
          }
        })
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.ok) {
        this.notice(data.error || 'Could not sync Clerk account.')
        return
      }
      this.applyAuthSuccess(data)
    } catch {
      this.notice('Network error syncing Clerk account.')
    }
  }
  handleClerkSignedOut() {
    if (this.auth?.account?.authProvider === 'clerk') {
      this.signOutAccount({ skipClerk: true })
    }
  }
  async submitAccountCallsign() {
    if (this.authBusy || !this.auth?.token) return
    const raw = byId('acct-name')?.value || ''
    const uCheck = validateUsername(raw)
    if (!uCheck.ok) return this.setAuthError('acct-msg', uCheck.error)
    this.authBusy = true
    const btn = byId('acct-name-btn')
    if (btn) btn.disabled = true
    try {
      const res = await fetch(base + '/api/hub/auth/update', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + this.auth.token
        },
        body: JSON.stringify({ username: uCheck.username })
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.ok) {
        this.setAuthError('acct-msg', data.error || 'Could not update callsign.')
        return
      }
      this.auth = { token: this.auth.token, account: data.account }
      saveAuthSession(this.auth.token, data.account)
      if (data.profile) this.profile = mergeServerProfile(this.profile, data.profile)
      this.refreshProfileUi()
      this.refreshHubUi()
      if (this.pendingAfterCallsign || this.onboardingCallsign) {
        const next = this.pendingAfterCallsign
        this.pendingAfterCallsign = null
        this.onboardingCallsign = false
        this.closeAuthModal()
        this.notice(`Callsign set to ${data.account.username}.`)
        if (typeof next === 'function') next()
        return
      }
      this.setAuthError('acct-msg', `Callsign updated to ${data.account.username}.`, true)
    } catch {
      this.setAuthError('acct-msg', 'Network error updating callsign.')
    } finally {
      this.authBusy = false
      if (btn) btn.disabled = false
    }
  }
  async openCreatorModal() {
    trackEvent('modal_open', { meta: { modal: 'creator_program' } })
    byId('auth-modal').hidden = true
    byId('rewards-modal').hidden = true
    this.setAuthError('creator-msg', '')
    updateCreatorCalculator(Number(byId('creator-views-range')?.value || 100000))
    renderCreatorModal(this.auth?.account || null, this.creatorData || null)
    byId('creator-modal').hidden = false
    if (this.auth?.token && location.protocol !== 'file:') {
      try {
        const res = await fetch(base + '/api/hub/creator/submissions', {
          headers: { Authorization: 'Bearer ' + this.auth.token },
          cache: 'no-store'
        })
        if (res.ok) {
          this.creatorData = await res.json()
          renderCreatorModal(this.auth?.account || null, this.creatorData)
        }
      } catch {}
    }
  }
  async submitCreatorClip() {
    if (this.creatorBusy) return
    if (!this.auth?.token) {
      this.openAuthModal('register', 'Sign in to submit clips and track your real-money payouts.', () =>
        this.openCreatorModal()
      )
      return
    }
    const payload = {
      platform: byId('creator-platform')?.value || 'tiktok',
      format: byId('creator-format')?.value || 'clip',
      url: byId('creator-url')?.value || '',
      views: byId('creator-views')?.value || '',
      payoutContact: byId('creator-contact')?.value || ''
    }
    const check = validateCreatorSubmission(payload)
    if (!check.ok) return this.setAuthError('creator-msg', check.error)
    this.creatorBusy = true
    const btn = byId('creator-submit-btn')
    if (btn) btn.disabled = true
    this.setAuthError('creator-msg', '')
    try {
      const res = await fetch(base + '/api/hub/creator/submit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + this.auth.token
        },
        body: JSON.stringify(payload)
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.ok) {
        this.setAuthError('creator-msg', data.error || 'Could not submit clip.')
        return
      }
      this.creatorData = { ok: true, authenticated: true, submissions: data.submissions, summary: data.summary }
      if (byId('creator-url')) byId('creator-url').value = ''
      renderCreatorModal(this.auth.account, this.creatorData)
      this.setAuthError(
        'creator-msg',
        `Submitted! Estimated ${data.submission?.views?.toLocaleString('en-US') || check.views.toLocaleString('en-US')} views added to your real-money payout batch.`,
        true
      )
    } catch {
      this.setAuthError('creator-msg', 'Network error while submitting. Try again.')
    } finally {
      this.creatorBusy = false
      if (btn) btn.disabled = false
    }
  }
  async copyCreatorPlayLink() {
    const link = 'https://nightshift-after-hours.hotel-atlas-can.workers.dev/?arena=1'
    const btn = byId('copy-play-link')
    try {
      await navigator.clipboard.writeText(link)
      if (btn) {
        btn.textContent = 'Copied!'
        setTimeout(() => {
          btn.textContent = 'Copy Play Link'
        }, 1800)
      }
    } catch {
      this.setAuthError('creator-msg', `Play link: ${link}`, true)
    }
  }
  closeAuthModal() {
    if (!byId('auth-modal')?.hidden) {
      trackEvent('modal_dismiss', { meta: { modal: 'auth' } })
      if (this.authTab === 'register' && !this.auth?.account) trackEvent('registration_abandoned')
    }
    byId('auth-modal').hidden = true
    this.authPromptText = ''
    this.authPendingAction = null
    this.onboardingCallsign = false
    const pendingCallsign = this.pendingAfterCallsign
    this.pendingAfterCallsign = null
    if (typeof pendingCallsign === 'function') pendingCallsign()
  }
  setAuthError(elId, message, isOk = false) {
    const el = byId(elId)
    if (!el) return
    el.hidden = !message
    el.textContent = message || ''
    el.classList.toggle('is-error', !isOk)
    el.classList.toggle('is-ok', isOk)
  }
  async verifyAuthSession() {
    if (location.protocol === 'file:' || !this.auth?.token) return
    try {
      const res = await fetch(base + '/api/hub/auth/me', {
        headers: { Authorization: 'Bearer ' + this.auth.token },
        cache: 'no-store'
      })
      if (!res.ok) return
      const data = await res.json()
      if (data.premiumSystem) {
        this.premiumSystem = normalizePremiumSettings(data.premiumSystem)
      }
      if (data.billing) {
        this.billingConfig = data.billing
      }
      if (data.authenticated && data.account && data.profile) {
        this.auth = { token: this.auth.token, account: data.account }
        saveAuthSession(this.auth.token, data.account)
        this.profile = mergeServerProfile(this.profile, data.profile, data.history, data.seasonResults)
        this.refreshProfileUi()
        this.refreshHubUi()
        this.confirmPolarCheckoutIfPending()
      } else {
        this.auth = null
        clearAuthSession()
        this.refreshProfileUi()
      }
    } catch {}
  }
  async submitRegister() {
    if (this.authBusy) return
    if (location.protocol === 'file:') {
      this.setAuthError('auth-error', 'Accounts require the online game server.')
      return
    }
    const username = byId('reg-user')?.value || ''
    const email = byId('reg-email')?.value || ''
    const password = byId('reg-pass')?.value || ''
    const confirm = byId('reg-pass2')?.value || ''
    const uCheck = validateUsername(username)
    if (!uCheck.ok) return this.setAuthError('auth-error', uCheck.error)
    const eCheck = validateEmail(email, { required: true })
    if (!eCheck.ok) return this.setAuthError('auth-error', eCheck.error)
    const pCheck = validatePassword(password)
    if (!pCheck.ok) return this.setAuthError('auth-error', pCheck.error)
    if (password !== confirm) return this.setAuthError('auth-error', 'Passwords do not match.')

    this.authBusy = true
    const btn = byId('reg-submit')
    if (btn) btn.disabled = true
    this.setAuthError('auth-error', '')
    try {
      const res = await fetch(base + '/api/hub/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: uCheck.username,
          email: eCheck.email,
          password,
          guestKey: this.profile.key
        })
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.ok) {
        this.setAuthError('auth-error', data.error || 'Could not create account.')
        return
      }
      this.applyAuthSuccess(data)
    } catch {
      this.setAuthError('auth-error', 'Network error while creating account. Try again.')
    } finally {
      this.authBusy = false
      if (btn) btn.disabled = false
    }
  }
  async submitLogin() {
    if (this.authBusy) return
    if (location.protocol === 'file:') {
      this.setAuthError('login-error', 'Signing in requires the online game server.')
      return
    }
    const username = (byId('login-user')?.value || '').trim()
    const password = byId('login-pass')?.value || ''
    if (!username || !password) {
      return this.setAuthError('login-error', 'Enter your username and password.')
    }
    this.authBusy = true
    const btn = byId('login-submit')
    if (btn) btn.disabled = true
    this.setAuthError('login-error', '')
    try {
      const res = await fetch(base + '/api/hub/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.ok) {
        this.setAuthError('login-error', data.error || 'Invalid username or password.')
        return
      }
      this.applyAuthSuccess(data)
    } catch {
      this.setAuthError('login-error', 'Network error while signing in. Try again.')
    } finally {
      this.authBusy = false
      if (btn) btn.disabled = false
    }
  }
  applyAuthSuccess(data, { keepOpenForVerify = false } = {}) {
    const pending = this.authPendingAction
    this.auth = { token: data.token, account: data.account }
    saveAuthSession(data.token, data.account)
    this.profile = mergeServerProfile(this.profile, data.profile, data.history, data.seasonResults)
    for (const id of ['reg-user', 'reg-email', 'reg-pass', 'reg-pass2', 'login-user', 'login-pass', 'verify-code']) {
      const input = byId(id)
      if (input) input.value = ''
    }
    if (this.hubSocket) {
      const old = this.hubSocket
      this.hubSocket = null
      try {
        old.close(1000, 'Authenticated')
      } catch {}
    }
    this.connectHub()
    this.confirmPolarCheckoutIfPending()
    const needsVerify = !data.account?.emailVerified && (keepOpenForVerify || !!data.verification)
    if (needsVerify) {
      this.refreshProfileUi()
      this.refreshHubUi()
      renderAccountModal(this.profile, this.auth.account, {
        tab: 'account',
        prompt: this.authPromptText || ''
      })
      byId('auth-modal').hidden = false
      const v = data.verification
      if (v?.sent) {
        this.setAuthError(
          'acct-msg',
          `Confirmation email sent to ${data.account.email}. Enter the 6-digit code or click the link in your inbox.`,
          true
        )
      } else if (v && !v.configured) {
        this.setAuthError(
          'acct-msg',
          'Account created! Email sending needs RESEND_API_KEY configured on the Cloudflare Worker to deliver codes.',
          false
        )
      } else if (v?.error) {
        this.setAuthError('acct-msg', v.error, false)
      }
      byId('verify-code')?.focus()
      return
    }
    if (data.isNew && data.account?.authProvider === 'clerk') {
      this.refreshProfileUi()
      this.refreshHubUi()
      this.onboardingCallsign = true
      this.pendingAfterCallsign = typeof pending === 'function' ? pending : null
      this.authPendingAction = null
      renderAccountModal(this.profile, this.auth.account, {
        tab: 'account',
        prompt: 'Account created! Your RP and stats were kept — confirm or customize your Arena nick below.'
      })
      byId('auth-modal').hidden = false
      const nameEl = byId('acct-name')
      if (nameEl) {
        nameEl.focus()
        nameEl.select()
      }
      this.notice(`Welcome, ${data.account.username}! You can keep or change your callsign.`)
      return
    }
    this.closeAuthModal()
    this.refreshProfileUi()
    this.refreshHubUi()
    this.notice(`Signed in as ${data.account.username}.`)
    if (typeof pending === 'function') pending()
  }
  async submitVerifyCode() {
    if (this.authBusy || !this.auth?.token) return
    const raw = byId('verify-code')?.value || ''
    const cCheck = validateVerificationCode(raw)
    if (!cCheck.ok) return this.setAuthError('acct-msg', cCheck.error)
    this.authBusy = true
    const btn = byId('verify-btn')
    if (btn) btn.disabled = true
    try {
      const res = await fetch(base + '/api/hub/auth/verify-code', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + this.auth.token
        },
        body: JSON.stringify({ code: cCheck.code })
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.ok) {
        this.setAuthError('acct-msg', data.error || 'Could not verify code.')
        return
      }
      const pending = this.authPendingAction
      this.auth = { token: this.auth.token, account: data.account }
      saveAuthSession(this.auth.token, data.account)
      if (data.profile) {
        this.profile = mergeServerProfile(this.profile, data.profile, data.history, data.seasonResults)
      }
      if (byId('verify-code')) byId('verify-code').value = ''
      this.closeAuthModal()
      this.refreshProfileUi()
      this.refreshHubUi()
      this.notice('Email confirmed! Competitive Ranked & monthly cash prizes unlocked.')
      if (typeof pending === 'function') pending()
    } catch {
      this.setAuthError('acct-msg', 'Network error verifying code. Try again.')
    } finally {
      this.authBusy = false
      if (btn) btn.disabled = false
    }
  }
  async verifyEmailFromLink(linkToken) {
    if (location.protocol === 'file:') return
    this.notice('Confirming your email…')
    try {
      const res = await fetch(base + '/api/hub/auth/verify-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: linkToken })
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.ok) {
        this.notice(data.error || 'Verification link expired or invalid.')
        return
      }
      this.auth = { token: data.token, account: data.account }
      saveAuthSession(data.token, data.account)
      if (data.profile) {
        this.profile = mergeServerProfile(this.profile, data.profile, data.history, data.seasonResults)
      }
      this.closeAuthModal()
      this.refreshProfileUi()
      this.refreshHubUi()
      this.notice(`Email confirmed for ${data.account.username}! Competitive Ranked unlocked.`)
      if (this.hubSocket) {
        const old = this.hubSocket
        this.hubSocket = null
        try {
          old.close(1000, 'Verified')
        } catch {}
      }
      this.connectHub()
    } catch {
      this.notice('Could not verify email link right now. Try entering the 6-digit code.')
    }
  }
  async resendVerificationEmail() {
    if (this.authBusy || !this.auth?.token) return
    this.authBusy = true
    const btn = byId('resend-btn')
    if (btn) btn.disabled = true
    try {
      const res = await fetch(base + '/api/hub/auth/resend', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + this.auth.token
        },
        body: JSON.stringify({})
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.ok) {
        this.setAuthError('acct-msg', data.error || 'Could not resend email.')
        return
      }
      if (data.alreadyVerified) {
        this.auth = { token: this.auth.token, account: data.account }
        saveAuthSession(this.auth.token, data.account)
        this.refreshProfileUi()
        this.setAuthError('acct-msg', 'Your email is already verified.', true)
        return
      }
      if (data.sent) {
        this.setAuthError('acct-msg', `New confirmation email sent to ${this.auth.account.email}.`, true)
      } else if (!data.configured) {
        this.setAuthError(
          'acct-msg',
          'Email sending needs RESEND_API_KEY configured on the Cloudflare Worker.',
          false
        )
      } else {
        this.setAuthError('acct-msg', data.error || 'Could not deliver confirmation email.', false)
      }
    } catch {
      this.setAuthError('acct-msg', 'Network error resending email.')
    } finally {
      this.authBusy = false
      if (btn) btn.disabled = false
    }
  }
  async submitResetRequest() {
    if (this.authBusy) return
    const email = byId('reset-email')?.value || ''
    const eCheck = validateEmail(email, { required: true })
    if (!eCheck.ok) return this.setAuthError('reset-msg', eCheck.error)
    this.authBusy = true
    const btn = byId('reset-req-btn')
    if (btn) btn.disabled = true
    try {
      const res = await fetch(base + '/api/hub/auth/reset-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: eCheck.email })
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.ok) {
        this.setAuthError('reset-msg', data.error || 'Could not send reset code.')
        return
      }
      if (byId('reset-confirm-email')) byId('reset-confirm-email').value = eCheck.email
      this.authTab = 'reset-confirm'
      renderAccountModal(this.profile, null, { tab: 'reset-confirm' })
      this.setAuthError(
        'reset-confirm-msg',
        data.message || 'Check your inbox for a 6-digit reset code.',
        Boolean(data.configured)
      )
      byId('reset-code')?.focus()
    } catch {
      this.setAuthError('reset-msg', 'Network error requesting reset code.')
    } finally {
      this.authBusy = false
      if (btn) btn.disabled = false
    }
  }
  async submitResetConfirm() {
    if (this.authBusy) return
    const email = byId('reset-confirm-email')?.value || ''
    const code = byId('reset-code')?.value || ''
    const newPassword = byId('reset-new-pass')?.value || ''
    const eCheck = validateEmail(email, { required: true })
    if (!eCheck.ok) return this.setAuthError('reset-confirm-msg', eCheck.error)
    const cCheck = validateVerificationCode(code)
    if (!cCheck.ok) return this.setAuthError('reset-confirm-msg', cCheck.error)
    const pCheck = validatePassword(newPassword)
    if (!pCheck.ok) return this.setAuthError('reset-confirm-msg', pCheck.error)
    this.authBusy = true
    const btn = byId('reset-confirm-btn')
    if (btn) btn.disabled = true
    try {
      const res = await fetch(base + '/api/hub/auth/reset-confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: eCheck.email, code: cCheck.code, newPassword })
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.ok) {
        this.setAuthError('reset-confirm-msg', data.error || 'Could not reset password.')
        return
      }
      if (byId('reset-code')) byId('reset-code').value = ''
      if (byId('reset-new-pass')) byId('reset-new-pass').value = ''
      this.applyAuthSuccess(data)
    } catch {
      this.setAuthError('reset-confirm-msg', 'Network error resetting password.')
    } finally {
      this.authBusy = false
      if (btn) btn.disabled = false
    }
  }
  async submitAccountEmail() {
    if (this.authBusy || !this.auth?.token) return
    const email = byId('acct-email')?.value || ''
    const eCheck = validateEmail(email, { required: true })
    if (!eCheck.ok) return this.setAuthError('acct-msg', eCheck.error)
    this.authBusy = true
    const btn = byId('acct-email-btn')
    if (btn) btn.disabled = true
    try {
      const res = await fetch(base + '/api/hub/auth/update', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + this.auth.token
        },
        body: JSON.stringify({ email: eCheck.email })
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.ok) {
        this.setAuthError('acct-msg', data.error || 'Could not save email.')
        return
      }
      this.auth = { token: this.auth.token, account: data.account }
      saveAuthSession(this.auth.token, data.account)
      this.refreshProfileUi()
      if (data.verification?.sent) {
        this.setAuthError('acct-msg', `Confirmation email sent to ${data.account.email}.`, true)
      } else if (data.verification && !data.verification.configured) {
        this.setAuthError(
          'acct-msg',
          'Email updated. Configure RESEND_API_KEY on the Cloudflare Worker to deliver verification codes.',
          false
        )
      } else {
        this.setAuthError('acct-msg', 'Email saved.', true)
      }
    } catch {
      this.setAuthError('acct-msg', 'Network error saving email.')
    } finally {
      this.authBusy = false
      if (btn) btn.disabled = false
    }
  }
  async submitAccountPassword() {
    if (this.authBusy || !this.auth?.token) return
    const currentPassword = byId('acct-cur-pass')?.value || ''
    const newPassword = byId('acct-new-pass')?.value || ''
    const pCheck = validatePassword(newPassword)
    if (!pCheck.ok) return this.setAuthError('acct-msg', pCheck.error)
    this.authBusy = true
    const btn = byId('acct-pass-btn')
    if (btn) btn.disabled = true
    try {
      const res = await fetch(base + '/api/hub/auth/update', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + this.auth.token
        },
        body: JSON.stringify({ currentPassword, newPassword })
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.ok) {
        this.setAuthError('acct-msg', data.error || 'Could not update password.')
        return
      }
      if (byId('acct-cur-pass')) byId('acct-cur-pass').value = ''
      if (byId('acct-new-pass')) byId('acct-new-pass').value = ''
      const det = byId('acct-pass-details')
      if (det) det.open = false
      this.setAuthError('acct-msg', 'Password updated.', true)
    } catch {
      this.setAuthError('acct-msg', 'Network error updating password.')
    } finally {
      this.authBusy = false
      if (btn) btn.disabled = false
    }
  }
  async signOutAccount({ skipClerk = false } = {}) {
    const token = this.auth?.token
    const wasClerk = this.auth?.account?.authProvider === 'clerk'
    this.auth = null
    this.creatorData = null
    clearAuthSession()
    this.profile = resetGuestProfile()
    this.closeAuthModal()
    this.refreshProfileUi()
    this.refreshHubUi()
    this.notice('Signed out.')
    if (!skipClerk && (wasClerk || this.clerk?.ready)) {
      await this.clerk?.signOut()
    }
    if (token && location.protocol !== 'file:') {
      fetch(base + '/api/hub/auth/logout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + token
        },
        body: JSON.stringify({ token })
      }).catch(() => {})
    }
    if (this.hubSocket) {
      const old = this.hubSocket
      this.hubSocket = null
      try {
        old.close(1000, 'Signed out')
      } catch {}
    }
    this.connectHub()
  }
  async equipReward(kind, id) {
    const cleanId = kind === 'knife' ? sanitizeKnife(id) : id
    if (kind === 'knife' && !isKnifeUnlocked(cleanId, this.profile)) {
      this.audio.unlock()
      this.audio.play('market-hover')
      this.loadoutHoverKnife = cleanId
      updateLoadoutKnifePreview(cleanId, this.profile.loadout.knife, this.profile)
      if (knifeById(cleanId)?.unlock?.type === 'premium') {
        trackEvent('premium_feature_click', { meta: { feature: 'knife', id: cleanId } })
      }
      return
    }
    trackEvent('cosmetic_equipped', { meta: { kind, id: cleanId } })
    const patch = { [kind]: cleanId }
    this.profile = { ...this.profile, loadout: { ...this.profile.loadout, ...patch } }
    saveLocalProfile(this.profile)
    if (kind === 'knife') {
      this.audio.unlock()
      this.audio.play('market-equip')
      this.audio.play('knife-draw', false)
      this.marketThumbDirty = true
      this.loadoutKnifeThumbDirty = true
      this.view?.setKnife(cleanId)
      if (this.match && this.player) {
        if (this.practice) {
          selectKnife(this.match, this.player, cleanId, this.profile)
        } else {
          if (this.predicted) this.predicted.knife = cleanId
          if (this.socket?.readyState === WebSocket.OPEN) {
            this.socket.send(JSON.stringify({ t: 'loadout', knife: cleanId, round: this.match.round }))
          }
        }
      }
    }
    this.refreshProfileUi()
    if (location.protocol !== 'file:') {
      try {
        const headers = { 'Content-Type': 'application/json' }
        if (this.auth?.token) headers.Authorization = 'Bearer ' + this.auth.token
        const res = await fetch(base + '/api/hub/profile', {
          method: 'POST',
          headers,
          body: JSON.stringify({ key: this.profile.key, ...patch })
        })
        if (res.ok) {
          const { profile } = await res.json()
          this.profile = mergeServerProfile(this.profile, profile)
          this.refreshProfileUi()
        }
      } catch {}
    }
  }
  get player() {
    return this.match?.players.find((p) => p.id === this.id)
  }
  get playing() {
    return !!this.match && !['lobby', 'finished'].includes(this.match.phase)
  }
  get now() {
    return this.practice ? this.localTime : performance.now() + (this.offset || 0)
  }
  showMap(id, { forMatch = false } = {}) {
    const map = arenaMap(id)
    const mapChanged = this.displayMap !== map.id
    this.displayMap = map.id
    this.root.dataset.activeMap = map.id
    const worldCanvas = byId('world')
    if (forMatch) {
      this.ensureView().setMap(map.id, { forMatch: true })
      worldCanvas?.classList.add('is-ready')
    } else if (this.view && (mapChanged || !this.view.sceneReady)) {
      this.view.previewMapAsync(map.id).then((applied) => {
        if (applied) {
          worldCanvas?.classList.add('is-ready')
          this.view.scheduleIdlePrewarm()
        }
      })
    }
    if (!mapChanged) return
    document.title = map.name + ' Arena — Nightshift'
    byId('world').setAttribute('aria-label', map.name + ' first-person arena')
    byId('map-title').textContent = map.name.toUpperCase()
    const badge = byId('map-badge')
    if (badge) {
      badge.textContent =
        map.id === 'blackwater'
          ? 'HYDRO STATION BW-04 · ARMORED CONVOY · 2 LEVELS'
          : map.id === 'alpine'
            ? 'STATION K-2840 · 2,840M · 3 VERTICAL TIERS'
            : map.id === 'blacktop'
              ? 'DESERT AIRBASE · HELI INFIL & EXFIL'
              : map.id === 'breakwater'
                ? 'COASTAL FORTRESS · AMPHIBIOUS RAID'
                : 'PORT CALDER · CONTAINER QUAY'
    }
    byId('map-rules').textContent =
      map.id === 'blackwater'
        ? 'Armored APC convoy arrival · Brutalist industrial complex · Plant C4 at Industrial Hall (A · L1) or Operations Building (B · L2) · First to 5.'
        : map.id === 'alpine'
          ? 'Cable car arrival · 3 vertical tiers · Plant C4 at Command Center (A · L2) or Power Station (B · L1) · First to 5.'
          : map.id === 'breakwater'
            ? 'Steerable speedboat assault · Dock anywhere · Defend the harbor piers · First to 5 (sides switch after R4).'
            : map.id === 'blacktop'
              ? 'Heli infiltration · Plant C4 at Reactor Core · Extract by air · First to 5 (sides switch after R4).'
              : 'Tight container yard · One life per round · First to 5 (sides switch after R4).'
    renderMapThumbnail(byId('map-thumb'), map.id)
    this.refreshMapTelemetry(map.id)
    for (const button of this.root.querySelectorAll('[data-map]'))
      button.setAttribute('aria-pressed', String(button.dataset.map === map.id))
    for (const el of this.root.querySelectorAll('[data-map-name]')) el.textContent = map.name
    const leftBox = byId('side-left')
    const rightBox = byId('side-right')
    if (leftBox) {
      leftBox.classList.add('ar-ember')
      leftBox.classList.remove('ar-tide')
    }
    if (rightBox) {
      rightBox.classList.add('ar-tide')
      rightBox.classList.remove('ar-ember')
    }
    byId('ember-name').textContent = map.teams[0].toUpperCase()
    byId('tide-name').textContent = map.teams[1].toUpperCase()
    const plan = byId('plan')
    if (plan) drawPlan(plan, { map: map.id }, null)
  }
  refreshMapTelemetry(mapId) {
    const s = this.telemetry.summary(mapId)
    const homeEl = byId('map-telemetry')
    if (homeEl) {
      homeEl.textContent = s.rounds
        ? `Stats (${s.rounds} rds): ATK ${s.atkPct}% / DEF ${s.defPct}% · Avg ${s.avgSec}s · ${s.avgFps} FPS`
        : mapId === 'blackwater'
          ? '5 landmarks · Industrial Hall, Central Courtyard, Operations, Workshop, Panoramic Terrace'
          : mapId === 'alpine'
            ? '7 landmarks · Cable Station, Skybridge, Command L2, Power L1, Maintenance B1'
            : ''
    }
    const pauseEl = byId('pause-telemetry')
    if (pauseEl) {
      pauseEl.hidden = !s.rounds && mapId !== 'alpine' && mapId !== 'blackwater'
      if (!pauseEl.hidden) {
        pauseEl.textContent = s.rounds
          ? `${arenaMap(mapId).name} Telemetry · ${s.rounds} rounds · ATK ${s.atkPct}% / DEF ${s.defPct}% · Avg ${s.avgSec}s · Top Zone: ${s.topZone} · ${s.avgFps} FPS`
          : `${arenaMap(mapId).name} Telemetry · Collecting round balance, heatmap & performance metrics (${this.telemetry.currentFps} FPS)`
      }
    }
  }
  syncSound() {
    byId('audio').innerHTML = icon(this.audio.muted ? 'mute' : 'sound')
    byId('audio').setAttribute('aria-label', this.audio.muted ? 'Enable sound' : 'Mute sound')
    const on = this.audio.musicEnabled
    const title = this.audio.trackTitle
    const musicBtn = byId('music')
    if (musicBtn) {
      musicBtn.innerHTML = `${icon('music')}<span>${on ? title : 'Music off'}</span>`
      musicBtn.classList.toggle('is-muted', !on)
      musicBtn.setAttribute('aria-pressed', String(on))
    }
    const pauseMusic = byId('pause-music')
    if (pauseMusic) {
      pauseMusic.innerHTML = `${icon('music')} ${on ? title : 'Music off'}`
      pauseMusic.setAttribute('aria-pressed', String(on))
    }
  }
  notice(text) {
    byId('notice').textContent = text
  }
  setBusy(busy) {
    this.busy = busy
    for (const btn of this.root.querySelectorAll('[data-arena="create"]')) btn.disabled = busy
    byId('join-form').querySelector('button').disabled = busy
  }
  releaseMarketFocus() {
    this.marketHoverFinish = null
    this.marketPreviewFinish = null
    this.marketHoverKnife = null
    this.marketInspectKitKnife = false
    this.lastMarketHoverBtn = null
    byId('inspect-stage')?.classList.remove('is-dragging')
    this.view?.marketStudio?.setDragging?.(false)
    const active = document.activeElement
    if (active && active !== byId('world') && typeof active.blur === 'function') {
      const mkt = byId('market-overlay')
      if ((mkt && mkt.contains(active)) || active instanceof HTMLButtonElement) active.blur()
    }
    if (this.playing && !this.overlay) byId('world')?.focus({ preventScroll: true })
  }
  matchModeLabel() {
    return this.practice ? (this.match?.rivals ? 'rivals' : 'practice') : this.match?.mode || 'friendly'
  }
  setMarketTab(tab) {
    const next = tab === 'knives' ? 'knives' : 'weapons'
    if (this.marketTab === next) return
    this.marketTab = next
    this.marketInspectKitKnife = false
    this.marketHoverKnife = null
    this.marketHoverFinish = null
    this.lastMarketHoverBtn = null
    this.controls.clearMenuHover?.()
    if (next === 'knives') {
      this.marketInspectKnife = sanitizeKnife(this.profile?.loadout?.knife ?? this.player?.knife)
      this.marketThumbDirty = true
    } else {
      this.marketInspectGun = this.player?.nextPrimary ?? this.player?.primary ?? DEFAULT_PRIMARY
    }
    this.audio.unlock()
    this.audio.play('market-hover')
    this.view?.marketStudio?.resetDrag?.()
    this.refreshMarket()
  }
  selectMarketKnife(knifeId) {
    if (!this.match || !this.player || !this.marketOpen) return false
    const clean = sanitizeKnife(knifeId)
    this.marketInspectKnife = clean
    this.marketHoverKnife = null
    if (!isKnifeUnlocked(clean, this.profile)) {
      this.audio.unlock()
      this.audio.play('market-hover')
      if (this.marketTab !== 'knives') this.marketInspectKitKnife = true
      this.refreshMarketInspector()
      return false
    }
    this.marketThumbDirty = true
    this.equipReward('knife', clean)
    return true
  }
  cycleMarketKnife(dir = 1) {
    if (!this.match || !this.player || !this.marketOpen) return false
    const step = dir < 0 ? -1 : 1
    const unlocked = unlockedKnives(this.profile || {})
    if (unlocked.length > 1) {
      const cur = sanitizeKnife(this.profile?.loadout?.knife ?? this.player?.knife)
      const idx = Math.max(0, unlocked.indexOf(cur))
      const nextId = unlocked[(idx + step + unlocked.length) % unlocked.length]
      return this.selectMarketKnife(nextId)
    }
    // Only default knife unlocked -> open Knives tab to browse & spin all 10 designs cleanly
    const allIds = KNIVES.map((k) => k.id)
    const cur = sanitizeKnife(this.marketInspectKnife || this.profile?.loadout?.knife || this.player?.knife)
    const idx = Math.max(0, allIds.indexOf(cur))
    const nextId = allIds[(idx + step + allIds.length) % allIds.length]
    this.marketInspectKnife = nextId
    this.marketHoverKnife = null
    if (this.marketTab !== 'knives') {
      this.marketTab = 'knives'
      this.marketInspectKitKnife = false
      this.marketThumbDirty = true
      this.controls.clearMenuHover?.()
      this.refreshMarket()
    } else {
      this.refreshMarketInspector()
    }
    this.audio.unlock()
    this.audio.play('market-hover')
    return true
  }
  inspectKnife() {
    if (!this.playing || this.overlay || this.marketOpen) return
    const me = this.practice ? this.player : this.predicted || this.player
    if (!me?.hp || me.gun !== KNIFE_SLOT) return
    this.view?.triggerKnifeInspect?.()
    this.audio.play('knife-inspect', false)
  }
  inspectWeapon() {
    if (!this.playing || this.overlay || this.marketOpen) return
    const me = this.practice ? this.player : this.predicted || this.player
    if (!me?.hp || me.gun === KNIFE_SLOT || me.reloadAt) return
    this.view?.triggerGunInspect?.()
    this.audio.play('market-hover', false)
  }
  selectMarketPrimary(primary, { close = false } = {}) {
    if (!this.match || !this.player || !this.marketOpen || !Number.isFinite(primary)) return false
    if (this.marketTab === 'knives') return false
    this.marketInspectKitKnife = false
    this.marketHoverKnife = null
    this.marketInspectGun = primary
    const unlock = primaryUnlockState(primary, this.profile)
    if (!unlock.unlocked) {
      this.audio.unlock()
      this.audio.play('market-hover')
      this.refreshMarketInspector()
      this.notice(
        unlock.access === 'admin'
          ? `${guns[primary]?.name || 'Vector carbine'} is Admin Only.`
          : `${guns[primary]?.name || 'Breakwater rifle'} requires Premium membership.`
      )
      return false
    }
    const card = this.root.querySelector('.ar-gun-card[data-primary="' + primary + '"]')
    if (card?.disabled) return false
    this.audio.unlock()
    this.audio.play('market-equip')
    trackEvent('weapon_buy', {
      map: this.match.map,
      mode: this.matchModeLabel(),
      value: primary,
      meta: { weapon: guns[primary]?.name || '' }
    })
    selectPrimary(this.match, this.player, primary, this.profile)
    if (!this.practice && this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify({ t: 'loadout', primary, round: this.match.round }))
    }
    this.marketThumbDirty = true
    if (close) {
      this.setMarket(false, true)
    } else {
      this.refreshMarket()
    }
    return true
  }
  setMarket(open, capture = false) {
    this.marketOpen = open
    this.controls.clear()
    if (open) {
      this.marketTab = 'weapons'
      this.marketKnifeFilter = 'all'
      this.marketInspectGun = this.player?.nextPrimary ?? this.player?.primary ?? DEFAULT_PRIMARY
      this.marketInspectKnife = sanitizeKnife(this.profile?.loadout?.knife ?? this.player?.knife)
      this.marketHoverKnife = null
      this.marketInspectKitKnife = false
      this.marketPreviewFinish = null
      this.marketHoverFinish = null
      this.lastMarketHoverBtn = null
      this.marketThumbDirty = true
      this.controls.clearMenuHover?.(true)
      this.view?.marketStudio?.resetDrag?.()
      trackEvent('market_open', {
        map: this.match?.map || this.selectedMap,
        mode: this.matchModeLabel()
      })
    } else {
      this.controls.clearMenuHover?.(false)
      this.releaseMarketFocus()
    }
    this.refreshMarket()
    if (capture && this.playing) this.controls.capture()
  }
  onMenuHover(button) {
    if (!this.marketOpen || !this.match || !this.player) return
    // Only finish swatches live-preview on hover; weapon/knife cards are strictly click-selected
    // so entering the Market or moving between Weapons and Knives never hijacks the inspector.
    if (button?.dataset?.marketFinish && this.marketTab !== 'knives') {
      const fin = button.dataset.marketFinish
      if (fin !== this.marketHoverFinish) {
        this.marketHoverFinish = fin
        this.audio.play('market-hover')
        this.refreshMarketInspector()
      }
      return
    }
    if (this.marketHoverFinish) {
      this.marketHoverFinish = null
      this.refreshMarketInspector()
    }
  }
  activeMarketKnifePreview() {
    if (this.marketTab === 'knives') {
      return sanitizeKnife(this.marketInspectKnife || this.profile?.loadout?.knife || this.player?.knife)
    }
    if (this.marketInspectKitKnife) {
      return sanitizeKnife(this.marketInspectKnife || this.profile?.loadout?.knife || this.player?.knife)
    }
    return null
  }
  refreshMarketInspector() {
    if (!this.match || !this.player || !this.marketOpen) return
    inspectMarketWeapon(this.match, this.player, {
      marketTab: this.marketTab,
      knifeFilter: this.marketKnifeFilter || 'all',
      inspectGun: this.marketInspectGun,
      inspectKnife: this.activeMarketKnifePreview(),
      previewFinish: this.marketHoverFinish || this.marketPreviewFinish || this.profile?.loadout?.finish,
      profile: this.profile
    })
  }
  refreshMarket() {
    if (!this.match) return
    if (this.watchingMatch || !this.player) {
      this.marketOpen = false
      byId('hud').classList.remove('arming')
      this.root.classList.remove('has-market')
      byId('market-overlay').hidden = true
      this.controls.syncCursor()
      return
    }
    loadoutHud(this.match, this.player, this.marketOpen, {
      marketTab: this.marketTab,
      knifeFilter: this.marketKnifeFilter || 'all',
      inspectGun: this.marketInspectGun,
      inspectKnife: this.activeMarketKnifePreview(),
      previewFinish: this.marketHoverFinish || this.marketPreviewFinish || this.profile?.loadout?.finish,
      profile: this.profile
    })
    byId('hud').classList.toggle('arming', this.marketOpen)
    this.root.classList.toggle('has-market', this.marketOpen)
    this.controls.syncCursor()
  }
  currentEyePose() {
    const e = this.view?.eye
    if (!e) return null
    return {
      x: e.position.x,
      y: e.position.y,
      z: e.position.z,
      yaw: e.rotation.y,
      pitch: e.rotation.x
    }
  }
  spectatorCycle(delta) {
    if (!this.playing || !this.match || (!this.player && !this.watchingMatch)) return
    this.spectator.cycleTarget(this.match, this.player || null, delta, this.watchingMatch)
    this.lastHud = 0
  }
  spectatorToggleFreeCam() {
    if (!this.playing || !this.match || !this.watchingMatch) return
    this.spectator.toggleFreeCam(this.match, null, true, this.currentEyePose())
    this.lastHud = 0
  }
  spectatorLook(dx, dy) {
    if (!this.playing || !this.match || !this.watchingMatch) return
    this.spectator.look(dx, dy)
  }
  spectatorZoom(deltaY) {
    if (!this.playing || !this.match || !this.watchingMatch) return
    this.spectator.zoom(deltaY)
  }
  action(key, button = null) {
    if (key === 'finish-market') return this.setMarket(false, true)
    if (key === 'market' && this.match) {
      if (this.watchingMatch) return
      if (this.overlay) this.resume(false)
      return this.setMarket(!this.marketOpen, true)
    }
    if (key === 'watch-code') return this.watch(byId('code').value)
    if (key === 'city') return backToCity()
    if (key === 'sound') {
      this.audio.toggle()
      this.syncSound()
      return
    }
    if (key === 'music') {
      this.audio.toggleMusic()
      this.syncSound()
      return
    }
    if (key === 'music-next') {
      this.audio.nextTrack()
      this.syncSound()
      return
    }
    this.audio.unlock()
    if (key === 'mode-competitive') this.setModeTab('competitive')
    if (key === 'mode-rivals') this.setModeTab('rivals')
    if (key === 'mode-friendly') this.setModeTab('friendly')
    if (key === 'hub-online') this.setHubTab('online')
    if (key === 'hub-ranks') this.setHubTab('ranks')
    if (key === 'account') {
      this.openAuthModal(this.auth?.account ? 'account' : 'register')
      return
    }
    if (key === 'auth-register') {
      this.openAuthModal('register')
      return
    }
    if (key === 'auth-login') {
      this.openAuthModal('login')
      return
    }
    if (key === 'auth-tab-register' || key === 'auth-tab-login') {
      this.authTab = key === 'auth-tab-login' ? 'login' : 'register'
      renderAccountModal(this.profile, this.auth?.account || null, {
        tab: this.authTab,
        prompt: this.authPromptText || '',
        allowGuestSkip: !!this.authPendingAction
      })
      return
    }
    if (key === 'auth-forgot' || key === 'auth-reset-have-code') {
      this.authTab = key === 'auth-forgot' ? 'reset-request' : 'reset-confirm'
      renderAccountModal(this.profile, null, { tab: this.authTab })
      const target = key === 'auth-forgot' ? byId('reset-email') : byId('reset-confirm-email')
      target?.focus()
      return
    }
    if (key === 'auth-resend') {
      this.resendVerificationEmail()
      return
    }
    if (key === 'auth-continue-guest') {
      const pending = this.authPendingAction
      this.closeAuthModal()
      if (typeof pending === 'function') pending()
      return
    }
    if (key === 'auth-logout') {
      this.signOutAccount()
      return
    }
    if (key === 'clerk-signup') {
      byId('auth-modal').hidden = true
      this.openAuthModal('register', this.authPromptText, this.authPendingAction)
      return
    }
    if (key === 'clerk-signin') {
      byId('auth-modal').hidden = true
      this.openAuthModal('login', this.authPromptText, this.authPendingAction)
      return
    }
    if (key === 'clerk-profile') {
      this.closeAuthModal()
      this.clerk?.openUserProfile()
      return
    }
    if (key === 'close-auth') {
      this.closeAuthModal()
      return
    }
    if (key === 'creator-program') {
      this.openCreatorModal()
      return
    }
    if (key === 'close-creator') {
      byId('creator-modal').hidden = true
      return
    }
    if (key === 'premium') {
      this.openPremiumModal('browse')
      return
    }
    if (key === 'close-premium') {
      if (byId('premium-modal')) byId('premium-modal').hidden = true
      return
    }
    if (key === 'premium-signin') {
      if (byId('premium-modal')) byId('premium-modal').hidden = true
      this.openAuthModal(
        'register',
        'Create or sign in to your account to upgrade to Premium ($4.99/mo) and keep unlimited matches synced across devices.',
        () => {
          this.openPremiumModal(this.premiumModalReason || 'browse')
          this.startPolarCheckout()
        }
      )
      return
    }
    if (key === 'polar-checkout') {
      this.startPolarCheckout()
      return
    }
    if (key === 'polar-portal') {
      this.openPolarPortal()
      return
    }
    if (key === 'premium-knives') {
      if (byId('premium-modal')) byId('premium-modal').hidden = true
      this.action('rewards-knives')
      return
    }
    if (key === 'copy-play-link') {
      this.copyCreatorPlayLink()
      return
    }
    if (key === 'creator-signin') {
      byId('creator-modal').hidden = true
      this.openAuthModal('register', 'Sign in to submit clips and collect real-money payouts.', () =>
        this.openCreatorModal()
      )
      return
    }
    if (key === 'rewards' || key === 'rewards-knives') {
      byId('auth-modal').hidden = true
      byId('creator-modal').hidden = true
      if (byId('premium-modal')) byId('premium-modal').hidden = true
      this.loadoutHoverKnife = null
      this.loadoutKnifeThumbDirty = true
      try {
        this.ensureView()?.marketStudio?.resetDrag?.()
      } catch {}
      renderRewardsModal(this.profile, this.presence, Date.now(), this.profile.loadout.knife)
      byId('rewards-modal').hidden = false
      if (key === 'rewards-knives') {
        requestAnimationFrame(() => {
          byId('knives-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
        })
      }
      return
    }
    if (key === 'close-rewards') {
      byId('rewards-modal').hidden = true
      return
    }
    if (key === 'queue-competitive') this.startQueue('competitive')
    if (key === 'queue-friendly') this.startQueue('friendly')
    if (key === 'cancel-queue') this.cancelQueue()
    if (key === 'rivals') this.startRivals()
    if (key === 'next-ranked') {
      this.home()
      this.startQueue('competitive')
    }
    if (key === 'offline') this.startOffline()
    if (key === 'create') this.create()
    if (key === 'start') this.start()
    if (key === 'copy') this.copy()
    if (key === 'leave') this.home()
    if (key === 'menu' || key === 'board') this.menu(key === 'board' ? 'board' : 'pause')
    if (key === 'resume') this.resume(true)
    if (key === 'knife') this.controls.equipKnife(true)
    if (key === 'swap') {
      if (this.controls.gun === KNIFE_SLOT) {
        const me = this.practice ? this.player : this.predicted || this.player
        this.controls.gun = me?.primaryLost ? 1 : this.controls.lastGun === 1 ? 1 : 0
      } else {
        this.controls.gun = 1 - this.controls.gun
        this.controls.lastGun = this.controls.gun
      }
    }
    if (key === 'reload') this.controls.reload = true
    if (key === 'jump') this.controls.jump = true
    if (key === 'drive') this.controls.drive = true
    if (key === 'refresh') this.refreshRooms()
    if (key === 'aim') this.controls.focus = !this.controls.focus
    if (key === 'crouch') this.controls.crouchToggle = !this.controls.crouchToggle
    if (key === 'nade-smoke' || key === 'nade-flash' || key === 'nade-frag') {
      const t = key.slice(5)
      if (matchMedia('(pointer:coarse)').matches) {
        const me = this.practice ? this.player : this.predicted || this.player
        if (me?.hp && (me.nades?.[t] || 0) > 0) {
          this.controls.pendingThrow = { type: t, lob: false }
          this.controls.nade = null
        }
      } else {
        this.controls.equipNade(t)
      }
    }
  }
  async refreshRooms() {
    if (this.listing || location.protocol === 'file:' || this.match) return
    this.listing = true
    this.nextList = performance.now() + 5000
    try {
      const res = await fetch(base + '/api/arenas', {
        cache: 'no-store',
        signal: AbortSignal.timeout(7000)
      })
      if (!res.ok) throw new Error()
      const { rooms } = await res.json()
      this.latestRooms = rooms
      const merged = this.mergedRoomList()
      const signature = JSON.stringify(merged)
      if (signature !== this.listSignature) roomList(merged, byId('code')?.value || '')
      this.listSignature = signature
    } catch {
      this.listSignature = null
      byId('rooms').textContent = 'Room list unavailable. Refresh or join by code.'
    } finally {
      this.listing = false
    }
  }
  home(message = '') {
    this.epoch++
    this.request?.abort()
    this.request = null
    const ws = this.socket
    this.socket = null
    clearTimeout(this.deadline)
    ws?.close(1000, 'Left arena')
    this.marketOpen = false
    this.match = this.predicted = this.predictedBoat = this.predictedHeli = this.predictedBomb = null
    this.offset = null
    this.audio.boatEngine(0)
    this.audio.heliRotor(0)
    this.audio.alpineAmbience({ active: false })
    this.audio.blackwaterAmbience({ active: false })
    this.localShotCredits = 0
    this.localShotUntil = 0
    this.localThrowCredits = 0
    this.localThrowUntil = 0
    this.localNextShot = 0
    this.localTrigger = false
    this.marketTab = 'weapons'
    this.marketInspectKnife = null
    this.marketHoverKnife = null
    this.marketInspectKitKnife = false
    this.loadoutHoverKnife = null
    this.loadoutKnifeThumbDirty = false
    this.view?.clearGrenadeVisuals()
    this.spectator.reset()
    this.specSnapshot = null
    this.wasSpectating = false
    this.watchingMatch = false
    const flashEl = byId('flash')
    if (flashEl) flashEl.style.opacity = '0'
    const smokeEl = byId('smoke-veil')
    if (smokeEl) smokeEl.style.opacity = '0'
    this.lastFlashOpacity = '0'
    this.lastSmokeOpacity = '0'
    this.fpsFrames = 0
    this.fpsWindowStart = 0
    this.lastFpsText = ''
    this.lastFpsState = ''
    const fpsValEl = byId('fps-val')
    if (fpsValEl) fpsValEl.textContent = '--'
    const fpsEl = byId('fps')
    if (fpsEl) fpsEl.classList.remove('is-mid', 'is-low')
    this.code = this.id = ''
    this.practice = false
    this.soloTicket = null
    this.localSettlement = null
    this.bots = null
    this.pending = []
    this.batch = []
    this.overlay = ''
    this.controls.clear()
    this.sendHub({ t: 'status', status: 'online' })
    if (document.pointerLockElement) document.exitPointerLock()
    byId('feed').replaceChildren()
    byId('share-url').hidden = true
    byId('overlay').hidden = byId('room').hidden = byId('hud').hidden = byId('market-overlay').hidden = true
    byId('home').hidden = false
    this.root.classList.remove('playing', 'has-overlay', 'has-market')
    this.controls.syncCursor()
    this.setBusy(false)
    this.nextList = 0
    this.receivedHits = []
    byId('report').hidden = true
    this.showMap(this.selectedMap)
    this.notice(message)
    this.refreshProfileUi()
    this.refreshHubUi()
    try {
      history.replaceState(null, '', arenaUrl('1', this.selectedMap))
    } catch {}
  }
  async startOffline() {
    if (this.busy) return
    this.cancelQueue()
    if (location.protocol !== 'file:') {
      const ref = 'practice:' + Date.now() + ':' + Math.random().toString(36).slice(2, 8)
      const gate = await this.enterOnlineMatch('practice', ref)
      if (!gate.ok) return
    }
    this.home()
    this.practice = true
    this.localTime = 0
    this.id = 'local'
    this.match = newMatch(this.selectedMap, { mode: 'friendly', rules: this.friendlyRules })
    addFighter(this.match, this.id, 0, this.activeCallsign, undefined, {
      key: this.profile.key,
      rp: this.profile.rp,
      finish: this.profile.loadout.finish,
      knife: this.profile.loadout.knife,
      title: this.profile.loadout.title
    })
    this.bots = new ArenaBots()
    trackEvent('room_create', { map: this.selectedMap, mode: 'practice' })
    this.sync(undefined, 0)
  }
  async startRivals() {
    if (this.busy) return
    this.cancelQueue()
    if (location.protocol !== 'file:') {
      const ref = 'rivals:' + Date.now() + ':' + Math.random().toString(36).slice(2, 8)
      const gate = await this.enterOnlineMatch('rivals', ref)
      if (!gate.ok) return
    }
    trackEvent('room_create', { map: this.selectedMap, mode: 'rivals' })
    const picked = Number(byId('rival-size')?.value)
    const teamSize = [1, 2, 4].includes(picked) ? picked : 4
    const rivals = rankedRivalsFor(
      this.profile.rp,
      teamSize,
      this.activeCallsign
    )
    this.home()
    this.practice = true
    this.localTime = 0
    this.id = 'local'
    // Rivals is strictly unranked against bots (no competitive RP earned or lost).
    this.match = newMatch(this.selectedMap, { mode: 'friendly' })
    this.match.rivals = true
    addFighter(this.match, this.id, 0, this.activeCallsign, 0, {
      key: this.profile.key,
      rp: this.profile.rp,
      finish: this.profile.loadout.finish,
      knife: this.profile.loadout.knife,
      title: this.profile.loadout.title
    })
    for (const r of rivals) {
      const botFighter = addFighter(this.match, r.id, 0, r.name, r.team, {
        rp: r.rp,
        finish: r.finish,
        knife: r.knife,
        title: r.title
      })
      if (botFighter) botFighter.bot = r.level || botLevelForRp(r.rp)
    }
    this.bots = new ArenaBots()
    forceStart(this.match, 0)
    this.sync('lobby', 0)
    this.controls.capture()
  }
  changeSquads(change) {
    if (!this.match) return
    if (this.practice) {
      const { phase, round } = this.match
      if (configureSquads(this.match, this.player, change, this.now)) this.sync(phase, round)
    } else if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(change))
  }
  updateBotMenu() {
    const bots = this.match.players.filter((p) => p.bot)
    byId('live-bots').hidden =
      this.match.mode === 'competitive' ||
      this.overlay !== 'pause' ||
      this.match.hostId !== this.id ||
      !bots.length
    if (!byId('live-bots').hidden)
      byId('live-level').value = bots.every((p) => p.bot === bots[0].bot) ? bots[0].bot : ''
  }
  onlineAvailable() {
    if (location.protocol !== 'file:') return true
    this.notice(
      'Online rooms need the hosted game or a local server. Run npm run dev to host a match.'
    )
    return false
  }
  async create() {
    if (this.busy || !this.onlineAvailable()) return
    this.cancelQueue()
    const epoch = ++this.epoch
    this.request = new AbortController()
    const timer = setTimeout(() => this.request?.abort(), 12000)
    this.setBusy(true)
    this.notice('Creating friendly room…')
    if (this.profile.dailyMatches?.enforced && !this.profile.dailyMatches?.allowed) {
      this.openPremiumModal('limit')
      return
    }
    try {
      const headers = { 'Content-Type': 'application/json' }
      if (this.auth?.token) headers.Authorization = 'Bearer ' + this.auth.token
      const res = await fetch(
        base + '/api/arenas?map=' + this.selectedMap + (byId('listed').checked ? '&listed=1' : ''),
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            mode: 'friendly',
            map: this.selectedMap,
            rules: this.friendlyRules,
            publicMatch: byId('listed').checked,
            playerKey: this.profile.key
          }),
          signal: this.request.signal
        }
      )
      if (res.status === 403) {
        const errData = await res.json().catch(() => ({}))
        if (errData?.code === 'daily-limit-reached') {
          this.applyPremiumState(errData.premiumSystem || null, errData.dailyMatches || null)
          this.setBusy(false)
          this.notice('')
          this.openPremiumModal('limit')
          return
        }
      }
      if (!res.ok) throw new Error()
      const { code } = await res.json()
      if (!validCode(code)) throw new Error()
      trackEvent('room_create', { map: this.selectedMap, mode: 'friendly', meta: { code } })
      if (this.epoch === epoch) this.connect(code)
    } catch {
      if (this.epoch === epoch) {
        this.notice('Could not reach the arena server. Try again or create an offline room.')
        this.setBusy(false)
      }
    } finally {
      clearTimeout(timer)
    }
  }
  join(value) {
    if (this.busy || !this.onlineAvailable()) return
    const code = parseCode(value)
    if (!validCode(code)) {
      byId('code').focus()
      this.notice('Enter the eight-character arena code or paste the invite link.')
      return
    }
    this.cancelQueue()
    trackEvent('room_join', { map: this.selectedMap, mode: 'friendly', meta: { code } })
    this.connect(code, { spectate: false })
  }
  watch(value) {
    if (this.busy || !this.onlineAvailable()) return
    const raw = String(value || '').trim()
    let code = parseCode(raw)
    if (!validCode(code)) {
      const merged = this.mergedRoomList()
      const q = raw.toLowerCase()
      const picked = q
        ? merged.find((r) => `${r.code} ${arenaMap(r.map).name} ${r.state}`.toLowerCase().includes(q))
        : merged.find((r) => r.state === 'Running') || merged[0]
      if (picked) code = picked.code
    }
    if (!validCode(code)) {
      byId('code').focus()
      this.notice('Enter a room code or pick a live room to watch.')
      return
    }
    this.cancelQueue()
    this.connect(code, { spectate: true })
  }
  connect(code, { spectate = false } = {}) {
    const url = new URL('/api/arenas/' + code + '/socket', base)
    url.searchParams.set('arsenal', '2')
    url.searchParams.set('maps', '4')
    url.searchParams.set('key', this.profile.key)
    url.searchParams.set('name', this.activeCallsign)
    if (spectate) url.searchParams.set('spectate', '1')
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    const ws = (this.socket = new WebSocket(url))
    this.code = code
    this.watchingMatch = !!spectate
    this.localSettlement = null
    this.setBusy(true)
    this.notice(spectate ? 'Connecting to watch match…' : 'Joining arena…')
    this.deadline = setTimeout(() => ws.close(4000, 'Connection timed out.'), 12000)
    ws.onmessage = (e) => {
      if (ws !== this.socket) return
      const m = JSON.parse(e.data)
      if (m.t === 'welcome') {
        this.id = m.id
        this.watchingMatch = !!(m.spectating || spectate)
        return
      }
      if (m.t !== 'arena' || !this.id) return
      clearTimeout(this.deadline)
      const phase = this.match?.phase,
        round = this.match?.round
      const sample = m.now - performance.now()
      this.offset =
        this.offset == null || Math.abs(sample - this.offset) > 250
          ? sample
          : this.offset + (sample - this.offset) * 0.15
      this.match = m.match
      const p = this.player
      if (!p && !this.watchingMatch) return
      if (this.busy) {
        this.setBusy(false)
        this.notice('')
        const nextUrl = arenaUrl(code, arenaMap(this.match.map).id)
        if (this.watchingMatch) nextUrl.searchParams.set('watch', '1')
        history.replaceState(null, '', nextUrl)
        if (!this.watchingMatch) {
          this.sendHub({ t: 'status', status: 'in-match', mode: this.match.mode, roomCode: code })
        }
      }
      const settled = !this.watchingMatch ? this.match.settlement?.[this.id] : null
      if (settled?.profile && phase !== 'finished') {
        this.profile = mergeServerProfile(this.profile, settled.profile)
        this.refreshProfileUi()
      }
      if (
        !this.playing ||
        phase !== this.match.phase ||
        round !== this.match.round ||
        this.overlay === 'board' ||
        this.overlay === 'tab'
      ) {
        this.sync(phase, round)
      }
      if (p) {
        this.predicted = { ...p, ...(p.nades ? { nades: { ...p.nades } } : {}) }
        this.predictedBoat = this.match.boat ? { ...this.match.boat } : null
        this.predictedHeli = this.match.heli ? { ...this.match.heli } : null
        this.predictedBomb = this.match.bomb ? { ...this.match.bomb } : null
        this.pending = this.pending.filter((cmd) => cmd.seq > p.ack && cmd.round === this.match.round)
        if (canWalk(this.match) && p.hp) {
          const predMatch =
            this.predictedBoat || this.predictedHeli || this.predictedBomb
              ? {
                  ...this.match,
                  ...(this.predictedBoat ? { boat: this.predictedBoat } : {}),
                  ...(this.predictedHeli ? { heli: this.predictedHeli } : {}),
                  ...(this.predictedBomb ? { bomb: this.predictedBomb } : {})
                }
              : this.match
          for (const cmd of this.pending) {
            walk(this.predicted, cmd, predMatch, Math.max(m.now, cmd.at))
            const wg =
              cmd.gun === KNIFE_SLOT
                ? KNIFE_SLOT
                : this.match.rules?.weapons === 'sidearm'
                  ? 1
                  : this.match.rules?.weapons === 'carbine'
                    ? 0
                    : cmd.gun
            if (wg === KNIFE_SLOT || wg === 1 || (wg === 0 && !this.predicted.primaryLost)) {
              this.predicted.gun = wg
            }
            if (cmd.throwNade && this.predicted.nades?.[cmd.throwNade] > 0) {
              this.predicted.nades[cmd.throwNade]--
            }
          }
        }
      } else {
        this.predicted = this.predictedBoat = this.predictedHeli = this.predictedBomb = null
        this.pending = []
      }
      this.effects(m.events)
    }
    ws.onclose = (e) => {
      if (ws !== this.socket) return
      trackEvent('ws_disconnect', { map: this.match?.map || this.selectedMap, meta: { target: 'room', code: e.code } })
      if (e.code === 4029) {
        this.home(e.reason || 'Daily match limit reached. Upgrade to Premium for unlimited matches.')
        this.openPremiumModal('limit')
        return
      }
      const message = [4003, 4004].includes(e.code)
        ? e.reason
        : 'Connection lost. Rejoin the room to continue.'
      this.home(message)
      byId('code').focus()
      byId('code').value = code
    }
  }
  async copy() {
    const url = arenaUrl(this.code, arenaMap(this.match?.map).id)
    url.searchParams.delete('room')
    url.searchParams.delete('multiplayer')
    url.hash = ''
    const input = byId('share-url')
    let copied = false
    try {
      await navigator.clipboard.writeText(url.href)
      copied = true
    } catch {
      // HTTP on a LAN may only support copying a selected field.
      input.value = url.href
      input.hidden = false
      input.select()
      try {
        copied = document.execCommand('copy')
      } catch {}
    }
    input.hidden = copied
    if (copied) trackEvent('invite_copied', { map: this.match?.map || this.selectedMap, meta: { code: this.code || '' } })
    byId('room-note').textContent = copied
      ? 'Invite link copied.'
      : 'Select and copy this invite link.'
  }
  start() {
    const s = this.match,
      p = this.player
    if (this.practice && s?.rivals && s.phase === 'finished') {
      this.startRivals()
      return
    }
    if (!s || !p || p.id !== s.hostId || !s.players.some((q) => q.team !== p.team)) return
    this.setMarket(false)
    this.controls.capture()
    if (this.practice) {
      const { phase, round } = s
      startMatch(s, p, this.now)
      this.sync(phase, round)
    } else if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify({ t: 'start' }))
    }
  }
  sync(oldPhase, oldRound) {
    const s = this.match,
      me = this.player
    const wasMarketOpen = this.marketOpen
    this.showMap(s.map, { forMatch: s.phase !== 'lobby' })
    if (s.round !== oldRound || (!oldPhase && this.playing)) {
      this.telemetryRoundStart = performance.now()
      this.controls.clear()
      this.controls.nade = null
      this.marketOpen = false
      if (me) {
        this.controls.yaw = me.yaw
        this.controls.pitch = me.pitch
        this.controls.gun = me.gun
      }
      this.batch = []
      this.pending = []
      this.localShotCredits = 0
      this.localThrowCredits = 0
      this.localNextShot = 0
      this.localTrigger = false
      byId('feed').replaceChildren()
      this.hitUntil = this.hurtUntil = 0
      this.receivedHits = []
      byId('report').hidden = true
    }
    if (s.phase !== oldPhase) {
      if (['lobby', 'finished', 'result', 'live'].includes(s.phase)) {
        this.marketOpen = false
      }
      if (s.phase === 'lobby') byId('report').hidden = true
      const slot = s.phase === 'finished' ? byId('room') : byId('report-slot')
      slot.append(byId('report'))
      if (s.phase === 'live' || s.phase === 'result' || s.phase === 'finished')
        this.audio.play(s.map === 'breakwater' && s.phase === 'live' ? 'harbor horn' : 'round')
      if (s.phase === 'result' || s.phase === 'finished') {
        if (me) this.audio.roundSting(s.winner != null && s.winner === me.team)
        this.telemetry.recordRoundEnd(s, this.now)
        this.refreshMapTelemetry(s.map)
        if (!this.watchingMatch) {
          const modeLabel = this.matchModeLabel()
          const roundSec = this.telemetryRoundStart
            ? Math.max(1, Math.round((performance.now() - this.telemetryRoundStart) / 1000))
            : 0
          const atkTeam = s.bomb?.attackerTeam ?? s.raiderTeam ?? 0
          const sideWon = s.winner == null ? 'draw' : s.winner === atkTeam ? 'atk' : 'def'
          trackEvent('round_complete', {
            map: s.map,
            mode: modeLabel,
            value: roundSec,
            meta: { round: s.round || 0, sideWon, bombState: s.bomb?.state || '' }
          })
          if (s.phase === 'finished') {
            if (this.practice) {
              this.profile = hydrateLocalProfile({
                ...this.profile,
                matches: (this.profile.matches || 0) + 1
              })
              saveLocalProfile(this.profile)
              this.refreshProfileUi()
            }
            const matchSec = this.telemetryMatchStart
              ? Math.max(1, Math.round((performance.now() - this.telemetryMatchStart) / 1000))
              : 0
            trackEvent('match_complete', {
              map: s.map,
              mode: modeLabel,
              value: matchSec,
              meta: {
                score: (s.score || [0, 0]).join('-'),
                winner: s.winner ?? -1,
                won: me ? s.winner === me.team : false,
                rounds: s.round || 0,
                frags: me?.frags || 0,
                deaths: me?.deaths || 0,
                plants: this.telemetryMatchPlants || 0,
                defuses: this.telemetryMatchDefuses || 0,
                detonations: this.telemetryMatchDetonations || 0,
                bots: (s.players || []).filter((p) => p.bot).length
              }
            })
          }
        }
      }
      if (s.phase === 'countdown' && s.round === 1 && (!oldPhase || ['lobby', 'finished'].includes(oldPhase))) {
        showMapLoading(s.map)
      }
      if (!this.playing) {
        setTelemetryActivity(this.queueMode ? 'queue' : 'menu')
        setTelemetryPage(this.match ? 'match_lobby' : 'arena_home')
        this.overlay = ''
        this.controls.clear()
        byId('overlay').hidden = true
        if (document.pointerLockElement) document.exitPointerLock()
      } else if (!oldPhase || ['lobby', 'finished'].includes(oldPhase)) {
        setTelemetryActivity(this.watchingMatch ? 'spectating' : 'gameplay')
        setTelemetryPage('in_match')
        if (!this.watchingMatch) {
          this.telemetryMatchStart = performance.now()
          this.telemetryRoundStart = performance.now()
          this.telemetryMatchPlants = 0
          this.telemetryMatchDefuses = 0
          this.telemetryMatchDetonations = 0
          trackEvent('match_start', {
            map: s.map,
            mode: this.matchModeLabel(),
            meta: {
              code: this.code || '',
              players: s.players?.length || 0,
              bots: (s.players || []).filter((p) => p.bot).length
            }
          })
        }
        byId('world').focus({ preventScroll: true })
      }
    }
    this.root.classList.toggle('playing', this.playing)
    this.root.classList.toggle('has-overlay', !!this.overlay)
    this.root.classList.toggle('has-market', this.marketOpen)
    if (wasMarketOpen && !this.marketOpen) this.releaseMarketFocus()
    byId('home').hidden = true
    byId('room').hidden = this.playing
    byId('hud').hidden = !this.playing

    byId('hud').classList.toggle('landing-inbound', s.phase === 'countdown' && canWalk(s))
    this.controls.syncCursor()
    this.refreshMarket()
    if (this.overlay === 'pause') this.updateBotMenu()
    if (!this.playing)
      roomHud(s, me, this.practice, this.code, this.localSettlement, this.now, this.watchingMatch)
    const hudMarketBtn = byId('hud')?.querySelector('[data-arena="market"]')
    if (hudMarketBtn) hudMarketBtn.hidden = !!this.watchingMatch
    const pauseMarketBtn = byId('overlay')?.querySelector('[data-arena="market"]')
    if (pauseMarketBtn) pauseMarketBtn.hidden = !!this.watchingMatch
    if (this.overlay === 'board' || this.overlay === 'tab')
      renderRoster(byId('score-list'), s, this.id, true)
  }
  menu(mode) {
    if (!this.playing) return
    this.setMarket(false)
    this.overlay = mode
    this.root.classList.toggle('has-overlay', !!this.overlay)
    this.updateBotMenu()
    this.controls.syncCursor()
    this.controls.clear()
    if (mode !== 'tab' && document.pointerLockElement) document.exitPointerLock()
    const scores = mode !== 'pause'
    byId('overlay').hidden = false
    byId('menu-title').textContent = scores
      ? 'Scoreboard'
      : this.practice
        ? 'Match paused'
        : 'Match menu'
    byId('keys').hidden = scores
    byId('score-list').hidden = !scores
    if (scores) renderRoster(byId('score-list'), this.match, this.id, true)
    this.refreshMapTelemetry(this.match.map)
    byId('game-mode').textContent = this.watchingMatch
      ? 'Watching · Room ' + this.code
      : this.match.mode === 'competitive'
        ? 'Competitive · Ranked'
        : this.match.rivals
          ? 'Rivals · Unranked vs bots'
          : this.practice
            ? 'Offline match'
            : 'Friendly · Room ' + this.code
    byId('pause-note').textContent = this.practice
      ? ''
      : 'The online match continues while this menu is open.'
    if (mode !== 'tab') byId('overlay').querySelector('[data-arena="resume"]').focus()
  }
  resume(capture) {
    this.overlay = ''
    this.root.classList.remove('has-overlay')
    this.controls.syncCursor()
    byId('overlay').hidden = true
    this.controls.clear()
    byId('world').focus({ preventScroll: true })
    if (capture) this.controls.capture()
  }
  effects(events) {
    if (performance.now() > this.localShotUntil) this.localShotCredits = 0
    if (performance.now() > (this.localThrowUntil || 0)) this.localThrowCredits = 0
    const pushFeed = (killerId, victimId, glyph) => {
      const shooter = this.match.players.find((p) => p.id === killerId),
        victim = this.match.players.find((p) => p.id === victimId)
      if (!shooter || !victim) return
      const row = document.createElement('div'),
        a = document.createElement('span'),
        b = document.createElement('span')
      a.textContent = shooter.name
      b.textContent = victim.name
      a.style.color = colors[shooter.team]
      b.style.color = colors[victim.team]
      row.innerHTML = icon(glyph)
      row.prepend(a)
      row.append(b)
      byId('feed').append(row)
      setTimeout(() => row.remove(), 4500)
    }
    for (const e of events || []) {
      const local = e.id === this.id
      if (e.kind === 'nade-throw') {
        if (local) {
          trackEvent('nade_throw', {
            map: this.match?.map || this.selectedMap,
            mode: this.matchModeLabel(),
            meta: { type: e.type || 'frag' }
          })
        }
        let predictedThrow = false
        if (local && !this.practice && this.localThrowCredits > 0) {
          this.localThrowCredits--
          predictedThrow = true
        }
        if (!predictedThrow) {
          if (local) this.view.triggerThrow(e.type)
          this.audio.play('nade-pin', !local)
        }
        continue
      }
      if (e.kind === 'nade-bounce') {
        const refPos = this.specSnapshot?.active
          ? this.view.eye.position
          : this.practice
            ? this.player
            : this.predicted || this.player
        const dist =
          refPos && e.pos
            ? Math.hypot(refPos.x - e.pos[0], (refPos.y || 0) - e.pos[1], refPos.z - e.pos[2])
            : 0
        if (dist < 28) this.audio.play('nade-bounce', dist > 7)
        continue
      }
      if (e.kind === 'nade-smoke') {
        this.view.grenadeEffect(e)
        this.audio.play('nade-smoke', !local)
        continue
      }
      if (e.kind === 'nade-flash') {
        this.view.grenadeEffect(e)
        const meHit = e.affected?.find((a) => a.id === this.id)
        this.audio.play('nade-flash', !meHit && !local)
        if (meHit) this.audio.flashTinnitus(meHit.strength)
        if (local && e.affected?.some((a) => {
          const t = this.match.players.find((p) => p.id === a.id)
          return t && t.team !== this.player?.team && a.strength >= 0.45
        })) {
          this.hitUntil = performance.now() + 450
          byId('hit-feedback').textContent = 'Enemy Flashed!'
          byId('hit-feedback').classList.remove('head')
          byId('hitmark').classList.remove('head')
          this.audio.play('hit')
        }
        continue
      }
      if (e.kind === 'nade-frag') {
        this.view.grenadeEffect(e)
        this.audio.play('nade-frag', false)
        if (e.boatHit && local) {
          this.hitUntil = performance.now() + (e.boatSunk ? 900 : 420)
          byId('hit-feedback').textContent = e.boatSunk
            ? 'Boat sinking!'
            : `Boat hull  ·  -${e.boatDamage}  (${e.boatHp} HP)`
          byId('hit-feedback').classList.toggle('head', !!e.boatSunk)
          byId('hitmark').classList.toggle('head', !!e.boatSunk)
          this.audio.play(e.boatSunk ? 'head' : 'hit')
        }
        if (e.heliHit && local) {
          this.hitUntil = performance.now() + (e.heliDestroyed ? 900 : 420)
          byId('hit-feedback').textContent = e.heliDestroyed
            ? 'Helicopter destroyed!'
            : `Heli hull  ·  -${e.heliDamage}  (${e.heliHp} HP)`
          byId('hit-feedback').classList.toggle('head', !!e.heliDestroyed)
          byId('hitmark').classList.toggle('head', !!e.heliDestroyed)
          this.audio.play(e.heliDestroyed ? 'bomb-blast' : 'hit')
        }
        for (const h of e.hits || []) {
          if (local && h.hit !== this.id) {
            this.hitUntil = performance.now() + (h.out ? 650 : 420)
            byId('hit-feedback').textContent = ['Frag blast', h.damage, h.out ? 'Elimination' : '']
              .filter(Boolean)
              .join('  ·  ')
            byId('hit-feedback').classList.toggle('head', !!h.out)
            byId('hitmark').classList.toggle('head', !!h.out)
            this.audio.play(h.out ? 'head' : 'hit')
          }
          if (h.hit === this.id) {
            this.hurtUntil = performance.now() + 480
            byId('damage-direction').style.setProperty(
              '--angle',
              { front: '0deg', right: '90deg', back: '180deg', left: '270deg' }[h.side] || '0deg'
            )
            this.receivedHits.push({ zone: 'body', damage: h.damage, side: h.side, x: 0, y: 1.1 })
            this.audio.play('hurt')
            if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
              this.view.flinch = 1
              navigator.vibrate?.(45)
            }
            if (h.out)
              drawReport(
                this.receivedHits,
                this.match.players.find((p) => p.id === e.id)?.name || 'Frag Bomb'
              )
          }
          if (h.out) pushFeed(e.id, h.hit, 'frag')
        }
        continue
      }
      let predictedAlready = false
      if (local && !this.practice && this.localShotCredits > 0) {
        this.localShotCredits--
        predictedAlready = true
      }
      const watchedPov = !!(
        this.specSnapshot?.active &&
        this.specSnapshot.target?.id === e.id
      )
      if (!predictedAlready) {
        this.view.shot(e, local || watchedPov)
        if (e.melee) {
          this.audio.play(e.heavy ? 'knife-heavy' : 'knife-slash', !(local || watchedPov))
        } else {
          this.audio.play(guns[e.weapon ?? e.gun].family, !(local || watchedPov))
        }
      } else if (e.melee && (e.hit || e.surface || e.boatHit || e.heliHit)) {
        this.view.emitMeleeImpact(e)
      }
      if (e.melee && !e.hit && (e.surface || e.boatHit || e.heliHit)) {
        this.audio.play('knife-wall', !(local || watchedPov))
      }
      if (e.boatHit && local) {
        this.hitUntil = performance.now() + (e.boatSunk ? 900 : 390)
        byId('hit-feedback').textContent = e.boatSunk
          ? 'Boat sinking!'
          : `Boat hull  ·  -${e.boatDamage}  (${e.boatHp} HP)`
        byId('hit-feedback').classList.toggle('head', !!e.boatSunk)
        byId('hitmark').classList.toggle('head', !!e.boatSunk)
        this.audio.play(e.boatSunk ? 'head' : 'hit')
      }
      if (e.heliHit && local) {
        this.hitUntil = performance.now() + (e.heliDestroyed ? 900 : 390)
        byId('hit-feedback').textContent = e.heliDestroyed
          ? 'Helicopter destroyed!'
          : `Heli hull  ·  -${e.heliDamage}  (${e.heliHp} HP)`
        byId('hit-feedback').classList.toggle('head', !!e.heliDestroyed)
        byId('hitmark').classList.toggle('head', !!e.heliDestroyed)
        this.audio.play(e.heliDestroyed ? 'bomb-blast' : 'hit')
      }
      if (e.hit && local) {
        const head = e.impact?.zone === 'head'
        const backstab = !!(e.melee && e.backstab)
        if (e.out) {
          const wName = e.melee ? knifeById(e.knife).name : guns[e.weapon ?? e.gun]?.name || ''
          trackEvent('weapon_kill', {
            map: this.match?.map || this.selectedMap,
            mode: this.matchModeLabel(),
            value: e.weapon ?? e.gun ?? 0,
            meta: { weapon: wName, head, backstab, melee: !!e.melee }
          })
        }
        this.hitUntil = performance.now() + (e.out ? 620 : 390)
        const feedback = e.melee
          ? backstab
            ? 'Backstab'
            : e.heavy
              ? 'Heavy stab'
              : head
                ? 'Head slash'
                : 'Slash'
          : head
            ? 'Headshot'
            : 'Body hit'
        const crit = backstab || head
        byId('hit-feedback').textContent = [feedback, e.impact?.damage, e.out ? 'Elimination' : '']
          .filter(Boolean)
          .join('  ·  ')
        byId('hit-feedback').classList.toggle('head', crit)
        byId('hitmark').classList.toggle('head', crit)
        this.audio.play(
          e.melee ? (backstab ? 'knife-backstab' : 'knife-hit') : head ? 'head' : 'hit'
        )
      }
      if (e.hit === this.id && e.impact) {
        this.hurtUntil = performance.now() + 440
        byId('damage-direction').style.setProperty(
          '--angle',
          { front: '0deg', right: '90deg', back: '180deg', left: '270deg' }[e.impact.side]
        )
        this.receivedHits.push(e.impact)
        this.audio.play('hurt')
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
          this.view.flinch = 1
          navigator.vibrate?.(30)
        }
        if (e.out)
          drawReport(
            this.receivedHits,
            this.match.players.find((p) => p.id === e.id)?.name || 'Opponent'
          )
      }
      if (e.out) pushFeed(e.id, e.hit, e.melee ? 'knife' : e.gun ? 'pulse' : 'ion')
    }
  }
  step() {
    if (!this.playing || this.watchingMatch || (this.practice && this.overlay)) return
    const s = this.match,
      p = this.player
    if (!p) return
    if (p.primaryLost && this.controls.gun === 0) this.controls.gun = 1
    const cmd = this.controls.command(s.round, ++this.seq)
    if (this.marketOpen || !p.hp)
      Object.assign(cmd, {
        forward: 0,
        side: 0,
        fire: false,
        jump: false,
        reload: false,
        drive: false,
        interact: false,
        throwNade: null
      })
    this.moving = !!(cmd.forward || cmd.side) && canWalk(s) && p.hp > 0
    this.moveMag =
      this.moving && !p.driving && !p.piloting && !p.swimming && !p.inCableCar && !p.inApc
        ? Math.min(1, Math.hypot(cmd.forward || 0, cmd.side || 0))
        : 0
    if (this.practice) {
      const prev = s.phase,
        round = s.round,
        events = []
      this.localTime += STEP * 1000
      advanceMatch(s, this.now, events)
      applyInput(s, p, cmd, this.now, events)
      this.bots.listen(s, events, this.now)
      this.bots.step(s, this.now, events)
      this.effects(events)
      if (s.phase !== prev || s.round !== round) this.sync(prev, round)
    } else if (this.socket?.readyState === WebSocket.OPEN) {
      if (this.pending.length > 120 || this.socket.bufferedAmount > 65536) {
        this.socket.close(4000, 'Room connection stalled.')
        return
      }
      cmd.at = this.now
      let firedNow = false
      if (this.predicted && canWalk(s) && p.hp) {
        if (s.boat && !this.predictedBoat) this.predictedBoat = { ...s.boat }
        if (s.heli && !this.predictedHeli) this.predictedHeli = { ...s.heli }
        if (s.bomb && !this.predictedBomb) this.predictedBomb = { ...s.bomb }
        const predMatch =
          this.predictedBoat || this.predictedHeli || this.predictedBomb
            ? {
                ...s,
                ...(this.predictedBoat ? { boat: this.predictedBoat } : {}),
                ...(this.predictedHeli ? { heli: this.predictedHeli } : {}),
                ...(this.predictedBomb ? { bomb: this.predictedBomb } : {})
              }
            : s
        walk(this.predicted, cmd, predMatch, cmd.at)
        const pr = this.predicted
        const wantGun =
          cmd.gun === KNIFE_SLOT
            ? KNIFE_SLOT
            : s.rules?.weapons === 'sidearm'
              ? 1
              : s.rules?.weapons === 'carbine'
                ? 0
                : cmd.gun
        if (
          (wantGun === KNIFE_SLOT || wantGun === 1 || (wantGun === 0 && !pr.primaryLost)) &&
          wantGun !== pr.gun
        ) {
          pr.gun = wantGun
          pr.reloadAt = 0
          pr.nextShot = Math.max(
            pr.nextShot || 0,
            cmd.at + (wantGun === KNIFE_SLOT ? KNIFE_STATS.drawMs : 180)
          )
          this.localNextShot = Math.max(this.localNextShot, pr.nextShot)
          this.localTrigger = false
        }
        if (
          cmd.throwNade &&
          !pr.driving &&
          !pr.piloting &&
          !pr.swimming &&
          !pr.inCableCar &&
          !pr.inApc &&
          !(predMatch.bomb && (predMatch.bomb.planterId === pr.id || predMatch.bomb.defuserId === pr.id)) &&
          deployed(s, pr, cmd.at) &&
          (pr.nades?.[cmd.throwNade] || 0) > 0 &&
          cmd.at >= (pr.nextNadeAt || 0)
        ) {
          pr.nades = { ...pr.nades, [cmd.throwNade]: pr.nades[cmd.throwNade] - 1 }
          pr.reloadAt = 0
          pr.nextNadeAt = cmd.at + 680
          pr.nextShot = Math.max(pr.nextShot || 0, cmd.at + 420)
          this.localNextShot = Math.max(this.localNextShot, pr.nextShot)
          this.view.triggerThrow(cmd.throwNade)
          this.audio.play('nade-pin', false)
          this.localThrowCredits = (this.localThrowCredits || 0) + 1
          this.localThrowUntil = performance.now() + 1200
          firedNow = true
        }
        const index = equipped(pr),
          gear = guns[index]
        if (
          gear.melee &&
          !cmd.throwNade &&
          !pr.driving &&
          !pr.piloting &&
          !pr.swimming &&
          !pr.inCableCar &&
          !pr.inApc &&
          !(predMatch.bomb && (predMatch.bomb.planterId === pr.id || predMatch.bomb.defuserId === pr.id)) &&
          deployed(s, pr, cmd.at)
        ) {
          const wantHeavy = !!cmd.focus && !cmd.fire
          if ((cmd.fire || wantHeavy) && cmd.at >= Math.max(pr.nextShot || 0, this.localNextShot)) {
            firedNow = true
            const eye = [pr.x, pr.y + eyeHeight(pr), pr.z]
            this.view.shot(
              {
                id: this.id,
                gun: KNIFE_SLOT,
                weapon: KNIFE_GUN_INDEX,
                melee: true,
                heavy: wantHeavy,
                knife: pr.knife,
                origin: eye,
                end: eye,
                hit: null
              },
              true
            )
            this.audio.play(wantHeavy ? 'knife-heavy' : 'knife-slash', false)
            pr.shotAt = cmd.at
            pr.shotWeapon = KNIFE_GUN_INDEX
            pr.meleeAt = cmd.at
            pr.meleeHeavy = wantHeavy
            pr.nextShot = cmd.at + (wantHeavy ? KNIFE_STATS.heavyDelay : KNIFE_STATS.slashDelay)
            this.localNextShot = pr.nextShot
            this.localShotCredits++
            this.localShotUntil = performance.now() + 1200
          }
        } else if (
          !gear.melee &&
          !cmd.throwNade &&
          !pr.driving &&
          !pr.piloting &&
          !pr.swimming &&
          !(predMatch.bomb && (predMatch.bomb.planterId === pr.id || predMatch.bomb.defuserId === pr.id)) &&
          deployed(s, pr, cmd.at) &&
          cmd.fire &&
          (gear.automatic || !this.localTrigger) &&
          !pr.reloadAt &&
          pr.mags[pr.gun] > 0 &&
          cmd.at >= Math.max(pr.nextShot || 0, this.localNextShot)
        ) {
          firedNow = true
          const heat = heatAt(pr, cmd.at)
          const airborne = isAirborne(pr, predMatch)
          const moveAmt = moveSpeedFactor(pr, predMatch, cmd.focus)
          const angle = Math.random() * Math.PI * 2
          const radius =
            Math.sqrt(Math.random()) *
            spreadAt(gear, heat, cmd.focus, pr.crouch, airborne, moveAmt)
          const dir = lookVector(
            cmd.yaw + Math.cos(angle) * radius,
            cmd.pitch + heat * gear.climb + Math.sin(angle) * radius
          )
          const eye = [pr.x, pr.y + eyeHeight(pr), pr.z]
          const dist = wallDistance(eye, dir, s.map)
          const end = [eye[0] + dir[0] * dist, eye[1] + dir[1] * dist, eye[2] + dir[2] * dist]
          this.view.shot(
            { id: this.id, gun: pr.gun, weapon: index, origin: eye, end, hit: null },
            true
          )
          this.audio.play(gear.family, false)
          pr.mags[pr.gun] = Math.max(0, pr.mags[pr.gun] - 1)
          pr.shotAt = cmd.at
          pr.shotWeapon = index
          pr.nextShot = cmd.at + gear.delay
          pr.heat = Math.min(1, heat + gear.bloom * (airborne ? 1.25 : moveAmt > 0 ? 1.1 : 1))
          this.localNextShot = pr.nextShot
          this.localShotCredits++
          this.localShotUntil = performance.now() + 1200
        }
        this.localTrigger = !!cmd.fire
      }
      this.pending.push(cmd)
      this.batch.push(cmd)
      const interactFlipped = !!cmd.interact !== !!this.lastInteract
      this.lastInteract = !!cmd.interact
      if (this.batch.length >= 2 || cmd.drive || firedNow || interactFlipped) {
        this.socket.send(JSON.stringify({ t: 'input', steps: this.batch }))
        this.batch = []
      }
    }
  }
  frame(t) {
    requestAnimationFrame((next) => this.frame(next))
    const rawDt = Math.max(0, (t - this.last) / 1000)
    const dt = Math.min(0.14, rawDt)
    this.last = t
    if (document.hidden) {
      this.fpsFrames = 0
      this.fpsWindowStart = 0
      return
    }
    if (this.playing && rawDt >= 0.45 && t - (this.lastFreezeAt || 0) > 8000) {
      this.lastFreezeAt = t
      trackEvent('ui_freeze', {
        map: this.match?.map || this.selectedMap,
        mode: this.matchModeLabel(),
        value: Math.round(rawDt * 1000)
      })
    }
    if (t - (this.lastHubPingAt || 0) >= 25000 && this.hubSocket?.readyState === WebSocket.OPEN) {
      this.lastHubPingAt = t
      this.pingSentAt = performance.now()
      this.sendHub({ t: 'ping' })
    }
    if (this.playing) {
      if (!this.fpsWindowStart) {
        this.fpsWindowStart = t
        this.fpsFrames = 0
      } else {
        this.fpsFrames++
        const elapsed = t - this.fpsWindowStart
        if (elapsed >= 250) {
          const fps = Math.max(0, Math.round((this.fpsFrames * 1000) / elapsed))
          const text = String(fps)
          const state = fps >= 50 ? 'good' : fps >= 30 ? 'mid' : 'low'
          if (text !== this.lastFpsText) {
            this.lastFpsText = text
            const valEl = byId('fps-val')
            if (valEl) valEl.textContent = text
          }
          if (state !== this.lastFpsState) {
            this.lastFpsState = state
            const fpsEl = byId('fps')
            if (fpsEl) {
              fpsEl.classList.toggle('is-mid', state === 'mid')
              fpsEl.classList.toggle('is-low', state === 'low')
            }
          }
          this.fpsFrames = 0
          this.fpsWindowStart = t
          if (fps > 0 && fps <= 360) {
            if (fps < 28 && t - (this.lastFpsDropAt || 0) > 10000) {
              this.lastFpsDropAt = t
              trackEvent('fps_drop', {
                map: this.match?.map || this.selectedMap,
                mode: this.matchModeLabel(),
                value: fps,
                meta: { quality: this.view.quality }
              })
            }
            this.fpsTelSum = (this.fpsTelSum || 0) + fps
            this.fpsTelCount = (this.fpsTelCount || 0) + 1
            this.fpsTelMin = this.fpsTelMin ? Math.min(this.fpsTelMin, fps) : fps
            if (!this.fpsTelAt) this.fpsTelAt = t
            if (t - this.fpsTelAt >= 20000 && this.fpsTelCount >= 4) {
              trackEvent('fps_sample', {
                map: this.match?.map || this.selectedMap,
                mode: this.matchModeLabel(),
                value: Math.round(this.fpsTelSum / this.fpsTelCount),
                meta: { minFps: this.fpsTelMin, quality: this.view.quality }
              })
              this.fpsTelSum = 0
              this.fpsTelCount = 0
              this.fpsTelMin = 0
              this.fpsTelAt = t
            }
          }
        }
      }
    } else if (this.fpsWindowStart) {
      this.fpsFrames = 0
      this.fpsWindowStart = 0
      this.fpsTelSum = 0
      this.fpsTelCount = 0
      this.fpsTelMin = 0
      this.fpsTelAt = 0
    }
    if (this.queueMode && t - this.lastQueueTick > 500) {
      this.lastQueueTick = t
      this.updateQueueUi()
    }
    if (
      this.match?.mode === 'competitive' &&
      this.match.phase === 'lobby' &&
      this.match.compFill &&
      t - this.lastQueueTick > 500
    ) {
      this.lastQueueTick = t
      const note = competitiveFillNote(this.match, this.now)
      if (note) byId('room-note').textContent = note
    }
    if (!this.match && t >= this.nextList && location.protocol !== 'file:') this.refreshRooms()
    if (!this.match && t - (this.lastSeasonTick || 0) >= 1000) {
      this.lastSeasonTick = t
      updateSeasonCountdown(Date.now())
    }
    this.time += dt
    this.accumulator += dt
    while (this.accumulator >= STEP) {
      this.accumulator -= STEP
      this.step()
    }
    const me = this.watchingMatch ? null : this.practice ? this.player : this.predicted
    const now = this.now
    // Continuous sub-tick render timestamp eliminates 30Hz step judder on 60/120Hz displays for APC convoy & cable cars!
    const renderNow =
      this.practice && this.playing && !this.overlay
        ? this.localTime + this.accumulator * 1000
        : now
    const displayMatch =
      !this.practice && this.match && (this.predictedBoat || this.predictedHeli || this.predictedBomb)
        ? {
            ...this.match,
            ...(this.predictedBoat ? { boat: this.predictedBoat } : {}),
            ...(this.predictedHeli ? { heli: this.predictedHeli } : {}),
            ...(this.predictedBomb ? { bomb: this.predictedBomb } : {})
          }
        : this.match
    const specSnap = this.playing
      ? this.spectator.sync(displayMatch, me, now, this.watchingMatch, this.currentEyePose())
      : { active: false, external: false, mode: 'first', target: null, deadHold: null, candidates: [] }
    if (specSnap.active && !this.wasSpectating) {
      this.controls.clear()
      this.controls.nade = null
      this.lastHud = 0
    } else if (!specSnap.active && this.wasSpectating) {
      this.lastHud = 0
    }
    this.wasSpectating = specSnap.active
    if (specSnap.active && this.watchingMatch && specSnap.mode === 'free' && !this.overlay) {
      const fIn = this.controls.freeCamInput()
      if (fIn.lookX || fIn.lookY) this.spectator.look(fIn.lookX * dt * 520, fIn.lookY * dt * 420)
      this.spectator.stepFreeCam(dt, fIn, displayMatch.map)
      specSnap.freePos = { ...this.spectator.freePos }
      specSnap.freeYaw = this.spectator.freeYaw
      specSnap.freePitch = this.spectator.freePitch
      specSnap.freeSpeed = this.spectator.freeSpeed
    }
    this.specSnapshot = specSnap

    const audioSubj = specSnap.active ? (specSnap.mode === 'free' ? null : specSnap.target) : me
    const audioPos = specSnap.active && specSnap.mode === 'free' ? specSnap.freePos : audioSubj || me
    const inbound =
      displayMatch?.map === 'breakwater' &&
      audioSubj?.hp &&
      isBreakwaterRaider(displayMatch, audioSubj) &&
      !(this.practice && this.overlay)
    this.audio.boatEngine(inbound ? boatThrottle(displayMatch, now) * (audioSubj.riding ? 1 : 0.28) : 0)
    const heliActive =
      displayMatch?.map === 'blacktop' &&
      displayMatch.heli &&
      !displayMatch.heli.destroyed &&
      this.playing &&
      !(this.practice && this.overlay)
    this.audio.heliRotor(heliActive ? displayMatch.heli.rpm ?? 0.5 : 0, !!audioSubj?.inHeli)

    // Alpine Outpost & Blackwater Dam adaptive environmental soundscapes + material footsteps
    const onAlpine = displayMatch?.map === 'alpine' && this.playing && !(this.practice && this.overlay)
    const onBlackwater = displayMatch?.map === 'blackwater' && this.playing && !(this.practice && this.overlay)
    if (onAlpine && audioPos) {
      this.audio.blackwaterAmbience({ active: false })
      const car = cableCarState(displayMatch, renderNow)
      const zoneInfo = alpineZoneAt(audioPos.x, audioPos.y || 0, audioPos.z)
      this.audio.alpineAmbience({
        active: true,
        indoor: zoneInfo.indoor,
        cableSpeed: car.speed || 0,
        inCableCar: !!audioSubj?.inCableCar
      })
      if (car.doorOpen > 0.05 && this.lastDoorRound !== displayMatch.round) {
        this.lastDoorRound = displayMatch.round
        this.audio.play('cable-door')
      }
      if (canWalk(displayMatch) && me?.hp > 0 && !me.inCableCar) {
        if (this.lastStepPos) {
          const moved = Math.hypot(me.x - this.lastStepPos.x, me.z - this.lastStepPos.z)
          const grounded = Math.abs(me.vy || 0) < 0.25
          if (grounded && moved > 0.002 && moved < 2.5) {
            this.stepDist += moved
            const strideLen = me.crouch ? 1.55 : 2.15
            if (this.stepDist >= strideLen) {
              this.stepDist = 0
              this.audio.footstep(zoneInfo.surface)
            }
          }
        }
        this.lastStepPos = { x: me.x, z: me.z }
      } else {
        this.lastStepPos = null
      }
      if (me) this.telemetry.sampleFrame(dt, displayMatch.map, me, zoneInfo.zone, true)
    } else if (onBlackwater && audioPos) {
      this.audio.alpineAmbience({ active: false })
      const conv = apcConvoyState(displayMatch, renderNow)
      const zoneInfo = blackwaterZoneAt(audioPos.x, audioPos.y || 0, audioPos.z)
      this.audio.blackwaterAmbience({
        active: true,
        indoor: zoneInfo.indoor,
        zone: zoneInfo.zone,
        apcSpeed: conv.speed || 0,
        inApc: !!audioSubj?.inApc
      })
      if (conv.doorOpen > 0.05 && this.lastDoorRound !== displayMatch.round) {
        this.lastDoorRound = displayMatch.round
        this.audio.play('apc-door')
      }
      // Surface-specific footsteps (wet asphalt/concrete splash, indoor concrete, steel grate, office tile)
      if (canWalk(displayMatch) && me?.hp > 0 && !me.inApc) {
        if (this.lastStepPos) {
          const moved = Math.hypot(me.x - this.lastStepPos.x, me.z - this.lastStepPos.z)
          const grounded = Math.abs(me.vy || 0) < 0.25
          if (grounded && moved > 0.002 && moved < 2.5) {
            this.stepDist += moved
            const strideLen = me.crouch ? 1.55 : 2.15
            if (this.stepDist >= strideLen) {
              this.stepDist = 0
              this.audio.footstep(zoneInfo.surface)
            }
          }
        }
        this.lastStepPos = { x: me.x, z: me.z }
      } else {
        this.lastStepPos = null
      }
      if (me) this.telemetry.sampleFrame(dt, displayMatch.map, me, zoneInfo.zone, true)
    } else {
      this.audio.alpineAmbience({ active: false })
      this.audio.blackwaterAmbience({ active: false })
      this.lastStepPos = null
      if (displayMatch && me) this.telemetry.sampleFrame(dt, displayMatch.map, me, '', this.playing)
    }

    if (t - (this.lastMusicAt || 0) > 160) {
      this.lastMusicAt = t
      const tension = classifyTension(
        displayMatch,
        me,
        now,
        this.playing && !(this.practice && this.overlay)
      )
      this.audio.updateMusic({ ...tension, round: displayMatch?.round || 0 })
    }
    if (
      (displayMatch?.map === 'blacktop' || displayMatch?.map === 'alpine' || displayMatch?.map === 'blackwater') &&
      displayMatch.bomb
    ) {
      const b = displayMatch.bomb
      if (this.lastBombRound !== displayMatch.round) {
        this.lastBombRound = displayMatch.round
        this.lastBombState = b.state
        this.lastBombPlanter = null
        this.lastBombDefuser = null
        this.lastBombKeyStep = -1
        this.lastBombDefuseStep = -1
      }
      if (this.playing) {
        const watchId = me?.hp ? me.id : specSnap.active && specSnap.mode === 'first' ? specSnap.target?.id : null
        const listener = me?.hp ? me : specSnap.target || specSnap.freePos || me
        const audibleNear = (actorId, fallbackX, fallbackZ, maxDist = 26) => {
          if (actorId && actorId === watchId) return { hear: true, remote: false }
          const actor = displayMatch.players?.find((q) => q.id === actorId)
          const ax = actor ? actor.x : fallbackX
          const az = actor ? actor.z : fallbackZ
          if (!listener || ax == null || az == null) return { hear: true, remote: true }
          const d = Math.hypot((listener.x || 0) - ax, (listener.z || 0) - az)
          return { hear: d <= maxDist, remote: true }
        }

        // Planting cues: satchel latch on start + 7 distinct keypad tones synced to finger animation
        if (b.state === 'carried' && b.planterId) {
          const { hear, remote } = audibleNear(b.planterId, b.x, b.z, 24)
          if (b.planterId !== this.lastBombPlanter) {
            this.lastBombPlanter = b.planterId
            this.lastBombKeyStep = -1
            if (hear) this.audio.play('bomb-plant-start', remote)
          }
          const prog = b.plantProgress || 0
          if (prog >= 0.12 && prog < 0.8) {
            const keyStep = Math.min(6, Math.floor(((prog - 0.12) / 0.66) * 7))
            if (keyStep > this.lastBombKeyStep) {
              this.lastBombKeyStep = keyStep
              if (hear) this.audio.play('bomb-key', remote)
            }
          }
        } else {
          this.lastBombPlanter = null
          this.lastBombKeyStep = -1
        }

        // Defusing cues: multi-tool bypass clamp on start + 4 rhythmic wire-snip ticks
        if (b.state === 'planted' && b.defuserId) {
          const { hear, remote } = audibleNear(b.defuserId, b.x, b.z, 26)
          if (b.defuserId !== this.lastBombDefuser) {
            this.lastBombDefuser = b.defuserId
            this.lastBombDefuseStep = -1
            if (hear) this.audio.play('bomb-defuse-start', remote)
          }
          const dProg = b.defuseProgress || 0
          const defStep = Math.floor(dProg * 4 - 0.35)
          if (defStep >= 0 && defStep <= 3 && defStep > this.lastBombDefuseStep) {
            this.lastBombDefuseStep = defStep
            if (hear) this.audio.play('bomb-defuse-tick', remote)
          }
        } else {
          this.lastBombDefuser = null
          this.lastBombDefuseStep = -1
        }

        // State transitions: planted armed chime, defused power-down chime, detonation blast
        if (b.state === 'planted' && this.lastBombState !== 'planted') {
          this.audio.play('bomb-armed', false)
          this.lastBombBeepAt = t
          if (!this.watchingMatch) {
            this.telemetryMatchPlants = (this.telemetryMatchPlants || 0) + 1
            trackEvent('bomb_plant', {
              map: displayMatch.map,
              mode: this.matchModeLabel(),
              meta: { site: b.site || '' }
            })
          }
        } else if (b.state === 'defused' && this.lastBombState !== 'defused') {
          this.audio.play('bomb-defused', false)
          if (!this.watchingMatch) {
            this.telemetryMatchDefuses = (this.telemetryMatchDefuses || 0) + 1
            trackEvent('bomb_defuse', {
              map: displayMatch.map,
              mode: this.matchModeLabel(),
              meta: { site: b.site || '' }
            })
          }
        } else if (b.state === 'detonated' && this.lastDetonatedRound !== displayMatch.round) {
          this.lastDetonatedRound = displayMatch.round
          this.audio.play('bomb-blast')
          if (!this.watchingMatch) {
            this.telemetryMatchDetonations = (this.telemetryMatchDetonations || 0) + 1
            trackEvent('bomb_detonate', {
              map: displayMatch.map,
              mode: this.matchModeLabel(),
              meta: { site: b.site || '' }
            })
          }
        }
        this.lastBombState = b.state

        if (b.state === 'planted') {
          const left = Math.max(0, (b.detonateAt - now) / 1000)
          const gap = left < 5 ? 240 : left < 12 ? 480 : 950
          if (t - this.lastBombBeepAt >= gap) {
            this.lastBombBeepAt = t
            this.audio.play('bomb-beep')
          }
        }
      }
    }
    if (this.playing && (me || this.watchingMatch) && t - this.lastHud > 82) {
      this.lastHud = t
      if (me?.fallHit && now - me.fallHit.at < 700) {
        this.fallUntil = t + 160
        byId('hit-feedback').textContent = 'Fall damage · ' + me.fallHit.damage + ' HP'
        byId('hit-feedback').classList.remove('head')
      }
      hud(displayMatch, me, now, specSnap, this.practice, this.profile.loadout.reticle, this.controls.nade)
      byId('aim').setAttribute('aria-pressed', String(this.controls.focus))
      byId('crouch').setAttribute('aria-pressed', String(!!me?.crouch))
    }
    if (this.playing && (me || this.watchingMatch)) {
      const aimSubj = me?.hp ? me : specSnap.active && specSnap.mode === 'first' ? specSnap.target : null
      if (aimSubj) {
        const ownAim = !!(me && aimSubj.id === me.id)
        const gear = guns[equipped(aimSubj)],
          heat = heatAt(aimSubj, now),
          airborne = isAirborne(aimSubj, displayMatch),
          moving = ownAim
            ? this.overlay
              ? 0
              : moveSpeedFactor(aimSubj, displayMatch, this.controls.focus)
            : this.view.specSpeed || 0
        const focusNow = ownAim ? this.controls.focus : false
        const isSniper = gear.family === 'Sniper'
        const isMelee = !!gear.melee
        const reticle = byId('reticle')
        if (isMelee) {
          if (this.lastReticleGap !== 0) {
            this.lastReticleGap = 0
            reticle.style.setProperty('--gap', '0px')
          }
          reticle.classList.remove('ar-ads', 'bloom')
          this.scopeUnsteady = false
        } else {
          const spread = spreadAt(gear, heat, focusNow, aimSubj.crouch, airborne, moving)
          const radius = Math.min(
            90,
            (Math.tan(spread) * innerHeight) / (2 * Math.tan((this.view.eye.fov * Math.PI) / 360))
          )
          const rounded = Math.round(radius * 2) / 2
          if (rounded !== this.lastReticleGap) {
            this.lastReticleGap = rounded
            reticle.style.setProperty('--gap', rounded + 'px')
          }
          reticle.classList.toggle('ar-ads', !isSniper && focusNow && !airborne && moving <= 0.05)
          reticle.classList.toggle('bloom', heat > 0.02 || airborne || moving > 0.05)
          this.scopeUnsteady = !!(airborne || moving > 0.08)
        }
      }
    }
    const hitHidden = t >= this.hitUntil
    if (hitHidden !== this.lastHitHidden) {
      this.lastHitHidden = hitHidden
      byId('hitmark').hidden = hitHidden
    }
    const fbHidden = t >= this.hitUntil && !(this.playing && me?.fallHit && now - me.fallHit.at < 700)
    if (fbHidden !== this.lastFeedbackHidden) {
      this.lastFeedbackHidden = fbHidden
      byId('hit-feedback').hidden = fbHidden
    }
    const dmgHidden = t >= this.hurtUntil
    if (dmgHidden !== this.lastDmgHidden) {
      this.lastDmgHidden = dmgHidden
      byId('damage-direction').hidden = dmgHidden
    }
    const hurtVal = Math.max(0, (Math.max(this.hurtUntil, this.fallUntil || 0) - t) / 270)
    const hurtStr = hurtVal > 0.004 ? hurtVal.toFixed(3) : '0'
    if (hurtStr !== this.lastHurtOpacity) {
      this.lastHurtOpacity = hurtStr
      byId('hurt').style.opacity = hurtStr
    }
    let marketPreview = null
    if (this.marketOpen && this.match && this.player) {
      const activeFinish = this.profile?.loadout?.finish || 'steel'
      const previewFinish = this.marketHoverFinish || this.marketPreviewFinish || activeFinish
      const needThumbs = this.marketThumbDirty || this.marketThumbsFinish !== activeFinish
      if (needThumbs) {
        this.marketThumbDirty = false
        this.marketThumbsFinish = activeFinish
      }
      const previewKnife = this.activeMarketKnifePreview()
      marketPreview = previewKnife
        ? {
            canvas: byId('inspect-3d'),
            knife: previewKnife,
            paintThumbs: needThumbs,
            thumbContainer: byId('loadout'),
            thumbFinish: activeFinish
          }
        : {
            canvas: byId('inspect-3d'),
            gun: this.marketInspectGun ?? (this.player.nextPrimary ?? this.player.primary ?? DEFAULT_PRIMARY),
            finish: previewFinish,
            paintThumbs: needThumbs,
            thumbContainer: byId('loadout'),
            thumbFinish: activeFinish
          }
    } else if (!byId('rewards-modal')?.hidden) {
      const needLkThumbs = !!this.loadoutKnifeThumbDirty
      if (needLkThumbs) this.loadoutKnifeThumbDirty = false
      marketPreview = {
        canvas: byId('loadout-knife-3d'),
        knife: sanitizeKnife(this.loadoutHoverKnife || this.profile?.loadout?.knife),
        paintThumbs: needLkThumbs,
        thumbContainer: byId('knife-grid'),
        knifeOnlyThumbs: true
      }
    }
    this.view.draw({
      match: displayMatch,
      id: this.id,
      me,
      yaw: this.controls.yaw,
      pitch: this.controls.pitch,
      time: this.time,
      dt,
      move: this.overlay || !me ? 0 : moveSpeedFactor(me, displayMatch, this.controls.focus),
      focus: this.controls.focus,
      now: renderNow,
      heldNade: this.controls.nade,
      spectator: specSnap,
      marketPreview,
      onBoatTurn: (dyaw) => {
        this.controls.yaw = Math.atan2(
          Math.sin(this.controls.yaw + dyaw),
          Math.cos(this.controls.yaw + dyaw)
        )
        return this.controls.yaw
      }
    })
    const scoped = !!this.view.scoped
    if (scoped !== this.lastScoped) {
      this.lastScoped = scoped
      byId('scope').hidden = !scoped
      byId('reticle').classList.toggle('is-scoped', scoped)
    }
    if (scoped) {
      byId('scope').classList.toggle('is-unsteady', !!this.scopeUnsteady)
    }
    const cinVal = this.view.cinematicFade || 0
    const cinStr = cinVal > 0.004 ? cinVal.toFixed(3) : '0'
    if (cinStr !== this.lastCinOpacity) {
      this.lastCinOpacity = cinStr
      const cinFade = byId('cinematic-fade')
      if (cinFade) cinFade.style.opacity = cinStr
    }
    const flashVal = this.playing ? this.view.flashOverlay || 0 : 0
    const flashStr = flashVal > 0.004 ? flashVal.toFixed(3) : '0'
    if (flashStr !== this.lastFlashOpacity) {
      this.lastFlashOpacity = flashStr
      const flashEl = byId('flash')
      if (flashEl) flashEl.style.opacity = flashStr
    }
    const smokeVal = this.playing ? this.view.smokeVeil || 0 : 0
    const smokeStr = smokeVal > 0.004 ? Math.min(1, smokeVal * 1.08).toFixed(3) : '0'
    if (smokeStr !== this.lastSmokeOpacity) {
      this.lastSmokeOpacity = smokeStr
      const smokeEl = byId('smoke-veil')
      if (smokeEl) smokeEl.style.opacity = smokeStr
    }
  }
}

export async function startArena() {
  document.title = 'Port Calder Arena — Nightshift'
  const root = makeScreen()
  try {
    // Surface tiles load on-demand per map (Drydock & Blackwater need 0 .webp tiles) so Home UI is instant!
    new ArenaGame(root)
  } catch (error) {
    console.error(error)
    root.innerHTML =
      '<section class="ar-unavailable"><h2>Port Calder arena</h2><p>Enable WebGL 2 and hardware acceleration, then reload to play.</p><button class="ar-btn ar-secondary">Back to city</button></section>'
    root.querySelector('button').onclick = backToCity
  }
}
