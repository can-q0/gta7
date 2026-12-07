import test from 'node:test'
import assert from 'node:assert/strict'
import {
  STEP,
  addFighter,
  advanceMatch,
  applyInput,
  configureSquads,
  isAirborne,
  newMatch,
  openFloor,
  startMatch,
  wallDistance
} from '../shared/arena.js'
import {
  alpine,
  ALPINE_BOMB_DEFUSE_MS,
  ALPINE_BOMB_FUSE_MS,
  ALPINE_BOMB_PLANT_MS,
  ALPINE_INTRO_MS,
  ALPINE_SHORT_INTRO_MS,
  ALPINE_SWAP_INTRO_MS,
  ALPINE_Y_HIGH,
  ALPINE_Y_LOW,
  ALPINE_Y_MID,
  alpineFloorAt,
  alpineOpen,
  alpineRayBoxes,
  alpineZoneAt,
  CABLE_BAYS,
  cableCarState,
  cableElevationAtZ,
  isAlpineAttacker,
  moveAlpine
} from '../shared/alpine.js'
import { ArenaBots } from '../shared/arena-bots.js'
import { ArenaAudio } from '../src/arena/audio.js'
import { classifyTension } from '../src/arena/tension-score.js'
import { MapTelemetry } from '../src/arena/alpine-stats.js'
import { localRooms } from '../scripts/rooms-local.mjs'

const tick = STEP * 1000
const start = 2000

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

function setupLive(size = 8, options = {}) {
  const s = newMatch(alpine.id, options)
  for (let i = 0; i < size; i++) addFighter(s, 'p' + i)
  startMatch(s, s.players[0], start)
  const liveAt = s.until
  advanceMatch(s, liveAt)
  assert.equal(s.phase, 'live')
  return { s, now: liveAt }
}

test('Alpine Outpost cable car arrival lasts 7s on Round 1, shortens on Round 2+, protects players during arrival, and opens doors seamlessly at live', () => {
  const s = newMatch(alpine.id)
  for (let i = 0; i < 8; i++) addFighter(s, 'p' + i)
  startMatch(s, s.players[0], start)

  assert.equal(s.phase, 'countdown')
  assert.equal(s.until - start, ALPINE_INTRO_MS, 'Round 1 full intro lasts 7.0 seconds')
  const attackers = s.players.filter((p) => isAlpineAttacker(s, p))
  const defenders = s.players.filter((p) => !isAlpineAttacker(s, p))
  assert.equal(attackers.length, 4)
  assert.equal(defenders.length, 4)
  assert.ok(attackers.every((p) => p.inCableCar), 'all attackers begin inside the cable cars')
  assert.ok(defenders.every((p) => !p.inCableCar), 'defenders begin inside the outpost')

  // Mid-arrival: cable cars glide up from the deep mountain valley and nobody can shoot or take damage
  const mid = start + 3500
  advanceMatch(s, mid)
  const carMid = cableCarState(s, mid)
  assert.ok(carMid.z > 32 && carMid.z < 105, 'cable car travels up from valley')
  assert.ok(carMid.y < ALPINE_Y_HIGH, 'cable car climbs in altitude toward station')
  assert.equal(carMid.doorOpen, 0, 'cabin doors stay sealed while suspended over the valley')

  const events = []
  stepCmd(s, attackers[0], mid, { forward: 1, fire: true }, events)
  stepCmd(s, defenders[0], mid, { forward: 1, fire: true }, events)
  assert.equal(events.length, 0, 'weapons disabled / players protected during cable car arrival')
  assert.ok(s.players.every((p) => p.hp === 100))

  // Just before live: cable car is docked and pneumatic doors are opening
  const doorAt = s.until - 250
  advanceMatch(s, doorAt)
  const carDoor = cableCarState(s, doorAt)
  assert.equal(carDoor.docked, true, 'cable car docks cleanly before doors open')
  assert.ok(carDoor.doorOpen > 0.5, 'automatic cabin doors open as countdown ends')

  // Exact transition into live: attackers stand seamlessly on Cable Station deck (y = 4.0)
  const liveAt = s.until
  advanceMatch(s, liveAt)
  assert.equal(s.phase, 'live')
  assert.ok(attackers.every((p) => !p.inCableCar), 'attackers seamlessly exit arrival lock')
  for (const p of s.players) {
    assert.equal(
      openFloor(p.x, p.z, alpine.id, p.y),
      true,
      `spawn (${p.x}, ${p.y}, ${p.z}) must be unobstructed`
    )
    const sup = alpineFloorAt(p.x, p.z, p.y)
    assert.ok(sup && Math.abs(sup.y - p.y) < 0.05, `spawn (${p.x}, ${p.y}, ${p.z}) stands on solid deck`)
  }

  // Eliminate defenders -> transition to Round 2 -> shortened arrival animation!
  for (const d of defenders) d.hp = 0
  advanceMatch(s, liveAt + tick)
  assert.equal(s.phase, 'result')
  const r2Start = s.until
  advanceMatch(s, r2Start)
  assert.equal(s.round, 2)
  assert.equal(s.phase, 'countdown')
  assert.ok(
    Math.abs(s.until - r2Start - ALPINE_SHORT_INTRO_MS) < 1e-6,
    'Round 2 uses shortened 4.2s cable car arrival animation'
  )
})

test('Alpine Outpost spawns have zero opposing spawn-to-spawn sightlines and every landmark zone is distinct', () => {
  const { s } = setupLive(8)
  const attackers = s.players.filter((p) => isAlpineAttacker(s, p))
  const defenders = s.players.filter((p) => !isAlpineAttacker(s, p))
  for (const a of attackers) {
    for (const d of defenders) {
      const origin = [a.x, a.y + 1.56, a.z]
      const dx = d.x - a.x,
        dy = d.y + 1.56 - origin[1],
        dz = d.z - a.z
      const dist = Math.hypot(dx, dy, dz)
      const hit = wallDistance(origin, [dx / dist, dy / dist, dz / dist], alpine.id)
      assert.ok(hit < dist, `expected solid cover between attacker (${a.x},${a.y},${a.z}) and defender (${d.x},${d.y},${d.z})`)
    }
  }

  // Verify all 7 iconic named landmarks exist and return accurate zones, levels, and footstep surfaces
  const samples = [
    [0, ALPINE_Y_HIGH, 23, 'Cable Station', 'L2', 'concrete', true],
    [0, ALPINE_Y_HIGH, -22, 'Command Center', 'L2', 'concrete', true],
    [25, ALPINE_Y_HIGH, 9, 'Observation Deck', 'L2', 'snow', false],
    [0, ALPINE_Y_HIGH, 5, 'Skybridge', 'L2', 'metal', true],
    [-29.5, ALPINE_Y_MID, -3, 'Power Station', 'L1', 'concrete', true],
    [28, ALPINE_Y_MID, -2, 'Communications Tower', 'L1', 'snow', false],
    [0, ALPINE_Y_LOW, -2, 'Maintenance Level', 'B1', 'concrete', true]
  ]
  for (const [x, y, z, zone, level, surface, indoor] of samples) {
    const info = alpineZoneAt(x, y, z)
    assert.equal(info.zone, zone)
    assert.equal(info.level, level)
    assert.equal(info.surface, surface)
    assert.equal(info.indoor, indoor)
  }
})

test('Alpine Outpost 3D verticality lets players walk smoothly across all 3 tiers (L2 -> L1 -> B1 -> L1 -> L2) and blocks vertical fire through floor slabs', () => {
  const { s, now: t0 } = setupLive(2)
  const p = s.players[0]
  let now = t0

  // 1. Walk North out of Cable Station (L2, y=4.0) straight down the Center Grand Staircase to Central Courtyard (L1, y=0.0)
  p.x = 2.0
  p.y = ALPINE_Y_HIGH
  p.z = 21.5
  p.yaw = 0 // -Z (North)
  for (let i = 0; i < 75; i++) {
    now += tick
    stepCmd(s, p, now, { forward: 1, yaw: 0 })
  }
  assert.ok(p.z < 11.5, `walked down Grand Staircase onto Central Courtyard (z=${p.z.toFixed(2)})`)
  assert.ok(Math.abs(p.y - ALPINE_Y_MID) < 0.05, `landed cleanly at Ground L1 y=0 (got ${p.y})`)

  // 2. Walk down South Maintenance Stair (x=8, z: 18 -> 10) from L1 (y=0.0) into Maintenance Level (B1, y=-3.6)
  p.x = 8
  p.y = ALPINE_Y_MID
  p.z = 18.8
  for (let i = 0; i < 65; i++) {
    now += tick
    stepCmd(s, p, now, { forward: 1, yaw: 0 })
  }
  assert.ok(p.z < 10.2, `walked down South Maintenance Stair (z=${p.z.toFixed(2)})`)
  assert.ok(Math.abs(p.y - ALPINE_Y_LOW) < 0.05, `reached Maintenance Level B1 y=-3.6 (got ${p.y})`)

  // 3. Walk up Command West Interior Stair (x=-15, z: -16 -> -24) from L1 (y=0.0) to Command Center L2 (y=4.0)
  p.x = -15
  p.y = ALPINE_Y_MID
  p.z = -15.0
  for (let i = 0; i < 65; i++) {
    now += tick
    stepCmd(s, p, now, { forward: 1, yaw: 0 })
  }
  assert.ok(p.z < -23.8, `climbed Command West Stair (z=${p.z.toFixed(2)})`)
  assert.ok(Math.abs(p.y - ALPINE_Y_HIGH) < 0.05, `reached Command Center L2 y=4.0 (got ${p.y})`)

  // 4. Verify floor slabs block vertical bullets between floors (Skybridge floor blocks L2 -> L1 shot)
  const hitDown = wallDistance([0, ALPINE_Y_HIGH + 1.56, 5], [0, -1, 0], alpine.id)
  assert.ok(hitDown > 1.4 && hitDown < 1.7, `Skybridge deck blocks downward shot cleanly (${hitDown.toFixed(2)}m)`)
  // Ground slab above Maintenance blocks L1 -> B1 shot
  const hitMaint = wallDistance([0, 1.56, 0], [0, -1, 0], alpine.id)
  assert.ok(hitMaint > 1.4 && hitMaint < 1.7, `Ground floor slab seals Maintenance ceiling (${hitMaint.toFixed(2)}m)`)

  // 5. Verify perimeter cliff boundaries strictly prevent wandering off into decorative mountains
  p.x = 33.4
  p.y = ALPINE_Y_HIGH
  p.z = 10
  for (let i = 0; i < 20; i++) {
    now += tick
    stepCmd(s, p, now, { side: 1, yaw: 0 })
  }
  assert.ok(p.x < 33.7, 'Observation Deck cliff railing keeps players safely inside playable bounds')
})

test('Alpine Outpost preserves competitive Attack & Defend rules: plant A/B, detach, elimination, and Round 5 side swap', () => {
  const { s, now: t0 } = setupLive(4, { mode: 'competitive' })
  let now = t0
  const atk = s.players.find((p) => isAlpineAttacker(s, p))
  const def = s.players.find((p) => !isAlpineAttacker(s, p))

  // Plant C4 at Site A (Command Center L2, y = 4.0)
  const siteA = alpine.sites[0]
  atk.x = siteA.x
  atk.y = siteA.y
  atk.z = siteA.z + 2.2
  for (let i = 0; i < Math.ceil(ALPINE_BOMB_PLANT_MS / tick) + 3; i++) {
    now += tick
    advanceMatch(s, now)
    stepCmd(s, atk, now, { interact: true })
  }
  assert.equal(s.bomb.state, 'planted')
  assert.equal(s.bomb.siteId, 'A')
  assert.equal(s.bomb.y, ALPINE_Y_HIGH)

  // Defender detaches C4 -> Defenders score +1!
  def.x = s.bomb.x
  def.y = s.bomb.y
  def.z = s.bomb.z
  for (let i = 0; i < Math.ceil(ALPINE_BOMB_DEFUSE_MS / tick) + 3; i++) {
    now += tick
    stepCmd(s, def, now, { interact: true })
    advanceMatch(s, now)
  }
  assert.equal(s.bomb.state, 'defused')
  assert.equal(s.phase, 'result')
  assert.equal(s.winner, 1)
  assert.deepEqual(s.score, [0, 1])

  // Fast-forward Rounds 2, 3, 4 -> verify Round 5 swaps Attackers & Defenders!
  for (let r = 2; r <= 4; r++) {
    now = s.until + tick
    advanceMatch(s, now) // countdown
    now = s.until + tick
    advanceMatch(s, now) // live
    assert.equal(s.round, r)
    assert.equal(s.attackTeam, 0)
    // Attackers win by planting & detonating on Site B (Power Station L1)
    s.bomb.state = 'planted'
    s.bomb.siteId = 'B'
    s.bomb.detonateAt = now
    now += tick
    advanceMatch(s, now)
    assert.equal(s.phase, 'result')
    assert.equal(s.winner, 0)
  }

  now = s.until + tick
  advanceMatch(s, now)
  assert.equal(s.round, 5)
  assert.equal(s.sidesSwapped, true, 'sides swap cleanly after Round 4')
  assert.equal(s.attackTeam, 1, 'Team 1 rides the cable cars as Attackers on Round 5')
  assert.ok(
    s.players.filter((p) => p.team === 1).every((p) => p.inCableCar),
    'new Attackers spawn inside the cable cars after side swap'
  )
})

test('Alpine Outpost 3D multi-floor AI bots navigate out of Cable Station across stairs to plant at Site A (L2) and Site B (L1), and defender bots rotate to detach', () => {
  // 1. All-bot Attackers leave Cable Station (L2), traverse stairs/Skybridge, and plant C4 at Site A (L2)
  {
    const s = newMatch(alpine.id),
      host = addFighter(s, 'host'),
      ai = new ArenaBots()
    s.hostId = host.id
    configureSquads(s, host, { t: 'team', team: 1 }, start)
    for (const level of ['hard', 'medium'])
      configureSquads(s, host, { t: 'addBot', team: 0, level }, start)
    startMatch(s, host, start)
    let now = s.until
    advanceMatch(s, now)
    // Keep host alive tucked safely in Maintenance far from Site A so attackers navigate & plant
    host.x = 24
    host.y = ALPINE_Y_LOW
    host.z = -2
    for (let i = 0; i < 1200 && s.bomb.state !== 'planted'; i++) {
      now += tick
      advanceMatch(s, now)
      ai.step(s, now, [])
    }
    assert.equal(s.bomb.state, 'planted', 'attacker bot navigated from Cable Station across 3D deck to plant C4 at an Alpine site')
    assert.ok(['A', 'B'].includes(s.bomb.siteId), `expected valid Alpine bomb site, got ${s.bomb.siteId}`)
  }

  // 2. Defender bots navigate across floors from Command L2 down stairs to detach a Site B (Power Station L1) bomb
  {
    const s = newMatch(alpine.id),
      host = addFighter(s, 'host'),
      ai = new ArenaBots()
    s.hostId = host.id
    configureSquads(s, host, { t: 'addBot', team: 1, level: 'hard' }, start)
    configureSquads(s, host, { t: 'addBot', team: 1, level: 'medium' }, start)
    startMatch(s, host, start)
    let now = s.until
    advanceMatch(s, now)
    // Keep attacker host tucked inside Cable Station while Site B bomb ticks
    const siteB = alpine.sites[1]
    s.bomb.state = 'planted'
    s.bomb.siteId = 'B'
    s.bomb.x = siteB.x
    s.bomb.y = siteB.y
    s.bomb.z = siteB.z
    s.bomb.plantedAt = now
    s.bomb.detonateAt = now + ALPINE_BOMB_FUSE_MS
    for (let i = 0; i < 1200 && s.phase === 'live'; i++) {
      now += tick
      advanceMatch(s, now)
      ai.step(s, now, [])
    }
    assert.equal(s.bomb.state, 'defused', 'defender bot descended stairs across floors to Power Station Site B and detached C4')
    assert.equal(s.winner, 1)
  }
})

test('Cloudflare ArenaRoom creates, lists, and serves an Alpine Outpost match over WebSockets', async (t) => {
  const runtime = await localRooms()
  const sockets = []
  t.after(async () => {
    for (const ws of sockets) ws.close(1000)
    await runtime.dispose()
  })
  const base = (await runtime.ready).origin
  const res = await fetch(base + '/api/arenas?listed=1&map=alpine', { method: 'POST' })
  assert.equal(res.status, 201)
  const { code } = await res.json()

  const connect = () =>
    new Promise((resolve, reject) => {
      const ws = new WebSocket(
        base.replace('http:', 'ws:') + '/api/arenas/' + code + '/socket?maps=4&arsenal=2'
      )
      sockets.push(ws)
      const client = { ws, state: null, id: null }
      ws.onmessage = ({ data }) => {
        const m = JSON.parse(data)
        if (m.t === 'welcome') client.id = m.id
        if (m.t === 'arena') {
          client.state = m.match
          resolve(client)
        }
      }
      ws.onerror = reject
    })

  const host = await connect()
  const guest = await connect()
  assert.equal(host.state.map, 'alpine')
  assert.equal(guest.state.map, 'alpine')

  // Verify room directory reports map: 'alpine'
  await new Promise((r) => setTimeout(r, 80))
  const listRes = await fetch(base + '/api/arenas')
  const { rooms } = await listRes.json()
  assert.ok(rooms.some((r) => r.code === code && r.map === 'alpine'))
})

test('Alpine audio helpers, tension score classification, and map telemetry run safely without DOM', () => {
  const audio = new ArenaAudio()
  assert.doesNotThrow(() => {
    audio.alpineAmbience({ active: true, indoor: false, cableSpeed: 10, inCableCar: true })
    audio.alpineAmbience({ active: false })
    audio.footstep('snow')
    audio.footstep('metal')
    audio.footstep('grate')
    audio.footstep('concrete')
    audio.play('cable-door')
  })

  const now = 100_000
  const players = [
    { id: 'a', team: 0, hp: 100, inCableCar: true },
    { id: 'b', team: 1, hp: 100, inCableCar: false }
  ]
  const infil = classifyTension({ map: 'alpine', phase: 'countdown', until: now + 6000, players }, players[0], now, true)
  assert.equal(infil.mode, 'approach')
  const armed = classifyTension(
    { map: 'alpine', phase: 'live', until: now + 40_000, players, bomb: { state: 'planted', detonateAt: now + 10_000 } },
    players[0],
    now,
    true
  )
  assert.equal(armed.mode, 'critical')

  const tel = new MapTelemetry()
  assert.doesNotThrow(() => {
    tel.sampleFrame(1 / 60, 'alpine', { x: 0, y: 4, z: 5, hp: 100 }, 'Skybridge', true)
    tel.recordRoundEnd(
      { map: 'alpine', phase: 'result', round: 1, roundStarted: now - 42_000, score: [1, 0], winner: 0, attackTeam: 0, bomb: { state: 'detonated', siteId: 'A' } },
      now
    )
    const sum = tel.summary('alpine')
    assert.ok(sum && typeof sum.atkPct === 'number')
  })
})

test('Alpine Outpost geometry has zero coplanar z-fighting overlaps across floors and solids, and Phase 1 cable car camera stays strictly outside cabins and station walls', () => {
  const EPS = 0.005
  const overlap1D = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0)
  const overlaps = (a, b) => {
    const ox = overlap1D(a.x0, a.x1, b.x0, b.x1)
    const oy = overlap1D(a.y0, a.y1, b.y0, b.y1)
    const oz = overlap1D(a.z0, a.z1, b.z0, b.z1)
    if (ox > EPS && oy > EPS && oz > EPS) return true
    const xFace = (Math.abs(a.x0 - b.x0) < EPS || Math.abs(a.x1 - b.x1) < EPS) && ox > EPS
    const yFace = (Math.abs(a.y0 - b.y0) < EPS || Math.abs(a.y1 - b.y1) < EPS) && oy > EPS
    const zFace = (Math.abs(a.z0 - b.z0) < EPS || Math.abs(a.z1 - b.z1) < EPS) && oz > EPS
    return (xFace && oy > EPS && oz > EPS) || (yFace && ox > EPS && oz > EPS) || (zFace && ox > EPS && oy > EPS)
  }

  const floors = alpine.floors
    .filter((f) => !f.dockBay)
    .map((f, i) => ({
      id: `floor#${i}(${f.surface}@${f.x},${f.z},y=${f.y})`,
      x0: f.x - f.w / 2,
      x1: f.x + f.w / 2,
      y0: f.y - 0.34,
      y1: f.y,
      z0: f.z - f.d / 2,
      z1: f.z + f.d / 2
    }))
  const solids = alpine.solids
    .filter((b) => b.kind !== 'slab' && b.kind !== 'cabinCollider')
    .map((b, i) => ({
      id: `solid#${i}(${b.kind}@${b.x},${b.z},y=${b.y0}..${b.y1})`,
      x0: b.x - b.w / 2,
      x1: b.x + b.w / 2,
      y0: b.y0,
      y1: b.y1,
      z0: b.z - b.d / 2,
      z1: b.z + b.d / 2
    }))

  const collisions = []
  for (let i = 0; i < floors.length; i++) {
    for (let j = i + 1; j < floors.length; j++) {
      if (overlaps(floors[i], floors[j])) collisions.push(`${floors[i].id} <-> ${floors[j].id}`)
    }
  }
  for (let i = 0; i < solids.length; i++) {
    for (let j = i + 1; j < solids.length; j++) {
      if (overlaps(solids[i], solids[j])) collisions.push(`${solids[i].id} <-> ${solids[j].id}`)
    }
    for (let j = 0; j < floors.length; j++) {
      if (overlaps(solids[i], floors[j])) collisions.push(`${solids[i].id} <-> ${floors[j].id}`)
    }
  }
  assert.deepEqual(collisions, [], `Expected zero coplanar overlaps, found: ${collisions.join('; ')}`)

  // Verify arriving cable cars (both cabin hull and overhead bogie) NEVER clip any floor slab, wall, railing, or roof!
  const carHits = []
  const allBoxes = [...floors, ...solids]
  for (let step = 0; step <= 80; step++) {
    const z = 108 + (29.5 - 108) * (step / 80)
    const y = cableElevationAtZ(z)
    for (const bay of CABLE_BAYS) {
      const parts = [
        { name: 'cabin', x0: bay.x - 1.87, x1: bay.x + 1.87, y0: y - 0.18, y1: y + 3.26, z0: z - 2.41, z1: z + 2.41 },
        { name: 'bogie', x0: bay.x - 0.45, x1: bay.x + 0.45, y0: y + 3.26, y1: y + 5.93, z0: z - 1.92, z1: z + 1.92 }
      ]
      for (const part of parts) {
        for (const box of allBoxes) {
          if (
            overlap1D(part.x0, part.x1, box.x0, box.x1) > 0.01 &&
            overlap1D(part.y0, part.y1, box.y0, box.y1) > 0.01 &&
            overlap1D(part.z0, part.z1, box.z0, box.z1) > 0.01
          ) {
            carHits.push(`${bay.id} ${part.name}@z=${z.toFixed(1)} <-> ${box.id}`)
          }
        }
      }
    }
  }
  assert.deepEqual(carHits, [], `Expected zero arriving cable car structure hits, found: ${carHits.slice(0, 5).join('; ')}`)

  // Verify Phase 1 exterior camera stays cleanly outside Cable Station wall (z=34.1), pylons (|x|<=9.2) & both cabins
  for (const round of [1, 2, 5]) {
    const dur = round === 1 ? ALPINE_INTRO_MS : round === 5 ? ALPINE_SWAP_INTRO_MS : ALPINE_SHORT_INTRO_MS
    const cutT = round <= 1 ? 0.46 : 0.24
    const s = { map: alpine.id, phase: 'countdown', round, roundStarted: start, until: start + dur }
    for (let step = 0; step <= 20; step++) {
      const f = (step / 20) * cutT
      const car = cableCarState(s, start + dur * f)
      const phase1T = f / cutT
      for (const bay of CABLE_BAYS) {
        const sideSign = bay.x < 0 ? -1 : 1
        const extX = bay.x + sideSign * (12.5 - phase1T * 3.8)
        const extZ = car.z + 13.5 - phase1T * 3.5
        assert.ok(extZ > 45, `R${round} exterior camera z=${extZ.toFixed(1)} stays well south of Cable Station cliff`)
        assert.ok(Math.abs(extX) > 15, `R${round} exterior camera |x|=${Math.abs(extX).toFixed(1)} stays clear of cabins & pylons`)
      }
    }
  }
})

test('Alpine Outpost jumping, stairs, railings, windows, voids, raybox materials, and 4v4 bots stay completely bug-free', () => {
  // 1. Zero jump-trap solids: jumping at peak height (+0.95m) never clips inside crates/barriers/consoles/railings/sills
  const jumpTraps = []
  for (const b of alpine.solids) {
    if (b.kind === 'slab' || b.kind === 'roof' || b.kind === 'lintel') continue
    if (alpineOpen(b.x, b.z, b.y0 + 0.95, false) && !alpineOpen(b.x, b.z, b.y0, false)) {
      jumpTraps.push(`${b.kind}@(${b.x},${b.z})`)
    }
  }
  assert.deepEqual(jumpTraps, [], `Expected zero jump-trap solids, found: ${jumpTraps.slice(0, 6).join(', ')}`)

  // 2. Jumping inside Skybridge never escapes through panoramic glass windows
  {
    const p = { x: 0, y: ALPINE_Y_HIGH, z: 7.2, vy: 0, hp: 100, crouch: false }
    for (let i = 0; i < 22; i++) {
      moveAlpine(p, { map: alpine.id, bomb: null }, { jump: i === 0, interact: false }, i * tick, 0, 5.45 * STEP, STEP)
    }
    assert.ok(p.z <= 7.8, `Skybridge glass must block jump-through (ended at z=${p.z.toFixed(2)})`)
  }

  // 3. Walking DOWN all 10 staircases keeps player grounded (zero airborne stutter / false jump spread) and allows jumping
  for (const r of alpine.ramps) {
    const dirDown = Math.sign(r.lowEnd - r.highEnd)
    const p = { x: r.x, y: r.yHigh, z: r.highEnd, vy: 0, hp: 100, crouch: false }
    for (let i = 0; i < 40; i++) {
      moveAlpine(p, { map: alpine.id, bomb: null }, { jump: false, interact: false }, i * tick, 0, dirDown * 5.45 * STEP, STEP)
      assert.equal(isAirborne(p, { map: alpine.id }), false, `${r.zone} x=${r.x} tick ${i}: walking down stair must stay grounded`)
    }
    // Jumping mid-stair while descending launches cleanly
    const pj = { x: r.x, y: (r.yLow + r.yHigh) / 2, z: (r.lowEnd + r.highEnd) / 2, vy: 0, hp: 100, crouch: false }
    moveAlpine(pj, { map: alpine.id, bomb: null }, { jump: true, interact: false }, 0, 0, dirDown * 5.45 * STEP, STEP)
    assert.ok(pj.vy > 4.0, `${r.zone} x=${r.x}: jumping while walking downstairs must launch cleanly`)
  }

  // 4. All staircases block sideways handrail escapes, hollow underside clipping, and jump-through teleports
  for (const r of alpine.ramps) {
    const midZ = (r.lowEnd + r.highEnd) / 2
    const midY = (r.yLow + r.yHigh) / 2
    for (const side of [-1, 1]) {
      const p = { x: r.x, y: midY, z: midZ, vy: 0, hp: 100, crouch: false }
      for (let i = 0; i < 25; i++) {
        moveAlpine(p, { map: alpine.id, bomb: null }, { jump: i === 8, interact: false }, i * tick, side * 5.45 * STEP, 0, STEP)
      }
      assert.ok(Math.abs(p.x - r.x) <= r.w / 2, `${r.zone} x=${r.x}: stair side handrail must prevent walking/jumping sideways off stair`)
    }
    const underZ = r.lowEnd + (r.highEnd - r.lowEnd) * 0.75
    assert.equal(
      alpineOpen(r.x, underZ, r.yLow) && alpineFloorAt(r.x, underZ, r.yLow)?.y === r.yLow,
      false,
      `${r.zone} x=${r.x}: stair underside must be sealed`
    )
    const lowZ = r.lowEnd + (r.highEnd - r.lowEnd) * 0.28
    const pu = { x: r.x, y: r.yLow, z: lowZ, vy: 0, hp: 100, crouch: false }
    if (alpineOpen(pu.x, pu.z, pu.y)) {
      for (let i = 0; i < 20; i++) {
        moveAlpine(pu, { map: alpine.id, bomb: null }, { jump: i === 0, interact: false }, i * tick, 0, 0, STEP)
      }
      assert.ok(pu.y <= r.yLow + 0.35, `${r.zone} x=${r.x}: jumping beneath stair must never teleport up onto stair`)
    }
  }

  // 5. Zero unguarded void drops across all 3 tiers & correct surface material classification in alpineRayBoxes
  const drops = []
  for (const lvlY of [ALPINE_Y_HIGH, ALPINE_Y_MID, ALPINE_Y_LOW]) {
    for (let x = -33; x <= 33; x += 1) {
      for (let z = -31; z <= 33; z += 1) {
        if (!alpineOpen(x, z, lvlY)) continue
        const f = alpineFloorAt(x, z, lvlY)
        if (!f || Math.abs(f.y - lvlY) > 0.3) continue
        for (const [dx, dz] of [[0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]]) {
          if (!alpineOpen(x + dx, z + dz, lvlY)) continue
          const f2 = alpineFloorAt(x + dx, z + dz, lvlY)
          if (!f2 || lvlY - f2.y > 2.5) drops.push(`${lvlY}@(${x},${z})->${f2?.y ?? 'VOID'}`)
        }
      }
    }
  }
  assert.deepEqual(drops, [], `Expected zero open void drops on Alpine, found: ${drops.slice(0, 6).join(', ')}`)
  const mats = new Set(alpineRayBoxes().map((b) => b[6]))
  assert.ok(mats.has('metal') && mats.has('wood') && mats.has('concrete'), 'alpineRayBoxes classifies metal, wood, and concrete')

  // 6. Full 4v4 Alpine bot match has zero stuck bots and keeps sound/memory clues at Alpine L2 (y=4.0, never 4.4)
  const s = newMatch(alpine.id)
  const host = addFighter(s, 'host')
  const ai = new ArenaBots()
  s.hostId = host.id
  configureSquads(s, host, { t: 'team', team: 1 }, start)
  for (let i = 0; i < 4; i++) configureSquads(s, host, { t: 'addBot', team: 0, level: 'hard' }, start)
  for (let i = 0; i < 3; i++) configureSquads(s, host, { t: 'addBot', team: 1, level: 'hard' }, start)
  startMatch(s, host, start)
  let now = s.until
  advanceMatch(s, now)
  host.hp = 0
  const prevPos = new Map()
  const stuckStreak = new Map()
  const stuck = []
  for (let i = 0; i < 900 && s.phase === 'live'; i++) {
    now += tick
    advanceMatch(s, now)
    ai.step(s, now, [])
    for (const p of s.players) {
      if (!p.bot || !p.hp) continue
      const b = ai.brains.get(p.id)
      if (b?.sound?.y != null) {
        assert.ok(
          [ALPINE_Y_LOW, ALPINE_Y_MID, ALPINE_Y_HIGH].includes(b.sound.y),
          `Alpine sound clue y=${b.sound.y} must match an Alpine floor tier`
        )
      }
      if (i % 60 === 0 && i > 0) {
        const prev = prevPos.get(p.id)
        const distToDest = b?.destination
          ? Math.hypot(p.x - b.destination.x, (p.y ?? 0) - (b.destination.y ?? 0), p.z - b.destination.z)
          : 0
        if (prev && s.bomb.planterId !== p.id && s.bomb.defuserId !== p.id && !b?.target && distToDest > 2.2) {
          const moved = Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z)
          if (moved < 0.6) {
            const streak = (stuckStreak.get(p.id) || 0) + 1
            stuckStreak.set(p.id, streak)
            if (streak >= 2) stuck.push(`${p.id}@${(i / 30).toFixed(1)}s`)
          } else {
            stuckStreak.set(p.id, 0)
          }
        } else {
          stuckStreak.set(p.id, 0)
        }
        prevPos.set(p.id, { x: p.x, y: p.y, z: p.z })
      }
    }
  }
  assert.deepEqual(stuck, [], `Expected zero stuck bots in 4v4 Alpine match, found: ${stuck.join(', ')}`)
})
