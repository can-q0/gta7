import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { generateKeyPairSync, sign as cryptoSign } from 'node:crypto'
import {
  validateEmail,
  validatePassword,
  validateUsername,
  validateVerificationCode
} from '../shared/ranking.js'
import { localRooms } from '../scripts/rooms-local.mjs'
import { parseClerkPublishableKey } from '../server/clerk.js'

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function startMockResend() {
  const sent = []
  const server = createServer((req, res) => {
    let body = ''
    req.on('data', (chunk) => {
      body += chunk
    })
    req.on('end', () => {
      const payload = JSON.parse(body || '{}')
      sent.push({
        auth: req.headers.authorization || '',
        ...payload
      })
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ id: `em_${sent.length}` }))
    })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  return {
    endpoint: `http://127.0.0.1:${port}/emails`,
    sent,
    close: () => new Promise((resolve) => server.close(resolve))
  }
}

test('account validators enforce username, email, password, and 6-digit code rules', () => {
  assert.equal(validateUsername('Valkyrie_01').ok, true)
  assert.equal(validateUsername('Valkyrie_01').normalized, 'valkyrie_01')
  assert.equal(validateUsername('ab').ok, false)
  assert.equal(validateUsername('_badstart').ok, false)
  assert.equal(validateUsername('has spaces').ok, false)
  assert.equal(validateUsername('a'.repeat(17)).ok, false)

  assert.equal(validateEmail('').ok, true)
  assert.equal(validateEmail('', { required: true }).ok, false)
  assert.equal(validateEmail('can@example.com', { required: true }).ok, true)
  assert.equal(validateEmail('not-an-email', { required: true }).ok, false)

  assert.equal(validatePassword('123456').ok, true)
  assert.equal(validatePassword('12345').ok, false)
  assert.equal(validatePassword('a'.repeat(73)).ok, false)

  assert.deepEqual(validateVerificationCode('482 917'), { ok: true, code: '482917', error: '' })
  assert.equal(validateVerificationCode('12345').ok, false)
  assert.equal(validateVerificationCode('abcdef').ok, false)
})

test('MatchHub sends confirmation emails with 6-digit code & verify link, gates Competitive Ranked until verified, and supports password reset', async (t) => {
  const mockMail = await startMockResend()
  t.after(async () => {
    await mockMail.close()
  })
  const runtime = await localRooms(false, {
    RESEND_API_KEY: 're_test_secret_key',
    EMAIL_FROM: 'Port Calder Arena <noreply@example.com>',
    RESEND_ENDPOINT: mockMail.endpoint
  })
  const sockets = []
  t.after(async () => {
    for (const ws of sockets) {
      if (ws.readyState === WebSocket.OPEN) {
        await new Promise((resolve) => {
          ws.addEventListener('close', resolve, { once: true })
          ws.close(1000)
        })
      }
    }
    await runtime.dispose()
  })
  const base = (await runtime.ready).origin
  const wsBase = base.replace('http:', 'ws:')

  // 1. Seed guest profile so we verify guest -> account migration
  const guestKey = '1234567890abcdef1234567890abcdef'
  const seedRes = await fetch(`${base}/api/hub/profile`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: guestKey, name: 'GuestSeed', finish: 'silver' })
  })
  assert.equal(seedRes.status, 200)

  // 2. Register requires a valid email
  const noEmailRes = await fetch(`${base}/api/hub/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'NoMailUser', password: 'strong-password-1' })
  })
  assert.equal(noEmailRes.status, 400)

  // 3. Register with email migrates guestKey and dispatches confirmation email (6-digit code + verify link)
  const regRes = await fetch(`${base}/api/hub/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: 'ApexPilot',
      email: 'pilot@example.com',
      password: 'strong-password-1',
      guestKey
    })
  })
  assert.equal(regRes.status, 201)
  const reg = await regRes.json()
  assert.equal(reg.ok, true)
  assert.equal(reg.account.username, 'ApexPilot')
  assert.equal(reg.account.emailVerified, false)
  assert.equal(reg.account.playerKey, guestKey)
  assert.equal(reg.profile.loadout.finish, 'silver')
  assert.equal(reg.verification.sent, true)
  assert.equal(reg.verification.configured, true)

  assert.equal(mockMail.sent.length, 1)
  assert.equal(mockMail.sent[0].auth, 'Bearer re_test_secret_key')
  assert.deepEqual(mockMail.sent[0].to, ['pilot@example.com'])
  const codeMatch = /Verification code:\s*(\d{3})\s*(\d{3})/.exec(mockMail.sent[0].text)
  const linkMatch = /\?arena=1&verify=([a-f0-9]{64})/i.exec(mockMail.sent[0].text)
  assert.ok(codeMatch, 'verification email includes 6-digit code')
  assert.ok(linkMatch, 'verification email includes clickable 64-hex verification link')
  const verifyCode = codeMatch[1] + codeMatch[2]

  // 4. Immediate resend is rate-limited (60s cooldown)
  const resendEarly = await fetch(`${base}/api/hub/auth/resend`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${reg.token}` },
    body: JSON.stringify({})
  })
  assert.equal(resendEarly.status, 429)

  // 5. Unverified account is blocked from Competitive Ranked queue (Friendly remains allowed)
  const ws = new WebSocket(`${wsBase}/api/hub/socket?token=${reg.token}`)
  sockets.push(ws)
  const wsMessages = []
  ws.onmessage = ({ data }) => wsMessages.push(JSON.parse(data))
  const waitMsg = async (pred) => {
    const stop = Date.now() + 5000
    while (!wsMessages.find(pred)) {
      if (Date.now() > stop) throw new Error('Timed out waiting for WS message')
      await sleep(20)
    }
    return wsMessages.find(pred)
  }
  await waitMsg((m) => m.t === 'presence' && m.account?.username === 'ApexPilot')
  ws.send(JSON.stringify({ t: 'queue', mode: 'competitive' }))
  const blocked = await waitMsg((m) => m.t === 'queue-error')
  assert.equal(blocked.code, 'email-unverified')

  // Wrong code is rejected
  const badCodeRes = await fetch(`${base}/api/hub/auth/verify-code`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${reg.token}` },
    body: JSON.stringify({ code: verifyCode === '000000' ? '111111' : '000000' })
  })
  assert.equal(badCodeRes.status, 400)

  // 6. Correct 6-digit code verifies email and unlocks Competitive Ranked queue!
  const okCodeRes = await fetch(`${base}/api/hub/auth/verify-code`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${reg.token}` },
    body: JSON.stringify({ code: `${verifyCode.slice(0, 3)} ${verifyCode.slice(3)}` })
  })
  assert.equal(okCodeRes.status, 200)
  const verified = await okCodeRes.json()
  assert.equal(verified.account.emailVerified, true)

  ws.send(JSON.stringify({ t: 'queue', mode: 'competitive' }))
  const queued = await waitMsg((m) => m.t === 'queued' && m.mode === 'competitive')
  assert.equal(queued.mode, 'competitive')
  ws.send(JSON.stringify({ t: 'cancel' }))

  // 7. Duplicate username/email rejected & account-owned profile protected
  const dupUser = await fetch(`${base}/api/hub/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'apexpilot', email: 'other@example.com', password: 'another-password' })
  })
  assert.equal(dupUser.status, 409)

  const unauthPatch = await fetch(`${base}/api/hub/profile`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: guestKey, name: 'Hijacked', finish: 'steel' })
  })
  assert.equal(unauthPatch.status, 401)

  // 8. Register a second account and confirm via ONE-CLICK VERIFICATION LINK
  const reg2Res = await fetch(`${base}/api/hub/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: 'LinkTester',
      email: 'link@example.com',
      password: 'link-password-1'
    })
  })
  assert.equal(reg2Res.status, 201)
  assert.equal(mockMail.sent.length, 2)
  const link2 = /\?arena=1&verify=([a-f0-9]{64})/i.exec(mockMail.sent[1].text)[1]

  const verifyLinkRes = await fetch(`${base}/api/hub/auth/verify-link`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: link2 })
  })
  assert.equal(verifyLinkRes.status, 200)
  const verified2 = await verifyLinkRes.json()
  assert.equal(verified2.ok, true)
  assert.equal(verified2.account.username, 'LinkTester')
  assert.equal(verified2.account.emailVerified, true)
  assert.match(verified2.token, /^[a-f0-9]{64}$/)

  // Reusing consumed link fails cleanly
  const reuseLink = await fetch(`${base}/api/hub/auth/verify-link`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: link2 })
  })
  assert.equal(reuseLink.status, 400)

  // 9. Password reset via 6-digit email code resets password, revokes old session, and signs in
  const resetReqRes = await fetch(`${base}/api/hub/auth/reset-request`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'link@example.com' })
  })
  assert.equal(resetReqRes.status, 200)
  assert.equal(mockMail.sent.length, 3)
  const resetCodeMatch = /Reset code:\s*(\d{3})\s*(\d{3})/.exec(mockMail.sent[2].text)
  assert.ok(resetCodeMatch, 'password reset email contains 6-digit code')
  const resetCode = resetCodeMatch[1] + resetCodeMatch[2]

  const resetConfRes = await fetch(`${base}/api/hub/auth/reset-confirm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'link@example.com',
      code: resetCode,
      newPassword: 'fresh-password-2'
    })
  })
  assert.equal(resetConfRes.status, 200)
  const resetDone = await resetConfRes.json()
  assert.equal(resetDone.ok, true)
  assert.equal(resetDone.account.username, 'LinkTester')

  // Old session was revoked on password reset
  const oldMe = await fetch(`${base}/api/hub/auth/me`, {
    headers: { Authorization: `Bearer ${verified2.token}` }
  })
  assert.equal((await oldMe.json()).authenticated, false)

  // New password logs in cleanly
  const newLogin = await fetch(`${base}/api/hub/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'link@example.com', password: 'fresh-password-2' })
  })
  assert.equal(newLogin.status, 200)
  const loggedIn = await newLogin.json()

  // Logout invalidates session
  const logoutRes = await fetch(`${base}/api/hub/auth/logout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loggedIn.token}` },
    body: JSON.stringify({})
  })
  assert.equal(logoutRes.status, 200)
  const afterLogout = await fetch(`${base}/api/hub/auth/me`, {
    headers: { Authorization: `Bearer ${loggedIn.token}` }
  })
  assert.equal((await afterLogout.json()).authenticated, false)
})

function b64url(input) {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : Buffer.from(input)
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')
}

function signTestJwt(header, payload, privateKey) {
  const head = b64url(JSON.stringify(header))
  const body = b64url(JSON.stringify(payload))
  const sig = cryptoSign('RSA-SHA256', Buffer.from(`${head}.${body}`), privateKey)
  return `${head}.${body}.${b64url(sig)}`
}

async function startMockClerk(publicJwk, usersById) {
  const server = createServer((req, res) => {
    if (req.url === '/.well-known/jwks.json') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ keys: [publicJwk] }))
      return
    }
    const m = /^\/v1\/users\/([^/?]+)/.exec(req.url || '')
    if (m) {
      if (req.headers.authorization !== 'Bearer sk_test_mock_clerk_secret') {
        res.writeHead(401, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: 'unauthorized' }))
        return
      }
      const user = usersById[decodeURIComponent(m[1])]
      if (!user) {
        res.writeHead(404, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: 'not found' }))
        return
      }
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(user))
      return
    }
    res.writeHead(404)
    res.end()
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  return {
    origin: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(resolve))
  }
}

test('Clerk publishable key parser validates frontend API domains', () => {
  const pk = 'pk_test_' + Buffer.from('happy-fox-42.clerk.accounts.dev$').toString('base64')
  const parsed = parseClerkPublishableKey(pk)
  assert.equal(parsed?.env, 'test')
  assert.equal(parsed?.frontendApi, 'happy-fox-42.clerk.accounts.dev')
  assert.equal(parseClerkPublishableKey('not-a-key'), null)
  assert.equal(parseClerkPublishableKey('pk_live_!!!'), null)
})

test('MatchHub verifies Clerk RS256 JWT via JWKS, migrates guest profile, unlocks ranked, and updates callsign', async (t) => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const pubJwk = { ...publicKey.export({ format: 'jwk' }), kid: 'clerk-key-1', alg: 'RS256', use: 'sig' }
  const frontendApi = 'arena-pro.clerk.accounts.dev'
  const publishableKey = 'pk_test_' + Buffer.from(`${frontendApi}$`).toString('base64')
  const mockClerk = await startMockClerk(pubJwk, {
    user_2clerkPro99: {
      id: 'user_2clerkPro99',
      username: 'ApexClerk',
      first_name: 'Can',
      primary_email_address_id: 'idn_1',
      email_addresses: [
        {
          id: 'idn_1',
          email_address: 'can@portcalder.gg',
          verification: { status: 'verified' }
        }
      ]
    }
  })
  t.after(() => mockClerk.close())

  const runtime = await localRooms(false, {
    CLERK_PUBLISHABLE_KEY: publishableKey,
    CLERK_SECRET_KEY: 'sk_test_mock_clerk_secret',
    CLERK_JWKS_URL: `${mockClerk.origin}/.well-known/jwks.json`,
    CLERK_API_BASE: mockClerk.origin
  })
  const sockets = []
  t.after(async () => {
    for (const ws of sockets) {
      if (ws.readyState === WebSocket.OPEN) {
        await new Promise((resolve) => {
          ws.addEventListener('close', resolve, { once: true })
          ws.close(1000)
        })
      }
    }
    await runtime.dispose()
  })
  const base = (await runtime.ready).origin

  // 1. Auth config advertises Clerk
  const cfgRes = await fetch(`${base}/api/hub/auth/config`)
  assert.equal(cfgRes.status, 200)
  const cfg = await cfgRes.json()
  assert.equal(cfg.provider, 'clerk')
  assert.equal(cfg.clerkEnabled, true)
  assert.equal(cfg.publishableKey, publishableKey)
  assert.equal(cfg.frontendApi, frontendApi)

  // 2. Seed a guest profile to verify migration into Clerk account (keeps key, RP & guest nick!)
  const guestKey = '99998888777766665555444433332222'
  await fetch(`${base}/api/hub/status?key=${guestKey}`)
  await fetch(`${base}/api/hub/profile`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: guestKey, name: 'GuestHero' })
  })

  // 3. Expired tokens are rejected with 401
  const nowSec = Math.floor(Date.now() / 1000)
  const expiredJwt = signTestJwt(
    { alg: 'RS256', typ: 'JWT', kid: 'clerk-key-1' },
    { sub: 'user_2clerkPro99', iss: `https://${frontendApi}`, exp: nowSec - 120, nbf: nowSec - 300 },
    privateKey
  )
  const badRes = await fetch(`${base}/api/hub/auth/clerk-sync`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${expiredJwt}` },
    body: JSON.stringify({ guestKey })
  })
  assert.equal(badRes.status, 401)

  // 4. Valid Clerk JWT syncs user, adopts guestKey, and marks email verified
  const validJwt = signTestJwt(
    { alg: 'RS256', typ: 'JWT', kid: 'clerk-key-1' },
    { sub: 'user_2clerkPro99', iss: `https://${frontendApi}`, exp: nowSec + 300, nbf: nowSec - 10 },
    privateKey
  )
  const syncRes = await fetch(`${base}/api/hub/auth/clerk-sync`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${validJwt}` },
    body: JSON.stringify({ guestKey })
  })
  assert.equal(syncRes.status, 201)
  const synced = await syncRes.json()
  assert.equal(synced.ok, true)
  assert.equal(synced.isNew, true)
  assert.equal(synced.account.authProvider, 'clerk')
  assert.equal(synced.account.username, 'GuestHero')
  assert.equal(synced.profile.name, 'GuestHero')
  assert.equal(synced.account.email, 'can@portcalder.gg')
  assert.equal(synced.account.emailVerified, true)
  assert.equal(synced.account.playerKey, guestKey)

  // 5. Competitive Ranked matchmaking works immediately for verified Clerk account
  const wsUrl = base.replace(/^http/, 'ws') + `/api/hub/socket?key=${guestKey}&token=${synced.token}`
  const ws = new WebSocket(wsUrl)
  sockets.push(ws)
  const inbox = []
  ws.addEventListener('message', (e) => inbox.push(JSON.parse(String(e.data))))
  await new Promise((resolve) => ws.addEventListener('open', resolve, { once: true }))
  ws.send(JSON.stringify({ t: 'queue', mode: 'competitive', map: 'drydock' }))
  await sleep(120)
  assert.ok(inbox.some((m) => m.t === 'queued' && m.mode === 'competitive'))

  // 6. Clerk user can customize their Arena callsign and re-sync preserves it
  const renameRes = await fetch(`${base}/api/hub/auth/update`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${synced.token}` },
    body: JSON.stringify({ username: 'CalderAce' })
  })
  assert.equal(renameRes.status, 200)
  const renamed = await renameRes.json()
  assert.equal(renamed.account.username, 'CalderAce')
  assert.equal(renamed.profile.name, 'CalderAce')

  const resyncRes = await fetch(`${base}/api/hub/auth/clerk-sync`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${validJwt}` },
    body: JSON.stringify({})
  })
  assert.equal(resyncRes.status, 200)
  const resynced = await resyncRes.json()
  assert.equal(resynced.isNew, false)
  assert.equal(resynced.account.username, 'CalderAce')
  assert.equal(resynced.account.playerKey, guestKey)
})
