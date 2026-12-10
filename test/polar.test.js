import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import {
  POLAR_PROD_API,
  POLAR_SANDBOX_API,
  createPolarCheckout,
  createPolarCustomerPortal,
  extractPolarPlayerKey,
  getPolarCheckout,
  polarConfig,
  signPolarWebhook,
  verifyPolarWebhookSignature
} from '../server/polar.js'
import { DEFAULT_KNIFE_ID, PREMIUM_KNIFE_ID } from '../shared/knives.js'
import { localRooms } from '../scripts/rooms-local.mjs'

test('Polar config, player key extraction, and Standard Webhooks HMAC verification (base64 + legacy UTF-8)', async () => {
  const uncfg = polarConfig({})
  assert.equal(uncfg.configured, false)
  assert.equal(uncfg.webhookConfigured, false)
  assert.equal(uncfg.apiBase, POLAR_PROD_API)
  assert.equal(uncfg.priceLabel, '$4.99/mo')
  assert.equal(uncfg.priceCents, 499)

  const sand = polarConfig({
    POLAR_ACCESS_TOKEN: 'POLAR_ACCESS_TOKEN="polar_oat_test"',
    POLAR_PRODUCT_ID: "'prod_123'",
    POLAR_WEBHOOK_SECRET: 'whsec_dGVzdF9zZWNyZXRfa2V5XzEyMzQ1Njc4OTA=',
    POLAR_ENV: 'sandbox'
  })
  assert.equal(sand.configured, true)
  assert.equal(sand.webhookConfigured, true)
  assert.equal(sand.hasAccessToken, true)
  assert.equal(sand.hasProductId, true)
  assert.equal(sand.hasWebhookSecret, true)
  assert.equal(sand.accessToken, 'polar_oat_test')
  assert.equal(sand.productId, 'prod_123')
  assert.equal(sand.sandbox, true)
  assert.equal(sand.apiBase, POLAR_SANDBOX_API)

  assert.equal(
    extractPolarPlayerKey({ metadata: { playerKey: 'a1b2c3d4e5f60718293a4b5c6d7e8f90' } }),
    'a1b2c3d4e5f60718293a4b5c6d7e8f90'
  )
  assert.equal(
    extractPolarPlayerKey({ customer: { external_id: 'f0e1d2c3b4a5968778695a4b3c2d1e0f' } }),
    'f0e1d2c3b4a5968778695a4b3c2d1e0f'
  )
  assert.equal(extractPolarPlayerKey({ metadata: { playerKey: 'invalid!' } }), '')

  const rawBody = JSON.stringify({ type: 'subscription.active', data: { id: 'sub_1' } })
  const now = Date.UTC(2026, 11, 10, 12, 0, 0)
  const ts = Math.floor(now / 1000)

  // 1. Standard Webhooks base64 secret (`whsec_...`)
  const stdSecret = 'whsec_dGVzdF9zZWNyZXRfa2V5XzEyMzQ1Njc4OTA='
  const stdHeaders = await signPolarWebhook({ rawBody, id: 'msg_std_1', timestamp: ts, secret: stdSecret, format: 'standard' })
  const okStd = await verifyPolarWebhookSignature({ rawBody, headers: stdHeaders, secret: stdSecret, now })
  assert.equal(okStd.ok, true)
  assert.equal(okStd.id, 'msg_std_1')

  // Rotated multi-signature header should also pass
  const multiHeaders = {
    ...stdHeaders,
    'webhook-signature': `v1,invalidSig== ${stdHeaders['webhook-signature']}`
  }
  assert.equal(
    (await verifyPolarWebhookSignature({ rawBody, headers: multiHeaders, secret: stdSecret, now })).ok,
    true
  )

  // 2. Legacy Polar UTF-8 raw secret (`polar_whs_...`)
  const legacySecret = 'polar_whs_raw_utf8_legacy_secret_987654'
  const legacyHeaders = await signPolarWebhook({ rawBody, id: 'msg_leg_1', timestamp: ts, secret: legacySecret, format: 'utf8' })
  assert.equal(
    (await verifyPolarWebhookSignature({ rawBody, headers: legacyHeaders, secret: legacySecret, now })).ok,
    true
  )

  // 3. Reject tampered body, wrong secret, and expired timestamp
  assert.equal(
    (await verifyPolarWebhookSignature({ rawBody: rawBody + ' ', headers: stdHeaders, secret: stdSecret, now })).ok,
    false
  )
  assert.equal(
    (await verifyPolarWebhookSignature({ rawBody, headers: stdHeaders, secret: 'whsec_d3Jvbmdfc2VjcmV0X2tleV8wMDAwMDA=', now })).ok,
    false
  )
  assert.equal(
    (await verifyPolarWebhookSignature({ rawBody, headers: stdHeaders, secret: stdSecret, now: now + 600_000 })).ok,
    false
  )
})

test('Polar REST helpers build exact checkout, confirm, and customer portal requests', async () => {
  const calls = []
  const fakeFetch = async (url, opts) => {
    calls.push({ url, method: opts.method, headers: opts.headers, body: opts.body ? JSON.parse(opts.body) : null })
    if (url.endsWith('/v1/checkouts/')) {
      return new Response(JSON.stringify({ id: 'chk_abc12345', url: 'https://buy.polar.sh/chk_abc12345', status: 'open' }), { status: 201 })
    }
    if (url.includes('/v1/checkouts/chk_abc12345')) {
      return new Response(JSON.stringify({ id: 'chk_abc12345', status: 'succeeded', customer_id: 'cus_1' }), { status: 200 })
    }
    if (url.endsWith('/v1/customer-sessions/')) {
      return new Response(JSON.stringify({ customer_id: 'cus_1', customer_portal_url: 'https://polar.sh/portal?token=tok_1' }), { status: 201 })
    }
    return new Response('not found', { status: 404 })
  }
  const env = {
    POLAR_ACCESS_TOKEN: 'polar_oat_unit_test',
    POLAR_PRODUCT_ID: 'prod_premium_499'
  }

  const co = await createPolarCheckout(
    env,
    {
      playerKey: 'a1b2c3d4e5f60718293a4b5c6d7e8f90',
      username: 'AcePilot',
      email: 'ace@example.com',
      successUrl: 'https://game.test/?arena=1&polar_checkout={CHECKOUT_ID}',
      returnUrl: 'https://game.test/?arena=1'
    },
    fakeFetch
  )
  assert.equal(co.ok, true)
  assert.equal(co.checkoutId, 'chk_abc12345')
  assert.equal(co.url, 'https://buy.polar.sh/chk_abc12345')
  assert.equal(calls[0].headers.Authorization, 'Bearer polar_oat_unit_test')
  assert.deepEqual(calls[0].body.products, ['prod_premium_499'])
  assert.equal(calls[0].body.external_customer_id, 'a1b2c3d4e5f60718293a4b5c6d7e8f90')
  assert.equal(calls[0].body.customer_email, 'ace@example.com')

  const getRes = await getPolarCheckout(env, 'chk_abc12345', fakeFetch)
  assert.equal(getRes.ok, true)
  assert.equal(getRes.data.status, 'succeeded')

  const portal = await createPolarCustomerPortal(
    env,
    { externalCustomerId: 'a1b2c3d4e5f60718293a4b5c6d7e8f90', returnUrl: 'https://game.test/?arena=1' },
    fakeFetch
  )
  assert.equal(portal.ok, true)
  assert.equal(portal.url, 'https://polar.sh/portal?token=tok_1')
})

test('E2E Miniflare: Polar.sh $4.99/mo checkout, confirm, customer portal, and full webhook lifecycle', async (t) => {
  const ADMIN_TOKEN = 'polar-admin-secret-77'
  const WEBHOOK_SECRET = 'whsec_cG9sYXJfZTJlX3dlYmhvb2tfc2VjcmV0XzIwMjY='
  const PRODUCT_ID = 'prod_nightshift_premium_499'
  const polarCalls = []
  const mockCheckouts = new Map()

  const polarMock = http.createServer((req, res) => {
    let raw = ''
    req.on('data', (chunk) => {
      raw += chunk
    })
    req.on('end', () => {
      const body = raw ? JSON.parse(raw) : null
      polarCalls.push({ method: req.method, url: req.url, auth: req.headers.authorization, body })
      res.setHeader('Content-Type', 'application/json')
      if (req.method === 'POST' && req.url === '/v1/checkouts/') {
        const id = 'chk_live_99887766'
        const record = {
          id,
          status: 'succeeded',
          url: `https://buy.polar.sh/${id}`,
          customer_id: 'cus_polar_42',
          subscription_id: 'sub_polar_42',
          total_amount: 499,
          external_customer_id: body.external_customer_id,
          metadata: body.metadata
        }
        mockCheckouts.set(id, record)
        res.statusCode = 201
        res.end(JSON.stringify(record))
        return
      }
      if (req.method === 'GET' && req.url.startsWith('/v1/checkouts/')) {
        const id = decodeURIComponent(req.url.slice('/v1/checkouts/'.length))
        const record = mockCheckouts.get(id)
        if (!record) {
          res.statusCode = 404
          res.end(JSON.stringify({ detail: 'Not found' }))
          return
        }
        res.statusCode = 200
        res.end(JSON.stringify(record))
        return
      }
      if (req.method === 'POST' && req.url === '/v1/customer-sessions/') {
        res.statusCode = 201
        res.end(
          JSON.stringify({
            customer_id: body.customer_id || 'cus_polar_42',
            customer_portal_url: 'https://polar.sh/nightshift/portal?token=portal_tok_1'
          })
        )
        return
      }
      res.statusCode = 404
      res.end(JSON.stringify({ detail: 'Unknown mock route' }))
    })
  })

  await new Promise((resolve) => polarMock.listen(0, '127.0.0.1', resolve))
  const mockAddr = polarMock.address()
  const mockOrigin = `http://127.0.0.1:${mockAddr.port}`

  const runtime = await localRooms(false, {
    ADMIN_TOKEN,
    POLAR_ACCESS_TOKEN: 'polar_oat_e2e_secret',
    POLAR_PRODUCT_ID: PRODUCT_ID,
    POLAR_WEBHOOK_SECRET: WEBHOOK_SECRET,
    POLAR_API_BASE: mockOrigin
  })
  const sockets = []
  t.after(async () => {
    for (const ws of sockets) {
      try {
        ws.close(1000)
      } catch {}
    }
    await runtime.dispose()
    await new Promise((resolve) => polarMock.close(resolve))
  })

  const base = (await runtime.ready).origin
  const wsBase = base.replace('http:', 'ws:')
  const adminHeaders = { 'Content-Type': 'application/json', 'X-Admin-Token': ADMIN_TOKEN }

  // 1. Billing config advertises Polar.sh $4.99/mo
  const cfgRes = await fetch(base + '/api/hub/billing/config')
  assert.equal(cfgRes.status, 200)
  const cfg = await cfgRes.json()
  assert.equal(cfg.provider, 'polar')
  assert.equal(cfg.configured, true)
  assert.equal(cfg.webhookConfigured, true)
  assert.equal(cfg.priceUsd, 4.99)
  assert.equal(cfg.priceLabel, '$4.99/mo')

  // 2. Unauthenticated checkout requires account sign-in
  const unauthCo = await fetch(base + '/api/hub/billing/checkout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({})
  })
  assert.equal(unauthCo.status, 401)
  assert.equal((await unauthCo.json()).code, 'auth-required')

  // 3. Register an account & exhaust all 6 free daily matches
  const regRes = await fetch(base + '/api/hub/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: 'PolarBuyer',
      email: 'polarbuyer@example.com',
      password: 'StrongPassword123!'
    })
  })
  assert.equal(regRes.status, 201)
  const reg = await regRes.json()
  const token = reg.token
  const playerKey = reg.profile.key
  assert.equal(reg.profile.isPremium, false)

  for (let i = 1; i <= 6; i++) {
    const enterRes = await fetch(base + '/api/hub/match/enter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ key: playerKey, mode: 'rivals', matchRef: `pb-match-${i}` })
    })
    assert.equal(enterRes.status, 200)
  }
  const blocked7 = await fetch(base + '/api/hub/match/enter', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ key: playerKey, mode: 'rivals', matchRef: 'pb-match-7' })
  })
  assert.equal(blocked7.status, 403)

  // Connect hub WebSocket to verify live webhook push updates
  const hubWs = await new Promise((resolve, reject) => {
    const ws = new WebSocket(`${wsBase}/api/hub/socket?token=${token}&key=${playerKey}`)
    sockets.push(ws)
    ws.onmessage = ({ data }) => {
      if (JSON.parse(data).t === 'presence') resolve(ws)
    }
    ws.onerror = reject
  })

  // 4. Create Polar Checkout Session
  const coRes = await fetch(base + '/api/hub/billing/checkout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({})
  })
  assert.equal(coRes.status, 200)
  const coData = await coRes.json()
  assert.equal(coData.ok, true)
  assert.equal(coData.checkoutId, 'chk_live_99887766')
  assert.equal(coData.url, 'https://buy.polar.sh/chk_live_99887766')
  assert.equal(polarCalls[0].auth, 'Bearer polar_oat_e2e_secret')
  assert.deepEqual(polarCalls[0].body.products, [PRODUCT_ID])
  assert.equal(polarCalls[0].body.external_customer_id, playerKey)
  assert.ok(polarCalls[0].body.success_url.includes('polar_checkout={CHECKOUT_ID}'))

  // 5. Confirm checkout on redirect return -> immediately unlocks Premium, Karambit, and Match #7!
  const confirmRes = await fetch(base + '/api/hub/billing/confirm', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ checkoutId: coData.checkoutId })
  })
  assert.equal(confirmRes.status, 200)
  const confirmData = await confirmRes.json()
  assert.equal(confirmData.activated, true)
  assert.equal(confirmData.profile.isPremium, true)
  assert.equal(confirmData.profile.dailyMatches.unlimited, true)
  assert.ok(confirmData.profile.unlockedKnives.includes(PREMIUM_KNIFE_ID))

  const match7NowOk = await fetch(base + '/api/hub/match/enter', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ key: playerKey, mode: 'rivals', matchRef: 'pb-match-7' })
  })
  assert.equal(match7NowOk.status, 200)

  // Equip Karambit · Solar Fade now that Premium is active
  const equipRes = await fetch(base + '/api/hub/profile', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ key: playerKey, knife: PREMIUM_KNIFE_ID })
  })
  assert.equal((await equipRes.json()).profile.loadout.knife, PREMIUM_KNIFE_ID)

  // 6. Webhook security: invalid signature rejected with 403
  const badWh = await fetch(base + '/api/webhooks/polar', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'webhook-id': 'msg_bad',
      'webhook-timestamp': String(Math.floor(Date.now() / 1000)),
      'webhook-signature': 'v1,ZmFrZV9zaWduYXR1cmU='
    },
    body: JSON.stringify({ type: 'order.paid', data: { id: 'ord_bad' } })
  })
  assert.equal(badWh.status, 403)

  const sendSignedWebhook = async (id, event) => {
    const rawBody = JSON.stringify(event)
    const headers = await signPolarWebhook({ rawBody, id, secret: WEBHOOK_SECRET, format: 'standard' })
    return fetch(base + '/api/webhooks/polar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: rawBody
    })
  }

  // 7. Signed order.paid webhook logs real $4.99 revenue and is idempotent on replay
  const orderEvent = {
    type: 'order.paid',
    data: {
      id: 'ord_polar_001',
      billing_reason: 'subscription_create',
      product_id: PRODUCT_ID,
      total_amount: 499,
      net_amount: 440,
      currency: 'usd',
      customer_id: 'cus_polar_42',
      subscription_id: 'sub_polar_42',
      customer: { id: 'cus_polar_42', external_id: playerKey, email: 'polarbuyer@example.com' },
      metadata: { playerKey }
    }
  }
  const whOrder1 = await sendSignedWebhook('msg_ord_1', orderEvent)
  assert.equal(whOrder1.status, 200)
  const whOrderDup = await sendSignedWebhook('msg_ord_1', orderEvent)
  assert.equal(whOrderDup.status, 200)
  assert.equal((await whOrderDup.json()).duplicate, true)

  // 8. Signed subscription.canceled (future period end) preserves access until period end
  const futureIso = new Date(Date.now() + 15 * 86400 * 1000).toISOString()
  const whCancel = await sendSignedWebhook('msg_sub_cancel_1', {
    type: 'subscription.canceled',
    data: {
      id: 'sub_polar_42',
      status: 'canceled',
      cancel_at_period_end: true,
      current_period_end: futureIso,
      ends_at: futureIso,
      product_id: PRODUCT_ID,
      customer_id: 'cus_polar_42',
      customer: { id: 'cus_polar_42', external_id: playerKey },
      metadata: { playerKey }
    }
  })
  assert.equal(whCancel.status, 200)
  const afterCancel = await (await fetch(`${base}/api/hub/status?key=${playerKey}`)).json()
  assert.equal(afterCancel.profile.isPremium, true, 'keeps Premium until end of paid period')
  assert.equal(afterCancel.profile.subscription.cancelAtPeriodEnd, true)

  // 9. Signed subscription.revoked revokes Premium live, resets Karambit, and re-enforces 6/day cap!
  const revokedPush = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('no WS push on subscription.revoked')), 4000)
    const onMsg = ({ data }) => {
      const m = JSON.parse(data)
      if (m.t === 'presence' && m.profile?.isPremium === false) {
        clearTimeout(timer)
        hubWs.removeEventListener('message', onMsg)
        resolve(m)
      }
    }
    hubWs.addEventListener('message', onMsg)
  })
  const whRevoke = await sendSignedWebhook('msg_sub_revoke_1', {
    type: 'subscription.revoked',
    data: {
      id: 'sub_polar_42',
      status: 'revoked',
      product_id: PRODUCT_ID,
      customer_id: 'cus_polar_42',
      customer: { id: 'cus_polar_42', external_id: playerKey },
      metadata: { playerKey }
    }
  })
  assert.equal(whRevoke.status, 200)
  const pushedRevoke = await revokedPush
  assert.equal(pushedRevoke.profile.isPremium, false)
  assert.equal(pushedRevoke.profile.loadout.knife, DEFAULT_KNIFE_ID)
  assert.equal(pushedRevoke.profile.dailyMatches.allowed, false)

  // 10. Signed subscription.active re-activates Premium + Customer Portal URL works!
  const whReactivate = await sendSignedWebhook('msg_sub_active_2', {
    type: 'subscription.active',
    data: {
      id: 'sub_polar_99',
      status: 'active',
      cancel_at_period_end: false,
      current_period_end: futureIso,
      product_id: PRODUCT_ID,
      customer_id: 'cus_polar_42',
      customer: { id: 'cus_polar_42', external_id: playerKey },
      metadata: { playerKey }
    }
  })
  assert.equal(whReactivate.status, 200)

  const portalRes = await fetch(base + '/api/hub/billing/portal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({})
  })
  assert.equal(portalRes.status, 200)
  const portalData = await portalRes.json()
  assert.equal(portalData.ok, true)
  assert.equal(portalData.url, 'https://polar.sh/nightshift/portal?token=portal_tok_1')

  // 11. Admin overview reflects live Polar provider status & real $4.99 revenue
  const ovRes = await fetch(base + '/api/admin/overview?range=7d', { headers: adminHeaders })
  assert.equal(ovRes.status, 200)
  const ov = await ovRes.json()
  assert.equal(ov.billingProvider.provider, 'polar')
  assert.equal(ov.billingProvider.configured, true)
  assert.equal(ov.billingProvider.webhookConfigured, true)
  assert.equal(ov.billingProvider.activeSubscribers, 1)
  assert.ok(ov.billingProvider.webhookEventsProcessed >= 4)
  assert.equal(ov.monetization.revenue.lifetimeGross, 4.99)
})
