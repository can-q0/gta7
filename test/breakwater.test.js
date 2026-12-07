import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_PRIMARY,
  arenaMap,
  addFighter,
  configureSquads,
  guns,
  newMatch,
  startMatch,
  advanceMatch,
  applyInput,
  deployed,
  walk,
  STEP,
  removeFighter,
  openFloor,
  wallDistance,
  selectPrimary,
  eyeHeight
} from '../shared/arena.js'
import {
  BOAT_DRIVER_SEAT,
  BOAT_HELM,
  BOAT_MAX_HP,
  boatWorld,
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
  assert.ok(b.z > -63 && b.mags[0] < guns[DEFAULT_PRIMARY].mag)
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
  // Swimmers cannot fire or reload their weapon while in the water
  const swimShots = []
  const sidearmBefore = a.mags[1]
  input(s, a, start + 4000, { fire: true, gun: 1 }, swimShots)
  assert.equal(swimShots.length, 0, 'cannot fire weapon while swimming')
  assert.equal(a.mags[1], sidearmBefore)
  Object.assign(a, { x: -2.8, z: 23.5, swimVx: 0, swimVz: 0, y: landing.swimY, swimming: true })
  for (let i = 0; i < 90; i++) input(s, a, start + 4000 + i * tick, { forward: 1, jump: true })
  assert.ok(a.z >= 23 && a.swimming)
  for (const l of landing.ladders) {
    Object.assign(a, {
      x: l.face === 'east' ? l.x + 0.8 : l.x,
      z: l.face === 'east' ? l.z : l.z + 0.8,
      yaw: 0,
      swimVx: 0,
      swimVz: 0,
      y: landing.swimY,
      swimming: true
    })
    for (let i = 0; i < 80; i++)
      input(s, a, start + 4000 + i * tick, l.face === 'east' ? { side: -1 } : { forward: 1 })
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
  input(s, b, start + landing.defenderDelay - 1, { forward: 1, fire: true }, events)
  assert.equal(b.z, z)
  assert.equal(events.length, 0)
  input(s, a, start, { fire: true }, events)
  assert.equal(events.length, 1)
  b.x = tower.x
  let now = start + landing.defenderDelay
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
    now = s.arrival - landing.approach + landing.defenderDelay + 100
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
  // Move driver to the stern helm immediately at round start (during the 1s launch hold)
  driver.x = s.boat.x + BOAT_HELM.x
  driver.z = s.boat.z + BOAT_HELM.z
  driver.boatLx = BOAT_HELM.x
  driver.boatLz = BOAT_HELM.z
  assert.equal(nearHelm(driver, s, start), true)
  input(s, driver, start + tick, { drive: true })
  assert.equal(s.boat.driver, driver.id)
  assert.equal(driver.driving, true)
  assert.equal(s.boat.manual, true)

  // During the first 1 second, the boat stays at the launch line even with a driver pressing forward
  const launchX = s.boat.x
  const launchZ = s.boat.z
  let now = start + tick
  for (let i = 0; i < 20; i++) {
    now += tick
    advanceMatch(s, now)
    input(s, driver, now, { forward: 1, side: 1 })
  }
  assert.ok(now < start + landing.launchDelay)
  assert.equal(s.boat.x, launchX, 'boat does not move X during the 1s launch hold')
  assert.equal(s.boat.z, launchZ, 'boat does not move Z during the 1s launch hold')
  assert.equal(s.boat.speed, 0, 'boat speed stays 0 during the 1s launch hold')

  // After the 1-second launch hold ends, the boat immediately accelerates and steers right
  const startX = s.boat.x
  const startPassX = passenger.x
  now = start + landing.launchDelay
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

test('client boat prediction stays locked to helm with zero reconciliation lag-back and gentle docking never sinks the boat', () => {
  const server = round(4)
  const driver = server.players.find((p) => p.team === 0)
  // Place driver at the helm on server and client snapshot
  driver.x = server.boat.x + BOAT_HELM.x
  driver.z = server.boat.z + BOAT_HELM.z
  driver.boatLx = BOAT_HELM.x
  driver.boatLz = BOAT_HELM.z

  // Simulate client prediction clone (matching src/arena/game.js) once launch hold finishes
  let predicted = { ...driver }
  let predictedBoat = { ...server.boat }
  const pending = []
  let now = start + landing.launchDelay + tick

  // Queue 12 steps: enter helm then drive forward + steer right
  for (let seq = 1; seq <= 12; seq++) {
    now += tick
    const cmd = {
      seq,
      round: server.round,
      at: now,
      yaw: 0,
      pitch: 0,
      gun: 0,
      forward: seq === 1 ? 0 : 1,
      side: seq === 1 ? 0 : 1,
      focus: false,
      crouch: false,
      jump: false,
      fire: false,
      reload: false,
      drive: seq === 1
    }
    walk(predicted, cmd, { ...server, boat: predictedBoat }, cmd.at)
    pending.push(cmd)
    const seat = boatWorld(predictedBoat, BOAT_DRIVER_SEAT.x, BOAT_DRIVER_SEAT.z)
    assert.ok(Math.hypot(predicted.x - seat.x, predicted.z - seat.z) < 1e-6, 'predicted player stays locked to helm seat')
  }

  const preReconBoat = { x: predictedBoat.x, z: predictedBoat.z, yaw: predictedBoat.yaw }
  const preReconPlayer = { x: predicted.x, z: predicted.z }

  // Server processes the first 5 commands and broadcasts a snapshot
  for (const cmd of pending.slice(0, 5)) {
    advanceMatch(server, cmd.at)
    applyInput(server, driver, cmd, cmd.at, [])
    driver.ack = cmd.seq
  }

  // Client reconciles from server snapshot and replays the remaining 7 unacked steps
  predicted = { ...driver }
  predictedBoat = { ...server.boat }
  const remaining = pending.filter((c) => c.seq > driver.ack)
  for (const cmd of remaining) {
    walk(predicted, cmd, { ...server, boat: predictedBoat }, cmd.at)
  }

  assert.ok(Math.abs(predictedBoat.x - preReconBoat.x) < 1e-6, 'no boat X lag-back on reconciliation')
  assert.ok(Math.abs(predictedBoat.z - preReconBoat.z) < 1e-6, 'no boat Z lag-back on reconciliation')
  assert.ok(Math.abs(predictedBoat.yaw - preReconBoat.yaw) < 1e-6, 'no boat yaw snap on reconciliation')
  assert.ok(Math.hypot(predicted.x - preReconPlayer.x, predicted.z - preReconPlayer.z) < 1e-6, 'no driver camera lag-back')

  // Gentle docking / brushing Pier 01 while steering never wedges or sinks the boat
  const dockMatch = round(2)
  const captain = dockMatch.players[0]
  captain.x = dockMatch.boat.x + BOAT_HELM.x
  captain.z = dockMatch.boat.z + BOAT_HELM.z
  captain.boatLx = BOAT_HELM.x
  captain.boatLz = BOAT_HELM.z
  input(dockMatch, captain, start + tick, { drive: true })
  dockMatch.boat.x = -1.5
  dockMatch.boat.z = 27.6
  dockMatch.boat.yaw = 0
  dockMatch.boat.speed = 4.0
  let t = start + 2 * tick
  for (let i = 0; i < 45; i++) {
    t += tick
    advanceMatch(dockMatch, t)
    input(dockMatch, captain, t, { forward: 0.4, side: -0.6 })
  }
  assert.equal(dockMatch.boat.sinking, false, 'gentle pier brush does not sink the boat')
  assert.equal(dockMatch.boat.hp, BOAT_MAX_HP, 'gentle docking takes zero hull damage')

  // Jumping while driving leaves the helm cleanly on deck without falling in water
  t += tick
  input(dockMatch, captain, t, { jump: true })
  assert.equal(captain.driving, false)
  assert.equal(dockMatch.boat.driver, null)
  assert.equal(captain.riding, true)
  assert.equal(captain.swimming, false)
})

test('back-side bots also leave the boat cleanly when docked at a pier side or stern-out, and autopilot waits 1 second before moving', () => {
  const s = newMatch(landing.id),
    human = addFighter(s, 'human'),
    ai = new ArenaBots()
  s.hostId = human.id
  configureSquads(s, human, { t: 'addBot', team: 0, level: 'medium' }, start)
  configureSquads(s, human, { t: 'addBot', team: 0, level: 'medium' }, start)
  configureSquads(s, human, { t: 'addBot', team: 0, level: 'hard' }, start)
  configureSquads(s, human, { t: 'addBot', team: 1, level: 'easy' }, start)
  startMatch(s, human, start)

  // Autopilot holds at launchZ for the first 1 second, then moves forward
  assert.equal(boatZ(s, start + 500), landing.launchZ)
  assert.equal(boatZ(s, start + landing.launchDelay), landing.launchZ)
  assert.ok(boatZ(s, start + landing.launchDelay + 1000) < landing.launchZ - 1)

  // Human docks the boat along the EAST SIDE of Pier 01 and steps onto dry land, leaving back-side bots aboard
  const nowStart = start + landing.launchDelay + 2000
  s.boat.manual = true
  s.boat.driver = null
  s.boat.x = 0.4
  s.boat.z = 18.5
  s.boat.yaw = 0.25
  s.boat.speed = 0
  Object.assign(human, { x: -4, z: 16, y: 0, riding: false, driving: false })
  const raiderBots = s.players.filter((p) => p.bot && p.team === 0)
  // Place two bots on the back side of the boat (lz = +2.0, +2.8)
  for (const [idx, b] of raiderBots.entries()) {
    b.riding = true
    b.boatLx = idx % 2 ? 0.9 : -0.9
    b.boatLz = idx === 0 ? -0.8 : 2.0 + idx * 0.4
    const w = boatWorld(s.boat, b.boatLx, b.boatLz)
    b.x = w.x
    b.z = w.z
    b.y = landing.deckY
  }
  let now = nowStart
  for (let i = 0; i < 180; i++) {
    now += tick
    advanceMatch(s, now)
    ai.step(s, now, [])
  }
  assert.ok(
    raiderBots.every((b) => !b.riding && !b.primaryLost && dryLand(b.x, b.z)),
    'all bots including rear-deck bots disembark cleanly onto Pier 01'
  )
})

test('raider bots drive the boat themselves when no human attacker is aboard, and yield the helm when a human is aboard', () => {
  // Case 1: Human is Defender, all 4 Raiders are bots -> a Raider bot drives the boat!
  const s = newMatch(landing.id),
    host = addFighter(s, 'host'),
    ai = new ArenaBots()
  s.hostId = host.id
  configureSquads(s, host, { t: 'team', team: 1 }, start)
  for (const level of ['medium', 'medium', 'hard', 'medium'])
    configureSquads(s, host, { t: 'addBot', team: 0, level }, start)
  startMatch(s, host, start)

  // Round 1: bot takes helm, drives to Pier 01, docks, and squad disembarks
  let botDroveR1 = false
  let now = start
  for (let i = 0; i < Math.ceil((landing.approach + 6000) / tick); i++) {
    now = start + i * tick
    advanceMatch(s, now)
    ai.step(s, now, [])
    if (s.boat.driver && s.boat.manual) botDroveR1 = true
  }
  assert.equal(botDroveR1, true, 'raider bot took the helm in round 1')
  assert.equal(s.boat.botDocked, true, 'raider bot completed docking in round 1')
  assert.ok(s.players.filter((p) => p.bot).every((p) => !p.riding && !p.primaryLost && dryLand(p.x, p.z)))

  // Force Round 2 -> bot captain steers EAST toward Pier 02!
  s.phase = 'result'
  s.until = now
  advanceMatch(s, now)
  assert.equal(s.round, 2)
  let botDroveR2 = false
  let maxBoatX = s.boat.x
  for (let i = 1; i <= Math.ceil((landing.approach + 9000) / tick); i++) {
    host.hp = 999
    now += tick
    advanceMatch(s, now)
    ai.step(s, now, [])
    if (s.boat.driver && s.boat.manual) botDroveR2 = true
    if (s.boat.x > maxBoatX) maxBoatX = s.boat.x
  }
  assert.equal(botDroveR2, true, 'raider bot took the helm in round 2')
  assert.ok(maxBoatX > 10, 'raider bot steered east to Pier 02 on round 2')
  assert.equal(s.boat.botDocked, true, 'raider bot docked at Pier 02')
  assert.ok(s.players.filter((p) => p.bot).every((p) => !p.riding && !p.primaryLost && dryLand(p.x, p.z)))

  // Force Round 3 -> bot captain sweeps around the open East Bay to East Pier 03!
  s.phase = 'result'
  s.until = now
  advanceMatch(s, now)
  assert.equal(s.round, 3)
  let maxEastX = s.boat.x
  let minEastZ = s.boat.z
  for (let i = 1; i <= Math.ceil((landing.approach + 16000) / tick); i++) {
    host.hp = 999
    now += tick
    advanceMatch(s, now)
    ai.step(s, now, [])
    if (s.boat.x > maxEastX) maxEastX = s.boat.x
    if (s.boat.z < minEastZ) minEastZ = s.boat.z
  }
  assert.ok(maxEastX > 56, 'boat sails into the expanded open East Bay')
  assert.ok(minEastZ < -15, 'boat flanks north along the open East side up to East Pier 03')
  assert.equal(s.boat.botDocked, true, 'raider bot docked at East Pier 03')
  assert.ok(s.players.filter((p) => p.bot).every((p) => !p.riding && !p.primaryLost && dryLand(p.x, p.z)))

  // Case 2: Human is a Raider aboard the boat with 3 Raider bots -> bots NEVER steal the helm!
  const withHuman = newMatch(landing.id),
    humanRaider = addFighter(withHuman, 'human-raider'),
    ai2 = new ArenaBots()
  withHuman.hostId = humanRaider.id
  configureSquads(withHuman, humanRaider, { t: 'addBot', team: 0, level: 'hard' }, start)
  configureSquads(withHuman, humanRaider, { t: 'addBot', team: 0, level: 'medium' }, start)
  configureSquads(withHuman, humanRaider, { t: 'addBot', team: 1, level: 'medium' }, start)
  startMatch(withHuman, humanRaider, start)
  let t2 = start
  for (let i = 1; i <= 120; i++) {
    t2 += tick
    advanceMatch(withHuman, t2)
    ai2.step(withHuman, t2, [])
    assert.equal(withHuman.boat.driver, null, 'bots leave the helm open when a human attacker is on the boat')
  }
})

test('Breakwater switches Raiders and Defenders after Round 4 and swaps one more time at 4-4 (Round 9)', () => {
  const s = round(2)
  const [t0, t1] = s.players
  let now = start

  const scoreRound = (winnerTeam) => {
    const shooter = winnerTeam === 0 ? t0 : t1
    const victim = winnerTeam === 0 ? t1 : t0
    // Advance into live phase so both teams are deployed
    advanceMatch(s, (now = s.until))
    assert.equal(s.phase, 'live')
    Object.assign(shooter, { x: 0, z: -20, y: 0, riding: false, driving: false, swimming: false, yaw: 0, pitch: 0 })
    Object.assign(victim, { x: 0, z: -28, y: 0, riding: false, driving: false, swimming: false, yaw: Math.PI, pitch: 0 })
    for (let k = 0; k < 5 && victim.hp > 0; k++) {
      now += 650
      input(s, shooter, now, { yaw: 0, pitch: 0, fire: true })
    }
    assert.equal(victim.hp, 0)
  }

  // Rounds 1-4: Team 0 rides the boat, Team 1 defends the piers (2-2 tie after R4)
  for (let r = 1; r <= 4; r++) {
    assert.equal(s.round, r)
    assert.equal(s.sidesSwapped, false)
    assert.equal(s.attackTeam, 0)
    assert.equal(t0.riding, true, `Round ${r}: Team 0 spawns on boat`)
    assert.equal(t1.riding, false, `Round ${r}: Team 1 spawns on piers`)
    assert.equal(deployed(s, t0, s.roundStarted + 500), true)
    assert.equal(deployed(s, t1, s.roundStarted + 500), false, 'Defenders hold 2.5s delay')
    scoreRound(r % 2 === 1 ? 0 : 1)
    assert.equal(s.phase, 'result')
    advanceMatch(s, (now = s.until))
  }

  // Rounds 5-8: SIDES SWAPPED! Team 1 rides & drives the boat, Team 0 defends the piers!
  for (let r = 5; r <= 8; r++) {
    assert.equal(s.round, r)
    assert.equal(s.sidesSwapped, true, `Round ${r}: sides swapped after Round 4`)
    assert.equal(s.attackTeam, 1, `Round ${r}: Team 1 attacks on the boat`)
    assert.equal(t1.riding, true, `Round ${r}: Team 1 spawns on boat`)
    assert.equal(t0.riding, false, `Round ${r}: Team 0 spawns on piers`)
    assert.equal(deployed(s, t1, s.roundStarted + 500), true, 'New Raiders deploy immediately')
    assert.equal(deployed(s, t0, s.roundStarted + 500), false, 'New Defenders hold 2.5s delay')
    if (r === 5) {
      // Verify Team 1 (now Raider) can take the helm and drive the boat in Round 5!
      t1.x = s.boat.x + BOAT_HELM.x
      t1.z = s.boat.z + BOAT_HELM.z
      t1.boatLx = BOAT_HELM.x
      t1.boatLz = BOAT_HELM.z
      assert.equal(nearHelm(t1, s, s.roundStarted + 200), true, 'Swapped Raider near helm')
      input(s, t1, s.roundStarted + 200, { drive: true })
      assert.equal(t1.driving, true, 'Team 1 drives the boat after side swap')
      assert.equal(s.boat.driver, t1.id)
      // And Team 0 (now Defender) standing grounded on Pier 01 can shoot and damage the boat hull!
      const dmgAt = s.roundStarted + landing.defenderDelay + 200
      s.boat.x = -8
      s.boat.z = 34
      Object.assign(t0, { x: -8, z: 22, y: 0, vy: 0, vx: 0, vz: 0, riding: false, swimming: false })
      const hpBefore = s.boat.hp
      input(s, t0, dmgAt, { yaw: Math.PI, pitch: -0.14, focus: true, fire: true })
      assert.ok(s.boat.hp < hpBefore, 'Swapped Defender can damage the boat hull')
    }
    scoreRound(r % 2 === 1 ? 0 : 1)
    assert.equal(s.phase, 'result')
    advanceMatch(s, (now = s.until))
  }

  // 4-4 tie -> Round 9 switches ONE MORE TIME back to Team 0 on boat / Team 1 on piers!
  assert.deepEqual(s.score, [4, 4])
  assert.equal(s.round, 9)
  assert.equal(s.sidesSwapped, false, '4-4 Round 9 switches sides one more time')
  assert.equal(s.attackTeam, 0)
  assert.equal(t0.riding, true, 'Round 9: Team 0 back on the boat')
  assert.equal(t1.riding, false, 'Round 9: Team 1 back on the piers')

  scoreRound(0)
  assert.equal(s.phase, 'finished')
  assert.equal(s.winner, 0)
  assert.deepEqual(s.score, [5, 4])
})
