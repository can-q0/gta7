import test from 'node:test'
import assert from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'
import {
  STEP,
  WIN_SCORE,
  addFighter,
  advanceMatch,
  applyInput,
  guns,
  newMatch,
  openFloor,
  readyUp,
  walk
} from '../shared/arena.js'
import { capacity } from '../shared/network.js'
import { PracticeBot } from '../src/arena/bot.js'
import { localRooms } from '../scripts/rooms-local.mjs'

const idle = {
  yaw: 0,
  pitch: 0,
  forward: 0,
  side: 0,
  gun: 0,
  focus: false,
  fire: false,
  jump: false,
  reload: false
}
function duel() {
  const s = newMatch(),
    a = addFighter(s, 'a'),
    b = addFighter(s, 'b')
  readyUp(s, a, true, 0)
  readyUp(s, b, true, 0)
  advanceMatch(s, 3000)
  return { s, a, b }
}

test('cover blocks movement and shots, weapon switching cancels a reload, and friendly players take no damage', () => {
  const { s, a, b } = duel(),
    events = []
  const shoot = (now, cmd = {}) =>
    applyInput(s, a, { ...idle, round: s.round, fire: true, ...cmd }, now, events)
  Object.assign(a, { x: 0, z: 5 })
  Object.assign(b, { x: 0, z: -5 })
  for (let i = 0; i < 80; i++) walk(a, { ...idle, forward: 1 })
  assert.ok(a.z > 1.6 && a.z < 2.2 && openFloor(a.x, a.z))
  shoot(3200)
  assert.equal(b.hp, 100)
  assert.equal(events[0].end[2], 1.6)
  assert.equal(a.mags[0], guns[0].mag - 1)
  shoot(3210)
  assert.equal(events.length, 1)
  shoot(3400, { fire: false, reload: true })
  assert.ok(a.reloadAt)
  shoot(3500, { gun: 1, fire: false })
  assert.equal(a.reloadAt, 0)
  advanceMatch(s, 6000)
  assert.equal(a.mags[0], guns[0].mag - 1)
  shoot(6100, { fire: false, reload: true })
  advanceMatch(s, 8000)
  assert.equal(a.mags[0], guns[0].mag)
  assert.equal(a.reserves[0], guns[0].reserve - 1)
  Object.assign(a, { x: 6, z: 4 })
  Object.assign(b, { x: 6, z: -4 })
  const ally = addFighter(s, 'c')
  assert.equal(ally.hp, 0, 'live joiners wait for a spawn')
  Object.assign(ally, { x: 6, z: 0, hp: 100 })
  shoot(8100)
  assert.equal(ally.hp, 100)
  assert.equal(b.hp, 100)
})

test('team elimination resets both spawns each round and supports a full first-to-five match and rematch', () => {
  const { s, a, b } = duel()
  let now = 3000
  for (let i = 1; i <= WIN_SCORE; i++) {
    Object.assign(a, { x: 6, z: 4 })
    Object.assign(b, { x: 6, z: -4 })
    for (let n = 0; n < 4; n++)
      applyInput(s, a, { ...idle, round: s.round, fire: true }, (now += 200), [])
    assert.equal(s.score[0], i)
    assert.equal(s.winner, 0)
    assert.equal(b.hp, 0)
    if (i < WIN_SCORE) {
      advanceMatch(s, (now = s.until))
      assert.equal(s.phase, 'countdown')
      assert.equal(b.hp, 100)
      assert.equal(a.mags[0], guns[0].mag)
      advanceMatch(s, (now = s.until))
    }
  }
  assert.equal(s.phase, 'finished')
  assert.equal(a.frags, WIN_SCORE)
  assert.equal(b.deaths, WIN_SCORE)
  readyUp(s, a, true, now)
  assert.equal(s.phase, 'finished')
  readyUp(s, b, true, now)
  assert.equal(s.phase, 'countdown')
  assert.equal(s.round, 1)
  assert.deepEqual(s.score, [0, 0])
  assert.equal(a.frags, 0)
  advanceMatch(s, s.until)
  advanceMatch(s, s.until)
  assert.equal(s.phase, 'result')
  assert.equal(s.winner, -1)
  assert.deepEqual(s.score, [0, 0])
})

test('spawn pairs see each other, crouching lowers the target and head impacts carry distinct damage and direction', () => {
  const { s, a, b } = duel(),
    events = []
  const fire = (pitch, time) =>
    applyInput(s, a, { ...idle, round: s.round, focus: true, fire: true, pitch }, time, events)
  fire(-0.009, 3100)
  assert.equal(b.hp, 74)
  assert.equal(events.at(-1).impact.zone, 'body')
  assert.equal(events.at(-1).impact.side, 'front')
  fire(0, 3350)
  assert.equal(b.hp, 9)
  assert.equal(events.at(-1).impact.zone, 'head')
  applyInput(s, b, { ...idle, round: s.round, yaw: Math.PI, crouch: true }, 3400, events)
  fire(0, 3600)
  assert.equal(events.at(-1).hit, null)
  fire(Math.atan2(1.1 - 1.56, a.z - b.z), 3850)
  assert.equal(b.hp, 0)
  assert.equal(events.at(-1).impact.zone, 'head')
  assert.ok(events.at(-1).impact.y > 1.45)
})

test('all eight fighters start with their opposite spawn in view', () => {
  const s = newMatch()
  const players = Array.from({ length: capacity }, (_, i) => addFighter(s, String(i)))
  for (const p of players) readyUp(s, p, true, 0)
  advanceMatch(s, s.until)
  const events = []
  for (const p of players) {
    const opposite = players.find((q) => p.team !== q.team && p.x === q.x)
    assert.ok(opposite)
    applyInput(
      s,
      p,
      { ...idle, round: s.round, yaw: p.yaw, pitch: p.pitch, fire: true },
      3100,
      events
    )
    assert.equal(events.at(-1).hit, opposite.id)
    assert.equal(events.at(-1).impact.side, 'front')
  }
})

test('incoming directions follow the victim as they turn', () => {
  for (const [yaw, side] of [
    [0, 'back'],
    [Math.PI / 2, 'left'],
    [-Math.PI / 2, 'right']
  ]) {
    const { s, a, b } = duel(),
      events = []
    b.yaw = yaw
    applyInput(s, a, { ...idle, round: s.round, pitch: a.pitch, fire: true }, 3100, events)
    assert.equal(events[0].impact.side, side)
  }
})

test('practice bot navigates the spawn cover and plays the same elimination rules', () => {
  const { s, a, b } = duel(),
    ai = new PracticeBot(),
    hits = []
  for (let now = 3000; now < 34000 && s.phase === 'live'; now += STEP * 1000) {
    advanceMatch(s, now)
    applyInput(s, b, ai.input(s, b, a, now), now, hits)
  }
  assert.ok(hits.some((e) => e.hit === a.id))
  assert.equal(s.phase, 'result')
  assert.equal(s.winner, b.team)
})

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
function connect(url) {
  const ws = new WebSocket(url)
  const guest = {
    ws,
    events: [],
    seq: 0,
    until: async (predicate) => {
      const stop = Date.now() + 8500
      while (!guest.state || !predicate(guest.state)) {
        if (Date.now() > stop)
          throw new Error('Timed out waiting for arena state: ' + JSON.stringify(guest.state))
        await sleep(20)
      }
      return guest.state
    }
  }
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data)
    if (m.t === 'welcome') guest.id = m.id
    if (m.t === 'arena') {
      guest.state = m.match
      guest.events.push(...m.events)
    }
  }
  guest.send = (m) => ws.send(JSON.stringify(m))
  guest.step = (patch) => ({ ...idle, round: guest.state.round, seq: ++guest.seq, ...patch })
  guest.close = () => {
    if (ws.readyState !== WebSocket.OPEN) return
    return new Promise((resolve) => {
      ws.addEventListener('close', resolve, { once: true })
      ws.close(1000)
    })
  }
  return guest
}

async function expectRooms(base, listed) {
  const expected = listed.map((room) => ({ ...room, capacity }))
  const deadline = Date.now() + 3000
  let rooms
  do {
    const res = await fetch(base + '/api/arenas')
    assert.equal(res.status, 200)
    rooms = (await res.json()).rooms
    // Each room updates the directory asynchronously when its occupancy or phase changes.
    if (isDeepStrictEqual(rooms, expected)) return
    await sleep(25)
  } while (Date.now() < deadline)
  assert.deepEqual(rooms, expected)
}

test('an invite-only room accepts its code and stays out of the directory', async (t) => {
  const runtime = await localRooms()
  t.after(() => runtime.dispose())
  const base = (await runtime.ready).origin
  const res = await fetch(base + '/api/arenas', { method: 'POST' })
  const { code } = await res.json()
  const guest = connect(base.replace('http:', 'ws:') + '/api/arenas/' + code + '/socket')
  try {
    await guest.until((s) => s.players.length === 1)
    await expectRooms(base, [])
  } finally {
    await guest.close()
  }
})

test('two WebSocket clients complete a scored round, a live joiner spawns next round, and leaving frees the room', async (t) => {
  const runtime = await localRooms(),
    guests = []
  t.after(async () => {
    await Promise.all(guests.map((g) => g.close()))
    await runtime.dispose()
  })
  const base = (await runtime.ready).origin
  const res = await fetch(base + '/api/arenas?listed=1', { method: 'POST' })
  assert.equal(res.status, 201)
  const { code } = await res.json()
  const url = base.replace('http:', 'ws:') + '/api/arenas/' + code + '/socket'
  const enter = async () => {
    const g = connect(url)
    guests.push(g)
    await g.until((s) => s.players.some((p) => p.id === g.id))
    return g
  }
  const a = await enter()
  await expectRooms(base, [{ code, state: 'Lobby', players: 1 }])
  const b = await enter()
  await a.until((s) => s.players.length === 2)
  for (const g of [a, b]) g.send({ t: 'ready', ready: true })
  await a.until((s) => s.phase === 'live')
  const late = await enter()
  assert.equal(late.state.players.find((p) => p.id === late.id).hp, 0)
  const fourth = await enter()
  assert.deepEqual(fourth.state.players.map((p) => p.team).sort(), [0, 0, 1, 1])
  for (let i = 0; i < 4; i++) await enter()
  const full = await a.until((s) => s.players.length === 8)
  assert.deepEqual(full.players.map((p) => p.team).sort(), [0, 0, 0, 0, 1, 1, 1, 1])
  assert.equal(new Set(full.players.map((p) => p.name)).size, 8)
  const excess = new WebSocket(url)
  assert.equal(
    (await new Promise((resolve) => excess.addEventListener('close', resolve))).code,
    4003
  )
  await expectRooms(base, [{ code, state: 'Running', players: 8 }])
  for (let i = 0; i < 20 && a.state.phase === 'live'; i++) {
    a.send({ t: 'input', steps: [a.step({ fire: true }), a.step({ fire: true })] })
    await sleep(68)
  }
  for (const g of [a, b, late]) {
    await g.until((s) => s.phase === 'result')
    assert.deepEqual(g.state.score, [1, 0])
    assert.equal(g.state.players.find((p) => p.id === b.id).hp, 0)
    assert.ok(g.events.some((e) => e.out && e.id === a.id && e.hit === b.id))
  }
  await late.until((s) => s.round === 2)
  assert.ok(late.state.players.every((p) => p.hp === 100 && openFloor(p.x, p.z)))
  assert.equal(new Set(late.state.players.map((p) => p.x + ',' + p.z)).size, 8)
  const tide = full.players.filter((p) => p.team === 1)
  await Promise.all(tide.map((p) => guests.find((g) => g.id === p.id).close()))
  await a.until((s) => s.phase === 'lobby')
  assert.deepEqual(a.state.score, [0, 0])
  assert.ok(a.state.players.every((p) => !p.ready))
  assert.deepEqual(a.state.players.map((p) => p.team).sort(), [0, 0, 1, 1])
  for (let i = 0; i < 4; i++) await enter()
  const refilled = await a.until((s) => s.players.length === 8)
  assert.equal(new Set(refilled.players.map((p) => p.slot)).size, 8)
  assert.equal(new Set(refilled.players.map((p) => p.name)).size, 8)
  await expectRooms(base, [{ code, state: 'Lobby', players: 8 }])
  await Promise.all(guests.map((g) => g.close()))
  await expectRooms(base, [])
  const returning = await enter()
  assert.equal(returning.state.phase, 'lobby')
  assert.deepEqual(returning.state.score, [0, 0])
  await expectRooms(base, [{ code, state: 'Lobby', players: 1 }])
})
