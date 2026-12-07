import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {
  CREATOR_FORMATS,
  CREATOR_HEADLINE_PAYOUT_USD,
  CREATOR_HEADLINE_VIEWS,
  CREATOR_MIN_CASHOUT_USD,
  CREATOR_MIN_CASHOUT_VIEWS,
  CREATOR_RATE_PER_1K_USD,
  calculateCreatorPayout,
  validateCreatorSubmission
} from '../shared/creator-program.js'
import { localRooms } from '../scripts/rooms-local.mjs'

test('Creator affiliate payout math matches $1 per 1K views ($1,000 per 1M) with $10 small-batch cashout', () => {
  assert.equal(CREATOR_RATE_PER_1K_USD, 1)
  assert.equal(CREATOR_HEADLINE_VIEWS, 1_000_000)
  assert.equal(CREATOR_HEADLINE_PAYOUT_USD, 1000)
  assert.equal(CREATOR_MIN_CASHOUT_VIEWS, 10_000)
  assert.equal(CREATOR_MIN_CASHOUT_USD, 10)

  const m1 = calculateCreatorPayout(1_000_000)
  assert.equal(m1.payoutUsd, 1000)
  assert.equal(m1.eligible, true)
  assert.equal(m1.viewsToMin, 0)

  const k10 = calculateCreatorPayout(10_000)
  assert.equal(k10.payoutUsd, 10)
  assert.equal(k10.eligible, true)

  const k4 = calculateCreatorPayout(4_500)
  assert.equal(k4.payoutUsd, 4.5)
  assert.equal(k4.eligible, false)
  assert.equal(k4.viewsToMin, 5_500)
})

test('Creator submission validator enforces supported platform hosts, view minimums, and payout contact', () => {
  const okClip = validateCreatorSubmission({
    platform: 'tiktok',
    format: 'clip',
    url: 'https://www.tiktok.com/@calder/video/73900011223344',
    views: 12500,
    payoutContact: 'creator@example.com'
  })
  assert.equal(okClip.ok, true)
  assert.equal(okClip.estimatedUsd, 12.5)

  const mismatch = validateCreatorSubmission({
    platform: 'youtube',
    format: 'clip',
    url: 'https://www.tiktok.com/@calder/video/73900011223344',
    views: 12500,
    payoutContact: 'creator@example.com'
  })
  assert.equal(mismatch.ok, false)

  const lowViews = validateCreatorSubmission({
    platform: 'youtube',
    format: 'video',
    url: 'https://www.youtube.com/watch?v=987654321',
    views: 500,
    payoutContact: 'creator@example.com'
  })
  assert.equal(lowViews.ok, false)

  // Legacy 'live' format normalizes cleanly to 'video'
  const legacyVideo = validateCreatorSubmission({
    platform: 'youtube',
    format: 'live',
    url: 'https://www.youtube.com/watch?v=987654321',
    views: 5000,
    payoutContact: 'creator@example.com'
  })
  assert.equal(legacyVideo.ok, true)
  assert.equal(legacyVideo.format, 'video')
})

test('Clip & Post program UI labels emphasize Clip & Post and real money without live-stream framing', () => {
  assert.deepEqual(
    CREATOR_FORMATS.map((f) => f.id),
    ['clip', 'video']
  )
  const screenSrc = fs.readFileSync(path.resolve('src/arena/screen.js'), 'utf8')
  assert.match(screenSrc, /CLIP &amp; POST PROGRAM/)
  assert.match(screenSrc, /Real Money/)
  assert.match(screenSrc, /real USD/i)
  assert.doesNotMatch(screenSrc, /CLIP &amp; LIVE/i)
  assert.doesNotMatch(screenSrc, /Live Streams &amp; VODs/i)
  assert.doesNotMatch(screenSrc, /Clips &amp; live streams/i)
})

test('MatchHub persists small-batch clip and video post submissions, blocks duplicates, and aggregates batch payouts', async (t) => {
  const runtime = await localRooms(false)
  t.after(() => runtime.dispose())
  const base = (await runtime.ready).origin

  // Unauthenticated submit is blocked
  const unauthRes = await fetch(`${base}/api/hub/creator/submit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      platform: 'tiktok',
      format: 'clip',
      url: 'https://www.tiktok.com/@ace/video/111111',
      views: 5000,
      payoutContact: 'ace@example.com'
    })
  })
  assert.equal(unauthRes.status, 401)

  // Register an account
  const regRes = await fetch(`${base}/api/hub/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: 'ClipMaster',
      email: 'clips@example.com',
      password: 'password123'
    })
  })
  assert.equal(regRes.status, 201)
  const { token } = await regRes.json()

  // Submit first small batch (4,000 views TikTok clip -> $4.00, not yet at $10 min)
  const sub1Res = await fetch(`${base}/api/hub/creator/submit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      platform: 'tiktok',
      format: 'clip',
      url: 'https://www.tiktok.com/@clipmaster/video/100001',
      views: 4000,
      payoutContact: 'clips@example.com'
    })
  })
  assert.equal(sub1Res.status, 201)
  const sub1 = await sub1Res.json()
  assert.equal(sub1.summary.count, 1)
  assert.equal(sub1.summary.totalViews, 4000)
  assert.equal(sub1.summary.estimatedUsd, 4)
  assert.equal(sub1.summary.eligible, false)

  // Duplicate URL is rejected with 409
  const dupRes = await fetch(`${base}/api/hub/creator/submit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      platform: 'tiktok',
      format: 'clip',
      url: 'https://www.tiktok.com/@clipmaster/video/100001/',
      views: 4000,
      payoutContact: 'clips@example.com'
    })
  })
  assert.equal(dupRes.status, 409)

  // Submit second batch (7,500 views YouTube full video -> combined 11,500 views = $11.50 -> eligible!)
  const sub2Res = await fetch(`${base}/api/hub/creator/submit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      platform: 'youtube',
      format: 'video',
      url: 'https://www.youtube.com/watch?v=22003344',
      views: 7500,
      payoutContact: 'clips@example.com'
    })
  })
  assert.equal(sub2Res.status, 201)
  const sub2 = await sub2Res.json()
  assert.equal(sub2.summary.count, 2)
  assert.equal(sub2.summary.totalViews, 11500)
  assert.equal(sub2.summary.estimatedUsd, 11.5)
  assert.equal(sub2.summary.eligible, true)

  // List endpoint returns both submissions cleanly
  const listRes = await fetch(`${base}/api/hub/creator/submissions`, {
    headers: { Authorization: `Bearer ${token}` }
  })
  assert.equal(listRes.status, 200)
  const list = await listRes.json()
  assert.equal(list.authenticated, true)
  assert.equal(list.submissions.length, 2)
  assert.equal(list.summary.totalViews, 11500)
  assert.equal(list.summary.estimatedUsd, 11.5)
})
