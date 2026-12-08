import test from 'node:test'
import assert from 'node:assert/strict'
import { localRooms } from '../scripts/rooms-local.mjs'
import {
  flushTelemetry,
  initTelemetry,
  setTelemetryActivity,
  setTelemetryIdentity,
  setTelemetryPage,
  trackEvent
} from '../src/analytics-client.js'

test('analytics-client safely no-ops outside browser environments', () => {
  assert.doesNotThrow(() => {
    initTelemetry({ entryMode: 'arena', playerKey: 'testkey1234567890', playerName: 'Tester', quality: 'high' })
    setTelemetryIdentity({ playerKey: 'testkey1234567890', playerName: 'Tester2', quality: 'medium' })
    setTelemetryActivity('gameplay')
    setTelemetryPage('in_match')
    trackEvent('arena_enter', { map: 'alpine', mode: 'competitive', value: 1, meta: { ok: true } })
    flushTelemetry(true)
  })
})

test('25-domain Admin telemetry platform works end-to-end across ingest, funnels, retention, churn, match/player inspectors, billing, moderation, alerts, and exports', async (t) => {
  const runtime = await localRooms()
  const sockets = []
  t.after(async () => {
    await Promise.all(
      sockets.map(
        (ws) =>
          new Promise((resolve) => {
            if (ws.readyState !== WebSocket.OPEN) return resolve()
            ws.addEventListener('close', resolve, { once: true })
            ws.close(1000)
          })
      )
    )
    await runtime.dispose()
  })

  const base = (await runtime.ready).origin
  const wsBase = base.replace('http:', 'ws:')

  // 1. Standalone /admin dashboard serves clean HTML with noindex header & valid JS
  const adminRes = await fetch(`${base}/admin`)
  assert.equal(adminRes.status, 200)
  assert.match(adminRes.headers.get('content-type') || '', /text\/html/i)
  assert.match(adminRes.headers.get('x-robots-tag') || '', /noindex/i)
  const adminHtml = await adminRes.text()
  assert.match(adminHtml, /Nightshift Telemetry/i)
  assert.match(adminHtml, /\/api\/admin\/overview/)
  const scriptMatch = adminHtml.match(/<script>([\s\S]*?)<\/script>/)
  assert.ok(scriptMatch, 'admin page should include inline dashboard script')
  assert.doesNotThrow(() => new Function(scriptMatch[1]))

  const adminSlash = await fetch(`${base}/admin/`)
  assert.equal(adminSlash.status, 200)

  // 2. Reject invalid telemetry ingest payloads
  const badJson = await fetch(`${base}/api/telemetry/ingest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{broken'
  })
  assert.equal(badJson.status, 400)

  const missingSid = await fetch(`${base}/api/telemetry/ingest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ events: [{ event: 'page_load' }] })
  })
  assert.equal(missingSid.status, 400)

  // 3. Connect a real player via MatchHub WebSocket to create profile + live presence
  const keyAlpha = '11111111111111111111111111111111'
  const ws = new WebSocket(`${wsBase}/api/hub/socket?key=${keyAlpha}&name=Vanguard`)
  sockets.push(ws)
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('hub ws timeout')), 5000)
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data)
      if (m.t === 'presence') {
        clearTimeout(timer)
        resolve(m)
      }
    }
    ws.onerror = (err) => {
      clearTimeout(timer)
      reject(err)
    }
  })

  // 4. Ingest 4 distinct sessions covering funnel dropoffs, gameplay, tech, UI, social, and security signals
  const now = Date.now()
  const postBatch = async (body, headers = {}) => {
    const res = await fetch(`${base}/api/telemetry/ingest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body)
    })
    assert.equal(res.status, 202)
    return res.json()
  }

  const r1 = await postBatch({
    sessionId: 'sess_city_only_01',
    entryMode: 'city',
    device: 'mobile',
    os: 'iOS',
    browser: 'Safari',
    screen: '390x844@3x',
    timezone: 'America/New_York',
    language: 'en-US',
    referrer: 'reddit.com',
    events: [
      { event: 'page_load', at: now - 40000 },
      { event: 'city_enter', mode: 'city', at: now - 39000 },
      { event: 'unknown_hack_event', at: now - 38000 }
    ]
  })
  assert.equal(r1.ok, true)
  assert.equal(r1.accepted, 2)

  const r2 = await postBatch({
    sessionId: 'sess_home_only_02',
    entryMode: 'arena',
    device: 'desktop',
    os: 'Windows',
    browser: 'Chrome',
    screen: '1920x1080@1x',
    quality: 'medium',
    events: [
      { event: 'page_load', at: now - 35000 },
      { event: 'arena_enter', map: 'drydock', at: now - 34000 },
      { event: 'map_select', map: 'blackwater', at: now - 30000 }
    ]
  })
  assert.equal(r2.accepted, 3)

  const r3 = await postBatch({
    sessionId: 'sess_queue_drop_03',
    entryMode: 'arena',
    device: 'desktop',
    os: 'macOS',
    browser: 'Chrome',
    quality: 'high',
    events: [
      { event: 'page_load', at: now - 30000 },
      { event: 'arena_enter', map: 'alpine', at: now - 29000 },
      { event: 'queue_start', map: 'alpine', mode: 'competitive', at: now - 25000 },
      { event: 'queue_cancel', map: 'alpine', mode: 'competitive', value: 12, at: now - 13000 }
    ]
  })
  assert.equal(r3.accepted, 4)

  const r4 = await postBatch({
    sessionId: 'sess_full_match_04',
    playerKey: keyAlpha,
    playerName: 'Vanguard',
    entryMode: 'arena',
    device: 'desktop',
    os: 'macOS',
    browser: 'Safari',
    screen: '2560x1440@2x',
    timezone: 'Europe/Istanbul',
    language: 'tr-TR',
    gameVersion: '1.5.0',
    quality: 'high',
    events: [
      { event: 'page_load', at: now - 120000 },
      { event: 'perf_load', value: 840, meta: { ttiMs: 620 }, at: now - 119500 },
      { event: 'arena_enter', map: 'alpine', at: now - 119000 },
      { event: 'profile_ready', map: 'alpine', at: now - 118000 },
      { event: 'queue_start', map: 'alpine', mode: 'competitive', at: now - 110000 },
      { event: 'match_found', map: 'alpine', mode: 'competitive', value: 8, at: now - 102000 },
      { event: 'match_start', map: 'alpine', mode: 'rivals', at: now - 100000 },
      { event: 'market_open', map: 'alpine', mode: 'rivals', at: now - 95000 },
      { event: 'weapon_buy', map: 'alpine', mode: 'rivals', value: 1, meta: { weapon: 'AK-47' }, at: now - 94000 },
      { event: 'weapon_kill', map: 'alpine', mode: 'rivals', value: 1, meta: { weapon: 'AK-47', head: true }, at: now - 85000 },
      { event: 'nade_throw', map: 'alpine', mode: 'rivals', meta: { type: 'smoke' }, at: now - 80000 },
      { event: 'nade_throw', map: 'alpine', mode: 'rivals', meta: { type: 'frag' }, at: now - 75000 },
      { event: 'bomb_plant', map: 'alpine', mode: 'rivals', meta: { site: 'A' }, at: now - 60000 },
      { event: 'bomb_defuse', map: 'alpine', mode: 'rivals', meta: { site: 'A' }, at: now - 45000 },
      { event: 'round_complete', map: 'alpine', mode: 'rivals', value: 52, meta: { round: 1, sideWon: 'def', bombState: 'defused' }, at: now - 44000 },
      { event: 'fps_sample', map: 'alpine', mode: 'rivals', value: 118, meta: { minFps: 94, quality: 'high' }, at: now - 30000 },
      { event: 'net_latency', map: 'alpine', value: 42, meta: { jitter: 6 }, at: now - 25000 },
      { event: 'invite_copied', map: 'alpine', meta: { code: 'ABCD1234' }, at: now - 20000 },
      { event: 'cosmetic_equipped', meta: { kind: 'finish', id: 'gold' }, at: now - 18000 },
      { event: 'heartbeat', meta: { gameplaySec: 95, queueSec: 8, menuSec: 20, inactiveSec: 0 }, at: now - 10000 },
      {
        event: 'match_complete',
        map: 'alpine',
        mode: 'rivals',
        value: 95,
        meta: {
          score: '5-2',
          winner: 0,
          won: true,
          rounds: 7,
          frags: 11,
          deaths: 4,
          plants: 1,
          defuses: 1,
          detonations: 0,
          bots: 7
        },
        at: now - 5000
      }
    ]
  })
  assert.equal(r4.accepted, 21)

  // 5. Record a billing transaction & subscription + a moderation report + warn action
  const billRes = await fetch(`${base}/api/admin/billing`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      kind: 'subscription_start',
      playerKey: keyAlpha,
      planId: 'pro_monthly',
      planName: 'Nightshift Pro',
      productName: 'Nightshift Pro Monthly',
      grossCents: 999,
      netCents: 920,
      status: 'succeeded',
      country: 'US',
      rankId: 'silver'
    })
  })
  assert.equal(billRes.status, 201)

  const modReportRes = await fetch(`${base}/api/admin/moderation`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'report',
      reporterKey: '22222222222222222222222222222222',
      targetKey: keyAlpha,
      category: 'smurf',
      details: 'Suspicious aim test'
    })
  })
  assert.equal(modReportRes.status, 200)

  // 6. Verify all 25 domains in /api/admin/overview
  const ovRes = await fetch(`${base}/api/admin/overview?range=7d`)
  assert.equal(ovRes.status, 200)
  const ov = await ovRes.json()

  assert.equal(ov.domainsCatalog.length, 25)
  assert.equal(ov.range, '7d')
  assert.ok(ov.presence.activeUsers >= 1)
  assert.equal(ov.kpis.activeSessions, 4)
  assert.equal(ov.kpis.totalPlants, 1)
  assert.equal(ov.kpis.totalDefuses, 1)
  assert.equal(ov.kpis.avgFps, 118)

  // Core 6-step conversion funnel: 4 -> 3 -> 2 -> 1 -> 1 -> 1
  assert.deepEqual(ov.funnels.core.map((s) => s.count), [4, 3, 2, 1, 1, 1])

  // Account Types & States Funnel
  assert.ok(ov.accountFunnel, 'accountFunnel present in overview')
  assert.equal(ov.accountFunnel.steps.length, 7)
  assert.equal(ov.accountFunnel.byType.length, 3)
  assert.equal(ov.accountFunnel.byState.length, 9)
  assert.ok(ov.accountFunnel.summary.totalProfiles >= 1)
  assert.ok(ov.players.every((p) => ['clerk', 'local', 'guest'].includes(p.accountType) && typeof p.accountState === 'string'))

  // Matchmaking (Domain 12)
  assert.equal(ov.funnels.matchmaking.started, 2)
  assert.equal(ov.funnels.matchmaking.matched, 1)
  assert.equal(ov.funnels.matchmaking.cancelled, 1)
  assert.equal(ov.matchmaking.avgWaitSec, 8)
  assert.equal(ov.matchmaking.p95WaitSec, 8)

  // Playtime (Domain 4), Retention (Domain 5), Churn (Domain 6), Segments (Domain 8)
  assert.equal(ov.playtime.lifetimeGameplaySec, 95)
  assert.equal(ov.retention.curve.length, 10)
  assert.equal(ov.churn.signals.length, 33)
  assert.equal(ov.segments.rows.length, 21)

  // Maps & Balance (Domains 13 & 14)
  const alpine = ov.maps.find((m) => m.map === 'alpine')
  assert.ok(alpine)
  assert.equal(alpine.matches, 1)
  assert.equal(alpine.plants, 1)
  assert.equal(alpine.defuses, 1)
  assert.equal(alpine.avgFps, 118)
  assert.equal(ov.weapons[0].label, 'AK-47')
  assert.equal(ov.balance.weapons[0].kills, 1)

  // Monetization (Domain 15), Social (Domain 19), Tech (Domain 21), Security (Domain 22), Versions (Domain 23), Alerts (Domain 25)
  assert.equal(ov.monetization.revenue.lifetimeGross, 9.99)
  assert.equal(ov.monetization.revenue.mrr, 9.99)
  assert.equal(ov.monetization.subscriptions.active, 1)
  assert.equal(ov.social.invitationsSent, 1)
  assert.equal(ov.technical.client.avgGameLoadMs, 840)
  assert.equal(ov.technical.network.avgLatencyMs, 42)
  assert.equal(ov.security.reportsOpen, 1)
  assert.ok(ov.versions.some((v) => v.version === '1.5.0'))
  assert.equal(ov.alerts.totalRulesEvaluated, 36)
  assert.ok(ov.alerts.dailySummary.headline.includes('Health'))

  // 7. Deep Player Inspector (Domains 1, 9, 6, 16, 24)
  const plRes = await fetch(`${base}/api/admin/player?key=${keyAlpha}`)
  assert.equal(plRes.status, 200)
  const pl = await plRes.json()
  assert.equal(pl.playerInfo.playerId, keyAlpha)
  assert.equal(pl.playerInfo.timezone, 'Europe/Istanbul')
  assert.equal(pl.playerInfo.language, 'tr-TR')
  assert.equal(pl.playerInfo.tierStatus, 'premium')
  assert.equal(pl.summary.favoriteMap, 'alpine')
  assert.equal(pl.summary.favoriteWeapon, 'AK-47')
  assert.equal(pl.summary.avgFps, 118)
  assert.equal(pl.summary.avgLatencyMs, 42)
  assert.equal(pl.financial.lifetimeSpendingUsd, 9.2)
  assert.equal(pl.financial.paymentStatus, 'active_subscriber')
  assert.ok(pl.events.length >= 20)

  // 8. Deep Match Inspector (Domain 10)
  assert.ok(ov.recentMatches.length >= 1)
  const matchRes = await fetch(`${base}/api/admin/match?id=${ov.recentMatches[0].id}`)
  assert.equal(matchRes.status, 200)
  const matchDetail = await matchRes.json()
  assert.equal(matchDetail.map, 'alpine')
  assert.equal(matchDetail.score, '5-2')
  assert.equal(matchDetail.terminationReason, 'completed')

  // 9. Multi-dataset CSV & JSON exports
  for (const ds of ['players', 'matches', 'events']) {
    const csvRes = await fetch(`${base}/api/admin/export?format=csv&range=7d&dataset=${ds}`)
    assert.equal(csvRes.status, 200)
    assert.match(csvRes.headers.get('content-type') || '', /text\/csv/i)
    const csvText = await csvRes.text()
    assert.ok(csvText.split('\n').length >= 2, `CSV for ${ds} should contain header + data`)
  }

  const jsonExportRes = await fetch(`${base}/api/admin/export?format=json&range=7d`)
  assert.equal(jsonExportRes.status, 200)
  const jsonExport = await jsonExportRes.json()
  assert.equal(jsonExport.domainsCatalog.length, 25)
})

test('Guest users on the same device collapse into 1 user across telemetry metrics while registered accounts stay distinct', async (t) => {
  const runtime = await localRooms()
  const sockets = []
  t.after(async () => {
    await Promise.all(
      sockets.map(
        (ws) =>
          new Promise((resolve) => {
            if (ws.readyState !== WebSocket.OPEN) return resolve()
            ws.addEventListener('close', resolve, { once: true })
            ws.close(1000)
          })
      )
    )
    await runtime.dispose()
  })

  const base = (await runtime.ready).origin
  const wsBase = base.replace('http:', 'ws:')
  const now = Date.now()
  const postBatch = async (body, headers = {}) => {
    const res = await fetch(`${base}/api/telemetry/ingest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body)
    })
    assert.equal(res.status, 202)
    return res.json()
  }
  const connectHub = (qs) =>
    new Promise((resolve, reject) => {
      const ws = new WebSocket(`${wsBase}/api/hub/socket?${qs}`)
      sockets.push(ws)
      const timer = setTimeout(() => reject(new Error('hub ws timeout')), 5000)
      ws.onmessage = (e) => {
        const m = JSON.parse(e.data)
        if (m.t === 'presence') {
          clearTimeout(timer)
          resolve({ ws, presence: m })
        }
      }
      ws.onerror = (err) => {
        clearTimeout(timer)
        reject(err)
      }
    })

  // 1. Same device (shared deviceId + IP/hardware fingerprint) connects as TWO different guest keys on MatchHub WS
  const guestA = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
  const guestB = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'
  const guestIncognito = 'cccccccccccccccccccccccccccccccc'
  const otherDeviceGuest = 'dddddddddddddddddddddddddddddddd'
  const sharedDid = 'dev_macbook_primary_001'
  const sharedIpHeaders = { 'CF-Connecting-IP': '198.51.100.42' }

  await connectHub(`key=${guestA}&name=GuestOne&did=${sharedDid}`)
  const secondConn = await connectHub(`key=${guestB}&name=GuestTwo&did=${sharedDid}`)
  assert.equal(
    secondConn.presence.activeUsers,
    1,
    'two guest sockets on the same deviceId count as 1 active user in live presence'
  )

  // 2. Same device generates 4 separate sessions:
  //    - guestA (Arena, sharedDid + sharedIP)
  //    - guestB (Arena after reset, sharedDid + sharedIP)
  //    - anonymous City session (no playerKey, sharedDid + sharedIP)
  //    - guestIncognito (Incognito: DIFFERENT deviceId, SAME IP + macOS + hwScreen + timezone!)
  await postBatch(
    {
      sessionId: 'sess_same_dev_01',
      deviceId: sharedDid,
      playerKey: guestA,
      playerName: 'GuestOne',
      entryMode: 'arena',
      device: 'desktop',
      os: 'macOS',
      browser: 'Chrome',
      screen: '1280x720@2x',
      hwScreen: '1440x900@2x',
      timezone: 'Europe/Istanbul',
      language: 'en-US',
      events: [
        { event: 'page_load', at: now - 50000 },
        { event: 'arena_enter', map: 'drydock', at: now - 49000 },
        { event: 'heartbeat', meta: { menuSec: 25 }, at: now - 45000 }
      ]
    },
    sharedIpHeaders
  )

  await postBatch(
    {
      sessionId: 'sess_same_dev_02',
      deviceId: sharedDid,
      playerKey: guestB,
      playerName: 'GuestTwo',
      entryMode: 'arena',
      device: 'desktop',
      os: 'macOS',
      browser: 'Chrome',
      screen: '1200x680@2x',
      hwScreen: '1440x900@2x',
      timezone: 'Europe/Istanbul',
      language: 'en-US',
      events: [
        { event: 'page_load', at: now - 40000 },
        { event: 'arena_enter', map: 'alpine', at: now - 39000 },
        { event: 'heartbeat', meta: { menuSec: 30 }, at: now - 35000 }
      ]
    },
    sharedIpHeaders
  )

  await postBatch(
    {
      sessionId: 'sess_same_dev_city_03',
      deviceId: sharedDid,
      entryMode: 'city',
      device: 'desktop',
      os: 'macOS',
      browser: 'Chrome',
      screen: '1280x720@2x',
      hwScreen: '1440x900@2x',
      timezone: 'Europe/Istanbul',
      language: 'en-US',
      events: [
        { event: 'page_load', at: now - 30000 },
        { event: 'city_enter', mode: 'city', at: now - 29000 }
      ]
    },
    sharedIpHeaders
  )

  await postBatch(
    {
      sessionId: 'sess_same_dev_incog_04',
      deviceId: 'dev_incognito_ephemeral_99',
      playerKey: guestIncognito,
      playerName: 'GuestIncog',
      entryMode: 'arena',
      device: 'desktop',
      os: 'macOS',
      browser: 'Safari',
      screen: '1320x740@2x',
      hwScreen: '1440x900@2x',
      timezone: 'Europe/Istanbul',
      language: 'en-US',
      events: [
        { event: 'page_load', at: now - 20000 },
        { event: 'arena_enter', map: 'blackwater', at: now - 19000 }
      ]
    },
    sharedIpHeaders
  )

  // 3. A genuinely different device (mobile phone on different IP) SHOULD count as a 2nd distinct guest user
  await postBatch(
    {
      sessionId: 'sess_other_phone_05',
      deviceId: 'dev_iphone_other_002',
      playerKey: otherDeviceGuest,
      playerName: 'PhoneGuest',
      entryMode: 'arena',
      device: 'mobile',
      os: 'iOS',
      browser: 'Safari',
      screen: '390x844@3x',
      hwScreen: '390x844@3x',
      timezone: 'America/New_York',
      language: 'en-US',
      events: [
        { event: 'page_load', at: now - 15000 },
        { event: 'arena_enter', map: 'drydock', at: now - 14000 }
      ]
    },
    { 'CF-Connecting-IP': '203.0.113.77' }
  )

  // 4. Two registered accounts on the EXACT SAME device must remain 2 distinct users
  const reg1 = await fetch(`${base}/api/hub/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: 'SharedPcAlice',
      email: 'alice.shared@example.com',
      password: 'Password123!'
    })
  })
  assert.equal(reg1.status, 201)
  const acct1 = (await reg1.json()).account

  const reg2 = await fetch(`${base}/api/hub/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: 'SharedPcBob',
      email: 'bob.shared@example.com',
      password: 'Password123!'
    })
  })
  assert.equal(reg2.status, 201)
  const acct2 = (await reg2.json()).account

  await postBatch(
    {
      sessionId: 'sess_acct1_same_dev',
      deviceId: sharedDid,
      playerKey: acct1.playerKey,
      playerName: acct1.username,
      entryMode: 'arena',
      device: 'desktop',
      os: 'macOS',
      browser: 'Chrome',
      hwScreen: '1440x900@2x',
      timezone: 'Europe/Istanbul',
      language: 'en-US',
      events: [{ event: 'page_load', at: now - 10000 }]
    },
    sharedIpHeaders
  )
  await postBatch(
    {
      sessionId: 'sess_acct2_same_dev',
      deviceId: sharedDid,
      playerKey: acct2.playerKey,
      playerName: acct2.username,
      entryMode: 'arena',
      device: 'desktop',
      os: 'macOS',
      browser: 'Chrome',
      hwScreen: '1440x900@2x',
      timezone: 'Europe/Istanbul',
      language: 'en-US',
      events: [{ event: 'page_load', at: now - 8000 }]
    },
    sharedIpHeaders
  )

  // 5. Verify telemetry overview:
  //    - 7 total sessions (4 same-device guest + 1 other-device guest + 2 registered accounts)
  //    - ONLY 2 guest users (same-device guests merged into 1, other phone = 1)
  //    - 2 distinct registered accounts = 4 total unique users (NOT 7!)
  const ovRes = await fetch(`${base}/api/admin/overview?range=7d`)
  assert.equal(ovRes.status, 200)
  const ov = await ovRes.json()

  assert.equal(ov.kpis.activeSessions, 7, 'all 7 sessions are still tracked')
  assert.equal(ov.kpis.uniquePlayers, 4, '4 same-device guest sessions collapse to 1 unique player (+ 1 other guest + 2 accounts = 4)')
  assert.equal(ov.kpis.dau, 4, 'DAU counts 4 unique users instead of 7')
  assert.equal(ov.kpis.wau, 4, 'WAU counts 4 unique users')
  assert.equal(ov.kpis.mau, 4, 'MAU counts 4 unique users')
  assert.equal(ov.kpis.totalProfiles, 4, 'totalProfiles collapses same-device guests to 1')
  assert.equal(ov.accountFunnel.summary.guestCount, 2, 'guestCount counts 2 unique guest devices (not 4 guest identities)')
  assert.equal(ov.accountFunnel.summary.accountCount, 2, 'both registered accounts on the same device remain distinct')
  assert.equal(ov.accountFunnel.steps[0].count, 4, 'All Players & Guests funnel step counts 4 unique users')

  // 6. Inspecting ANY merged guest alias key returns the combined 4 sessions across that device!
  const detailRes = await fetch(`${base}/api/admin/player?key=${guestB}`)
  assert.equal(detailRes.status, 200)
  const detail = await detailRes.json()
  assert.equal(detail.summary.sessions, 4, 'Player Inspector combines all 4 same-device guest sessions')
})

test('Telemetry Players Directory flags confirmed bots & suspected automated guests while leaving human users normal', async (t) => {
  const { classifyPlayerTraffic, detectBotUserAgent } = await import('../shared/bot-detect.js')

  // Unit checks on classifier
  assert.equal(detectBotUserAgent('Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)').matched, true)
  assert.equal(detectBotUserAgent('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 HeadlessChrome/124.0.0.0 Safari/537.36').label, 'HeadlessChrome')
  assert.equal(detectBotUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36').matched, false)

  const dcGuest = classifyPlayerTraffic({
    hasAccount: false,
    matches: 0,
    playtimeSec: 1,
    sessionsCount: 1,
    avgFps: 0,
    os: 'Linux',
    browser: 'Chrome',
    asnOrg: 'Amazon.com, Inc.',
    humanInput: false
  })
  assert.equal(dcGuest.isBot, true)
  assert.equal(dcGuest.botStatus, 'suspected')
  assert.equal(dcGuest.botLabel, 'LIKELY BOT')

  const humanGuest = classifyPlayerTraffic({
    hasAccount: false,
    matches: 0,
    playtimeSec: 15,
    sessionsCount: 1,
    avgFps: 60,
    os: 'macOS',
    browser: 'Chrome',
    humanInput: true
  })
  assert.equal(humanGuest.isBot, false)
  assert.equal(humanGuest.botStatus, 'human')
  assert.equal(humanGuest.botLabel, '')

  // End-to-end against MatchHub + AnalyticsStore + /admin UI
  const runtime = await localRooms()
  t.after(async () => {
    await runtime.dispose()
  })
  const base = (await runtime.ready).origin
  const now = Date.now()
  const botKey = '11111111111111111111111111111111'
  const suspectedKey = '22222222222222222222222222222222'
  const humanKey = '33333333333333333333333333333333'

  const postProfile = (key, name, headers = {}) =>
    fetch(`${base}/api/hub/profile`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ key, name })
    })

  // 1. Confirmed crawler/headless bot hitting as Guest
  await postProfile(botKey, 'GuestBot1', {
    'CF-Connecting-IP': '203.0.113.11',
    'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 HeadlessChrome/124.0.0.0 Safari/537.36'
  })
  await fetch(`${base}/api/telemetry/ingest`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'CF-Connecting-IP': '203.0.113.11',
      'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 HeadlessChrome/124.0.0.0 Safari/537.36'
    },
    body: JSON.stringify({
      sessionId: 'sess_headless_bot',
      deviceId: 'dev_bot_0001',
      playerKey: botKey,
      playerName: 'GuestBot1',
      device: 'desktop',
      os: 'Linux',
      browser: 'Chrome',
      screen: '800x600@1x',
      botSignals: { webdriver: true, headless: true, noLanguages: true, humanInput: false },
      events: [{ event: 'page_load', at: now - 1000 }]
    })
  })

  // 2. Suspected automated Guest (Linux / 0 FPS / 0 matches / no human input, normal-looking Chrome UA)
  await postProfile(suspectedKey, 'GuestSuspect', {
    'CF-Connecting-IP': '203.0.113.12',
    'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36'
  })
  await fetch(`${base}/api/telemetry/ingest`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'CF-Connecting-IP': '203.0.113.12',
      'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36'
    },
    body: JSON.stringify({
      sessionId: 'sess_suspected_guest',
      deviceId: 'dev_susp_0002',
      playerKey: suspectedKey,
      playerName: 'GuestSuspect',
      device: 'desktop',
      os: 'Linux',
      browser: 'Chrome',
      screen: '800x600@1x',
      botSignals: { webdriver: false, headless: false, noLanguages: false, humanInput: false },
      events: [{ event: 'page_load', at: now - 1000 }]
    })
  })

  // 3. Real human Guest with mouse/keyboard interaction
  await postProfile(humanKey, 'RealHumanGuest', {
    'CF-Connecting-IP': '203.0.113.13',
    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36'
  })
  await fetch(`${base}/api/telemetry/ingest`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'CF-Connecting-IP': '203.0.113.13',
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36'
    },
    body: JSON.stringify({
      sessionId: 'sess_real_human',
      deviceId: 'dev_human_0003',
      playerKey: humanKey,
      playerName: 'RealHumanGuest',
      device: 'desktop',
      os: 'macOS',
      browser: 'Chrome',
      screen: '1440x900@2x',
      botSignals: { webdriver: false, headless: false, noLanguages: false, humanInput: true },
      events: [
        { event: 'page_load', at: now - 5000 },
        { event: 'fps_sample', at: now - 2000, value: 95 }
      ]
    })
  })

  const ovRes = await fetch(`${base}/api/admin/overview?range=7d`)
  assert.equal(ovRes.status, 200)
  const ov = await ovRes.json()

  const botRow = ov.players.find((p) => p.key === botKey)
  const suspRow = ov.players.find((p) => p.key === suspectedKey)
  const humanRow = ov.players.find((p) => p.key === humanKey)
  assert.ok(botRow && suspRow && humanRow)

  assert.equal(botRow.isBot, true)
  assert.equal(botRow.botStatus, 'bot')
  assert.equal(botRow.botLabel, 'BOT')
  assert.ok(botRow.botSummary.includes('HeadlessChrome'))

  assert.equal(suspRow.isBot, true)
  assert.equal(suspRow.botStatus, 'suspected')
  assert.equal(suspRow.botLabel, 'LIKELY BOT')

  assert.equal(humanRow.isBot, false)
  assert.equal(humanRow.botStatus, 'human')
  assert.equal(humanRow.botLabel, '')

  // Player Inspector exposes bot classification & User-Agent
  const botDetail = await (await fetch(`${base}/api/admin/player?key=${botKey}`)).json()
  assert.equal(botDetail.playerInfo.botStatus, 'bot')
  assert.ok(botDetail.playerInfo.userAgent.includes('HeadlessChrome'))

  // Admin HTML includes bot badge helper & traffic filter; CSV export includes TrafficType
  const adminHtml = await (await fetch(`${base}/admin`)).text()
  assert.ok(adminHtml.includes('botBadgeHtml'))
  assert.ok(adminHtml.includes('id="pl-bot"'))
  assert.ok(adminHtml.includes('BOT · LIKELY'))

  const csvText = await (await fetch(`${base}/api/admin/export?format=csv&range=7d&dataset=players`)).text()
  assert.ok(csvText.startsWith('Callsign,PlayerKey,TrafficType,BotSignals,'))
})
