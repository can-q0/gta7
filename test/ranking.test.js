import test from 'node:test'
import assert from 'node:assert/strict'
import {
  COMPETITIVE_RULES,
  calculateMatchRating,
  newlyUnlockedRewards,
  rankForRp,
  sanitizeLoadout,
  unlockedRewards
} from '../shared/ranking.js'
import {
  COMP_BOT_INTERVAL_MS,
  COMP_FILL_GAPS_MS,
  COMP_NO_BOT_MS,
  addFighter,
  advanceCompetitiveFill,
  advanceMatch,
  applyInput,
  configureSquads,
  newMatch,
  nextCompetitiveFillAt,
  removeFighter,
  replaceBotForHuman,
  setRules,
  startMatch
} from '../shared/arena.js'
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

test('rank tiers cover Bronze through Apex with divisions and progress', () => {
  assert.equal(rankForRp(0).label, 'Bronze I')
  assert.equal(rankForRp(599).label, 'Bronze III')
  assert.equal(rankForRp(600).label, 'Silver I')
  assert.equal(rankForRp(1000).label, 'Silver III')
  assert.equal(rankForRp(1200).label, 'Gold I')
  assert.equal(rankForRp(1800).label, 'Platinum I')
  assert.equal(rankForRp(2400).label, 'Diamond I')
  assert.equal(rankForRp(3000).label, 'Apex')
  assert.equal(rankForRp(3500).nextRp, null)
})

test('ranking points reflect K/D performance and opponent rank differential', () => {
  const vsHigher = calculateMatchRating({
    playerRp: 1300,
    opponentAvgRp: 2000,
    elimAvgRp: 2000,
    frags: 6,
    deaths: 2,
    won: true,
    myScore: 5,
    oppScore: 2
  })
  const vsLower = calculateMatchRating({
    playerRp: 1300,
    opponentAvgRp: 500,
    elimAvgRp: 500,
    frags: 6,
    deaths: 2,
    won: true,
    myScore: 5,
    oppScore: 2
  })
  assert.ok(vsHigher.delta > vsLower.delta, 'beating higher-ranked opponents gives more RP')
  assert.ok(vsHigher.breakdown.baseDelta > vsLower.breakdown.baseDelta)
  assert.ok(vsHigher.breakdown.opponentDelta > vsLower.breakdown.opponentDelta)

  const strongKd = calculateMatchRating({
    playerRp: 1200,
    opponentAvgRp: 1200,
    frags: 9,
    deaths: 1,
    won: true,
    myScore: 5,
    oppScore: 2
  })
  const weakKd = calculateMatchRating({
    playerRp: 1200,
    opponentAvgRp: 1200,
    frags: 1,
    deaths: 5,
    won: true,
    myScore: 5,
    oppScore: 2
  })
  assert.ok(strongKd.delta > weakKd.delta, 'higher K/D awards more RP')
  assert.ok(strongKd.breakdown.kdDelta > weakKd.breakdown.kdDelta)
  assert.ok(weakKd.delta >= 6, 'winning still grants positive RP')

  const lossVsHigher = calculateMatchRating({
    playerRp: 1200,
    opponentAvgRp: 2100,
    frags: 4,
    deaths: 5,
    won: false,
    myScore: 3,
    oppScore: 5
  })
  const lossVsLower = calculateMatchRating({
    playerRp: 1200,
    opponentAvgRp: 500,
    frags: 4,
    deaths: 5,
    won: false,
    myScore: 3,
    oppScore: 5
  })
  assert.ok(lossVsHigher.delta > lossVsLower.delta, 'losing to higher rank hurts less')
})

test('reaching higher rank tiers unlocks weapon finishes, reticles, and titles', () => {
  const silverUnlocks = unlockedRewards(1000)
  assert.deepEqual(
    silverUnlocks.finishes.map((f) => f.id),
    ['steel', 'silver']
  )
  const sanitized = sanitizeLoadout({ finish: 'gold', reticle: 'diamond', title: 'legend' }, 1000)
  assert.deepEqual(sanitized, { finish: 'steel', reticle: 'cross', title: 'contender' })

  const gained = newlyUnlockedRewards(1150, 1230)
  assert.ok(gained.some((u) => u.kind === 'finish' && u.id === 'gold'))
  assert.ok(gained.some((u) => u.kind === 'reticle' && u.id === 'bracket'))
  assert.ok(gained.some((u) => u.kind === 'title' && u.id === 'enforcer'))

  const goldLoadout = sanitizeLoadout({ finish: 'gold', reticle: 'bracket', title: 'enforcer' }, 1230)
  assert.deepEqual(goldLoadout, { finish: 'gold', reticle: 'bracket', title: 'enforcer' })
})

test('friendly mode supports group rules and team switching while competitive locks official rules', () => {
  const friendly = newMatch('drydock', {
    mode: 'friendly',
    rules: { winScore: 3, roundSec: 45, weapons: 'sidearm', maxHp: 150, friendlyFire: true }
  })
  assert.equal(friendly.mode, 'friendly')
  assert.equal(friendly.rules.winScore, 3)
  assert.equal(friendly.rules.weapons, 'sidearm')
  assert.equal(friendly.rules.maxHp, 150)
  assert.equal(friendly.rules.friendlyFire, true)

  const a = addFighter(friendly, 'a', 0, 'Alpha', undefined, { rp: 1100 })
  const b = addFighter(friendly, 'b', 0, 'Bravo', undefined, { rp: 1500 })
  const c = addFighter(friendly, 'c', 0, 'Charlie', undefined, { rp: 1200 })
  assert.equal(c.team, 0)
  assert.equal(configureSquads(friendly, c, { t: 'team', team: 1 }, 0), true)
  assert.equal(c.team, 1)

  startMatch(friendly, a, 0)
  advanceMatch(friendly, 7000)
  assert.equal(friendly.phase, 'live')
  assert.equal(a.hp, 150)
  assert.equal(a.gun, 1)
  // Trying to switch to primary stays on sidearm under sidearm-only group rule
  applyInput(friendly, a, { ...idle, round: 1, gun: 0 }, 7100, [])
  assert.equal(a.gun, 1)
  // Friendly fire hits teammate b when c shoots b
  Object.assign(c, { x: 6, z: 4, yaw: 0, pitch: 0 })
  Object.assign(b, { x: 6, z: -4 })
  applyInput(friendly, c, { ...idle, round: 1, gun: 1, fire: true }, 7200, [])
  assert.ok(b.hp < 150, 'friendly fire deals damage when enabled in group rules')

  // Competitive mode ignores custom rule changes and team switching
  const comp = newMatch('drydock', {
    mode: 'competitive',
    rules: { winScore: 3, maxHp: 150, friendlyFire: true }
  })
  assert.deepEqual(comp.rules, COMPETITIVE_RULES)
  const p1 = addFighter(comp, 'p1', 0, 'Player1', undefined, { rp: 1200 })
  assert.equal(setRules(comp, p1, { winScore: 3 }), false)
  assert.equal(configureSquads(comp, p1, { t: 'team', team: 1 }, 0), false)
})

test('competitive bot-fill waits 30s, adds 1 bot per team every 50s, and fills all gaps after 1m20s', () => {
  assert.equal(COMP_NO_BOT_MS, 30000)
  assert.equal(COMP_BOT_INTERVAL_MS, 50000)
  assert.equal(COMP_FILL_GAPS_MS, 80000)

  const t0 = 100000
  const s = newMatch('drydock', { mode: 'competitive', compFill: true, compStartedAt: t0 })
  addFighter(s, 'h1', t0, 'Alpha', 0, { rp: 1350 })

  // 0s -> 29.999s: strictly no new bots
  assert.equal(advanceCompetitiveFill(s, t0 + 10000), false)
  assert.equal(advanceCompetitiveFill(s, t0 + 29999), false)
  assert.equal(s.players.filter((p) => p.bot).length, 0)
  assert.equal(nextCompetitiveFillAt(s), t0 + 30000)

  // At 30s: adds 1 bot to Ember and 1 bot to Tide
  assert.equal(advanceCompetitiveFill(s, t0 + 30000), true)
  const botsAt30 = s.players.filter((p) => p.bot)
  assert.equal(botsAt30.length, 2)
  assert.equal(botsAt30.filter((p) => p.team === 0).length, 1)
  assert.equal(botsAt30.filter((p) => p.team === 1).length, 1)
  assert.equal(s.phase, 'lobby')
  assert.equal(nextCompetitiveFillAt(s), t0 + 80000)

  // Between 30s and 1m20s: no extra bots yet
  assert.equal(advanceCompetitiveFill(s, t0 + 55000), false)
  assert.equal(advanceCompetitiveFill(s, t0 + 79999), false)
  assert.equal(s.players.filter((p) => p.bot).length, 2)

  // At 1m20s (80s): directly fills all remaining gaps to 4v4 and starts the match
  assert.equal(advanceCompetitiveFill(s, t0 + 80000), true)
  assert.equal(s.players.length, 8)
  assert.equal(s.players.filter((p) => p.team === 0).length, 4)
  assert.equal(s.players.filter((p) => p.team === 1).length, 4)
  assert.equal(s.phase, 'countdown')
  assert.equal(nextCompetitiveFillAt(s), 0)

  // After 1m20s, if a fighter leaves creating a gap, it directly fills the gap again
  const dropBot = s.players.find((p) => p.bot && p.team === 1)
  removeFighter(s, dropBot.id, t0 + 85000)
  assert.equal(s.players.length, 7)
  assert.equal(advanceCompetitiveFill(s, t0 + 85100), true)
  assert.equal(s.players.length, 8)
  assert.equal(s.players.filter((p) => p.team === 1).length, 4)

  // Incoming human replaces a bot so active players are never blocked
  assert.equal(replaceBotForHuman(s, 1, t0 + 86000), true)
  const h2 = addFighter(s, 'h2', t0 + 86000, 'Bravo', 1, { rp: 1400 })
  assert.ok(h2 && !h2.bot && h2.team === 1)
  assert.equal(s.players.length, 8)
})

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function connectHub(url) {
  const ws = new WebSocket(url)
  const client = {
    ws,
    messages: [],
    presence: null,
    matched: null,
    until: async (predicate) => {
      const stop = Date.now() + 8000
      while (!predicate(client)) {
        if (Date.now() > stop) throw new Error('Timed out waiting for hub state')
        await sleep(20)
      }
    }
  }
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data)
    client.messages.push(m)
    if (m.t === 'presence') client.presence = m
    if (m.t === 'matched') client.matched = m
  }
  client.send = (m) => ws.send(JSON.stringify(m))
  client.close = () => {
    if (ws.readyState !== WebSocket.OPEN) return
    return new Promise((resolve) => {
      ws.addEventListener('close', resolve, { once: true })
      ws.close(1000)
    })
  }
  return client
}

function connectArena(url) {
  const ws = new WebSocket(url)
  const guest = {
    ws,
    state: null,
    id: null,
    until: async (predicate) => {
      const stop = Date.now() + 8500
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
    if (m.t === 'arena') guest.state = m.match
  }
  guest.send = (m) => ws.send(JSON.stringify(m))
  guest.close = () => {
    if (ws.readyState !== WebSocket.OPEN) return
    return new Promise((resolve) => {
      ws.addEventListener('close', resolve, { once: true })
      ws.close(1000)
    })
  }
  return guest
}

test('MatchHub tracks active users/players, runs competitive & friendly random matchmaking, and settles ranked points & unlocks', async (t) => {
  const runtime = await localRooms()
  const sockets = []
  t.after(async () => {
    await Promise.all(sockets.map((s) => s.close()))
    await runtime.dispose()
  })
  const base = (await runtime.ready).origin
  const wsBase = base.replace('http:', 'ws:')
  const keyA = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
  const keyB = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'

  // 1. Connect two active users to MatchHub
  const hubA = connectHub(`${wsBase}/api/hub/socket?key=${keyA}&name=Nova`)
  const hubB = connectHub(`${wsBase}/api/hub/socket?key=${keyB}&name=Kestrel`)
  sockets.push(hubA, hubB)
  await hubA.until((c) => c.presence?.activeUsers === 2)
  await hubB.until((c) => c.presence?.activeUsers === 2)
  assert.equal(hubA.presence.activeUsers, 2)
  assert.equal(hubA.presence.onlineList.length, 2)

  // 2. Both queue for Competitive random match -> MatchHub pairs them into an auto-started competitive room
  hubA.send({ t: 'queue', mode: 'competitive' })
  hubB.send({ t: 'queue', mode: 'competitive' })
  await hubA.until((c) => !!c.matched)
  await hubB.until((c) => !!c.matched)
  assert.equal(hubA.matched.mode, 'competitive')
  assert.equal(hubA.matched.code, hubB.matched.code)

  // 3. Both join the matched competitive ArenaRoom -> auto-starts into countdown without needing manual start
  const roomUrlA = `${wsBase}/api/arenas/${hubA.matched.code}/socket?arsenal=2&maps=4&key=${keyA}&name=Nova`
  const roomUrlB = `${wsBase}/api/arenas/${hubB.matched.code}/socket?arsenal=2&maps=4&key=${keyB}&name=Kestrel`
  const arenaA = connectArena(roomUrlA)
  const arenaB = connectArena(roomUrlB)
  sockets.push(arenaA, arenaB)
  await arenaA.until((s) => s.phase === 'countdown' || s.phase === 'live')
  assert.equal(arenaA.state.mode, 'competitive')
  assert.equal(arenaA.state.players.length, 2)
  assert.notEqual(arenaA.state.players[0].team, arenaA.state.players[1].team)

  const statusRes = await fetch(`${base}/api/hub/status?key=${keyA}`)
  assert.equal(statusRes.status, 200)
  const status = await statusRes.json()
  assert.ok(status.activeUsers >= 2)
  assert.ok(status.activePlayers >= 2)
  assert.ok(status.activeMatches >= 1)
  await arenaA.close()
  await arenaB.close()

  // 4. Solo ranked rivals ticket flow: start -> complete -> RP increases, history saved, replay blocked
  const ticketRes = await fetch(`${base}/api/hub/solo-ranked`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: keyA, teamSize: 2 })
  })
  assert.equal(ticketRes.status, 201)
  const { ticket, rivals } = await ticketRes.json()
  assert.equal(rivals.length, 3)

  const completeRes = await fetch(`${base}/api/hub/solo-ranked/complete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      key: keyA,
      ticket,
      frags: 9,
      deaths: 2,
      myScore: 5,
      oppScore: 1,
      elimAvgRp: 1500
    })
  })
  assert.equal(completeRes.status, 200)
  const completed = await completeRes.json()
  assert.ok(completed.settlement.delta > 0)
  assert.equal(completed.profile.rp, 1000 + completed.settlement.delta)
  assert.equal(completed.profile.wins, 1)
  assert.equal(completed.history.length, 1)

  const replayRes = await fetch(`${base}/api/hub/solo-ranked/complete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: keyA, ticket, frags: 9, deaths: 0, myScore: 5, oppScore: 0 })
  })
  assert.equal(replayRes.status, 400)

  // 5. Profile update validates unlocks (can equip silver finish at 1000+ RP, rejects apex/diamond halo)
  const profRes = await fetch(`${base}/api/hub/profile`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: keyA, name: 'NovaPrime', finish: 'silver', reticle: 'halo' })
  })
  assert.equal(profRes.status, 200)
  const { profile } = await profRes.json()
  assert.equal(profile.name, 'NovaPrime')
  assert.equal(profile.loadout.finish, 'silver')
  assert.equal(profile.loadout.reticle, 'cross', 'locked reticle falls back to unlocked default')

  // 6. Friendly room with live group rules and team switching
  const createFriendly = await fetch(`${base}/api/arenas?map=drydock`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'friendly', rules: { winScore: 3, maxHp: 150 } })
  })
  assert.equal(createFriendly.status, 201)
  const { code: fCode } = await createFriendly.json()
  const fA = connectArena(`${wsBase}/api/arenas/${fCode}/socket?arsenal=2&maps=4&key=${keyA}`)
  sockets.push(fA)
  await fA.until((s) => s.players.length === 1)
  assert.equal(fA.state.mode, 'friendly')
  assert.equal(fA.state.rules.winScore, 3)
  assert.equal(fA.state.rules.maxHp, 150)
  const initialTeam = fA.state.players[0].team
  fA.send({ t: 'rules', rules: { winScore: 7, weapons: 'sidearm', friendlyFire: true } })
  await fA.until((s) => s.rules.winScore === 7 && s.rules.weapons === 'sidearm')
  fA.send({ t: 'team', team: 1 - initialTeam })
  await fA.until((s) => s.players[0].team === 1 - initialTeam)

  // 7. Friendly random matchmaking pairs waiting players into an open public friendly room
  hubA.matched = null
  hubB.matched = null
  hubA.send({ t: 'queue', mode: 'friendly' })
  hubB.send({ t: 'queue', mode: 'friendly' })
  await hubA.until((c) => !!c.matched)
  await hubB.until((c) => !!c.matched)
  assert.equal(hubA.matched.mode, 'friendly')
  assert.equal(hubA.matched.code, hubB.matched.code)
})
