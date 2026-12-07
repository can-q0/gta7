import test from 'node:test'
import assert from 'node:assert/strict'
import {
  COMPETITIVE_RULES,
  SEASON_ONE_START_UTC,
  SEASON_PRIZES,
  SEASON_PRIZE_POOL,
  SEASON_TOP_COUNT,
  buildSeasonSettlement,
  buildTopTenBoard,
  calculateMatchRating,
  newlyUnlockedRewards,
  rankForRp,
  rankScaling,
  sanitizeLoadout,
  seasonCountdown,
  seasonInfo,
  seasonPrizeForRank,
  softResetSeasonRp,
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
  assert.ok(lossVsHigher.delta < 0, 'losing a match never awards positive RP')
})

test('RP earned decreases smoothly at higher ranks while defeat penalties tighten', () => {
  const tiers = [200, 800, 1400, 2000, 2600, 3000, 3600, 4200]
  const scales = tiers.map((rp) => rankScaling(rp))
  const evenWins = tiers.map((rp) =>
    calculateMatchRating({
      playerRp: rp,
      opponentAvgRp: rp,
      elimAvgRp: rp,
      frags: 6,
      deaths: 3,
      won: true,
      myScore: 5,
      oppScore: 2
    })
  )
  const evenLosses = tiers.map((rp) =>
    calculateMatchRating({
      playerRp: rp,
      opponentAvgRp: rp,
      elimAvgRp: rp,
      frags: 3,
      deaths: 6,
      won: false,
      myScore: 2,
      oppScore: 5
    })
  )

  for (let i = 1; i < tiers.length; i++) {
    assert.ok(
      scales[i].gainScale < scales[i - 1].gainScale,
      `gainScale drops from ${tiers[i - 1]} RP (${scales[i - 1].gainScale}) to ${tiers[i]} RP (${scales[i].gainScale})`
    )
    assert.ok(
      scales[i].lossScale > scales[i - 1].lossScale,
      `lossScale rises from ${tiers[i - 1]} RP (${scales[i - 1].lossScale}) to ${tiers[i]} RP (${scales[i].lossScale})`
    )
    assert.ok(
      evenWins[i].delta < evenWins[i - 1].delta,
      `win RP decreases from ${tiers[i - 1]} RP (+${evenWins[i - 1].delta}) to ${tiers[i]} RP (+${evenWins[i].delta})`
    )
    assert.ok(
      evenLosses[i].delta <= evenLosses[i - 1].delta,
      `loss penalty intensifies from ${tiers[i - 1]} RP (${evenLosses[i - 1].delta}) to ${tiers[i]} RP (${evenLosses[i].delta})`
    )
  }

  // Bronze earns substantially more than Diamond & Apex; Apex wins remain positive
  assert.ok(evenWins[0].delta >= 40, `Bronze even win is brisk (+${evenWins[0].delta})`)
  assert.ok(evenWins[5].delta <= 16 && evenWins[5].delta >= 8, `Apex 3000 even win is tight (+${evenWins[5].delta})`)
  assert.ok(evenWins[7].delta <= 10 && evenWins[7].delta >= 4, `High Apex 4200 win tapers further (+${evenWins[7].delta})`)
  assert.ok(evenLosses[5].delta < evenLosses[0].delta, 'Apex loss hurts much more than Bronze loss')

  // Even a strong personal K/D in a defeat never grants positive RP
  const strongLossInApex = calculateMatchRating({
    playerRp: 3100,
    opponentAvgRp: 3300,
    elimAvgRp: 3300,
    frags: 10,
    deaths: 3,
    won: false,
    myScore: 4,
    oppScore: 5
  })
  assert.ok(strongLossInApex.delta < 0, `loss in Apex stays negative (${strongLossInApex.delta})`)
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
  const liveAt = friendly.until
  advanceMatch(friendly, liveAt)
  assert.equal(friendly.phase, 'live')
  assert.equal(a.hp, 150)
  assert.equal(a.gun, 1)
  // Trying to switch to primary stays on sidearm under sidearm-only group rule
  applyInput(friendly, a, { ...idle, round: 1, gun: 0 }, liveAt + 100, [])
  assert.equal(a.gun, 1)
  // Friendly fire hits teammate b when c shoots b
  Object.assign(c, { x: 6, z: 4, yaw: 0, pitch: 0 })
  Object.assign(b, { x: 6, z: -4 })
  applyInput(friendly, c, { ...idle, round: 1, gun: 1, fire: true }, liveAt + 200, [])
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
  assert.equal(arenaA.state.compWaves, undefined, 'bot-fill wave metadata is hidden in competitive frames')
  assert.ok(arenaA.state.players.every((p) => p.bot === undefined), 'bot flag is never exposed in competitive frames')

  const statusRes = await fetch(`${base}/api/hub/status?key=${keyA}`)
  assert.equal(statusRes.status, 200)
  const status = await statusRes.json()
  assert.ok(status.activeUsers >= 2)
  assert.ok(status.activePlayers >= 2)
  assert.ok(status.activeMatches >= 1)
  assert.ok(status.season && Number.isInteger(status.season.days) && Number.isInteger(status.season.hours) && Number.isInteger(status.season.minutes))
  assert.equal(status.leaderboard[0].prize.amount, 500)
  assert.equal(status.leaderboard[1].prize.amount, 300)
  assert.ok(Array.isArray(status.seasonResults))
  const seasonsRes = await fetch(`${base}/api/hub/seasons`)
  assert.equal(seasonsRes.status, 200)
  const seasonsData = await seasonsRes.json()
  assert.equal(seasonsData.current.prizePool, 1350)
  assert.ok(Array.isArray(seasonsData.settled))
  await arenaA.close()
  await arenaB.close()

  // 4. Rivals is unranked: solo-ranked RP settlement endpoint is not available
  const noSoloRes = await fetch(`${base}/api/hub/solo-ranked`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: keyA, teamSize: 2 })
  })
  assert.equal(noSoloRes.status, 404)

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

test('monthly ranking seasons start Jan 1, compute days/hours/minutes countdowns, and define Top 10 cash prizes', () => {
  assert.equal(SEASON_TOP_COUNT, 10)
  assert.equal(SEASON_PRIZES.length, 10)
  assert.equal(seasonPrizeForRank(1).amount, 500)
  assert.equal(seasonPrizeForRank(2).amount, 300)
  assert.equal(seasonPrizeForRank(3).amount, 200)
  for (let pos = 4; pos <= 10; pos++) {
    assert.equal(seasonPrizeForRank(pos).amount, 50)
    assert.equal(seasonPrizeForRank(pos).label, '$50')
  }
  assert.equal(seasonPrizeForRank(11), null)
  assert.equal(SEASON_PRIZE_POOL, 1350)

  // Before Jan 1, 2027: counts down to Season 1 launch on Jan 1
  const pre = seasonCountdown(Date.UTC(2026, 11, 6, 13, 56, 0))
  assert.equal(pre.phase, 'upcoming')
  assert.equal(pre.seasonNumber, 1)
  assert.equal(pre.id, '2027-01')
  assert.equal(pre.targetAt, SEASON_ONE_START_UTC)
  assert.equal(pre.days, 25)
  assert.equal(pre.hours, 10)
  assert.equal(pre.minutes, 4)

  // Jan 1, 2027 00:00 UTC: Season 1 is live with full 31 days left
  const jan1 = seasonCountdown(Date.UTC(2027, 0, 1, 0, 0, 0))
  assert.equal(jan1.phase, 'active')
  assert.equal(jan1.seasonNumber, 1)
  assert.equal(jan1.monthLabel, 'January 2027')
  assert.equal(jan1.days, 31)
  assert.equal(jan1.hours, 0)
  assert.equal(jan1.minutes, 0)

  // Mid-January countdown
  const janMid = seasonCountdown(Date.UTC(2027, 0, 20, 12, 30, 0))
  assert.equal(janMid.days, 11)
  assert.equal(janMid.hours, 11)
  assert.equal(janMid.minutes, 30)

  // Feb 2027 -> Season 2 (28 days); Feb 2028 -> Season 14 (29 days leap year)
  const feb27 = seasonCountdown(Date.UTC(2027, 1, 1, 0, 0, 0))
  assert.equal(feb27.seasonNumber, 2)
  assert.equal(feb27.id, '2027-02')
  assert.equal(feb27.days, 28)

  const feb28 = seasonCountdown(Date.UTC(2028, 1, 1, 0, 0, 0))
  assert.equal(feb28.seasonNumber, 14)
  assert.equal(feb28.days, 29)

  // Year wrap Dec 2027 -> Jan 2028
  const dec27 = seasonInfo(Date.UTC(2027, 11, 15))
  assert.equal(dec27.seasonNumber, 12)
  assert.equal(dec27.nextLabel, 'Season 13')
  assert.equal(dec27.endAt, Date.UTC(2028, 0, 1))

  // Soft reset compresses RP toward 1000 cleanly
  assert.equal(softResetSeasonRp(1000), 1000)
  assert.ok(softResetSeasonRp(2400) > 1000 && softResetSeasonRp(2400) < 2400)
})

test('Top 10 leaderboard always shows all 10 slots with prize badges whether occupied or open', () => {
  const local = {
    key: '11111111111111111111111111111111',
    name: 'Valkyrie',
    rp: 1420,
    wins: 6,
    losses: 2,
    kd: 1.85
  }

  // Partial board (2 players): slots 1-2 occupied, slots 3-10 open with prizes still visible
  const partial = buildTopTenBoard(
    [
      { pos: 1, key: 'aaaaaaaa', name: 'ApexOne', rp: 2600, wins: 15, losses: 3, kd: 2.4 },
      { pos: 2, key: '11111111', name: 'Valkyrie', rp: 1420, wins: 6, losses: 2, kd: 1.85 }
    ],
    local
  )
  assert.equal(partial.slots.length, 10)
  assert.equal(partial.slots[0].occupied, true)
  assert.equal(partial.slots[0].prize.label, '$500')
  assert.equal(partial.slots[1].occupied, true)
  assert.equal(partial.slots[1].isSelf, true)
  assert.equal(partial.slots[1].prize.label, '$300')
  assert.equal(partial.slots[2].occupied, false)
  assert.equal(partial.slots[2].name, 'Open slot')
  assert.equal(partial.slots[2].prize.label, '$200')
  for (let i = 3; i < 10; i++) {
    assert.equal(partial.slots[i].occupied, false)
    assert.equal(partial.slots[i].prize.label, '$50')
  }
  assert.equal(partial.meInTop, true)
  assert.equal(partial.pinnedSelf, null)

  // Empty board with local profile: local player in #1, slots #2-#10 open
  const offline = buildTopTenBoard([], local)
  assert.equal(offline.slots.length, 10)
  assert.equal(offline.slots[0].occupied, true)
  assert.equal(offline.slots[0].isSelf, true)
  assert.equal(offline.slots[9].occupied, false)
  assert.equal(offline.slots[9].prize.amount, 50)

  // Full 12-player board where local player is #12: pinned below Top 10
  const twelve = Array.from({ length: 12 }, (_, i) => ({
    pos: i + 1,
    key: i === 11 ? '11111111' : `p${String(i).padStart(7, '0')}`,
    name: i === 11 ? 'Valkyrie' : `Pilot${i + 1}`,
    rp: 2200 - i * 80,
    wins: 12 - i,
    losses: i,
    kd: 1.5
  }))
  const full = buildTopTenBoard(twelve, local)
  assert.equal(full.slots.length, 10)
  assert.ok(full.slots.every((s) => s.occupied && s.prize !== null))
  assert.equal(full.meInTop, false)
  assert.equal(full.pinnedSelf.pos, 12)
  assert.equal(full.pinnedSelf.prize, null)
})

test('end-of-month season settlement awards Top 10 cash prizes and records results for every player', () => {
  const players = Array.from({ length: 12 }, (_, i) => ({
    key: `key${String(i + 1).padStart(29, '0')}`,
    name: `Player${i + 1}`,
    rp: 2800 - i * 140,
    wins: 15 - i,
    losses: i + 1,
    frags: 60 - i * 3,
    deaths: 20 + i * 2,
    matches: 16
  }))
  const settledAt = Date.UTC(2027, 1, 1, 0, 0, 1)
  const res = buildSeasonSettlement('2027-01', players, settledAt)
  assert.equal(res.season.id, '2027-01')
  assert.equal(res.season.label, 'Season 1')
  assert.equal(res.season.monthLabel, 'January 2027')
  assert.equal(res.season.totalPlayers, 12)
  assert.equal(res.season.standings.length, 10)
  assert.equal(res.playerRewards.length, 12)

  // Top 10 get exact monthly cash prizes
  assert.equal(res.playerRewards[0].prizeUsd, 500)
  assert.equal(res.playerRewards[0].rewardLabel, '$500 cash prize')
  assert.equal(res.playerRewards[1].prizeUsd, 300)
  assert.equal(res.playerRewards[1].rewardLabel, '$300 cash prize')
  assert.equal(res.playerRewards[2].prizeUsd, 200)
  assert.equal(res.playerRewards[2].rewardLabel, '$200 cash prize')
  for (let i = 3; i < 10; i++) {
    assert.equal(res.playerRewards[i].prizeUsd, 50)
    assert.equal(res.playerRewards[i].rewardLabel, '$50 cash prize')
  }
  // Players ranked 11+ still receive their monthly result & finish label
  assert.equal(res.playerRewards[10].finalPos ?? res.playerRewards[10].pos, 11)
  assert.equal(res.playerRewards[10].prizeUsd, 0)
  assert.match(res.playerRewards[10].rewardLabel, /season finish/)
  assert.equal(res.playerRewards[11].pos, 12)
  assert.equal(res.playerRewards[11].prizeUsd, 0)
  assert.ok(res.playerRewards[0].nextRp < res.playerRewards[0].rp)
})


