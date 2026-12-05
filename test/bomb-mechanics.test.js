import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  STEP,
  addFighter,
  advanceMatch,
  applyInput,
  newMatch,
  startMatch
} from '../shared/arena.js'
import { placeBombInFront, segmentBlockedByBoxes } from '../shared/bomb-utils.js'
import {
  BOMB_DEFUSE_MS,
  BOMB_PLANT_MS,
  blacktop,
  nearPlantedBomb
} from '../shared/blacktop.js'
import {
  ALPINE_BOMB_PLANT_MS,
  ALPINE_Y_HIGH,
  alpine
} from '../shared/alpine.js'
import {
  BLACKWATER_BOMB_PLANT_MS,
  BLACKWATER_Y_GROUND,
  blackwater
} from '../shared/blackwater.js'
import { ArenaAudio } from '../src/arena/audio.js'

const cmd = (round, overrides = {}) => ({
  seq: 1,
  round,
  yaw: 0,
  pitch: 0,
  gun: 0,
  forward: 0,
  side: 0,
  focus: false,
  crouch: false,
  jump: false,
  fire: false,
  reload: false,
  drive: false,
  up: false,
  down: false,
  interact: false,
  ...overrides
})

function liveBombMatch(mapId) {
  let now = 10_000
  const s = newMatch(mapId)
  const atk = addFighter(s, 'atk', now, 'Striker', 0)
  const def = addFighter(s, 'def', now, 'Sentinel', 1)
  startMatch(s, atk, now)
  now = s.until + 50
  advanceMatch(s, now, [])
  assert.equal(s.phase, 'live')
  atk.inHeli = false
  atk.piloting = false
  atk.inCableCar = false
  atk.inApc = false
  def.inHeli = false
  def.inCableCar = false
  def.inApc = false
  return { s, atk, def, now }
}

test('Planting requires grounded stance, forces kneel, cancels reload/swap, places C4 forward with yaw, and resets cleanly on release', () => {
  const { s, atk, def, now: startNow } = liveBombMatch(blacktop.id)
  let now = startNow
  const site = blacktop.sites[0]

  // 1. Mid-air attacker cannot plant or freeze in the air
  atk.x = site.x
  atk.z = site.z
  atk.y = 1.15
  atk.vy = 2.4
  applyInput(s, atk, cmd(s.round, { interact: true, yaw: 0.65 }), now, [])
  assert.equal(s.bomb.planterId, null, 'airborne player must not start planting')
  assert.equal(s.bomb.plantProgress, 0)
  assert.ok(atk.vy < 2.4, 'airborne player continues falling instead of freezing mid-air')

  // 2. Grounded attacker planting kneels, zeroes velocity, cancels reload & ignores gun swap
  atk.y = 0
  atk.vy = 0
  atk.vx = 4.2
  atk.vz = -3.1
  atk.gun = 0
  atk.reloadAt = now + 1500
  atk.crouch = false
  const plantYaw = 0.65
  for (let i = 0; i < 15; i++) {
    now += STEP * 1000
    applyInput(s, atk, cmd(s.round, { interact: true, yaw: plantYaw, gun: 1, forward: 1 }), now, [])
  }
  assert.equal(s.bomb.planterId, atk.id)
  assert.ok(s.bomb.plantProgress > 0.1)
  assert.equal(atk.crouch, true, 'planting automatically kneels the operator')
  assert.equal(atk.vx, 0, 'horizontal velocity cleared while planting')
  assert.equal(atk.vz, 0)
  assert.equal(atk.reloadAt, 0, 'active reload cancelled on plant')
  assert.equal(atk.gun, 0, 'weapon switch blocked while hands are planting')

  // 3. Releasing E cancels cleanly and restores standing posture
  now += STEP * 1000
  applyInput(s, atk, cmd(s.round, { interact: false, yaw: plantYaw, crouch: false }), now, [])
  assert.equal(s.bomb.planterId, null)
  assert.equal(s.bomb.plantProgress, 0)
  assert.equal(atk.crouch, false)

  // 4. Completing plant places C4 ahead of planter along look direction with yaw and floor y = 0
  const steps = Math.ceil(BOMB_PLANT_MS / (STEP * 1000)) + 2
  for (let i = 0; i < steps; i++) {
    now += STEP * 1000
    applyInput(s, atk, cmd(s.round, { interact: true, yaw: plantYaw }), now, [])
  }
  assert.equal(s.bomb.state, 'planted')
  assert.equal(s.bomb.y, 0)
  assert.ok(Math.abs(s.bomb.yaw - plantYaw) < 1e-4)
  const expectedX = atk.x - Math.sin(plantYaw) * 0.56
  const expectedZ = atk.z - Math.cos(plantYaw) * 0.56
  assert.ok(Math.hypot(s.bomb.x - expectedX, s.bomb.z - expectedZ) < 0.05, 'C4 placed cleanly in front of planter')

  // Keep defender alive far away
  assert.ok(def.hp > 0)
})

test('Defusal blocks through-wall exploits while allowing unobstructed defusal and preserving disarmed C4 pose', () => {
  const { s, atk, def, now: startNow } = liveBombMatch(blacktop.id)
  let now = startNow

  // Plant right inside Reactor Core next to the west concrete substation wall (cover at x=-7.5, w=2.4 -> x in [-8.7, -6.3])
  s.bomb.state = 'planted'
  s.bomb.siteId = 'CORE'
  s.bomb.x = -5.5
  s.bomb.y = 0
  s.bomb.z = -6.0
  s.bomb.yaw = 1.2
  s.bomb.plantedAt = now
  s.bomb.detonateAt = now + 35_000

  // Defender on the OUTSIDE of the 3.6m tall concrete wall, only 3.6m away horizontally — must be BLOCKED!
  def.x = -9.1
  def.y = 0
  def.z = -6.0
  assert.equal(nearPlantedBomb(def, s), false, 'solid substation wall blocks defusal through walls')
  applyInput(s, def, cmd(s.round, { interact: true }), now, [])
  assert.equal(s.bomb.defuserId, null)

  // Defender steps inside with clear sightline -> kneels & defuses cleanly!
  def.x = -4.2
  def.z = -6.0
  assert.equal(nearPlantedBomb(def, s), true)
  const defSteps = Math.ceil(BOMB_DEFUSE_MS / (STEP * 1000)) + 2
  for (let i = 0; i < defSteps; i++) {
    now += STEP * 1000
    applyInput(s, def, cmd(s.round, { interact: true }), now, [])
    if (s.bomb.state === 'planted') assert.equal(def.crouch, true)
  }
  assert.equal(s.bomb.state, 'defused')
  assert.ok(s.bomb.defusedAt > 0, 'records defusedAt timestamp')
  assert.equal(s.bomb.x, -5.5, 'preserves disarmed C4 position so it stays visible on floor')
  assert.equal(s.bomb.yaw, 1.2)
  assert.ok(atk.hp > 0)
})

test('Alpine Outpost and Blackwater Dam place C4 cleanly on exact site floor Y with yaw and grounded requirement', () => {
  for (const [mapObj, plantMs, expectedY] of [
    [alpine, ALPINE_BOMB_PLANT_MS, ALPINE_Y_HIGH],
    [blackwater, BLACKWATER_BOMB_PLANT_MS, BLACKWATER_Y_GROUND]
  ]) {
    const { s, atk, now: startNow } = liveBombMatch(mapObj.id)
    let now = startNow
    const siteA = mapObj.sites[0]
    atk.x = siteA.x
    atk.y = siteA.y + 1.1
    atk.z = siteA.z
    atk.vy = 1.8
    applyInput(s, atk, cmd(s.round, { interact: true, yaw: -0.4 }), now, [])
    assert.equal(s.bomb.planterId, null, `${mapObj.id}: airborne attacker cannot plant`)

    atk.y = siteA.y
    atk.vy = 0
    const steps = Math.ceil(plantMs / (STEP * 1000)) + 2
    for (let i = 0; i < steps; i++) {
      now += STEP * 1000
      applyInput(s, atk, cmd(s.round, { interact: true, yaw: -0.4 }), now, [])
    }
    assert.equal(s.bomb.state, 'planted', `${mapObj.id}: completes grounded plant`)
    assert.equal(s.bomb.y, expectedY, `${mapObj.id}: exact site floor Y preserved`)
    assert.ok(Math.abs(s.bomb.yaw - -0.4) < 1e-4, `${mapObj.id}: records planter yaw`)
  }
})

test('Bomb placement helper falls back safely near walls, segment LOS detects blocking slabs, and bomb audio cues run safely without DOM', () => {
  const site = { x: 0, z: 0, radius: 5 }
  // Clear ahead -> places 0.56m forward
  const openSpot = placeBombInFront({ x: 0, z: 0, yaw: 0 }, site, () => true, 4.0)
  assert.equal(openSpot.y, 4.0)
  assert.ok(Math.abs(openSpot.z - -0.56) < 1e-4)
  // Blocked ahead -> falls back cleanly to planter coordinates
  const blockedSpot = placeBombInFront({ x: 1, z: 2, yaw: 0.7 }, site, () => false, 0)
  assert.equal(blockedSpot.x, 1)
  assert.equal(blockedSpot.z, 2)
  assert.equal(blockedSpot.yaw, 0.7)

  const wall = [[-0.5, 0, -2, 0.5, 3, 2]]
  assert.equal(segmentBlockedByBoxes(-2, 1.1, 0, 2, 0.3, 0, wall), true, 'solid slab between points blocks LOS')
  assert.equal(segmentBlockedByBoxes(1.5, 1.1, 0, 2.5, 0.3, 0, wall), false, 'open side has clear LOS')
  assert.equal(segmentBlockedByBoxes(0.1, 1.1, 0, 0.2, 0.3, 0, wall), false, 'zero/point-blank distance stays reachable')

  const audio = new ArenaAudio()
  for (const cue of [
    'bomb-plant-start',
    'bomb-key',
    'bomb-armed',
    'bomb-defuse-start',
    'bomb-defuse-tick',
    'bomb-defused',
    'bomb-beep',
    'bomb-blast'
  ]) {
    audio.play(cue, false)
    audio.play(cue, true)
  }
})

test('Bomb planting & defusal pre-warm GPU rigs, share materials, skip LCD mipmaps, and avoid HUD backdrop-filter stalls', () => {
  const bombSrc = readFileSync(new URL('../src/arena/bomb-models.js', import.meta.url), 'utf8')
  const viewSrc = readFileSync(new URL('../src/arena/view.js', import.meta.url), 'utf8')
  const cssSrc = readFileSync(new URL('../src/arena/arena.css', import.meta.url), 'utf8')
  const screenSrc = readFileSync(new URL('../src/arena/screen.js', import.meta.url), 'utf8')

  assert.ok(bombSrc.includes('function sharedBombMaterials()'), 'all bomb meshes share cached PBR materials')
  assert.ok(bombSrc.includes('texture.generateMipmaps = false'), 'LCD CanvasTexture disables synchronous mipmap generation')
  assert.ok(bombSrc.includes('warmupMeshes.push(charge, defuseRig, c4.cutWires, blast)'), 'world C4 & defusal rig pre-warm at map load')
  assert.ok(viewSrc.includes('this.bombRig = buildBombViewModel(this.rig)'), '1st-person bomb rig pre-built at startup')
  assert.ok(viewSrc.includes('this.warmupHandBombRig()'), '1st-person C4 & defusal rig pre-warmed at startup')
  assert.ok(viewSrc.includes('const bombProp = buildAvatarBombProp(figure)'), '3rd-person avatar bomb prop pre-built at avatar creation')
  const bombHudLine = cssSrc.split('\n').find((l) => l.startsWith('.ar-bomb-hud {')) || ''
  const bombActLine = cssSrc.split('\n').find((l) => l.startsWith('.ar-bomb-action {')) || ''
  assert.ok(!bombHudLine.includes('backdrop-filter'), '.ar-bomb-hud avoids WebGL backdrop-filter readback stall')
  assert.ok(!bombActLine.includes('backdrop-filter'), '.ar-bomb-action avoids WebGL backdrop-filter readback stall')
  assert.ok(screenSrc.includes('codeEl.dataset.key !== codeKey'), 'bomb HUD caches code cells instead of rewriting innerHTML every tick')
})
