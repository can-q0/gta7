import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {
  ADMIN_SPECIAL_KNIFE_ID,
  DEFAULT_KNIFE_ID,
  KNIVES,
  KNIFE_GUN_INDEX,
  KNIFE_SLOT,
  KNIFE_STATS,
  PREMIUM_KNIFE_ID,
  STEP,
  addFighter,
  advanceMatch,
  applyInput,
  equipped,
  guns,
  isKnifeUnlocked,
  knifeById,
  knifeRarity,
  knifeUnlockState,
  newMatch,
  newlyUnlockedKnives,
  primaries,
  sanitizeKnife,
  sanitizeUnlockedKnife,
  selectKnife,
  startMatch,
  unlockedKnives,
  walk,
  weaponMetrics
} from '../shared/arena.js'
import {
  generateKnifeSkinPBR,
  knifeModel,
  knifeStudioFraming
} from '../src/arena/knife-models.js'
import { ArenaAudio } from '../src/arena/audio.js'
import {
  createKnifeMotionState,
  evalKnifeDraw,
  evalKnifeInspect,
  evalKnifeSwing,
  nextKnifeComboStep,
  registerKnifeHitImpact,
  stepKnifeSprings
} from '../src/arena/knife-motion.js'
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

test('Knife catalog includes 1 default knife + 9 locked custom blades covering all 9 unlock tiers', () => {
  assert.equal(KNIVES.length, 10)
  const defaults = KNIVES.filter((k) => k.isDefault)
  assert.equal(defaults.length, 1)
  assert.equal(defaults[0].id, DEFAULT_KNIFE_ID)
  assert.equal(defaults[0].id, 'tactical')

  const ids = new Set(KNIVES.map((k) => k.id))
  const designs = new Set(KNIVES.map((k) => k.design))
  const skins = new Set(KNIVES.map((k) => k.skin))
  assert.equal(ids.size, 10, 'all 10 knife IDs are unique')
  assert.equal(designs.size, 10, 'all 10 knife 3D designs are distinct')
  assert.equal(skins.size, 10, 'all 10 knife skins are distinct')

  for (const k of KNIVES) {
    assert.equal(knifeById(k.id).id, k.id)
    assert.ok(knifeRarity(k).label.length > 0)
    assert.ok(Array.isArray(k.swatch) && k.swatch.length >= 2)
    assert.ok(typeof k.accent === 'string' && k.accent.startsWith('#'))
  }
  assert.equal(sanitizeKnife('sovereign_void'), ADMIN_SPECIAL_KNIFE_ID)
  assert.equal(sanitizeKnife('nonexistent_blade'), DEFAULT_KNIFE_ID)
  assert.equal(sanitizeKnife(null), DEFAULT_KNIFE_ID)

  // Verify exact unlock conditions:
  // Fresh player (0 games, 1000 RP, free, no grants) ONLY owns default tactical knife
  const fresh = { matches: 0, peakRp: 1000, isPremium: false, grantedKnives: [] }
  assert.deepEqual(unlockedKnives(fresh), ['tactical'])
  assert.equal(sanitizeUnlockedKnife('karambit_fade', fresh), 'tactical')
  assert.equal(sanitizeUnlockedKnife('sovereign_void', fresh), 'tactical')

  // Mission goals: Play 5 matches, Win 10 matches, Get 100 kills
  assert.equal(isKnifeUnlocked('skeleton_glacier', { matches: 4 }), false)
  assert.equal(isKnifeUnlocked('skeleton_glacier', { matches: 5 }), true)
  assert.equal(isKnifeUnlocked('stiletto_emerald', { wins: 9 }), false)
  assert.equal(isKnifeUnlocked('stiletto_emerald', { wins: 10 }), true)
  assert.equal(isKnifeUnlocked('m9_crimson', { frags: 99 }), false)
  assert.equal(isKnifeUnlocked('m9_crimson', { frags: 100 }), true)

  // Rank goals: Gold (1200), Platinum (1800), Diamond (2400), Apex (3000)
  assert.equal(isKnifeUnlocked('tanto_damascus', { peakRp: 1199 }), false)
  assert.equal(isKnifeUnlocked('tanto_damascus', { peakRp: 1200 }), true)
  assert.equal(isKnifeUnlocked('kunai_neon', { peakRp: 1799 }), false)
  assert.equal(isKnifeUnlocked('kunai_neon', { peakRp: 1800 }), true)
  assert.equal(isKnifeUnlocked('butterfly_doppler', { peakRp: 2399 }), false)
  assert.equal(isKnifeUnlocked('butterfly_doppler', { peakRp: 2400 }), true)
  assert.equal(isKnifeUnlocked('kukri_magma', { peakRp: 2999 }), false)
  assert.equal(isKnifeUnlocked('kukri_magma', { peakRp: 3000 }), true)

  // Premium exclusive: Karambit · Solar Fade
  assert.equal(isKnifeUnlocked(PREMIUM_KNIFE_ID, { matches: 999, wins: 500, frags: 5000, peakRp: 5000, isPremium: false }), false)
  assert.equal(isKnifeUnlocked(PREMIUM_KNIFE_ID, { isPremium: true }), true)

  // Admin-only exclusive: Sovereign · Void Relic (even Apex + 999 games + Premium CANNOT unlock without Admin or explicit grant)
  assert.equal(
    isKnifeUnlocked(ADMIN_SPECIAL_KNIFE_ID, { matches: 999, wins: 500, frags: 5000, peakRp: 5000, isPremium: true, isAdmin: false, grantedKnives: [] }),
    false
  )
  assert.equal(isKnifeUnlocked(ADMIN_SPECIAL_KNIFE_ID, { isAdmin: true }), true)
  assert.equal(
    isKnifeUnlocked(ADMIN_SPECIAL_KNIFE_ID, { grantedKnives: [ADMIN_SPECIAL_KNIFE_ID] }),
    true
  )
  assert.equal(knifeUnlockState(ADMIN_SPECIAL_KNIFE_ID, fresh).badge, 'ADMIN ONLY')

  // newlyUnlockedKnives detects milestone crossing cleanly
  const gained = newlyUnlockedKnives({ matches: 4, peakRp: 1150 }, { matches: 5, peakRp: 1210 })
  assert.deepEqual(
    gained.map((g) => g.id).sort(),
    ['skeleton_glacier', 'tanto_damascus']
  )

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

  // selectKnife respects unlockCtx when passed
  assert.equal(selectKnife(s, a, 'kukri_magma', { peakRp: 1000 }), false)
  assert.equal(selectKnife(s, a, 'kukri_magma', { peakRp: 3100 }), true)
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

  // Wait past drawMs (260ms), then Quick Slash (LMB) front body -> 52 dmg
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
  const tWall = tBackSlash + KNIFE_STATS.slashDelay + 50
  applyInput(s, a, { ...idle, round: s.round, gun: KNIFE_SLOT, fire: true }, tWall, events)
  const wallEvt = events[events.length - 1]
  assert.equal(wallEvt.hit, null, 'container wall blocks knife slash')
  assert.ok(wallEvt.surface, 'wall slash reports surface hit for metallic sparks')
  assert.equal(b.hp, 100)

  // Quick slash connects cleanly at ~3.1m with generous horizontal sweep arc
  b.hp = 100
  Object.assign(a, { x: -12, y: 0, z: 10, yaw: 0.16, pitch: 0 })
  Object.assign(b, { x: -12, y: 0, z: 6.9, yaw: Math.PI, pitch: 0 })
  const tLongSlash = tWall + KNIFE_STATS.slashDelay + 50
  applyInput(s, a, { ...idle, round: s.round, gun: KNIFE_SLOT, fire: true, yaw: 0.16, pitch: -0.06 }, tLongSlash, events)
  const longSlashEvt = events[events.length - 1]
  assert.equal(longSlashEvt.hit, b.id, 'quick slash connects cleanly at 3.1m across sweep arc')
  assert.equal(b.hp, 100 - KNIFE_STATS.slashDamage)

  // Heavy Backstab on open lane at extended lunge range (~3.4m) -> instant elimination (150 dmg vs 100 HP)
  Object.assign(a, { x: -12, y: 0, z: 10, yaw: 0, pitch: 0 })
  Object.assign(b, { x: -12, y: 0, z: 6.6, yaw: 0, pitch: 0, hp: 100 })
  const tBackHeavy = tLongSlash + KNIFE_STATS.slashDelay + 50
  applyInput(s, a, { ...idle, round: s.round, gun: KNIFE_SLOT, focus: true, pitch: -0.08 }, tBackHeavy, events)
  const killEvt = events[events.length - 1]
  assert.equal(killEvt.heavy, true)
  assert.equal(killEvt.backstab, true)
  assert.equal(killEvt.out, true, 'heavy backstab eliminates full-HP opponent at extended 3.4m lunge reach')
  assert.equal(b.hp, 0)
  assert.equal(a.frags, 1)
})

test('All 10 sculpted 3D knife models and procedural PBR skin textures build cleanly without DOM', () => {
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
    if (k.id === 'kunai_neon' || k.id === 'kukri_magma' || k.id === 'sovereign_void') {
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

    if (k.id === 'karambit_fade') {
      const ring = vm.getObjectByName('KarambitRing')
      const idxFinger = vm.getObjectByName('KnifeIndexFinger')
      const thumb = vm.getObjectByName('KnifeThumb')
      const lower = vm.getObjectByName('KnifeLowerFingers')
      assert.ok(ring, 'Karambit exposes KarambitRing centered on the spin pivot')
      assert.ok(idxFinger, 'Karambit viewmodel exposes KnifeIndexFinger threaded through the ring')
      assert.ok(thumb, 'Karambit viewmodel exposes KnifeThumb guarding the ring collar')
      assert.ok(lower, 'Karambit viewmodel exposes articulated KnifeLowerFingers')
      vm.updateMatrixWorld(true)
      const ringWorld = new T.Vector3()
      ring.getWorldPosition(ringWorld)
      const pivotWorld = new T.Vector3()
      vm.getObjectByName('KnifeBladePivot').getWorldPosition(pivotWorld)
      assert.ok(
        ringWorld.distanceTo(pivotWorld) < 1e-5,
        'KarambitRing center sits strictly on KnifeBladePivot so spins orbit around the index finger'
      )
      const fingerBox = new T.Box3().setFromObject(idxFinger)
      assert.ok(
        fingerBox.min.x < -0.015 &&
          fingerBox.max.x > 0.015 &&
          fingerBox.min.y <= 0 &&
          fingerBox.max.y >= 0 &&
          fingerBox.min.z <= 0 &&
          fingerBox.max.z >= 0,
        'Index finger passes cleanly right through the center of the Karambit ring along X'
      )
      // At rest, palm + lower fingers completely enclose the handle inside the closed fist (no floating gap)
      // while leaving the circular ring hole completely clear of non-index meshes!
      const palm = vm.getObjectByName('KnifePalm')
      const palmBox = new T.Box3().setFromObject(palm)
      const lowerBox = new T.Box3().setFromObject(lower)
      assert.ok(
        palmBox.min.x < 0 && lowerBox.min.x < -0.015 && lowerBox.max.x > 0.02,
        'Karambit handle sits deeply enclosed inside the closed gloved palm and wrapped fingers'
      )
      const probe = new T.Vector3()
      for (const part of [palm, thumb, lower]) {
        part.traverse((m) => {
          if (!m.isMesh || !m.geometry?.attributes?.position) return
          const pos = m.geometry.attributes.position
          for (let i = 0; i < pos.count; i++) {
            probe.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld)
            if (Math.abs(probe.x) < 0.008) {
              assert.ok(
                Math.hypot(probe.y, probe.z) >= 0.0135,
                `${part.name} must not block the open Karambit ring hole around the index finger`
              )
            }
          }
        })
      }
    }
    if (k.id === 'butterfly_doppler') {
      assert.ok(vm.getObjectByName('SafeHandle'), 'Balisong exposes SafeHandle for butterfly fan animation')
      assert.ok(vm.getObjectByName('BiteHandle'), 'Balisong exposes BiteHandle for butterfly fan animation')
    }
    if (k.id === 'sovereign_void') {
      assert.ok(vm.getObjectByName('VoidCore'), 'Sovereign Void Relic exposes levitating VoidCore crystal')
    }

    const frame = knifeStudioFraming(k.id)
    assert.ok(Number.isFinite(frame.targetLen) && Number.isFinite(frame.yawOff) && Number.isFinite(frame.tiltZ))
  }
  assert.ok(signatures.size >= 8, `knife designs have distinct 3D geometry profiles (${signatures.size}/10 unique vertex counts)`)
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

test('Knife motion spring physics, 3-hit combo, heavy stab, draw & inspect flourishes stay smooth and finite', () => {
  const st = createKnifeMotionState()
  // Strafe right + sprint forward builds positive strafeRoll, fwdLean & sprintFov
  for (let i = 0; i < 30; i++) {
    stepKnifeSprings(st, {
      dt: 0.016,
      dYaw: i < 5 ? 0.12 : 0,
      dPitch: 0,
      yaw: 0,
      vx: 5.5,
      vz: -6.0,
      vy: 0,
      crouch: false,
      airborne: false,
      holdingKnife: true
    })
  }
  assert.ok(st.strafeRoll > 0.5, 'strafing right builds wrist bank')
  assert.ok(st.fwdLean > 0.5, 'sprinting forward leans blade into runner stance')
  assert.ok(st.sprintFov > 1.5 && st.sprintFov <= 3.3, 'sprinting with knife smoothly boosts FOV')

  // Jump -> fall -> touchdown fires landing compression dip spring
  stepKnifeSprings(st, { dt: 0.016, yaw: 0, vx: 0, vz: 0, vy: -5.2, airborne: true, holdingKnife: true })
  stepKnifeSprings(st, { dt: 0.016, yaw: 0, vx: 0, vz: 0, vy: 0, airborne: false, holdingKnife: true })
  assert.ok(st.landY < -0.002, 'landing from jump dips knife arm downward')
  for (let i = 0; i < 60; i++) {
    stepKnifeSprings(st, { dt: 0.016, yaw: 0, vx: 0, vz: 0, vy: 0, airborne: false, holdingKnife: true })
  }
  assert.ok(Math.abs(st.landY) < 0.005, 'landing spring settles smoothly back to zero')

  // Hit-confirm recoil impulse decays cleanly
  registerKnifeHitImpact(st, true)
  assert.equal(st.hitRecoil, 1)
  stepKnifeSprings(st, { dt: 0.05, yaw: 0, vx: 0, vz: 0, vy: 0, airborne: false, holdingKnife: true })
  assert.ok(st.hitRecoil < 0.6 && st.hitRecoil > 0)

  // 3-hit quick slash combo chains 0 -> 1 -> 2 -> 0 within window, resets after pause
  assert.equal(nextKnifeComboStep(st, 1.0), 0)
  assert.equal(nextKnifeComboStep(st, 1.45), 1)
  assert.equal(nextKnifeComboStep(st, 1.9), 2)
  assert.equal(nextKnifeComboStep(st, 2.35), 0)
  assert.equal(nextKnifeComboStep(st, 5.0), 0)

  // Verify every knife inspectStyle produces finite bounded draw, slash, heavy stab, and inspect frames
  const styles = ['tactical', 'karambit', 'butterfly', 'kunai', 'stiletto', 'tanto', 'heavy', 'sovereign']
  for (const style of styles) {
    for (const u of [0, 0.1, 0.25, 0.35, 0.5, 0.75, 0.9, 1]) {
      for (const pose of [
        evalKnifeDraw(u, style),
        evalKnifeSwing(u, false, 0, style),
        evalKnifeSwing(u, false, 1, style),
        evalKnifeSwing(u, false, 2, style),
        evalKnifeSwing(u, true, 0, style),
        evalKnifeInspect(u, style)
      ]) {
        for (const [k, v] of Object.entries(pose)) {
          assert.ok(Number.isFinite(v), `${style} u=${u} ${k} must be finite`)
        }
      }
    }
  }
  // Peak whip phase emits luminous slash ribbon & camera punch
  const peakSlash = evalKnifeSwing(0.24, false, 0, 'karambit')
  const peakHeavy = evalKnifeSwing(0.32, true, 0, 'sovereign')
  assert.ok(peakSlash.trailAlpha > 0.5, 'quick slash whip emits slash trail')
  assert.ok(peakHeavy.trailAlpha > 0.5 && peakHeavy.camPitch < -0.01, 'heavy stab lunges camera & emits trail')
  assert.ok(peakHeavy.coreBoost > 3, 'Sovereign VoidCore flares during heavy stab')
  // Balisong draw fans handles wide mid-flip and snaps closed at u=1
  assert.ok(evalKnifeDraw(0.35, 'butterfly').sFan > 1.2)
  assert.ok(Math.abs(evalKnifeDraw(1, 'butterfly').sFan - 0.015) < 0.001)

  // Karambit finger-in-ring coaxial spin verification across draw, attacks, and inspect
  const kDrawMid = evalKnifeDraw(0.3, 'karambit')
  assert.ok(kDrawMid.fingerOpen > 0.7 && kDrawMid.thumbLift > 0.7, 'Karambit opens fingers & thumb while draw-spinning')
  assert.equal(kDrawMid.bRy, 0)
  assert.equal(kDrawMid.bRz, 0)
  assert.equal(evalKnifeDraw(1, 'karambit').fingerOpen, 0, 'Karambit fingers clamp shut after draw catch')

  // Karambit heavy overhead rip clamps grip tight during impact and spins 360° around finger on recovery
  const kHeavyHit = evalKnifeSwing(0.3, true, 0, 'karambit')
  const kHeavyRec = evalKnifeSwing(0.72, true, 0, 'karambit')
  assert.ok(kHeavyHit.trailAlpha > 0.8 && kHeavyHit.fingerOpen === 0 && kHeavyHit.thumbLift === 0)
  assert.ok(kHeavyRec.fingerOpen > 0.7 && Math.abs(kHeavyRec.bRx) > 1.2, 'Karambit heavy recovery spins cleanly on finger')
  assert.equal(kHeavyHit.bRy, 0)
  assert.equal(kHeavyHit.bRz, 0)

  // Karambit 3rd combo finisher adds 360° finger-ring recovery spin
  const kFinisherRec = evalKnifeSwing(0.72, false, 2, 'karambit')
  assert.ok(kFinisherRec.fingerOpen > 0.7 && Math.abs(kFinisherRec.bRx) > 1.2)

  // Karambit inspect executes 720° forward spin -> closed-grip bevel showcase -> 360° reverse spin
  // and settles seamlessly at exact +2π (no rewind glitch at u=1)
  const kInsSpin1 = evalKnifeInspect(0.2, 'karambit')
  const kInsShow = evalKnifeInspect(0.52, 'karambit')
  const kInsSpin2 = evalKnifeInspect(0.72, 'karambit')
  const kInsEnd = evalKnifeInspect(1.0, 'karambit')
  assert.ok(kInsSpin1.fingerOpen > 0.7 && kInsSpin1.bRx > Math.PI * 1.5, 'Inspect phase 1 spins forward with open fingers')
  assert.ok(kInsShow.fingerOpen === 0 && kInsShow.thumbLift === 0, 'Inspect phase 2 closes fingers & thumb guard for showcase')
  assert.ok(kInsSpin2.fingerOpen > 0.7 && kInsSpin2.bRx < kInsShow.bRx - 1.5, 'Inspect phase 3 spins back in reverse direction')
  assert.ok(
    Math.abs(kInsEnd.bRx - Math.PI * 2) < 1e-6 && kInsEnd.fingerOpen === 0 && kInsEnd.thumbLift === 0,
    'Inspect ends seamlessly at exact 2π multiple with fingers & thumb locked back on grip'
  )
})

test('MatchHub enforces knife locks, supports Admin Telemetry grants/Premium, and ArenaRoom validates live swaps', async (t) => {
  const ADMIN_TOKEN = 'test-admin-secret-999'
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
  const playerKey = 'a1b2c3d4e5f60718293a4b5c6d7e8f90'

  // 1. Fresh player CANNOT equip locked knives (Premium or Admin Special) via /api/hub/profile!
  const blockedRes = await fetch(base + '/api/hub/profile', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: playerKey, name: 'BladeRunner', knife: 'karambit_fade' })
  })
  assert.equal(blockedRes.status, 200)
  const blocked = await blockedRes.json()
  assert.equal(blocked.profile.loadout.knife, DEFAULT_KNIFE_ID, 'locked Premium knife rejected and falls back to default')
  assert.deepEqual(blocked.profile.unlockedKnives, [DEFAULT_KNIFE_ID])

  // 2. Unauthorized admin entitlement call returns 401
  const unauthRes = await fetch(base + '/api/admin/player/entitlements', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ playerKey, action: 'set_premium', active: true })
  })
  assert.equal(unauthRes.status, 401)

  // 3. Admin grants Premium -> Karambit · Solar Fade unlocks (while Admin-only Sovereign · Void Relic stays locked!)
  const premRes = await fetch(base + '/api/admin/player/entitlements', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Admin-Token': ADMIN_TOKEN },
    body: JSON.stringify({ playerKey, action: 'set_premium', active: true })
  })
  assert.equal(premRes.status, 200)
  const premData = await premRes.json()
  assert.equal(premData.profile.isPremium, true)
  assert.ok(premData.profile.unlockedKnives.includes(PREMIUM_KNIFE_ID))
  assert.ok(!premData.profile.unlockedKnives.includes(ADMIN_SPECIAL_KNIFE_ID))

  const saveRes = await fetch(base + '/api/hub/profile', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: playerKey, knife: PREMIUM_KNIFE_ID })
  })
  assert.equal(saveRes.status, 200)
  const saved = await saveRes.json()
  assert.equal(saved.profile.loadout.knife, PREMIUM_KNIFE_ID)

  // 4. Create room and connect host + guest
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
  assert.equal(hostInitial.knife, PREMIUM_KNIFE_ID, 'ArenaRoom loads unlocked Premium knife')

  // 5. Attempting to spoof Admin-only Sovereign · Void Relic mid-match over WebSocket is REJECTED!
  host.ws.send(JSON.stringify({ t: 'loadout', knife: ADMIN_SPECIAL_KNIFE_ID, round: host.state.round }))
  await new Promise((r) => setTimeout(r, 250))
  assert.equal(
    guest.state.players.find((p) => p.id === host.id)?.knife,
    PREMIUM_KNIFE_ID,
    'ArenaRoom rejects spoofed locked Admin-only knife'
  )

  // 6. Admin grants Sovereign · Void Relic via Telemetry Player Inspector -> unlocks live even mid-match!
  const grantRes = await fetch(base + '/api/admin/player/entitlements', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Admin-Token': ADMIN_TOKEN },
    body: JSON.stringify({ playerKey, action: 'grant_knife', knifeId: ADMIN_SPECIAL_KNIFE_ID })
  })
  assert.equal(grantRes.status, 200)
  const grantData = await grantRes.json()
  assert.ok(grantData.profile.grantedKnives.includes(ADMIN_SPECIAL_KNIFE_ID))
  assert.ok(grantData.detail.profile.grantedKnives.includes(ADMIN_SPECIAL_KNIFE_ID))

  // Mid-match WebSocket swap to Admin-only Sovereign · Void Relic SUCCEEDS!
  host.ws.send(JSON.stringify({ t: 'loadout', knife: ADMIN_SPECIAL_KNIFE_ID, round: host.state.round }))
  const swapDeadline = Date.now() + 2500
  while (
    guest.state.players.find((p) => p.id === host.id)?.knife !== ADMIN_SPECIAL_KNIFE_ID &&
    Date.now() < swapDeadline
  ) {
    await new Promise((r) => setTimeout(r, 50))
  }
  assert.equal(
    guest.state.players.find((p) => p.id === host.id)?.knife,
    ADMIN_SPECIAL_KNIFE_ID,
    'Admin-granted Sovereign · Void Relic equips live mid-match'
  )

  // 7. Start match, equip knife (gun: 2), execute Heavy Stab with Sovereign · Void Relic!
  host.ws.send(JSON.stringify({ t: 'start' }))
  const liveDeadline = Date.now() + 14000
  while (host.state?.phase !== 'live' && Date.now() < liveDeadline) {
    await new Promise((r) => setTimeout(r, 80))
  }
  assert.equal(host.state.phase, 'live')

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
  await new Promise((r) => setTimeout(r, 380))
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
  assert.ok(meleeEvt, 'guest received authoritative melee event')
  assert.equal(meleeEvt.heavy, true)
  assert.equal(meleeEvt.knife, ADMIN_SPECIAL_KNIFE_ID)

  // 8. Admin revokes granted Admin-only knife & Premium -> profile safely resets to default K-09 Field Knife!
  await fetch(base + '/api/hub/profile', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: playerKey, knife: ADMIN_SPECIAL_KNIFE_ID })
  })
  const revSpecial = await fetch(base + '/api/admin/player/entitlements', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Admin-Token': ADMIN_TOKEN },
    body: JSON.stringify({ playerKey, action: 'revoke_knife', knifeId: ADMIN_SPECIAL_KNIFE_ID })
  })
  assert.equal(revSpecial.status, 200)
  const revSpecialData = await revSpecial.json()
  assert.equal(revSpecialData.profile.loadout.knife, DEFAULT_KNIFE_ID, 'revoking equipped Admin-only knife resets to default')

  await fetch(base + '/api/hub/profile', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: playerKey, knife: PREMIUM_KNIFE_ID })
  })
  const revPrem = await fetch(base + '/api/admin/player/entitlements', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Admin-Token': ADMIN_TOKEN },
    body: JSON.stringify({ playerKey, action: 'set_premium', active: false })
  })
  assert.equal(revPrem.status, 200)
  const revPremData = await revPrem.json()
  assert.equal(revPremData.profile.isPremium, false)
  assert.equal(revPremData.profile.loadout.knife, DEFAULT_KNIFE_ID, 'revoking Premium resets equipped Karambit · Solar Fade to default')
  assert.deepEqual(revPremData.profile.unlockedKnives, [DEFAULT_KNIFE_ID])

  // 6. Admin RP adjustment updates rp, peakRp, and rank-unlocked rewards cleanly
  const rpRes = await fetch(base + '/api/admin/player/entitlements', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Admin-Token': ADMIN_TOKEN },
    body: JSON.stringify({ playerKey, action: 'adjust_rp', delta: 300 })
  })
  assert.equal(rpRes.status, 200)
  const rpData = await rpRes.json()
  assert.equal(rpData.profile.rp, 1300)
  assert.equal(rpData.profile.peakRp, 1300)
})
