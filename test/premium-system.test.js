import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_FREE_DAILY_MATCHES,
  DEFAULT_PREMIUM_SETTINGS,
  PREMIUM_PERKS,
  computeDailyMatchAllowance,
  formatResetCountdown,
  isPremiumGatingActive,
  nextUtcMidnight,
  normalizePremiumSettings,
  utcDayKey
} from '../shared/premium.js'
import {
  ADMIN_SPECIAL_KNIFE_ID,
  DEFAULT_KNIFE_ID,
  PREMIUM_KNIFE_ID,
  isKnifeUnlocked,
  knifeUnlockState,
  sanitizeUnlockedKnife,
  unlockedKnives
} from '../shared/knives.js'
import { renderAdminHtml } from '../server/admin-page.js'
import { localRooms } from '../scripts/rooms-local.mjs'

test('Premium allowance math enforces 6/day for freemium, unlimited for Premium/Admin, and opens when universal toggle is OFF', () => {
  assert.equal(DEFAULT_FREE_DAILY_MATCHES, 6)
  assert.equal(DEFAULT_PREMIUM_SETTINGS.enabled, true)
  assert.ok(PREMIUM_PERKS.length >= 4)

  const fixedNow = Date.UTC(2026, 11, 10, 18, 30, 0)
  assert.equal(utcDayKey(fixedNow), '2026-12-10')
  const nextMid = nextUtcMidnight(fixedNow)
  assert.equal(utcDayKey(nextMid), '2026-12-11')
  assert.equal(formatResetCountdown(nextMid, fixedNow), '5h 30m')

  // Freemium progression 0..6
  const a0 = computeDailyMatchAllowance({ usedToday: 0, now: fixedNow })
  assert.equal(a0.allowed, true)
  assert.equal(a0.unlimited, false)
  assert.equal(a0.enforced, true)
  assert.equal(a0.remaining, 6)
  assert.equal(a0.limit, 6)

  const a5 = computeDailyMatchAllowance({ usedToday: 5, now: fixedNow })
  assert.equal(a5.allowed, true)
  assert.equal(a5.remaining, 1)

  const a6 = computeDailyMatchAllowance({ usedToday: 6, now: fixedNow })
  assert.equal(a6.allowed, false)
  assert.equal(a6.remaining, 0)
  assert.equal(a6.reason, 'daily_limit_reached')

  // Premium & Admin accounts are always unlimited
  const prem = computeDailyMatchAllowance({ isPremium: true, usedToday: 42, now: fixedNow })
  assert.equal(prem.allowed, true)
  assert.equal(prem.unlimited, true)
  assert.equal(prem.remaining, null)
  assert.equal(prem.reason, 'premium')

  const adm = computeDailyMatchAllowance({ isAdmin: true, usedToday: 99, now: fixedNow })
  assert.equal(adm.allowed, true)
  assert.equal(adm.unlimited, true)
  assert.equal(adm.reason, 'admin')

  // Universal toggle OFF unlocks unlimited matches for freemium accounts
  const closed = computeDailyMatchAllowance({
    isPremium: false,
    premiumSystemEnabled: false,
    usedToday: 25,
    now: fixedNow
  })
  assert.equal(closed.allowed, true)
  assert.equal(closed.unlimited, true)
  assert.equal(closed.enforced, false)
  assert.equal(closed.reason, 'system_disabled')

  // Settings normalization clamps daily limit safely
  assert.deepEqual(normalizePremiumSettings({ enabled: false, dailyFreeMatchLimit: 999 }), {
    enabled: false,
    dailyFreeMatchLimit: 100,
    updatedAt: 0
  })
  assert.deepEqual(normalizePremiumSettings({ enabled: '0', dailyFreeMatchLimit: 0 }), {
    enabled: false,
    dailyFreeMatchLimit: 1,
    updatedAt: 0
  })
})

test('Universal Premium toggle opens/closes Premium knife gating while keeping Admin-only relic protected', () => {
  assert.equal(isPremiumGatingActive({}), true)
  assert.equal(isPremiumGatingActive({ premiumSystemEnabled: true }), true)
  assert.equal(isPremiumGatingActive({ premiumSystemEnabled: false }), false)

  // Toggle ON -> Karambit locked for free player, unlocked for Premium
  assert.equal(isKnifeUnlocked(PREMIUM_KNIFE_ID, { isPremium: false, premiumSystemEnabled: true }), false)
  assert.equal(isKnifeUnlocked(PREMIUM_KNIFE_ID, { isPremium: true, premiumSystemEnabled: true }), true)

  // Toggle OFF -> Karambit unlocked for free player; Admin-only Sovereign Void stays locked!
  const openCtx = { isPremium: false, isAdmin: false, premiumSystemEnabled: false }
  assert.equal(isKnifeUnlocked(PREMIUM_KNIFE_ID, openCtx), true)
  assert.equal(knifeUnlockState(PREMIUM_KNIFE_ID, openCtx).badge, 'FREE ACCESS')
  assert.ok(unlockedKnives(openCtx).includes(PREMIUM_KNIFE_ID))
  assert.equal(isKnifeUnlocked(ADMIN_SPECIAL_KNIFE_ID, openCtx), false)
  assert.equal(sanitizeUnlockedKnife(PREMIUM_KNIFE_ID, openCtx), PREMIUM_KNIFE_ID)
})

test('Admin telemetry page includes universal Premium toggle, per-account switches, and valid inline JS', () => {
  const html = renderAdminHtml()
  const m = html.match(/<script>([\s\S]*?)<\/script>/)
  assert.ok(m && m[1], 'admin page contains inline script')
  new Function(m[1]) // throws if any syntax error exists
  assert.ok(html.includes('id="prem-top-sw"'), 'topbar universal premium toggle exists')
  assert.ok(html.includes('data-prem-universal'), 'overview universal premium card toggle exists')
  assert.ok(html.includes('data-prem-limit-save'), 'daily limit save button exists')
  assert.ok(html.includes('data-row-prem'), 'per-account premium toggle switch exists in players table')
  assert.ok(html.includes('id="dr-prem-sw"'), 'per-account premium toggle switch exists in inspector drawer')
  assert.ok(html.includes('reset_daily_matches'), 'daily match counter reset action exists in inspector drawer')
})

test('E2E Miniflare: universal toggle, 6/day freemium cap, unlimited Premium accounts, and live WS propagation', async (t) => {
  const ADMIN_TOKEN = 'prem-test-secret-42'
  const runtime = await localRooms(false, { ADMIN_TOKEN })
  const sockets = []
  t.after(async () => {
    for (const ws of sockets) {
      try {
        ws.close(1000)
      } catch {}
    }
    await runtime.dispose()
  })

  const base = (await runtime.ready).origin
  const wsBase = base.replace('http:', 'ws:')
  const freeKey = '11112222333344445555666677778888'
  const premKey = '9999aaaabbbbccccddddeeeeffff0000'
  const adminHeaders = { 'Content-Type': 'application/json', 'X-Admin-Token': ADMIN_TOKEN }

  // 1. Admin endpoint rejects unauthorized calls and exposes default 6/day enabled settings
  const unauthGet = await fetch(base + '/api/admin/premium-settings')
  assert.equal(unauthGet.status, 401)
  const initSetRes = await fetch(base + '/api/admin/premium-settings', { headers: adminHeaders })
  assert.equal(initSetRes.status, 200)
  const initSet = await initSetRes.json()
  assert.equal(initSet.premiumSystem.enabled, true)
  assert.equal(initSet.premiumSystem.dailyFreeMatchLimit, 6)

  // Seed both profiles
  await fetch(base + '/api/hub/profile', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: freeKey, name: 'FreemiumAce' })
  })
  await fetch(base + '/api/hub/profile', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: premKey, name: 'PremiumVIP' })
  })

  // Connect hub WebSocket for freeKey to verify live updates & queue-error enforcement
  const hubMessages = []
  const hubWs = await new Promise((resolve, reject) => {
    const ws = new WebSocket(`${wsBase}/api/hub/socket?key=${freeKey}&name=FreemiumAce`)
    sockets.push(ws)
    ws.onmessage = ({ data }) => {
      const msg = JSON.parse(data)
      hubMessages.push(msg)
      if (msg.t === 'presence') resolve(ws)
    }
    ws.onerror = reject
  })
  assert.equal(hubMessages[0].premiumSystem.enabled, true)
  assert.equal(hubMessages[0].profile.dailyMatches.used, 0)
  assert.equal(hubMessages[0].profile.dailyMatches.remaining, 6)

  // 2. Freemium account plays 6 matches (and re-entering an already-recorded matchRef is idempotent!)
  for (let i = 1; i <= 6; i++) {
    const res = await fetch(base + '/api/hub/match/enter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: freeKey, mode: 'rivals', matchRef: `rivals-match-${i}` })
    })
    assert.equal(res.status, 200, `match #${i} should be allowed`)
    const data = await res.json()
    assert.equal(data.dailyMatches.used, i)
    assert.equal(data.dailyMatches.remaining, 6 - i)
  }
  // Duplicate matchRef must NOT consume an extra slot or fail
  const dupRes = await fetch(base + '/api/hub/match/enter', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: freeKey, mode: 'rivals', matchRef: 'rivals-match-6' })
  })
  assert.equal(dupRes.status, 200)
  const dupData = await dupRes.json()
  assert.equal(dupData.alreadyEntered, true)
  assert.equal(dupData.dailyMatches.used, 6)

  // 3. Match #7 is BLOCKED across /api/hub/match/enter, /api/arenas, Hub queue, and ArenaRoom player join!
  const blockedEnter = await fetch(base + '/api/hub/match/enter', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: freeKey, mode: 'rivals', matchRef: 'rivals-match-7' })
  })
  assert.equal(blockedEnter.status, 403)
  const blockedData = await blockedEnter.json()
  assert.equal(blockedData.code, 'daily-limit-reached')
  assert.equal(blockedData.dailyMatches.used, 6)
  assert.equal(blockedData.dailyMatches.allowed, false)

  const blockedRoomCreate = await fetch(base + '/api/arenas?map=drydock', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'friendly', map: 'drydock', playerKey: freeKey })
  })
  assert.equal(blockedRoomCreate.status, 403)
  const blockedRoomData = await blockedRoomCreate.json()
  assert.equal(blockedRoomData.code, 'daily-limit-reached')

  // Hub queue sends queue-error with daily-limit-reached
  const qErrPromise = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('timed out waiting for queue-error')), 4000)
    const onMsg = ({ data }) => {
      const msg = JSON.parse(data)
      if (msg.t === 'queue-error') {
        clearTimeout(timeout)
        hubWs.removeEventListener('message', onMsg)
        resolve(msg)
      }
    }
    hubWs.addEventListener('message', onMsg)
  })
  hubWs.send(JSON.stringify({ t: 'queue', mode: 'friendly', map: 'drydock' }))
  const qErr = await qErrPromise
  assert.equal(qErr.code, 'daily-limit-reached')
  assert.equal(qErr.dailyMatches.used, 6)

  // Create room as premKey (allowed), then verify capped freeKey is rejected with 4029 as player, but ALLOWED as spectator!
  const roomCreate = await fetch(base + '/api/arenas?map=drydock', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'friendly', map: 'drydock', playerKey: premKey })
  })
  assert.equal(roomCreate.status, 201)
  const { code } = await roomCreate.json()

  const playerClose = await new Promise((resolve) => {
    const ws = new WebSocket(`${wsBase}/api/arenas/${code}/socket?maps=4&arsenal=2&key=${freeKey}&name=FreemiumAce`)
    sockets.push(ws)
    ws.onclose = (ev) => resolve({ code: ev.code, reason: ev.reason })
  })
  assert.equal(playerClose.code, 4029, 'capped freemium player closed with 4029')

  const specOk = await new Promise((resolve, reject) => {
    const ws = new WebSocket(`${wsBase}/api/arenas/${code}/socket?maps=4&arsenal=2&spectate=1`)
    sockets.push(ws)
    ws.onmessage = ({ data }) => {
      const msg = JSON.parse(data)
      if (msg.t === 'welcome' && msg.spectating) resolve(true)
    }
    ws.onerror = reject
  })
  assert.equal(specOk, true, 'spectating remains allowed even at daily match cap')

  // 4. Admin toggles premKey to Premium -> plays 8 matches unlimited & unlocks Karambit · Solar Fade!
  const grantPremRes = await fetch(base + '/api/admin/player/entitlements', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ playerKey: premKey, action: 'set_premium', active: true })
  })
  assert.equal(grantPremRes.status, 200)
  const grantPremData = await grantPremRes.json()
  assert.equal(grantPremData.profile.isPremium, true)
  assert.equal(grantPremData.profile.dailyMatches.unlimited, true)
  assert.ok(grantPremData.profile.unlockedKnives.includes(PREMIUM_KNIFE_ID))

  for (let i = 1; i <= 8; i++) {
    const res = await fetch(base + '/api/hub/match/enter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: premKey, mode: 'competitive', matchRef: `prem-match-${i}` })
    })
    assert.equal(res.status, 200, `premium match #${i} should be unlimited`)
    const data = await res.json()
    assert.equal(data.dailyMatches.unlimited, true)
    assert.equal(data.dailyMatches.used, i)
  }

  // 5. Admin flips Universal Premium Toggle OFF -> capped freeKey immediately unlocks unlimited matches & Karambit!
  const livePresenceAfterClose = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('no presence broadcast on toggle OFF')), 4000)
    const onMsg = ({ data }) => {
      const msg = JSON.parse(data)
      if (msg.t === 'presence' && msg.premiumSystem?.enabled === false && msg.profile) {
        clearTimeout(timeout)
        hubWs.removeEventListener('message', onMsg)
        resolve(msg)
      }
    }
    hubWs.addEventListener('message', onMsg)
  })
  const toggleOffRes = await fetch(base + '/api/admin/premium-settings', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ enabled: false })
  })
  assert.equal(toggleOffRes.status, 200)
  const toggleOffData = await toggleOffRes.json()
  assert.equal(toggleOffData.premiumSystem.enabled, false)

  const pushedOff = await livePresenceAfterClose
  assert.equal(pushedOff.profile.premiumSystemEnabled, false)
  assert.equal(pushedOff.profile.dailyMatches.unlimited, true)
  assert.equal(pushedOff.profile.dailyMatches.allowed, true)
  assert.ok(pushedOff.profile.unlockedKnives.includes(PREMIUM_KNIFE_ID), 'Karambit unlocked for free player when universal toggle is OFF')

  // Freemium player can now play match #7 and equip Karambit · Solar Fade!
  const match7Open = await fetch(base + '/api/hub/match/enter', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: freeKey, mode: 'rivals', matchRef: 'rivals-match-7' })
  })
  assert.equal(match7Open.status, 200)

  const equipOpen = await fetch(base + '/api/hub/profile', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: freeKey, knife: PREMIUM_KNIFE_ID })
  })
  assert.equal(equipOpen.status, 200)
  const equipOpenData = await equipOpen.json()
  assert.equal(equipOpenData.profile.loadout.knife, PREMIUM_KNIFE_ID)

  // 6. Admin flips Universal Premium Toggle BACK ON -> freeKey re-capped & Karambit re-sanitized to tactical!
  const toggleOnRes = await fetch(base + '/api/admin/premium-settings', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ enabled: true, dailyFreeMatchLimit: 6 })
  })
  assert.equal(toggleOnRes.status, 200)

  const match8Blocked = await fetch(base + '/api/hub/match/enter', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: freeKey, mode: 'rivals', matchRef: 'rivals-match-8' })
  })
  assert.equal(match8Blocked.status, 403)
  const statusFree = await (await fetch(`${base}/api/hub/status?key=${freeKey}`)).json()
  assert.equal(statusFree.profile.loadout.knife, DEFAULT_KNIFE_ID, 'Karambit re-locked to tactical when universal toggle turned back ON')
  assert.equal(statusFree.profile.dailyMatches.allowed, false)

  // 7. Admin overview reports accurate Premium system metrics & per-player daily usage
  const ovRes = await fetch(base + '/api/admin/overview?range=7d', { headers: adminHeaders })
  assert.equal(ovRes.status, 200)
  const ov = await ovRes.json()
  assert.equal(ov.premiumSystem.enabled, true)
  assert.equal(ov.premiumSystem.dailyFreeMatchLimit, 6)
  assert.equal(ov.premiumSystem.premiumAccounts, 1)
  assert.equal(ov.premiumSystem.freemiumAccounts, 1)
  assert.equal(ov.premiumSystem.atCapToday, 1)
  const freeRow = ov.players.find((p) => p.key === freeKey)
  const premRow = ov.players.find((p) => p.key === premKey)
  assert.equal(freeRow.isPremium, false)
  assert.equal(freeRow.atDailyCap, true)
  assert.equal(freeRow.matchesToday, 7)
  assert.equal(premRow.isPremium, true)
  assert.equal(premRow.atDailyCap, false)
  assert.equal(premRow.matchesToday, 8)

  // 8. Admin resets freeKey daily matches -> immediately allowed again!
  const resetRes = await fetch(base + '/api/admin/player/entitlements', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ playerKey: freeKey, action: 'reset_daily_matches' })
  })
  assert.equal(resetRes.status, 200)
  const resetData = await resetRes.json()
  assert.equal(resetData.profile.dailyMatches.used, 0)
  assert.equal(resetData.profile.dailyMatches.allowed, true)
})
