import test from 'node:test'
import assert from 'node:assert/strict'
import { RemoteCar } from '../src/remote-car.js'
import { angleDelta } from '../src/random.js'

const car = (x, speed = 40) => ({ driver: 'a', x, y: 0, z: 0, yaw: 0, speed, steer: 0 })

test('delayed highway poses play in order without single-frame jumps or overshooting a stop', () => {
  const playback = new RemoteCar()
  playback.record(car(0), 0, 1, true)
  let lastX = 0, sentAt = 0, stoppedAt
  for (let now = 0; now <= 2400; now += 10) {
    // Withhold three updates, then deliver them together over an ordered socket.
    while (sentAt + 100 <= Math.min(1200, now) && !(now >= 600 && now < 900)) {
      sentAt += 100
      playback.record(car(sentAt * 0.04, sentAt === 1200 ? 0 : 40), sentAt, 1, false)
    }
    const x = playback.sample(now, now).x
    assert.ok(x >= lastX && x <= 48)
    assert.ok(x - lastX <= 0.5 + 1e-9, 'recovery stays within 1.25x the driving speed')
    if (x === 48) stoppedAt ??= now
    lastX = x
  }
  assert.ok(stoppedAt < 1700)
  assert.equal(lastX, 48)
})

test('unrelated room updates keep the driving timeline, including reverse and heading wrap', () => {
  const playback = new RemoteCar()
  const a = { ...car(0, -5), yaw: Math.PI - 0.1 }
  const b = { ...car(-1, -5), yaw: -Math.PI + 0.1 }
  playback.record(a, 0, 4, true)
  playback.record({ ...a, passenger: 'b' }, 80, 4, false)
  playback.record(b, 200, 4, false)
  playback.record({ ...b }, 250, 4, false)
  const halfway = playback.sample(250, 250)
  assert.equal(halfway.x, -0.5)
  assert.ok(Math.abs(angleDelta(halfway.yaw, Math.PI)) < 1e-9)
  assert.equal(playback.sample(400, 400).x, -1)
})

test('repeated delivery bursts are absorbed while playback keeps moving', () => {
  const playback = new RemoteCar()
  playback.record(car(0), 0, 1, true, 0)
  const packets = []
  let delivery = 0
  for (let at = 100; at <= 5000; at += 100) {
    delivery = Math.max(delivery, at + (at % 1500 === 600 ? 290 : 0))
    packets.push({ at, delivery })
  }
  let lastX = 0, stalls = 0
  for (let now = 0; now <= 5000; now += 10) {
    while (packets[0]?.delivery <= now) {
      const { at, delivery } = packets.shift()
      playback.record(car(at * 0.04), at, 1, false, delivery)
    }
    const x = playback.sample(now, now).x
    assert.ok(x >= lastX && x - lastX <= 0.5 + 1e-9)
    if (now >= 1600 && x === lastX) stalls++
    lastX = x
  }
  assert.ok(stalls < 10, 'later bursts do not repeatedly empty the buffer')
})

test('seat handoff, map travel, correction and reconnect immediately replace the old car path', () => {
  const playback = new RemoteCar()
  playback.record(car(140), 100, 1, true)
  playback.record(car(144), 200, 1, false)
  playback.record(car(1794, 0), 210, 2, false)
  assert.equal(playback.sample(210, 210).x, 1794)
  playback.record({ ...car(1796, 0), driver: 'b' }, 240, 2, false)
  assert.equal(playback.sample(240, 240).x, 1796)
  playback.record({ ...car(1798, 0), driver: 'b' }, 250, 2, true)
  assert.equal(playback.sample(250, 250).x, 1798)
  playback.record({ ...car(1799, 0), driver: null }, 260, undefined, false)
  assert.equal(playback.sample(260, 260).x, 1799)
})

test('a car resumes promptly after its driver tab was idle, even with a stale nonzero speed', () => {
  const playback = new RemoteCar()
  playback.record(car(0), 0, 1, true)
  for (let now = 0; now <= 10000; now += 10) assert.equal(playback.sample(now, now).x, 0)
  playback.record(car(4), 10100, 1, false)
  let x = 0
  for (let now = 10010; now <= 10400; now += 10) {
    const next = playback.sample(now, now).x
    assert.ok(next >= x && next - x <= 0.5 + 1e-9)
    x = next
  }
  assert.equal(x, 4)
})
