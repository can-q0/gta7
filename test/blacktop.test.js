import test from 'node:test'
import assert from 'node:assert/strict'
import {
  addFighter,
  advanceMatch,
  applyInput,
  configureSquads,
  newMatch,
  startMatch,
  STEP
} from '../shared/arena.js'
import {
  blacktop,
  BOMB_DEFUSE_MS,
  BOMB_FUSE_MS,
  BOMB_PLANT_MS,
  HELI_MAX_HP,
  isAttacker
} from '../shared/blacktop.js'
import { ArenaBots } from '../shared/arena-bots.js'

const tick = STEP * 1000
const start = 2000

function setup(size = 4, options = {}) {
  const s = newMatch(blacktop.id, options)
  for (let i = 0; i < size; i++) addFighter(s, 'p' + i)
  startMatch(s, s.players[0], start)
  // Advance past 3.5s countdown into live play
  const liveAt = s.until
  advanceMatch(s, liveAt)
  assert.equal(s.phase, 'live')
  return { s, now: liveAt }
}

function stepCmd(s, p, at, change = {}, events = []) {
  applyInput(
    s,
    p,
    {
      round: s.round,
      forward: 0,
      side: 0,
      yaw: p.yaw,
      pitch: 0,
      gun: 0,
      fire: false,
      reload: false,
      focus: false,
      jump: false,
      drive: false,
      up: false,
      down: false,
      interact: false,
      ...change
    },
    at,
    events
  )
}

test('Blacktop spawns attackers in helicopter from two alternating sides, lets them fly, land, plant, and extract for +1 point', () => {
  const { s, now: t0 } = setup(4)
  assert.equal(s.attackTeam, 0)
  assert.equal(s.heli.hp, HELI_MAX_HP)
  assert.equal(s.heli.z, 92, 'Round 1 approaches from South airspace')

  const attackers = s.players.filter((p) => isAttacker(s, p))
  const defenders = s.players.filter((p) => !isAttacker(s, p))
  const pilot = attackers.find((p) => p.piloting)
  assert.ok(pilot, 'an attacker starts in the pilot seat')

  // Eliminating all defenders does NOT automatically win the round — attackers must still plant and extract!
  for (const d of defenders) d.hp = 0
  let now = t0 + tick
  advanceMatch(s, now)
  assert.equal(s.phase, 'live', 'wiping defenders alone does NOT end the round')

  // Fly helicopter forward into compound and land on South Pad (-24, 36)
  s.heli.x = -24
  s.heli.z = 36
  s.heli.y = 2.0
  for (let i = 0; i < 45 && !s.heli.landed; i++) {
    now += tick
    advanceMatch(s, now)
    stepCmd(s, pilot, now, { down: true })
  }
  assert.equal(s.heli.landed, true, 'helicopter lands smoothly on the pad')

  // Pilot exits helicopter onto compound ground
  now += tick
  stepCmd(s, pilot, now, { drive: true })
  assert.equal(pilot.inHeli, false)
  assert.equal(s.heli.pilot, null)

  // Move pilot to Site A (-16, -16) and hold interact for 3s to plant bomb
  pilot.x = blacktop.sites[0].x
  pilot.z = blacktop.sites[0].z
  for (let i = 0; i < Math.ceil(BOMB_PLANT_MS / tick) + 3; i++) {
    now += tick
    advanceMatch(s, now)
    stepCmd(s, pilot, now, { interact: true })
  }
  assert.equal(s.bomb.state, 'planted')
  assert.equal(s.bomb.siteId, 'CORE')

  // Pilot runs back to helicopter, boards, climbs, and flies past extraction perimeter (|z| >= 84)
  pilot.x = s.heli.x + 1
  pilot.z = s.heli.z + 1
  now += tick
  stepCmd(s, pilot, now, { drive: true })
  assert.equal(pilot.inHeli, true)
  assert.equal(pilot.piloting, true)

  s.heli.yaw = Math.PI // Face South (+Z) toward extraction line
  for (let i = 0; i < 220 && !s.heli.extracted; i++) {
    now += tick
    advanceMatch(s, now)
    stepCmd(s, pilot, now, { forward: 1, up: s.heli.y < 10 })
  }
  assert.equal(s.heli.extracted, true, 'helicopter extracts past perimeter after plant')
  assert.ok(s.heli.extractedCount >= 1)

  // Advance to detonation -> Attackers win 1 point!
  now = s.bomb.detonateAt + tick
  advanceMatch(s, now)
  assert.equal(s.phase, 'result')
  assert.equal(s.winner, 0)
  assert.deepEqual(s.score, [1, 0])

  // Round 2 approaches from the second open airspace side (East, x = 92)
  now = s.until + tick
  advanceMatch(s, now)
  assert.equal(s.round, 2)
  assert.equal(s.heli.x, 92, 'Round 2 approaches from East airspace')
})

test('Blacktop scoring rules: blast without extraction awards 0 points; death before plant or bomb detach awards Defenders +1', () => {
  // Rule A: Bomb planted & detonates, NO attacker extracted -> NOBODY gets a point (0-0 draw)!
  {
    const { s, now: t0 } = setup(2)
    const atk = s.players.find((p) => isAttacker(s, p))
    s.heli.x = -24
    s.heli.z = 36
    s.heli.y = 0
    s.heli.landed = true
    let now = t0 + tick
    stepCmd(s, atk, now, { drive: true })
    atk.x = blacktop.sites[0].x
    atk.z = blacktop.sites[0].z
    for (let i = 0; i < Math.ceil(BOMB_PLANT_MS / tick) + 3; i++) {
      now += tick
      advanceMatch(s, now)
      stepCmd(s, atk, now, { interact: true })
    }
    assert.equal(s.bomb.state, 'planted')
    // Attacker fails to escape before detonation (neither extracted nor defused)
    now = s.bomb.detonateAt + tick
    advanceMatch(s, now)
    assert.equal(s.phase, 'result')
    assert.equal(s.winner, -1, 'nobody gets a point when bomb explodes without helicopter extraction')
    assert.deepEqual(s.score, [0, 0])
  }

  // Rule B: Attackers die before planting -> Defenders get +1 point!
  {
    const { s, now: t0 } = setup(2)
    const atk = s.players.find((p) => isAttacker(s, p))
    atk.hp = 0
    advanceMatch(s, t0 + tick)
    assert.equal(s.phase, 'result')
    assert.equal(s.winner, 1, 'defenders get 1 point when attackers die before planting')
    assert.deepEqual(s.score, [0, 1])
  }

  // Rule C: Defenders detach (defuse) the planted bomb -> Defenders get +1 point!
  {
    const { s, now: t0 } = setup(2)
    const def = s.players.find((p) => !isAttacker(s, p))
    s.bomb.state = 'planted'
    s.bomb.siteId = 'CORE'
    s.bomb.x = blacktop.sites[0].x
    s.bomb.z = blacktop.sites[0].z
    s.bomb.plantedAt = t0
    s.bomb.detonateAt = t0 + BOMB_FUSE_MS
    def.x = s.bomb.x
    def.z = s.bomb.z
    let now = t0
    for (let i = 0; i < Math.ceil(BOMB_DEFUSE_MS / tick) + 4; i++) {
      now += tick
      stepCmd(s, def, now, { interact: true })
      advanceMatch(s, now)
    }
    assert.equal(s.bomb.state, 'defused')
    assert.equal(s.phase, 'result')
    assert.equal(s.winner, 1, 'defenders get 1 point when detaching the bomb')
    assert.deepEqual(s.score, [0, 1])
  }
})

test('Blacktop 6-round match switches attackers and defenders after Round 4', () => {
  const { s, now: t0 } = setup(4, { mode: 'competitive' })
  let now = t0
  // Simulate 4 rounds (2-2 tie so match continues into Rounds 5 & 6)
  for (let r = 1; r <= 4; r++) {
    assert.equal(s.round, r)
    assert.equal(s.attackTeam, 0, `Team 0 attacks in round ${r}`)
    assert.equal(s.sidesSwapped, false)
    if (r % 2 === 1) {
      // Attackers plant + extract
      s.bomb.state = 'planted'
      s.bomb.detonateAt = now
      s.heli.extracted = true
      s.heli.extractedCount = 1
    } else {
      // Attackers eliminated before plant -> Defenders score
      for (const p of s.players) if (isAttacker(s, p)) p.hp = 0
    }
    now += tick
    advanceMatch(s, now)
    assert.equal(s.phase, 'result')
    now = s.until + tick
    advanceMatch(s, now) // Next round countdown
    now = s.until + tick
    advanceMatch(s, now) // Next round live
  }

  // Round 5: SIDES MUST HAVE SWAPPED! Team 1 is now Attackers in the helicopter!
  assert.equal(s.round, 5)
  assert.equal(s.sidesSwapped, true, 'sides swap after round 4')
  assert.equal(s.attackTeam, 1, 'Team 1 becomes Attackers on round 5')
  assert.ok(
    s.players.filter((p) => p.team === 1).every((p) => p.inHeli),
    'Team 1 spawns in the helicopter after side swap'
  )
  assert.ok(
    s.players.filter((p) => p.team === 0).every((p) => !p.inHeli),
    'Team 0 spawns on compound ground as Defenders after side swap'
  )

  // Play Rounds 5 & 6 (one win each -> 3-3 draw finishes at Round 6!)
  for (const r of [5, 6]) {
    assert.equal(s.round, r)
    assert.equal(s.attackTeam, 1)
    if (r === 5) {
      s.bomb.state = 'planted'
      s.bomb.detonateAt = now
      s.heli.extracted = true
      s.heli.extractedCount = 1
    } else {
      for (const p of s.players) if (isAttacker(s, p)) p.hp = 0
    }
    now += tick
    advanceMatch(s, now)
    if (r === 5) {
      assert.equal(s.phase, 'result')
      now = s.until + tick
      advanceMatch(s, now)
      now = s.until + tick
      advanceMatch(s, now)
    }
  }
  assert.equal(s.phase, 'finished', '6-round match concludes after round 6')
  assert.deepEqual(s.score, [3, 3])
})

test('Blacktop tactical bot squad flies in, lands, plants bomb, extracts by helicopter, and defender bots detach planted bombs', () => {
  // 1. All-bot Attacker squad executes full helicopter infil -> plant -> aerial exfil
  {
    const s = newMatch(blacktop.id),
      host = addFighter(s, 'host'),
      ai = new ArenaBots()
    s.hostId = host.id
    configureSquads(s, host, { t: 'team', team: 1 }, start)
    for (const level of ['hard', 'hard', 'medium', 'medium'])
      configureSquads(s, host, { t: 'addBot', team: 0, level }, start)
    startMatch(s, host, start)
    let now = s.until
    advanceMatch(s, now)
    host.hp = 0 // Clear defender so we deterministically verify full AI objective execution
    let landed = false,
      planted = false,
      extracted = false
    for (let i = 0; i < 1600 && s.phase === 'live'; i++) {
      now += tick
      advanceMatch(s, now)
      ai.step(s, now, [])
      if (s.heli.landed) landed = true
      if (s.bomb.state === 'planted') planted = true
      if (s.heli.extracted) extracted = true
    }
    assert.equal(landed, true, 'bot pilot flew in and landed the helicopter')
    assert.equal(planted, true, 'bot planter planted the bomb at a site')
    assert.equal(extracted, true, 'bot squad flew the helicopter out to extract')
    assert.equal(s.winner, 0, 'bot attackers won the round via plant + extraction')
  }

  // 2. Defender bots rush to a planted bomb and detach it
  {
    const s = newMatch(blacktop.id),
      host = addFighter(s, 'host'),
      ai = new ArenaBots()
    s.hostId = host.id
    configureSquads(s, host, { t: 'addBot', team: 1, level: 'hard' }, start)
    configureSquads(s, host, { t: 'addBot', team: 1, level: 'medium' }, start)
    startMatch(s, host, start)
    let now = s.until
    advanceMatch(s, now)
    // Plant bomb at Site A and eliminate attacker so defenders rush to detach
    host.hp = 0
    s.bomb.state = 'planted'
    s.bomb.siteId = 'CORE'
    s.bomb.x = blacktop.sites[0].x
    s.bomb.z = blacktop.sites[0].z
    s.bomb.plantedAt = now
    s.bomb.detonateAt = now + BOMB_FUSE_MS
    for (let i = 0; i < 900 && s.phase === 'live'; i++) {
      now += tick
      advanceMatch(s, now)
      ai.step(s, now, [])
    }
    assert.equal(s.bomb.state, 'defused', 'defender bot rushed to Site A and detached the bomb')
    assert.equal(s.winner, 1, 'defenders won +1 point by detaching the bomb')
  }
})
