import test from 'node:test'
import assert from 'node:assert/strict'
import { localRooms } from '../scripts/rooms-local.mjs'
import {
  flushTelemetry,
  initTelemetry,
  setTelemetryIdentity,
  trackEvent
} from '../src/analytics-client.js'

test('analytics-client safely no-ops outside browser environments', () => {
  assert.doesNotThrow(() => {
    initTelemetry({ entryMode: 'arena', playerKey: 'testkey1234567890', playerName: 'Tester', quality: 'high' })
    setTelemetryIdentity({ playerKey: 'testkey1234567890', playerName: 'Tester2', quality: 'medium' })
    trackEvent('arena_enter', { map: 'alpine', mode: 'competitive', value: 1, meta: { ok: true } })
    flushTelemetry(true)
  })
})

test('Admin analytics dashboard, telemetry ingest, funnels, player inspector, and exports work end-to-end', async (t) => {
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

  // 1. Standalone /admin dashboard serves clean HTML with noindex header
  const adminRes = await fetch(`${base}/admin`)
  assert.equal(adminRes.status, 200)
  assert.match(adminRes.headers.get('content-type') || '', /text\/html/i)
  assert.match(adminRes.headers.get('x-robots-tag') || '', /noindex/i)
  const adminHtml = await adminRes.text()
  assert.match(adminHtml, /Nightshift Telemetry/i)
  assert.match(adminHtml, /\/api\/admin\/overview/)
  // Verify inline dashboard JavaScript parses cleanly with zero syntax errors
  const scriptMatch = adminHtml.match(/<script>([\s\S]*?)<\/script>/)
  assert.ok(scriptMatch, 'admin page should include inline dashboard script')
  assert.doesNotThrow(() => new Function(scriptMatch[1]))

  // Trailing slash /admin/ also works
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

  // 4. Ingest 4 distinct sessions representing realistic funnel dropoffs & full gameplay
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

  // Session 1: Landed in City only -> drops after step 1
  const r1 = await postBatch(
    {
      sessionId: 'sess_city_only_01',
      entryMode: 'city',
      device: 'mobile',
      os: 'iOS',
      browser: 'Safari',
      screen: '390x844@3x',
      referrer: 'reddit.com',
      events: [
        { event: 'page_load', at: now - 40000 },
        { event: 'city_enter', mode: 'city', at: now - 39000 },
        { event: 'unknown_hack_event', at: now - 38000 }
      ]
    },
    { 'CF-IPCountry': 'US' }
  )
  assert.equal(r1.ok, true)
  assert.equal(r1.accepted, 2)

  // Session 2: Reached Arena Home & browsed map -> drops after step 2
  const r2 = await postBatch(
    {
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
    },
    { 'CF-IPCountry': 'DE' }
  )
  assert.equal(r2.accepted, 3)

  // Session 3: Queued & cancelled -> drops after step 3
  const r3 = await postBatch(
    {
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
    },
    { 'CF-IPCountry': 'GB' }
  )
  assert.equal(r3.accepted, 4)

  // Session 4: Vanguard plays a full Rivals match on Alpine with weapons, grenades, bomb & FPS
  const r4 = await postBatch(
    {
      sessionId: 'sess_full_match_04',
      playerKey: keyAlpha,
      playerName: 'Vanguard',
      entryMode: 'arena',
      device: 'desktop',
      os: 'macOS',
      browser: 'Safari',
      screen: '2560x1440@2x',
      quality: 'high',
      events: [
        { event: 'page_load', at: now - 120000 },
        { event: 'arena_enter', map: 'alpine', at: now - 119000 },
        { event: 'profile_ready', map: 'alpine', at: now - 118000 },
        { event: 'queue_start', map: 'alpine', mode: 'competitive', at: now - 110000 },
        { event: 'match_found', map: 'alpine', mode: 'competitive', value: 8, at: now - 102000 },
        { event: 'match_start', map: 'alpine', mode: 'rivals', at: now - 100000 },
        { event: 'market_open', map: 'alpine', mode: 'rivals', at: now - 95000 },
        { event: 'weapon_buy', map: 'alpine', mode: 'rivals', value: 1, meta: { weapon: 'AK-47' }, at: now - 94000 },
        { event: 'nade_throw', map: 'alpine', mode: 'rivals', meta: { type: 'smoke' }, at: now - 80000 },
        { event: 'nade_throw', map: 'alpine', mode: 'rivals', meta: { type: 'frag' }, at: now - 75000 },
        { event: 'bomb_plant', map: 'alpine', mode: 'rivals', meta: { site: 'A' }, at: now - 60000 },
        { event: 'bomb_defuse', map: 'alpine', mode: 'rivals', meta: { site: 'A' }, at: now - 45000 },
        {
          event: 'round_complete',
          map: 'alpine',
          mode: 'rivals',
          value: 52,
          meta: { round: 1, sideWon: 'def', bombState: 'defused' },
          at: now - 44000
        },
        {
          event: 'fps_sample',
          map: 'alpine',
          mode: 'rivals',
          value: 118,
          meta: { minFps: 94, quality: 'high' },
          at: now - 30000
        },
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
    },
    { 'CF-IPCountry': 'US' }
  )
  assert.equal(r4.accepted, 15)

  // 5. Verify /api/admin/overview KPIs, Funnels, Maps, Meta & Live Presence
  const ovRes = await fetch(`${base}/api/admin/overview?range=7d`)
  assert.equal(ovRes.status, 200)
  const ov = await ovRes.json()

  assert.equal(ov.range, '7d')
  assert.ok(ov.presence.activeUsers >= 1, 'live MatchHub presence should reflect connected user')
  assert.equal(ov.kpis.activeSessions, 4)
  assert.equal(ov.kpis.totalPlants, 1)
  assert.equal(ov.kpis.totalDefuses, 1)
  assert.equal(ov.kpis.marketOpens, 1)
  assert.equal(ov.kpis.avgFps, 118)
  assert.ok(ov.kpis.dau >= 4)

  // Core 6-step conversion funnel: 4 -> 3 -> 2 -> 1 -> 1 -> 1
  const funnelCounts = ov.funnels.core.map((s) => s.count)
  assert.deepEqual(funnelCounts, [4, 3, 2, 1, 1, 1])
  assert.equal(ov.funnels.core[0].overallRate, 100)
  assert.equal(ov.funnels.core[1].dropoff, 1)
  assert.equal(ov.funnels.core[5].overallRate, 25)

  // Matchmaking funnel
  assert.equal(ov.funnels.matchmaking.started, 2)
  assert.equal(ov.funnels.matchmaking.matched, 1)
  assert.equal(ov.funnels.matchmaking.cancelled, 1)
  assert.equal(ov.funnels.matchmaking.matchRate, 50)
  assert.equal(ov.funnels.matchmaking.avgWaitSec, 8)

  // Map stats for alpine
  const alpine = ov.maps.find((m) => m.map === 'alpine')
  assert.ok(alpine)
  assert.equal(alpine.matches, 1)
  assert.equal(alpine.plants, 1)
  assert.equal(alpine.defuses, 1)
  assert.equal(alpine.avgFps, 118)

  // Weapon & Grenade meta
  assert.equal(ov.weapons[0].label, 'AK-47')
  assert.equal(ov.weapons[0].count, 1)
  assert.equal(ov.grenades.smoke, 1)
  assert.equal(ov.grenades.frag, 1)

  // Platform & Geo breakdowns
  assert.ok(ov.performance.devices.some((d) => d.label === 'desktop' && d.count === 3))
  assert.ok(ov.performance.devices.some((d) => d.label === 'mobile' && d.count === 1))
  assert.ok(ov.performance.os.some((o) => o.label === 'macOS' && o.count === 2))
  assert.ok(ov.performance.browsers.some((b) => b.label === 'Chrome' && b.count === 2))
  assert.ok(ov.performance.referrers.some((r) => r.label === 'reddit.com' && r.count === 1))
  assert.ok(ov.performance.countries.some((c) => c.label === 'US' && c.count >= 2))
  assert.ok(ov.players.some((p) => p.key === keyAlpha && p.name === 'Vanguard'))

  // 6. Verify /api/admin/player deep inspector
  const plRes = await fetch(`${base}/api/admin/player?key=${keyAlpha}`)
  assert.equal(plRes.status, 200)
  const pl = await plRes.json()
  assert.equal(pl.profile.key, keyAlpha)
  assert.equal(pl.profile.name, 'Vanguard')
  assert.equal(pl.sessions.length, 1)
  assert.equal(pl.summary.favoriteMap, 'alpine')
  assert.equal(pl.summary.favoriteWeapon, 'AK-47')
  assert.equal(pl.summary.avgFps, 118)
  assert.equal(pl.summary.minFps, 94)
  assert.ok(pl.events.length >= 15)

  const missingPl = await fetch(`${base}/api/admin/player?key=99999999999999999999999999999999`)
  assert.equal(missingPl.status, 404)

  // 7. Verify CSV & JSON exports
  const csvRes = await fetch(`${base}/api/admin/export?format=csv&range=7d`)
  assert.equal(csvRes.status, 200)
  assert.match(csvRes.headers.get('content-type') || '', /text\/csv/i)
  const csvText = await csvRes.text()
  assert.match(csvText, /Callsign,PlayerKey,Rank,RP/i)
  assert.match(csvText, /Vanguard/)

  const jsonExportRes = await fetch(`${base}/api/admin/export?format=json&range=7d`)
  assert.equal(jsonExportRes.status, 200)
  const jsonExport = await jsonExportRes.json()
  assert.equal(jsonExport.kpis.activeSessions, 4)
})
