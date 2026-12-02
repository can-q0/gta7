import { Vector3 } from 'three'
import { Crowd } from './actors.js'
import { RemoteCar } from './remote-car.js'
import { clamp, angleDelta } from './random.js'
import { applyRoomUpdate, capacity, cloudOrigin, crewColors, protocol, validCode } from '../shared/network.js'
import { routesOnFoot, walkerAt } from '../shared/pedestrians.js'
import { fiveDuration } from '../shared/club.js'
import { fiveLift } from './club-floor.js'

const $ = (id) => document.getElementById(id)
const local = ['localhost', '127.0.0.1'].includes(location.hostname)
const base = local ? import.meta.env.VITE_ROOM_ORIGIN || location.origin : cloudOrigin
const keyFor = (code) => 'nightshift.crew.' + code
function playerKey(code, fresh = false) {
  let key
  try {
    if (!fresh) key = sessionStorage.getItem(keyFor(code)) || localStorage.getItem(keyFor(code))
  } catch {}
  if (!key) {
    key = crypto.randomUUID().replaceAll('-', '')
  }
  try {
    sessionStorage.setItem(keyFor(code), key)
    if (!localStorage.getItem(keyFor(code))) localStorage.setItem(keyFor(code), key)
  } catch {}
  return key
}
export function roomLink(code) {
  const url = new URL(local ? location.origin : cloudOrigin)
  url.searchParams.set('room', code)
  return url.href
}
function inputCode(value) {
  let code = value.trim()
  if (/^https?:\/\//i.test(code)) {
    try {
      code = new URL(code).searchParams.get('room') || ''
    } catch {
      return ''
    }
  }
  return code.toUpperCase()
}
export class Multiplayer {
  constructor(game) {
    this.g = game
    this.code = ''
    this.status = 'Solo'
    this.state = null
    this.peers = []
    this.labels = []
    this.crowds = new WeakMap()
    this.remoteCar = new RemoteCar()
    this.scratch = new Vector3()
    this.offset = 0
    this.retry = 0
    this.ready = false
    this.busy = false
  }
  get now() {
    return performance.now() + this.offset
  }
  get time() {
    return this.state ? (this.now - this.state.started) / 1000 : this.g.time
  }
  start() {
    const value = new URL(location.href).searchParams.get('room')
    if (value) this.join(value)
    else if (new URL(location.href).searchParams.get('multiplayer') === 'create') {
      history.replaceState(null, '', location.pathname)
      this.g.ui.open('crew')
      this.create()
    }
    window.addEventListener('pagehide', () => this.socket?.close(1000, 'Page closed'))
    window.addEventListener('pageshow', (e) => {
      if (e.persisted && this.code && !this.ready) this.connect()
    })
  }
  showStatus(status) {
    this.status = status
    const button = $('multiplayer')
    button.textContent = this.ready
      ? 'Crew · ' + (this.peers.length + 1) + '/' + capacity
      : this.code
        ? status.includes('…')
          ? status
          : 'Room offline'
        : 'Multiplayer'
    button.title = this.code ? 'Manage room ' + this.code : 'Play with friends'
    if (this.g.ui.mode === 'crew') this.g.ui.paint()
  }
  async create() {
    if (this.busy || this.code) return
    if (location.protocol === 'file:') {
      location.assign(cloudOrigin + '/?multiplayer=create')
      return
    }
    this.busy = true
    this.showStatus('Opening room…')
    try {
      const res = await fetch(base + '/api/rooms', {
        method: 'POST',
        signal: AbortSignal.timeout(12000)
      })
      if (!res.ok) throw new Error()
      const { code } = await res.json()
      if (!validCode(code)) throw new Error()
      this.busy = false
      this.join(code)
    } catch {
      this.busy = false
      this.showStatus('Could not reach the room server. Try again.')
    }
  }
  join(value) {
    const code = inputCode(value)
    if (!validCode(code)) {
      this.showStatus('Enter the eight-character room code.')
      if (this.g.ui.mode !== 'crew') this.g.ui.open('crew')
      return
    }
    if (location.protocol === 'file:') {
      location.assign(roomLink(code))
      return
    }
    this.code = code
    this.key = playerKey(code)
    const url = new URL(location.href)
    url.hash = ''
    url.searchParams.set('room', code)
    history.replaceState(null, '', url)
    this.g.endTalk()
    this.g.clearKeys()
    this.connect()
  }
  connect() {
    clearTimeout(this.timer)
    clearInterval(this.pump)
    this.ready = false
    this.showStatus(this.retry ? 'Reconnecting…' : 'Joining room…')
    const url = new URL('/api/rooms/' + this.code + '/socket', base)
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    const ws = (this.socket = new WebSocket(url))
    let receivedState = null
    const deadline = setTimeout(() => ws.close(4000, 'Connection timed out.'), 14000)
    ws.onopen = () =>
      ws.send(
        JSON.stringify({
          t: 'hello',
          protocol,
          patches: 1,
          key: this.key,
          recover: !!this.id || performance.getEntriesByType('navigation')[0]?.type === 'reload'
        })
      )
    ws.onmessage = (e) => {
      if (ws !== this.socket) return
      const m = JSON.parse(e.data)
      if (m.t === 'welcome') {
        this.id = m.id
        this.revision = null
        this.offset = 0
        return
      }
      if (m.t === 'error') {
        this.g.ui.toast(m.text)
        return
      }
      if (m.t !== 'state' && m.t !== 'patch') return
      receivedState = applyRoomUpdate(receivedState, m)
      if (!receivedState) {
        ws.close(4000, 'Refreshing room state.')
        return
      }
      clearTimeout(deadline)
      this.receive(receivedState)
      if (!this.ready) {
        this.ready = true
        this.retry = 0
        this.showStatus('Connected')
        this.pump = setInterval(() => this.transmit(), 100)
        if (this.g.ui.mode === 'crew') this.g.ui.close()
        if (!this.g.ui.mode) $('world').focus({ preventScroll: true })
        this.g.ui.toast('Room ' + this.code + ' · You are ' + receivedState.self.name)
      }
    }
    ws.onclose = (e) => {
      clearTimeout(deadline)
      if (ws !== this.socket) return
      clearInterval(this.pump)
      this.ready = false
      this.g.clearKeys()
      if (e.code === 4009 && !this.id && !this.duplicate) {
        // A duplicated tab can inherit its opener's session storage.
        this.duplicate = true
        this.key = playerKey(this.code, true)
        this.connect()
        return
      }
      if ([4002, 4003, 4004, 4009, 4001, 1008].includes(e.code)) {
        this.showStatus(e.reason || 'Room unavailable.')
        if (this.g.ui.mode !== 'crew') this.g.ui.open('crew')
        return
      }
      this.showStatus('Reconnecting…')
      this.timer = setTimeout(
        () => this.connect(),
        Math.min(9000, 600 * 2 ** Math.min(this.retry++, 4))
      )
    }
  }
  leave() {
    const ws = this.socket
    this.socket = null
    clearTimeout(this.timer)
    clearInterval(this.pump)
    ws?.close(1000, 'Left room')
    const url = new URL(location.href)
    url.searchParams.delete('room')
    location.replace(url)
  }
  async copy() {
    const text = roomLink(this.code)
    try {
      await navigator.clipboard.writeText(text)
      this.g.ui.toast('Invite link copied')
    } catch {
      const input = $('room-invite')
      input?.focus()
      input?.select()
    }
  }
  pose() {
    const g = this.g,
      p = g.position
    const body = g.driving ? g.city.car : null
    return {
      t: 'pose',
      rev: this.revision,
      x: +p.x.toFixed(3),
      y: +p.y.toFixed(3),
      z: +p.z.toFixed(3),
      yaw: +(body ? body.root : g.world.hero.root).rotation.y.toFixed(4),
      speed: +(body ? body.speed : g.speed).toFixed(2),
      steer: body?.motion?.steerAngle ?? 0,
      brake: !!body?.motion?.braking,
      slip: body?.motion?.rearSlip ?? 0,
      anim: g.paused || document.hidden ? 'idle' : g.world.hero.anim,
      style: g.danceStyle
    }
  }
  transmit(force = false) {
    if (
      !this.ready ||
      this.socket?.readyState !== WebSocket.OPEN ||
      this.socket.bufferedAmount > 32768
    )
      return
    const now = performance.now()
    if (!this.g.riding) {
      const pose = this.pose()
      const encoded = JSON.stringify(pose)
      if (encoded !== this.lastPose || force) {
        // Time only poses we actually send. Stationary drivers still use the heartbeat.
        this.socket.send(this.g.driving ? JSON.stringify({ ...pose, driveTime: Math.round(now) }) : encoded)
        this.lastPose = encoded
        this.sentAt = now
        return
      }
    }
    if (now - (this.sentAt ?? -Infinity) > 950) {
      this.socket.send('{"t":"ping"}')
      this.sentAt = now
    }
  }
  action(action, fields = {}) {
    if (!this.ready || this.socket?.readyState !== WebSocket.OPEN) {
      this.g.ui.toast(this.status)
      return
    }
    this.transmit()
    this.socket.send(JSON.stringify({ t: 'act', action, rev: this.revision, ...fields }))
  }
  receive(m) {
    const g = this.g,
      p = m.self,
      previous = this.state,
      now = performance.now()
    const sample = m.now - now
    // The least-delayed samples are the best estimate of server time.
    this.offset = this.offset ? Math.max(sample, this.offset - 0.5) : sample
    this.state = m
    this.peers = m.players.filter((q) => q.id !== p.id)
    Object.assign(g, {
      cash: p.cash,
      heat: p.heat,
      energy: p.energy,
      tags: p.tags,
      seen: p.seen,
      show: m.music.show,
      fastUntil: g.time + (p.soda - this.now) / 1000,
      tipsUntil: g.time + (p.fizz - this.now) / 1000
    })
    if (p.weapon !== g.weapon) {
      g.weapon = p.weapon
      g.city?.arcade.equip(g.area === 'street' && !g.inCar ? p.weapon : 0)
    }
    const relocated = this.revision !== p.rev
    if (p.area === 'street' && m.car.driver !== p.id) {
      const driver = m.players.find((player) => player.id === m.car.driver)
      this.remoteCar.record(m.car, m.car.at ?? m.now, driver?.rev, relocated)
    }
    if (relocated) {
      this.revision = p.rev
      g.placeInRoom(p, m.car)
      this.lastPose = null
    }
    g.world.hero.armed = g.area === 'street' && !g.inCar && !!g.weapon
    if (!previous || m.stage !== g.job) {
      g.job = m.stage
      if (g.job) g.waypoint = { area: 'street', id: 'delivery' }
      else if (g.waypoint?.id === 'delivery') g.waypoint = null
      g.route = null
    }
    const seat = m.table.seats[p.id]
    g.round = seat?.hands.length
      ? {
          dealer: m.table.dealer,
          hands: seat.hands,
          active: seat.active,
          payout: seat.payout,
          done: m.table.phase === 'done',
          waiting: seat.active >= seat.hands.length
        }
      : null
    this.syncMusic()
    if (p.area === 'club') {
      if (p.talk != null && g.talking?.id !== p.talk && (p.talk !== previous?.self.talk || relocated)) {
        const npc = g.club.people.actors.find((a) => a.id === p.talk)
        if (npc && !g.ui.mode && !g.travelling) g.startTalk(npc)
        else if (this.ready) this.action('talk', { npc: null })
      }
      const changed =
        p.social?.at !== previous?.self.social?.at ||
        p.social?.npc !== previous?.self.social?.npc ||
        p.social?.kind !== previous?.self.social?.kind
      if (changed || relocated) g.setClubSocial(p.social ?? null)
      if (m.music.dropBeat != null && previous && m.music.dropBeat !== previous.music.dropBeat)
        g.ui.toast('Lux is counting in the drop')
    }
    if (previous?.players.length !== m.players.length) this.showStatus('Connected')
    if (
      ['crew', 'table', 'dispatch', 'dj', 'radio', 'bar'].includes(g.ui.mode) &&
      (!previous ||
        previous.table.version !== m.table.version ||
        previous.self.cash !== p.cash ||
        previous.music.since !== m.music.since ||
        previous.music.show !== m.music.show ||
        previous.stage !== m.stage)
    )
      g.ui.paint()
    for (const e of m.events) this.event(e)
  }
  syncMusic() {
    const g = this.g,
      m = this.state.music
    const changed = g.music.index !== m.track
    if (changed) g.music.choose(m.track)
    g.music.dropBeat = m.dropBeat ?? null
    const beat = Math.max(0, ((this.now - m.since) * g.music.track.bpm) / 60000)
    if (changed || Math.abs(g.music.beat - beat) > 0.19) {
      g.music.beat = beat
      g.music.sync()
    }
  }
  event(e) {
    const g = this.g
    if (e.kind === 'notice') g.ui.toast(e.text)
    if (e.kind === 'noise' && g.area === e.area && g.dist(e.x, e.z) < 75) {
      g.music.cue(e.area === 'club' ? 'cheer' : 'horn')
      if (e.area === 'club') g.cheerUntil = g.time + 3.5
      if (e.id === this.id)
        g.ui.toast(
          e.area === 'club'
            ? 'The crowd cheers back'
            : g.heat
              ? 'Noise complaint · Police alerted'
              : 'Officer Vega hears you',
          1500
        )
    }
    if (e.kind === 'shot' && g.area === 'street') {
      const arcade = g.city.arcade
      if (e.id !== this.id && g.dist(e.origin[0], e.origin[2]) < 165) {
        arcade.emitBolts(e.weapon, e.origin, e.dir)
        g.music.cue(['', 'pulse', 'ion', 'nova'][e.weapon])
      }
      for (const id of e.hits) {
        const target = arcade.targets[id]
        if (target.holder.visible) arcade.burst(target.position, arcade.fx[e.weapon].color, 2)
      }
      for (const id of e.flinches) {
        const a = g.city.people.actors.find((q) => q.id === id)
        if (a) a.flinchUntil = g.time + 0.8
      }
      if (e.id === this.id && e.hits.length) {
        g.music.cue('tag')
        g.ui.toast('Hologram tagged · ' + g.tags + ' total')
      }
    }
  }
  syncStreet(dt) {
    const g = this.g,
      m = this.state,
      c = g.city.car,
      t = this.time
    if (!g.driving) {
      const target = this.remoteCar.sample(this.now) || m.car
      c.root.position.set(target.x, target.y, target.z)
      c.root.rotation.y = target.yaw
      if (c.motion) {
        c.motion.speed = target.speed
        c.motion.steerAngle = target.steer
        c.motion.rearSlip = target.slip || 0
        c.animate(dt, !!target.brake, g.city.tracks, t)
      }
    }
    const cop = g.city.police,
      p = m.police
    cop.root.position.set(p.x, g.ground(p.x, p.z), p.z)
    cop.root.rotation.y = p.yaw
    cop.speed = p.speed
    cop.anim = p.speed > 0.1 ? 'walk' : 'idle'
    g.city.walkers.forEach((w, i) => {
      const r = routesOnFoot[i],
        at = walkerAt(r, t, m.walkers[r.id])
      w.a.root.position.z = at.z
      w.a.root.rotation.y = at.dir > 0 ? 0 : Math.PI
      w.a.speed = at.speed
      w.a.anim = at.speed ? 'walk' : 'idle'
    })
  }
  draw(dt) {
    if (!this.state) return
    const g = this.g,
      world = g.world,
      cam = g.display.camera
    const present = this.peers.filter((p) => p.area === g.area)
    let crowd = this.crowds.get(world)
    if (!crowd && present.length) {
      crowd = new Crowd(world.scene)
      for (let i = 0; i < capacity; i++)
        crowd.add({ id: 101 + i, role: 'player', name: 'Crew', y: -500 })
      crowd.prepare()
      this.crowds.set(world, crowd)
    }
    for (const el of this.labels) if (el) el.hidden = true
    if (crowd) {
      for (const actor of crowd.actors) actor.absent = true
      cam.updateMatrixWorld()
      for (const p of present) {
        const driver = this.state.car.driver === p.id,
          passenger = this.state.car.passenger === p.id,
          actor = crowd.actors[p.slot]
        const pos = actor.root.position
        if (driver || passenger) {
          pos.copy(world.car.root.position)
          actor.root.rotation.y = world.car.root.rotation.y
        } else {
          const snap = actor.peer !== p.id || actor.revision !== p.rev ||
            Math.hypot(pos.x - p.x, pos.z - p.z) > 9
          const k = snap ? 1 : 1 - Math.exp(-dt * 18)
          pos.x += (p.x - pos.x) * k
          pos.z += (p.z - pos.z) * k
          pos.y += (p.y - pos.y) * k
          actor.root.rotation.y += angleDelta(actor.root.rotation.y, p.yaw) * k
        }
        actor.peer = p.id
        actor.revision = p.rev
        actor.absent = driver || passenger
        actor.anim = p.anim
        actor.inStep = p.social?.kind === 'dance'
        const fiveAge = p.social?.kind === 'five' ? this.time - p.social.at : fiveDuration
        const lift = fiveLift(fiveAge)
        if (lift === 1 && actor.five < 1 && g.dist(pos.x, pos.z) < 6) g.music.cue('clap')
        actor.five = lift
        actor.style = p.style
        actor.speed = p.speed
        actor.armed = g.area === 'street' && !!p.weapon
        if (g.dist(pos.x, pos.z) > 55) continue
        this.scratch.copy(pos)
        this.scratch.y += driver ? 2.35 : passenger ? 1.9 : 2.25
        this.scratch.project(cam)
        if (
          this.scratch.z < 0 ||
          this.scratch.z > 1 ||
          Math.abs(this.scratch.x) > 1 ||
          Math.abs(this.scratch.y) > 1
        )
          continue
        let label = this.labels[p.slot]
        if (!label) {
          label = document.createElement('span')
          $('crew-labels').append(label)
          this.labels[p.slot] = label
        }
        label.textContent = p.name + (driver ? ' · Driver' : passenger ? ' · Passenger' : '')
        label.style.color = crewColors[p.slot]
        label.style.left = 50 + 50 * this.scratch.x + '%'
        label.style.top = 50 - 50 * this.scratch.y + '%'
        label.hidden = false
      }
      crowd.animate(dt, g.time, g.music.beat, 1, cam, false)
    }
    if (g.area === 'street') this.drawConversations()
  }
  drawConversations() {
    const g = this.g
    for (const actor of g.world.people.actors) {
      if (actor === g.world.hero || actor === g.talking) continue
      const partner = this.state.players.find((p) => p.area === g.area && p.talk === actor.id)
      if (partner) {
        if (!actor.crewTalk) actor.crewTalk = { anim: actor.anim, yaw: actor.root.rotation.y }
        actor.anim = 'talk'
        actor.root.rotation.y = Math.atan2(
          partner.x - actor.root.position.x,
          partner.z - actor.root.position.z
        )
      } else if (actor.crewTalk) {
        actor.anim = actor.crewTalk.anim
        actor.root.rotation.y = actor.crewTalk.yaw
        actor.crewTalk = null
      }
    }
  }
}

export function mapCrew(c, game, area, x, z) {
  const car = game.area === 'street' && game.net?.state?.car
  for (const p of game.net?.peers || []) {
    if (p.area !== area) continue
    const pos = car && (car.driver === p.id || car.passenger === p.id) ? game.city.car.root.position : p
    const px = x(pos.x),
      py = z(pos.z)
    c.beginPath()
    c.arc(px, py, 4, 0, Math.PI * 2)
    c.fillStyle = crewColors[p.slot]
    c.fill()
    c.strokeStyle = '#20222d'
    c.lineWidth = 1.5
    c.stroke()
  }
}
