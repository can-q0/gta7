import test from 'node:test'
import assert from 'node:assert/strict'
import { validateEmail, validatePassword, validateUsername } from '../shared/ranking.js'
import { localRooms } from '../scripts/rooms-local.mjs'

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

test('account validators enforce username, email, and password rules', () => {
  assert.equal(validateUsername('Valkyrie_01').ok, true)
  assert.equal(validateUsername('Valkyrie_01').normalized, 'valkyrie_01')
  assert.equal(validateUsername('ab').ok, false)
  assert.equal(validateUsername('_badstart').ok, false)
  assert.equal(validateUsername('has spaces').ok, false)
  assert.equal(validateUsername('a'.repeat(17)).ok, false)

  assert.equal(validateEmail('').ok, true)
  assert.equal(validateEmail('can@example.com').ok, true)
  assert.equal(validateEmail('not-an-email').ok, false)

  assert.equal(validatePassword('123456').ok, true)
  assert.equal(validatePassword('12345').ok, false)
  assert.equal(validatePassword('a'.repeat(73)).ok, false)
})

test('MatchHub supports full account registration, guest migration, login, session auth, profile protection, updates, and logout', async (t) => {
  const runtime = await localRooms()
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

  // 1. Seed a guest profile first so we can verify seamless guest -> account migration
  const guestKey = '1234567890abcdef1234567890abcdef'
  const seedRes = await fetch(`${base}/api/hub/profile`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: guestKey, name: 'GuestSeed', finish: 'silver' })
  })
  assert.equal(seedRes.status, 200)

  // 2. Register an account migrating that guestKey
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
  assert.match(reg.token, /^[a-f0-9]{64}$/)
  assert.equal(reg.account.username, 'ApexPilot')
  assert.equal(reg.account.email, 'pilot@example.com')
  assert.equal(reg.account.playerKey, guestKey, 'migrated existing guest profile key')
  assert.equal(reg.profile.name, 'ApexPilot')
  assert.equal(reg.profile.loadout.finish, 'silver', 'preserved guest loadout on migration')

  // 3. Duplicate username (case-insensitive) and duplicate email are rejected
  const dupUser = await fetch(`${base}/api/hub/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'apexpilot', password: 'another-password' })
  })
  assert.equal(dupUser.status, 409)

  const dupEmail = await fetch(`${base}/api/hub/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'SecondUser', email: 'PILOT@example.com', password: 'another-password' })
  })
  assert.equal(dupEmail.status, 409)

  // 4. Account-owned profile cannot be overwritten without a valid Bearer token
  const unauthPatch = await fetch(`${base}/api/hub/profile`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: guestKey, name: 'Hijacked', finish: 'steel' })
  })
  assert.equal(unauthPatch.status, 401)

  const authPatch = await fetch(`${base}/api/hub/profile`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${reg.token}` },
    body: JSON.stringify({ key: guestKey, name: 'CannotRename', finish: 'steel' })
  })
  assert.equal(authPatch.status, 200)
  const patched = await authPatch.json()
  assert.equal(patched.profile.name, 'ApexPilot', 'account username stays immutable via profile endpoint')
  assert.equal(patched.profile.loadout.finish, 'steel')

  // 5. GET /api/hub/auth/me validates session token
  const meRes = await fetch(`${base}/api/hub/auth/me`, {
    headers: { Authorization: `Bearer ${reg.token}` }
  })
  assert.equal(meRes.status, 200)
  const me = await meRes.json()
  assert.equal(me.authenticated, true)
  assert.equal(me.account.username, 'ApexPilot')

  // 6. Authenticated WebSocket /api/hub/socket?token=... resolves account & profile
  const ws = new WebSocket(`${wsBase}/api/hub/socket?token=${reg.token}`)
  sockets.push(ws)
  let wsPresence = null
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data)
    if (m.t === 'presence' && m.account) wsPresence = m
  }
  const deadline = Date.now() + 5000
  while (!wsPresence && Date.now() < deadline) await sleep(20)
  assert.ok(wsPresence, 'hub socket sends authenticated presence payload')
  assert.equal(wsPresence.account.username, 'ApexPilot')
  assert.equal(wsPresence.profile.key, guestKey)

  // 7. Update email & password, reject wrong current password, then log in with new password via email
  const badPwUpdate = await fetch(`${base}/api/hub/auth/update`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${reg.token}` },
    body: JSON.stringify({ currentPassword: 'wrong-password', newPassword: 'new-password-2' })
  })
  assert.equal(badPwUpdate.status, 401)

  const goodUpdate = await fetch(`${base}/api/hub/auth/update`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${reg.token}` },
    body: JSON.stringify({
      email: 'payout@example.com',
      currentPassword: 'strong-password-1',
      newPassword: 'new-password-2'
    })
  })
  assert.equal(goodUpdate.status, 200)
  const upd = await goodUpdate.json()
  assert.equal(upd.account.email, 'payout@example.com')

  // Wrong password rejected on login
  const badLogin = await fetch(`${base}/api/hub/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'ApexPilot', password: 'strong-password-1' })
  })
  assert.equal(badLogin.status, 401)

  // Login succeeds by email + new password
  const loginRes = await fetch(`${base}/api/hub/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'payout@example.com', password: 'new-password-2' })
  })
  assert.equal(loginRes.status, 200)
  const loggedIn = await loginRes.json()
  assert.equal(loggedIn.ok, true)
  assert.equal(loggedIn.account.username, 'ApexPilot')

  // 8. Logout invalidates session token
  const logoutRes = await fetch(`${base}/api/hub/auth/logout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loggedIn.token}` },
    body: JSON.stringify({})
  })
  assert.equal(logoutRes.status, 200)

  const afterLogout = await fetch(`${base}/api/hub/auth/me`, {
    headers: { Authorization: `Bearer ${loggedIn.token}` }
  })
  const afterData = await afterLogout.json()
  assert.equal(afterData.authenticated, false)
})
