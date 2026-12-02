import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene } from 'three'
import { coastX, drivingSurface, surfaceHeight } from '../src/city-layout.js'
import { CarDynamics } from '../src/vehicle-physics.js'
import { TireTracks } from '../src/tire-tracks.js'

const clear = () => true
function drive({
  x = 0,
  z = -600,
  yaw = 0,
  speed = 0,
  pedal = 1,
  steer = 0,
  brake = false,
  seconds = 2,
  fps = 60,
  allowed = clear,
} = {}) {
  const motion = new CarDynamics(),
    position = { x, z }
  motion.speed = speed
  motion.vx = speed * Math.sin(yaw)
  motion.vz = speed * Math.cos(yaw)
  let slide = 0
  for (let f = 0; f < Math.round(seconds * fps); f++) {
    yaw = motion.advance(position, yaw, 1 / fps, pedal, steer, brake, allowed)
    slide = Math.max(slide, Math.abs(motion.vx * Math.cos(yaw) - motion.vz * Math.sin(yaw)))
  }
  return { motion, position, yaw, slide }
}

test('wheel contacts distinguish the turnout, road, dry and wet sand, pier and water', () => {
  assert.equal(drivingSurface(1794, 306), 'turnout')
  assert.equal(drivingSurface(1710, 316.7), 'street')
  assert.equal(drivingSurface(1800, 280), 'sand')
  assert.equal(drivingSurface(coastX(330) - 7, 330), 'wetSand')
  assert.equal(drivingSurface(coastX(330) + 5, 330), 'water')
  assert.equal(drivingSurface(1845, 225), 'timber')
  assert.equal(surfaceHeight('timber', 1845, 225), 2.4)
  assert.ok(surfaceHeight('turnout', 1794, 306) > surfaceHeight('sand', 1800, 280))
})

test('loose sand adds rolling resistance and wet sand packs more firmly', () => {
  const options = { seconds: 3 }
  const road = drive(options),
    loose = drive({ ...options, x: 1782, z: 530 }),
    wet = drive({ ...options, x: coastX(10) - 7, z: 10 })
  assert.ok(road.motion.speed > wet.motion.speed * 1.25)
  assert.ok(wet.motion.speed > loose.motion.speed * 1.3)
})

test('handbrake breaks rear grip and weight transfer responds to foot braking', () => {
  const turn = { z: -766, speed: 17, pedal: 0.4, steer: 0.65, seconds: 0.8 }
  const corner = drive(turn),
    locked = drive({ ...turn, brake: true })
  assert.ok(locked.slide > corner.slide + 3)
  assert.ok(locked.yaw > corner.yaw + 0.35)
  assert.ok(locked.motion.rearLocked && locked.motion.rearSlip > 0.8)
  const braked = drive({ pedal: -1, speed: 20, seconds: 1 })
  assert.ok(braked.motion.longAccel < 0 && braked.motion.speed > 0 && braked.motion.speed < 10)
  assert.ok(drive({ pedal: -1, seconds: 2 }).motion.speed < 0)
})

test('steering is stable across frame rates and blocking contacts stop the whole footprint', () => {
  const options = { speed: 12, pedal: 0.32, steer: 0.5, seconds: 0.7 }
  const low = drive({ ...options, fps: 30 }),
    high = drive({ ...options, fps: 120 })
  assert.ok(Math.hypot(low.position.x - high.position.x, low.position.z - high.position.z) < 0.02)
  assert.ok(Math.abs(low.yaw - high.yaw) < 0.005)
  const blocked = drive({ speed: 25, seconds: 2, allowed: (_x, z) => z <= -594 })
  assert.ok(blocked.position.z <= -594 && blocked.position.z > -595)
  assert.ok(Math.abs(blocked.motion.speed) < 0.25)
})

test('tread ribbons keep road and sand separate and stay bounded through stops and travel', () => {
  const tracks = new TireTracks(new Scene(), 4)
  const move = (x, kind = 'sand') => tracks.contact(0, x, 280, kind, 0.01, 0.5, 1)
  move(1800)
  move(1800)
  assert.equal(tracks.count, 0)
  move(1801)
  assert.equal(tracks.count, 1)
  move(1802, 'street')
  assert.equal(tracks.count, 1)
  move(1803, 'street')
  assert.equal(tracks.count, 2)
  move(1950, 'street')
  assert.equal(tracks.count, 2)
  tracks.resetContacts()
  move(1949, 'street')
  assert.equal(tracks.count, 2)
  move(1948, 'water')
  move(1947, 'street')
  assert.equal(tracks.count, 2)
  for (let i = 0; i < 12; i++) move(1946 - i, 'street')
  assert.equal(tracks.count, 4)
  assert.equal(tracks.mesh.geometry.drawRange.count, 24)
  assert.ok(tracks.buffer.array.every(Number.isFinite))
  tracks.setTime(120)
  tracks.setTime(0)
  assert.equal(tracks.mesh.geometry.drawRange.count, 0)
})
