import {
  GAME_VERSION,
  average,
  median,
  parseJson,
  pct,
  percentile,
  round1,
  round2,
  topEntries,
  weekKey
} from '../../shared/telemetry-schema.js'

const DAY_MS = 86400 * 1000

export function computeMonetization({ transactions, subscriptions, evRows, rollups, globalMetrics, now }) {
  const succeeded = transactions.filter((t) => t.status === 'succeeded' && t.tx_type !== 'refund' && t.tx_type !== 'chargeback')
  const failed = transactions.filter((t) => t.status === 'failed')
  const refunds = transactions.filter((t) => t.status === 'refunded' || t.tx_type === 'refund')
  const chargebacks = transactions.filter((t) => t.status === 'chargeback' || t.tx_type === 'chargeback')

  const sumGross = (list) => round2(list.reduce((s, t) => s + (t.gross_cents || 0), 0) / 100)
  const sumNet = (list) => round2(list.reduce((s, t) => s + (t.net_cents ?? t.gross_cents ?? 0), 0) / 100)

  const lifetimeGross = sumGross(succeeded)
  const lifetimeNet = round2(Math.max(0, sumNet(succeeded) - sumGross(refunds) - sumGross(chargebacks)))
  const dailyRev = sumNet(succeeded.filter((t) => t.at >= now - DAY_MS))
  const prevDailyRev = sumNet(succeeded.filter((t) => t.at >= now - 2 * DAY_MS && t.at < now - DAY_MS))
  const weeklyRev = sumNet(succeeded.filter((t) => t.at >= now - 7 * DAY_MS))
  const monthlyRev = sumNet(succeeded.filter((t) => t.at >= now - 30 * DAY_MS))

  const activeSubs = subscriptions.filter((s) => s.status === 'active')
  const mrr = round2(activeSubs.reduce((s, x) => s + (x.price_cents || 0), 0) / 100)
  const arr = round2(mrr * 12)

  const payingKeys = new Set(succeeded.map((t) => t.player_key).filter(Boolean))
  const totalUsers = Math.max(1, rollups.length)
  const dau = Math.max(1, globalMetrics.dau)
  const arpu = round2(lifetimeNet / totalUsers)
  const arpdau = round2(dailyRev / dau)
  const arppu = payingKeys.size ? round2(lifetimeNet / payingKeys.size) : 0

  const revByCountry = {}
  const revByRank = {}
  const revByProduct = {}
  const revByPlan = {}
  const revByPlayer = {}
  const failReasons = {}
  let discountedTx = 0

  for (const t of succeeded) {
    const usd = (t.net_cents ?? t.gross_cents ?? 0) / 100
    revByCountry[t.country || 'Unknown'] = round2((revByCountry[t.country || 'Unknown'] || 0) + usd)
    revByRank[t.rank_id || 'unranked'] = round2((revByRank[t.rank_id || 'unranked'] || 0) + usd)
    revByProduct[t.product_name || t.product_id || 'Standard'] = round2(
      (revByProduct[t.product_name || t.product_id || 'Standard'] || 0) + usd
    )
    if (t.plan_id) revByPlan[t.plan_id] = round2((revByPlan[t.plan_id] || 0) + usd)
    if (t.player_key) revByPlayer[t.player_key] = round2((revByPlayer[t.player_key] || 0) + usd)
    if (t.discount_code) discountedTx++
  }
  for (const f of failed) {
    const r = f.failure_reason || 'declined'
    failReasons[r] = (failReasons[r] || 0) + 1
  }

  // Top 10% spender concentration
  const spenders = Object.values(revByPlayer).sort((a, b) => b - a)
  const top10Count = Math.max(1, Math.ceil(spenders.length * 0.1))
  const top10Spend = spenders.slice(0, top10Count).reduce((s, v) => s + v, 0)
  const topSpenderConcentrationPct = lifetimeNet > 0 ? round1((top10Spend / lifetimeNet) * 100) : 0

  // Cohort LTV by registration week
  const cohortLtvMap = new Map()
  for (const r of rollups) {
    const wk = weekKey(r.createdAt)
    const c = cohortLtvMap.get(wk) || { cohort: wk, users: 0, revCents: 0 }
    c.users++
    c.revCents += r.lifetimeSpendCents
    cohortLtvMap.set(wk, c)
  }
  const cohortLtv = [...cohortLtvMap.values()]
    .sort((a, b) => b.cohort.localeCompare(a.cohort))
    .slice(0, 6)
    .map((c) => ({ cohort: c.cohort, users: c.users, ltvUsd: round2(c.revCents / 100 / Math.max(1, c.users)) }))

  // Conversion metrics
  const payers = rollups.filter((r) => r.isPremium)
  const cumConv = (days) =>
    pct(
      payers.filter((r) => r.firstPurchaseAt > 0 && r.firstPurchaseAt - r.createdAt <= days * DAY_MS).length,
      rollups.length
    )

  const convByCountry = {}
  const convByRank = {}
  for (const r of rollups) {
    if (!convByCountry[r.country]) convByCountry[r.country] = { total: 0, paid: 0 }
    convByCountry[r.country].total++
    if (r.isPremium) convByCountry[r.country].paid++
    if (!convByRank[r.rankId]) convByRank[r.rankId] = { total: 0, paid: 0 }
    convByRank[r.rankId].total++
    if (r.isPremium) convByRank[r.rankId].paid++
  }

  // Purchase funnel events
  const countEv = (ev) => evRows.filter((e) => e.event === ev).length
  const uniqueEv = (ev) => new Set(evRows.filter((e) => e.event === ev).map((e) => e.player_key || e.session_id)).size
  const offerImpressions = countEv('premium_offer_impression')
  const premiumViews = countEv('premium_page_view')
  const uniquePremiumVisitors = uniqueEv('premium_page_view')
  const premiumFeatureClicks = countEv('premium_feature_click')
  const pricingViews = countEv('pricing_page_view')
  const checkoutStarted = countEv('checkout_started')
  const checkoutCompleted = Math.max(countEv('checkout_completed'), succeeded.length)
  const checkoutAbandoned = Math.max(countEv('checkout_abandoned'), Math.max(0, checkoutStarted - checkoutCompleted))
  const repeatPayers = Object.values(
    succeeded.reduce((m, t) => {
      if (t.player_key) m[t.player_key] = (m[t.player_key] || 0) + 1
      return m
    }, {})
  ).filter((c) => c >= 2).length

  // Subscriptions
  const newSubs = subscriptions.filter((s) => s.started_at >= now - 30 * DAY_MS).length
  const cancelledSubs = subscriptions.filter((s) => s.status === 'cancelled')
  const expiredSubs = subscriptions.filter((s) => s.status === 'expired')
  const renewedSubs = subscriptions.filter((s) => (s.renewals_count || 0) > 0)
  const failedRenewals = subscriptions.reduce((s, x) => s + (x.failed_renewals || 0), 0)
  const subDurations = subscriptions.map((s) => Math.max(1, Math.round(((s.cancelled_at || s.expires_at || now) - s.started_at) / DAY_MS)))
  const cancelReasons = {}
  for (const s of cancelledSubs) {
    const r = s.cancel_reason || 'unspecified'
    cancelReasons[r] = (cancelReasons[r] || 0) + 1
  }
  const premFeatUsage = {}
  for (const e of evRows) {
    if (e.event === 'premium_feature_used') {
      const f = parseJson(e.meta, {}).feature || 'premium'
      premFeatUsage[f] = (premFeatUsage[f] || 0) + 1
    }
  }
  const activeWithUsage = new Set(
    evRows.filter((e) => e.event === 'premium_feature_used').map((e) => e.player_key)
  )
  const unusedMemberships = activeSubs.filter((s) => !activeWithUsage.has(s.player_key)).length

  return {
    revenue: {
      lifetimeGross,
      lifetimeNet,
      dailyRevenue: dailyRev,
      weeklyRevenue: weeklyRev,
      monthlyRevenue: monthlyRev,
      mrr,
      arr,
      arpu,
      arpdau,
      arppu,
      ltv: arpu,
      cohortLtv,
      growthRatePct: prevDailyRev > 0 ? round1(((dailyRev - prevDailyRev) / prevDailyRev) * 100) : dailyRev > 0 ? 100 : 0,
      byCountry: topEntries(revByCountry, 10),
      byRank: topEntries(revByRank, 6),
      byProduct: topEntries(revByProduct, 10),
      byPlan: topEntries(revByPlan, 6),
      topSpenderConcentrationPct
    },
    conversion: {
      regToPremiumPct: pct(payers.length, rollups.length),
      activatedToPremiumPct: pct(payers.length, rollups.filter((r) => r.activated).length),
      d1: cumConv(1),
      d7: cumConv(7),
      d14: cumConv(14),
      d30: cumConv(30),
      d60: cumConv(60),
      d90: cumConv(90),
      lifetime: pct(payers.length, rollups.length),
      dauPenetrationPct: pct(payers.filter((r) => r.daysSinceLast <= 1).length, globalMetrics.dau),
      wauPenetrationPct: pct(payers.filter((r) => r.daysSinceLast <= 7).length, globalMetrics.wau),
      mauPenetrationPct: pct(payers.filter((r) => r.daysSinceLast <= 30).length, globalMetrics.mau),
      corePenetrationPct: pct(
        payers.filter((r) => r.volumeSegment === 'core').length,
        rollups.filter((r) => r.volumeSegment === 'core').length
      ),
      powerPenetrationPct: pct(
        payers.filter((r) => r.volumeSegment === 'power').length,
        rollups.filter((r) => r.volumeSegment === 'power').length
      ),
      avgDaysToFirstPurchase: average(
        payers.filter((r) => r.firstPurchaseAt > r.createdAt).map((r) => (r.firstPurchaseAt - r.createdAt) / DAY_MS)
      ),
      avgMatchesBeforePurchase: average(payers.map((r) => r.matches)),
      avgPlaytimeBeforePurchaseSec: Math.round(average(payers.map((r) => r.playtimeSec))),
      avgRankRpAtPurchase: Math.round(average(payers.map((r) => r.rp))),
      byCountry: Object.entries(convByCountry)
        .map(([label, v]) => ({ label, rate: pct(v.paid, v.total), paid: v.paid, total: v.total }))
        .slice(0, 8),
      byRank: Object.entries(convByRank).map(([label, v]) => ({ label, rate: pct(v.paid, v.total), paid: v.paid }))
    },
    funnel: {
      offerImpressions,
      premiumViews,
      uniquePremiumVisitors,
      premiumFeatureClicks,
      pricingViews,
      checkoutStarted,
      checkoutCompleted,
      checkoutAbandoned,
      checkoutConversionPct: pct(checkoutCompleted, checkoutStarted),
      paymentSuccessPct: pct(succeeded.length, succeeded.length + failed.length),
      paymentFailurePct: pct(failed.length, succeeded.length + failed.length),
      paymentFailureReasons: topEntries(failReasons, 6),
      totalTransactions: transactions.length,
      avgTransactionUsd: succeeded.length ? round2(lifetimeGross / succeeded.length) : 0,
      repeatPurchasePct: pct(repeatPayers, payingKeys.size),
      refundRatePct: pct(refunds.length, succeeded.length),
      totalRefundUsd: sumGross(refunds),
      chargebackRatePct: pct(chargebacks.length, succeeded.length),
      discountUsagePct: pct(discountedTx, succeeded.length)
    },
    subscriptions: {
      active: activeSubs.length,
      newSubs,
      cancelled: cancelledSubs.length,
      expired: expiredSubs.length,
      renewed: renewedSubs.length,
      failedRenewals,
      renewalRatePct: pct(renewedSubs.length, subscriptions.length),
      churnRatePct: pct(cancelledSubs.length + expiredSubs.length, subscriptions.length),
      avgDurationDays: average(subDurations),
      medianDurationDays: median(subDurations),
      m1RenewalPct: pct(subscriptions.filter((s) => (s.renewals_count || 0) >= 1).length, subscriptions.length),
      m3RenewalPct: pct(subscriptions.filter((s) => (s.renewals_count || 0) >= 3).length, subscriptions.length),
      m6RenewalPct: pct(subscriptions.filter((s) => (s.renewals_count || 0) >= 6).length, subscriptions.length),
      annualRenewalPct: pct(subscriptions.filter((s) => (s.renewals_count || 0) >= 12).length, subscriptions.length),
      avgRevPerSubscriber: activeSubs.length ? round2(mrr / activeSubs.length) : 0,
      cancelReasons: topEntries(cancelReasons, 6),
      featureUsage: topEntries(premFeatUsage, 8),
      unusedMemberships
    }
  }
}

export function computeFeaturesProgressionSocialTournaments({
  evRows,
  rollups,
  profiles,
  socialRows,
  tournamentRows,
  seasonRewards,
  now
}) {
  // Domain 17: Feature & Interface Analytics (33 metrics)
  const pageViews = {}
  const pageVisitors = {}
  const pageTime = {}
  const pageExits = {}
  const features = {}
  const buttons = {}
  const modalsOpen = {}
  const modalsDismiss = {}
  const settingsChanged = {}
  let notifShown = 0,
    notifOpen = 0,
    searches = 0,
    failedSearches = 0,
    rageClicks = 0,
    uiErrors = 0

  for (const e of evRows) {
    const meta = parseJson(e.meta, {})
    const uid = e.player_key || e.session_id || 'anon'
    if (e.event === 'page_view' || e.event === 'arena_enter' || e.event === 'city_enter') {
      const pg = meta.page || (e.event === 'city_enter' ? 'city' : 'arena_home')
      pageViews[pg] = (pageViews[pg] || 0) + 1
      if (!pageVisitors[pg]) pageVisitors[pg] = new Set()
      pageVisitors[pg].add(uid)
    }
    if (e.event === 'page_exit') {
      const pg = meta.page || 'arena_home'
      pageExits[pg] = (pageExits[pg] || 0) + 1
      if (e.value > 0 && e.value < 86400) pageTime[pg] = (pageTime[pg] || 0) + e.value
    }
    if (e.event === 'feature_used' || e.event === 'market_open' || e.event === 'cosmetic_equipped') {
      const fn = meta.feature || e.event
      if (!features[fn]) features[fn] = { uses: 0, users: new Set(), dau: new Set(), wau: new Set(), mau: new Set() }
      features[fn].uses++
      features[fn].users.add(uid)
      if (e.at >= now - DAY_MS) features[fn].dau.add(uid)
      if (e.at >= now - 7 * DAY_MS) features[fn].wau.add(uid)
      if (e.at >= now - 30 * DAY_MS) features[fn].mau.add(uid)
    }
    if (e.event === 'button_click') {
      const btn = meta.button || 'unknown'
      buttons[btn] = (buttons[btn] || 0) + 1
    }
    if (e.event === 'modal_open') {
      const md = meta.modal || 'modal'
      modalsOpen[md] = (modalsOpen[md] || 0) + 1
    }
    if (e.event === 'modal_dismiss') {
      const md = meta.modal || 'modal'
      modalsDismiss[md] = (modalsDismiss[md] || 0) + 1
    }
    if (e.event === 'notification_shown') notifShown++
    if (e.event === 'notification_open') notifOpen++
    if (e.event === 'settings_change') {
      const sk = meta.setting || 'setting'
      settingsChanged[sk] = (settingsChanged[sk] || 0) + 1
    }
    if (e.event === 'search_query') searches++
    if (e.event === 'search_failed') failedSearches++
    if (e.event === 'rage_click') rageClicks++
    if (e.event === 'ui_error') uiErrors++
  }

  const totalUsersBase = Math.max(1, rollups.length)
  const featureList = Object.entries(features)
    .map(([name, f]) => ({
      name,
      uses: f.uses,
      uniqueUsers: f.users.size,
      adoptionPct: pct(f.users.size, totalUsersBase),
      dau: f.dau.size,
      wau: f.wau.size,
      mau: f.mau.size,
      avgUsesPerUser: round1(f.uses / Math.max(1, f.users.size))
    }))
    .sort((a, b) => b.uses - a.uses)

  const totalModalOpens = Object.values(modalsOpen).reduce((s, n) => s + n, 0)
  const totalModalDismiss = Object.values(modalsDismiss).reduce((s, n) => s + n, 0)

  const featureAnalytics = {
    pages: Object.keys(pageViews).map((pg) => ({
      page: pg,
      views: pageViews[pg],
      uniqueVisitors: pageVisitors[pg]?.size || 0,
      avgTimeSec: pageViews[pg] ? Math.round((pageTime[pg] || 0) / pageViews[pg]) : 0,
      exitRatePct: pct(pageExits[pg] || 0, pageViews[pg])
    })),
    features: featureList,
    mostUsedFeatures: featureList.slice(0, 6),
    leastUsedFeatures: [...featureList].reverse().slice(0, 5),
    buttonClicks: topEntries(buttons, 10),
    modalImpressions: totalModalOpens,
    modalDismissalRatePct: pct(totalModalDismiss, totalModalOpens),
    modalsByType: topEntries(modalsOpen, 8),
    notificationImpressions: notifShown,
    notificationOpenRatePct: pct(notifOpen, notifShown),
    settingsChanges: topEntries(settingsChanged, 8),
    searchQueries: searches,
    failedSearches,
    searchFailureRatePct: pct(failedSearches, searches),
    rageClicks,
    uiErrors
  }

  // Domain 18: Progression, Rewards & Cosmetics (31 metrics)
  const finishesEquipped = {}
  const reticlesEquipped = {}
  const titlesEquipped = {}
  let customizedProfiles = 0
  for (const p of profiles) {
    const fin = p.finish || 'steel'
    const ret = p.reticle || 'cross'
    const tit = p.title || 'contender'
    finishesEquipped[fin] = (finishesEquipped[fin] || 0) + 1
    reticlesEquipped[ret] = (reticlesEquipped[ret] || 0) + 1
    titlesEquipped[tit] = (titlesEquipped[tit] || 0) + 1
    if (fin !== 'steel' || ret !== 'cross' || tit !== 'contender') customizedProfiles++
  }

  const achUnlocked = evRows.filter((e) => e.event === 'achievement_unlocked').length
  const achCompleted = evRows.filter((e) => e.event === 'achievement_completed').length
  const rewardsEarned = evRows.filter((e) => e.event === 'reward_earned').length + seasonRewards.length
  const rewardsClaimed = evRows.filter((e) => e.event === 'reward_claimed').length
  const chalStarted = evRows.filter((e) => e.event === 'challenge_started').length
  const chalDone = evRows.filter((e) => e.event === 'challenge_completed').length
  const currencyEarned = evRows.filter((e) => e.event === 'currency_earned').reduce((s, e) => s + (e.value || 0), 0)
  const currencySpent = evRows.filter((e) => e.event === 'currency_spent').reduce((s, e) => s + (e.value || 0), 0)
  const cosmeticEqEvents = evRows.filter((e) => e.event === 'cosmetic_equipped').length

  const progression = {
    achievementsUnlocked: achUnlocked,
    achievementsCompleted: achCompleted,
    achievementCompletionPct: pct(achCompleted, Math.max(1, achUnlocked)),
    rewardsEarned,
    rewardsClaimed,
    unclaimedRewards: Math.max(0, rewardsEarned - rewardsClaimed),
    rewardClaimRatePct: pct(rewardsClaimed, rewardsEarned),
    challengeParticipation: chalStarted,
    challengeCompletionPct: pct(chalDone, chalStarted),
    profileCustomizationPct: pct(customizedProfiles, profiles.length),
    cosmeticEquipsInRange: cosmeticEqEvents,
    finishesEquipped: topEntries(finishesEquipped, 8),
    reticlesEquipped: topEntries(reticlesEquipped, 8),
    titlesEquipped: topEntries(titlesEquipped, 8),
    seasonalRewardRecipients: seasonRewards.length,
    currencyEarned: Math.round(currencyEarned),
    currencySpent: Math.round(currencySpent),
    currencyNetFlow: Math.round(currencyEarned - currencySpent),
    economyInflationPct: currencySpent > 0 ? round1(((currencyEarned - currencySpent) / currencySpent) * 100) : 0
  }

  // Domain 19: Social & Organic Growth (29 metrics)
  const friendReqSent = socialRows.filter((s) => s.kind === 'friend_req').length + evRows.filter((e) => e.event === 'friend_request_sent').length
  const friendReqAcc = socialRows.filter((s) => s.kind === 'friend_accept').length + evRows.filter((e) => e.event === 'friend_request_accepted').length
  const invitesSent =
    socialRows.filter((s) => s.kind === 'invite_sent').length +
    evRows.filter((e) => e.event === 'invite_sent' || e.event === 'invite_copied').length
  const invitesAcc =
    socialRows.filter((s) => s.kind === 'invite_accept').length +
    evRows.filter((e) => e.event === 'invite_accepted').length
  const inviters = new Set([
    ...socialRows.filter((s) => s.kind === 'invite_sent').map((s) => s.actor_key),
    ...evRows.filter((e) => e.event === 'invite_sent' || e.event === 'invite_copied').map((e) => e.player_key || e.session_id)
  ]).size
  const privateCreated = evRows.filter((e) => e.event === 'room_create' && e.mode === 'friendly').length
  const privateJoined = evRows.filter((e) => e.event === 'room_join').length
  const spectates = evRows.filter((e) => e.event === 'spectate_start').length
  const sharesProfile = evRows.filter((e) => e.event === 'share_profile').length
  const sharesMatch = evRows.filter((e) => e.event === 'share_match').length
  const sharesAch = evRows.filter((e) => e.event === 'share_achievement').length
  const sharesBoard = evRows.filter((e) => e.event === 'share_leaderboard').length

  const social = {
    totalFriendsLinked: friendReqAcc,
    avgFriendsPerPlayer: round2(friendReqAcc / totalUsersBase),
    friendRequestsSent: friendReqSent,
    friendRequestsAccepted: friendReqAcc,
    friendAcceptancePct: pct(friendReqAcc, friendReqSent),
    invitationsSent: invitesSent,
    invitationsAccepted: invitesAcc,
    invitationAcceptancePct: pct(invitesAcc, invitesSent),
    playersAcquiredViaInvites: invitesAcc,
    pctPlayersInviting: pct(inviters, totalUsersBase),
    avgInvitesPerPlayer: round2(invitesSent / totalUsersBase),
    referralCoefficientK: round2(invitesAcc / totalUsersBase),
    privateLobbiesCreated: privateCreated,
    privateLobbiesJoined: privateJoined,
    spectatorSessions: spectates,
    sharesProfile,
    sharesMatch,
    sharesAchievement: sharesAch,
    sharesLeaderboard: sharesBoard
  }

  // Domain 20: Tournament & Event Analytics (22 metrics)
  const tReg = tournamentRows.filter((t) => t.status === 'registered' || t.status === 'joined' || t.status === 'completed').length
  const tJoined = tournamentRows.filter((t) => t.status === 'joined' || t.status === 'completed').length
  const tDone = tournamentRows.filter((t) => t.status === 'completed').length
  const tAbandon = tournamentRows.filter((t) => t.status === 'abandoned').length
  const uniqueTPlayers = new Set(tournamentRows.map((t) => t.player_key)).size
  const tByRank = {}
  const tByRegion = {}
  for (const t of tournamentRows) {
    if (t.rank_id) tByRank[t.rank_id] = (tByRank[t.rank_id] || 0) + 1
    if (t.region) tByRegion[t.region] = (tByRegion[t.region] || 0) + 1
  }

  const tournaments = {
    registrations: tReg,
    uniqueParticipants: uniqueTPlayers,
    participationRatePct: pct(uniqueTPlayers, totalUsersBase),
    regToParticipationPct: pct(tJoined, tReg),
    completionRatePct: pct(tDone, tJoined),
    abandonmentRatePct: pct(tAbandon, tJoined),
    matchesCompleted: tournamentRows.reduce((s, t) => s + (t.matches_played || 0), 0),
    avgDurationSec: Math.round(average(tournamentRows.map((t) => t.duration_sec || 0))),
    rewardsDistributedUsd: round2(
      (tournamentRows.reduce((s, t) => s + (t.reward_cents || 0), 0) +
        seasonRewards.reduce((s, r) => s + (r.prize_usd || 0) * 100, 0)) /
        100
    ),
    byRank: topEntries(tByRank, 6),
    byRegion: topEntries(tByRegion, 8),
    seasonParticipants: Math.max(
      new Set(seasonRewards.map((r) => r.player_key)).size,
      rollups.filter((r) => r.matches > 0).length
    )
  }

  return { featureAnalytics, progression, social, tournaments }
}

export function computeTechnicalSecurityVersions({
  sessRows,
  evRows,
  apiRows,
  reportRows,
  matchRows,
  rollups,
  bootedAt,
  now
}) {
  // Domain 21: Technical Performance Telemetry (61 metrics)
  const loadTimes = sessRows.filter((s) => s.load_ms > 0).map((s) => s.load_ms)
  const ttiTimes = sessRows.filter((s) => s.tti_ms > 0).map((s) => s.tti_ms)
  const fpsVals = evRows.filter((e) => e.event === 'fps_sample' && e.value > 0).map((e) => e.value)
  const minFpsVals = sessRows.filter((s) => s.min_fps > 0).map((s) => s.min_fps)
  const memVals = sessRows.filter((s) => s.memory_mb > 0).map((s) => s.memory_mb)
  const inputLatVals = evRows.filter((e) => e.event === 'input_latency' && e.value > 0).map((e) => e.value)

  const fpsDrops = evRows.filter((e) => e.event === 'fps_drop').length + sessRows.reduce((s, r) => s + (r.fps_drops || 0), 0)
  const jsExceptions = evRows.filter((e) => e.event === 'js_exception').length
  const clientErrors = evRows.filter((e) => e.event === 'client_error').length + jsExceptions
  const crashes = evRows.filter((e) => e.event === 'game_crash').length + sessRows.reduce((s, r) => s + (r.crashes || 0), 0)
  const assetErrors = evRows.filter((e) => e.event === 'asset_error').length
  const renderErrors = evRows.filter((e) => e.event === 'render_error').length
  const uiFreezes = evRows.filter((e) => e.event === 'ui_freeze').length

  const latVals = evRows.filter((e) => e.event === 'net_latency' && e.value > 0 && e.value < 5000).map((e) => e.value)
  const jitterVals = sessRows.filter((s) => s.jitter_ms > 0).map((s) => s.jitter_ms)
  const pktLossVals = evRows.filter((e) => e.event === 'packet_loss' && e.value >= 0).map((e) => e.value)
  const wsErrors = evRows.filter((e) => e.event === 'ws_error').length
  const wsDisconnects = evRows.filter((e) => e.event === 'ws_disconnect').length + sessRows.reduce((s, r) => s + (r.disconnects || 0), 0)
  const wsReconnects = evRows.filter((e) => e.event === 'ws_reconnect').length + sessRows.reduce((s, r) => s + (r.reconnects || 0), 0)
  const wsReconnectFailed = evRows.filter((e) => e.event === 'ws_reconnect_failed').length
  const syncErrors = evRows.filter((e) => e.event === 'sync_error' || e.event === 'state_inconsistency').length
  const actionFailed = evRows.filter((e) => e.event === 'action_failed' || e.event === 'action_delayed').length

  const perfByGroup = (fn) => {
    const map = {}
    for (const s of sessRows) {
      const k = fn(s) || 'Unknown'
      if (!map[k]) map[k] = { label: k, sessions: 0, fpsSum: 0, fpsN: 0, latSum: 0, latN: 0, errors: 0 }
      map[k].sessions++
      if (s.avg_fps > 0) {
        map[k].fpsSum += s.avg_fps
        map[k].fpsN++
      }
      if (s.avg_latency_ms > 0) {
        map[k].latSum += s.avg_latency_ms
        map[k].latN++
      }
      map[k].errors += (s.js_errors || 0) + (s.crashes || 0)
    }
    return Object.values(map)
      .map((g) => ({
        label: g.label,
        sessions: g.sessions,
        avgFps: g.fpsN ? Math.round(g.fpsSum / g.fpsN) : 0,
        avgLatencyMs: g.latN ? Math.round(g.latSum / g.latN) : 0,
        errors: g.errors
      }))
      .sort((a, b) => b.sessions - a.sessions)
      .slice(0, 8)
  }

  // Backend metrics
  const apiReqs = apiRows.reduce((s, r) => s + (r.api_requests || 0), 0)
  const apiErrs = apiRows.reduce((s, r) => s + (r.api_errors || 0), 0)
  const apiMsSum = apiRows.reduce((s, r) => s + (r.api_ms_sum || 0), 0)
  const apiMsMax = apiRows.length ? Math.max(...apiRows.map((r) => r.api_ms_max || 0)) : 0
  const dbQueries = apiRows.reduce((s, r) => s + (r.db_queries || 0), 0)
  const dbMsSum = apiRows.reduce((s, r) => s + (r.db_ms_sum || 0), 0)
  const dbSlow = apiRows.reduce((s, r) => s + (r.db_slow_queries || 0), 0)
  const dbErrs = apiRows.reduce((s, r) => s + (r.db_errors || 0), 0)
  const matchCreateFails = apiRows.reduce((s, r) => s + (r.match_create_failures || 0), 0)
  const matchSettleFails = apiRows.reduce((s, r) => s + (r.match_settle_failures || 0), 0)
  const ratingFails = apiRows.reduce((s, r) => s + (r.rating_failures || 0), 0)
  const jobFails = apiRows.reduce((s, r) => s + (r.job_failures || 0), 0)

  // Cloudflare Workers + DO SQLite estimated unit cost ($0.30/M requests + DO compute base)
  const estMonthlyCostUsd = round2(5 + (apiReqs / 1000000) * 0.3 + (dbQueries / 1000000) * 0.15)
  const activeCount = Math.max(1, rollups.filter((r) => r.daysSinceLast <= 30).length)

  const technical = {
    client: {
      avgGameLoadMs: Math.round(average(loadTimes)),
      avgTtiMs: Math.round(average(ttiTimes)),
      avgFps: average(fpsVals),
      minFps: minFpsVals.length ? Math.round(Math.min(...minFpsVals)) : 0,
      fpsDrops,
      avgMemoryMb: Math.round(average(memVals)),
      clientErrors,
      jsExceptions,
      crashes,
      crashRatePct: pct(crashes, Math.max(1, sessRows.length)),
      assetErrors,
      renderErrors,
      uiFreezes,
      avgInputLatencyMs: round1(average(inputLatVals)),
      byDevice: perfByGroup((s) => s.device),
      byBrowser: perfByGroup((s) => s.browser),
      byOs: perfByGroup((s) => s.os)
    },
    network: {
      avgLatencyMs: Math.round(average(latVals)),
      medianLatencyMs: Math.round(median(latVals)),
      p95LatencyMs: Math.round(percentile(latVals, 95)),
      maxLatencyMs: latVals.length ? Math.round(Math.max(...latVals)) : 0,
      avgJitterMs: round1(average(jitterVals)),
      avgPacketLossPct: round2(average(pktLossVals)),
      wsErrors,
      wsDisconnects,
      wsReconnects,
      reconnectSuccessPct: pct(wsReconnects, wsReconnects + wsReconnectFailed),
      syncErrors,
      actionFailed,
      byRegion: perfByGroup((s) => s.country || s.region)
    },
    backend: {
      apiRequestVolume: apiReqs,
      avgApiResponseMs: apiReqs ? round1(apiMsSum / apiReqs) : 0,
      maxApiResponseMs: round1(apiMsMax),
      apiErrorRatePct: pct(apiErrs, apiReqs),
      serverUptimeSec: Math.max(0, Math.round((now - (bootedAt || now)) / 1000)),
      dbQueryVolume: dbQueries,
      avgDbQueryMs: dbQueries ? round2(dbMsSum / dbQueries) : 0,
      slowDbQueries: dbSlow,
      dbErrors: dbErrs,
      failedJobs: jobFails,
      matchCreationFailures: matchCreateFails,
      matchSettlementFailures: matchSettleFails,
      ratingFailures: ratingFails,
      estMonthlyInfraUsd: estMonthlyCostUsd,
      estDailyInfraUsd: round2(estMonthlyCostUsd / 30),
      estCostPerActivePlayerUsd: round2(estMonthlyCostUsd / activeCount),
      estCostPerMatchUsd: matchRows.length ? round2(estMonthlyCostUsd / Math.max(1, matchRows.length)) : 0
    }
  }

  // Domain 22: Competitive Integrity & Security (27 metrics)
  const reportsByCat = {}
  let openReports = 0,
    resolvedReports = 0,
    falsePositives = 0
  for (const r of reportRows) {
    reportsByCat[r.category || 'other'] = (reportsByCat[r.category || 'other'] || 0) + 1
    if (r.status === 'open') openReports++
    else resolvedReports++
    if (r.status === 'false_positive') falsePositives++
  }

  const security = {
    suspiciousAccounts: rollups.filter((r) => r.accountStatus !== 'active' || (r.matches >= 4 && r.frags / Math.max(1, r.deaths) >= 4.5)).length,
    suspectedCheating: reportRows.filter((r) => r.category === 'cheating').length,
    confirmedCheating: reportRows.filter((r) => r.category === 'cheating' && r.action_taken === 'ban').length,
    suspectedSmurfs: rollups.filter((r) => r.matches >= 3 && r.matches <= 18 && pct(r.wins, r.wins + r.losses) >= 85).length,
    suspectedAutomation: evRows.filter((e) => e.event === 'suspicious_action' && parseJson(e.meta, {}).reason === 'automation').length,
    unusuallyFastActions: evRows.filter((e) => e.event === 'suspicious_action' && parseJson(e.meta, {}).reason === 'fast_action').length,
    impossibleActions: evRows.filter((e) => e.event === 'impossible_action').length,
    unusualWinRates: rollups.filter((r) => r.matches >= 8 && pct(r.wins, r.wins + r.losses) >= 92).length,
    invalidStateTransitions: evRows.filter((e) => e.event === 'invalid_state').length,
    unauthorizedRequests: evRows.filter((e) => e.event === 'unauthorized_request').length,
    duplicateClaims: evRows.filter((e) => e.event === 'duplicate_claim').length,
    reportsSubmitted: reportRows.length,
    reportsOpen: openReports,
    reportsResolved: resolvedReports,
    reportsByCategory: topEntries(reportsByCat, 8),
    warnings: evRows.filter((e) => e.event === 'account_warning').length + rollups.filter((r) => r.accountStatus === 'warned').length,
    suspensions: evRows.filter((e) => e.event === 'account_suspended').length + rollups.filter((r) => r.accountStatus === 'suspended').length,
    permanentBans: evRows.filter((e) => e.event === 'account_banned').length + rollups.filter((r) => r.accountStatus === 'banned').length,
    banAppeals: evRows.filter((e) => e.event === 'ban_appeal').length,
    falsePositiveRatePct: pct(falsePositives, resolvedReports),
    recentReports: reportRows.slice(0, 30)
  }

  // Domain 23: Game Version & Update Analytics (23 metrics)
  const verMap = new Map()
  const ensureVer = (v) => {
    const key = v || GAME_VERSION
    if (!verMap.has(key)) {
      verMap.set(key, {
        version: key,
        sessions: 0,
        players: new Set(),
        playtimeSec: 0,
        matches: 0,
        completedMatches: 0,
        errors: 0,
        crashes: 0,
        loadMs: [],
        fpsSum: 0,
        fpsN: 0,
        retained: 0
      })
    }
    return verMap.get(key)
  }
  for (const s of sessRows) {
    const v = ensureVer(s.game_version)
    v.sessions++
    v.players.add(s.player_key || s.session_id)
    v.playtimeSec += s.duration_sec || 0
    v.errors += s.js_errors || 0
    v.crashes += s.crashes || 0
    if (s.load_ms > 0) v.loadMs.push(s.load_ms)
    if (s.avg_fps > 0) {
      v.fpsSum += s.avg_fps
      v.fpsN++
    }
  }
  for (const m of matchRows) {
    const v = ensureVer(m.game_version)
    v.matches++
    if (!m.termination_reason || m.termination_reason === 'completed') v.completedMatches++
  }

  const totalVerSess = Math.max(1, sessRows.length)
  const versions = [...verMap.values()]
    .map((v) => {
      const pCount = v.players.size
      const verRollups = rollups.filter((r) => r.gameVersion === v.version)
      const retPct = pct(verRollups.filter((r) => r.daysSinceLast <= 7).length, verRollups.length)
      const churnPct = pct(verRollups.filter((r) => r.isChurned).length, verRollups.length)
      return {
        version: v.version,
        adoptionPct: pct(v.sessions, totalVerSess),
        activePlayers: pCount,
        sessions: v.sessions,
        avgPlaytimeSec: v.sessions ? Math.round(v.playtimeSec / v.sessions) : 0,
        matchCompletionPct: pct(v.completedMatches, v.matches),
        errorRatePct: pct(v.errors, v.sessions),
        crashRatePct: pct(v.crashes, v.sessions),
        avgLoadMs: Math.round(average(v.loadMs)),
        avgFps: v.fpsN ? Math.round(v.fpsSum / v.fpsN) : 0,
        retentionPct: retPct,
        churnPct
      }
    })
    .sort((a, b) => b.sessions - a.sessions)

  return { technical, security, versions }
}

export function computeAutomatedAlerts({
  globalMetrics,
  realtime,
  retention,
  churn,
  ranked,
  matchmaking,
  maps,
  balance,
  monetization,
  featureAnalytics,
  technical,
  security,
  versions,
  now
}) {
  const alerts = []
  const push = (id, severity, category, title, detail, metric) => {
    alerts.push({ id, severity, category, title, detail, metric, at: now })
  }

  // Growth & Engagement Alerts
  if (globalMetrics.dailyGrowthRate <= -25 && globalMetrics.dau > 0) {
    push('dau_drop', 'crit', 'Growth', 'Sudden decrease in DAU', `DAU dropped ${globalMetrics.dailyGrowthRate}% vs previous 24h.`, `${globalMetrics.dailyGrowthRate}%`)
  }
  if (globalMetrics.weeklyGrowthRate <= -20 && globalMetrics.wau > 0) {
    push('wau_drop', 'warn', 'Growth', 'Weekly active user decline', `WAU changed ${globalMetrics.weeklyGrowthRate}% week-over-week.`, `${globalMetrics.weeklyGrowthRate}%`)
  }
  if (retention.days.d1?.eligible >= 5 && retention.days.d1.rate < 25) {
    push('low_d1', 'crit', 'Retention', 'Low Day-1 retention detected', `Only ${retention.days.d1.rate}% of eligible new players returned on Day 1.`, `${retention.days.d1.rate}%`)
  }
  if (churn.monthlyChurnRate >= 40 && globalMetrics.totalProfiles >= 5) {
    push('high_churn', 'crit', 'Churn', 'Elevated monthly churn rate', `${churn.monthlyChurnRate}% of players have been inactive for 14+ days.`, `${churn.monthlyChurnRate}%`)
  }
  if (churn.atRiskCount > 0) {
    push('at_risk_players', 'warn', 'Churn', 'High-risk churn players detected', `${churn.atRiskCount} active player(s) triggered multiple churn signals.`, `${churn.atRiskCount} players`)
  }
  const coreInactive = churn.signals.find((s) => s.id === 'core_inactive')?.affectedPlayers || 0
  if (coreInactive > 0) {
    push('core_inactive', 'crit', 'Churn', 'Core players becoming inactive', `${coreInactive} core/engaged player(s) stopped playing for 7+ days.`, `${coreInactive} core`)
  }

  // Matchmaking & Ranked Alerts
  if (matchmaking.avgWaitSec >= 35) {
    push('high_queue_wait', 'warn', 'Matchmaking', 'Excessive matchmaking wait times', `Average queue time is ${matchmaking.avgWaitSec}s (P95: ${matchmaking.p95WaitSec}s).`, `${matchmaking.avgWaitSec}s`)
  }
  if (realtime.currentlyMatchmaking > 0 && realtime.availableMatchmakingPop < 2) {
    push('low_mm_pop', 'info', 'Matchmaking', 'Low matchmaking population', `${realtime.currentlyMatchmaking} player(s) searching with limited available pool.`, `${realtime.availableMatchmakingPop} pool`)
  }
  if (matchmaking.cancellationRate >= 35 && matchmaking.totalRequests >= 4) {
    push('queue_cancels', 'warn', 'Matchmaking', 'High queue cancellation rate', `${matchmaking.cancellationRate}% of matchmaking requests were cancelled before finding a match.`, `${matchmaking.cancellationRate}%`)
  }
  if (ranked.ratingInflation >= 300) {
    push('rp_inflation', 'info', 'Ranked', 'Net rating inflation observed', `Net RP gained in range is +${ranked.ratingInflation} RP.`, `+${ranked.ratingInflation} RP`)
  }
  if (ranked.suspectedSmurfs > 0 || ranked.suspectedRankManipulation > 0) {
    push(
      'smurf_flag',
      'warn',
      'Security',
      'Potential smurf or rank anomaly detected',
      `${ranked.suspectedSmurfs} suspected smurf(s) and ${ranked.suspectedRankManipulation} manipulation anomaly flag(s).`,
      `${ranked.suspectedSmurfs + ranked.suspectedRankManipulation} flags`
    )
  }

  // Map & Gameplay Balance Alerts
  for (const um of balance.unbalancedMaps) {
    push(
      `map_unbalanced_${um.map}`,
      'warn',
      'Balance',
      `Unbalanced map: ${um.map.toUpperCase()}`,
      `Attack win rate is ${um.atkWinPct}% (target 45–55%).`,
      `${um.atkWinPct}% ATK`
    )
  }
  if (balance.dominantMechanics.length > 0) {
    push(
      'dominant_weapon',
      'info',
      'Balance',
      'Dominant weapon pick rate detected',
      `${balance.dominantMechanics.join(', ')} accounts for >=35% of weapon selections.`,
      balance.dominantMechanics[0]
    )
  }

  // Technical & Reliability Alerts
  if (technical.client.crashRatePct >= 2) {
    push('crash_spike', 'crit', 'Technical', 'Elevated client crash rate', `${technical.client.crashRatePct}% of sessions experienced a crash.`, `${technical.client.crashRatePct}%`)
  }
  if (technical.client.avgFps > 0 && technical.client.avgFps < 45) {
    push('low_fps', 'warn', 'Technical', 'Average client FPS below 45', `Global average FPS is ${technical.client.avgFps} FPS with ${technical.client.fpsDrops} drops.`, `${technical.client.avgFps} FPS`)
  }
  if (technical.network.p95LatencyMs >= 160) {
    push('high_latency', 'warn', 'Network', 'High P95 network latency', `P95 round-trip latency reached ${technical.network.p95LatencyMs}ms.`, `${technical.network.p95LatencyMs}ms`)
  }
  if (technical.backend.apiErrorRatePct >= 3 && technical.backend.apiRequestVolume >= 20) {
    push('api_errors', 'crit', 'Backend', 'API error rate spike', `${technical.backend.apiErrorRatePct}% of API requests returned 5xx/error responses.`, `${technical.backend.apiErrorRatePct}%`)
  }
  if (featureAnalytics.rageClicks >= 5) {
    push('rage_clicks', 'warn', 'UX', 'Repeated ineffective UI clicks (rage clicks)', `${featureAnalytics.rageClicks} rage-click events detected in UI.`, `${featureAnalytics.rageClicks} clicks`)
  }

  // Security & Monetization Alerts
  if (security.reportsOpen > 0) {
    push('open_reports', 'warn', 'Security', 'Open player moderation reports', `${security.reportsOpen} report(s) awaiting admin review.`, `${security.reportsOpen} open`)
  }
  if (monetization.funnel.refundRatePct >= 8) {
    push('refund_spike', 'crit', 'Monetization', 'Elevated refund rate', `Refund rate is ${monetization.funnel.refundRatePct}%.`, `${monetization.funnel.refundRatePct}%`)
  }

  // Positive Opportunity Signals
  if (globalMetrics.dailyGrowthRate >= 20 && globalMetrics.dau >= 3) {
    push('high_growth', 'ok', 'Opportunity', 'Strong daily player engagement surge', `DAU grew +${globalMetrics.dailyGrowthRate}% over the last 24h.`, `+${globalMetrics.dailyGrowthRate}%`)
  }
  if (versions.length && versions[0].adoptionPct >= 90) {
    push('version_adopted', 'ok', 'Release', `Game v${versions[0].version} cleanly adopted`, `${versions[0].adoptionPct}% of sessions running latest build with ${versions[0].crashRatePct}% crash rate.`, `${versions[0].adoptionPct}%`)
  }

  const critCount = alerts.filter((a) => a.severity === 'crit').length
  const warnCount = alerts.filter((a) => a.severity === 'warn').length
  const healthScore = Math.max(0, Math.min(100, 100 - critCount * 16 - warnCount * 6))

  const dailySummary = {
    date: new Date(now).toISOString().slice(0, 10),
    healthScore,
    status: healthScore >= 85 ? 'Healthy' : healthScore >= 65 ? 'Needs Attention' : 'Degraded',
    headline: `Health ${healthScore}/100 · ${globalMetrics.dau} DAU (${globalMetrics.dailyGrowthRate >= 0 ? '+' : ''}${globalMetrics.dailyGrowthRate}%), ${realtime.currentlyOnline} live online, ${technical.client.avgFps || '—'} avg FPS, ${critCount} critical / ${warnCount} warning alert(s).`,
    highlights: [
      `Active population: ${globalMetrics.dau} DAU / ${globalMetrics.wau} WAU / ${globalMetrics.mau} MAU (Stickiness ${globalMetrics.dauMauRatio}%).`,
      `Onboarding activation: ${globalMetrics.registeredToActivatedRate}% of registered players completed a match.`,
      `Performance & stability: ${technical.client.avgFps || 0} avg FPS, ${technical.client.crashRatePct}% crash rate, ${technical.backend.apiErrorRatePct}% API error rate.`,
      `Competitive health: ${matchmaking.matchRate}% match rate (${matchmaking.avgWaitSec}s avg wait), ${balance.unbalancedMaps.length} unbalanced map(s).`
    ]
  }

  const weeklySummary = {
    week: weekKey(now),
    wau: globalMetrics.wau,
    weeklyGrowthRate: globalMetrics.weeklyGrowthRate,
    d7Retention: retention.days.d7?.rate ?? 0,
    weeklyChurnRate: churn.weeklyChurnRate,
    weeklyRevenueUsd: monetization.revenue.weeklyRevenue,
    topMap: [...maps].sort((a, b) => b.matches - a.matches)[0]?.map || 'drydock',
    topWeapon: balance.weapons[0]?.name || '—',
    activeAlerts: critCount + warnCount
  }

  return {
    healthScore,
    criticalCount: critCount,
    warningCount: warnCount,
    totalRulesEvaluated: 36,
    items: alerts,
    dailySummary,
    weeklySummary
  }
}
