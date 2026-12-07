import test from 'node:test'
import assert from 'node:assert/strict'
import {
  STEP,
  addFighter,
  advanceMatch,
  configureSquads,
  newMatch,
  startMatch
} from '../shared/arena.js'
import { ArenaBots } from '../shared/arena-bots.js'
import { ALPINE_BOMB_FUSE_MS, ALPINE_Y_LOW, alpine } from '../shared/alpine.js'
import { BLACKWATER_BOMB_FUSE_MS, BLACKWATER_Y_UPPER, blackwater } from '../shared/blackwater.js'
import { blacktop } from '../shared/blacktop.js'
import { landing } from '../shared/breakwater.js'

const start = 1000
const tick = STEP * 1000

function spreadStats(bots) {
  let minPair = Infinity
  let sumPair = 0
  let pairs = 0
  const xs = []
  for (let i = 0; i < bots.length; i++) {
    xs.push(bots[i].x)
    for (let j = i + 1; j < bots.length; j++) {
      const d = Math.hypot(
        bots[i].x - bots[j].x,
        (bots[i].y ?? 0) - (bots[j].y ?? 0),
        bots[i].z - bots[j].z
      )
      minPair = Math.min(minPair, d)
      sumPair += d
      pairs++
    }
  }
  return {
    spanX: xs.length ? Math.max(...xs) - Math.min(...xs) : 0,
    minPair: pairs ? minPair : 0,
    avgPair: pairs ? sumPair / pairs : 0
  }
}

test('Squad bots receive strictly distinct lanes within a round and rotate routes across rounds', () => {
  const s = newMatch('drydock')
  const host = addFighter(s, 'host')
  const ai = new ArenaBots()
  s.hostId = host.id
  configureSquads(s, host, { t: 'team', team: 1 }, start)
  for (let i = 0; i < 4; i++) configureSquads(s, host, { t: 'addBot', team: 0, level: 'medium' }, start)
  startMatch(s, host, start)

  const roundLanes = []
  let now = s.until
  for (const r of [1, 2, 3]) {
    s.round = r
    s.roundStarted = now
    s.phase = 'live'
    ai.step(s, now, [])
    const team0 = s.players.filter((p) => p.bot && p.team === 0).sort((a, b) => a.slot - b.slot)
    const lanes = team0.map((p) => ai.brains.get(p.id)?.lane)
    assert.equal(new Set(lanes).size, team0.length, `round ${r}: every teammate has a unique lane`)
    roundLanes.push(lanes)
    now += 1000
  }
  assert.notDeepEqual(roundLanes[0], roundLanes[1], 'lanes rotate from Round 1 to Round 2')
  assert.notDeepEqual(roundLanes[1], roundLanes[2], 'lanes rotate from Round 2 to Round 3')
})

test('4-bot squads spread onto separate routes instead of piling up across all 5 maps', () => {
  const cases = [
    { map: 'drydock', team: 0, ticks: 240, minSpanX: 22, minAvgPair: 14 },
    { map: 'drydock', team: 1, ticks: 240, minSpanX: 22, minAvgPair: 14 },
    { map: landing.id, team: 0, ticks: 560, minSpanX: 18, minAvgPair: 12 },
    { map: landing.id, team: 1, ticks: 270, minSpanX: 24, minAvgPair: 18 },
    { map: blacktop.id, team: 0, ticks: 540, minSpanX: 18, minAvgPair: 12 },
    { map: blacktop.id, team: 1, ticks: 240, minSpanX: 28, minAvgPair: 18 },
    { map: alpine.id, team: 0, ticks: 270, minSpanX: 28, minAvgPair: 18 },
    { map: alpine.id, team: 1, ticks: 270, minSpanX: 22, minAvgPair: 16 },
    { map: blackwater.id, team: 0, ticks: 270, minSpanX: 38, minAvgPair: 22 },
    { map: blackwater.id, team: 1, ticks: 270, minSpanX: 38, minAvgPair: 22 }
  ]

  for (const cfg of cases) {
    const s = newMatch(cfg.map)
    const host = addFighter(s, 'host')
    const ai = new ArenaBots()
    s.hostId = host.id
    if (cfg.team === 0) configureSquads(s, host, { t: 'team', team: 1 }, start)
    for (let i = 0; i < 4; i++)
      configureSquads(s, host, { t: 'addBot', team: cfg.team, level: 'medium' }, start)
    startMatch(s, host, start)

    let now = s.until
    advanceMatch(s, now)
    // Park host away from the test squad so all 4 bots stay alive and execute their opening routes cleanly.
    if (cfg.map === alpine.id) Object.assign(host, { x: 24, y: ALPINE_Y_LOW, z: -2 })
    else if (cfg.map === blackwater.id) Object.assign(host, { x: 35, y: BLACKWATER_Y_UPPER, z: -35 })
    else if (cfg.map === blacktop.id) Object.assign(host, { x: -50, z: -50 })
    else if (cfg.map === landing.id) Object.assign(host, { x: -40, z: -62 })
    else Object.assign(host, { x: 18, z: cfg.team === 0 ? -22 : 22 })

    let peakSpanX = 0
    let peakAvgPair = 0
    for (let i = 0; i < cfg.ticks && s.phase === 'live'; i++) {
      now += tick
      advanceMatch(s, now)
      ai.step(s, now, [])
      if (i % 15 === 0) {
        const active = s.players.filter(
          (p) =>
            p.bot &&
            p.team === cfg.team &&
            p.hp > 0 &&
            !p.riding &&
            !p.inHeli &&
            !p.inCableCar &&
            !p.inApc
        )
        if (active.length >= 3) {
          const st = spreadStats(active)
          if (st.spanX > peakSpanX) peakSpanX = st.spanX
          if (st.avgPair > peakAvgPair) peakAvgPair = st.avgPair
        }
      }
    }

    const bots = s.players.filter((p) => p.bot && p.team === cfg.team)
    const lanes = new Set(bots.map((p) => ai.brains.get(p.id)?.lane))
    assert.equal(lanes.size, 4, `${cfg.map} T${cfg.team}: all 4 bots assigned distinct lanes`)
    assert.ok(
      peakSpanX >= cfg.minSpanX,
      `${cfg.map} T${cfg.team}: expected spanX >= ${cfg.minSpanX}m, got ${peakSpanX.toFixed(1)}m`
    )
    assert.ok(
      peakAvgPair >= cfg.minAvgPair,
      `${cfg.map} T${cfg.team}: expected avgPair >= ${cfg.minAvgPair}m, got ${peakAvgPair.toFixed(1)}m`
    )
  }
})

test('A distant enemy gunshot dispatches at most 2 bots so the rest stay on their separate routes', () => {
  const s = newMatch('drydock')
  const host = addFighter(s, 'host')
  const ai = new ArenaBots()
  s.hostId = host.id
  configureSquads(s, host, { t: 'team', team: 1 }, start)
  for (let i = 0; i < 4; i++) configureSquads(s, host, { t: 'addBot', team: 0, level: 'medium' }, start)
  startMatch(s, host, start)

  let now = s.until
  advanceMatch(s, now)
  ai.step(s, now, [])

  // Position all 4 bots >15m and <34m from a distant gunshot by host
  const bots = s.players.filter((p) => p.bot && p.team === 0)
  const positions = [
    [-16, 10],
    [-6, 12],
    [6, 14],
    [16, 16]
  ]
  bots.forEach((b, i) => Object.assign(b, { x: positions[i][0], z: positions[i][1] }))
  Object.assign(host, { x: -16, z: -8 })

  ai.listen(s, [{ id: host.id, origin: [host.x, 1.4, host.z] }], now + 100)
  const alerted = bots.filter((b) => ai.brains.get(b.id)?.sound != null)
  assert.ok(
    alerted.length >= 1 && alerted.length <= 2,
    `expected 1-2 bots diverted to distant gunshot, got ${alerted.length}`
  )
})

test('Bot teammates split across separate lanes instead of tailgating a moving human player', () => {
  const s = newMatch('drydock')
  const human = addFighter(s, 'human')
  const ai = new ArenaBots()
  s.hostId = human.id
  for (let i = 0; i < 3; i++) configureSquads(s, human, { t: 'addBot', team: 0, level: 'medium' }, start)
  configureSquads(s, human, { t: 'addBot', team: 1, level: 'medium' }, start)
  startMatch(s, human, start)

  let now = s.until
  advanceMatch(s, now)
  const enemy = s.players.find((p) => p.team === 1)
  Object.assign(enemy, { x: 18, z: -22 })

  // Move the human player straight down the Far-West lane for 6 seconds
  for (let i = 0; i < 180 && s.phase === 'live'; i++) {
    now += tick
    advanceMatch(s, now)
    human.x = -17
    human.z = Math.max(-10, 18 - i * 0.14)
    ai.step(s, now, [])
  }

  const allies = s.players.filter((p) => p.bot && p.team === 0 && p.hp > 0)
  const trailingHuman = allies.filter((b) => Math.hypot(b.x - human.x, b.z - human.z) < 5)
  assert.ok(
    trailingHuman.length <= 1,
    `bots should spread onto separate lanes instead of tailgating human (${trailingHuman.length} within 5m)`
  )
  const st = spreadStats(allies)
  assert.ok(st.spanX >= 14, `expected ally bots to span >= 14m across lanes, got ${st.spanX.toFixed(1)}m`)
})

test('Defenders retaking a planted bomb diverge onto separate congestion-aware corridors', () => {
  for (const cfg of [
    { map: blackwater.id, site: blackwater.sites[0], fuse: BLACKWATER_BOMB_FUSE_MS },
    { map: alpine.id, site: alpine.sites[1], fuse: ALPINE_BOMB_FUSE_MS }
  ]) {
    const s = newMatch(cfg.map)
    const host = addFighter(s, 'host')
    const ai = new ArenaBots()
    s.hostId = host.id
    for (let i = 0; i < 3; i++) configureSquads(s, host, { t: 'addBot', team: 1, level: 'hard' }, start)
    startMatch(s, host, start)

    let now = s.until
    advanceMatch(s, now)
    Object.assign(host, { hp: 0 })
    Object.assign(s.bomb, {
      state: 'planted',
      siteId: cfg.site.id,
      x: cfg.site.x,
      y: cfg.site.y,
      z: cfg.site.z,
      plantedAt: now,
      detonateAt: now + cfg.fuse
    })

    let peakSpread = 0
    for (let i = 0; i < 180 && s.phase === 'live'; i++) {
      now += tick
      advanceMatch(s, now)
      ai.step(s, now, [])
      const defs = s.players.filter((p) => p.bot && p.team === 1 && p.hp > 0)
      const st = spreadStats(defs)
      if (st.avgPair > peakSpread) peakSpread = st.avgPair
    }
    assert.ok(
      peakSpread >= 8,
      `${cfg.map}: retaking defenders should spread across separate corridors (avgPair ${peakSpread.toFixed(1)}m)`
    )
  }
})
