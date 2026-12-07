import { guns } from '../../shared/arena.js'
import { RANK_TIERS, rankForRp } from '../../shared/ranking.js'
import {
  GAME_VERSION,
  KNOWN_MAPS,
  average,
  dayKey,
  median,
  parseJson,
  pct,
  percentile,
  round1,
  round2,
  topEntries
} from '../../shared/telemetry-schema.js'

const DAY_MS = 86400 * 1000

function buildFunnelSteps(steps) {
  const top = Math.max(1, steps[0]?.count || 0)
  return steps.map((st, i) => {
    const prev = i === 0 ? st.count : steps[i - 1].count
    return {
      ...st,
      stepRate: i === 0 ? (st.count > 0 ? 100 : 0) : pct(st.count, prev),
      overallRate: st.count > 0 || steps[0].count > 0 ? pct(st.count, top) : 0,
      dropoff: i === 0 ? 0 : Math.max(0, prev - st.count),
      dropoffRate: i === 0 ? 0 : prev > 0 ? round1(100 - pct(st.count, prev)) : 0
    }
  })
}

export function computeRealtimeActivity({ presence, concurrencyRows, rollups, now }) {
  const onlineList = presence?.onlineList || []
  const liveMatches = presence?.liveMatches || []
  const currentlyOnline = presence?.activeUsers ?? onlineList.length
  const currentlyPlaying = presence?.activePlayers ?? onlineList.filter((u) => u.status === 'in-match').length
  const compQ = presence?.inQueue?.competitive || 0
  const friendQ = presence?.inQueue?.friendly || 0
  const currentlyMatchmaking = compQ + friendQ
  const currentlySpectating = presence?.spectating ?? onlineList.filter((u) => u.status === 'spectating').length
  const currentlyPrivateLobbies = liveMatches.filter((r) => r.mode === 'friendly' && !r.publicMatch && r.state === 'Lobby').length
  const currentlyTutorials = onlineList.filter((u) => u.status === 'tutorial').length
  const currentlyAfk = onlineList.filter((u) => u.status === 'afk').length
  const currentlyMenus = Math.max(
    0,
    currentlyOnline - currentlyPlaying - currentlyMatchmaking - currentlySpectating - currentlyTutorials - currentlyAfk
  )

  const ccuSeries = concurrencyRows.map((c) => c.online || 0)
  if (currentlyOnline > 0) ccuSeries.push(currentlyOnline)

  const byHour = Array.from({ length: 24 }, (_, h) => ({
    hour: h,
    label: `${String(h).padStart(2, '0')}:00`,
    sum: 0,
    count: 0,
    peak: 0
  }))
  const byDayMap = new Map()
  for (const c of concurrencyRows) {
    const hr = new Date(c.at).getUTCHours()
    byHour[hr].sum += c.online || 0
    byHour[hr].count++
    byHour[hr].peak = Math.max(byHour[hr].peak, c.online || 0)
    const dk = dayKey(c.at)
    const cur = byDayMap.get(dk) || { day: dk, sum: 0, count: 0, peak: 0 }
    cur.sum += c.online || 0
    cur.count++
    cur.peak = Math.max(cur.peak, c.online || 0)
    byDayMap.set(dk, cur)
  }

  const hourlyCcu = byHour.map((h) => ({
    hour: h.hour,
    label: h.label,
    avg: h.count ? round1(h.sum / h.count) : 0,
    peak: h.peak
  }))
  const dailyCcu = [...byDayMap.values()]
    .sort((a, b) => a.day.localeCompare(b.day))
    .slice(-14)
    .map((d) => ({ day: d.day, avg: d.count ? round1(d.sum / d.count) : 0, peak: d.peak }))

  const activeHoursSorted = [...hourlyCcu].filter((h) => h.avg > 0 || h.peak > 0).sort((a, b) => b.avg - a.avg)
  const rollupByName = new Map(rollups.map((r) => [r.name.toLowerCase(), r]))

  const byCountry = {}
  const byRank = {}
  const byMode = {}
  for (const u of onlineList) {
    const r = rollupByName.get((u.name || '').toLowerCase())
    const ctry = u.country || r?.country || 'Unknown'
    byCountry[ctry] = (byCountry[ctry] || 0) + 1
    const rk = u.rank?.id || rankForRp(u.rp ?? 1000).id
    byRank[rk] = (byRank[rk] || 0) + 1
    const md = u.mode || (u.status === 'in-match' ? 'friendly' : 'menu')
    byMode[md] = (byMode[md] || 0) + 1
  }

  return {
    asOf: now,
    currentlyOnline,
    currentlyPlaying,
    currentlyMatchmaking,
    currentlySpectating,
    currentlyMenus,
    currentlyPrivateLobbies,
    currentlyTutorials,
    currentlyAfk,
    peakConcurrent: ccuSeries.length ? Math.max(...ccuSeries) : currentlyOnline,
    avgConcurrent: ccuSeries.length ? average(ccuSeries) : currentlyOnline,
    minConcurrent: ccuSeries.length ? Math.min(...ccuSeries) : currentlyOnline,
    byHour: hourlyCcu,
    byDay: dailyCcu,
    byCountry: topEntries(byCountry, 10),
    byRank: topEntries(byRank, 6),
    byMode: topEntries(byMode, 8),
    activeMatches: presence?.activeMatches ?? liveMatches.filter((m) => m.state === 'Running').length,
    availableMatchmakingPop: currentlyMatchmaking + currentlyMenus,
    mostActiveHours: activeHoursSorted.slice(0, 3),
    leastActiveHours: [...activeHoursSorted].reverse().slice(0, 3),
    liveMatches
  }
}

export function computeOnboardingFunnel({ sessRows, evRows, rollups, allHistory, resolver }) {
  const userOf = (row) => (resolver ? resolver.canonicalForRow(row) : row.player_key || row.session_id)
  const countSessEvent = (names) => {
    const set = new Set()
    for (const e of evRows) {
      if (names.includes(e.event)) {
        const id = userOf(e)
        if (id) set.add(id)
      }
    }
    return set.size
  }
  const uniqueSessionUsers = (pred = null) => {
    const set = new Set()
    for (const s of sessRows) {
      if (!pred || pred(s)) {
        const id = userOf(s)
        if (id) set.add(id)
      }
    }
    return set.size
  }

  const gameOpened = Math.max(uniqueSessionUsers(), countSessEvent(['page_load', 'session_start']))
  const landingViewed = Math.max(
    uniqueSessionUsers((s) => s.reached_home),
    countSessEvent(['arena_enter', 'city_enter', 'page_view'])
  )
  const regStarted = countSessEvent(['registration_started'])
  const regCompleted = Math.max(
    countSessEvent(['registration_completed']),
    rollups.filter((r) => r.hasAccount).length
  )
  const regAbandoned = Math.max(
    countSessEvent(['registration_abandoned']),
    Math.max(0, regStarted - regCompleted)
  )
  const emailVerified = Math.max(
    countSessEvent(['email_verified']),
    rollups.filter((r) => r.hasAccount && r.emailVerified).length
  )
  const firstLogin = Math.max(countSessEvent(['login', 'profile_ready']), rollups.length)

  const tutStarted = countSessEvent(['tutorial_started'])
  const tutCompleted = countSessEvent(['tutorial_completed'])
  const tutSkipped = countSessEvent(['tutorial_skipped'])
  const tutAbandoned = countSessEvent(['tutorial_abandoned'])
  const tutTimes = evRows.filter((e) => e.event === 'tutorial_completed' && e.value > 0).map((e) => e.value)
  const tutSteps = {}
  for (const e of evRows) {
    if (e.event === 'tutorial_step') {
      const step = parseJson(e.meta, {}).step || `Step ${e.value || 1}`
      tutSteps[step] = (tutSteps[step] || 0) + 1
    }
  }

  const firstQueueStarted = Math.max(
    uniqueSessionUsers((s) => s.reached_queue_or_room),
    countSessEvent(['queue_start', 'queue_join', 'room_create', 'room_join'])
  )
  const firstQueueCancelled = countSessEvent(['queue_cancel'])
  const firstMatchFound = countSessEvent(['match_found', 'queue_matched'])
  const firstMatchStarted = Math.max(
    uniqueSessionUsers((s) => s.reached_match_start),
    countSessEvent(['match_start'])
  )
  const firstMatchCompleted = Math.max(
    uniqueSessionUsers((s) => s.reached_match_done),
    rollups.filter((r) => r.matches >= 1).length
  )
  const firstMatchAbandoned = countSessEvent(['match_abandoned'])
  const firstMatchWon = rollups.filter((r) => r.firstMatchWon === true).length
  const firstMatchLost = rollups.filter((r) => r.firstMatchWon === false).length
  const secondMatchCompleted = rollups.filter((r) => r.matches >= 2).length
  const thirdMatchCompleted = rollups.filter((r) => r.matches >= 3).length
  const fifthMatchCompleted = rollups.filter((r) => r.matches >= 5).length
  const tenthMatchCompleted = rollups.filter((r) => r.matches >= 10).length
  const firstRanked = new Set(allHistory.filter((h) => h.mode === 'competitive').map((h) => h.player_key)).size

  const regToFirstMatchSec = rollups
    .filter((r) => r.firstPlayedAt > r.createdAt && r.firstPlayedAt - r.createdAt < 7 * DAY_MS)
    .map((r) => Math.round((r.firstPlayedAt - r.createdAt) / 1000))
  const regToActivationSec = rollups
    .filter((r) => r.firstCompletedAt > r.createdAt && r.firstCompletedAt - r.createdAt < 7 * DAY_MS)
    .map((r) => Math.round((r.firstCompletedAt - r.createdAt) / 1000))

  const between1And2Sec = []
  const byP = new Map()
  for (const h of allHistory) {
    if (!byP.has(h.player_key)) byP.set(h.player_key, [])
    byP.get(h.player_key).push(h.at)
  }
  for (const times of byP.values()) {
    times.sort((a, b) => a - b)
    if (times.length >= 2) {
      const gap = Math.round((times[1] - times[0]) / 1000)
      if (gap > 0 && gap < 7 * 86400) between1And2Sec.push(gap)
    }
  }

  // First-session stats
  const firstSessByPlayer = new Map()
  for (const s of [...sessRows].sort((a, b) => a.started_at - b.started_at)) {
    const k = userOf(s)
    if (k && !firstSessByPlayer.has(k)) firstSessByPlayer.set(k, s)
  }
  const firstSessions = [...firstSessByPlayer.values()]
  const totalBase = Math.max(1, rollups.length || gameOpened)

  const stages = buildFunnelSteps([
    { id: 'opened', label: 'Game Opened', count: gameOpened },
    { id: 'landing', label: 'Landing / Arena Home Viewed', count: landingViewed },
    { id: 'reg_done', label: 'Account / Profile Ready', count: Math.max(regCompleted, firstLogin) },
    { id: 'queue', label: 'First Queue / Room Entered', count: firstQueueStarted },
    { id: 'match_start', label: 'First Match Started', count: firstMatchStarted },
    { id: 'match_1', label: '1st Match Completed', count: firstMatchCompleted },
    { id: 'match_2', label: '2nd Match Completed', count: secondMatchCompleted },
    { id: 'match_5', label: '5th Match Completed', count: fifthMatchCompleted },
    { id: 'match_10', label: '10th Match Completed', count: tenthMatchCompleted }
  ])

  const core6 = buildFunnelSteps([
    { id: 'landed', label: 'Session Landed', count: sessRows.length },
    { id: 'home', label: 'Arena Home Reached', count: sessRows.filter((s) => s.reached_home).length },
    { id: 'queue_room', label: 'Queued / Entered Room', count: sessRows.filter((s) => s.reached_queue_or_room).length },
    { id: 'match_start', label: 'Match Started', count: sessRows.filter((s) => s.reached_match_start).length },
    { id: 'round_done', label: 'Completed 1+ Round', count: sessRows.filter((s) => s.reached_round_done).length },
    { id: 'match_done', label: 'Completed Full Match', count: sessRows.filter((s) => s.reached_match_done).length }
  ])

  // Account Types & States Funnel
  const totalProfiles = rollups.length
  const guests = rollups.filter((r) => r.accountType === 'guest')
  const clerkAccts = rollups.filter((r) => r.accountType === 'clerk')
  const localAccts = rollups.filter((r) => r.accountType === 'local')
  const allAccounts = rollups.filter((r) => r.hasAccount)
  const verifiedAccts = allAccounts.filter((r) => r.emailVerified)
  const unverifiedAccts = allAccounts.filter((r) => !r.emailVerified)
  const activatedAccts = verifiedAccts.filter((r) => r.matches >= 1)
  const rankedAccts = verifiedAccts.filter((r) => (r.compMatches || 0) >= 1)
  const retainedAccts = verifiedAccts.filter((r) => r.matches >= 5)

  const signupAttempts = Math.max(regStarted, allAccounts.length)
  const accountFunnelSteps = buildFunnelSteps([
    { id: 'visitors', label: 'All Players & Guests', count: Math.max(totalProfiles, gameOpened) },
    { id: 'signup_started', label: 'Started Sign-Up', count: signupAttempts },
    { id: 'account_created', label: 'Account Created (Clerk + Legacy)', count: allAccounts.length },
    { id: 'email_verified', label: 'Email Verified', count: verifiedAccts.length },
    { id: 'account_activated', label: 'Activated Account (1+ Match)', count: activatedAccts.length },
    { id: 'ranked_competitor', label: 'Competitive Ranked Played', count: rankedAccts.length },
    { id: 'account_retained', label: 'Retained Account (5+ Matches)', count: retainedAccts.length }
  ])

  const summarizeType = (id, label, list) => ({
    id,
    label,
    count: list.length,
    sharePct: pct(list.length, totalProfiles),
    verified: list.filter((r) => r.emailVerified).length,
    activated: list.filter((r) => r.matches >= 1).length,
    ranked: list.filter((r) => (r.compMatches || 0) >= 1).length,
    avgRp: list.length ? Math.round(average(list.map((r) => r.rp || 1000))) : 0,
    avgMatches: list.length ? round1(average(list.map((r) => r.matches || 0))) : 0
  })

  const byType = [
    summarizeType('clerk', 'Clerk Account', clerkAccts),
    summarizeType('local', 'Legacy Local Account', localAccts),
    summarizeType('guest', 'Guest (No Account)', guests)
  ]

  const stateDefs = [
    { id: 'guest_browsing', label: 'Guest · Browsing (0 Matches)', group: 'guest' },
    { id: 'guest_playing', label: 'Guest · Playing (1+ Match)', group: 'guest' },
    { id: 'registered_unverified', label: 'Registered · Email Unverified', group: 'account' },
    { id: 'verified_idle', label: 'Verified · Idle (0 Matches)', group: 'account' },
    { id: 'verified_active', label: 'Verified · Active (Unranked)', group: 'account' },
    { id: 'ranked_competitor', label: 'Verified · Ranked Competitor', group: 'account' },
    { id: 'dormant', label: 'Account · Dormant (7–13d)', group: 'risk' },
    { id: 'churned', label: 'Account · Churned (14d+)', group: 'risk' },
    { id: 'moderated', label: 'Account · Moderated / Restricted', group: 'risk' }
  ]
  const byState = stateDefs.map((s) => {
    const count = rollups.filter((r) => r.accountState === s.id).length
    return {
      ...s,
      count,
      sharePct: pct(count, totalProfiles)
    }
  })

  const accountFunnel = {
    steps: accountFunnelSteps,
    byType,
    byState,
    summary: {
      totalProfiles,
      guestCount: guests.length,
      accountCount: allAccounts.length,
      clerkCount: clerkAccts.length,
      localCount: localAccts.length,
      verifiedCount: verifiedAccts.length,
      unverifiedCount: unverifiedAccts.length,
      activatedAccountCount: activatedAccts.length,
      rankedAccountCount: rankedAccts.length,
      guestToAccountPct: pct(allAccounts.length, totalProfiles),
      signupStartToCompletePct: pct(allAccounts.length, signupAttempts),
      accountToVerifiedPct: pct(verifiedAccts.length, allAccounts.length),
      verifiedToRankedPct: pct(rankedAccts.length, verifiedAccts.length),
      clerkShareOfAccountsPct: pct(clerkAccts.length, allAccounts.length)
    }
  }

  return {
    stages,
    core6,
    accountFunnel,
    metrics: {
      gameOpened,
      landingViewed,
      regStarted,
      regCompleted,
      regAbandoned,
      emailVerified,
      firstLogin,
      tutStarted,
      tutCompleted,
      tutSkipped,
      tutAbandoned,
      tutCompletionTimeSec: average(tutTimes),
      tutCompletionRate: pct(tutCompleted, tutStarted),
      tutDropoffByStep: topEntries(tutSteps, 8),
      firstQueueStarted,
      firstQueueCancelled,
      firstMatchFound,
      firstMatchStarted,
      firstMatchCompleted,
      firstMatchAbandoned,
      firstMatchWon,
      firstMatchLost,
      secondMatchCompleted,
      thirdMatchCompleted,
      fifthMatchCompleted,
      tenthMatchCompleted,
      firstRanked,
      avgTimeRegToFirstMatchSec: Math.round(average(regToFirstMatchSec)),
      avgTimeRegToActivationSec: Math.round(average(regToActivationSec)),
      avgTimeBetween1stAnd2ndSec: Math.round(average(between1And2Sec)),
      pctCompleted1Match: pct(firstMatchCompleted, totalBase),
      pctCompleted5Matches: pct(fifthMatchCompleted, totalBase),
      pctCompleted10Matches: pct(tenthMatchCompleted, totalBase),
      avgFirstSessionDurationSec: Math.round(average(firstSessions.map((s) => s.duration_sec || 0))),
      avgFirstSessionMatchCount: round2(average(firstSessions.map((s) => s.matches_played || 0)))
    }
  }
}

export function computeRankedAnalytics({ rollups, allHistory, seasonRewards, since, now }) {
  const rankDist = {}
  for (const t of RANK_TIERS) {
    rankDist[t.id] = {
      id: t.id,
      name: t.name,
      color: t.color,
      count: 0,
      activeCount: 0,
      wins: 0,
      losses: 0,
      playtimeSec: 0,
      matches: 0
    }
  }

  const ratingBuckets = [
    { label: '0–599', min: 0, max: 599, count: 0 },
    { label: '600–1199', min: 600, max: 1199, count: 0 },
    { label: '1200–1799', min: 1200, max: 1799, count: 0 },
    { label: '1800–2399', min: 1800, max: 2399, count: 0 },
    { label: '2400–2999', min: 2400, max: 2999, count: 0 },
    { label: '3000+', min: 3000, max: 99999, count: 0 }
  ]

  let totalPromos = 0
  let totalDemos = 0
  let suspectedSmurfs = 0
  let suspectedManipulation = 0

  for (const r of rollups) {
    const rd = rankDist[r.rankId]
    if (rd) {
      rd.count++
      if (r.daysSinceLast <= 7) rd.activeCount++
      rd.wins += r.wins
      rd.losses += r.losses
      rd.playtimeSec += r.playtimeSec
      rd.matches += r.matches
    }
    const rb = ratingBuckets.find((b) => r.rp >= b.min && r.rp <= b.max)
    if (rb) rb.count++
    totalPromos += r.promotions
    totalDemos += r.demotions
    // Smurf heuristic: new/low-match account with extreme K/D & >85% WR
    const wr = pct(r.wins, r.wins + r.losses)
    const kd = r.frags / Math.max(1, r.deaths)
    if (r.matches >= 3 && r.matches <= 18 && wr >= 85 && kd >= 3.2) suspectedSmurfs++
    if (r.matches >= 6 && (wr >= 95 || r.curWinStreak >= 12) && r.rp >= 1800) suspectedManipulation++
  }

  const inRangeHist = allHistory.filter((h) => h.at >= since)
  const winDeltas = inRangeHist.filter((h) => h.delta > 0).map((h) => h.delta)
  const lossDeltas = inRangeHist.filter((h) => h.delta < 0).map((h) => Math.abs(h.delta))
  const netRatingDelta = inRangeHist.reduce((s, h) => s + (h.delta || 0), 0)
  const rankedParticipants = new Set(inRangeHist.map((h) => h.player_key)).size

  const byRank = Object.values(rankDist).map((rd) => ({
    id: rd.id,
    name: rd.name,
    color: rd.color,
    count: rd.count,
    activePlayers: rd.activeCount,
    winRate: pct(rd.wins, rd.wins + rd.losses),
    avgPlaytimeSec: rd.count ? Math.round(rd.playtimeSec / rd.count) : 0,
    avgMatches: rd.count ? round1(rd.matches / rd.count) : 0
  }))

  const sortedByRp = [...rollups].sort((a, b) => b.rp - a.rp)
  const byRegionBoard = {}
  for (const r of sortedByRp) {
    const reg = r.country || 'Unknown'
    if (!byRegionBoard[reg]) byRegionBoard[reg] = []
    if (byRegionBoard[reg].length < 5) {
      byRegionBoard[reg].push({ name: r.name, rp: r.rp, rankLabel: r.rankLabel })
    }
  }

  const dailyDelta = allHistory.filter((h) => h.at >= now - DAY_MS).reduce((s, h) => s + (h.delta || 0), 0)
  const weeklyDelta = allHistory.filter((h) => h.at >= now - 7 * DAY_MS).reduce((s, h) => s + (h.delta || 0), 0)
  const monthlyDelta = allHistory.filter((h) => h.at >= now - 30 * DAY_MS).reduce((s, h) => s + (h.delta || 0), 0)

  // Improvement rate: compare recent 5 matches avg delta vs earlier avg
  const improvedPlayers = rollups.filter((r) => r.rp > 1020 && r.matches >= 3).length

  return {
    avgRating: average(rollups.map((r) => r.rp)),
    peakRatingGlobal: rollups.length ? Math.max(...rollups.map((r) => r.peakRp)) : 1000,
    lowestRatingGlobal: rollups.length ? Math.min(...rollups.map((r) => r.rp)) : 1000,
    dailyRatingChange: dailyDelta,
    weeklyRatingChange: weeklyDelta,
    monthlyRatingChange: monthlyDelta,
    avgRatingGainedPerWin: average(winDeltas),
    avgRatingLostPerLoss: average(lossDeltas),
    totalPromotions: totalPromos,
    totalDemotions: totalDemos,
    promotionFrequency: round2(totalPromos / Math.max(1, inRangeHist.length)),
    demotionFrequency: round2(totalDemos / Math.max(1, inRangeHist.length)),
    avgMatchesForPromotion: totalPromos > 0 ? round1(allHistory.length / totalPromos) : 0,
    ratingInflation: netRatingDelta > 0 ? netRatingDelta : 0,
    ratingDeflation: netRatingDelta < 0 ? Math.abs(netRatingDelta) : 0,
    rankedParticipationRate: pct(rankedParticipants, rollups.length),
    seasonalParticipation: Math.max(rankedParticipants, new Set(seasonRewards.map((s) => s.player_key)).size),
    seasonCompletionRate: pct(
      rollups.filter((r) => r.matches >= 5).length,
      Math.max(1, rankedParticipants)
    ),
    rewardEligibleCount: Math.min(10, sortedByRp.filter((r) => r.matches > 0).length),
    placementCompletedCount: rollups.filter((r) => r.matches >= 3).length,
    suspectedSmurfs,
    suspectedRankManipulation: suspectedManipulation,
    competitiveImprovementRate: pct(improvedPlayers, Math.max(1, rollups.filter((r) => r.matches >= 3).length)),
    rankDistribution: byRank,
    ratingDistribution: ratingBuckets,
    regionalLeaderboards: Object.entries(byRegionBoard)
      .slice(0, 6)
      .map(([country, leaders]) => ({ country, leaders }))
  }
}

export function computeMatchmakingAnalytics({ evRows, matchRows, concurrencyRows, rollups }) {
  let reqClient = 0,
    reqServer = 0,
    matchedClient = 0,
    matchedServer = 0,
    cancelled = 0,
    abandoned = 0,
    failed = 0,
    accepted = 0,
    rejected = 0,
    creationFailed = 0

  const waits = []
  const waitsByMode = {}
  const waitsByHour = Array.from({ length: 24 }, (_, h) => ({ hour: h, sum: 0, n: 0 }))
  const waitsByRegion = {}
  const waitsByRank = {}
  const rollupByKey = new Map(rollups.map((r) => [r.key, r]))
  const longWaitPlayers = new Set()

  for (const e of evRows) {
    if (e.event === 'queue_start') reqClient++
    if (e.event === 'queue_join') reqServer++
    if (e.event === 'queue_cancel') cancelled++
    if (e.event === 'queue_abandoned') abandoned++
    if (e.event === 'queue_failed') failed++
    if (e.event === 'match_accepted') accepted++
    if (e.event === 'match_rejected') rejected++
    if (e.event === 'room_creation_failed') creationFailed++
    if (e.event === 'match_found' || e.event === 'queue_matched') {
      if (e.event === 'match_found') matchedClient++
      else matchedServer++
      if (e.value > 0 && e.value < 600) {
        waits.push(e.value)
        const md = e.mode || 'competitive'
        if (!waitsByMode[md]) waitsByMode[md] = []
        waitsByMode[md].push(e.value)
        const hr = new Date(e.at).getUTCHours()
        waitsByHour[hr].sum += e.value
        waitsByHour[hr].n++
        const reg = e.region || e.country || 'Global'
        if (!waitsByRegion[reg]) waitsByRegion[reg] = []
        waitsByRegion[reg].push(e.value)
        const rk = rollupByKey.get(e.player_key)?.rankId || 'silver'
        if (!waitsByRank[rk]) waitsByRank[rk] = []
        waitsByRank[rk].push(e.value)
        if (e.value >= 30 && e.player_key) longWaitPlayers.add(e.player_key)
      }
    }
  }

  const totalRequests = Math.max(reqClient, reqServer)
  const successfulRequests = Math.max(matchedClient, matchedServer)

  // Opponent rating diff, fairness, human vs bot ratios from matches
  const ratingDiffs = []
  let humanOnlyMatches = 0
  let botMatches = 0
  let botFallbackCount = 0
  let expectedFavoredWins = 0
  let expectedChecked = 0
  const pairCounts = new Map()
  const uniqueOppsByPlayer = new Map()

  for (const m of matchRows) {
    if ((m.rating_diff || 0) > 0) ratingDiffs.push(m.rating_diff)
    if ((m.bots || 0) === 0 && (m.humans || 0) >= 2) humanOnlyMatches++
    else if ((m.bots || 0) > 0) {
      botMatches++
      if (m.mode === 'competitive') botFallbackCount++
    }
    if ((m.expected_win_prob || 0) > 0 && m.winner >= 0) {
      expectedChecked++
      if ((m.expected_win_prob >= 0.5 && m.winner === 0) || (m.expected_win_prob < 0.5 && m.winner === 1)) {
        expectedFavoredWins++
      }
    }
    const pls = parseJson(m.players_json, [])
    const humans = pls.filter((p) => p.key && !p.isBot)
    for (let i = 0; i < humans.length; i++) {
      for (let j = i + 1; j < humans.length; j++) {
        if (humans[i].team !== humans[j].team) {
          const pk = [humans[i].key, humans[j].key].sort().join(':')
          pairCounts.set(pk, (pairCounts.get(pk) || 0) + 1)
          if (!uniqueOppsByPlayer.has(humans[i].key)) uniqueOppsByPlayer.set(humans[i].key, new Set())
          if (!uniqueOppsByPlayer.has(humans[j].key)) uniqueOppsByPlayer.set(humans[j].key, new Set())
          uniqueOppsByPlayer.get(humans[i].key).add(humans[j].key)
          uniqueOppsByPlayer.get(humans[j].key).add(humans[i].key)
        }
      }
    }
  }

  const totalPairs = [...pairCounts.values()].reduce((s, n) => s + n, 0)
  const repeatedPairs = [...pairCounts.values()].filter((n) => n > 1).reduce((s, n) => s + (n - 1), 0)
  const longWaitRetained = [...longWaitPlayers].filter((k) => (rollupByKey.get(k)?.daysSinceLast ?? 99) <= 7).length

  const diffDist = [
    { label: '0–100 RP', count: ratingDiffs.filter((d) => d <= 100).length },
    { label: '101–250 RP', count: ratingDiffs.filter((d) => d > 100 && d <= 250).length },
    { label: '251–500 RP', count: ratingDiffs.filter((d) => d > 250 && d <= 500).length },
    { label: '500+ RP', count: ratingDiffs.filter((d) => d > 500).length }
  ]

  return {
    totalRequests,
    successfulRequests,
    failedRequests: failed,
    matchRate: pct(successfulRequests, totalRequests),
    cancellationRate: pct(cancelled, totalRequests),
    abandonmentRate: pct(abandoned, totalRequests),
    avgWaitSec: average(waits),
    medianWaitSec: median(waits),
    maxWaitSec: waits.length ? Math.max(...waits) : 0,
    p90WaitSec: percentile(waits, 90),
    p95WaitSec: percentile(waits, 95),
    p99WaitSec: percentile(waits, 99),
    waitByRank: Object.entries(waitsByRank).map(([label, arr]) => ({ label, avgSec: average(arr), count: arr.length })),
    waitByRegion: Object.entries(waitsByRegion).map(([label, arr]) => ({ label, avgSec: average(arr), count: arr.length })),
    waitByMode: Object.entries(waitsByMode).map(([label, arr]) => ({ label, avgSec: average(arr), count: arr.length })),
    waitByHour: waitsByHour.map((h) => ({ hour: h.hour, avgSec: h.n ? round1(h.sum / h.n) : 0 })),
    avgOpponentRatingDiff: average(ratingDiffs),
    maxOpponentRatingDiff: ratingDiffs.length ? Math.max(...ratingDiffs) : 0,
    ratingDiffDistribution: diffDist,
    fairnessScore: ratingDiffs.length ? Math.max(0, round1(100 - average(ratingDiffs) / 8)) : 100,
    expectedVsActualWinPct: expectedChecked ? pct(expectedFavoredWins, expectedChecked) : 50,
    repeatedOpponentPct: pct(repeatedPairs, totalPairs),
    avgUniqueOpponentsPerPlayer: uniqueOppsByPlayer.size
      ? round1(average([...uniqueOppsByPlayer.values()].map((s) => s.size)))
      : 0,
    unmatchedPlayers: Math.max(0, totalRequests - successfulRequests),
    queueSizeOverTime: concurrencyRows.slice(-24).map((c) => ({
      at: c.at,
      total: (c.comp_queue || 0) + (c.friendly_queue || 0),
      comp: c.comp_queue || 0,
      friendly: c.friendly_queue || 0
    })),
    matchAcceptanceRate: pct(accepted || successfulRequests, Math.max(1, accepted + rejected || successfulRequests)),
    matchRejectionRate: pct(rejected, Math.max(1, accepted + rejected)),
    matchCreationFailureRate: pct(creationFailed, Math.max(1, totalRequests + creationFailed)),
    humanToHumanRatio: pct(humanOnlyMatches, matchRows.length),
    humanToBotRatio: pct(botMatches, matchRows.length),
    botFallbackFrequency: pct(botFallbackCount, Math.max(1, matchRows.filter((m) => m.mode === 'competitive').length)),
    retentionAfterLongWaitPct: pct(longWaitRetained, longWaitPlayers.size)
  }
}

export function computeMapsAndBalance({ evRows, matchRows, rollups }) {
  const mapAcc = {}
  for (const m of KNOWN_MAPS) {
    mapAcc[m] = {
      map: m,
      matches: 0,
      completed: 0,
      abandoned: 0,
      surrendered: 0,
      draws: 0,
      comebacks: 0,
      rounds: 0,
      atkWins: 0,
      defWins: 0,
      roundSecSum: 0,
      matchSecSum: 0,
      ratingSum: 0,
      ratingN: 0,
      plants: 0,
      defuses: 0,
      detonations: 0,
      fpsSum: 0,
      fpsCount: 0,
      frags: 0,
      selects: 0,
      rejects: 0,
      disconnects: 0,
      errors: 0,
      loadMs: [],
      weapons: {},
      players: new Set(),
      byVersion: {}
    }
  }

  const weaponStats = {}
  for (const g of guns) {
    weaponStats[g.name] = { name: g.name, family: g.family, buys: 0, kills: 0, wins: 0, matches: 0, byRank: {} }
  }
  const grenades = { smoke: 0, flash: 0, frag: 0 }
  const apmSamples = []
  const decisionTimes = []
  let vehicleEnters = 0
  let vehicleDestroys = 0
  let totalPlants = 0,
    totalDefuses = 0,
    totalDetonations = 0,
    comebackWins = 0,
    leadsLost = 0,
    earlyAdvWins = 0,
    earlyAdvTotal = 0

  const rollupByKey = new Map(rollups.map((r) => [r.key, r]))

  for (const e of evRows) {
    const meta = parseJson(e.meta, {})
    const ms = mapAcc[e.map]
    if (ms) {
      if (e.player_key) ms.players.add(e.player_key)
      if (e.event === 'map_select') ms.selects++
      if (e.event === 'map_reject') ms.rejects++
      if (e.event === 'map_loaded' && e.value > 0 && e.value < 60000) ms.loadMs.push(e.value)
      if (e.event === 'ws_disconnect') ms.disconnects++
      if (['client_error', 'render_error', 'sync_error'].includes(e.event)) ms.errors++
      if (e.event === 'match_abandoned') ms.abandoned++
      if (e.event === 'match_surrendered') ms.surrendered++
      if (e.event === 'fps_sample' && e.value > 0 && e.value <= 360) {
        ms.fpsSum += e.value
        ms.fpsCount++
      }
      if (e.event === 'round_complete') {
        ms.rounds++
        if (meta.sideWon === 'atk') ms.atkWins++
        else if (meta.sideWon === 'def') ms.defWins++
        if (e.value > 0 && e.value < 300) ms.roundSecSum += e.value
        const ver = e.game_version || GAME_VERSION
        if (!ms.byVersion[ver]) ms.byVersion[ver] = { atk: 0, def: 0 }
        if (meta.sideWon === 'atk') ms.byVersion[ver].atk++
        else if (meta.sideWon === 'def') ms.byVersion[ver].def++
      }
    }
    if (e.event === 'bomb_plant') {
      totalPlants++
      if (ms) ms.plants++
    }
    if (e.event === 'bomb_defuse') {
      totalDefuses++
      if (ms) ms.defuses++
    }
    if (e.event === 'bomb_detonate') {
      totalDetonations++
      if (ms) ms.detonations++
    }
    if (e.event === 'weapon_buy') {
      const wName = meta.weapon || (Number.isInteger(e.value) && guns[e.value]?.name) || `Gun #${e.value}`
      if (!weaponStats[wName]) weaponStats[wName] = { name: wName, family: 'Other', buys: 0, kills: 0, wins: 0, matches: 0, byRank: {} }
      weaponStats[wName].buys++
      const rk = rollupByKey.get(e.player_key)?.rankId || 'silver'
      weaponStats[wName].byRank[rk] = (weaponStats[wName].byRank[rk] || 0) + 1
      if (ms) ms.weapons[wName] = (ms.weapons[wName] || 0) + 1
    }
    if (e.event === 'weapon_kill') {
      const wName = meta.weapon || (Number.isInteger(e.value) && guns[e.value]?.name) || ''
      if (wName) {
        if (!weaponStats[wName]) weaponStats[wName] = { name: wName, family: 'Other', buys: 0, kills: 0, wins: 0, matches: 0, byRank: {} }
        weaponStats[wName].kills++
      }
    }
    if (e.event === 'nade_throw') {
      const nt = meta.type || 'frag'
      if (grenades[nt] != null) grenades[nt]++
    }
    if (e.event === 'vehicle_enter') vehicleEnters++
    if (e.event === 'vehicle_destroy') vehicleDestroys++
    if (e.event === 'apm_sample' && e.value > 0 && e.value < 600) apmSamples.push(e.value)
    if (e.event === 'decision_time' && e.value > 0 && e.value < 60000) decisionTimes.push(e.value)
    if (e.event === 'comeback_win') comebackWins++
    if (e.event === 'lead_lost') leadsLost++
  }

  for (const m of matchRows) {
    const ms = mapAcc[m.map]
    if (!ms) continue
    ms.matches++
    if (!m.termination_reason || m.termination_reason === 'completed') ms.completed++
    if (m.termination_reason === 'abandoned') ms.abandoned++
    if (m.termination_reason === 'surrendered') ms.surrendered++
    if (m.winner === -1) ms.draws++
    if (m.comeback) {
      ms.comebacks++
      comebackWins++
    }
    ms.matchSecSum += m.duration_sec || 0
    ms.frags += m.total_frags || 0
    if (!ms.rounds) ms.rounds += m.rounds || 0
    if (!ms.plants && m.plants) ms.plants += m.plants
    if (!ms.defuses && m.defuses) ms.defuses += m.defuses
    if (!ms.detonations && m.detonations) ms.detonations += m.detonations
    const pls = parseJson(m.players_json, [])
    for (const p of pls) {
      if (p.rp) {
        ms.ratingSum += p.rp
        ms.ratingN++
      }
      if (p.key) ms.players.add(p.key)
    }
    if (m.lead_changes != null) {
      earlyAdvTotal++
      if (!m.comeback) earlyAdvWins++
    }
  }

  const totalMapMatches = Math.max(1, Object.values(mapAcc).reduce((s, m) => s + m.matches, 0))
  const totalSelects = Math.max(1, Object.values(mapAcc).reduce((s, m) => s + m.selects, 0))

  const maps = Object.values(mapAcc).map((m) => {
    const decided = m.atkWins + m.defWins
    const atkPct = decided > 0 ? Math.round((m.atkWins / decided) * 100) : 50
    const defPct = 100 - atkPct
    const retainedAfterMap = [...m.players].filter((k) => (rollupByKey.get(k)?.daysSinceLast ?? 99) <= 7).length
    const multiMatchAfterMap = [...m.players].filter((k) => (rollupByKey.get(k)?.matches ?? 0) >= 2).length
    const topStrats = topEntries(m.weapons, 3)
    return {
      map: m.map,
      matches: m.matches,
      sharePct: Math.round((m.matches / totalMapMatches) * 100),
      selectionRate: pct(m.selects, totalSelects),
      rejectionRate: pct(m.rejects, Math.max(1, m.selects + m.rejects)),
      completionRate: pct(m.completed, m.matches),
      abandonmentRate: pct(m.abandoned, Math.max(1, m.matches)),
      surrenderRate: pct(m.surrendered, Math.max(1, m.matches)),
      avgMatchDurationSec: m.matches ? Math.round(m.matchSecSum / m.matches) : 0,
      avgPlayerRating: m.ratingN ? Math.round(m.ratingSum / m.ratingN) : 1000,
      rounds: m.rounds,
      atkWinPct: atkPct,
      defWinPct: defPct,
      firstPlayerAdvantagePct: atkPct,
      secondPlayerAdvantagePct: defPct,
      comebackPct: pct(m.comebacks, Math.max(1, m.matches)),
      drawPct: pct(m.draws, Math.max(1, m.matches)),
      topStrategies: topStrats,
      disconnectRate: pct(m.disconnects, Math.max(1, m.matches)),
      errorRate: pct(m.errors, Math.max(1, m.matches)),
      avgLoadTimeMs: Math.round(average(m.loadMs)),
      retentionAfterMapPct: pct(retainedAfterMap, m.players.size),
      consecutiveParticipationPct: pct(multiMatchAfterMap, m.players.size),
      avgRoundSec: m.rounds > 0 && m.roundSecSum > 0 ? Math.round(m.roundSecSum / m.rounds) : 0,
      plants: m.plants,
      defuses: m.defuses,
      detonations: m.detonations,
      avgFps: m.fpsCount > 0 ? Math.round(m.fpsSum / m.fpsCount) : 0,
      frags: m.frags,
      balanceByVersion: Object.entries(m.byVersion).map(([ver, v]) => ({
        version: ver,
        atkWinPct: pct(v.atk, v.atk + v.def)
      }))
    }
  })

  const weaponArr = Object.values(weaponStats).sort((a, b) => b.buys + b.kills - (a.buys + a.kills))
  const totalWeaponBuys = Math.max(1, weaponArr.reduce((s, w) => s + w.buys, 0))
  const weaponsMeta = weaponArr.map((w) => {
    const share = pct(w.buys, totalWeaponBuys)
    return {
      ...w,
      selectionRate: share,
      killPerBuy: w.buys > 0 ? round2(w.kills / w.buys) : w.kills,
      status: share >= 35 ? 'dominant' : share > 0 && share < 5 ? 'underutilized' : 'balanced'
    }
  })

  const activeWeapons = weaponsMeta.filter((w) => w.buys > 0)
  const hhi = activeWeapons.reduce((s, w) => s + Math.pow(w.selectionRate / 100, 2), 0)
  const strategyDiversityScore = activeWeapons.length ? round1((1 - hhi) * 100) : 0

  const balance = {
    weapons: weaponsMeta,
    grenades,
    objectives: {
      plants: totalPlants,
      defuses: totalDefuses,
      detonations: totalDetonations,
      defuseRate: pct(totalDefuses, Math.max(1, totalDefuses + totalDetonations))
    },
    vehicles: { enters: vehicleEnters, destroys: vehicleDestroys },
    avgApm: average(apmSamples),
    avgDecisionTimeMs: Math.round(average(decisionTimes)),
    advantageToVictoryPct: earlyAdvTotal ? pct(earlyAdvWins, earlyAdvTotal) : 50,
    comebackProbabilityPct: pct(comebackWins, Math.max(1, matchRows.length)),
    leadsLost,
    strategyDiversityScore,
    dominantMechanics: weaponsMeta.filter((w) => w.status === 'dominant').map((w) => w.name),
    underutilizedMechanics: weaponsMeta.filter((w) => w.status === 'underutilized').map((w) => w.name),
    unbalancedMaps: maps.filter((m) => m.rounds >= 5 && Math.abs(m.atkWinPct - 50) >= 12).map((m) => ({
      map: m.map,
      atkWinPct: m.atkWinPct
    }))
  }

  return { maps, balance }
}
