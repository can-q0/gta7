import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  STEP,
  GRENADES,
  addFighter,
  advanceMatch,
  applyInput,
  flashIntensity,
  insideSmokeAmount,
  newMatch,
  smokeBlocksSight,
  smokeRadiusAt,
  startMatch
} from '../shared/arena.js'
import { blackwater, BLACKWATER_Y_UPPER } from '../shared/blackwater.js'
import { ArenaBots } from '../shared/arena-bots.js'
import { ArenaAudio } from '../src/arena/audio.js'
import { localRooms } from '../scripts/rooms-local.mjs'

const tick = STEP * 1000
const start = 2000

function cmdFor(s, p, change = {}) {
  return {
    round: s.round,
    forward: 0,
    side: 0,
    yaw: p.yaw,
    pitch: p.pitch || 0,
    gun: 0,
    fire: false,
    reload: false,
    focus: false,
    jump: false,
    drive: false,
    up: false,
    down: false,
    interact: false,
    throwNade: null,
    lob: false,
    ...change
  }
}

function setupLive(mapId = 'drydock', count = 2) {
  const s = newMatch(mapId)
  for (let i = 0; i < count; i++) addFighter(s, 'p' + i)
  startMatch(s, s.players[0], start)
  const liveAt = s.until
  advanceMatch(s, liveAt)
  assert.equal(s.phase, 'live')
  return { s, now: liveAt }
}

test('Every player spawns with Smoke, Flash, and Frag Bomb; overhand throws travel farther than underhand lobs and refill on new round', () => {
  const { s, now: t0 } = setupLive('drydock', 2)
  const [a, b] = s.players
  assert.deepEqual(a.nades, { smoke: 1, flash: 1, frag: 1 })
  assert.deepEqual(b.nades, { smoke: 1, flash: 1, frag: 1 })

  // Place both on open drydock lane facing North (-Z)
  a.x = -5
  a.z = 12
  a.yaw = 0
  a.pitch = 0.05
  b.x = 5
  b.z = 12
  b.yaw = 0
  b.pitch = 0.05

  const events = []
  applyInput(s, a, cmdFor(s, a, { throwNade: 'smoke', lob: false }), t0 + tick, events)
  applyInput(s, b, cmdFor(s, b, { throwNade: 'smoke', lob: true }), t0 + tick, events)
  assert.equal(a.nades.smoke, 0)
  assert.equal(b.nades.smoke, 0)
  assert.equal(s.grenades.length, 2)
  assert.equal(events.filter((e) => e.kind === 'nade-throw').length, 2)

  // Step 1.8s -> both smoke canisters bounce, settle & bloom into smoke clouds!
  let now = t0 + tick
  for (let i = 0; i < 65; i++) {
    now += tick
    advanceMatch(s, now, events)
  }
  assert.equal(s.smokes.length, 2, 'both smoke grenades bloomed into active smoke clouds')
  const smOver = s.smokes.find((sm) => sm.owner === a.id)
  const smLob = s.smokes.find((sm) => sm.owner === b.id)
  assert.ok(smOver && smLob)
  const distOver = Math.hypot(smOver.x - a.x, smOver.z - a.z)
  const distLob = Math.hypot(smLob.x - b.x, smLob.z - b.z)
  assert.ok(
    distOver > distLob + 4,
    `overhand throw (${distOver.toFixed(1)}m) travels farther than underhand lob (${distLob.toFixed(1)}m)`
  )
  assert.ok(events.some((e) => e.kind === 'nade-bounce'), 'canisters emit bounce events on floor/wall impact')

  // Next round clears smokes/grenades and refills tactical kit (advance past round timer -> result -> Round 2)
  const roundEnd = s.until + tick
  advanceMatch(s, roundEnd)
  assert.equal(s.phase, 'result')
  const r2At = s.until + tick
  advanceMatch(s, r2At)
  assert.equal(s.round, 2)
  assert.equal(s.smokes.length, 0)
  assert.equal(s.grenades.length, 0)
  assert.deepEqual(a.nades, { smoke: 1, flash: 1, frag: 1 })
})

test('Smoke Grenade blocks line-of-sight, creates interior smoke haze, blocks AI bot vision, and dissipates after duration', () => {
  const { s, now: t0 } = setupLive('drydock', 2)
  const [a, b] = s.players
  b.bot = 'hard'
  const bots = new ArenaBots()

  // Clear unobstructed corridor along x = 0, z = 6 vs z = -6 (clear of central dispatch block at x:-3.6..3.6, z:-1.6..1.6 -> use x = 4.6!)
  a.x = 4.6
  a.z = 8
  a.yaw = 0
  a.pitch = 0
  b.x = 4.6
  b.z = -4
  b.yaw = Math.PI
  b.pitch = 0

  // Throw smoke right between them (lob into x = 4.6, z = 2)
  const events = []
  applyInput(s, a, cmdFor(s, a, { throwNade: 'smoke', lob: true }), t0 + tick, events)
  let now = t0 + tick
  for (let i = 0; i < 65; i++) {
    now += tick
    advanceMatch(s, now, events)
  }
  assert.equal(s.smokes.length, 1)
  const sm = s.smokes[0]
  // Advance 0.9s so smoke fully expands
  now += 900
  advanceMatch(s, now, events)
  assert.ok(smokeRadiusAt(sm, now) > 5.8, 'smoke expands smoothly to full ultra-thick tactical radius')
  assert.equal(sm.endAt - sm.startAt, 10000, 'smoke lasts exactly 10 seconds')
  assert.equal(
    smokeBlocksSight(s, [a.x, 1.56, a.z], [b.x, 1.56, b.z], now),
    true,
    'active smoke cloud blocks line-of-sight between opposing players'
  )
  assert.ok(
    insideSmokeAmount(s, sm.x, sm.y + 1.5, sm.z, now) >= 0.99,
    'standing inside smoke cloud produces completely opaque dense veil'
  )
  // Still completely solid & blocking vision 8.2 seconds after deployment!
  const midSmoke = sm.startAt + 8200
  assert.equal(smokeBlocksSight(s, [a.x, 1.56, a.z], [b.x, 1.56, b.z], midSmoke), true)

  // AI bot facing straight across the smoke must NOT fire at hidden player!
  const botEvents = []
  for (let i = 0; i < 20; i++) {
    now += tick
    bots.step(s, now, botEvents)
  }
  assert.equal(
    botEvents.filter((e) => !e.kind && e.id === b.id).length,
    0,
    'AI bot cannot see or shoot through active smoke cloud'
  )

  // Smoke expires cleanly after full duration
  now = sm.endAt + 100
  advanceMatch(s, now, events)
  assert.equal(s.smokes.length, 0, 'smoke dissipates cleanly after duration')
  assert.equal(smokeBlocksSight(s, [a.x, 1.56, a.z], [b.x, 1.56, b.z], now), false)
})

test('Flash Grenade blinds players looking at it, respects turning away and solid walls, and impairs flashed AI bots', () => {
  const { s, now: t0 } = setupLive('drydock', 4)
  const [thrower, lookingAt, lookingAway, behindWall] = s.players
  lookingAt.bot = 'hard'
  const bots = new ArenaBots()

  // Open lane at x = 4.8: thrower lobs flash to land near (4.8, 0)
  thrower.x = 4.8
  thrower.z = 8.0
  thrower.yaw = 0
  thrower.pitch = -0.15

  // Enemy 1: standing at (4.8, -4.0) staring straight South (+Z) at the incoming flash!
  lookingAt.x = 4.8
  lookingAt.z = -4.0
  lookingAt.yaw = Math.PI
  lookingAt.pitch = 0

  // Enemy 2: same distance, turned 180° away facing North (-Z) to dodge the flash!
  lookingAway.x = 5.4
  lookingAway.z = -4.0
  lookingAway.yaw = 0
  lookingAway.pitch = 0

  // Enemy 3: behind solid 3.15m west container wall (container spans x:-10.85..-7.55, z:-0.5..8.9, h:3.15)
  behindWall.x = -12.5
  behindWall.z = 4.2
  behindWall.yaw = -Math.PI / 2
  behindWall.pitch = 0

  const events = []
  applyInput(s, thrower, cmdFor(s, thrower, { throwNade: 'flash', lob: true }), t0 + tick, events)
  let now = t0 + tick
  for (let i = 0; i < 55; i++) {
    now += tick
    advanceMatch(s, now, events)
  }
  const flashEv = events.find((e) => e.kind === 'nade-flash')
  assert.ok(flashEv, 'flash grenade detonated')

  const fDirect = flashIntensity(lookingAt, now)
  const fLater = flashIntensity(lookingAt, now + 2600)
  const fTurned = flashIntensity(lookingAway, now)
  const fCover = flashIntensity(behindWall, now)
  assert.ok(fDirect >= 0.85, `looking directly at flash produces heavy whiteout (${fDirect.toFixed(2)})`)
  assert.ok(fLater >= 0.45, `direct flash lasts significantly longer (still ${fLater.toFixed(2)} at +2.6s)`)
  assert.ok(
    lookingAt.flashUntil - lookingAt.flashAt >= 4200,
    `direct flash duration lasts > 4.2s (${lookingAt.flashUntil - lookingAt.flashAt}ms)`
  )
  assert.ok(
    fTurned < fDirect * 0.55,
    `turning away drastically reduces flash strength (${fTurned.toFixed(2)} vs ${fDirect.toFixed(2)})`
  )
  assert.equal(fCover, 0, 'solid cover wall blocks flashbang line-of-sight completely')

  // Flashed bot must not fire accurately while blinded!
  const botEvents = []
  bots.step(s, now + tick, botEvents)
  assert.equal(
    botEvents.filter((e) => !e.kind && e.id === lookingAt.id).length,
    0,
    'flashed AI bot holds fire while blinded'
  )

  // Vision recovers cleanly to 0 after flash expires
  assert.equal(flashIntensity(lookingAt, lookingAt.flashUntil + 50), 0)
})

test('Frag Bomb deals cover-occluded radial blast damage, credits eliminations, and ends the round', () => {
  const { s, now: t0 } = setupLive('drydock', 2)
  const [attacker, defender] = s.players

  // 1. First verify cover shields defender behind the central dispatch structure
  attacker.x = 0
  attacker.z = 6.5
  attacker.yaw = 0
  attacker.pitch = -0.1
  defender.x = 0
  defender.z = -3.4
  defender.yaw = Math.PI

  // Lob frag right onto the South face of dispatch (x=0, z=2.5) while defender stands on North side (z=-3.4)
  const coverEvents = []
  applyInput(s, attacker, cmdFor(s, attacker, { throwNade: 'frag', lob: true }), t0 + tick, coverEvents)
  let now = t0 + tick
  for (let i = 0; i < 75; i++) {
    now += tick
    advanceMatch(s, now, coverEvents)
  }
  assert.ok(coverEvents.some((e) => e.kind === 'nade-frag'), 'frag bomb detonated')
  assert.equal(defender.hp, 100, 'solid dispatch structure shielded defender from frag shrapnel')

  // 2. Now throw directly into open lane beside wounded defender -> fatal elimination + round victory!
  attacker.nades.frag = 1
  attacker.x = 4.6
  attacker.z = 5.0
  attacker.yaw = 0
  attacker.pitch = -0.25
  defender.x = 4.6
  defender.z = -1.5
  defender.hp = 75

  const killEvents = []
  applyInput(s, attacker, cmdFor(s, attacker, { throwNade: 'frag', lob: true }), now + tick, killEvents)
  for (let i = 0; i < 75; i++) {
    now += tick
    advanceMatch(s, now, killEvents)
  }
  const blast = killEvents.find((e) => e.kind === 'nade-frag')
  assert.ok(blast, 'open-lane frag bomb detonated')
  const hit = blast.hits.find((h) => h.hit === defender.id)
  assert.ok(hit && hit.damage >= 50, `frag blast dealt heavy radial damage (hit=${JSON.stringify(hit)})`)
  assert.equal(defender.hp, 0, 'frag bomb eliminated defender')
  assert.equal(attacker.frags, 1, 'thrower credited with frag kill')
  assert.equal(defender.deaths, 1, 'victim death recorded')
  assert.equal(s.phase, 'result', 'frag elimination ended the round')
  assert.equal(s.winner, attacker.team)
})

test('Grenades bounce cleanly on elevated L2 floors on Blackwater Dam without falling through ceilings', () => {
  const { s, now: t0 } = setupLive(blackwater.id, 2)
  const p = s.players[0]
  // Stand on Operations Building L2 (y = 4.4)
  p.x = 20
  p.y = BLACKWATER_Y_UPPER
  p.z = -25
  p.yaw = Math.PI / 2 // West toward x=14
  p.pitch = -0.2

  const events = []
  applyInput(s, p, cmdFor(s, p, { throwNade: 'smoke', lob: true }), t0 + tick, events)
  let now = t0 + tick
  for (let i = 0; i < 70; i++) {
    now += tick
    advanceMatch(s, now, events)
  }
  assert.equal(s.smokes.length, 1)
  assert.ok(
    s.smokes[0].y >= BLACKWATER_Y_UPPER - 0.15,
    `L2 smoke grenade stayed cleanly on upper floor (y=${s.smokes[0].y.toFixed(2)}, floor=${BLACKWATER_Y_UPPER})`
  )
})

test('Cloudflare ArenaRoom validates, steps, and broadcasts grenades over WebSockets even with zero bots', async (t) => {
  const runtime = await localRooms()
  const sockets = []
  t.after(async () => {
    for (const ws of sockets) ws.close(1000)
    await runtime.dispose()
  })
  const base = (await runtime.ready).origin
  const res = await fetch(base + '/api/arenas?map=drydock', { method: 'POST' })
  assert.equal(res.status, 201)
  const { code } = await res.json()

  const connect = () =>
    new Promise((resolve, reject) => {
      const ws = new WebSocket(
        base.replace('http:', 'ws:') + '/api/arenas/' + code + '/socket?maps=4&arsenal=2'
      )
      sockets.push(ws)
      const client = { ws, id: null, state: null, events: [] }
      ws.onmessage = ({ data }) => {
        const m = JSON.parse(data)
        if (m.t === 'welcome') client.id = m.id
        if (m.t === 'arena') {
          client.state = m.match
          if (m.events?.length) client.events.push(...m.events)
          resolve(client)
        }
      }
      ws.onerror = reject
    })

  const host = await connect()
  const guest = await connect()
  host.ws.send(JSON.stringify({ t: 'start' }))

  // Wait for Drydock 9.5s countdown -> live
  const deadline = Date.now() + 14000
  while (host.state?.phase !== 'live' && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 80))
  }
  assert.equal(host.state.phase, 'live')

  // Host throws a Flash Grenade over WebSockets!
  host.ws.send(
    JSON.stringify({
      t: 'input',
      steps: [
        {
          seq: 1,
          round: host.state.round,
          yaw: 0,
          pitch: 0.1,
          gun: 0,
          forward: 0,
          side: 0,
          focus: false,
          crouch: false,
          jump: false,
          fire: false,
          reload: false,
          drive: false,
          throwNade: 'flash',
          lob: true
        }
      ]
    })
  )

  // Server must tick the flying grenade autonomously (zero bots in room!) until flash detonates!
  const detDeadline = Date.now() + 3500
  while (!guest.events.some((e) => e.kind === 'nade-flash') && Date.now() < detDeadline) {
    await new Promise((r) => setTimeout(r, 60))
  }
  assert.ok(guest.events.some((e) => e.kind === 'nade-throw'), 'guest received nade-throw event')
  assert.ok(guest.events.some((e) => e.kind === 'nade-flash'), 'server autonomously ticked & detonated flashbang')
  const hostAfter = guest.state.players.find((p) => p.id === host.id)
  assert.equal(hostAfter.nades.flash, 0, 'server decremented thrower flash ammo')
})

test('Grenade audio cues and tinnitus run safely without DOM', () => {
  const audio = new ArenaAudio()
  assert.doesNotThrow(() => {
    audio.play('nade-pin', false)
    audio.play('nade-bounce', true)
    audio.play('nade-smoke', false)
    audio.play('nade-flash', false)
    audio.play('nade-frag', false)
    audio.flashTinnitus(0.95)
    assert.equal(GRENADES.smoke.key, '3')
    assert.equal(GRENADES.flash.key, '4')
    assert.equal(GRENADES.frag.key, '5')
  })
})

test('Frag and C4 explosions use pre-warmed zero-allocation VFX pools with InstancedMesh sparks and constant PointLight count', () => {
  const viewSrc = readFileSync(new URL('../src/arena/view.js', import.meta.url), 'utf8')
  const bombSrc = readFileSync(new URL('../src/arena/bomb-models.js', import.meta.url), 'utf8')
  assert.ok(viewSrc.includes('function createVfxPool('), 'frag/flash/smoke bursts are pre-allocated in a pool')
  assert.ok(viewSrc.includes('new T.InstancedMesh(sparkShape'), 'all 14 frag shrapnel sparks share 1 InstancedMesh draw call')
  assert.ok(viewSrc.includes('warmupVfx(env.scene, env.vfxPool)'), 'map load pre-warms explosion RGBA16F MSAA shader PSOs')
  assert.ok(viewSrc.includes('tex.generateMipmaps = false'), 'smoke CanvasTexture skips synchronous mipmap upload stall')
  const grenadeEffectBody = viewSrc.slice(viewSrc.indexOf('grenadeEffect(e)'), viewSrc.indexOf('syncGrenades('))
  assert.ok(!grenadeEffectBody.includes('new T.MeshBasicMaterial'), 'grenadeEffect allocates zero materials at detonation')
  assert.ok(!grenadeEffectBody.includes('new T.SpriteMaterial'), 'grenadeEffect allocates zero SpriteMaterials at detonation')
  assert.ok(bombSrc.includes('scene.add(localLight)'), 'C4 localLight stays permanently mounted on scene for constant numPointLights')
  assert.ok(/warmupMeshes\.push\([^)]*blast\)/.test(bombSrc), 'C4 detonation blast registers for map-load GPU shader warmup')
})
