import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { localRooms } from '../scripts/rooms-local.mjs'
import { act, join, move, newWorld, snapshot, tick } from '../server/world.js'
import { applyRoomUpdate, cloudOrigin, crewColors, crewNames, protocol, siteOrigin, validCode } from '../shared/network.js'

class Guest {
  constructor(url, key = randomUUID().replaceAll('-', ''), patches = true, version = protocol) {
    this.key = key
    this.waiters = new Set()
    this.socket = new WebSocket(url)
    this.wireTypes = new Set()
    this.socket.onopen = () => this.send({ t: 'hello', protocol: version, key, ...(patches && { patches: 1 }) })
    this.socket.onmessage = (e) => {
      const message = JSON.parse(e.data)
      this.wireTypes.add(message.t)
      if (message.t === 'state' || message.t === 'patch') {
        this.state = applyRoomUpdate(this.state, message)
        assert.ok(this.state, 'each socket requires a full first state')
      }
      for (const notify of [...this.waiters]) notify(message.t === 'patch' ? this.state : message)
    }
    this.closed = new Promise((resolve) => this.socket.addEventListener('close', resolve))
  }
  send(m) {
    this.socket.send(JSON.stringify(m))
  }
  action(action, extra = {}) {
    this.send({ t: 'act', rev: this.state.self.rev, action, ...extra })
  }
  wait(check) {
    if (this.state && check(this.state)) return Promise.resolve(this.state)
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.waiters.delete(listener)
        reject(new Error('No matching room update'))
      }, 6000)
      const listener = (m) => {
        if (check(m)) {
          this.waiters.delete(listener)
          clearTimeout(timeout)
          resolve(m)
        }
      }
      this.waiters.add(listener)
    })
  }
  stateWith(check) {
    return this.wait((m) => m.t === 'state' && check(m))
  }
  close() {
    this.socket.close(1000)
    return this.closed
  }
}

test('independent sockets share the full city, exclusive car, crew rewards, a dealer and reconnectable saves', async (t) => {
  const runtime = await localRooms()
  t.after(() => runtime.dispose())
  const base = (await runtime.ready).origin
  const create = async (origin) =>
    fetch(base + '/api/rooms', { method: 'POST', headers: { Origin: origin } })
  assert.equal((await create('https://elsewhere.invalid')).status, 403)
  const res = await create(siteOrigin)
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), siteOrigin)
  const { code } = await res.json()
  assert.ok(validCode(code))
  const url = base.replace('http:', 'ws:') + '/api/rooms/' + code + '/socket'
  const a = new Guest(url),
    b = new Guest(url, undefined, false)
  await Promise.all([a, b].map((g) => g.stateWith((s) => s.players.length === 2)))
  assert.notEqual(a.state.self.id, b.state.self.id)
  for (const g of [a, b]) g.action('travel', { area: 'street', place: 'car' })
  await Promise.all([a, b].map((g) => g.stateWith((s) => s.self.area === 'street')))
  for (const g of [a, b]) g.action('enter')
  await Promise.all([a, b].map((g) => g.stateWith((s) => !!s.car.driver)))
  const driver = a.state.car.driver === a.state.self.id ? a : b,
    walker = driver === a ? b : a
  assert.equal(walker.state.car.driver, driver.state.self.id)
  walker.action('ride')
  await driver.stateWith((s) => s.car.passenger === walker.state.self.id)
  driver.action('travel', { area: 'street', place: 'beach', drive: true })
  await walker.stateWith((s) => s.car.x > 1700)
  assert.equal(walker.state.self.x, walker.state.car.x)
  const parkedX = walker.state.car.x
  assert.ok(a.wireTypes.has('patch'))
  assert.ok(!b.wireTypes.has('patch'))
  const reconnectKey = driver.key
  await driver.close()
  await walker.stateWith((s) => !s.car.driver && s.players.length === 1)
  assert.equal(walker.state.car.x, parkedX)
  assert.equal(walker.state.car.passenger, null)
  const back = new Guest(url, reconnectKey)
  await back.stateWith((s) => s.self.rev > 1)
  assert.equal(back.state.self.id, driver.state.self.id)
  assert.ok(back.state.self.x > 1700)
  walker.action('travel', { area: 'street', place: 'dispatch' })
  await walker.stateWith((s) => Math.abs(s.self.x - 9.2) < 0.1)
  walker.action('job', { stage: '' })
  await back.stateWith((s) => s.stage === 'pickup')
  back.action('travel', { area: 'street', place: 'delivery' })
  await back.stateWith((s) => s.self.z < -30)
  back.action('job', { stage: 'pickup' })
  await walker.stateWith((s) => s.stage === 'drop')
  walker.action('travel', { area: 'street', place: 'delivery' })
  await walker.stateWith((s) => s.self.z > 20)
  walker.action('job', { stage: 'drop' })
  await Promise.all(
    [walker, back].map((g) => g.stateWith((s) => s.self.cash === 2750 && s.stage === ''))
  )
  for (const g of [walker, back]) g.action('travel', { area: 'club', place: 'table' })
  await Promise.all([walker, back].map((g) => g.stateWith((s) => s.self.area === 'club')))
  for (const g of [walker, back]) {
    g.action('cards', { move: 'bet', bet: 50, version: g.state.table.version })
    await Promise.all(
      [walker, back].map((h) => h.stateWith((s) => !!s.table.seats[g.state.self.id]))
    )
  }
  walker.action('cards', { move: 'deal', version: walker.state.table.version })
  await Promise.all(
    [walker, back].map((g) => g.stateWith((s) => ['playing', 'done'].includes(s.table.phase)))
  )
  if (walker.state.table.phase === 'playing') {
    assert.equal(walker.state.table.dealer[1], null)
    assert.equal(walker.state.table.deck, undefined)
    for (const g of [walker, back]) {
      const old = g.state.table,
        seat = old.seats[g.state.self.id]
      if (old.phase === 'playing' && seat.active < seat.hands.length) {
        g.action('cards', { move: 'stand', version: old.version })
        await Promise.all(
          [walker, back].map((h) => h.stateWith((s) => s.table.version > old.version))
        )
      }
    }
  }
  assert.equal(walker.state.table.phase, 'done')
  assert.deepEqual(walker.state.table, back.state.table)
  const iso = await (await create(cloudOrigin)).json()
  const other = new Guest(url.replace(code, iso.code))
  await other.stateWith((s) => s.players.length === 1)
  assert.equal(other.state.self.cash, 2500)
  assert.equal(other.state.table.phase, 'open')
  const legacy = new Guest(url, undefined, true, 1)
  await legacy.stateWith((s) => s.players.length === 3)
  const newcomers = Array.from({ length: 5 }, () => new Guest(url))
  const current = [walker, back, ...newcomers]
  for (const g of current) {
    const { players } = await g.stateWith((s) => s.players.length === 8)
    assert.deepEqual(players.map((p) => p.slot).sort(), [0, 1, 2, 3, 4, 5, 6, 7])
    assert.deepEqual(new Set(players.map((p) => p.name)), new Set(crewNames))
    assert.equal(new Set(players.map((p) => crewColors[p.slot])).size, 8)
  }
  await legacy.stateWith((s) => s.players.length === 4)
  assert.ok(legacy.state.players.every((p) => p.slot < 4))
  assert.equal((await new Guest(url).closed).code, 4003)

  const leaving = newcomers.find((g) => g.state.self.slot === 7)
  await leaving.close()
  await walker.stateWith((s) => s.players.length === 7)
  assert.equal((await new Guest(url, undefined, true, 1).closed).code, 4002)
  const replacement = new Guest(url)
  await replacement.stateWith((s) => s.players.length === 8)
  assert.equal(replacement.state.self.slot, 7)
  await Promise.all([legacy, replacement, other, ...current.filter((g) => g !== leaving)].map((g) => g.close()))
})

test('driver samples arriving together retain their timing, including the passenger position', () => {
  const now = 1700000000000, w = newWorld(now), online = new Set()
  const driver = join(w, 'driver', online, now)
  online.add(driver.id)
  const rider = join(w, 'rider', online, now)
  online.add(rider.id)
  const action = (p, action, fields) => act(w, p, { action, rev: p.rev, ...fields }, online, now, [])
  action(driver, 'travel', { area: 'street', place: 'highway', drive: true })
  action(rider, 'travel', { area: 'street', place: 'car' })
  action(rider, 'ride')
  const start = w.car.x
  const pose = (x, driveTime, received) => move(w, driver, {
    rev: driver.rev, x: start + x, y: 0, z: w.car.z, yaw: w.car.yaw, speed: 20, driveTime
  }, received)
  // Old saved rooms and clients can resume without a sample clock.
  delete w.car.at
  assert.ok(pose(0, undefined, now + 50))
  assert.equal(w.car.at, now + 50)
  assert.ok(pose(1, 1500, now + 100))
  for (let i = 1; i <= 3; i++) {
    assert.ok(pose(1 + 2 * i, 1500 + i * 100, now + 450))
    assert.equal(w.car.at, now + 100 + i * 100)
    assert.equal(rider.x, w.car.x)
  }
  assert.ok(pose(7, 999999, now + 460))
  assert.equal(w.car.at, now + 460)
  assert.ok(pose(7, 10, now + 480))
  assert.equal(w.car.at, now + 480)
})

test('a final driving pose reaches the passenger after another broadcast, without further input', async (t) => {
  const runtime = await localRooms()
  t.after(() => runtime.dispose())
  const base = (await runtime.ready).origin
  const { code } = await (await fetch(base + '/api/rooms', { method: 'POST' })).json()
  const url = base.replace('http:', 'ws:') + '/api/rooms/' + code + '/socket'
  const driver = new Guest(url), rider = new Guest(url)
  await Promise.all([driver, rider].map((g) => g.stateWith((s) => s.players.length === 2)))
  driver.action('travel', { area: 'street', place: 'highway', drive: true })
  await rider.stateWith((s) => !!s.car.driver)
  rider.action('travel', { area: 'street', place: 'car' })
  await rider.stateWith((s) => s.self.area === 'street')
  rider.action('ride')
  await driver.stateWith((s) => !!s.car.passenger)
  const car = driver.state.car
  driver.send({ t: 'pose', rev: driver.state.self.rev, x: car.x + 0.25, y: car.y,
    z: car.z, yaw: car.yaw, speed: 0, driveTime: 700 })
  const final = await rider.stateWith((s) => s.car.x === car.x + 0.25)
  assert.equal(final.self.x, final.car.x)
  await Promise.all([driver.close(), rider.close()])
})

test('room rejects out-of-bounds movement and stale commands, shares tag cooldowns and fines one suspect', () => {
  const now = 1700000000000,
    w = newWorld(now),
    online = new Set(),
    ev = []
  const p = join(w, 'a', online, now)
  online.add(p.id)
  const q = join(w, 'b', online, now)
  online.add(q.id)
  const action = (player, action, fields = {}, at = now) =>
    act(w, player, { action, rev: player.rev, ...fields }, online, at, ev)
  assert.equal(move(w, p, { rev: p.rev, x: 999, y: 0, z: 0, yaw: 0, speed: 5 }, now), false)
  action(p, 'travel', { area: 'street', place: 'arcade' })
  action(q, 'travel', { area: 'street', place: 'arcade' })
  for (const player of [p, q]) {
    action(player, 'equip', { index: 1 })
    const target = [83 - 7.5, 1.8, 95],
      origin = [83, 1.5, 108]
    const direction = target.map((v, i) => v - origin[i])
    const length = Math.hypot(...direction)
    action(player, 'shot', { origin, dir: direction.map((v) => v / length) })
  }
  assert.equal(p.tags, 1)
  assert.equal(q.tags, 0)
  assert.ok(w.targets[0] > now)
  action(q, 'travel', { area: 'street', place: 'police' })
  q.heat = 2
  q.lastNoise = now
  tick(w, online, now + 100, ev)
  assert.equal(q.heat, 0)
  assert.equal(q.cash, 2420)
  assert.equal(p.cash, 2500)
  assert.ok(action(q, 'enter', { rev: q.rev - 1 }))
  const publicState = JSON.stringify(snapshot(w, online, p.id, now))
  assert.ok(!publicState.includes('"keys"') && !publicState.includes('"deck"'))
})

test('room and wallet survive shutdown of the Workers runtime', async (t) => {
  const { mkdtemp, rm } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const directory = await mkdtemp(join(tmpdir(), 'nightshift-save-'))
  let runtime, guest
  t.after(async () => {
    if (guest?.socket.readyState === WebSocket.OPEN) await guest.close()
    if (runtime) await runtime.dispose()
    await rm(directory, { recursive: true, force: true })
  })
  runtime = await localRooms(directory)
  const base = (await runtime.ready).origin
  const { code } = await (await fetch(base + '/api/rooms', { method: 'POST' })).json()
  const socketUrl = async () =>
    (await runtime.ready).origin.replace('http:', 'ws:') + '/api/rooms/' + code + '/socket'
  guest = new Guest(await socketUrl())
  await guest.stateWith((s) => s.players.length === 1)
  guest.action('travel', { area: 'club', place: 'bar' })
  await guest.stateWith((s) => s.self.x < -9)
  guest.action('drink', { item: 'soda' })
  await guest.stateWith((s) => s.self.cash === 2490)
  const id = guest.state.self.id,
    key = guest.key
  await guest.close()
  await runtime.dispose()
  runtime = await localRooms(directory)
  guest = new Guest(await socketUrl(), key)
  await guest.stateWith((s) => s.self.id === id)
  assert.equal(guest.state.self.cash, 2490)
  assert.ok(guest.state.self.x < -9)
  assert.ok(guest.state.self.soda > guest.state.now)
})
