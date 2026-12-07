import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import {
  DEFAULT_PRIMARY,
  STEP,
  WIN_SCORE,
  arenaMap,
  displaySides,
  teamDisplayName,
  addFighter,
  configureSquads,
  removeFighter,
  advanceMatch,
  applyInput,
  guns,
  primaries,
  equipped,
  selectPrimary,
  damageAt,
  heatAt,
  isAirborne,
  moveSpeedFactor,
  spreadAt,
  wallDistance,
  newMatch,
  openFloor,
  startMatch,
  walk,
  weaponMetrics
} from '../shared/arena.js'
import { ArenaAudio } from '../src/arena/audio.js'
import { capacity } from '../shared/network.js'
import { ArenaBot } from '../shared/arena-bots.js'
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
  startMatch(s, a, 0)
  advanceMatch(s, s.until)
  return { s, a, b }
}

test('chosen names survive ready-up and duplicates retain distinct scoreboard entries', () => {
  const s = newMatch()
  const a = addFighter(s, 'a', 0, '  Kıyı   Martısı  '),
    b = addFighter(s, 'b', 0, 'Kıyı Martısı')
  startMatch(s, a, 0)
  assert.equal(a.name, 'Kıyı Martısı')
  assert.equal(b.name, 'Kıyı Martısı 2')
})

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
  assert.ok(Math.abs(events[0].end[2] - 1.6) < 0.003)
  assert.equal(a.mags[0], guns[DEFAULT_PRIMARY].mag - 1)
  shoot(3210)
  assert.equal(events.length, 1)
  shoot(3400, { fire: false, reload: true })
  assert.ok(a.reloadAt)
  shoot(3500, { gun: 1, fire: false })
  assert.equal(a.reloadAt, 0)
  advanceMatch(s, 6000)
  assert.equal(a.mags[0], guns[DEFAULT_PRIMARY].mag - 1)
  shoot(6100, { fire: false, reload: true })
  advanceMatch(s, 8000)
  assert.equal(a.mags[0], guns[DEFAULT_PRIMARY].mag)
  assert.equal(a.reserves[0], guns[DEFAULT_PRIMARY].reserve - 1)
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
    for (let n = 0; n < 5; n++)
      applyInput(s, a, { ...idle, round: s.round, fire: true }, (now += 650), [])
    assert.equal(s.score[0], i)
    assert.equal(s.winner, 0)
    assert.equal(b.hp, 0)
    if (i < WIN_SCORE) {
      advanceMatch(s, (now = s.until))
      assert.equal(s.phase, 'countdown')
      assert.equal(b.hp, 100)
      assert.equal(a.mags[0], guns[DEFAULT_PRIMARY].mag)
      advanceMatch(s, (now = s.until))
    }
  }
  assert.equal(s.phase, 'finished')
  assert.equal(a.frags, WIN_SCORE)
  assert.equal(b.deaths, WIN_SCORE)
  startMatch(s, b, now)
  assert.equal(s.phase, 'finished')
  startMatch(s, a, now)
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

test('crouching lowers the target and head impacts carry distinct damage and direction', () => {
  const { s, a, b } = duel(),
    events = []
  const fire = (pitch, time) =>
    applyInput(s, a, { ...idle, round: s.round, focus: true, fire: true, pitch }, time, events)
  Object.assign(a, { x: 6, z: 4, primary: 0 })
  Object.assign(b, { x: 6, z: -4, yaw: Math.PI })
  fire(-0.05, 3100)
  assert.equal(b.hp, 74)
  assert.equal(events.at(-1).impact.zone, 'body')
  assert.equal(events.at(-1).impact.side, 'front')
  fire(0, 3750)
  assert.equal(b.hp, 9)
  assert.equal(events.at(-1).impact.zone, 'head')
  applyInput(s, b, { ...idle, round: s.round, yaw: Math.PI, crouch: true }, 3400, events)
  fire(0, 4350)
  assert.equal(events.at(-1).hit, null)
  fire(Math.atan2(1.1 - 1.56, a.z - b.z), 5050)
  assert.equal(b.hp, 0)
  assert.equal(events.at(-1).impact.zone, 'head')
  assert.ok(events.at(-1).impact.y > 1.45)
})

test('each deployment bay faces an open exit for both teams', () => {
  const s = newMatch()
  for (let slot = 0; slot < capacity; slot++) {
    const p = addFighter(s, String(slot))
    for (let d = 0.2; d <= 5; d += 0.2)
      assert.ok(
        openFloor(p.x - d * Math.sin(p.yaw), p.z - d * Math.cos(p.yaw)),
        'blocked spawn ' + slot
      )
  }
})

test('every opposing spawn pair has solid cover across its sightline', () => {
  const s = newMatch()
  const players = Array.from({ length: capacity }, (_, i) => addFighter(s, String(i)))
  for (const p of players)
    for (const q of players.filter((q) => q.team !== p.team)) {
      const origin = [p.x, 1.56, p.z]
      for (const offset of [-0.32, 0.32]) {
        const delta = [q.x + offset - p.x, 0.3, q.z - p.z],
          dist = Math.hypot(...delta)
        assert.ok(
          wallDistance(
            origin,
            delta.map((v) => v / dist)
          ) < dist
        )
      }
    }
})

test('round primaries have separate magazines, firing modes, range curves and recovering recoil', () => {
  const families = primaries.map((i) => guns[i].family)
  for (const family of ['SMG', 'Semi-auto', 'Main rifle', 'Sniper'])
    assert.equal(families.filter((f) => f === family).length, 2)
  assert.equal(primaries.length, 8)
  for (const id of primaries) {
    const { s, a } = duel()
    s.phase = 'countdown'
    assert.ok(selectPrimary(s, a, id))
    const gear = guns[id]
    assert.equal(a.mags[0], gear.mag)
    assert.equal(a.mags[1], guns[1].mag)
    s.phase = 'live'
    assert.equal(selectPrimary(s, a, 2), true)
    assert.equal(a.nextPrimary, 2)
    assert.equal(equipped(a), id)
    assert.ok(damageAt(gear, 5, false) > damageAt(gear, 50, false))
    assert.equal(damageAt(gear, 50, false), gear.farDamage)
    const shots = []
    const fire = (time) => applyInput(s, a, { ...idle, round: s.round, fire: true }, time, shots)
    fire(7000)
    const firstHeat = a.heat
    for (let n = 1; n <= 8; n++) fire(7000 + n * gear.delay)
    assert.equal(shots.length, gear.automatic ? 9 : 1)
    if (gear.automatic) assert.ok(a.heat > 3 * firstHeat)
    assert.equal(heatAt(a, a.shotAt + 1000), 0)
    assert.notDeepEqual(shots[0].origin, [a.x, 1.56, a.z])
  }
})

test('bolt rifles require a fresh press after cycling, with different zoom, pace and damage', () => {
  for (const id of [7, 8]) {
    const { s, a } = duel(),
      events = []
    s.phase = 'countdown'
    selectPrimary(s, a, id)
    s.phase = 'live'
    const input = (time, fire) => applyInput(s, a, { ...idle, round: s.round, fire }, time, events)
    const unlock = 7000 + guns[id].delay
    input(7000, true)
    input(7100, false)
    input(unlock - 1, true)
    input(unlock, true)
    assert.equal(events.length, 1)
    input(unlock + 1, false)
    input(unlock + 2, true)
    assert.equal(events.length, 2)
    assert.equal(a.shotWeapon, id)
  }
  assert.equal(damageAt(guns[8], 25, false), 100)
  assert.ok(damageAt(guns[7], 25, false) < 100)
  assert.ok(guns[7].aimFov > guns[8].aimFov && guns[7].delay < guns[8].delay)
  const { a, b } = duel()
  Object.assign(a, { x: -18, z: 0, primary: 4 })
  Object.assign(b, { x: -18, z: 0, primary: 8 })
  for (const p of [a, b]) walk(p, { ...idle, forward: 1 })
  assert.ok(Math.abs(a.z) > Math.abs(b.z))
})

test('the barrel ray hits intervening cover and applies the selected weapon’s distance curve', () => {
  function shot(x, startZ, targetZ, pitch, focus) {
    const { s, a, b } = duel(),
      events = []
    Object.assign(a, { x, z: startZ, primary: 2 })
    Object.assign(b, { x, z: targetZ })
    applyInput(s, a, { ...idle, round: s.round, fire: true, pitch, focus }, 7000, events)
    return events[0]
  }
  const blocked = shot(-3.71, 2.2, -4, -0.05, false)
  assert.equal(blocked.hit, null)
  assert.ok(Math.abs(blocked.end[2] - 1.6) < 0.002)
  assert.equal(shot(-3.71, 2.2, -4, -0.05, true).hit, 'b')
  const near = shot(-18, 3, -3, -0.05, true),
    far = shot(-18, 21, -21, -0.009, true)
  assert.equal(near.impact.zone, 'body')
  assert.equal(far.impact.zone, 'body')
  assert.equal(near.impact.damage, guns[2].damage)
  assert.equal(far.impact.damage, guns[2].farDamage)
})

test('incoming directions follow the victim as they turn', () => {
  for (const [yaw, side] of [
    [0, 'back'],
    [Math.PI / 2, 'left'],
    [-Math.PI / 2, 'right']
  ]) {
    const { s, a, b } = duel(),
      events = []
    Object.assign(a, { x: 6, z: 4 })
    Object.assign(b, { x: 6, z: -4, yaw })
    applyInput(s, a, { ...idle, round: s.round, pitch: a.pitch, fire: true }, 3100, events)
    assert.equal(events[0].impact.side, side)
  }
})

test('practice bot navigates the spawn cover and plays the same elimination rules', () => {
  const { s, a, b } = duel(),
    ai = new ArenaBot(),
    hits = []
  for (let now = 3000; now < 34000 && s.phase === 'live'; now += STEP * 1000) {
    advanceMatch(s, now)
    applyInput(s, b, ai.input(s, b, now), now, hits)
  }
  assert.ok(hits.some((e) => e.hit === a.id))
  assert.equal(s.phase, 'result')
  assert.equal(s.winner, b.team)
})

test('bots receive the same inputs for unseen opponents behind different parts of cover', () => {
  for (const level of ['easy', 'medium', 'hard']) {
    function decisions(hiddenX) {
      const { s, a, b } = duel(),
        ai = new ArenaBot()
      Object.assign(b, { x: 0, z: 7, yaw: 0, pitch: 0, bot: level })
      Object.assign(a, { x: 0, z: 3 })
      ai.input(s, b, 7000)
      assert.equal(ai.target, a.id)
      Object.assign(a, { x: hiddenX, z: -5 })
      return [7050, 7350, 8600, 9800, 13500].map((now) => {
        const cmd = ai.input(s, b, now)
        assert.equal(ai.target, null)
        assert.equal(cmd.fire, false)
        return cmd
      })
    }
    assert.deepEqual(decisions(-2), decisions(2))
    const { s, a, b } = duel(),
      ai = new ArenaBot()
    Object.assign(b, { x: -18, z: 0, yaw: 0, bot: level })
    Object.assign(a, { x: -18, z: 4 })
    ai.input(s, b, 7000)
    ai.hear([-18, 1.4, 4], b, 7010)
    assert.equal(ai.input(s, b, 7300).fire, false)
    assert.equal(ai.target, null)
    assert.deepEqual(ai.sound, { x: -21, z: 7, at: 7010 })
  }
})

test('all three levels require visual acquisition and react at different speeds', () => {
  function firstShot(level) {
    const { s, a, b } = duel(),
      brain = new ArenaBot()
    Object.assign(b, { x: -18, z: 2, yaw: 0, pitch: 0, bot: level })
    Object.assign(a, { x: -18, z: -9 })
    for (let latency = 0; latency < 2000; latency += 25) {
      const cmd = brain.input(s, b, 8000 + latency)
      if (cmd.fire) return latency
      Object.assign(b, { yaw: cmd.yaw, pitch: cmd.pitch })
    }
    assert.fail('Bot failed to react to exposed opponent')
  }
  const [easy, medium, hard] = ['easy', 'medium', 'hard'].map(firstShot)
  assert.ok(hard >= 200 && hard < medium && medium < easy)
})

test('host builds capped teams, retains bot seats on leave and can rematch', () => {
  const s = newMatch(),
    host = addFighter(s, 'local')
  s.hostId = host.id
  assert.ok(configureSquads(s, host, { t: 'team', team: 1 }, 0))
  for (let i = 0; i < 4; i++)
    assert.ok(configureSquads(s, host, { t: 'addBot', team: 0, level: 'hard' }, 0))
  assert.equal(configureSquads(s, host, { t: 'addBot', team: 0, level: 'easy' }, 0), false)
  const guest = addFighter(s, 'friend')
  assert.equal(guest.team, 1)
  const bot = s.players.find((p) => p.bot)
  assert.equal(configureSquads(s, guest, { t: 'removeBot', id: bot.id }, 0), false)
  assert.ok(configureSquads(s, host, { t: 'removeBot', id: bot.id }, 0))
  assert.ok(configureSquads(s, host, { t: 'addBot', team: 1, level: 'easy' }, 0))
  assert.ok(s.players.every((p) => p.ready))
  assert.equal(s.phase, 'lobby')
  startMatch(s, host, 1)
  assert.equal(s.phase, 'countdown')
  assert.equal(
    configureSquads(s, host, { t: 'removeBot', id: s.players.find((p) => p.bot).id }, 3),
    false
  )
  s.score[1] = WIN_SCORE - 1
  advanceMatch(s, s.until)
  for (const p of s.players) if (p.team === 0) p.hp = 0
  advanceMatch(s, s.until)
  assert.equal(s.phase, 'finished')
  assert.ok(s.players.filter((p) => p.bot).every((p) => p.ready))
  startMatch(s, host, 123000)
  assert.equal(s.phase, 'countdown')
  removeFighter(s, host.id, 123001)
  assert.equal(s.hostId, guest.id)
  removeFighter(s, guest.id, 123002)
  assert.equal(s.phase, 'lobby')
  assert.deepEqual(
    s.players.map((p) => p.team),
    [0, 0, 0, 1]
  )
})
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
function connect(url) {
  const ws = new WebSocket(url)
  const guest = {
    ws,
    events: [],
    seq: 0,
    until: async (predicate, timeout = 14000) => {
      const stop = Date.now() + timeout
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
  const expected = listed.map((room) => ({ map: 'drydock', ...room, capacity }))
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
  const enter = async (legacy = false) => {
    const g = connect(url + (legacy ? '' : '?arsenal=2'))
    guests.push(g)
    await g.until((s) => s.players.some((p) => p.id === g.id))
    return g
  }
  const a = await enter()
  await expectRooms(base, [{ code, state: 'Lobby', players: 1 }])
  const b = await enter(true)
  await a.until((s) => s.players.length === 2)
  a.send({ t: 'loadout', primary: 8, round: 0 })
  await a.until((s) => s.players.find((p) => p.id === a.id).primary === 8)
  await b.until((s) => s.players.find((p) => p.id === a.id).primary === 3)
  a.send({ t: 'loadout', primary: 3, round: 0 })
  await a.until((s) => s.players.find((p) => p.id === a.id).primary === 3)
  a.send({ t: 'start' })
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
  // Both players leave the protected bays through the outside lane.
  for (let i = 0; i < 58; i++) {
    for (const [guest, side, yaw] of [
      [a, -1, 0],
      [b, 1, Math.PI]
    ]) {
      guest.send({ t: 'input', steps: [guest.step({ side, yaw }), guest.step({ side, yaw })] })
    }
    await sleep(70)
  }
  for (let i = 0; i < 5 && a.state.phase === 'live'; i++) {
    a.send({ t: 'input', steps: [a.step({ fire: false }), a.step({ fire: true })] })
    await sleep(650)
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
  assert.ok(a.state.players.every((p) => p.ready))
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

test('a listed Breakwater room carries idle raiders to the pier on the room clock', async (t) => {
  const runtime = await localRooms(),
    guests = []
  t.after(async () => {
    await Promise.all(guests.map((g) => g.close()))
    await runtime.dispose()
  })
  const base = (await runtime.ready).origin
  const res = await fetch(base + '/api/arenas?listed=1&map=breakwater', { method: 'POST' })
  assert.equal(res.status, 201)
  const { code } = await res.json()
  const url = base.replace('http:', 'ws:') + '/api/arenas/' + code + '/socket?maps=4&arsenal=2'
  const a = connect(url)
  guests.push(a)
  await a.until((s) => s.map === 'breakwater' && s.players.length === 1)
  const b = connect(url)
  guests.push(b)
  await b.until((s) => s.players.length === 2)
  await expectRooms(base, [{ code, map: 'breakwater', state: 'Lobby', players: 2 }])
  a.send({ t: 'start' })
  const start = await a.until((s) => s.phase === 'countdown')
  assert.equal(start.arrival, start.until)
  assert.equal(start.arrival - start.roundStarted, 12000)
  assert.ok(start.players[0].riding && !start.players[1].riding)
  b.send({ t: 'input', steps: [b.step({ yaw: Math.PI, forward: 1, fire: true })] })
  await b.until((s) => s.phase === 'countdown')
  await sleep(2650)
  b.send({ t: 'input', steps: [b.step({ yaw: Math.PI, forward: 1, fire: true })] })
  await b.until(
    (s) => s.players[1].ack >= 2 && s.players[1].mags[0] === start.players[1].mags[0] - 1
  )
  await expectRooms(base, [{ code, map: 'breakwater', state: 'Running', players: 2 }])
  for (const g of guests) {
    const end = await g.until((s) => s.phase === 'live', 25000)
    assert.ok(end.players[0].z >= 26.14 && end.players[0].z <= 26.81)
    assert.ok(end.players[1].z > start.players[1].z)
    assert.equal(end.players[1].mags[0], start.players[1].mags[0] - 1)
  }
  // The observer receives the same water impact even if the entrant has moved away.
  for (let i = 0; i < 19; i++) {
    a.send({ t: 'input', steps: [a.step({ side: -1 }), a.step({ side: -1 })] })
    await sleep(70)
  }
  const wet = await a.until((s) => s.players[0].swimming)
  const seen = await b.until((s) => s.players[0].swimming)
  assert.deepEqual(wet.players[0].waterEntry, seen.players[0].waterEntry)
  assert.ok(seen.players[0].waterEntry.at >= start.arrival)
  assert.ok(seen.players[0].waterEntry.x <= -10.85)
  assert.equal(seen.players[0].gun, 1)
  assert.equal(seen.players[0].mags[0], 0)
})

test('two guests see the same server-driven bots, lobby counts and live difficulty change', async (t) => {
  const runtime = await localRooms(),
    clients = []
  t.after(async () => {
    for (const g of clients) await g.close()
    await runtime.dispose()
  })
  const base = (await runtime.ready).origin
  const { code } = await (
    await fetch(base + '/api/arenas?listed=1&map=breakwater', { method: 'POST' })
  ).json()
  const socket = base.replace('http:', 'ws:') + '/api/arenas/' + code + '/socket?maps=4&arsenal=2'
  const host = connect(socket)
  clients.push(host)
  await host.until((s) => s.hostId === host.id)
  const guest = connect(socket)
  clients.push(guest)
  await guest.until((s) => s.players.length === 2)
  guest.send({ t: 'addBot', team: 0, level: 'hard' })
  host.send({ t: 'addBot', team: 0, level: 'easy' })
  host.send({ t: 'addBot', team: 1, level: 'medium' })
  const lobby = await guest.until((s) => s.players.length === 4)
  assert.deepEqual(
    lobby.players.filter((p) => p.bot).map((p) => [p.team, p.bot]),
    [
      [0, 'easy'],
      [1, 'medium']
    ]
  )
  await expectRooms(base, [{ code, state: 'Lobby', players: 4, map: 'breakwater', bots: 2 }])
  host.send({ t: 'start' })
  const start = await host.until((s) => s.phase === 'countdown')
  const defender = start.players.find((p) => p.bot && p.team === 1)
  // Both clients remain idle while the room independently advances its AI.
  for (const g of clients)
    await g.until((s) => s.players.find((p) => p.id === defender.id).z > defender.z + 1)
  host.send({ t: 'botLevel', level: 'hard' })
  await guest.until((s) => s.players.filter((p) => p.bot).every((p) => p.bot === 'hard'))
  await host.close()
  await guest.until((s) => s.hostId === guest.id)
  await guest.close()
  await expectRooms(base, [])
  const returning = connect(socket)
  clients.push(returning)
  const restored = await returning.until((s) => s.hostId === returning.id)
  assert.equal(restored.phase, 'lobby')
  assert.deepEqual(
    restored.players.filter((p) => p.bot).map((p) => [p.team, p.bot]),
    [
      [0, 'hard'],
      [1, 'hard']
    ]
  )
})

test('jumping and moving make aim significantly less predictable while standing still stays crisp', () => {
  const rifle = guns[0]
  const smg = guns[2]
  const sniper = guns[8]

  // First-shot spread: 0 standing still, substantial when moving, largest when jumping
  assert.equal(spreadAt(rifle, 0, false, false, false, 0), 0)
  assert.equal(spreadAt(sniper, 0, true, false, false, 0), 0)

  const rifleMove = spreadAt(rifle, 0, false, false, false, 1)
  const rifleCrouchMove = spreadAt(rifle, 0, false, true, false, 1)
  const rifleAdsMove = spreadAt(rifle, 0, true, false, false, 1)
  const rifleJump = spreadAt(rifle, 0, false, false, true, 0)
  const sniperMove = spreadAt(sniper, 0, false, false, false, 1)
  const sniperJump = spreadAt(sniper, 0, true, false, true, 0)
  const smgMove = spreadAt(smg, 0, false, false, false, 1)

  assert.ok(rifleMove > 0.04, 'running with rifle introduces wide spread')
  assert.ok(rifleCrouchMove > 0 && rifleCrouchMove < rifleMove, 'crouch-walking reduces movement spread vs running')
  assert.ok(rifleAdsMove > 0 && rifleAdsMove < rifleMove, 'ADS-walking is still inaccurate vs standing still')
  assert.ok(rifleJump > rifleMove * 1.5, 'jumping is even more unpredictable than running')
  assert.ok(sniperMove > rifleMove && sniperJump > rifleJump, 'snipers suffer heavier move and jump penalties')
  assert.ok(smgMove > 0 && smgMove < rifleMove, 'SMGs remain tighter on the move than rifles')

  // Multi-floor & apex airborne detection across maps
  assert.equal(isAirborne({ x: 0, y: 0, z: 0, vy: 0 }, { map: 'drydock' }), false)
  assert.equal(isAirborne({ x: 0, y: 0.85, z: 0, vy: 0 }, { map: 'drydock' }), true, 'jump apex counts as airborne')
  assert.equal(isAirborne({ x: 0, y: 4.0, z: 23, vy: 0 }, { map: 'alpine' }), false, 'standing on Alpine L2 is grounded')
  assert.equal(isAirborne({ x: 0, y: 4.75, z: 23, vy: 0 }, { map: 'alpine' }), true, 'jumping on Alpine L2 is airborne')
  assert.equal(isAirborne({ x: -14, y: 15, z: -60, vy: 0 }, { map: 'breakwater' }), false, 'Breakwater tower roof is grounded')
  assert.equal(isAirborne({ x: -14, y: 15.6, z: -60, vy: 0 }, { map: 'breakwater' }), true, 'jumping on Breakwater tower is airborne')

  // End-to-end simulation: shots fired while moving or jumping scatter off the exact aim centerline
  const { s, a } = duel()
  a.primary = 0
  const measureScatter = (patch, setup = () => {}) => {
    const offsets = []
    let now = s.until + 2000
    for (let i = 0; i < 18; i++) {
      now += 1500
      a.x = 0
      a.z = 12
      a.y = 0
      a.vx = 0
      a.vy = 0
      a.vz = 0
      a.heat = 0
      a.shotAt = 0
      a.nextShot = 0
      a.mags[0] = 24
      setup(now)
      const events = []
      applyInput(s, a, { ...idle, round: s.round, yaw: 0, pitch: 0, fire: true, ...patch }, now, events)
      const shot = events.find((e) => e.origin && e.end)
      assert.ok(shot)
      const dx = shot.end[0] - shot.origin[0]
      const dz = shot.end[2] - shot.origin[2]
      const dist = Math.hypot(dx, shot.end[1] - shot.origin[1], dz)
      // Angle away from pure -Z forward direction
      const lat = Math.hypot(dx, shot.end[1] - shot.origin[1]) / Math.max(0.001, dist)
      offsets.push(lat)
    }
    return Math.max(...offsets)
  }

  const stillMax = measureScatter({})
  const moveMax = measureScatter({ side: 1 }, (t) => {
    for (let k = 0; k < 8; k++) walk(a, { ...idle, round: s.round, yaw: 0, side: 1 }, s, t)
  })
  const jumpMax = measureScatter({ jump: true }, () => {
    a.y = 0.65
    a.vy = 2.0
  })
  assert.ok(moveMax > stillMax + 0.02, `moving shots scatter wider (${moveMax.toFixed(3)} vs still ${stillMax.toFixed(3)})`)
  assert.ok(jumpMax > moveMax, `jumping shots scatter wider than moving (${jumpMax.toFixed(3)} vs ${moveMax.toFixed(3)})`)
})

test('WS and AD movement have grounded acceleration, calmer strafe speed, and damped ADAD reversals', () => {
  const { s, a } = duel()
  a.primary = 0
  const reset = () => {
    Object.assign(a, {
      x: 0,
      y: 0,
      z: 12,
      vx: 0,
      vy: 0,
      vz: 0,
      turnLoad: 0,
      lastSideDir: 0,
      lastFwdDir: 0,
      crouch: false
    })
  }

  // 1. Acceleration ramps smoothly from rest rather than snapping instantly to top speed
  reset()
  walk(a, { ...idle, yaw: 0, side: 1 }, s, 1000)
  const tick1Speed = Math.abs(a.vx)
  assert.ok(tick1Speed > 0.3 && tick1Speed < 1.6, `first strafe tick accelerates smoothly (${tick1Speed.toFixed(2)} m/s)`)
  for (let i = 0; i < 20; i++) walk(a, { ...idle, yaw: 0, side: 1 }, s, 1000 + i * 33)
  const fullStrafe = Math.abs(a.vx)

  // 2. Strafe (A/D) and backpedal (S) are calmer than forward (W)
  reset()
  for (let i = 0; i < 20; i++) walk(a, { ...idle, yaw: 0, forward: 1 }, s, 1000 + i * 33)
  const fullForward = Math.abs(a.vz)

  reset()
  for (let i = 0; i < 20; i++) walk(a, { ...idle, yaw: 0, forward: -1 }, s, 1000 + i * 33)
  const fullBack = Math.abs(a.vz)

  assert.ok(fullForward > 5.0 && fullForward < 5.6, `forward speed is calm & brisk (${fullForward.toFixed(2)} m/s)`)
  assert.ok(fullStrafe < fullForward * 0.82, `strafe (${fullStrafe.toFixed(2)}) is slower than forward (${fullForward.toFixed(2)})`)
  assert.ok(fullBack < fullForward * 0.85, `backpedal (${fullBack.toFixed(2)}) is slower than forward (${fullForward.toFixed(2)})`)

  // 3. Reversing A <-> D brakes momentum over multiple ticks instead of instant velocity flip
  reset()
  for (let i = 0; i < 18; i++) walk(a, { ...idle, yaw: 0, side: -1 }, s, 1000 + i * 33)
  assert.ok(a.vx < -4.0)
  walk(a, { ...idle, yaw: 0, side: 1 }, s, 2000)
  assert.ok(a.vx < -2.2, `reversing D from full A brakes gradually (vx=${a.vx.toFixed(2)})`)
  let ticksToZero = 1
  while (a.vx < 0 && ticksToZero < 20) {
    walk(a, { ...idle, yaw: 0, side: 1 }, s, 2000 + ticksToZero * 33)
    ticksToZero++
  }
  assert.ok(ticksToZero >= 4 && ticksToZero <= 12, `A->D reversal takes grounded turnaround lag (${ticksToZero} ticks)`)

  // 4. Rapid ADAD spam (switching every 4 ticks ~133ms) stays heavily damped without runaway drift
  reset()
  let maxSpamSpeed = 0
  let minX = Infinity,
    maxX = -Infinity
  for (let i = 0; i < 60; i++) {
    const side = Math.floor(i / 4) % 2 === 0 ? -1 : 1
    walk(a, { ...idle, yaw: 0, side }, s, 3000 + i * 33)
    if (i >= 16) {
      maxSpamSpeed = Math.max(maxSpamSpeed, Math.abs(a.vx))
      minX = Math.min(minX, a.x)
      maxX = Math.max(maxX, a.x)
    }
  }
  assert.ok(maxSpamSpeed < 1.5, `rapid ADAD spam speed is heavily damped (${maxSpamSpeed.toFixed(2)} m/s)`)
  assert.ok(maxX - minX < 0.35, `rapid ADAD oscillation width stays tight (${(maxX - minX).toFixed(2)}m)`)

  // 5. Releasing keys decelerates crisply to 0 and restores zero moving spread
  reset()
  for (let i = 0; i < 16; i++) walk(a, { ...idle, yaw: 0, side: 1 }, s, 4000 + i * 33)
  assert.ok(moveSpeedFactor(a, s, false) > 0.75)
  for (let i = 0; i < 14; i++) walk(a, { ...idle, yaw: 0, side: 0 }, s, 5000 + i * 33)
  assert.equal(a.vx, 0)
  assert.equal(a.vz, 0)
  assert.equal(moveSpeedFactor(a, s, false), 0)
})

test('all 5 maps use first-to-5 with side swap after Round 4 and a final swap at 4-4 (Round 9), including Drydock', () => {
  for (const id of ['drydock', 'breakwater', 'blacktop', 'alpine', 'blackwater']) {
    const m = arenaMap(id)
    assert.equal(m.swapAfter, 4, `${id} swaps after 4 rounds`)
    assert.equal(m.winScore, 5, `${id} plays first to 5`)
  }

  const { s, a, b } = duel()
  let now = 10_000
  const finishRound = (winnerTeam) => {
    const shooter = winnerTeam === 0 ? a : b
    const target = winnerTeam === 0 ? b : a
    Object.assign(shooter, { x: 6, z: 4, y: 0, yaw: 0, pitch: 0 })
    Object.assign(target, { x: 6, z: -4, y: 0, yaw: Math.PI, pitch: 0 })
    for (let n = 0; n < 4 && target.hp > 0; n++) {
      applyInput(s, shooter, { ...idle, round: s.round, fire: true }, (now += 650), [])
    }
    assert.equal(target.hp, 0)
  }

  // Play 8 rounds alternating wins -> 4-4 tie
  for (let r = 1; r <= 8; r++) {
    assert.equal(s.round, r)
    const expectSwapped = r >= 5
    assert.equal(s.sidesSwapped, expectSwapped, `Drydock round ${r} sidesSwapped`)
    assert.equal(s.attackTeam, expectSwapped ? 1 : 0)
    if (!expectSwapped) {
      assert.ok(a.z > 0, `Round ${r}: Team 0 spawns South (+z)`)
      assert.ok(b.z < 0, `Round ${r}: Team 1 spawns North (-z)`)
    } else {
      assert.ok(a.z < 0, `Round ${r}: Team 0 swaps to North (-z)`)
      assert.ok(b.z > 0, `Round ${r}: Team 1 swaps to South (+z)`)
    }
    finishRound(r % 2 === 1 ? 0 : 1)
    assert.equal(s.phase, 'result')
    advanceMatch(s, (now = s.until)) // Next round countdown
    advanceMatch(s, (now = s.until)) // Next round live
  }

  // 4-4 tie -> Round 9 swaps sides ONE MORE TIME back to Team 0 South / Team 1 North!
  assert.deepEqual(s.score, [4, 4])
  assert.equal(s.round, 9)
  assert.equal(s.sidesSwapped, false, 'Round 9 (4-4) switches sides one more time')
  assert.equal(s.attackTeam, 0)
  assert.ok(a.z > 0, 'Round 9: Team 0 back on South (+z)')
  assert.ok(b.z < 0, 'Round 9: Team 1 back on North (-z)')

  // Sudden-death deciding round -> 5-4 ends match immediately
  finishRound(1)
  assert.equal(s.phase, 'finished')
  assert.equal(s.winner, 1)
  assert.deepEqual(s.score, [4, 5])
})

test('tactical market weapon metrics cover all 9 weapons with accurate relative ordering and safe audio cues', () => {
  const byId = (i) => Object.fromEntries(weaponMetrics(guns[i]).map((m) => [m.id, m]))
  for (let i = 0; i < guns.length; i++) {
    const rows = weaponMetrics(guns[i])
    assert.equal(rows.length, 5, `${guns[i].name} has 5 market stat bars`)
    for (const r of rows) {
      assert.ok(r.score >= 0 && r.score <= 100, `${guns[i].name}.${r.id} in 0..100 (${r.score})`)
      assert.ok(typeof r.text === 'string' && r.text.length > 0)
    }
  }
  const smgFast = byId(2) // Switchback SMG
  const smgAgile = byId(4) // Drift SMG
  const sniperHeavy = byId(8) // Atlas heavy
  assert.ok(sniperHeavy.damage.score > smgFast.damage.score, 'Atlas heavy out-damages Switchback SMG')
  assert.ok(smgFast.rate.score > sniperHeavy.rate.score, 'Switchback SMG fires faster than Atlas heavy')
  assert.ok(smgAgile.mobility.score > sniperHeavy.mobility.score, 'Drift SMG has higher mobility than Atlas heavy')
  assert.ok(sniperHeavy.range.score > smgAgile.range.score, 'Atlas heavy has longer effective range than Drift SMG')

  const audio = new ArenaAudio()
  assert.doesNotThrow(() => {
    audio.play('market-hover')
    audio.play('market-equip')
  })
})

test('displaySides and teamDisplayName swap round scores, sides, and labels when teams switch places', () => {
  // 1. Role-based maps (Breakwater, Blacktop, Alpine, Blackwater): Raiders (left) & Defenders (right) swap scores with teams
  for (const id of ['breakwater', 'blacktop', 'alpine', 'blackwater']) {
    const before = { map: id, sidesSwapped: false, score: [3, 1] }
    assert.deepEqual(displaySides(before), [
      { team: 0, label: 'Raiders', score: 3 },
      { team: 1, label: 'Defenders', score: 1 }
    ])
    assert.equal(teamDisplayName(before, 0), 'Raiders')
    assert.equal(teamDisplayName(before, 1), 'Defenders')

    const after = { map: id, sidesSwapped: true, score: [3, 1] }
    assert.deepEqual(displaySides(after), [
      { team: 1, label: 'Raiders', score: 1 },
      { team: 0, label: 'Defenders', score: 3 }
    ])
    assert.equal(teamDisplayName(after, 0), 'Defenders')
    assert.equal(teamDisplayName(after, 1), 'Raiders')
  }

  // 2. Drydock: Ember & Tide switch sides together with their scores
  assert.deepEqual(displaySides({ map: 'drydock', sidesSwapped: false, score: [3, 1] }), [
    { team: 0, label: 'Ember', score: 3 },
    { team: 1, label: 'Tide', score: 1 }
  ])
  assert.deepEqual(displaySides({ map: 'drydock', sidesSwapped: true, score: [3, 1] }), [
    { team: 1, label: 'Tide', score: 1 },
    { team: 0, label: 'Ember', score: 3 }
  ])
  assert.equal(teamDisplayName({ map: 'drydock', sidesSwapped: true }, 0), 'Ember')
  assert.equal(teamDisplayName({ map: 'drydock', sidesSwapped: true }, 1), 'Tide')

  // 3. Full match progression on Alpine: Round 4 -> Round 5 swaps scores across HUD slots
  const s = newMatch('alpine')
  const a = addFighter(s, 'a')
  const b = addFighter(s, 'b')
  startMatch(s, a, 0)
  let now = s.until
  advanceMatch(s, now) // Round 1 live
  const winRound = (winnerTeam) => {
    const shooter = winnerTeam === 0 ? a : b
    const target = winnerTeam === 0 ? b : a
    Object.assign(shooter, { x: 0, z: 4, y: 0, yaw: 0, pitch: 0, inCableCar: false })
    Object.assign(target, { x: 0, z: -2, y: 0, yaw: Math.PI, pitch: 0, inCableCar: false })
    for (let n = 0; n < 4 && target.hp > 0; n++) {
      applyInput(s, shooter, { ...idle, round: s.round, fire: true }, (now += 650), [])
    }
    assert.equal(target.hp, 0)
  }
  for (const w of [0, 0, 0, 1]) {
    winRound(w)
    advanceMatch(s, (now = s.until)) // next round countdown
    advanceMatch(s, (now = s.until)) // next round live
  }
  assert.equal(s.round, 5)
  assert.equal(s.sidesSwapped, true)
  assert.deepEqual(s.score, [3, 1])
  assert.deepEqual(displaySides(s), [
    { team: 1, label: 'Raiders', score: 1 },
    { team: 0, label: 'Defenders', score: 3 }
  ])

  // 4. Verify screen.js wires top HUD, roster scoreboard, and post-match title to displaySides / teamDisplayName
  const screenSrc = readFileSync(new URL('../src/arena/screen.js', import.meta.url), 'utf8')
  assert.ok(screenSrc.includes('const [leftSide, rightSide] = displaySides(s)'), 'HUD match clock uses displaySides(s)')
  assert.ok(screenSrc.includes('displaySides(s).map(({ team, label, score })'), 'Scoreboard roster swaps columns via displaySides(s)')
  assert.ok(screenSrc.includes('teamDisplayName(s, s.winner)'), 'Post-match winner banner uses teamDisplayName(s, s.winner)')
})
