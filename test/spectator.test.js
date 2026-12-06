import test from 'node:test'
import assert from 'node:assert/strict'
import { addFighter, advanceMatch, newMatch, startMatch } from '../shared/arena.js'
import {
  DEATH_HOLD_MS,
  SpectatorController,
  defaultFreeCamPose,
  freeCamBounds,
  spectatorCandidates
} from '../shared/spectator.js'
import { localRooms } from '../scripts/rooms-local.mjs'

function setupLiveMatch(mapId = 'blackwater', count = 6, mode = 'friendly') {
  const s = newMatch(mapId)
  s.mode = mode
  for (let i = 0; i < count; i++) addFighter(s, 'P' + (i + 1))
  startMatch(s, s.players[0], 2000)
  const liveAt = s.until
  advanceMatch(s, liveAt)
  assert.equal(s.phase, 'live')
  return { s, now: liveAt }
}

test('Dead-player spectating stays strictly in 1st-person POV among alive teammates only and rejects Free-Cam', () => {
  const { s, now } = setupLiveMatch('drydock', 6, 'friendly')
  const me = s.players[0]
  const ctrl = new SpectatorController()

  assert.equal(ctrl.sync(s, me, now, false).active, false)

  // Eliminate local player -> strictly watches alive teammates in 1st-person POV
  me.hp = 0
  const s1 = ctrl.sync(s, me, now + 50, false)
  assert.equal(s1.active, true)
  assert.equal(s1.external, false)
  assert.equal(s1.mode, 'first')
  assert.ok(s1.candidates.length >= 2)
  assert.ok(
    s1.candidates.every((p) => p.team === me.team && p.id !== me.id && p.hp > 0),
    'dead player only spectates alive teammates'
  )

  // Free-Cam toggle is strictly ignored for dead players inside their own match
  assert.equal(ctrl.toggleFreeCam(s, me, false), 'first')
  assert.equal(ctrl.mode, 'first')

  // LMB (+1) / RMB (-1) cycling wraps cleanly around teammates only
  const firstId = s1.target.id
  const next = ctrl.cycleTarget(s, me, 1, false)
  assert.notEqual(next.id, firstId)
  assert.equal(next.team, me.team)
  assert.equal(ctrl.cycleTarget(s, me, -1, false).id, firstId)
  assert.equal(ctrl.cycleTarget(s, me, -1, false).id, s1.candidates[s1.candidates.length - 1].id)
})

test('SpectatorController holds briefly on eliminated teammate before auto-switching, and click cancels hold immediately', () => {
  const { s, now } = setupLiveMatch('alpine', 8, 'competitive')
  const me = s.players[0]
  me.hp = 0
  const ctrl = new SpectatorController()
  const snap0 = ctrl.sync(s, me, now, false)
  const watched = snap0.target
  assert.ok(watched && watched.team === me.team)

  watched.hp = 0
  const snapDead = ctrl.sync(s, me, now + 100, false)
  assert.equal(snapDead.target, null)
  assert.ok(snapDead.deadHold && snapDead.deadHold.id === watched.id)
  assert.ok(ctrl.sync(s, me, now + 100 + Math.floor(DEATH_HOLD_MS / 2), false).deadHold)

  const snapAfter = ctrl.sync(s, me, now + 100 + DEATH_HOLD_MS + 10, false)
  assert.equal(snapAfter.deadHold, null)
  assert.ok(snapAfter.target && snapAfter.target.hp > 0 && snapAfter.target.team === me.team)
  assert.notEqual(snapAfter.target.id, watched.id)

  const watched2 = snapAfter.target
  watched2.hp = 0
  assert.ok(ctrl.sync(s, me, now + 2000, false).deadHold)
  const manual = ctrl.cycleTarget(s, me, 1, false)
  assert.ok(manual && manual.hp > 0 && manual.team === me.team)
  const snapManual = ctrl.sync(s, me, now + 2020, false)
  assert.equal(snapManual.deadHold, null)
  assert.equal(snapManual.target.id, manual.id)
})

test('External Watch Match mode defaults to Free-Cam, flies across all 5 maps, and switches cleanly to/from both teams POV', () => {
  const maps = ['drydock', 'breakwater', 'blacktop', 'alpine', 'blackwater']
  for (const mapId of maps) {
    const { s, now } = setupLiveMatch(mapId, 4, 'competitive')
    const ctrl = new SpectatorController()

    // External spectator has me = null, external = true
    const snap0 = ctrl.sync(s, null, now, true)
    assert.equal(snap0.active, true)
    assert.equal(snap0.external, true)
    assert.equal(snap0.mode, 'free', 'external match spectator opens in Free-Cam')
    assert.equal(snap0.target, null)
    assert.equal(snap0.candidates.length, 4, 'external spectator sees alive players from both teams')
    const def = defaultFreeCamPose(mapId)
    assert.equal(snap0.freePos.x, def.x)

    // Fly Free-Cam + look + scroll speed + bounds clamp
    ctrl.look(180, -1200)
    assert.ok(ctrl.freePitch >= -1.42 && ctrl.freePitch <= 1.42)
    ctrl.zoom(-100)
    assert.ok(ctrl.freeSpeed > 15 && ctrl.freeSpeed <= 36)
    const b = freeCamBounds(mapId)
    for (let i = 0; i < 120; i++) {
      ctrl.stepFreeCam(0.05, { forward: 1, side: 1, up: true, down: false, boost: true }, mapId)
    }
    assert.ok(ctrl.freePos.x >= b.minX && ctrl.freePos.x <= b.maxX)
    assert.ok(ctrl.freePos.y >= b.minY && ctrl.freePos.y <= b.maxY)
    assert.ok(ctrl.freePos.z >= b.minZ && ctrl.freePos.z <= b.maxZ)

    // Left-click enters 1st-person POV and cycles across BOTH teams
    const pA = ctrl.cycleTarget(s, null, 1, true)
    assert.ok(pA)
    assert.equal(ctrl.mode, 'first')
    const seenTeams = new Set([pA.team])
    for (let i = 0; i < 4; i++) {
      seenTeams.add(ctrl.cycleTarget(s, null, 1, true).team)
    }
    assert.equal(seenTeams.size, 2, 'external spectator can watch players on both teams')

    // Toggle back to Free-Cam seamlessly seeds from current eye position
    const eye = { x: 3, y: 4, z: 5, yaw: 0.7, pitch: -0.15 }
    assert.equal(ctrl.toggleFreeCam(s, null, true, eye), 'free')
    assert.equal(ctrl.freePos.x, 3)
    assert.equal(ctrl.freePos.z, 5)
    assert.equal(spectatorCandidates(s, null, true).length, 4)
  }
})

function openWs(origin, path) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(origin.replace('http', 'ws') + path)
    const queue = []
    const waiters = []
    ws.addEventListener('message', (e) => {
      const msg = JSON.parse(e.data)
      if (waiters.length) waiters.shift()(msg)
      else queue.push(msg)
    })
    ws.addEventListener('open', () =>
      resolve({
        ws,
        next: (pred = () => true, ms = 4000) =>
          new Promise((res, rej) => {
            const idx = queue.findIndex(pred)
            if (idx >= 0) return res(queue.splice(idx, 1)[0])
            const timer = setTimeout(() => rej(new Error('Timed out waiting for WS message')), ms)
            const check = (msg) => {
              if (pred(msg)) {
                clearTimeout(timer)
                res(msg)
              } else {
                waiters.push(check)
              }
            }
            waiters.push(check)
          })
      })
    )
    ws.addEventListener('error', reject)
  })
}

test('Cloudflare ArenaRoom accepts external ?spectate=1 viewers without spawning a fighter, streams live updates, and ignores spectator inputs', async () => {
  const mf = await localRooms()
  try {
    const origin = (await mf.ready).origin
    const createRes = await fetch(origin + '/api/arenas?map=drydock&listed=1', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ map: 'drydock', mode: 'friendly' })
    })
    assert.equal(createRes.status, 201)
    const { code } = await createRes.json()

    // Connect two real fighters
    const f1 = await openWs(origin, `/api/arenas/${code}/socket?arsenal=2&maps=4&name=Alpha`)
    const w1 = await f1.next((m) => m.t === 'welcome')
    assert.ok(w1.id && !w1.spectating)
    await f1.next((m) => m.t === 'arena')

    const f2 = await openWs(origin, `/api/arenas/${code}/socket?arsenal=2&maps=4&name=Bravo`)
    await f2.next((m) => m.t === 'welcome')
    const lobbySnap = await f2.next((m) => m.t === 'arena' && m.match.players.length === 2)
    assert.equal(lobbySnap.match.players.length, 2)

    // Connect an external Watch Match spectator via ?spectate=1
    const spec = await openWs(origin, `/api/arenas/${code}/socket?arsenal=2&maps=4&spectate=1`)
    const sw = await spec.next((m) => m.t === 'welcome')
    assert.equal(sw.spectating, true)
    assert.ok(sw.id.startsWith('spec-'))
    const sSnap = await spec.next((m) => m.t === 'arena')
    assert.equal(sSnap.match.players.length, 2, 'spectator does NOT add a fighter to match.players')
    assert.equal(sSnap.spectators, 1)

    // Spectator trying to start the match or send inputs must be completely ignored
    spec.ws.send(JSON.stringify({ t: 'start' }))
    await new Promise((r) => setTimeout(r, 80))

    // Real host starts the match -> spectator immediately receives the live countdown transition!
    f1.ws.send(JSON.stringify({ t: 'start' }))
    const liveUpdate = await spec.next((m) => m.t === 'arena' && m.match.phase === 'countdown')
    assert.equal(liveUpdate.match.players.length, 2)
    assert.equal(liveUpdate.match.phase, 'countdown')

    // Closing spectator socket leaves both fighters & the match completely unaffected
    spec.ws.close(1000, 'Done watching')
    await new Promise((r) => setTimeout(r, 120))
    const listRes = await fetch(origin + '/api/arenas')
    const { rooms } = await listRes.json()
    const listed = rooms.find((r) => r.code === code)
    assert.ok(listed && listed.players === 2, 'match stays intact with 2 fighters after spectator leaves')

    f1.ws.close(1000)
    f2.ws.close(1000)
  } finally {
    await mf.dispose()
  }
})
