import { angleDelta } from './random.js'

// Drivers send poses every 100 ms. Play a little behind the room clock so most
// frames have two known positions, including when packets arrive together.
const poseInterval = 100
const playbackDelay = 150
const motionFields = ['x', 'y', 'z', 'yaw', 'speed', 'steer', 'slip', 'brake']

export class RemoteCar {
  constructor() {
    this.samples = []
    this.pose = {}
  }

  record(car, at, driverRevision, relocated, receivedAt = performance.now()) {
    const samples = this.samples
    const last = samples[samples.length - 1]
    if (!last || relocated || last.car.driver !== car.driver || this.driverRevision !== driverRevision) {
      samples.length = 0
      this.playhead = at
      this.lastRender = null
      this.driverRevision = driverRevision
      this.delay = playbackDelay
    } else {
      if (at < last.at) return
      const prev = last.car
      if (prev === car || motionFields.every((field) => prev[field] === car[field])) return
      if (at === last.at) {
        last.car = car
        return
      }
      // Leave more room for jitter after a late delivery. Return gradually
      // to the normal delay so recovering bandwidth cannot rewind the car.
      const arrivalGap = receivedAt - this.lastArrival
      this.delay = Math.max(playbackDelay, this.delay - arrivalGap * 0.02)
      if (arrivalGap < 1000 && Math.abs(prev.speed) > 0.5) {
        this.delay = Math.max(this.delay, Math.min(400, arrivalGap + 20))
      }
      // After a stop or a suspended driver tab, skip the idle time without
      // skipping the movement. A genuine long drive still spans the full gap.
      const gap = at - last.at
      if (gap > 3 * poseInterval) {
        const distance = Math.hypot(car.x - prev.x, car.z - prev.z)
        const speed = Math.max(1, (Math.abs(prev.speed) + Math.abs(car.speed)) / 2)
        const movingTime = Math.max(poseInterval, 1000 * distance / speed)
        if (gap - movingTime > poseInterval) samples.push({ car: prev, at: at - movingTime })
      }
    }
    this.lastArrival = receivedAt
    samples.push({ car, at })
    if (samples.length > 24) samples.splice(0, samples.length - 24)
  }

  sample(roomNow, localNow = performance.now()) {
    const samples = this.samples
    let first = samples[0]
    if (!first) return null
    const desired = Math.min(roomNow - this.delay, samples[samples.length - 1].at)
    // Hold at the last confirmed pose if the buffer runs dry. Catch up at up
    // to 1.25x, without rewinding or jumping ahead on a delayed packet.
    const elapsed = localNow - (this.lastRender ?? localNow)
    const limit = this.lastRender === null || elapsed > 1000 ? desired : this.playhead + elapsed * 1.25
    this.lastRender = localNow
    this.playhead = Math.max(first.at, this.playhead, Math.min(desired, limit))
    while (samples.length > 1) {
      const next = samples[1]
      if (next.car === first.car) {
        this.playhead = Math.max(this.playhead, Math.min(desired, next.at))
      }
      if (this.playhead < next.at) break
      samples.shift()
      first = next
    }
    if (samples.length === 1) return first.car
    const next = samples[1]
    const t = (this.playhead - first.at) / (next.at - first.at)
    const a = first.car
    const b = next.car
    const pose = this.pose
    pose.x = a.x + (b.x - a.x) * t
    pose.y = a.y + (b.y - a.y) * t
    pose.z = a.z + (b.z - a.z) * t
    pose.yaw = a.yaw + angleDelta(a.yaw, b.yaw) * t
    pose.speed = a.speed + (b.speed - a.speed) * t
    pose.steer = a.steer + (b.steer - a.steer) * t
    pose.slip = (a.slip || 0) + ((b.slip || 0) - (a.slip || 0)) * t
    pose.brake = a.brake
    return pose
  }
}
