import { clamp } from './random.js'
import { drivingSurface } from './city-layout.js'

export const axleOffset = 1.39
export const halfTrack = 1.005
export const tireRadius = 0.381

const asphalt = { grip: 1.06, rolling: 0.34, drive: 9.3, top: 36 }
const looseSand = { grip: 0.51, rolling: 2.05, drive: 5.3, top: 19 }
const surfaces = {
  street: asphalt,
  avenue: asphalt,
  turnout: asphalt,
  sidewalk: asphalt,
  highway: { ...asphalt, top: 54 },
  sand: looseSand,
  wetSand: { grip: 0.73, rolling: 1.12, drive: 6.5, top: 23 },
  ground: { grip: 0.67, rolling: 1.22, drive: 5.8, top: 18 },
  timber: { grip: 0.79, rolling: 0.55, drive: 6.6, top: 18 },
  water: looseSand,
}

// Resolve longitudinal and lateral forces at the two axles. Velocity stays in world
// space as the chassis turns, so the rear can break loose and regain grip progressively.
export class CarDynamics {
  constructor() {
    this.reset()
  }

  reset() {
    this.vx = this.vz = this.speed = this.yawRate = this.steerAngle = 0
    this.longAccel = this.sideAccel = this.frontSlip = this.rearSlip = 0
    this.braking = this.rearLocked = false
  }

  advance(position, yaw, dt, pedal, steering, handbrake, canOccupy) {
    if (dt <= 0) return yaw
    const steps = Math.ceil(dt * 120),
      h = dt / steps
    for (let step = 0; step < steps; step++) {
      const sin = Math.sin(yaw),
        cos = Math.cos(yaw)
      const front =
        surfaces[drivingSurface(position.x + sin * axleOffset, position.z + cos * axleOffset)]
      const rear =
        surfaces[drivingSurface(position.x - sin * axleOffset, position.z - cos * axleOffset)]
      this.integrate(
        h,
        sin,
        cos,
        clamp(pedal, -1, 1),
        clamp(steering, -1, 1),
        handbrake,
        front,
        rear
      )
      const heading = yaw + this.yawRate * h
      const x = position.x + this.vx * h,
        z = position.z + this.vz * h
      if (canOccupy(x, z, heading)) {
        position.x = x
        position.z = z
        yaw = heading
      } else {
        // A glancing hit keeps its tangent velocity. Always test the swept footprint
        // before committing the next position, including when backing out of a corner.
        const slideX = Math.abs(this.vx) > 0.08 && canOccupy(x, position.z, yaw)
        const slideZ = Math.abs(this.vz) > 0.08 && canOccupy(position.x, z, yaw)
        if (slideX && (!slideZ || Math.abs(this.vx) > Math.abs(this.vz))) {
          position.x = x
          this.vz *= -0.075
        } else if (slideZ) {
          position.z = z
          this.vx *= -0.075
        } else {
          this.vx *= -0.075
          this.vz *= -0.075
        }
        this.yawRate *= 0.38
        this.longAccel = clamp((this.vx * sin + this.vz * cos - this.speed) / h, -15, 15)
      }
      this.speed = this.vx * Math.sin(yaw) + this.vz * Math.cos(yaw)
    }
    return yaw
  }

  integrate(dt, sin, cos, pedal, steering, handbrake, front, rear) {
    const forward = this.vx * sin + this.vz * cos
    const lateral = this.vx * cos - this.vz * sin
    const speed = Math.abs(forward)
    const steerLimit = 0.61 / (1 + speed * 0.05)
    this.steerAngle += (steering * steerLimit - this.steerAngle) * (1 - Math.exp(-10 * dt))

    const serviceBrake = forward * pedal < -0.12
    const reverse = pedal < 0
    const top = reverse ? 8 : 0.5 * (front.top + rear.top)
    const drive =
      serviceBrake || (handbrake && speed < 0.22)
        ? 0
        : pedal *
          (reverse ? 4.5 : rear.drive) *
          clamp(1 - (speed / top) ** 2, 0, 1) *
          (handbrake ? 0.17 : 1)
    const grip = (front.grip + rear.grip) * 0.5
    const resistance =
      (front.rolling + rear.rolling) * 0.5 +
      0.00125 * speed * speed +
      (serviceBrake ? 11.5 * grip * Math.abs(pedal) : 0) +
      (handbrake ? 6.9 * rear.grip : 0)
    const dv = drive * dt - Math.sign(forward) * Math.min(speed, resistance * dt)
    this.braking = handbrake || serviceBrake
    this.rearLocked = handbrake && speed > 0.6

    const angle = this.steerAngle,
      c = Math.cos(angle),
      s = Math.sin(angle)
    const frontCross = (lateral + axleOffset * this.yawRate) * c - forward * s
    const rearCross = lateral - axleOffset * this.yawRate
    const denom = Math.max(2.5, speed)
    const frontAngle = Math.atan2(frontCross, denom),
      rearAngle = Math.atan2(rearCross, denom)
    const loadTransfer = clamp(this.longAccel * 0.014, -0.13, 0.12)
    const frontLimit = 10.7 * front.grip * (0.51 - loadTransfer) * (serviceBrake ? 0.85 : 1)
    const rearLimit = 10.7 * rear.grip * (0.49 + loadTransfer) * (handbrake ? 0.16 : 1)
    const frontForce = -frontLimit * Math.tanh(9.6 * frontAngle)
    const rearForce = -rearLimit * Math.tanh(12 * rearAngle)
    const across = frontForce * c + rearForce
    const along = dv - frontForce * s * dt
    this.vx += along * sin + across * cos * dt
    this.vz += along * cos - across * sin * dt
    this.yawRate += (((frontForce * c - rearForce) * axleOffset) / 1.82 - this.yawRate * 0.5) * dt

    // At walking speed a tyre rolls along its heading without a measurable slip angle.
    const parking = (1 - clamp((speed - 1.5) / 5.5, 0, 1)) * (1 - Math.exp(-15 * dt))
    const rollingYaw = (forward * Math.tan(angle)) / (2 * axleOffset)
    this.yawRate += (rollingYaw - this.yawRate) * parking
    const sideCorrection = (axleOffset * rollingYaw - (this.vx * cos - this.vz * sin)) * parking
    this.vx += sideCorrection * cos
    this.vz -= sideCorrection * sin
    const response = 1 - Math.exp(-10 * dt)
    this.longAccel += (along / dt - this.longAccel) * response
    this.sideAccel += (across - this.sideAccel) * response
    const moving = clamp(speed / 3, 0, 1)
    this.frontSlip =
      moving * clamp(Math.abs(frontAngle) * 2.8 + (serviceBrake ? 0.55 * Math.abs(pedal) : 0), 0, 1)
    this.rearSlip =
      moving *
      clamp(
        Math.abs(rearAngle) * 3.8 +
          (handbrake ? 0.98 : 0) +
          Math.abs(drive) * 0.035 +
          (serviceBrake ? 0.35 * Math.abs(pedal) : 0),
        0,
        1
      )
  }
}
