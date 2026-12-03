import './arena.css'
import {
  STEP,
  addFighter,
  configureSquads,
  arenaMap,
  canWalk,
  advanceMatch,
  applyInput,
  forceStart,
  newMatch,
  selectPrimary,
  heatAt,
  spreadAt,
  equipped,
  guns,
  startMatch,
  walk
} from '../../shared/arena.js'
import {
  DEFAULT_RULES,
  botLevelForRp,
  rankedRivalsFor,
  sanitizeCallsign,
  sanitizeRules
} from '../../shared/ranking.js'
import { boatThrottle } from '../../shared/breakwater.js'
import { cloudOrigin, siteOrigin, validCode } from '../../shared/network.js'
import { loadSurfaceTextures } from '../surface-materials.js'
import { icon } from '../icons.js'
import { ArenaView, colors, drawPlan } from './view.js'
import { ArenaControls } from './controls.js'
import { ArenaBots } from '../../shared/arena-bots.js'
import { ArenaAudio } from './audio.js'
import {
  loadLocalProfile,
  mergeServerProfile,
  saveLocalProfile,
  settleLocalProfile
} from './profile.js'
import {
  byId,
  competitiveFillNote,
  hud,
  makeScreen,
  renderHomeRules,
  renderHubPresence,
  renderProfileCard,
  renderRewardsModal,
  renderRoster,
  roomHud,
  drawReport,
  roomList,
  loadoutHud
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
    this.profile = loadLocalProfile()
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
    this.view = new ArenaView(byId('world'), this.selectedMap)
    this.view.setFinish(this.profile.loadout.finish)
    this.showMap(this.selectedMap)
    this.audio = new ArenaAudio()
    this.controls = new ArenaControls(this)
    this.seq = this.time = this.accumulator = this.localTime = 0
    this.pending = []
    this.batch = []
    this.epoch = 0
    this.last = performance.now()
    this.lastHud = this.hitUntil = this.hurtUntil = 0
    this.overlay = ''
    this.receivedHits = []
    this.nextList = 0
    byId('rooms').textContent =
      location.protocol === 'file:'
        ? 'Online rooms are available on the game server.'
        : 'Finding rooms…'
    try {
      const storedName = localStorage.getItem('arena.callsign')
      byId('name').value = storedName || this.profile.name || ''
      if (storedName) this.profile = { ...this.profile, name: sanitizeCallsign(storedName, this.profile.name) }
    } catch {
      byId('name').value = this.profile.name || ''
    }
    byId('name').addEventListener('input', () => {
      try {
        localStorage.setItem('arena.callsign', byId('name').value)
      } catch {}
    })
    byId('name').addEventListener('change', () => {
      this.saveCallsign(byId('name').value)
    })
    byId('live-level').addEventListener('change', (e) =>
      this.changeSquads({ t: 'botLevel', level: e.target.value })
    )
    this.syncSound()
    renderHomeRules(this.friendlyRules)
    this.refreshProfileUi()
    this.refreshHubUi()

    root.addEventListener('click', (e) => {
      const equip = e.target.closest('[data-equip]')?.dataset.equip
      if (equip) {
        const [kind, id] = equip.split(':')
        this.equipReward(kind, id)
        return
      }
      const map = e.target.closest('[data-map]')?.dataset.map
      if (map && !this.match && !this.busy) {
        this.selectedMap = arenaMap(map).id
        this.showMap(this.selectedMap)
        const url = arenaUrl('1', this.selectedMap)
        history.replaceState(null, '', url)
        return
      }
      const choice = e.target.closest('[data-primary]')
      if (choice && this.match && this.marketOpen) {
        if (this.match.phase === 'countdown') this.controls.capture()
        const primary = Number(choice.dataset.primary)
        if (this.practice) {
          selectPrimary(this.match, this.player, primary)
        } else if (this.socket?.readyState === WebSocket.OPEN)
          this.socket.send(JSON.stringify({ t: 'loadout', primary, round: this.match.round }))
        this.setMarket(false, true)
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
      const action = e.target.closest('[data-arena]')?.dataset.arena
      const room = e.target.closest('[data-room]')?.dataset.room
      if (room) this.join(room)
      else if (action) this.action(action)
    })
    root.addEventListener('change', (e) => {
      const ruleAttr = e.target.dataset?.rule
      if (!ruleAttr) return
      const [scope, key] = ruleAttr.split(':')
      const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value
      this.onRuleChange(scope, key, value)
    })
    byId('join-form').onsubmit = (e) => {
      e.preventDefault()
      this.join(byId('code').value)
    }
    addEventListener('resize', () => this.view.resize())
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.audio.boatEngine(0)
    })
    addEventListener('pagehide', () => {
      this.audio.boatEngine(0)
      this.socket?.close(1000, 'Page closed')
      this.hubSocket?.close(1000, 'Page closed')
    })
    this.connectHub()
    const code = new URL(location.href).searchParams.get('arena')
    if (code && code !== '1') {
      byId('code').value = code
      this.notice('Choose your name, then join the room.')
    }
    requestAnimationFrame((t) => this.frame(t))
  }
  refreshProfileUi() {
    renderProfileCard(this.profile)
    this.view.setFinish(this.profile.loadout.finish)
    if (!byId('rewards-modal').hidden) renderRewardsModal(this.profile)
  }
  refreshHubUi() {
    renderHubPresence(this.presence, this.profile)
    this.updateQueueUi()
  }
  setModeTab(mode) {
    this.homeMode = mode
    const comp = mode === 'competitive'
    byId('tab-comp').classList.toggle('is-active', comp)
    byId('tab-comp').setAttribute('aria-selected', String(comp))
    byId('tab-friendly').classList.toggle('is-active', !comp)
    byId('tab-friendly').setAttribute('aria-selected', String(!comp))
    byId('panel-comp').hidden = !comp
    byId('panel-friendly').hidden = comp
    this.notice('')
  }
  setHubTab(tab) {
    this.hubTab = tab
    for (const key of ['rooms', 'online', 'ranks']) {
      byId('hub-' + key).hidden = key !== tab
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
    url.searchParams.set('key', this.profile.key)
    url.searchParams.set('name', byId('name').value || this.profile.name)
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
        if (m.profile) {
          this.profile = mergeServerProfile(this.profile, m.profile, m.history)
          this.refreshProfileUi()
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
      } else if (m.t === 'matched' && validCode(m.code)) {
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
      if (this.queueMode) {
        this.queueMode = null
        this.updateQueueUi()
      }
      this.hubRetry = setTimeout(() => this.connectHub(), 4000)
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
    byId('comp-idle').hidden = searching && this.queueMode === 'competitive'
    byId('queue-box').hidden = !searching
    if (!searching) return
    if (this.queueMode === 'friendly') this.setModeTab('competitive')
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
    byId('queue-fill').hidden = !isComp
  }
  startQueue(mode) {
    if (this.busy) return
    if (location.protocol === 'file:') {
      if (mode === 'competitive') {
        this.notice('Offline build: starting a local Competitive match against Ranked Rivals.')
        this.startRankedRivals()
      } else {
        this.notice('Offline build: online matchmaking requires npm run dev or the hosted game.')
      }
      return
    }
    if (!this.sendHub({ t: 'queue', mode })) {
      this.connectHub()
      this.notice(
        mode === 'competitive'
          ? 'Connecting to matchmaker… You can also jump right into Ranked vs Rivals.'
          : 'Connecting to matchmaker… Try again in a moment.'
      )
      return
    }
    this.queueMode = mode
    this.queuedAt = performance.now()
    if (mode === 'competitive') this.setModeTab('competitive')
    this.notice('')
    this.updateQueueUi()
  }
  cancelQueue() {
    this.queueMode = null
    this.queuedAt = 0
    this.sendHub({ t: 'cancel' })
    this.updateQueueUi()
  }
  async saveCallsign(raw) {
    const name = sanitizeCallsign(raw, this.profile.name)
    this.profile = { ...this.profile, name }
    saveLocalProfile(this.profile)
    this.refreshProfileUi()
    this.refreshHubUi()
    if (location.protocol !== 'file:') {
      try {
        const res = await fetch(base + '/api/hub/profile', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key: this.profile.key, name })
        })
        if (res.ok) {
          const { profile } = await res.json()
          this.profile = mergeServerProfile(this.profile, profile)
          this.refreshProfileUi()
        }
      } catch {}
    }
  }
  async equipReward(kind, id) {
    const patch = { [kind]: id }
    this.profile = { ...this.profile, loadout: { ...this.profile.loadout, ...patch } }
    saveLocalProfile(this.profile)
    this.refreshProfileUi()
    if (location.protocol !== 'file:') {
      try {
        const res = await fetch(base + '/api/hub/profile', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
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
  showMap(id) {
    const map = arenaMap(id)
    if (this.displayMap === map.id) return
    this.displayMap = map.id
    this.view.setMap(map.id)
    document.title = map.name + ' Arena — Nightshift'
    byId('world').setAttribute('aria-label', map.name + ' first-person arena')
    byId('map-title').textContent = map.name.toUpperCase()
    byId('map-rules').textContent =
      map.id === 'breakwater'
        ? 'Land by speedboat or defend the piers. First team to five rounds wins.'
        : 'One life per round. First team to five wins.'
    for (const button of this.root.querySelectorAll('[data-map]'))
      button.setAttribute('aria-pressed', String(button.dataset.map === map.id))
    for (const el of this.root.querySelectorAll('[data-map-name]')) el.textContent = map.name
    byId('ember-name').textContent = map.teams[0].toUpperCase()
    byId('tide-name').textContent = map.teams[1].toUpperCase()
    drawPlan(byId('plan'), { map: map.id }, null)
  }
  syncSound() {
    byId('audio').innerHTML = icon(this.audio.muted ? 'mute' : 'sound')
    byId('audio').setAttribute('aria-label', this.audio.muted ? 'Enable sound' : 'Mute sound')
  }
  notice(text) {
    byId('notice').textContent = text
  }
  setBusy(busy) {
    this.busy = busy
    this.root.querySelector('[data-arena="create"]').disabled = busy
    byId('join-form').querySelector('button').disabled = busy
  }
  setMarket(open, capture = false) {
    this.marketOpen = open
    this.controls.clear()
    this.refreshMarket()
    if (!open && capture && this.playing) this.controls.capture()
  }
  refreshMarket() {
    if (!this.match) return
    loadoutHud(this.match, this.player, this.marketOpen)
    byId('hud').classList.toggle('arming', this.marketOpen)
    this.controls.syncCursor()
  }
  action(key) {
    if (key === 'finish-market') return this.setMarket(false, true)
    if (key === 'market' && this.match) {
      if (this.overlay) this.resume(false)
      return this.setMarket(!this.marketOpen, true)
    }
    if (key === 'city') return backToCity()
    if (key === 'sound') {
      this.audio.toggle()
      this.syncSound()
      return
    }
    this.audio.unlock()
    if (key === 'mode-competitive') this.setModeTab('competitive')
    if (key === 'mode-friendly') this.setModeTab('friendly')
    if (key === 'hub-rooms') this.setHubTab('rooms')
    if (key === 'hub-online') this.setHubTab('online')
    if (key === 'hub-ranks') this.setHubTab('ranks')
    if (key === 'rewards') {
      renderRewardsModal(this.profile)
      byId('rewards-modal').hidden = false
      return
    }
    if (key === 'close-rewards') {
      byId('rewards-modal').hidden = true
      return
    }
    if (key === 'queue-competitive') this.startQueue('competitive')
    if (key === 'queue-friendly') this.startQueue('friendly')
    if (key === 'cancel-queue') this.cancelQueue()
    if (key === 'solo-ranked') this.startRankedRivals()
    if (key === 'next-ranked') {
      const wasPractice = this.practice
      this.home()
      if (wasPractice) this.startRankedRivals()
      else this.startQueue('competitive')
    }
    if (key === 'offline') this.startOffline()
    if (key === 'create') this.create()
    if (key === 'start') this.start()
    if (key === 'copy') this.copy()
    if (key === 'leave') this.home()
    if (key === 'menu' || key === 'board') this.menu(key === 'board' ? 'board' : 'pause')
    if (key === 'resume') this.resume(true)
    if (key === 'swap') this.controls.gun = 1 - this.controls.gun
    if (key === 'reload') this.controls.reload = true
    if (key === 'jump') this.controls.jump = true
    if (key === 'refresh') this.refreshRooms()
    if (key === 'aim') this.controls.focus = !this.controls.focus
    if (key === 'crouch') this.controls.crouchToggle = !this.controls.crouchToggle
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
      const signature = JSON.stringify(rooms)
      if (signature !== this.listSignature) roomList(rooms)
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
    this.match = this.predicted = null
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
    byId('overlay').hidden = byId('room').hidden = byId('hud').hidden = true
    byId('home').hidden = false
    this.root.classList.remove('playing')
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
  startOffline() {
    this.cancelQueue()
    this.home()
    this.practice = true
    this.localTime = 0
    this.id = 'local'
    this.match = newMatch(this.selectedMap, { mode: 'friendly', rules: this.friendlyRules })
    addFighter(this.match, this.id, 0, byId('name').value || this.profile.name, undefined, {
      key: this.profile.key,
      rp: this.profile.rp,
      finish: this.profile.loadout.finish,
      title: this.profile.loadout.title
    })
    this.bots = new ArenaBots()
    this.sync(undefined, 0)
  }
  async startRankedRivals() {
    if (this.busy) return
    this.cancelQueue()
    const teamSize = Number(byId('rival-size')?.value) === 1 ? 1 : 2
    let ticket = null
    let rivals = null
    if (location.protocol !== 'file:') {
      this.setBusy(true)
      this.notice('Matching with ranked rivals…')
      try {
        const res = await fetch(base + '/api/hub/solo-ranked', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key: this.profile.key, teamSize })
        })
        if (res.ok) {
          const data = await res.json()
          ticket = data.ticket
          rivals = data.rivals
          if (data.profile) this.profile = mergeServerProfile(this.profile, data.profile)
        }
      } catch {
        /* fallback to local ranked rivals */
      } finally {
        this.setBusy(false)
      }
    }
    if (!rivals) rivals = rankedRivalsFor(this.profile.rp, teamSize, byId('name').value || this.profile.name)
    this.home()
    this.practice = true
    this.soloTicket = ticket
    this.localTime = 0
    this.id = 'local'
    this.match = newMatch(this.selectedMap, { mode: 'competitive' })
    addFighter(this.match, this.id, 0, byId('name').value || this.profile.name, 0, {
      key: this.profile.key,
      rp: this.profile.rp,
      finish: this.profile.loadout.finish,
      title: this.profile.loadout.title
    })
    for (const r of rivals) {
      const botFighter = addFighter(this.match, r.id, 0, r.name, r.team, {
        rp: r.rp,
        finish: r.finish,
        title: r.title
      })
      if (botFighter) botFighter.bot = r.level || botLevelForRp(r.rp)
    }
    this.bots = new ArenaBots()
    this.sendHub({ t: 'status', status: 'in-match', mode: 'competitive' })
    forceStart(this.match, 0)
    this.sync('lobby', 0)
    this.controls.capture()
  }
  async settlePracticeRanked() {
    const s = this.match,
      me = this.player
    if (!s || !me || s.mode !== 'competitive' || this.localSettlement) return
    const enemies = s.players.filter((p) => p.team !== me.team)
    const opponentAvgRp = enemies.length
      ? Math.round(enemies.reduce((a, p) => a + p.rp, 0) / enemies.length)
      : this.profile.rp
    const elimAvgRp = me.elimCount > 0 ? Math.round(me.elimRpSum / me.elimCount) : opponentAvgRp
    const payload = {
      ticket: this.soloTicket,
      key: this.profile.key,
      frags: me.frags,
      deaths: me.deaths,
      myScore: s.score[me.team],
      oppScore: s.score[1 - me.team],
      elimAvgRp
    }
    let settled = false
    if (this.soloTicket && location.protocol !== 'file:') {
      try {
        const res = await fetch(base + '/api/hub/solo-ranked/complete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        })
        if (res.ok) {
          const data = await res.json()
          this.localSettlement = data.settlement
          this.profile = mergeServerProfile(this.profile, data.profile, data.history)
          settled = true
        }
      } catch {}
    }
    this.soloTicket = null
    if (!settled) {
      const { settlement, profile } = settleLocalProfile(this.profile, {
        opponentAvgRp,
        elimAvgRp,
        frags: me.frags,
        deaths: me.deaths,
        won: s.winner === me.team,
        draw: s.winner < 0,
        myScore: s.score[me.team],
        oppScore: s.score[1 - me.team]
      })
      this.localSettlement = settlement
      this.profile = profile
    }
    me.rp = this.profile.rp
    me.rank = this.profile.rank.label
    me.tier = this.profile.rank.id
    this.refreshProfileUi()
    roomHud(s, me, this.practice, this.code, this.localSettlement)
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
      this.overlay !== 'pause' || this.match.hostId !== this.id || !bots.length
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
    try {
      const res = await fetch(
        base + '/api/arenas?map=' + this.selectedMap + (byId('listed').checked ? '&listed=1' : ''),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'friendly',
            map: this.selectedMap,
            rules: this.friendlyRules,
            publicMatch: byId('listed').checked
          }),
          signal: this.request.signal
        }
      )
      if (!res.ok) throw new Error()
      const { code } = await res.json()
      if (!validCode(code)) throw new Error()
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
    this.connect(code)
  }
  connect(code) {
    const url = new URL('/api/arenas/' + code + '/socket', base)
    url.searchParams.set('arsenal', '2')
    url.searchParams.set('maps', '4')
    url.searchParams.set('key', this.profile.key)
    url.searchParams.set('name', byId('name').value || this.profile.name)
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    const ws = (this.socket = new WebSocket(url))
    this.code = code
    this.localSettlement = null
    this.setBusy(true)
    this.notice('Joining arena…')
    this.deadline = setTimeout(() => ws.close(4000, 'Connection timed out.'), 12000)
    ws.onmessage = (e) => {
      if (ws !== this.socket) return
      const m = JSON.parse(e.data)
      if (m.t === 'welcome') {
        this.id = m.id
        return
      }
      if (m.t !== 'arena' || !this.id) return
      clearTimeout(this.deadline)
      const phase = this.match?.phase,
        round = this.match?.round
      this.offset = m.now - performance.now()
      this.match = m.match
      const p = this.player
      if (!p) return
      if (this.busy) {
        this.setBusy(false)
        this.notice('')
        history.replaceState(null, '', arenaUrl(code, arenaMap(this.match.map).id))
        this.sendHub({ t: 'status', status: 'in-match', mode: this.match.mode, roomCode: code })
      }
      const settled = this.match.settlement?.[this.id]
      if (settled?.profile && phase !== 'finished') {
        this.profile = mergeServerProfile(this.profile, settled.profile)
        this.refreshProfileUi()
      }
      this.sync(phase, round)
      this.predicted = { ...p }
      this.pending = this.pending.filter((cmd) => cmd.seq > p.ack && cmd.round === this.match.round)
      if (canWalk(this.match) && p.hp)
        for (const cmd of this.pending)
          walk(this.predicted, cmd, this.match, Math.max(m.now, cmd.at))
      this.effects(m.events)
    }
    ws.onclose = (e) => {
      if (ws !== this.socket) return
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
    byId('room-note').textContent = copied
      ? 'Invite link copied.'
      : 'Select and copy this invite link.'
  }
  start() {
    const s = this.match,
      p = this.player
    if (this.practice && s?.mode === 'competitive' && s.phase === 'finished') {
      this.startRankedRivals()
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
    this.showMap(s.map)
    if (s.round !== oldRound || (!oldPhase && this.playing)) {
      this.controls.clear()
      this.marketOpen = false
      this.controls.yaw = me.yaw
      this.controls.pitch = me.pitch
      this.controls.gun = me.gun
      this.batch = []
      this.pending = []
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
      if (!this.playing) {
        this.overlay = ''
        this.controls.clear()
        byId('overlay').hidden = true
        if (document.pointerLockElement) document.exitPointerLock()
      } else if (!oldPhase || ['lobby', 'finished'].includes(oldPhase)) {
        byId('world').focus({ preventScroll: true })
      }
      if (s.phase === 'finished' && this.practice && s.mode === 'competitive') {
        this.settlePracticeRanked()
      }
    }
    this.root.classList.toggle('playing', this.playing)
    byId('home').hidden = true
    byId('room').hidden = this.playing
    byId('hud').hidden = !this.playing

    byId('hud').classList.toggle('landing-inbound', s.phase === 'countdown' && canWalk(s))
    this.controls.syncCursor()
    this.refreshMarket()
    if (this.overlay === 'pause') this.updateBotMenu()
    if (!this.playing) roomHud(s, me, this.practice, this.code, this.localSettlement, this.now)
    if (this.overlay === 'board' || this.overlay === 'tab')
      renderRoster(byId('score-list'), s, this.id, true)
  }
  menu(mode) {
    if (!this.playing) return
    this.setMarket(false)
    this.overlay = mode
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
    byId('game-mode').textContent =
      this.match.mode === 'competitive'
        ? this.practice
          ? 'Competitive · Ranked Rivals'
          : 'Competitive · Ranked'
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
    this.controls.syncCursor()
    byId('overlay').hidden = true
    this.controls.clear()
    byId('world').focus({ preventScroll: true })
    if (capture) this.controls.capture()
  }
  effects(events) {
    for (const e of events || []) {
      const local = e.id === this.id
      this.view.shot(e, local)
      this.audio.play(guns[e.weapon ?? e.gun].family, !local)
      if (e.hit && local) {
        const head = e.impact?.zone === 'head'
        this.hitUntil = performance.now() + (e.out ? 620 : 390)
        const feedback = head ? 'Headshot' : 'Body hit'
        byId('hit-feedback').textContent = [feedback, e.impact?.damage, e.out ? 'Elimination' : '']
          .filter(Boolean)
          .join('  ·  ')
        byId('hit-feedback').classList.toggle('head', head)
        byId('hitmark').classList.toggle('head', head)
        this.audio.play(head ? 'head' : 'hit')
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
      if (e.out) {
        const shooter = this.match.players.find((p) => p.id === e.id),
          victim = this.match.players.find((p) => p.id === e.hit)
        if (!shooter || !victim) continue
        const row = document.createElement('div'),
          a = document.createElement('span'),
          b = document.createElement('span')
        a.textContent = shooter.name
        b.textContent = victim.name
        a.style.color = colors[shooter.team]
        b.style.color = colors[victim.team]
        row.innerHTML = icon(e.gun ? 'pulse' : 'ion')
        row.prepend(a)
        row.append(b)
        byId('feed').append(row)
        setTimeout(() => row.remove(), 4500)
      }
    }
  }
  step() {
    if (!this.playing || (this.practice && this.overlay)) return
    const s = this.match,
      p = this.player
    if (p.primaryLost) this.controls.gun = 1
    const cmd = this.controls.command(s.round, ++this.seq)
    if (this.marketOpen)
      Object.assign(cmd, { forward: 0, side: 0, fire: false, jump: false, reload: false })
    this.moving = !!(cmd.forward || cmd.side) && canWalk(s) && p.hp > 0
    if (this.practice) {
      const prev = s.phase,
        round = s.round,
        events = []
      this.localTime += STEP * 1000
      advanceMatch(s, this.now)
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
      if (this.predicted && canWalk(s) && p.hp) walk(this.predicted, cmd, s, cmd.at)
      this.pending.push(cmd)
      this.batch.push(cmd)
      if (this.batch.length >= 2) {
        this.socket.send(JSON.stringify({ t: 'input', steps: this.batch }))
        this.batch = []
      }
    }
  }
  frame(t) {
    requestAnimationFrame((next) => this.frame(next))
    const dt = Math.min(0.14, Math.max(0, (t - this.last) / 1000))
    if (!this.playing && dt < 1 / 24) return
    this.last = t
    if (document.hidden) return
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
    this.time += dt
    this.accumulator += dt
    while (this.accumulator >= STEP) {
      this.accumulator -= STEP
      this.step()
    }
    const me = this.practice ? this.player : this.predicted
    const now = this.now
    const inbound =
      this.match?.map === 'breakwater' && me?.hp && !me.team && !(this.practice && this.overlay)
    this.audio.boatEngine(inbound ? boatThrottle(this.match, now) * (me.riding ? 1 : 0.28) : 0)
    if (this.playing && me && t - this.lastHud > 82) {
      this.lastHud = t
      const spectating = this.match.players.find(
        (p) => p.id !== this.id && p.team === me.team && p.hp
      )
      if (me.fallHit && now - me.fallHit.at < 700) {
        this.fallUntil = t + 160
        byId('hit-feedback').textContent = 'Fall damage · ' + me.fallHit.damage + ' HP'
        byId('hit-feedback').classList.remove('head')
      }
      hud(this.match, me, now, spectating, this.practice, this.profile.loadout.reticle)
      byId('reticle').classList.toggle('ar-ads', this.controls.focus)
      byId('aim').setAttribute('aria-pressed', String(this.controls.focus))
      byId('crouch').setAttribute('aria-pressed', String(!!me.crouch))
    }
    if (this.playing && me) {
      const gear = guns[equipped(me)],
        heat = heatAt(me, now)
      const spread = spreadAt(gear, heat, this.controls.focus, me.crouch)
      const radius =
        (Math.tan(spread) * innerHeight) / (2 * Math.tan((this.view.eye.fov * Math.PI) / 360))
      byId('reticle').style.setProperty('--gap', Math.min(90, radius) + 'px')
      byId('reticle').classList.toggle('bloom', heat > 0.02)
    }
    byId('hitmark').hidden = t >= this.hitUntil
    byId('hit-feedback').hidden =
      t >= this.hitUntil && !(this.playing && me?.fallHit && now - me.fallHit.at < 700)
    byId('damage-direction').hidden = t >= this.hurtUntil
    byId('hurt').style.opacity = String(
      Math.max(0, (Math.max(this.hurtUntil, this.fallUntil || 0) - t) / 270)
    )
    this.view.draw({
      match: this.match,
      id: this.id,
      me,
      yaw: this.controls.yaw,
      pitch: this.controls.pitch,
      time: this.time,
      dt,
      move: this.moving && !this.overlay,
      focus: this.controls.focus,
      now
    })
    byId('scope').hidden = !this.view.scoped
  }
}

export async function startArena() {
  document.title = 'Port Calder Arena — Nightshift'
  const root = makeScreen()
  byId('home').inert = true
  try {
    await Promise.all([loadSurfaceTextures(), document.fonts.load('800 24px Condensed')])
    new ArenaGame(root)
    byId('home').inert = false
  } catch (error) {
    console.error(error)
    root.innerHTML =
      '<section class="ar-unavailable"><h2>Port Calder arena</h2><p>Enable WebGL 2 and hardware acceleration, then reload to play.</p><button class="ar-btn ar-secondary">Back to city</button></section>'
    root.querySelector('button').onclick = backToCity
  }
}
