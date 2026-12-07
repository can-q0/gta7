import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {
  STEP,
  KNIVES,
  KNIFE_SLOT,
  KNIFE_GUN_INDEX,
  KNIFE_STATS,
  DEFAULT_KNIFE_ID,
  addFighter,
  advanceMatch,
  applyInput,
  equipped,
  guns,
  knifeById,
  knifeRarity,
  newMatch,
  primaries,
  sanitizeKnife,
  selectKnife,
  startMatch,
  walk,
  weaponMetrics
} from '../shared/arena.js'
import {
  generateKnifeSkinPBR,
  knifeModel,
  knifeStudioFraming
} from '../src/arena/knife-models.js'
import { ArenaAudio } from '../src/arena/audio.js'
import { localRooms } from '../scripts/rooms-local.mjs'

const idle = {
  yaw: 0,
  pitch: 0,
  forward: 0,
  side: 0,
  gun: 0,
  focus: false,
  fire: false,
  crouch: false,
  jump: false,
  reload: false,
  drive: false
}

function liveDuel(opts = {}) {
  const s = newMatch('drydock', opts)
  const a = addFighter(s, 'a', 0, 'Alpha', 0, { knife: 'karambit_fade' })
  const b = addFighter(s, 'b', 0, 'Bravo', 1, { knife: 'butterfly_doppler' })
  startMatch(s, a, 0)
  const liveAt = s.until
  advanceMatch(s, liveAt)
  assert.equal(s.phase, 'live')
  return { s, a, b, now: liveAt }
}

test('Knife catalog includes 1 default knife + 8 unique sculpted skins (9 total) and keeps primaries intact', () => {
  assert.equal(KNIVES.length, 9)
  const defaults = KNIVES.filter((k) => k.isDefault)
  assert.equal(defaults.length, 1)
  assert.equal(defaults[0].id, DEFAULT_KNIFE_ID)
  assert.equal(defaults[0].id, 'tactical')

  const ids = new Set(KNIVES.map((k) => k.id))
  const designs = new Set(KNIVES.map((k) => k.design))
  const skins = new Set(KNIVES.map((k) => k.skin))
  assert.equal(ids.size, 9, 'all 9 knife IDs are unique')
  assert.equal(designs.size, 9, 'all 9 knife 3D designs are distinct')
  assert.equal(skins.size, 9, 'all 9 knife skins are distinct')

  for (const k of KNIVES) {
    assert.equal(knifeById(k.id).id, k.id)
    assert.ok(knifeRarity(k).label.length > 0)
    assert.ok(Array.isArray(k.swatch) && k.swatch.length >= 2)
    assert.ok(typeof k.accent === 'string' && k.accent.startsWith('#'))
  }
  assert.equal(sanitizeKnife('karambit_fade'), 'karambit_fade')
  assert.equal(sanitizeKnife('nonexistent_blade'), DEFAULT_KNIFE_ID)
  assert.equal(sanitizeKnife(null), DEFAULT_KNIFE_ID)

  assert.equal(primaries.length, 8, 'knife is not added to primary buy list')
  assert.equal(guns[KNIFE_GUN_INDEX].melee, true)
  const metrics = weaponMetrics(guns[KNIFE_GUN_INDEX])
  assert.equal(metrics.length, 5)
  for (const row of metrics) {
    assert.ok(row.score >= 0 && row.score <= 100 && row.text.length > 0)
  }
})

test('Equipping knife boosts sprint speed to 1.22x, RMB does not slow movement, and survives weapon rules & primaryLost', () => {
  const { s, a, now } = liveDuel({ rules: { weapons: 'sidearm' } })
  const events = []
  a.primaryLost = true
  // Even with sidearm-only rules and primaryLost, knife (slot 2) can be equipped!
  applyInput(s, a, { ...idle, round: s.round, gun: KNIFE_SLOT }, now + 100, events)
  assert.equal(a.gun, KNIFE_SLOT)
  assert.equal(equipped(a), KNIFE_GUN_INDEX)

  // Compare walk distance over 20 ticks: knife (even with focus:true) vs primary carbine
  const pKnife = { ...a, x: -6, z: 12, y: 0, vy: 0, gun: KNIFE_SLOT, primary: 0 }
  const pRifle = { ...a, x: -6, z: 12, y: 0, vy: 0, gun: 0, primary: 0 }
  for (let i = 0; i < 20; i++) {
    walk(pKnife, { ...idle, forward: 1, focus: true }, s, now + 200 + i * STEP * 1000)
    walk(pRifle, { ...idle, forward: 1, focus: false }, s, now + 200 + i * STEP * 1000)
  }
  const distKnife = 12 - pKnife.z
  const distRifle = 12 - pRifle.z
  assert.ok(
    distKnife > distRifle * 1.18,
    `knife sprint (${distKnife.toFixed(2)}m) should be ~1.22x faster than rifle (${distRifle.toFixed(2)}m)`
  )

  // selectKnife updates and sanitizes
  assert.equal(selectKnife(s, a, 'kukri_magma'), true)
  assert.equal(a.knife, 'kukri_magma')
  selectKnife(s, a, 'bogus_knife')
  assert.equal(a.knife, DEFAULT_KNIFE_ID)
})

test('Quick slash, heavy stab, head hits, and instant-kill backstabs apply exact melee damage and respect wall cover', () => {
  const { s, a, b, now } = liveDuel()
  const events = []

  // Equip knife on open west lane (x = -12) facing North (-Z): yaw = 0
  Object.assign(a, { x: -12, y: 0, z: 10, yaw: 0, pitch: 0 })
  Object.assign(b, { x: -12, y: 0, z: 8.4, yaw: Math.PI, pitch: 0, hp: 100 }) // facing attacker (front)
  applyInput(s, a, { ...idle, round: s.round, gun: KNIFE_SLOT }, now + 100, events)
  assert.equal(a.gun, KNIFE_SLOT)

  // Wait past drawMs (320ms), then Quick Slash (LMB) front body -> 52 dmg
  const tSlash = now + 500
  applyInput(s, a, { ...idle, round: s.round, gun: KNIFE_SLOT, fire: true, pitch: -0.15 }, tSlash, events)
  assert.equal(events.length, 1)
  assert.equal(events[0].melee, true)
  assert.equal(events[0].heavy, false)
  assert.equal(events[0].backstab, false)
  assert.equal(events[0].hit, b.id)
  assert.equal(events[0].impact.damage, KNIFE_STATS.slashDamage)
  assert.equal(b.hp, 100 - KNIFE_STATS.slashDamage)

  // Reset B HP, Heavy Stab (RMB) front body -> 72 dmg
  b.hp = 100
  const tHeavy = tSlash + KNIFE_STATS.slashDelay + 50
  applyInput(s, a, { ...idle, round: s.round, gun: KNIFE_SLOT, focus: true, pitch: -0.15 }, tHeavy, events)
  const heavyEvt = events[events.length - 1]
  assert.equal(heavyEvt.melee, true)
  assert.equal(heavyEvt.heavy, true)
  assert.equal(heavyEvt.backstab, false)
  assert.equal(heavyEvt.impact.damage, KNIFE_STATS.heavyDamage)
  assert.equal(b.hp, 100 - KNIFE_STATS.heavyDamage)

  // Turn B around (yaw = 0 -> facing away from A) -> Quick Slash backstab = 85 dmg
  b.hp = 100
  b.yaw = 0
  const tBackSlash = tHeavy + KNIFE_STATS.heavyDelay + 50
  applyInput(s, a, { ...idle, round: s.round, gun: KNIFE_SLOT, fire: true, pitch: -0.15 }, tBackSlash, events)
  const backSlashEvt = events[events.length - 1]
  assert.equal(backSlashEvt.backstab, true)
  assert.equal(backSlashEvt.impact.damage, KNIFE_STATS.slashBackDamage)
  assert.equal(b.hp, 100 - KNIFE_STATS.slashBackDamage)

  // Cover wall between A and B blocks knife completely & triggers wall surface spark!
  b.hp = 100
  Object.assign(a, { x: 0, y: 0, z: 2.3, yaw: 0, pitch: 0 })
  Object.assign(b, { x: 0, y: 0, z: 0.5, yaw: 0, pitch: 0 })
  // Central drydock container occupies z in [-1.6, 1.6]
  const tWall = tBackSlash + KNIFE_STATS.slashDelay + 50
  applyInput(s, a, { ...idle, round: s.round, gun: KNIFE_SLOT, fire: true }, tWall, events)
  const wallEvt = events[events.length - 1]
  assert.equal(wallEvt.hit, null, 'container wall blocks knife slash')
  assert.ok(wallEvt.surface, 'wall slash reports surface hit for metallic sparks')
  assert.equal(b.hp, 100)

  // Heavy Backstab on open lane -> instant elimination (150 dmg vs 100 HP)
  Object.assign(a, { x: -12, y: 0, z: 10, yaw: 0, pitch: 0 })
  Object.assign(b, { x: -12, y: 0, z: 8.4, yaw: 0, pitch: 0, hp: 100 })
  const tBackHeavy = tWall + KNIFE_STATS.slashDelay + 50
  applyInput(s, a, { ...idle, round: s.round, gun: KNIFE_SLOT, focus: true, pitch: -0.15 }, tBackHeavy, events)
  const killEvt = events[events.length - 1]
  assert.equal(killEvt.heavy, true)
  assert.equal(killEvt.backstab, true)
  assert.equal(killEvt.out, true, 'heavy backstab eliminates full-HP opponent in one strike')
  assert.equal(b.hp, 0)
  assert.equal(a.frags, 1)
})

test('All 9 sculpted 3D knife models and procedural PBR skin textures build cleanly without DOM', () => {
  const signatures = new Set()
  for (const k of KNIVES) {
    const pbr = generateKnifeSkinPBR(k.id)
    assert.ok(pbr.map instanceof T.DataTexture, `${k.id} generates albedo DataTexture`)
    assert.ok(pbr.normalMap instanceof T.DataTexture, `${k.id} generates Sobel normal DataTexture`)
    assert.ok(pbr.roughnessMap instanceof T.DataTexture, `${k.id} generates roughness DataTexture`)
    assert.ok(
      pbr.emissiveMap === null || pbr.emissiveMap instanceof T.DataTexture,
      `${k.id} emissiveMap is null or DataTexture`
    )
    if (k.id === 'kunai_neon' || k.id === 'kukri_magma') {
      assert.ok(pbr.emissiveMap instanceof T.DataTexture, `${k.id} generates glowing emissive DataTexture`)
    }
    assert.ok(pbr.map.image.data.length === 256 * 256 * 4)

    const worldParent = new T.Group()
    const worldMesh = knifeModel(worldParent, k.id, false)
    assert.ok(worldMesh instanceof T.Group)
    let worldVerts = 0
    let meshCount = 0
    worldMesh.traverse((o) => {
      if (o.isMesh && o.geometry?.attributes?.position) {
        meshCount++
        worldVerts += o.geometry.attributes.position.count
      }
    })
    assert.ok(meshCount >= 4 && worldVerts > 100, `${k.id} has sculpted multi-part geometry (${meshCount} meshes, ${worldVerts} verts)`)
    const box = new T.Box3().setFromObject(worldMesh)
    const size = new T.Vector3()
    box.getSize(size)
    assert.ok(size.z > 0.15 && size.z < 1.2, `${k.id} has realistic blade length (${size.z.toFixed(3)}m)`)
    signatures.add(`${meshCount}:${worldVerts}`)

    const vmParent = new T.Group()
    const vm = knifeModel(vmParent, k.id, true)
    assert.ok(vm.getObjectByName('KnifeRightHand'), `${k.id} viewmodel mounts tactical right hand`)
    assert.ok(vm.getObjectByName('KnifeBladePivot'), `${k.id} viewmodel exposes KnifeBladePivot`)

    if (k.id === 'butterfly_doppler') {
      assert.ok(vm.getObjectByName('SafeHandle'), 'Balisong exposes SafeHandle for butterfly fan animation')
      assert.ok(vm.getObjectByName('BiteHandle'), 'Balisong exposes BiteHandle for butterfly fan animation')
    }

    const frame = knifeStudioFraming(k.id)
    assert.ok(Number.isFinite(frame.targetLen) && Number.isFinite(frame.yawOff) && Number.isFinite(frame.tiltZ))
  }
  assert.ok(signatures.size >= 7, `knife designs have distinct 3D geometry profiles (${signatures.size}/9 unique vertex counts)`)
})

test('All 7 knife audio cues run safely without DOM', () => {
  const audio = new ArenaAudio()
  assert.doesNotThrow(() => {
    for (const cue of [
      'knife-draw',
      'knife-slash',
      'knife-heavy',
      'knife-hit',
      'knife-backstab',
      'knife-wall',
      'knife-inspect'
    ]) {
      audio.play(cue, false)
      audio.play(cue, true)
    }
  })
})

test('MatchHub persists equipped knife in SQLite and ArenaRoom syncs knife loadouts & melee attacks over WebSockets', async (t) => {
  const runtime = await localRooms()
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

  const playerKey = 'a1b2c3d4e5f60718293a4b5c6d7e8f90'
  // 1. Save custom knife to MatchHub profile
  const saveRes = await fetch(base + '/api/hub/profile', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: playerKey, name: 'BladeRunner', knife: 'karambit_fade' })
  })
  assert.equal(saveRes.status, 200)
  const saved = await saveRes.json()
  assert.equal(saved.profile.loadout.knife, 'karambit_fade')

  // 2. Verify reload from MatchHub SQLite
  const statusRes = await fetch(base + '/api/hub/status?key=' + encodeURIComponent(playerKey))
  assert.equal(statusRes.status, 200)
  const statusData = await statusRes.json()
  assert.equal(statusData.profile.loadout.knife, 'karambit_fade')

  // 3. Create room and connect host (with saved knife) + guest
  const createRes = await fetch(base + '/api/arenas?map=drydock', { method: 'POST' })
  assert.equal(createRes.status, 201)
  const { code } = await createRes.json()

  const connect = (key, name) =>
    new Promise((resolve, reject) => {
      const ws = new WebSocket(
        `${base.replace('http:', 'ws:')}/api/arenas/${code}/socket?maps=4&arsenal=2&key=${encodeURIComponent(key)}&name=${encodeURIComponent(name)}`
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

  const host = await connect(playerKey, 'BladeRunner')
  const guest = await connect('f0e1d2c3b4a5968778695a4b3c2d1e0f', 'TargetDummy')

  const hostInitial = host.state.players.find((p) => p.id === host.id)
  assert.equal(hostInitial.knife, 'karambit_fade', 'ArenaRoom loads equipped knife from MatchHub profile')

  // 4. Mid-match loadout switch to Butterfly · Sapphire Doppler
  host.ws.send(JSON.stringify({ t: 'loadout', knife: 'butterfly_doppler', round: host.state.round }))
  const swapDeadline = Date.now() + 2500
  while (
    guest.state.players.find((p) => p.id === host.id)?.knife !== 'butterfly_doppler' &&
    Date.now() < swapDeadline
  ) {
    await new Promise((r) => setTimeout(r, 50))
  }
  assert.equal(
    guest.state.players.find((p) => p.id === host.id)?.knife,
    'butterfly_doppler',
    'mid-match knife swap broadcasts live to all players'
  )

  // 5. Start match, wait for live, equip knife (gun: 2) and perform a Heavy Stab over WebSocket!
  host.ws.send(JSON.stringify({ t: 'start' }))
  const liveDeadline = Date.now() + 9000
  while (host.state?.phase !== 'live' && Date.now() < liveDeadline) {
    await new Promise((r) => setTimeout(r, 80))
  }
  assert.equal(host.state.phase, 'live')

  // Equip knife first
  host.ws.send(
    JSON.stringify({
      t: 'input',
      steps: [
        {
          seq: 1,
          round: host.state.round,
          yaw: 0,
          pitch: 0,
          gun: KNIFE_SLOT,
          forward: 0,
          side: 0,
          focus: false,
          crouch: false,
          jump: false,
          fire: false,
          reload: false,
          drive: false
        }
      ]
    })
  )
  await new Promise((r) => setTimeout(r, 420))
  // Heavy stab (focus: true on gun: 2)
  host.ws.send(
    JSON.stringify({
      t: 'input',
      steps: [
        {
          seq: 2,
          round: host.state.round,
          yaw: 0,
          pitch: 0,
          gun: KNIFE_SLOT,
          forward: 0,
          side: 0,
          focus: true,
          crouch: false,
          jump: false,
          fire: false,
          reload: false,
          drive: false
        }
      ]
    })
  )

  const meleeDeadline = Date.now() + 2500
  while (!guest.events.some((e) => e.melee && e.id === host.id) && Date.now() < meleeDeadline) {
    await new Promise((r) => setTimeout(r, 60))
  }
  const meleeEvt = guest.events.find((e) => e.melee && e.id === host.id)
  assert.ok(meleeEvt, 'guest received authoritative melee attack event over WebSocket')
  assert.equal(meleeEvt.heavy, true)
  assert.equal(meleeEvt.knife, 'butterfly_doppler')
  assert.equal(guest.state.players.find((p) => p.id === host.id)?.gun, KNIFE_SLOT)
})
