import test from 'node:test'
import assert from 'node:assert/strict'
import { addFighter, advanceMatch, newMatch, startMatch } from '../shared/arena.js'
import {
  DEATH_HOLD_MS,
  SpectatorController,
  allowedSpectatorModes,
  freeCamBounds,
  isCompetitiveLiveLock,
  spectatorCandidates
} from '../shared/spectator.js'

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

test('SpectatorController stays inactive while alive, activates on death, and cycles/selects targets cleanly', () => {
  const { s, now } = setupLiveMatch('drydock', 6, 'friendly')
  const me = s.players[0]
  const ctrl = new SpectatorController()

  // Alive -> inactive
  const aliveSnap = ctrl.sync(s, me, true, now)
  assert.equal(aliveSnap.active, false)
  assert.equal(aliveSnap.target, null)

  // Eliminate local player -> activates on first alive teammate
  me.hp = 0
  const t1 = now + 50
  const s1 = ctrl.sync(s, me, true, t1, { x: 2, y: 2, z: 4, yaw: 0.4, pitch: -0.1 })
  assert.equal(s1.active, true)
  assert.equal(s1.mode, 'first')
  assert.equal(s1.candidates.length, 5, 'practice/friendly exposes teammates first then opponents')
  assert.equal(s1.target.team, me.team, 'defaults to an alive teammate first')
  assert.equal(s1.candidates[0].team, me.team)
  assert.equal(s1.candidates[1].team, me.team)

  // Cycle forward & backward wrapping around full list
  const firstId = s1.target.id
  const next = ctrl.cycleTarget(s, me, true, 1, t1 + 10)
  assert.notEqual(next.id, firstId)
  const prev = ctrl.cycleTarget(s, me, true, -1, t1 + 20)
  assert.equal(prev.id, firstId)
  const wrappedBack = ctrl.cycleTarget(s, me, true, -1, t1 + 30)
  assert.equal(wrappedBack.id, s1.candidates[s1.candidates.length - 1].id)

  // Direct jump by index (keys 1-9) & by ID
  const third = ctrl.selectIndex(s, me, true, 2, t1 + 40)
  assert.equal(third.id, s1.candidates[2].id)
  const picked = ctrl.selectTarget(s, me, true, s1.candidates[4].id, t1 + 50)
  assert.equal(picked.id, s1.candidates[4].id)
  assert.equal(ctrl.sync(s, me, true, t1 + 60).target.id, s1.candidates[4].id)
})

test('SpectatorController holds briefly on eliminated target before auto-advancing, and manual switch cancels hold immediately', () => {
  const { s, now } = setupLiveMatch('alpine', 6, 'friendly')
  const me = s.players[0]
  me.hp = 0
  const ctrl = new SpectatorController()
  const snap0 = ctrl.sync(s, me, true, now)
  const watched = snap0.target
  assert.ok(watched)

  // Watched player gets eliminated -> enters brief death-hold beat!
  watched.hp = 0
  const snapDead = ctrl.sync(s, me, true, now + 100)
  assert.equal(snapDead.target, null)
  assert.ok(snapDead.deadHold, 'enters elimination death-hold instead of instant jarring snap')
  assert.equal(snapDead.deadHold.id, watched.id)

  // Still holding midway through DEATH_HOLD_MS
  const snapMid = ctrl.sync(s, me, true, now + 100 + Math.floor(DEATH_HOLD_MS / 2))
  assert.ok(snapMid.deadHold)

  // Auto-advances cleanly to next alive player once DEATH_HOLD_MS elapses
  const snapAfter = ctrl.sync(s, me, true, now + 100 + DEATH_HOLD_MS + 10)
  assert.equal(snapAfter.deadHold, null)
  assert.ok(snapAfter.target)
  assert.notEqual(snapAfter.target.id, watched.id)
  assert.ok(snapAfter.target.hp > 0)

  // Manual switch during a second death-hold immediately cancels hold & jumps to next player
  const watched2 = snapAfter.target
  watched2.hp = 0
  const snapDead2 = ctrl.sync(s, me, true, now + 2000)
  assert.ok(snapDead2.deadHold)
  const manual = ctrl.cycleTarget(s, me, true, 1, now + 2050)
  assert.ok(manual && manual.hp > 0)
  const snapManual = ctrl.sync(s, me, true, now + 2060)
  assert.equal(snapManual.deadHold, null)
  assert.equal(snapManual.target.id, manual.id)
})

test('Online Competitive live rounds strictly restrict spectating to teammates & disable Free-Cam to prevent ghosting', () => {
  const { s, now } = setupLiveMatch('blackwater', 6, 'competitive')
  const me = s.players[0]
  me.hp = 0
  const ctrl = new SpectatorController()

  assert.equal(isCompetitiveLiveLock(s, false), true)
  assert.deepEqual(allowedSpectatorModes(s, false), ['first', 'third'])
  const cands = spectatorCandidates(s, me, false)
  assert.ok(cands.length > 0)
  assert.ok(
    cands.every((p) => p.team === me.team),
    'online competitive live rounds only expose alive teammates'
  )

  // Attempting to force Free-Cam is rejected in online competitive live rounds
  ctrl.sync(s, me, false, now)
  ctrl.setMode('free', s, me, false, now + 10)
  assert.notEqual(ctrl.mode, 'free')
  assert.equal(ctrl.cycleMode(s, me, false, now + 20), 'third')
  assert.equal(ctrl.cycleMode(s, me, false, now + 30), 'first')

  // In offline practice or post-round result phase, Free-Cam & full roster unlock cleanly
  assert.equal(isCompetitiveLiveLock(s, true), false)
  assert.deepEqual(allowedSpectatorModes(s, true), ['first', 'third', 'free'])
  s.phase = 'result'
  assert.equal(isCompetitiveLiveLock(s, false), false)
  assert.deepEqual(allowedSpectatorModes(s, false), ['first', 'third', 'free'])
})

test('3rd-Person Orbit look/zoom and Free-Cam drone movement clamp cleanly across all 5 arena maps', () => {
  const maps = ['drydock', 'breakwater', 'blacktop', 'alpine', 'blackwater']
  for (const mapId of maps) {
    const { s, now } = setupLiveMatch(mapId, 4, 'friendly')
    const me = s.players[0]
    me.hp = 0
    const ctrl = new SpectatorController()
    const eye = { x: 4, y: 3, z: 6, yaw: 0.5, pitch: -0.2 }
    ctrl.sync(s, me, true, now, eye)

    // Switch to 3rd-person orbit -> look & zoom clamp safely
    assert.equal(ctrl.cycleMode(s, me, true, now + 10, eye), 'third')
    ctrl.look(120, -900)
    assert.ok(ctrl.orbitPitch >= -1.25 && ctrl.orbitPitch <= 0.72)
    for (let i = 0; i < 30; i++) ctrl.zoom(100)
    assert.ok(ctrl.orbitDist <= 7.6)
    for (let i = 0; i < 30; i++) ctrl.zoom(-100)
    assert.ok(ctrl.orbitDist >= 2.2)

    // Switch to Free-Cam -> seeds from eye pose without snapping to origin, flies & clamps to map bounds
    assert.equal(ctrl.cycleMode(s, me, true, now + 20, eye), 'free')
    assert.ok(Math.abs(ctrl.freePos.x - eye.x) < 1e-6)
    assert.ok(Math.abs(ctrl.freePos.z - eye.z) < 1e-6)
    const b = freeCamBounds(mapId)
    for (let i = 0; i < 120; i++) {
      ctrl.stepFreeCam(0.05, { forward: 1, side: 1, up: true, down: false, boost: true }, mapId)
    }
    assert.ok(ctrl.freePos.x >= b.minX && ctrl.freePos.x <= b.maxX)
    assert.ok(ctrl.freePos.y >= b.minY && ctrl.freePos.y <= b.maxY)
    assert.ok(ctrl.freePos.z >= b.minZ && ctrl.freePos.z <= b.maxZ)

    // Clicking a player while in Free-Cam returns cleanly to player-follow mode
    const picked = ctrl.cycleTarget(s, me, true, 1, now + 100)
    assert.ok(picked)
    assert.equal(ctrl.mode, 'third', 'returns to previous follow mode (3rd orbit) when picking a player from Free-Cam')
  }
})
