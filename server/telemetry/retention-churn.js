import { rankForRp } from '../../shared/ranking.js'
import { classifyPlayerTraffic, isInteractiveTelemetryEvent } from '../../shared/bot-detect.js'
import {
  CHURN_SIGNALS_CATALOG,
  GAME_VERSION,
  average,
  dayKey,
  median,
  monthKey,
  parseJson,
  pct,
  round1,
  round2,
  topEntries,
  weekKey
} from '../../shared/telemetry-schema.js'

const DAY_MS = 86400 * 1000
const RETENTION_DAYS = [1, 2, 3, 7, 14, 21, 30, 60, 90, 180]
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function computeStreaks(daySet, nowDay) {
  if (!daySet.size) return { current: 0, longest: 0 }
  const sorted = [...daySet].sort()
  let longest = 1
  let run = 1
  for (let i = 1; i < sorted.length; i++) {
    const prev = Date.parse(sorted[i - 1] + 'T00:00:00Z')
    const cur = Date.parse(sorted[i] + 'T00:00:00Z')
    if (cur - prev === DAY_MS) {
      run++
      if (run > longest) longest = run
    } else if (cur > prev) {
      run = 1
    }
  }
  let current = 0
  let probe = Date.parse(nowDay + 'T00:00:00Z')
  if (!daySet.has(nowDay)) probe -= DAY_MS
  while (daySet.has(dayKey(probe))) {
    current++
    probe -= DAY_MS
  }
  return { current, longest }
}

export function buildGuestIdentityResolver({
  profiles = [],
  accounts = [],
  playerMeta = [],
  allSessions = [],
  allEvents = []
} = {}) {
  const accountKeys = new Set()
  for (const a of accounts) {
    if (a?.player_key) accountKeys.add(a.player_key)
  }

  const parent = new Map()
  const find = (x) => {
    if (!parent.has(x)) parent.set(x, x)
    let r = x
    while (parent.get(r) !== r) r = parent.get(r)
    let cur = x
    while (cur !== r) {
      const next = parent.get(cur)
      parent.set(cur, r)
      cur = next
    }
    return r
  }
  const union = (a, b) => {
    if (!a || !b) return
    const ra = find(a)
    const rb = find(b)
    if (ra !== rb) parent.set(rb, ra)
  }

  const profileStats = new Map()
  for (const p of profiles) {
    if (!p?.key || accountKeys.has(p.key)) continue
    find('k:' + p.key)
    profileStats.set(p.key, {
      matches: p.matches || 0,
      lastSeen: p.updated_at || 0,
      firstSeen: p.updated_at || 0
    })
  }
  const touchKeyStat = (key, ts) => {
    if (!key || accountKeys.has(key)) return
    const cur = profileStats.get(key) || { matches: 0, lastSeen: 0, firstSeen: 0 }
    if (ts > 0) {
      cur.lastSeen = Math.max(cur.lastSeen, ts)
      cur.firstSeen = cur.firstSeen ? Math.min(cur.firstSeen, ts) : ts
    }
    profileStats.set(key, cur)
  }

  const linkRow = (key, deviceId, deviceFp, ts = 0) => {
    const cleanKey = key || ''
    if (cleanKey && accountKeys.has(cleanKey)) return
    const kNode = cleanKey ? 'k:' + cleanKey : ''
    const dNode = deviceId ? 'd:' + deviceId : ''
    const fNode = deviceFp ? 'f:' + deviceFp : ''
    if (kNode) {
      find(kNode)
      touchKeyStat(cleanKey, ts)
    }
    if (dNode) find(dNode)
    if (fNode) find(fNode)
    if (kNode && dNode) union(kNode, dNode)
    if (kNode && fNode) union(kNode, fNode)
    if (dNode && fNode) union(dNode, fNode)
  }

  for (const m of playerMeta) {
    linkRow(m.player_key, m.device_id, m.device_fp, Math.max(m.last_played_at || 0, m.first_seen_at || 0))
  }
  for (const s of allSessions) {
    linkRow(s.player_key, s.device_id, s.device_fp, Math.max(s.last_seen_at || 0, s.started_at || 0))
  }
  for (const e of allEvents) {
    linkRow(e.player_key, e.device_id, e.device_fp, e.at || 0)
  }

  const components = new Map()
  for (const node of parent.keys()) {
    const root = find(node)
    let comp = components.get(root)
    if (!comp) {
      comp = { keys: [], deviceIds: [], deviceFps: [] }
      components.set(root, comp)
    }
    if (node.startsWith('k:')) comp.keys.push(node.slice(2))
    else if (node.startsWith('d:')) comp.deviceIds.push(node.slice(2))
    else if (node.startsWith('f:')) comp.deviceFps.push(node.slice(2))
  }

  const guestKeyToCanonical = new Map()
  const tokenToCanonical = new Map()
  const canonicalAliases = new Map()

  for (const comp of components.values()) {
    let canonical = ''
    if (comp.keys.length) {
      comp.keys.sort((a, b) => {
        const sa = profileStats.get(a) || { matches: 0, lastSeen: 0, firstSeen: 0 }
        const sb = profileStats.get(b) || { matches: 0, lastSeen: 0, firstSeen: 0 }
        return (
          sb.matches - sa.matches ||
          sb.lastSeen - sa.lastSeen ||
          (sa.firstSeen || Number.MAX_SAFE_INTEGER) - (sb.firstSeen || Number.MAX_SAFE_INTEGER) ||
          a.localeCompare(b)
        )
      })
      canonical = comp.keys[0]
    } else if (comp.deviceIds.length) {
      comp.deviceIds.sort()
      canonical = 'dev:' + comp.deviceIds[0]
    } else if (comp.deviceFps.length) {
      comp.deviceFps.sort()
      canonical = 'fp:' + comp.deviceFps[0]
    }
    if (!canonical) continue
    for (const k of comp.keys) guestKeyToCanonical.set(k, canonical)
    for (const d of comp.deviceIds) tokenToCanonical.set('d:' + d, canonical)
    for (const f of comp.deviceFps) tokenToCanonical.set('f:' + f, canonical)
    canonicalAliases.set(canonical, {
      canonical,
      keys: comp.keys,
      deviceIds: comp.deviceIds,
      deviceFps: comp.deviceFps
    })
  }

  const canonicalForKey = (playerKey) => {
    if (!playerKey) return ''
    if (accountKeys.has(playerKey)) return playerKey
    return guestKeyToCanonical.get(playerKey) || playerKey
  }

  const canonicalForRow = (row) => {
    if (!row) return ''
    if (row.player_key) {
      if (accountKeys.has(row.player_key)) return row.player_key
      return guestKeyToCanonical.get(row.player_key) || row.player_key
    }
    if (row.device_id) {
      const hit = tokenToCanonical.get('d:' + row.device_id)
      if (hit) return hit
      return 'dev:' + row.device_id
    }
    if (row.device_fp) {
      const hit = tokenToCanonical.get('f:' + row.device_fp)
      if (hit) return hit
      return 'fp:' + row.device_fp
    }
    return row.session_id ? `anon:${row.session_id}` : ''
  }

  const aliasesFor = (key) => {
    if (!key) return { canonical: '', keys: [], deviceIds: [], deviceFps: [] }
    const canonical = canonicalForKey(key)
    const found = canonicalAliases.get(canonical)
    if (found) return found
    return { canonical, keys: [canonical], deviceIds: [], deviceFps: [] }
  }

  return {
    accountKeys,
    canonicalForKey,
    canonicalForRow,
    aliasesFor
  }
}

export function buildPlayerRollups({
  profiles,
  accounts,
  playerMeta,
  allSessions,
  allHistory,
  allEvents,
  transactions,
  subscriptions,
  resolver: suppliedResolver,
  now
}) {
  const resolver =
    suppliedResolver ||
    buildGuestIdentityResolver({ profiles, accounts, playerMeta, allSessions, allEvents })

  const acctByKey = new Map()
  for (const a of accounts) acctByKey.set(a.player_key, a)

  const profilesByKey = new Map()
  for (const p of profiles) {
    const ck = resolver.canonicalForKey(p.key)
    if (!profilesByKey.has(ck)) profilesByKey.set(ck, [])
    profilesByKey.get(ck).push(p)
  }

  const metasByKey = new Map()
  for (const m of playerMeta) {
    const ck = resolver.canonicalForKey(m.player_key)
    if (!metasByKey.has(ck)) metasByKey.set(ck, [])
    metasByKey.get(ck).push(m)
  }

  const sessByKey = new Map()
  for (const s of allSessions) {
    const k = resolver.canonicalForRow(s)
    if (!k) continue
    if (!sessByKey.has(k)) sessByKey.set(k, [])
    sessByKey.get(k).push(s)
  }

  const histByKey = new Map()
  for (const h of allHistory) {
    const ck = resolver.canonicalForKey(h.player_key)
    if (!histByKey.has(ck)) histByKey.set(ck, [])
    histByKey.get(ck).push(h)
  }

  const evByKey = new Map()
  for (const e of allEvents) {
    const k = resolver.canonicalForRow(e)
    if (!k) continue
    if (!evByKey.has(k)) evByKey.set(k, [])
    evByKey.get(k).push(e)
  }

  const txByKey = new Map()
  for (const tx of transactions) {
    if (!tx.player_key) continue
    const ck = resolver.canonicalForKey(tx.player_key)
    if (!txByKey.has(ck)) txByKey.set(ck, [])
    txByKey.get(ck).push(tx)
  }

  const subByKey = new Map()
  for (const sub of subscriptions) {
    if (!sub.player_key) continue
    const ck = resolver.canonicalForKey(sub.player_key)
    if (!subByKey.has(ck)) subByKey.set(ck, [])
    subByKey.get(ck).push(sub)
  }

  const allKeys = new Set()
  for (const p of profiles) allKeys.add(resolver.canonicalForKey(p.key))
  for (const a of accounts) allKeys.add(a.player_key)
  for (const m of playerMeta) allKeys.add(resolver.canonicalForKey(m.player_key))

  const nowDay = dayKey(now)
  const rollups = []

  for (const key of allKeys) {
    const groupProfiles = profilesByKey.get(key) || []
    const profile =
      groupProfiles.find((p) => p.key === key) ||
      [...groupProfiles].sort((a, b) => (b.updated_at || 0) - (a.updated_at || 0))[0] ||
      null
    const account = acctByKey.get(key) || null
    const groupMetas = metasByKey.get(key) || []
    const meta =
      [...groupMetas].sort(
        (a, b) =>
          Math.max(b.last_played_at || 0, b.first_seen_at || 0) -
          Math.max(a.last_played_at || 0, a.first_seen_at || 0)
      )[0] || null
    const sessions = (sessByKey.get(key) || []).sort((a, b) => a.started_at - b.started_at)
    const history = (histByKey.get(key) || []).sort((a, b) => a.at - b.at)
    const events = (evByKey.get(key) || []).sort((a, b) => a.at - b.at)
    const txs = txByKey.get(key) || []
    const subs = subByKey.get(key) || []

    const activeDays = new Set()
    let playtimeSec = 0,
      gameplaySec = 0,
      queueSec = 0,
      menuSec = 0,
      inactiveSec = 0,
      recent7PlaySec = 0,
      prev7PlaySec = 0,
      recent1PlaySec = 0,
      prev1PlaySec = 0
    let fpsSum = 0,
      fpsN = 0,
      minFps = 0,
      latSum = 0,
      latN = 0,
      crashes = 0,
      disconnects = 0,
      jsErrors = 0
    const sessionGaps = []
    let prevEnd = 0
    let weekdaySessions = 0
    let weekendSessions = 0

    for (const s of sessions) {
      activeDays.add(dayKey(s.started_at))
      if (s.last_seen_at) activeDays.add(dayKey(s.last_seen_at))
      const dur = s.duration_sec || 0
      playtimeSec += dur
      gameplaySec += s.gameplay_sec || 0
      queueSec += s.queue_sec || 0
      menuSec += s.menu_sec || 0
      inactiveSec += s.inactive_sec || 0
      if (s.started_at >= now - 7 * DAY_MS) recent7PlaySec += dur
      else if (s.started_at >= now - 14 * DAY_MS) prev7PlaySec += dur
      if (s.started_at >= now - DAY_MS) recent1PlaySec += dur
      else if (s.started_at >= now - 2 * DAY_MS) prev1PlaySec += dur
      if (s.avg_fps > 0) {
        fpsSum += s.avg_fps
        fpsN++
      }
      if (s.min_fps > 0) minFps = minFps ? Math.min(minFps, s.min_fps) : s.min_fps
      if (s.avg_latency_ms > 0) {
        latSum += s.avg_latency_ms
        latN++
      }
      crashes += s.crashes || 0
      disconnects += s.disconnects || 0
      jsErrors += s.js_errors || 0
      if (prevEnd > 0 && s.started_at > prevEnd) {
        sessionGaps.push((s.started_at - prevEnd) / 1000)
      }
      prevEnd = Math.max(s.last_seen_at || s.started_at, s.started_at + dur * 1000)
      const dow = new Date(s.started_at).getUTCDay()
      if (dow === 0 || dow === 6) weekendSessions++
      else weekdaySessions++
    }

    for (const h of history) activeDays.add(dayKey(h.at))

    const earliestMetaSeen = Math.min(...groupMetas.map((m) => m.first_seen_at).filter((t) => t > 0))
    const earliestMetaPlayed = Math.min(...groupMetas.map((m) => m.first_played_at).filter((t) => t > 0))
    const earliestMetaCompleted = Math.min(
      ...groupMetas.map((m) => m.first_completed_match_at).filter((t) => t > 0)
    )
    const latestMetaPlayed = Math.max(0, ...groupMetas.map((m) => m.last_played_at || 0))
    const latestMetaLogin = Math.max(0, ...groupMetas.map((m) => m.last_login_at || 0))
    const earliestProfileUpdated = Math.min(...groupProfiles.map((p) => p.updated_at).filter((t) => t > 0))
    const latestProfileUpdated = Math.max(0, ...groupProfiles.map((p) => p.updated_at || 0))

    const createdAt =
      Math.min(
        ...[
          account?.created_at,
          Number.isFinite(earliestMetaSeen) ? earliestMetaSeen : 0,
          sessions[0]?.started_at,
          history[0]?.at,
          Number.isFinite(earliestProfileUpdated) ? earliestProfileUpdated : 0
        ].filter((t) => Number.isFinite(t) && t > 0)
      ) || now

    const firstPlayedAt =
      (Number.isFinite(earliestMetaPlayed) ? earliestMetaPlayed : 0) ||
      history[0]?.at ||
      events.find((e) => e.event === 'match_start')?.at ||
      0

    const firstCompletedAt =
      (Number.isFinite(earliestMetaCompleted) ? earliestMetaCompleted : 0) ||
      history[0]?.at ||
      events.find((e) => e.event === 'match_complete')?.at ||
      0

    const lastSeenAt = Math.max(
      account?.last_login_at || 0,
      latestMetaPlayed,
      latestMetaLogin,
      sessions.at(-1)?.last_seen_at || 0,
      history.at(-1)?.at || 0,
      latestProfileUpdated
    )

    const daysSinceLast = lastSeenAt ? Math.max(0, Math.floor((now - lastSeenAt) / DAY_MS)) : 999
    const accountAgeDays = Math.max(0, Math.floor((now - createdAt) / DAY_MS))

    const mergedMatches = groupProfiles.reduce((s, p) => s + (p.matches || 0), 0)
    const mergedWins = groupProfiles.reduce((s, p) => s + (p.wins || 0), 0)
    const mergedLosses = groupProfiles.reduce((s, p) => s + (p.losses || 0), 0)
    const mergedDraws = groupProfiles.reduce((s, p) => s + (p.draws || 0), 0)
    const mergedFrags = groupProfiles.reduce((s, p) => s + (p.frags || 0), 0)
    const mergedDeaths = groupProfiles.reduce((s, p) => s + (p.deaths || 0), 0)
    const totalMatches = Math.max(
      mergedMatches,
      history.length,
      sessions.reduce((s, r) => s + (r.matches_played || 0), 0)
    )
    const activated = totalMatches > 0 || !!firstCompletedAt
    const succeededTxs = txs.filter((t) => t.status === 'succeeded' && t.gross_cents > 0)
    const refundedTxs = txs.filter((t) => t.status === 'refunded' || t.tx_type === 'refund')
    const lifetimeSpendCents = succeededTxs.reduce((s, t) => s + (t.net_cents || t.gross_cents || 0), 0)
    const activeSub = subs.find((s) => s.status === 'active') || null
    const cancelledSub = subs.find((s) => s.status === 'cancelled') || null
    const expiredSub = subs.find((s) => s.status === 'expired') || null
    const failedRenewalSub = subs.find((s) => (s.failed_renewals || 0) > 0) || null
    const isPremium = !!(
      groupProfiles.some((p) => p.is_premium) ||
      activeSub ||
      meta?.tier_status === 'premium' ||
      lifetimeSpendCents > 0
    )
    const isFormerPremium =
      !activeSub && (!!cancelledSub || !!expiredSub || meta?.tier_status === 'former_premium')

    // Loss streaks, demotions, opponent difficulty from history
    let curLossStreak = 0
    let curWinStreak = 0
    let maxLossStreak = 0
    let maxWinStreak = 0
    let demotions = 0
    let promotions = 0
    let lossesVsLower = 0
    let matchesVsStronger = 0
    let netDeltaRecent = 0

    for (let i = 0; i < history.length; i++) {
      const h = history[i]
      if (h.won === 1) {
        curWinStreak++
        curLossStreak = 0
        if (curWinStreak > maxWinStreak) maxWinStreak = curWinStreak
      } else if (h.won === 0) {
        curLossStreak++
        curWinStreak = 0
        if (curLossStreak > maxLossStreak) maxLossStreak = curLossStreak
        if (h.opp_rp < h.rp_before - 50) lossesVsLower++
      }
      if (h.opp_rp > h.rp_before + 100) matchesVsStronger++
      if (rankForRp(h.rp_after).id !== rankForRp(h.rp_before).id) {
        if (h.rp_after > h.rp_before) promotions++
        else demotions++
      }
      if (i >= Math.max(0, history.length - 10)) netDeltaRecent += h.delta || 0
    }

    const last10 = history.slice(-10)
    const winsInLast10 = last10.filter((h) => h.won === 1).length
    const abandons = events.filter((e) => e.event === 'match_abandoned').length
    const surrenders = events.filter((e) => e.event === 'match_surrendered').length
    const queueCancels = events.filter((e) => e.event === 'queue_cancel').length
    const queueWaits = events
      .filter((e) => (e.event === 'match_found' || e.event === 'queue_matched') && e.value > 0)
      .map((e) => e.value)
    const maxQueueWait = queueWaits.length ? Math.max(...queueWaits) : 0
    const techErrors =
      jsErrors +
      events.filter((e) => ['client_error', 'js_exception', 'render_error', 'asset_error', 'ws_error'].includes(e.event))
        .length
    const avgLat = latN ? latSum / latN : 0
    const streaks = computeStreaks(activeDays, nowDay)

    // Evaluate all 33 churn signals
    const signals = []
    const addSig = (id, cond) => {
      if (cond) signals.push(id)
    }
    addSig('loss_streak_5', curLossStreak >= 5)
    addSig('loss_streak_10', curLossStreak >= 10)
    addSig('rating_drop', netDeltaRecent <= -120 || (profile && profile.peak_rp - profile.rp >= 180))
    addSig('multi_demotions', demotions >= 2)
    addSig('zero_wins_last10', last10.length >= 10 && winsInLast10 === 0)
    addSig('losing_lower_ranked', lossesVsLower >= 3)
    addSig('matching_stronger', matchesVsStronger >= 4)
    addSig('declining_daily_playtime', prev1PlaySec >= 300 && recent1PlaySec < prev1PlaySec * 0.5)
    addSig('declining_weekly_playtime', prev7PlaySec >= 600 && recent7PlaySec < prev7PlaySec * 0.5)
    const recent7Sess = sessions.filter((s) => s.started_at >= now - 7 * DAY_MS)
    const prev7Sess = sessions.filter((s) => s.started_at >= now - 14 * DAY_MS && s.started_at < now - 7 * DAY_MS)
    addSig('declining_session_freq', prev7Sess.length >= 3 && recent7Sess.length <= Math.floor(prev7Sess.length * 0.5))
    const recentMps = recent7Sess.length ? average(recent7Sess.map((s) => s.matches_played || 0)) : 0
    const prevMps = prev7Sess.length ? average(prev7Sess.map((s) => s.matches_played || 0)) : 0
    addSig('declining_matches_per_sess', prevMps >= 2 && recentMps < prevMps * 0.5)
    const recentDur = recent7Sess.length ? average(recent7Sess.map((s) => s.duration_sec || 0)) : 0
    const prevDur = prev7Sess.length ? average(prev7Sess.map((s) => s.duration_sec || 0)) : 0
    addSig('declining_session_dur', prevDur >= 300 && recentDur < prevDur * 0.55)
    addSig(
      'increasing_session_gap',
      sessionGaps.length >= 3 && sessionGaps.at(-1) > average(sessionGaps.slice(0, -1)) * 2
    )
    addSig('repeated_abandonment', abandons >= 2)
    addSig('increasing_surrenders', surrenders >= 2)
    addSig('repeated_queue_cancel', queueCancels >= 3)
    addSig('excessive_queue_wait', maxQueueWait >= 45)
    addSig(
      'repeated_same_opponents',
      events.some((e) => e.event === 'suspicious_action' && parseJson(e.meta, {}).reason === 'repeated_opponent')
    )
    addSig('repeated_tech_errors', techErrors >= 3)
    addSig('frequent_disconnects', disconnects >= 3)
    addSig('frequent_crashes', crashes >= 2)
    addSig('high_latency', avgLat >= 140)
    addSig('incomplete_tutorial', meta?.tutorial_status === 'started' || meta?.tutorial_status === 'abandoned')
    addSig('never_first_match', accountAgeDays >= 1 && !activated)
    const lastEv = events.at(-1)
    const lastHist = history.at(-1)
    addSig(
      'leave_after_loss',
      !!lastHist && lastHist.won === 0 && daysSinceLast >= 2 && lastSeenAt - lastHist.at < 180000
    )
    addSig(
      'leave_after_demotion',
      events.some((e) => e.event === 'rank_demoted' && lastSeenAt - e.at < 180000) && daysSinceLast >= 2
    )
    addSig(
      'leave_after_update',
      !!sessions.at(-1)?.game_version &&
        sessions.at(-1).game_version !== GAME_VERSION &&
        daysSinceLast >= 3
    )
    addSig('sub_cancelled', !!cancelledSub)
    addSig('sub_expired', !!expiredSub)
    addSig('sub_renewal_failed', !!failedRenewalSub)
    addSig(
      'declining_premium_usage',
      isPremium &&
        events.filter((e) => e.event === 'premium_feature_used' && e.at >= now - 7 * DAY_MS).length === 0 &&
        events.filter((e) => e.event === 'premium_feature_used' && e.at < now - 7 * DAY_MS).length > 0
    )
    addSig('stalled_progression', totalMatches >= 5 && daysSinceLast >= 7 && netDeltaRecent <= 0)
    addSig('core_inactive', totalMatches >= 20 && daysSinceLast >= 7)

    const sigWeightMap = new Map(CHURN_SIGNALS_CATALOG.map((c) => [c.id, c.weight]))
    const riskScore = Math.min(
      100,
      signals.reduce((sum, id) => sum + (sigWeightMap.get(id) || 10), 0) +
        (daysSinceLast >= 14 ? 25 : daysSinceLast >= 7 ? 12 : 0)
    )

    // Primary lifecycle / volume segment
    let volumeSegment = 'registered_never_played'
    if (totalMatches >= 200) volumeSegment = 'power'
    else if (totalMatches >= 50) volumeSegment = 'core'
    else if (totalMatches >= 20) volumeSegment = 'engaged'
    else if (totalMatches >= 5) volumeSegment = 'casual'
    else if (totalMatches >= 1) volumeSegment = 'trial'

    const isChurned = daysSinceLast >= 14
    const isDormant = daysSinceLast >= 7 && daysSinceLast < 14
    const isAtRisk = !isChurned && riskScore >= 30
    const isReactivated =
      daysSinceLast <= 7 && sessionGaps.some((g) => g >= 14 * 86400) && sessions.length >= 2
    const isLoyal = activeDays.size >= 7 && daysSinceLast <= 7
    const isDaily = streaks.current >= 3 || activeDays.size >= Math.max(5, Math.floor(accountAgeDays * 0.6))
    const isWeekly = !isDaily && activeDays.size >= 2 && daysSinceLast <= 7
    const isWeekend = weekendSessions > weekdaySessions && sessions.length >= 2
    const isNewlyActivated = activated && now - (firstCompletedAt || createdAt) <= 7 * DAY_MS
    const isReturning = activeDays.size >= 2 && daysSinceLast <= 7 && !isNewlyActivated
    const compMatches = history.filter((h) => h.mode === 'competitive').length
    const focusSegment = compMatches >= Math.max(1, totalMatches * 0.5) ? 'competitive' : 'casual'

    const latestSess = sessions.at(-1)
    const rp = profile?.rp ?? 1000
    const rank = rankForRp(rp)
    const peakRp = Math.max(rp, ...groupProfiles.map((p) => p.peak_rp ?? p.rp ?? rp))
    const accountType = !account ? 'guest' : account.clerk_user_id ? 'clerk' : 'local'
    const emailVerified = Boolean(account?.email_verified)
    const acctStatus = meta?.account_status || 'active'
    let accountState = 'guest_browsing'
    if (acctStatus !== 'active') accountState = 'moderated'
    else if (!account) accountState = totalMatches >= 1 ? 'guest_playing' : 'guest_browsing'
    else if (!emailVerified) accountState = 'registered_unverified'
    else if (isChurned) accountState = 'churned'
    else if (isDormant) accountState = 'dormant'
    else if (compMatches >= 1) accountState = 'ranked_competitor'
    else if (totalMatches >= 1) accountState = 'verified_active'
    else accountState = 'verified_idle'

    const resolvedOs = meta?.os || latestSess?.os || 'Unknown'
    const resolvedBrowser = meta?.browser || latestSess?.browser || 'Unknown'
    const resolvedDevice = meta?.device || latestSess?.device || 'desktop'
    const resolvedCountry = meta?.country || latestSess?.country || 'Unknown'
    const resolvedTimezone = meta?.timezone || latestSess?.timezone || 'UTC'
    const resolvedLanguage = meta?.language || latestSess?.language || 'en'
    const latestScreen = latestSess?.screen || ''
    const userAgent =
      groupMetas.map((m) => m.user_agent).find(Boolean) ||
      sessions.map((s) => s.user_agent).find(Boolean) ||
      ''
    const asnOrg =
      groupMetas.map((m) => m.asn_org).find(Boolean) ||
      sessions.map((s) => s.asn_org).find(Boolean) ||
      ''
    const cfScores = [
      ...groupMetas.map((m) => m.cf_bot_score || 0),
      ...sessions.map((s) => s.cf_bot_score || 0)
    ].filter((v) => v > 0)
    const cfBotScore = cfScores.length ? Math.min(...cfScores) : 0
    const cfVerifiedBot =
      groupMetas.some((m) => m.cf_verified_bot) || sessions.some((s) => s.cf_verified_bot)
    const webdriver =
      groupMetas.some((m) => m.bot_webdriver) || sessions.some((s) => s.bot_webdriver)
    const headless =
      groupMetas.some((m) => m.bot_headless) || sessions.some((s) => s.bot_headless)
    const noLanguages =
      groupMetas.some((m) => m.bot_no_langs) || sessions.some((s) => s.bot_no_langs)
    const humanInput =
      groupMetas.some((m) => m.human_input) || sessions.some((s) => s.human_input)
    const botChecked =
      groupMetas.some((m) => m.bot_checked) || sessions.some((s) => s.bot_checked)
    const interactiveEventsCount = events.filter((e) => isInteractiveTelemetryEvent(e.event)).length
    const automationFlags = events.filter(
      (e) => e.event === 'suspicious_action' && parseJson(e.meta, {}).reason === 'automation'
    ).length

    const botVerdict = classifyPlayerTraffic({
      key,
      name: account?.username || profile?.name || latestSess?.player_name || 'Guest',
      hasAccount: !!account,
      accountType,
      matches: totalMatches,
      playtimeSec,
      gameplaySec,
      queueSec,
      sessionsCount: sessions.length,
      avgFps: fpsN ? Math.round(fpsSum / fpsN) : 0,
      browser: resolvedBrowser,
      os: resolvedOs,
      device: resolvedDevice,
      screen: latestScreen,
      country: resolvedCountry,
      timezone: resolvedTimezone,
      language: resolvedLanguage,
      userAgent,
      asnOrg,
      cfVerifiedBot,
      cfBotScore,
      webdriver,
      headless,
      noLanguages,
      humanInput,
      botChecked,
      interactiveEventsCount,
      totalEventsCount: events.length,
      automationFlags
    })

    rollups.push({
      key,
      name: account?.username || profile?.name || latestSess?.player_name || 'Guest',
      hasAccount: !!account,
      accountType,
      authProvider: accountType,
      emailVerified,
      verifiedAt: account?.verified_at || 0,
      accountState,
      isBot: botVerdict.isBot,
      botStatus: botVerdict.botStatus,
      botLabel: botVerdict.botLabel,
      botScore: botVerdict.botScore,
      botReasons: botVerdict.botReasons,
      botSummary: botVerdict.botSummary,
      userAgent,
      asnOrg,
      compMatches,
      accountCreatedAt: account?.created_at || createdAt,
      createdAt,
      accountAgeDays,
      firstLoginAt: meta?.first_login_at || account?.created_at || sessions[0]?.started_at || 0,
      firstPlayedAt,
      firstCompletedAt,
      lastLoginAt: account?.last_login_at || meta?.last_login_at || latestSess?.started_at || 0,
      lastPlayedAt: meta?.last_played_at || history.at(-1)?.at || latestSess?.last_seen_at || 0,
      lastSeenAt,
      daysSinceLast,
      country: resolvedCountry,
      region: meta?.region || latestSess?.region || 'Unknown',
      timezone: resolvedTimezone,
      language: resolvedLanguage,
      device: resolvedDevice,
      os: resolvedOs,
      browser: resolvedBrowser,
      gameVersion: meta?.game_version || latestSess?.game_version || GAME_VERSION,
      accountStatus: meta?.account_status || 'active',
      isPremium,
      isFormerPremium,
      tierStatus: isPremium ? 'premium' : isFormerPremium ? 'former_premium' : 'free',
      rp,
      peakRp,
      rankId: rank.id,
      rankLabel: rank.label,
      rankColor: rank.color,
      matches: totalMatches,
      wins: mergedWins,
      losses: mergedLosses,
      draws: mergedDraws,
      frags: mergedFrags,
      deaths: mergedDeaths,
      playtimeSec,
      gameplaySec,
      queueSec,
      menuSec,
      inactiveSec,
      sessionsCount: sessions.length,
      activeDays,
      activeDaysCount: activeDays.size,
      streaks,
      avgFps: fpsN ? Math.round(fpsSum / fpsN) : 0,
      minFps: minFps ? Math.round(minFps) : 0,
      avgLatencyMs: avgLat ? Math.round(avgLat) : 0,
      lifetimeSpendCents,
      refundsCount: refundedTxs.length,
      firstPurchaseAt: succeededTxs[0]?.at || 0,
      activated,
      volumeSegment,
      focusSegment,
      isChurned,
      isDormant,
      isAtRisk,
      isReactivated,
      isLoyal,
      isDaily,
      isWeekly,
      isWeekend,
      isNewlyActivated,
      isReturning,
      curWinStreak,
      maxWinStreak,
      curLossStreak,
      maxLossStreak,
      promotions,
      demotions,
      signals,
      riskScore,
      firstMatchWon: history[0] ? history[0].won === 1 : null,
      lastAction: lastEv?.event || 'session_end',
      lastMatchResult: lastHist ? (lastHist.won === 1 ? 'win' : lastHist.won === 2 ? 'draw' : 'loss') : 'none',
      lastMode: latestSess?.last_mode || lastHist?.mode || 'arena',
      lastMap: latestSess?.last_map || 'drydock',
      firstPromoAt: events.find((e) => e.event === 'rank_promoted')?.at || 0,
      firstDemoAt: events.find((e) => e.event === 'rank_demoted')?.at || 0,
      reactivatedAt: isReactivated ? latestSess?.started_at || 0 : 0,
      lifespanDays: lastSeenAt && createdAt ? Math.max(0, Math.round((lastSeenAt - createdAt) / DAY_MS)) : 0,
      avgReactivationDays:
        sessionGaps.filter((g) => g >= 14 * 86400).length > 0
          ? round1(average(sessionGaps.filter((g) => g >= 14 * 86400)) / 86400)
          : 0
    })
  }

  return rollups
}

export function computeGlobalMetrics({ rollups, allSessions, allEvents, resolver, since, now }) {
  const registeredUsers = rollups.filter((r) => r.hasAccount).length || rollups.length
  const totalProfiles = rollups.length
  const activatedPlayers = rollups.filter((r) => r.activated).length
  const premiumPlayers = rollups.filter((r) => r.isPremium).length
  const freePlayers = Math.max(0, totalProfiles - premiumPlayers)

  const uniqueInWindow = (start, end = now + 1) => {
    const set = new Set()
    for (const s of allSessions) {
      if (s.last_seen_at >= start && s.last_seen_at < end) {
        const ck = resolver ? resolver.canonicalForRow(s) : s.player_key || s.session_id
        if (ck) set.add(ck)
      }
    }
    for (const r of rollups) {
      if (r.lastSeenAt >= start && r.lastSeenAt < end) set.add(r.key)
    }
    return set
  }

  const dauSet = uniqueInWindow(now - DAY_MS)
  const prevDauSet = uniqueInWindow(now - 2 * DAY_MS, now - DAY_MS)
  const wauSet = uniqueInWindow(now - 7 * DAY_MS)
  const prevWauSet = uniqueInWindow(now - 14 * DAY_MS, now - 7 * DAY_MS)
  const mauSet = uniqueInWindow(now - 30 * DAY_MS)
  const prevMauSet = uniqueInWindow(now - 60 * DAY_MS, now - 30 * DAY_MS)

  const dau = dauSet.size
  const wau = wauSet.size
  const mau = mauSet.size

  const dailyNewRegistrations = rollups.filter((r) => r.createdAt >= now - DAY_MS).length
  const dailyNewActivated = rollups.filter((r) => r.firstCompletedAt >= now - DAY_MS).length
  const dailyReturning = rollups.filter(
    (r) => r.lastSeenAt >= now - DAY_MS && r.createdAt < now - DAY_MS && !r.isReactivated
  ).length
  const dailyReactivated = rollups.filter((r) => r.isReactivated && r.lastSeenAt >= now - DAY_MS).length
  const dailyLost = rollups.filter((r) => r.daysSinceLast === 14).length

  const growthRate = (cur, prev) => (prev > 0 ? round1(((cur - prev) / prev) * 100) : cur > 0 ? 100 : 0)

  const byCountry = {}
  const byDevice = {}
  const byVersion = {}
  for (const r of rollups) {
    if (since === 0 || r.lastSeenAt >= since) {
      byCountry[r.country] = (byCountry[r.country] || 0) + 1
      byDevice[r.device] = (byDevice[r.device] || 0) + 1
      byVersion[r.gameVersion] = (byVersion[r.gameVersion] || 0) + 1
    }
  }

  return {
    totalRegisteredUsers: registeredUsers,
    totalProfiles,
    totalActivatedPlayers: activatedPlayers,
    totalFreePlayers: freePlayers,
    totalPremiumPlayers: premiumPlayers,
    dau,
    wau,
    mau,
    dailyNewRegistrations,
    dailyNewActivated,
    dailyReturning,
    dailyReactivated,
    dailyLost,
    dauMauRatio: pct(dau, mau),
    dauWauRatio: pct(dau, wau),
    wauMauRatio: pct(wau, mau),
    dailyGrowthRate: growthRate(dau, prevDauSet.size),
    weeklyGrowthRate: growthRate(wau, prevWauSet.size),
    monthlyGrowthRate: growthRate(mau, prevMauSet.size),
    registeredToActivatedRate: pct(activatedPlayers, Math.max(1, totalProfiles)),
    avgAccountAgeDays: average(rollups.map((r) => r.accountAgeDays)),
    activeByCountry: topEntries(byCountry, 12),
    activeByDevice: topEntries(byDevice, 5),
    activeByVersion: topEntries(byVersion, 8),
    eventsInRange: allEvents.filter((e) => e.at >= since).length
  }
}

export function computePlaytimeAnalytics({ sessRows, allSessions, rollups, allHistory, resolver, now }) {
  const durations = sessRows.map((s) => s.duration_sec || 0)
  const lifetimePlaytimeSec = allSessions.reduce((s, r) => s + (r.duration_sec || 0), 0)
  const lifetimeGameplaySec = allSessions.reduce((s, r) => s + (r.gameplay_sec || 0), 0)
  const lifetimeQueueSec = allSessions.reduce((s, r) => s + (r.queue_sec || 0), 0)
  const lifetimeMenuSec = allSessions.reduce((s, r) => s + (r.menu_sec || 0), 0)
  const lifetimeInactiveSec = allSessions.reduce((s, r) => s + (r.inactive_sec || 0), 0)

  const spanDays = Math.max(
    1,
    allSessions.length
      ? Math.ceil((now - Math.min(...allSessions.map((s) => s.started_at))) / DAY_MS)
      : 1
  )

  const hourBuckets = Array.from({ length: 24 }, (_, h) => ({ hour: h, label: `${String(h).padStart(2, '0')}:00`, sessions: 0, playtimeSec: 0 }))
  const dayBuckets = WEEKDAYS.map((label, idx) => ({ day: idx, label, sessions: 0, playtimeSec: 0 }))
  let weekdayCount = 0
  let weekendCount = 0
  let sessionsWithoutMatch = 0
  let totalSessionMatches = 0
  const endReasons = {}
  const pageTimes = {}

  for (const s of sessRows) {
    const d = new Date(s.started_at)
    const hr = d.getUTCHours()
    const dow = d.getUTCDay()
    hourBuckets[hr].sessions++
    hourBuckets[hr].playtimeSec += s.duration_sec || 0
    dayBuckets[dow].sessions++
    dayBuckets[dow].playtimeSec += s.duration_sec || 0
    if (dow === 0 || dow === 6) weekendCount++
    else weekdayCount++
    if (!s.matches_played && !s.reached_match_start) sessionsWithoutMatch++
    totalSessionMatches += s.matches_played || 0
    const reason = s.end_reason || 'pagehide'
    endReasons[reason] = (endReasons[reason] || 0) + 1
    const pages = parseJson(s.pages_json, {})
    for (const [pg, sec] of Object.entries(pages)) {
      pageTimes[pg] = (pageTimes[pg] || 0) + (Number(sec) || 0)
    }
  }

  // Avg time between sessions & matches
  const sessGaps = []
  const byPlayer = new Map()
  for (const s of allSessions) {
    const k = resolver ? resolver.canonicalForRow(s) : s.player_key || s.session_id
    if (!byPlayer.has(k)) byPlayer.set(k, [])
    byPlayer.get(k).push(s)
  }
  for (const list of byPlayer.values()) {
    list.sort((a, b) => a.started_at - b.started_at)
    for (let i = 1; i < list.length; i++) {
      const gap = (list[i].started_at - (list[i - 1].last_seen_at || list[i - 1].started_at)) / 1000
      if (gap > 0 && gap < 60 * 86400) sessGaps.push(gap)
    }
  }

  const matchGaps = []
  const histByPlayer = new Map()
  for (const h of allHistory) {
    if (!histByPlayer.has(h.player_key)) histByPlayer.set(h.player_key, [])
    histByPlayer.get(h.player_key).push(h)
  }
  for (const list of histByPlayer.values()) {
    list.sort((a, b) => a.at - b.at)
    for (let i = 1; i < list.length; i++) {
      const gap = (list[i].at - list[i - 1].at) / 1000
      if (gap > 0 && gap < 30 * 86400) matchGaps.push(gap)
    }
  }

  const activeDayPcts = rollups.map((r) => pct(r.activeDaysCount, Math.max(1, r.accountAgeDays + 1)))
  const recent7Sec = allSessions
    .filter((s) => s.started_at >= now - 7 * DAY_MS)
    .reduce((sum, s) => sum + (s.duration_sec || 0), 0)
  const histWeeklyAvg = lifetimePlaytimeSec / Math.max(1, spanDays / 7)
  const trendPct = histWeeklyAvg > 0 ? round1(((recent7Sec - histWeeklyAvg) / histWeeklyAvg) * 100) : 0

  const topHours = [...hourBuckets].sort((a, b) => b.sessions - a.sessions).slice(0, 4)
  const topDays = [...dayBuckets].sort((a, b) => b.sessions - a.sessions).slice(0, 3)

  return {
    lifetimePlaytimeSec,
    lifetimeGameplaySec,
    lifetimeQueueSec,
    lifetimeMenuSec,
    lifetimeInactiveSec,
    totalSessions: sessRows.length,
    avgSessionDurationSec: average(durations),
    medianSessionDurationSec: median(durations),
    longestSessionSec: durations.length ? Math.max(...durations) : 0,
    shortestSessionSec: durations.length ? Math.min(...durations) : 0,
    sessionsPerDay: round2(allSessions.length / spanDays),
    sessionsPerWeek: round2((allSessions.length / spanDays) * 7),
    sessionsPerMonth: round2((allSessions.length / spanDays) * 30),
    avgDailyPlaytimeSec: Math.round(lifetimePlaytimeSec / spanDays),
    avgWeeklyPlaytimeSec: Math.round((lifetimePlaytimeSec / spanDays) * 7),
    avgMonthlyPlaytimeSec: Math.round((lifetimePlaytimeSec / spanDays) * 30),
    totalActiveDays: new Set(allSessions.map((s) => dayKey(s.started_at))).size,
    avgPctDaysActiveSinceReg: average(activeDayPcts),
    avgCurrentStreakDays: average(rollups.map((r) => r.streaks.current)),
    longestStreakDays: rollups.length ? Math.max(...rollups.map((r) => r.streaks.longest)) : 0,
    avgTimeBetweenSessionsSec: Math.round(average(sessGaps)),
    avgTimeBetweenMatchesSec: Math.round(average(matchGaps)),
    preferredHours: topHours,
    preferredDays: topDays,
    hourlyDistribution: hourBuckets,
    dailyDistribution: dayBuckets,
    weekdayVsWeekend: {
      weekdaySessions: weekdayCount,
      weekendSessions: weekendCount,
      weekdayPct: pct(weekdayCount, weekdayCount + weekendCount),
      weekendPct: pct(weekendCount, weekdayCount + weekendCount)
    },
    matchesPerSession: sessRows.length ? round2(totalSessionMatches / sessRows.length) : 0,
    sessionsWithoutMatch,
    sessionsWithoutMatchPct: pct(sessionsWithoutMatch, sessRows.length),
    timePerPage: topEntries(pageTimes, 12),
    sessionEndReasons: topEntries(endReasons, 8),
    playtimeTrendPct: trendPct,
    recentVsHistorical: {
      recent7DaysSec: recent7Sec,
      historicalWeeklyAvgSec: Math.round(histWeeklyAvg),
      deltaPct: trendPct
    },
    recentSessions: sessRows.slice(0, 25).map((s) => ({
      sessionId: s.session_id.slice(0, 12),
      playerName: s.player_name || 'Anonymous',
      startedAt: s.started_at,
      endedAt: s.last_seen_at,
      durationSec: s.duration_sec,
      endReason: s.end_reason || 'pagehide',
      matches: s.matches_played || 0
    }))
  }
}

export function computeRetentionAnalytics({ rollups, now }) {
  const dayRetention = (list, anchorFn, nDays, rolling = false) => {
    let eligible = 0
    let retained = 0
    for (const r of list) {
      const anchor = anchorFn(r)
      if (!anchor || now - anchor < nDays * DAY_MS) continue
      eligible++
      const targetDay = dayKey(anchor + nDays * DAY_MS)
      if (rolling) {
        const cutoff = anchor + nDays * DAY_MS
        if (r.lastSeenAt >= cutoff) retained++
      } else if (r.activeDays.has(targetDay)) {
        retained++
      }
    }
    return { day: nDays, eligible, retained, rate: pct(retained, eligible) }
  }

  const curve = RETENTION_DAYS.map((d) => dayRetention(rollups, (r) => r.createdAt, d, false))
  const rolling = RETENTION_DAYS.map((d) => dayRetention(rollups, (r) => r.createdAt, d, true))
  const firstMatchCurve = [1, 7, 14, 30].map((d) =>
    dayRetention(
      rollups.filter((r) => r.firstCompletedAt > 0),
      (r) => r.firstCompletedAt,
      d,
      true
    )
  )

  // Weekly & Monthly retention
  const weeklyRet = dayRetention(rollups, (r) => r.createdAt, 7, true)
  const monthlyRet = dayRetention(rollups, (r) => r.createdAt, 30, true)

  // Cohorts by registration week & activation week
  const buildCohorts = (list, anchorFn) => {
    const map = new Map()
    for (const r of list) {
      const a = anchorFn(r)
      if (!a) continue
      const wk = weekKey(a)
      if (!map.has(wk)) map.set(wk, [])
      map.get(wk).push(r)
    }
    return [...map.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .slice(0, 8)
      .map(([cohort, members]) => ({
        cohort,
        size: members.length,
        d1: dayRetention(members, anchorFn, 1, true).rate,
        d7: dayRetention(members, anchorFn, 7, true).rate,
        d14: dayRetention(members, anchorFn, 14, true).rate,
        d30: dayRetention(members, anchorFn, 30, true).rate
      }))
  }

  const sliceRetention = (groupFn) => {
    const groups = new Map()
    for (const r of rollups) {
      const k = groupFn(r) || 'Unknown'
      if (!groups.has(k)) groups.set(k, [])
      groups.get(k).push(r)
    }
    return [...groups.entries()]
      .map(([label, members]) => ({
        label,
        players: members.length,
        d1: dayRetention(members, (x) => x.createdAt, 1, true).rate,
        d7: dayRetention(members, (x) => x.createdAt, 7, true).rate,
        d30: dayRetention(members, (x) => x.createdAt, 30, true).rate
      }))
      .sort((a, b) => b.players - a.players)
      .slice(0, 10)
  }

  const matchBucket = (m) =>
    m === 0 ? '0 matches' : m <= 4 ? '1–4' : m <= 19 ? '5–19' : m <= 49 ? '20–49' : '50+'
  const playBucket = (sec) =>
    sec < 300 ? '<5m' : sec < 1800 ? '5–30m' : sec < 7200 ? '30m–2h' : '2h+'

  return {
    days: Object.fromEntries(curve.map((c) => [`d${c.day}`, c])),
    curve,
    rolling,
    weeklyRetention: weeklyRet.rate,
    monthlyRetention: monthlyRet.rate,
    registrationBased: curve,
    firstMatchBased: firstMatchCurve,
    registrationCohorts: buildCohorts(rollups, (r) => r.createdAt),
    activationCohorts: buildCohorts(
      rollups.filter((r) => r.firstCompletedAt > 0),
      (r) => r.firstCompletedAt
    ),
    byCountry: sliceRetention((r) => r.country),
    byDevice: sliceRetention((r) => r.device),
    byVersion: sliceRetention((r) => r.gameVersion),
    byRank: sliceRetention((r) => r.rankId),
    byMode: sliceRetention((r) => r.lastMode),
    byMatchesPlayed: sliceRetention((r) => matchBucket(r.matches)),
    byCumulativePlaytime: sliceRetention((r) => playBucket(r.playtimeSec)),
    freeRetention: dayRetention(rollups.filter((r) => !r.isPremium), (r) => r.createdAt, 7, true).rate,
    premiumRetention: dayRetention(rollups.filter((r) => r.isPremium), (r) => r.createdAt, 7, true).rate,
    afterFirstWin: dayRetention(
      rollups.filter((r) => r.firstMatchWon === true),
      (r) => r.firstCompletedAt || r.createdAt,
      7,
      true
    ).rate,
    afterFirstLoss: dayRetention(
      rollups.filter((r) => r.firstMatchWon === false),
      (r) => r.firstCompletedAt || r.createdAt,
      7,
      true
    ).rate,
    afterFirstPurchase: dayRetention(
      rollups.filter((r) => r.firstPurchaseAt > 0),
      (r) => r.firstPurchaseAt,
      7,
      true
    ).rate,
    afterPromotion: dayRetention(
      rollups.filter((r) => r.firstPromoAt > 0),
      (r) => r.firstPromoAt,
      7,
      true
    ).rate,
    afterDemotion: dayRetention(
      rollups.filter((r) => r.firstDemoAt > 0),
      (r) => r.firstDemoAt,
      7,
      true
    ).rate,
    followingUpdates: sliceRetention((r) => r.gameVersion),
    reactivatedRetention: dayRetention(
      rollups.filter((r) => r.reactivatedAt > 0),
      (r) => r.reactivatedAt,
      7,
      true
    ).rate
  }
}

export function computeChurnAndSegments({ rollups }) {
  const total = rollups.length
  const churned = rollups.filter((r) => r.isChurned)
  const dormant = rollups.filter((r) => r.isDormant)
  const atRisk = rollups.filter((r) => r.isAtRisk)
  const reactivated = rollups.filter((r) => r.isReactivated)

  const rateOf = (subset) => pct(subset.filter((r) => r.isChurned).length, subset.length)

  const groupChurn = (fn) => {
    const map = new Map()
    for (const r of rollups) {
      const k = fn(r) || 'Unknown'
      if (!map.has(k)) map.set(k, [])
      map.get(k).push(r)
    }
    return [...map.entries()]
      .map(([label, list]) => ({
        label,
        total: list.length,
        churned: list.filter((x) => x.isChurned).length,
        churnRate: rateOf(list)
      }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 10)
  }

  const lastActionCounts = {}
  const lastResultCounts = {}
  const lastModeCounts = {}
  for (const r of churned) {
    lastActionCounts[r.lastAction] = (lastActionCounts[r.lastAction] || 0) + 1
    lastResultCounts[r.lastMatchResult] = (lastResultCounts[r.lastMatchResult] || 0) + 1
    lastModeCounts[r.lastMode] = (lastModeCounts[r.lastMode] || 0) + 1
  }

  // Aggregate all 33 churn signals
  const signalCounts = new Map(CHURN_SIGNALS_CATALOG.map((s) => [s.id, 0]))
  for (const r of rollups) {
    for (const sig of r.signals) {
      signalCounts.set(sig, (signalCounts.get(sig) || 0) + 1)
    }
  }
  const signalsBreakdown = CHURN_SIGNALS_CATALOG.map((c) => ({
    ...c,
    affectedPlayers: signalCounts.get(c.id) || 0
  }))

  const watchlist = rollups
    .filter((r) => r.riskScore >= 20 || r.signals.length > 0)
    .sort((a, b) => b.riskScore - a.riskScore)
    .slice(0, 40)
    .map((r) => ({
      key: r.key,
      name: r.name,
      rankLabel: r.rankLabel,
      rankColor: r.rankColor,
      rp: r.rp,
      daysSinceLast: r.daysSinceLast,
      riskScore: r.riskScore,
      signals: r.signals,
      signalLabels: r.signals.map((id) => CHURN_SIGNALS_CATALOG.find((c) => c.id === id)?.label || id),
      segment: r.volumeSegment,
      tierStatus: r.tierStatus
    }))

  const churn = {
    dailyChurnRate: pct(rollups.filter((r) => r.daysSinceLast === 14).length, Math.max(1, total)),
    weeklyChurnRate: pct(rollups.filter((r) => r.daysSinceLast >= 14 && r.daysSinceLast < 21).length, Math.max(1, total)),
    monthlyChurnRate: pct(churned.length, total),
    freeChurnRate: rateOf(rollups.filter((r) => !r.isPremium)),
    premiumChurnRate: rateOf(rollups.filter((r) => r.isPremium)),
    coreChurnRate: rateOf(rollups.filter((r) => r.volumeSegment === 'core' || r.volumeSegment === 'power')),
    newPlayerChurnRate: rateOf(rollups.filter((r) => r.accountAgeDays <= 14)),
    byRank: groupChurn((r) => r.rankId),
    byCountry: groupChurn((r) => r.country),
    byVersion: groupChurn((r) => r.gameVersion),
    avgPlayerLifespanDays: average(rollups.map((r) => r.lifespanDays)),
    avgMatchesBeforeChurn: average(churned.map((r) => r.matches)),
    avgPlaytimeBeforeChurnSec: Math.round(average(churned.map((r) => r.playtimeSec))),
    avgDaysSinceLastActivity: average(rollups.map((r) => r.daysSinceLast)),
    reactivationRate: pct(reactivated.length, Math.max(1, churned.length + reactivated.length)),
    avgTimeUntilReactivationDays: average(
      reactivated.filter((r) => r.avgReactivationDays > 0).map((r) => r.avgReactivationDays)
    ),
    lastActionBeforeChurn: topEntries(lastActionCounts, 8),
    lastMatchResultBeforeChurn: topEntries(lastResultCounts, 5),
    lastGameModeBeforeChurn: topEntries(lastModeCounts, 6),
    atRiskCount: atRisk.length,
    dormantCount: dormant.length,
    churnedCount: churned.length,
    signals: signalsBreakdown,
    watchlist
  }

  // Domain 8: All 27 Engagement Segmentation Metrics
  const segDefs = [
    ['registered_never_played', 'Registered (Never Played)', (r) => r.matches === 0],
    ['trial', 'Trial (1–4 Matches)', (r) => r.matches >= 1 && r.matches <= 4],
    ['casual', 'Casual (5–19 Matches)', (r) => r.matches >= 5 && r.matches <= 19],
    ['engaged', 'Engaged (20–49 Matches)', (r) => r.matches >= 20 && r.matches <= 49],
    ['core', 'Core (50–199 Matches)', (r) => r.matches >= 50 && r.matches <= 199],
    ['power', 'Power (200+ Matches)', (r) => r.matches >= 200],
    ['daily', 'Daily Players', (r) => r.isDaily],
    ['weekly', 'Weekly Players', (r) => r.isWeekly],
    ['weekend', 'Weekend Players', (r) => r.isWeekend],
    ['newly_activated', 'Newly Activated', (r) => r.isNewlyActivated],
    ['returning', 'Returning Players', (r) => r.isReturning],
    ['loyal', 'Loyal Players', (r) => r.isLoyal],
    ['at_risk', 'At Risk of Churn', (r) => r.isAtRisk],
    ['dormant', 'Dormant Players', (r) => r.isDormant],
    ['churned', 'Churned Players', (r) => r.isChurned],
    ['reactivated', 'Reactivated Players', (r) => r.isReactivated],
    ['competitive_focused', 'Competitive-Focused', (r) => r.focusSegment === 'competitive' && r.matches > 0],
    ['casual_focused', 'Casual-Focused', (r) => r.focusSegment === 'casual' && r.matches > 0],
    ['free_only', 'Free-Only Players', (r) => !r.isPremium && !r.isFormerPremium],
    ['former_premium', 'Former Premium', (r) => r.isFormerPremium],
    ['active_premium', 'Active Premium', (r) => r.isPremium]
  ]

  const segmentRows = segDefs.map(([id, label, pred]) => {
    const members = rollups.filter(pred)
    const revCents = members.reduce((s, r) => s + r.lifetimeSpendCents, 0)
    const activeRecent = members.filter((r) => r.daysSinceLast <= 7).length
    return {
      id,
      label,
      count: members.length,
      sharePct: pct(members.length, total),
      avgPlaytimeSec: Math.round(average(members.map((r) => r.playtimeSec))),
      retentionPct: pct(activeRecent, members.length),
      premiumConversionPct: pct(members.filter((r) => r.isPremium).length, members.length),
      revenueUsd: round2(revCents / 100)
    }
  })

  const segMap = Object.fromEntries(segmentRows.map((s) => [s.id, s]))
  const corePlayers = rollups.filter((r) => r.matches >= 50)
  const transitions = [
    {
      from: 'Registered',
      to: 'Trial (1+)',
      ratePct: pct(rollups.filter((r) => r.matches >= 1).length, total)
    },
    {
      from: 'Trial (1+)',
      to: 'Casual (5+)',
      ratePct: pct(rollups.filter((r) => r.matches >= 5).length, rollups.filter((r) => r.matches >= 1).length)
    },
    {
      from: 'Casual (5+)',
      to: 'Engaged (20+)',
      ratePct: pct(rollups.filter((r) => r.matches >= 20).length, rollups.filter((r) => r.matches >= 5).length)
    },
    {
      from: 'Engaged (20+)',
      to: 'Core (50+)',
      ratePct: pct(rollups.filter((r) => r.matches >= 50).length, rollups.filter((r) => r.matches >= 20).length)
    },
    {
      from: 'Core (50+)',
      to: 'Power (200+)',
      ratePct: pct(rollups.filter((r) => r.matches >= 200).length, rollups.filter((r) => r.matches >= 50).length)
    }
  ]

  const segments = {
    rows: segmentRows,
    counts: Object.fromEntries(segmentRows.map((s) => [s.id, s.count])),
    byId: segMap,
    transitions,
    avgDaysToCore: average(corePlayers.map((r) => r.accountAgeDays))
  }

  return { churn, segments }
}
