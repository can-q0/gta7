import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  GUN_DRAW_DUR,
  GUN_INSPECT_DUR,
  createGunMotionState,
  evalCarbineInspect,
  evalCarbineReload,
  evalGunDraw,
  resetGunMotionState,
  stepGunSprings,
  triggerGunKick
} from '../src/arena/gun-motion.js'
import {
  ADMIN_ONLY_PRIMARY,
  DEFAULT_PRIMARY,
  PREMIUM_PRIMARY,
  addFighter,
  guns,
  isPrimaryUnlocked,
  newMatch,
  primaries,
  primaryUnlockState,
  sanitizeUnlockedPrimary,
  selectPrimary,
  unlockedPrimaries,
  weaponComponents,
  KNIVES
} from '../shared/arena.js'
import { localRooms } from '../scripts/rooms-local.mjs'

test('Carbine spring-physics motion drives strafe bank, sprint low-ready cant, landing bounce, and damped recoil', () => {
  const st = createGunMotionState()

  // Running forward + strafing right builds sprintCarry and strafeRoll
  for (let i = 0; i < 30; i++) {
    stepGunSprings(st, {
      dt: 0.016,
      dYaw: i < 4 ? 0.1 : 0,
      dPitch: 0,
      focus: 0,
      yaw: 0,
      vx: 3.5,
      vz: -5.2,
      vy: 0,
      crouch: false,
      airborne: false,
      reloading: false,
      recentlyFired: false
    })
  }
  assert.ok(st.sprintCarry > 0.65, 'sprinting forward enters tactical low-ready carry')
  assert.ok(st.strafeRoll > 0.5, 'strafing right banks rifle smoothly')

  // Raising ADS smoothly suppresses sprint cant
  for (let i = 0; i < 25; i++) {
    stepGunSprings(st, {
      dt: 0.016,
      focus: 1,
      yaw: 0,
      vx: 0,
      vz: -5.2,
      vy: 0,
      crouch: false,
      airborne: false,
      reloading: false,
      recentlyFired: false
    })
  }
  assert.ok(st.adsEase > 0.99)
  assert.ok(st.sprintCarry < 0.12, 'ADS cancels tactical sprint cant')

  // Firing triggers crisp shoulder recoil + muzzle pitch that damps smoothly back to zero
  triggerGunKick(st, { isCarbine: true, ads: 0 })
  stepGunSprings(st, { dt: 0.016, focus: 0, yaw: 0, vx: 0, vz: 0, vy: 0 })
  assert.ok(st.recZ > 0.005 && st.recPitch > 0.01, 'firing kicks Carbine backward and upward')
  for (let i = 0; i < 65; i++) {
    stepGunSprings(st, { dt: 0.016, focus: 0, yaw: 0, vx: 0, vz: 0, vy: 0 })
  }
  assert.ok(Math.abs(st.recZ) < 0.003 && Math.abs(st.recPitch) < 0.005, 'recoil spring settles cleanly')

  // Jump landing compresses rifle downward then recovers
  stepGunSprings(st, { dt: 0.016, yaw: 0, vx: 0, vz: 0, vy: -5.0, airborne: true })
  stepGunSprings(st, { dt: 0.016, yaw: 0, vx: 0, vz: 0, vy: 0, airborne: false })
  assert.ok(st.landY < -0.002, 'landing from jump dips rifle into shoulder')
  resetGunMotionState(st)
  assert.equal(st.landY, 0)
})

test('Carbine draw press-check, 4-phase tactical reload (mag drop/insert + bolt slap), and inspect stay finite', () => {
  assert.ok(GUN_DRAW_DUR > 0.3 && GUN_INSPECT_DUR > 1.2)
  for (const u of [0, 0.1, 0.2, 0.35, 0.5, 0.65, 0.75, 0.9, 1]) {
    for (const pose of [evalGunDraw(u, true), evalCarbineReload(u), evalCarbineInspect(u)]) {
      for (const [k, v] of Object.entries(pose)) {
        assert.ok(Number.isFinite(v), `u=${u} ${k} must be finite`)
      }
    }
  }
  // Phase 1 drops mag out; Phase 3 seats mag & racks charging handle; Phase 4 settles cleanly to 0
  const dropPhase = evalCarbineReload(0.2)
  const boltSlapPhase = evalCarbineReload(0.68)
  const endPhase = evalCarbineReload(1)
  assert.ok(dropPhase.magY < -0.15, 'reload Phase 1 drops empty magazine out of magwell')
  assert.equal(boltSlapPhase.magY, 0, 'fresh magazine is seated by Phase 3')
  assert.ok(boltSlapPhase.slideZ > 0.03, 'reload Phase 3 visibly racks bolt carrier / charging handle')
  assert.ok(boltSlapPhase.handY > 0.04 && boltSlapPhase.handZ > 0.12, 'reload Phase 3 left hand reaches up to rack charging handle')
  assert.ok(
    Math.abs(endPhase.px) < 0.001 &&
      Math.abs(endPhase.magY) < 0.001 &&
      endPhase.slideZ === 0 &&
      Math.abs(endPhase.handZ) < 0.001
  )
  // Carbine draw performs quick tactical press-check
  assert.ok(evalGunDraw(0.42, true).slideZ > 0.015)
  // Carbine inspect tilts both sides cleanly
  assert.ok(Math.abs(evalCarbineInspect(0.5).ry) > 0.3)
})

test('Vector Carbine 3D model defines animated Slide bolt carrier, windowed Mag joint, CarbineHand, and open-window holographic optic', () => {
  const src = readFileSync(new URL('../src/arena/weapon-models.js', import.meta.url), 'utf8')
  const carbineBody = src.slice(src.indexOf('function carbine(g, m)'), src.indexOf('function switchback(g, m)'))
  assert.ok(carbineBody.includes("slide.name = 'Slide'"), 'Carbine defines reciprocating Slide bolt carrier + charging handle')
  assert.ok(carbineBody.includes("magGroup.name = 'Mag'"), 'Carbine defines detachable windowed Mag joint')
  assert.ok(carbineBody.includes('m.wood'), 'Carbine restores classic walnut wood AK-47 furniture (stock, handguards, grip)')
  assert.ok(carbineBody.includes('m.redDot'), 'Carbine holographic reflex sight uses rank-synced luminous reticle')
  assert.ok(carbineBody.includes('hood.holes = [win]'), 'Carbine holographic hood has a genuine open see-through window')
  assert.ok(src.includes("carbineHand.name = 'CarbineHand'"), 'Carbine separates left gloved support hand for animated reloads')
  assert.ok(
    src.includes("['Slide', 'Bolt', 'Mag', 'SupportHand', 'CarbineHand']"),
    'weapon() preserves Mag and CarbineHand joints separately from static bake'
  )
})

test('All guns (including Vector carbine and Breakwater rifle) are public for every player', () => {
  const VECTOR_CARBINE = 0
  const BREAKWATER_RIFLE = 5
  assert.equal(ADMIN_ONLY_PRIMARY, null)
  assert.equal(PREMIUM_PRIMARY, null)
  assert.equal(DEFAULT_PRIMARY, VECTOR_CARBINE)
  for (const idx of primaries) {
    assert.equal(guns[idx].access, undefined, `gun ${idx} (${guns[idx].name}) must be public`)
  }

  const freeCtx = { isAdmin: false, isPremium: false }
  assert.equal(unlockedPrimaries(freeCtx).length, primaries.length)
  for (const idx of primaries) {
    assert.equal(isPrimaryUnlocked(idx, freeCtx), true)
    assert.equal(primaryUnlockState(idx, freeCtx).access, 'free')
    assert.equal(sanitizeUnlockedPrimary(idx, freeCtx), idx)
  }

  // Fresh fighter spawns with Vector carbine (DEFAULT_PRIMARY) and can freely switch to any primary
  const s = newMatch()
  const p = addFighter(s, 'p1')
  assert.equal(p.primary, DEFAULT_PRIMARY)
  assert.equal(selectPrimary(s, p, BREAKWATER_RIFLE, freeCtx), true)
  assert.equal(p.primary, BREAKWATER_RIFLE)
  assert.equal(selectPrimary(s, p, VECTOR_CARBINE, freeCtx), true)
  assert.equal(p.primary, VECTOR_CARBINE)
})

test('Free players can equip all primaries live in ArenaRoom while Admin unlocks Sovereign Void knife', async (t) => {
  const ADMIN_TOKEN = 'test-admin-carbine-777'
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
  const playerKey = 'f1e2d3c4b5a697887766554433221100'

  // Create profile & verify all 8 primaries are public from day 1
  const profRes = await fetch(base + '/api/hub/profile', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: playerKey, name: 'RifleTester' })
  })
  assert.equal(profRes.status, 200)
  const VECTOR_CARBINE = 0
  const BREAKWATER_RIFLE = 5
  const prof0 = (await profRes.json()).profile
  assert.equal(prof0.isAdmin, false)
  assert.equal(prof0.isPremium, false)
  assert.equal(prof0.unlockedPrimaries.length, primaries.length)
  assert.ok(prof0.unlockedPrimaries.includes(VECTOR_CARBINE))
  assert.ok(prof0.unlockedPrimaries.includes(BREAKWATER_RIFLE))
  assert.ok(!prof0.unlockedKnives.includes('sovereign_void'))

  // Create arena room and connect player
  const createRes = await fetch(base + '/api/arenas?map=drydock', { method: 'POST' })
  assert.equal(createRes.status, 201)
  const { code } = await createRes.json()

  const client = await new Promise((resolve, reject) => {
    const ws = new WebSocket(
      `${base.replace('http:', 'ws:')}/api/arenas/${code}/socket?maps=4&arsenal=2&key=${encodeURIComponent(playerKey)}&name=RifleTester`
    )
    sockets.push(ws)
    const c = { ws, id: null, match: null, waiters: [] }
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(ev.data)
      if (m.t === 'welcome') c.id = m.id
      if (m.t === 'arena') {
        c.match = m.match
        for (const fn of c.waiters.splice(0)) fn(c.match)
        if (c.id) resolve(c)
      }
    })
    ws.addEventListener('error', reject)
  })

  const waitMatch = (pred, timeoutMs = 2500) =>
    new Promise((resolve, reject) => {
      if (client.match && pred(client.match)) return resolve(client.match)
      const timer = setTimeout(() => reject(new Error('Timed out waiting for arena state')), timeoutMs)
      const check = (m) => {
        if (pred(m)) {
          clearTimeout(timer)
          resolve(m)
        } else {
          client.waiters.push(check)
        }
      }
      client.waiters.push(check)
    })

  const me = () => client.match.players.find((p) => p.id === client.id)
  assert.equal(me().primary, VECTOR_CARBINE, 'free player spawns with public Vector carbine')

  // Free player switches freely between Breakwater rifle (5), Drift SMG (4), and Vector carbine (0)
  client.ws.send(JSON.stringify({ t: 'loadout', primary: BREAKWATER_RIFLE, round: client.match.round }))
  await waitMatch((m) => m.players.find((p) => p.id === client.id)?.primary === BREAKWATER_RIFLE)
  assert.equal(me().primary, BREAKWATER_RIFLE)

  client.ws.send(JSON.stringify({ t: 'loadout', primary: VECTOR_CARBINE, round: client.match.round }))
  await waitMatch((m) => m.players.find((p) => p.id === client.id)?.primary === VECTOR_CARBINE)
  assert.equal(me().primary, VECTOR_CARBINE)

  // Grant Admin from /admin -> unlocks Sovereign · Void Relic admin-only knife live mid-room!
  const adminGrant = await fetch(base + '/api/admin/player/entitlements', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Admin-Token': ADMIN_TOKEN },
    body: JSON.stringify({ playerKey, action: 'set_admin', active: true })
  })
  assert.equal(adminGrant.status, 200)
  const adminJson = await adminGrant.json()
  assert.equal(adminJson.profile.isAdmin, true)
  assert.ok(adminJson.profile.unlockedKnives.includes('sovereign_void'))

  client.ws.send(JSON.stringify({ t: 'loadout', knife: 'sovereign_void', round: client.match.round }))
  await waitMatch((m) => m.players.find((p) => p.id === client.id)?.knife === 'sovereign_void')
  assert.equal(me().knife, 'sovereign_void')

  // Revoking Admin resets equipped admin-only knife back to default
  const adminRevoke = await fetch(base + '/api/admin/player/entitlements', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Admin-Token': ADMIN_TOKEN },
    body: JSON.stringify({ playerKey, action: 'set_admin', active: false })
  })
  assert.equal(adminRevoke.status, 200)
  const revokedJson = await adminRevoke.json()
  assert.equal(revokedJson.profile.isAdmin, false)
  assert.ok(!revokedJson.profile.unlockedKnives.includes('sovereign_void'))
})

test('Every firearm and knife exposes distinct Market hardware components and quick knife controls exist', () => {
  const signatures = new Set()
  for (let i = 0; i <= 8; i++) {
    const comps = weaponComponents(i)
    assert.equal(comps.length, 4, `gun ${i} has 4 tactical component modules`)
    for (const c of comps) {
      assert.ok(c.slot && c.name && c.detail, `gun ${i} component ${c.slot} is populated`)
    }
    const sig = comps.map((c) => c.name).join('|')
    assert.ok(!signatures.has(sig), `gun ${i} components are distinct from other guns (${sig})`)
    signatures.add(sig)
  }

  for (const k of KNIVES) {
    const kComps = weaponComponents(9, k)
    assert.equal(kComps.length, 4, `knife ${k.id} has 4 melee component modules`)
    assert.equal(kComps[0].name, k.design)
    assert.equal(kComps[1].name, k.skin)
  }

  const screenSrc = readFileSync(new URL('../src/arena/screen.js', import.meta.url), 'utf8')
  assert.ok(screenSrc.includes('id="ar-inspect-components"'), 'Market Inspector renders dynamic components grid')
  assert.ok(screenSrc.includes('id="ar-kit-knife-btn"'), 'Weapons dock includes quick-switch Knife slot')
  assert.ok(screenSrc.includes('data-knife-cycle="-1"'), 'Loadout dock includes prev/next knife cycle controls')
  assert.ok(screenSrc.includes('data-knife-filter="unlocked"'), 'Knives gallery includes Unlocked/Locked filter pills')
  assert.ok(screenSrc.includes('class="ar-mkt-meta-slot"'), 'Inspector reserves fixed-height meta slot')
})
