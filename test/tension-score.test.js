import test from 'node:test'
import assert from 'node:assert/strict'
import {
  classifyTension,
  TENSION_TRACKS,
  TensionScore
} from '../src/arena/tension-score.js'
import { ArenaAudio } from '../src/arena/audio.js'

test('TENSION_TRACKS defines three distinct dark tension scores with vocal cues and critical tempo lift', () => {
  assert.equal(TENSION_TRACKS.length, 3)
  const titles = new Set()
  for (const tr of TENSION_TRACKS) {
    assert.ok(tr.title && !titles.has(tr.title))
    titles.add(tr.title)
    assert.ok(tr.criticalBpm > tr.bpm, `${tr.title} speeds up in critical tension`)
    assert.ok(tr.bass.length >= 4 && tr.arp.length >= 4 && tr.chords.length >= 4)
    for (const cue of ['infil', 'combat', 'bomb', 'clutch', 'extract']) {
      assert.ok(typeof tr.cues[cue] === 'string' && tr.cues[cue].length > 5)
    }
  }
})

test('classifyTension adapts across lobby, approach, combat, clutch, bomb countdown, and result', () => {
  const now = 50_000
  assert.equal(classifyTension(null, null, now, false).mode, 'lobby')

  const players = [
    { id: 'a1', team: 0, hp: 100, inHeli: true },
    { id: 'a2', team: 0, hp: 100, inHeli: true },
    { id: 'b1', team: 1, hp: 100, inHeli: false },
    { id: 'b2', team: 1, hp: 100, inHeli: false }
  ]

  // Airborne helicopter infil on Blacktop -> approach
  const infil = classifyTension(
    { map: 'blacktop', phase: 'live', until: now + 90_000, players, heli: { landed: false } },
    players[0],
    now,
    true
  )
  assert.equal(infil.mode, 'approach')
  assert.equal(infil.cue, 'infil')

  // On-ground compound fight -> combat
  const combat = classifyTension(
    {
      map: 'blacktop',
      phase: 'live',
      until: now + 70_000,
      players: players.map((p) => ({ ...p, inHeli: false })),
      heli: { landed: true }
    },
    { ...players[0], inHeli: false },
    now,
    true
  )
  assert.equal(combat.mode, 'combat')

  // Bomb planted -> critical tension, rising urgency as fuse counts down
  const earlyBomb = classifyTension(
    {
      map: 'blacktop',
      phase: 'live',
      until: now + 40_000,
      players,
      heli: { landed: true, extracted: false },
      bomb: { state: 'planted', detonateAt: now + 30_000 }
    },
    players[0],
    now,
    true
  )
  const lateBomb = classifyTension(
    {
      map: 'blacktop',
      phase: 'live',
      until: now + 10_000,
      players,
      heli: { landed: true, extracted: false },
      bomb: { state: 'planted', detonateAt: now + 4_000 }
    },
    players[0],
    now,
    true
  )
  assert.equal(earlyBomb.mode, 'critical')
  assert.equal(earlyBomb.cue, 'bomb')
  assert.equal(lateBomb.mode, 'critical')
  assert.ok(lateBomb.urgency > earlyBomb.urgency, 'urgency climbs as detonation approaches')

  // 1v2 clutch -> critical with clutch vocal cue
  const clutchPlayers = [
    { id: 'a1', team: 0, hp: 60, inHeli: false },
    { id: 'a2', team: 0, hp: 0, inHeli: false },
    { id: 'b1', team: 1, hp: 100, inHeli: false },
    { id: 'b2', team: 1, hp: 100, inHeli: false }
  ]
  const clutch = classifyTension(
    { map: 'drydock', phase: 'live', until: now + 50_000, players: clutchPlayers },
    clutchPlayers[0],
    now,
    true
  )
  assert.equal(clutch.mode, 'critical')
  assert.equal(clutch.cue, 'clutch')

  // Round result -> result
  assert.equal(
    classifyTension({ map: 'blacktop', phase: 'result', players }, players[0], now, true).mode,
    'result'
  )
})

test('TensionScore cycles tracks, toggles music, and respects mute safely without DOM', () => {
  const score = new TensionScore()
  const first = score.track.id
  assert.equal(score.active, true)
  const second = score.next().id
  assert.notEqual(second, first)
  score.next()
  assert.equal(score.next().id, first, 'cycling wraps cleanly back to first track')

  score.toggleEnabled()
  assert.equal(score.active, false)
  score.toggleEnabled()
  assert.equal(score.active, true)

  score.setMuted(true)
  assert.equal(score.active, false)
  score.setMuted(false)
  assert.equal(score.active, true)
})

test('ArenaAudio can always turn music back on from muted or off state, and Next track wakes music', () => {
  const audio = new ArenaAudio()
  assert.equal(audio.musicEnabled, true)

  // Mute master sound -> music shows off; clicking Music must unmute and turn music ON
  audio.toggle()
  assert.equal(audio.muted, true)
  assert.equal(audio.musicEnabled, false)
  audio.toggleMusic()
  assert.equal(audio.muted, false, 'turning music on also unmutes master sound')
  assert.equal(audio.musicEnabled, true, 'music is now active')

  // Turn music off -> clicking Next track turns music back ON and advances to the next track
  const before = audio.trackTitle
  audio.toggleMusic()
  assert.equal(audio.musicEnabled, false)
  assert.equal(audio.muted, false, 'turning music off keeps gun/SFX audio unmuted')
  audio.nextTrack()
  assert.equal(audio.musicEnabled, true, 'Next track automatically enables music')
  assert.notEqual(audio.trackTitle, before)
})

test('TensionScore attaches to a running Web AudioContext and updates drone, riser, and sequencer without throwing', () => {
  const makeParam = (initial = 0) => ({
    value: initial,
    setTargetAtTime() {},
    setValueAtTime() {},
    exponentialRampToValueAtTime() {},
    linearRampToValueAtTime() {}
  })
  const makeNode = (extra = {}) => ({
    ...extra,
    connect(dest) {
      return dest
    }
  })
  const mockCtx = {
    state: 'running',
    currentTime: 1.0,
    sampleRate: 44100,
    destination: makeNode(),
    addEventListener() {},
    createGain: () => makeNode({ gain: makeParam(1) }),
    createBiquadFilter: () => makeNode({ type: 'lowpass', frequency: makeParam(1000), Q: makeParam(1) }),
    createDelay: () => makeNode({ delayTime: makeParam(0.3) }),
    createDynamicsCompressor: () => makeNode({ threshold: makeParam(-12), ratio: makeParam(3) }),
    createOscillator: () =>
      makeNode({ type: 'sine', frequency: makeParam(220), detune: makeParam(0), start() {}, stop() {} }),
    createBufferSource: () => makeNode({ buffer: null, start() {}, stop() {} }),
    createBuffer: (_ch, len) => ({ getChannelData: () => new Float32Array(len) })
  }

  const score = new TensionScore()
  try {
    assert.doesNotThrow(() => score.attach(mockCtx), 'attach + applyLevel succeeds on running AudioContext')
    for (const mode of ['lobby', 'approach', 'combat', 'critical', 'result']) {
      assert.doesNotThrow(
        () => score.update({ mode, urgency: mode === 'critical' ? 0.85 : 0.3, cue: null }),
        `update(${mode}) succeeds on running AudioContext`
      )
    }
    assert.doesNotThrow(() => score.schedule(), 'sequencer schedule() runs cleanly')
    assert.doesNotThrow(() => score.next(), 'next() retunes running drone cleanly')
  } finally {
    if (score.timer) clearInterval(score.timer)
  }
})
