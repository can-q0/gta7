import './arena.css'
import {
  STEP,
  addFighter,
  configureSquads,
  arenaMap,
  canWalk,
  advanceMatch,
  applyInput,
  newMatch,
  selectPrimary,
  heatAt,
  spreadAt,
  equipped,
  guns,
  readyUp,
  walk
} from '../../shared/arena.js'
import { boatThrottle } from '../../shared/breakwater.js'
import { cloudOrigin, siteOrigin, validCode } from '../../shared/network.js'
import { loadSurfaceTextures } from '../surface-materials.js'
import { icon } from '../icons.js'
import { ArenaView, colors, drawPlan } from './view.js'
import { ArenaControls } from './controls.js'
import { ArenaBots } from '../../shared/arena-bots.js'
import { ArenaAudio } from './audio.js'
import {
  byId,
  hud,
  makeScreen,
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
    this.selectedMap = arenaMap(new URL(location.href).searchParams.get('map')).id
    this.view = new ArenaView(byId('world'), this.selectedMap)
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
      byId('name').value = localStorage.getItem('arena.callsign') || ''
    } catch {}
    byId('name').addEventListener('input', () => {
      try {
        localStorage.setItem('arena.callsign', byId('name').value)
      } catch {}
    })
    byId('live-level').addEventListener('change', (e) =>
      this.changeSquads({ t: 'botLevel', level: e.target.value })
    )
    this.syncSound()
    root.addEventListener('click', (e) => {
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
        this.finishMarket()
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
    })
    const code = new URL(location.href).searchParams.get('arena')
    if (code && code !== '1') {
      byId('code').value = code
      this.notice('Choose your name, then join the room.')
    }
    requestAnimationFrame((t) => this.frame(t))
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
  finishMarket() {
    const confirm = this.confirmingLoadout
    this.confirmingLoadout = false
    this.setMarket(false, true)
    if (confirm) this.commitReady()
  }
  setMarket(open, capture = false) {
    this.marketOpen = open
    this.controls.clear()
    this.refreshMarket()
    if (!open && capture && this.playing) this.controls.capture()
  }
  refreshMarket() {
    if (!this.match) return
    loadoutHud(this.match, this.player, this.marketOpen, this.confirmingLoadout)
    byId('hud').classList.toggle('arming', this.marketOpen)
    this.controls.syncCursor()
  }
  action(key) {
    if (key === 'finish-market') return this.finishMarket()
    if (key === 'market' && this.match) {
      this.confirmingLoadout = false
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
    if (key === 'offline') this.startOffline()
    if (key === 'create') this.create()
    if (key === 'ready') this.ready()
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
    this.confirmingLoadout = this.marketOpen = this.readyMarketShown = false
    this.match = this.predicted = null
    this.code = this.id = ''
    this.practice = false
    this.bots = null
    this.pending = []
    this.batch = []
    this.overlay = ''
    this.controls.clear()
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
    try {
      history.replaceState(null, '', arenaUrl('1', this.selectedMap))
    } catch {}
  }
  startOffline() {
    this.home()
    this.practice = true
    this.localTime = 0
    this.id = 'local'
    this.match = newMatch(this.selectedMap)
    addFighter(this.match, this.id, 0, byId('name').value)
    this.match.hostId = this.id
    this.bots = new ArenaBots()
    this.sync(undefined, 0)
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
    const epoch = ++this.epoch
    this.request = new AbortController()
    const timer = setTimeout(() => this.request?.abort(), 12000)
    this.setBusy(true)
    this.notice('Creating room…')
    try {
      const res = await fetch(
        base + '/api/arenas?map=' + this.selectedMap + (byId('listed').checked ? '&listed=1' : ''),
        {
          method: 'POST',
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
    this.connect(code)
  }
  connect(code) {
    const url = new URL('/api/arenas/' + code + '/socket', base)
    url.searchParams.set('arsenal', '2')
    url.searchParams.set('maps', '3')
    url.searchParams.set('name', byId('name').value)
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    const ws = (this.socket = new WebSocket(url))
    this.code = code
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
  ready() {
    const s = this.match,
      p = this.player
    if (!s || !p) return
    if (!p.ready) {
      this.confirmingLoadout = true
      this.setMarket(true)
      return
    }
    this.commitReady()
  }
  commitReady() {
    const s = this.match,
      p = this.player
    this.readyMarketShown = !p.ready
    if (!p.ready) this.controls.capture()
    else if (document.pointerLockElement) document.exitPointerLock()
    if (this.practice) {
      const phase = s.phase,
        round = s.round
      readyUp(s, p, !p.ready, this.now)
      this.sync(phase, round)
    } else if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify({ t: 'ready', ready: !p.ready }))
    }
  }
  sync(oldPhase, oldRound) {
    const s = this.match,
      me = this.player
    this.showMap(s.map)
    if (s.round !== oldRound || (!oldPhase && this.playing)) {
      this.controls.clear()
      this.marketOpen =
        !!me.hp &&
        s.round === 1 &&
        s.phase === 'countdown' &&
        (this.readyMarketShown ? this.marketOpen : true)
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
        this.readyMarketShown = false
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
    }
    this.root.classList.toggle('playing', this.playing)
    byId('home').hidden = true
    byId('room').hidden = this.playing
    byId('hud').hidden = !this.playing

    byId('hud').classList.toggle('landing-inbound', s.phase === 'countdown' && canWalk(s))
    this.controls.syncCursor()
    this.refreshMarket()
    if (this.overlay === 'pause') this.updateBotMenu()
    if (!this.playing) roomHud(s, me, this.practice, this.code)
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
    byId('game-mode').textContent = this.practice ? 'Offline match' : 'Room ' + this.code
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
      hud(this.match, me, now, spectating, this.practice)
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
