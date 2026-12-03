import test from 'node:test'
import assert from 'node:assert/strict'
import {
  arenaMap,
  addFighter,
  configureSquads,
  newMatch,
  startMatch,
  advanceMatch,
  applyInput,
  STEP,
  removeFighter,
  openFloor,
  wallDistance,
  selectPrimary,
  eyeHeight
} from '../shared/arena.js'
import {
  BOAT_HELM,
  BOAT_MAX_HP,
  boatZ,
  landing,
  dryLand,
  aboard,
  boatLane,
  nearHelm,
  tower
} from '../shared/breakwater.js'
import { ArenaBot, ArenaBots } from '../shared/arena-bots.js'

const start = 1200,
  tick = STEP * 1000
function round(size = 2) {
  const s = newMatch(landing.id)
  for (let i = 0; i < size; i++) addFighter(s, 'p' + i)
  startMatch(s, s.players[0], start)
  return s
}
function input(s, p, at, change = {}, events = []) {
  applyInput(
    s,
    p,
    { round: s.round, forward: 0, side: 0, yaw: p.yaw, pitch: 0, gun: 0, ...change },
    at,
    events
  )
}
test('all eight spawns have space, with covered sightlines across the larger harbor', () => {
  const s = round(8),
    dock = arenaMap()
  assert.ok(landing.x > dock.x && landing.z > dock.z)
  assert.ok(s.players.every((p) => openFloor(p.x, p.z, s.map)))
  assert.equal(new Set(s.players.map((p) => p.x + ',' + p.z)).size, 8)
  for (const a of s.players.filter((p) => !p.team)) {
    assert.ok(aboard(a.x, a.z, boatZ(s, start)))
    for (const b of s.players.filter((p) => p.team)) {
      const d = [a.x - b.x, a.y - b.y, a.z - b.z],
        len = Math.hypot(...d)
      assert.ok(
        wallDistance(
          [b.x, b.y + eyeHeight(b), b.z],
          d.map((v) => v / len),
          s.map
        ) < len
      )
    }
  }
  for (const b of landing.covers) assert.equal(openFloor(b.x, b.z, s.map), false)
})
test('walking and jumping work on the moving deck, and an idle rider arrives every round', () => {
  const s = round(4),
    [a, b, c] = s.players,
    offset = c.z - c.boatZ
  let high = a.y
  for (let i = 1; i <= 90; i++) {
    const now = start + i * tick
    advanceMatch(s, now)
    input(s, a, now, { side: i < 8 ? 1 : 0, jump: i === 11 })
    input(s, b, now, { forward: 1, fire: true })
    high = Math.max(high, a.y)
  }
  assert.ok(a.x > -8 && high > 0.5)
  assert.ok(a.riding && !a.swimming && a.y === landing.deckY)
  assert.ok(b.z > -63 && b.mags[0] < 24)
  advanceMatch(s, s.arrival)
  assert.equal(s.phase, 'live')
  assert.ok(Math.abs(c.z - offset - 27.65) < 1e-6)
  const shots = []
  b.nextShot = 0
  input(s, b, s.arrival - 1, { fire: true }, shots)
  assert.equal(shots.length, 1)
  input(s, b, s.arrival, { fire: true }, shots)
  assert.equal(shots.length, 1)
  advanceMatch(s, s.until)
  advanceMatch(s, s.until)
  assert.equal(s.round, 2)
  assert.ok(a.riding && a.boatZ === landing.launchZ && !b.riding && b.z === -63.4)
  for (const q of [...s.players].filter((p) => p.team)) removeFighter(s, q.id, s.arrival)
  assert.equal(s.phase, 'lobby')
  assert.equal(s.map, landing.id)
})
test('a jump from the bow lands on the pier before the hull finishes its final glide', () => {
  const s = round(),
    [a] = s.players,
    arrival = s.arrival
  advanceMatch(s, arrival)
  Object.assign(a, { x: -8, z: a.boatZ - 3.3 })
  for (let i = 0; i < 24; i++) {
    const now = arrival + i * tick
    advanceMatch(s, now)
    input(s, a, now, { forward: 1, jump: i === 0 })
    assert.equal(a.swimming, false)
  }
  assert.ok(boatZ(s, arrival + 23 * tick) > 27)
  assert.ok(!a.riding && a.y === 0 && dryLand(a.x, a.z) && a.z < 23)
})
test('an early jump enters slow water and each marked ladder leads back to dry ground', () => {
  const s = round(),
    [a] = s.players
  for (let i = 1; i <= 70; i++) {
    const now = start + i * tick
    advanceMatch(s, now)
    input(s, a, now, { side: -1, jump: i === 4 })
  }
  assert.ok(!a.riding && a.swimming && Math.abs(a.y - landing.swimY) < 0.18)
  assert.equal(a.gun, 1)
  assert.equal(a.mags[0] + a.reserves[0], 0)
  const entry = a.waterEntry
  assert.ok(entry && selectPrimary(s, a, 2) && a.nextPrimary === 2 && a.mags[0] === 0)
  const x = a.x
  for (let i = 71; i <= 100; i++) input(s, a, start + i * tick, { side: 1 })
  assert.ok(a.x - x > 0.4 && a.x - x < 1.8)
  assert.equal(a.waterEntry, entry)
  Object.assign(a, { x: -2.8, z: 23.5, swimVx: 0, swimVz: 0, y: landing.swimY, swimming: true })
  for (let i = 0; i < 90; i++) input(s, a, start + 4000 + i * tick, { forward: 1, jump: true })
  assert.ok(a.z >= 23 && a.swimming)
  for (const l of landing.ladders) {
    Object.assign(a, {
      x: l.x,
      z: l.z + 0.8,
      swimVx: 0,
      swimVz: 0,
      y: landing.swimY,
      swimming: true
    })
    for (let i = 0; i < 80; i++) input(s, a, start + 4000 + i * tick, { forward: 1 })
    assert.ok(dryLand(a.x, a.z) && !a.swimming && a.y === 0, JSON.stringify(l))
  }
})
test('the entire speedboat fairway stays clear, and a swimmer retains only the sidearm until respawn', () => {
  const s = round(),
    [a] = s.players
  for (const at of [start, s.arrival, s.arrival + 1200]) {
    advanceMatch(s, at)
    for (const z of [boatLane.bow + 0.3, boatZ(s, at), boatLane.stern - 0.2]) {
      Object.assign(a, {
        x: boatLane.x,
        z,
        y: landing.water - 0.65,
        vy: -1,
        riding: false,
        swimming: false
      })
      input(s, a, at)
      assert.ok(a.z >= boatLane.stern || Math.abs(a.x - boatLane.x) >= boatLane.halfWidth - 1e-8)
      assert.ok(a.swimming && a.primaryLost)
    }
  }
  Object.assign(a, { x: -11.4, z: 23.65, y: landing.swimY, swimVx: 0, swimVz: 0 })
  for (let i = 0; i < 65; i++) input(s, a, s.arrival + 1300 + i * tick, { forward: 1, gun: 0 })
  assert.ok(!a.swimming && dryLand(a.x, a.z))
  const shots = []
  input(s, a, s.arrival + 4000, { fire: true, gun: 0 }, shots)
  assert.equal(shots[0].weapon, 1)
  advanceMatch(s, s.until)
  advanceMatch(s, s.until)
  assert.ok(!a.primaryLost && a.mags[0] > 0 && a.gun === 0 && a.waterEntry === null)
})
test('the defender bot can reach and contest a raider who waits at the dock', () => {
  const s = round(),
    [a, b] = s.players,
    ai = new ArenaBot(),
    events = []
  for (let i = 1; i <= 900 && a.hp; i++) {
    const now = start + i * tick
    advanceMatch(s, now)
    input(s, b, now, ai.input(s, b, now), events)
    assert.ok(dryLand(b.x, b.z))
    if (now < start + landing.defenderDelay) assert.equal(events.length, 0)
  }
  assert.equal(s.winner, 1)
  assert.ok(!!events.find((e) => e.out && e.hit === a.id))
})

test('raider bots disembark from every deck slot and navigate inland on their own', () => {
  const s = newMatch(landing.id),
    host = addFighter(s, 'host'),
    ai = new ArenaBots()
  s.hostId = host.id
  configureSquads(s, host, { t: 'team', team: 1 }, start)
  for (const level of ['easy', 'medium', 'hard', 'medium'])
    configureSquads(s, host, { t: 'addBot', team: 0, level }, start)
  startMatch(s, host, start)
  for (let i = 0; i < Math.ceil((landing.approach + 6300) / tick); i++) {
    const now = start + i * tick
    advanceMatch(s, now)
    ai.step(s, now, [])
  }
  const raiders = s.players.filter((p) => p.bot)
  assert.equal(raiders.length, 4)
  assert.ok(raiders.every((p) => !p.riding && !p.primaryLost && p.z < landing.shore))
  assert.ok(raiders.some((p) => p.x < -8) && raiders.some((p) => p.x > -8))
})

test('the defender starts late, climbs the rear tower, can hit the moving boat and takes fall damage', () => {
  const s = round(),
    [a, b] = s.players,
    events = []
  selectPrimary(s, b, 8)
  const z = b.z
  input(s, b, start + 1499, { forward: 1, fire: true }, events)
  assert.equal(b.z, z)
  assert.equal(events.length, 0)
  input(s, a, start, { fire: true }, events)
  assert.equal(events.length, 1)
  b.x = tower.x
  let now = start + 1500
  for (let i = 0; i < 135; i++) {
    now += tick
    advanceMatch(s, now)
    input(s, b, now, { forward: b.y < tower.h ? 1 : 0 })
  }
  assert.equal(b.y, tower.h)
  const dx = a.x - b.x,
    dz = a.z - b.z
  input(
    s,
    b,
    now,
    {
      fire: true,
      focus: true,
      yaw: -Math.atan2(dx, -dz),
      pitch: Math.atan2(a.y + 1.6 - b.y - eyeHeight(b), Math.hypot(dx, dz))
    },
    events
  )
  assert.equal(events.at(-1).hit, a.id)
  assert.equal(events.at(-1).weapon, 8)
  // Walk off the side on a fresh round if the elevated hit ended the duel.
  if (s.phase === 'result') {
    advanceMatch(s, s.until)
    now = s.arrival - landing.approach + 1600
  }
  Object.assign(b, { x: tower.x + tower.w / 2 - 0.2, z: tower.z, y: tower.h, vy: 0 })
  for (let i = 0; i < 80; i++) {
    now += tick
    input(s, b, now, { yaw: 0, side: 1, jump: i === 0 })
  }
  assert.equal(b.y, 0)
  assert.ok(b.hp < 100 && b.fallHit.damage > 0)
})

test('attackers can press Drive at the helm in a 4v4 match to steer anywhere in the harbor, and heavy gunfire sinks the boat', () => {
  const s = round(8)
  const attackers = s.players.filter((p) => p.team === 0)
  const defenders = s.players.filter((p) => p.team === 1)
  assert.equal(attackers.length, 4)
  assert.equal(defenders.length, 4)
  assert.equal(s.boat.hp, BOAT_MAX_HP)

  const driver = attackers[0]
  const passenger = attackers[1]
  // Move driver to the stern helm and press Drive
  driver.x = s.boat.x + BOAT_HELM.x
  driver.z = s.boat.z + BOAT_HELM.z
  driver.boatLx = BOAT_HELM.x
  driver.boatLz = BOAT_HELM.z
  assert.equal(nearHelm(driver, s, start), true)
  input(s, driver, start + tick, { drive: true })
  assert.equal(s.boat.driver, driver.id)
  assert.equal(driver.driving, true)
  assert.equal(s.boat.manual, true)

  // Steer right and drive forward toward the eastern bay / Pier 02
  const startX = s.boat.x
  const startPassX = passenger.x
  let now = start + tick
  for (let i = 0; i < 65; i++) {
    now += tick
    advanceMatch(s, now)
    input(s, driver, now, { forward: 1, side: 1 })
  }
  assert.ok(s.boat.steer > 0.5, 'steering turns the outboard motors right')
  assert.ok(s.boat.yaw < -0.2, 'boat turns right under driver input')
  assert.ok(s.boat.x > startX + 2, 'boat sails freely east across the harbor')
  assert.ok(passenger.riding && passenger.x > startPassX + 2, 'teammates ride along with the moving boat')

  // Pressing Drive again releases the helm
  now += tick
  input(s, driver, now, { drive: true })
  assert.equal(s.boat.driver, null)
  assert.equal(driver.driving, false)

  // Heavy gunfire from a defender damages the boat hull until it sinks and dumps riders into the water
  const shooter = defenders[0]
  selectPrimary(s, shooter, 8) // Atlas heavy sniper (100 damage)
  Object.assign(shooter, {
    x: s.boat.x,
    z: landing.shore - 1,
    y: 0,
    hp: 100
  })
  const dx = s.boat.x - shooter.x,
    dz = s.boat.z - shooter.z,
    dy = landing.deckY - 0.1 - (shooter.y + eyeHeight(shooter))
  const aimYaw = -Math.atan2(dx, -dz)
  const aimPitch = Math.atan2(dy, Math.hypot(dx, dz))
  const shots = []
  for (let i = 0; i < 6 && !s.boat.sinking; i++) {
    now += 1600
    shooter.nextShot = 0
    shooter.trigger = false
    shooter.mags[0] = 5
    advanceMatch(s, now)
    input(s, shooter, now, { yaw: aimYaw, pitch: aimPitch, fire: true, focus: true }, shots)
  }
  assert.ok(shots.some((e) => e.boatHit), 'shots record hull hits on the boat')
  assert.equal(s.boat.hp, 0)
  assert.equal(s.boat.sinking, true)

  // Advance 2 seconds as the boat sinks beneath the waves -> riders dumped into water
  for (let i = 0; i < 65; i++) {
    now += tick
    advanceMatch(s, now)
  }
  assert.ok(s.boat.sinkDepth >= 0.72)
  assert.ok(attackers.every((p) => !p.riding && p.swimming && p.primaryLost))
})
