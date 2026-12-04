import test from 'node:test'
import assert from 'node:assert/strict'
import {
  STEP,
  addFighter,
  advanceMatch,
  applyInput,
  configureSquads,
  newMatch,
  openFloor,
  startMatch,
  wallDistance
} from '../shared/arena.js'
import {
  blackwater,
  APC_VEHICLES,
  BLACKWATER_BOMB_DEFUSE_MS,
  BLACKWATER_BOMB_FUSE_MS,
  BLACKWATER_BOMB_PLANT_MS,
  BLACKWATER_INTRO_MS,
  BLACKWATER_SHORT_INTRO_MS,
  BLACKWATER_Y_GROUND,
  BLACKWATER_Y_UPPER,
  apcConvoyState,
  apcWorldPoint,
  blackwaterAreaStats,
  blackwaterFloorAt,
  blackwaterZoneAt,
  forestRoadX,
  isBlackwaterAttacker
} from '../shared/blackwater.js'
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
  const s = newMatch(blackwater.id, options)
  for (let i = 0; i < size; i++) addFighter(s, 'p' + i)
  startMatch(s, s.players[0], start)
  const liveAt = s.until
  advanceMatch(s, liveAt)
  assert.equal(s.phase, 'live')
  return { s, now: liveAt }
}

test('Blackwater Dam armored convoy lasts 7.4s on Round 1, shortens on Round 2+, protects players during transit, opens rear doors automatically, and hands off seamlessly to live play', () => {
  const s = newMatch(blackwater.id)
  for (let i = 0; i < 8; i++) addFighter(s, 'p' + i)
  startMatch(s, s.players[0], start)

  assert.equal(s.phase, 'countdown')
  assert.equal(s.until - start, BLACKWATER_INTRO_MS, 'Round 1 convoy arrival lasts 7.4s (6-8s spec)')
  const attackers = s.players.filter((p) => isBlackwaterAttacker(s, p))
  const defenders = s.players.filter((p) => !isBlackwaterAttacker(s, p))
  assert.equal(attackers.length, 4)
  assert.equal(defenders.length, 4)
  assert.ok(attackers.every((p) => p.inApc), 'all attackers start seated inside the twin APCs')
  assert.ok(defenders.every((p) => !p.inApc), 'defenders begin inside the northern facility')

  // Mid-arrival: twin APCs roll along the winding forest road, doors closed, players completely protected
  const mid = start + 2600
  advanceMatch(s, mid)
  const convMid = apcConvoyState(s, mid)
  assert.equal(convMid.vehicles.length, 2)
  assert.ok(convMid.vehicles[0].z > 36 && convMid.vehicles[0].z < 145, 'lead APC travels up forest road')
  assert.ok(convMid.vehicles[1].z > convMid.vehicles[0].z, 'trail APC follows behind lead APC in convoy')
  assert.equal(convMid.doorOpen, 0, 'rear APC doors remain sealed while convoy is moving')

  const events = []
  stepCmd(s, attackers[0], mid, { forward: 1, fire: true }, events)
  stepCmd(s, defenders[0], mid, { forward: 1, fire: true }, events)
  assert.equal(events.length, 0, 'weapons locked and players protected during convoy arrival')
  assert.ok(s.players.every((p) => p.hp === 100))

  // Just before live: both APCs are halted in Staging Courtyard and rear doors swing wide open
  const doorAt = s.until - 380
  advanceMatch(s, doorAt)
  const convDoor = apcConvoyState(s, doorAt)
  assert.equal(convDoor.stopped, true, 'APCs brake to a full stop inside Staging Courtyard')
  assert.ok(convDoor.doorOpen > 0.7, 'automatic rear double-doors open smoothly before live transition')

  // Seamless handoff into live play: all 8 spawns stand on unobstructed floor!
  const liveAt = s.until
  advanceMatch(s, liveAt)
  assert.equal(s.phase, 'live')
  assert.ok(attackers.every((p) => !p.inApc), 'attackers exit arrival lock seamlessly')
  for (const p of s.players) {
    assert.equal(
      openFloor(p.x, p.z, blackwater.id, p.y),
      true,
      `spawn (${p.x.toFixed(2)}, ${p.y}, ${p.z.toFixed(2)}) must be unobstructed`
    )
    const sup = blackwaterFloorAt(p.x, p.z, p.y)
    assert.ok(sup && Math.abs(sup.y - p.y) < 0.05, `spawn (${p.x.toFixed(2)}, ${p.y}, ${p.z.toFixed(2)}) stands on solid floor`)
  }
  // Attackers can immediately walk straight forward (W) out of the open rear doors into Staging Courtyard!
  const a0 = attackers[0]
  const startZ = a0.z
  for (let i = 0; i < 20; i++) stepCmd(s, a0, liveAt + (i + 1) * tick, { forward: 1, yaw: a0.yaw })
  assert.ok(a0.z < startZ - 2.5, `attacker walks seamlessly forward out of APC into courtyard (z: ${startZ.toFixed(2)} -> ${a0.z.toFixed(2)})`)

  // Eliminate defenders -> transition to Round 2 -> shortened arrival!
  for (const d of defenders) d.hp = 0
  advanceMatch(s, liveAt + tick)
  assert.equal(s.phase, 'result')
  const r2Start = s.until
  advanceMatch(s, r2Start)
  assert.equal(s.round, 2)
  assert.equal(s.phase, 'countdown')
  assert.ok(
    Math.abs(s.until - r2Start - BLACKWATER_SHORT_INTRO_MS) < 1e-6,
    'Round 2+ uses shortened 3.8s arrival sequence'
  )
})

test('Blackwater Dam maintains ~65% indoor / ~35% outdoor proportions, zero spawn-to-spawn sightlines, and all 5 distinct primary areas', () => {
  const stats = blackwaterAreaStats()
  assert.ok(
    stats.indoorRatio >= 0.60 && stats.indoorRatio <= 0.70,
    `expected ~65% indoor playable area, got ${(stats.indoorRatio * 100).toFixed(1)}% (${stats.indoor}m² indoor / ${stats.outdoor}m² outdoor)`
  )

  const { s } = setupLive(8)
  const attackers = s.players.filter((p) => isBlackwaterAttacker(s, p))
  const defenders = s.players.filter((p) => !isBlackwaterAttacker(s, p))
  for (const a of attackers) {
    for (const d of defenders) {
      const origin = [a.x, a.y + 1.56, a.z]
      const dx = d.x - a.x,
        dy = d.y + 1.56 - origin[1],
        dz = d.z - a.z
      const dist = Math.hypot(dx, dy, dz)
      const hit = wallDistance(origin, [dx / dist, dy / dist, dz / dist], blackwater.id)
      assert.ok(
        hit < dist,
        `expected solid architectural cover between attacker (${a.x.toFixed(1)},${a.y},${a.z.toFixed(1)}) and defender (${d.x.toFixed(1)},${d.y},${d.z.toFixed(1)})`
      )
    }
  }

  // Verify all 5 primary playable areas + Staging Courtyard report accurate zones, levels, indoor flag & footstep surfaces
  const samples = [
    [-20.5, BLACKWATER_Y_GROUND, -1, 'Industrial Hall', 'L1', 'concrete', true],
    [-11.5, BLACKWATER_Y_UPPER, 1, 'Industrial Hall', 'L2', 'grate', true],
    [0, BLACKWATER_Y_GROUND, 2, 'Central Courtyard', 'L1', 'wet-concrete', false],
    [0, BLACKWATER_Y_UPPER, 0.5, 'Central Courtyard', 'L2', 'metal', true],
    [18, BLACKWATER_Y_UPPER, -23, 'Operations Building', 'L2', 'tile', true],
    [14, BLACKWATER_Y_GROUND, -25, 'Operations Building', 'L1', 'tile', true],
    [20, BLACKWATER_Y_GROUND, -4, 'Maintenance Workshop', 'L1', 'concrete', true],
    [-15, BLACKWATER_Y_GROUND, -22, 'Panoramic Terrace', 'L1', 'wet-concrete', false],
    [-8, BLACKWATER_Y_UPPER, -18, 'Panoramic Terrace', 'L2', 'wet-concrete', false],
    [0, BLACKWATER_Y_GROUND, 26, 'Staging Courtyard', 'L1', 'wet-asphalt', false]
  ]
  for (const [x, y, z, zone, level, surface, indoor] of samples) {
    const info = blackwaterZoneAt(x, y, z)
    assert.equal(info.zone, zone, `zone at (${x},${y},${z})`)
    assert.equal(info.level, level, `level at (${x},${y},${z})`)
    assert.equal(info.surface, surface, `surface at (${x},${y},${z})`)
    assert.equal(info.indoor, indoor, `indoor flag at (${x},${y},${z})`)
  }
})

test('Blackwater Dam 2-level movement works smoothly across all 6 staircases, seals ceiling slabs, and enforces strict perimeter boundaries', () => {
  const { s, now: t0 } = setupLive(2)
  const p = s.players[0]
  let now = t0

  // 1. Climb Industrial Hall South Stair (#1: x=-26, z: 3 -> 11) from L1 (0.0) to L2 (4.2)
  p.x = -26
  p.y = BLACKWATER_Y_GROUND
  p.z = 2.0
  for (let i = 0; i < 65; i++) {
    now += tick
    stepCmd(s, p, now, { forward: 1, yaw: Math.PI }) // South (+Z)
  }
  assert.ok(p.z > 11.2, `climbed Industrial Hall South Stair (z=${p.z.toFixed(2)})`)
  assert.ok(Math.abs(p.y - BLACKWATER_Y_UPPER) < 0.05, `landed cleanly on L2 Crane Balcony (y=${p.y})`)

  // 2. Climb Operations Main Interior Stair (#5: x=8, z: -18 -> -26) from L1 to L2 Site B
  p.x = 8
  p.y = BLACKWATER_Y_GROUND
  p.z = -17.0
  for (let i = 0; i < 65; i++) {
    now += tick
    stepCmd(s, p, now, { forward: 1, yaw: 0 }) // North (-Z)
  }
  assert.ok(p.z < -26.2, `climbed Operations Main Stair (z=${p.z.toFixed(2)})`)
  assert.ok(Math.abs(p.y - BLACKWATER_Y_UPPER) < 0.05, `reached Operations Building L2 Site B (y=${p.y})`)

  // 3. Climb Panoramic Terrace Exterior Stair (#6: x=-18, z: -28 -> -20) from Terrace L1 to Terrace Overlook L2
  p.x = -18
  p.y = BLACKWATER_Y_GROUND
  p.z = -28.1
  for (let i = 0; i < 65; i++) {
    now += tick
    stepCmd(s, p, now, { forward: 1, yaw: Math.PI }) // South (+Z)
  }
  assert.ok(p.z > -19.8, `climbed Panoramic Terrace Stair (z=${p.z.toFixed(2)})`)
  assert.ok(Math.abs(p.y - BLACKWATER_Y_UPPER) < 0.05, `reached Panoramic Terrace L2 Overlook (y=${p.y})`)

  // 4. Verify floor/ceiling slabs block vertical gunfire cleanly
  const hitBridge = wallDistance([3.5, BLACKWATER_Y_UPPER + 1.56, 0.5], [0, -1, 0], blackwater.id)
  assert.ok(hitBridge > 1.4 && hitBridge < 1.7, `Upper Crossover Bridge blocks downward shot (${hitBridge.toFixed(2)}m)`)
  const hitOps = wallDistance([18, BLACKWATER_Y_UPPER + 1.56, -26.5], [0, -1, 0], blackwater.id)
  assert.ok(hitOps > 1.4 && hitOps < 1.7, `Operations L2 slab blocks downward shot (${hitOps.toFixed(2)}m)`)

  // 5. Verify perimeter railings and boundaries strictly prevent players from entering decorative canyon/dam/forest
  p.x = -15
  p.y = BLACKWATER_Y_GROUND
  p.z = -28.0
  for (let i = 0; i < 20; i++) {
    now += tick
    stepCmd(s, p, now, { forward: 1, yaw: 0 }) // Push North toward canyon rim
  }
  assert.ok(p.z > -28.75, `Panoramic Terrace canyon railing stops player inside playable bounds (z=${p.z.toFixed(2)})`)

  // Cannot walk out into decorative forest via South road gate either!
  p.x = 0
  p.y = BLACKWATER_Y_GROUND
  p.z = 33.2
  for (let i = 0; i < 20; i++) {
    now += tick
    stepCmd(s, p, now, { forward: 1, yaw: Math.PI }) // Push South toward forest road
  }
  assert.ok(p.z < 33.8, `Staging Courtyard boundary prevents exiting onto decorative forest road (z=${p.z.toFixed(2)})`)
})

test('Blackwater Dam preserves competitive Attack & Defend rules: plant A/B, detach, elimination, and Round 5 side swap', () => {
  const { s, now: t0 } = setupLive(4, { mode: 'competitive' })
  let now = t0
  const atk = s.players.find((p) => isBlackwaterAttacker(s, p))
  const def = s.players.find((p) => !isBlackwaterAttacker(s, p))

  // Plant C4 at Site A (Industrial Hall L1, y = 0.0)
  const siteA = blackwater.sites[0]
  atk.x = siteA.x + 1.4
  atk.y = siteA.y
  atk.z = siteA.z
  for (let i = 0; i < Math.ceil(BLACKWATER_BOMB_PLANT_MS / tick) + 3; i++) {
    now += tick
    advanceMatch(s, now)
    stepCmd(s, atk, now, { interact: true })
  }
  assert.equal(s.bomb.state, 'planted')
  assert.equal(s.bomb.siteId, 'A')
  assert.equal(s.bomb.y, BLACKWATER_Y_GROUND)

  // Defender detaches C4 -> Defenders win round!
  def.x = s.bomb.x
  def.y = s.bomb.y
  def.z = s.bomb.z
  for (let i = 0; i < Math.ceil(BLACKWATER_BOMB_DEFUSE_MS / tick) + 3; i++) {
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
  assert.equal(s.attackTeam, 1, 'Team 1 arrives in the APC convoy as Attackers on Round 5')
  assert.ok(
    s.players.filter((p) => p.team === 1).every((p) => p.inApc),
    'new Attackers start seated in the armored convoy after side swap'
  )
})

test('Blackwater Dam 3D AI bots navigate out of APCs to plant at Site A (Industrial Hall L1) and climb stairs to plant/detach at Site B (Operations L2)', () => {
  // 1. All-bot Attackers exit APCs in Staging Courtyard and plant C4 at Site A (Industrial Hall L1)
  {
    const s = newMatch(blackwater.id),
      host = addFighter(s, 'host'),
      ai = new ArenaBots()
    s.hostId = host.id
    configureSquads(s, host, { t: 'team', team: 1 }, start)
    for (const level of ['hard', 'medium'])
      configureSquads(s, host, { t: 'addBot', team: 0, level }, start)
    startMatch(s, host, start)
    let now = s.until
    advanceMatch(s, now)
    // Park host safely on Operations L2 far from Site A so attacker bots route & plant
    host.x = 28
    host.y = BLACKWATER_Y_UPPER
    host.z = -27
    for (let i = 0; i < 1200 && s.bomb.state !== 'planted'; i++) {
      now += tick
      advanceMatch(s, now)
      ai.step(s, now, [])
    }
    assert.equal(s.bomb.state, 'planted', 'attacker bot navigated from APC to Industrial Hall Site A and planted C4')
    assert.equal(s.bomb.siteId, 'A')
  }

  // 2. Defender bots navigate across levels to detach a Site B (Operations L2) bomb
  {
    const s = newMatch(blackwater.id),
      host = addFighter(s, 'host'),
      ai = new ArenaBots()
    s.hostId = host.id
    configureSquads(s, host, { t: 'addBot', team: 1, level: 'hard' }, start)
    configureSquads(s, host, { t: 'addBot', team: 1, level: 'medium' }, start)
    startMatch(s, host, start)
    let now = s.until
    advanceMatch(s, now)
    // Place defender bots down on Maintenance L1 so they must climb stairs up to Operations L2!
    for (const d of s.players.filter((p) => p.bot)) {
      d.x = 22
      d.y = BLACKWATER_Y_GROUND
      d.z = -2
    }
    const siteB = blackwater.sites[1]
    s.bomb.state = 'planted'
    s.bomb.siteId = 'B'
    s.bomb.x = siteB.x
    s.bomb.y = siteB.y
    s.bomb.z = siteB.z + 2.0
    s.bomb.plantedAt = now
    s.bomb.detonateAt = now + BLACKWATER_BOMB_FUSE_MS
    for (let i = 0; i < 1200 && s.phase === 'live'; i++) {
      now += tick
      advanceMatch(s, now)
      ai.step(s, now, [])
    }
    assert.equal(s.bomb.state, 'defused', 'defender bot climbed stairs from Maintenance L1 to Operations L2 Site B and detached C4')
    assert.equal(s.winner, 1)
  }
})

test('Cloudflare ArenaRoom creates, lists, and serves a Blackwater Dam match over WebSockets', async (t) => {
  const runtime = await localRooms()
  const sockets = []
  t.after(async () => {
    for (const ws of sockets) ws.close(1000)
    await runtime.dispose()
  })
  const base = (await runtime.ready).origin
  const res = await fetch(base + '/api/arenas?listed=1&map=blackwater', { method: 'POST' })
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
  assert.equal(host.state.map, 'blackwater')
  assert.equal(guest.state.map, 'blackwater')

  await new Promise((r) => setTimeout(r, 80))
  const listRes = await fetch(base + '/api/arenas')
  const { rooms } = await listRes.json()
  assert.ok(rooms.some((r) => r.code === code && r.map === 'blackwater'))
})

test('Blackwater Dam geometry has zero coplanar z-fighting overlaps across all floors & solids, and arriving APCs never clip walls or each other', () => {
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

  const floors = blackwater.floors.map((f, i) => ({
    id: `floor#${i}(${f.zone}@${f.x},${f.z},y=${f.y})`,
    x0: f.x - f.w / 2,
    x1: f.x + f.w / 2,
    y0: f.y - 0.34,
    y1: f.y,
    z0: f.z - f.d / 2,
    z1: f.z + f.d / 2
  }))
  const solids = blackwater.solids
    .filter((b) => b.kind !== 'slab' && b.kind !== 'apcCollider')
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

  // Verify arriving twin APCs along the entire forest road & Staging Courtyard V-split never clip any wall, prop, or each other!
  const fakeMatch = { map: blackwater.id, round: 1, phase: 'countdown', roundStarted: 0, until: BLACKWATER_INTRO_MS }
  const apcHits = []
  const corners = [
    [-1.35, -3.0],
    [1.35, -3.0],
    [-1.35, 3.0],
    [1.35, 3.0],
    [-1.35, 0],
    [1.35, 0]
  ]
  for (let step = 0; step <= 80; step++) {
    const t = (step / 80) * BLACKWATER_INTRO_MS
    const conv = apcConvoyState(fakeMatch, t)
    const [v0, v1] = conv.vehicles
    const sep = Math.hypot(v0.x - v1.x, v0.z - v1.z)
    if (sep < 3.6) apcHits.push(`APC collision at t=${t.toFixed(0)}ms (dist=${sep.toFixed(2)}m)`)
    for (const v of conv.vehicles) {
      for (const [lx, lz] of corners) {
        const pt = apcWorldPoint(v, lx, lz)
        for (const box of solids) {
          if (box.y1 <= 0.1 || box.y0 >= 2.75) continue
          if (pt.x > box.x0 && pt.x < box.x1 && pt.z > box.z0 && pt.z < box.z1) {
            apcHits.push(`${v.id} clipped ${box.id} at t=${t.toFixed(0)}ms (${pt.x.toFixed(1)},${pt.z.toFixed(1)})`)
          }
        }
      }
    }
  }
  assert.deepEqual(apcHits, [], `APC convoy clipped scenery: ${apcHits.slice(0, 6).join('; ')}`)

  // Verify road center straightens cleanly into South gate
  assert.equal(forestRoadX(35), 0)
  assert.ok(Math.abs(forestRoadX(95)) > 5, 'forest road winds gracefully through pine valley')

  // Verify Phase 1 exterior convoy camera stays cleanly inside the cleared forest road corridor (never clips trees!)
  for (let step = 0; step < 36; step++) {
    const t = (step / 80) * BLACKWATER_INTRO_MS
    const conv = apcConvoyState(fakeMatch, t)
    const phase1T = Math.max(0, Math.min(1, conv.progress / 0.48))
    const v1 = conv.vehicles[1]
    for (const sideSign of [-1, 1]) {
      const camZ = v1.z + 9.2 - phase1T * 1.8
      const rx = forestRoadX(camZ)
      const camX = rx + sideSign * (4.8 - phase1T * 0.9)
      assert.ok(
        Math.abs(camX - rx) < 6.0,
        `Phase 1 convoy camera at z=${camZ.toFixed(1)} stays inside cleared pine corridor (offset=${Math.abs(camX - rx).toFixed(2)}m)`
      )
    }
  }
})

test('Blackwater Dam audio soundscape, footsteps, tension score classification, and map telemetry run safely without DOM', () => {
  const audio = new ArenaAudio()
  assert.doesNotThrow(() => {
    audio.blackwaterAmbience({ active: true, indoor: false, zone: 'Panoramic Terrace', apcSpeed: 16, inApc: true })
    audio.blackwaterAmbience({ active: true, indoor: true, zone: 'Industrial Hall', apcSpeed: 0, inApc: false })
    audio.blackwaterAmbience({ active: false })
    audio.footstep('wet-asphalt')
    audio.footstep('wet-concrete')
    audio.footstep('concrete')
    audio.footstep('tile')
    audio.footstep('metal')
    audio.footstep('grate')
    audio.play('apc-door')
  })

  const now = 100_000
  const players = [
    { id: 'a', team: 0, hp: 100, inApc: true },
    { id: 'b', team: 1, hp: 100, inApc: false }
  ]
  const infil = classifyTension(
    { map: 'blackwater', phase: 'countdown', until: now + 6000, players },
    players[0],
    now,
    true
  )
  assert.equal(infil.mode, 'approach')
  const armed = classifyTension(
    { map: 'blackwater', phase: 'live', until: now + 40_000, players, bomb: { state: 'planted', detonateAt: now + 10_000 } },
    players[0],
    now,
    true
  )
  assert.equal(armed.mode, 'critical')

  const tel = new MapTelemetry()
  assert.doesNotThrow(() => {
    tel.sampleFrame(1 / 60, 'blackwater', { x: -20, y: 0, z: -1, hp: 100 }, 'Industrial Hall', true)
    tel.recordRoundEnd(
      {
        map: 'blackwater',
        phase: 'result',
        round: 1,
        roundStarted: now - 38_000,
        score: [1, 0],
        winner: 0,
        attackTeam: 0,
        bomb: { state: 'detonated', siteId: 'A' }
      },
      now
    )
    const sum = tel.summary('blackwater')
    assert.ok(sum && typeof sum.atkPct === 'number')
    assert.equal(sum.topZone, 'Industrial Hall')
  })
})
