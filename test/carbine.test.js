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
  assert.ok(carbineBody.includes('m.redDot'), 'Carbine holographic reflex sight uses rank-synced luminous reticle')
  assert.ok(carbineBody.includes('hood.holes = [win]'), 'Carbine holographic hood has a genuine open see-through window')
  assert.ok(src.includes("carbineHand.name = 'CarbineHand'"), 'Carbine separates left gloved support hand for animated reloads')
  assert.ok(
    src.includes("['Slide', 'Bolt', 'Mag', 'SupportHand', 'CarbineHand']"),
    'weapon() preserves Mag and CarbineHand joints separately from static bake'
  )
})
