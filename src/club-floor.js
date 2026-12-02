import { angleDelta, clamp } from './random.js'
import { guestRoam } from '../shared/club.js'

// Ground-plane discs. A contact removes inward velocity and preserves the slide
// along the surface. Staff and visitors controlled by another client are kinematic.
function project(body, nx, nz, depth) {
  body.pos.x += nx * depth
  body.pos.z += nz * depth
  const inward = body.vx * nx + body.vz * nz
  if (inward < 0) {
    body.vx -= nx * inward
    body.vz -= nz * inward
  }
}

function outsideBox(body, box) {
  const { x, z } = body.pos, r = body.radius
  const dx = x - box.x, dz = z - box.z
  if (Math.abs(dx) >= box.hw + r || Math.abs(dz) >= box.hd + r) return
  const ox = dx - clamp(dx, -box.hw, box.hw), oz = dz - clamp(dz, -box.hd, box.hd)
  const d = Math.hypot(ox, oz)
  if (d >= r) return
  if (d > 0) project(body, ox / d, oz / d, r - d)
  else if (box.hw - Math.abs(dx) < box.hd - Math.abs(dz))
    project(body, Math.sign(dx) || 1, 0, box.hw + r - Math.abs(dx))
  else project(body, 0, Math.sign(dz) || 1, box.hd + r - Math.abs(dz))
}

function separate(a, b) {
  const weight = a.invMass + b.invMass
  if (!weight) return
  const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z
  const span = a.radius + b.radius, sq = dx * dx + dz * dz
  if (sq >= span * span) return
  const d = Math.sqrt(sq)
  const nx = d ? dx / d : (a.order < b.order ? 1 : -1)
  const nz = d ? dz / d : 0
  const depth = (span - d) / weight
  a.pos.x -= nx * depth * a.invMass
  a.pos.z -= nz * depth * a.invMass
  b.pos.x += nx * depth * b.invMass
  b.pos.z += nz * depth * b.invMass
  const speed = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz
  if (speed <= 0) return
  const impulse = 1.08 * speed / weight
  a.vx -= nx * impulse * a.invMass
  a.vz -= nz * impulse * a.invMass
  b.vx += nx * impulse * b.invMass
  b.vz += nz * impulse * b.invMass
  if (speed > 1.2) {
    const kick = Math.min(0.42, speed * 0.095)
    if (a.actor) {
      a.actor.recoilX = -nx * kick
      a.actor.recoilZ = -nz * kick
    }
    if (b.actor) {
      b.actor.recoilX = nx * kick
      b.actor.recoilZ = nz * kick
    }
  }
}

export function fiveLift(age) {
  // Step in, meet palms, then lower the arms.
  return clamp((age - 0.77) / 0.35, 0, 1) * clamp((1.9 - age) / 0.42, 0, 1)
}

export class ClubFloor {
  constructor(actors, colliders, limits) {
    this.bodies = actors.map((actor) => {
      const player = actor.role === 'player', guest = actor.role === 'guest'
      const pos = actor.root.position
      return {
        actor, pos, order: actor.id, homeX: pos.x, homeZ: pos.z, homeYaw: actor.root.rotation.y,
        homeAnim: actor.anim, homeStyle: actor.style,
        radius: player ? 0.32 : 0.29, invMass: player ? 0.56 : guest ? 1 : 0,
        vx: 0, vz: 0, targetX: pos.x, targetZ: pos.z, pace: 4
      }
    })
    this.player = this.bodies.find((b) => b.actor.role === 'player')
    this.people = this.bodies.filter((b) => b !== this.player)
    this.fixtures = colliders
    this.limits = limits
  }

  plan(body, dt, time, beat, sessions, dropBeat, cheering) {
    const a = body.actor, pos = body.pos, phase = a.phase
    const partner = sessions.find((s) => s.npc === a.id)
    let anim = body.homeAnim, yaw = body.homeYaw
    let tx = body.homeX, tz = body.homeZ
    a.style = body.homeStyle
    a.inStep = false
    a.five = 0
    body.pace = 4
    if (partner) {
      const { x, z, kind } = partner
      yaw = Math.atan2(x - pos.x, z - pos.z)
      if (kind === 'talk') {
        tx = pos.x
        tz = pos.z
        anim = 'talk'
      } else {
        const reach = kind === 'five' ? 0.76 : 1.18
        tx = x + Math.sin(partner.yaw) * reach
        tz = z + Math.cos(partner.yaw) * reach
        body.pace = 9
        anim = Math.hypot(tx - pos.x, tz - pos.z) > 0.38 ? 'walk' : kind
        a.style = partner.style
        a.inStep = kind === 'dance'
        a.five = kind === 'five' ? fiveLift(partner.age) : 0
      }
    } else if (a.role === 'guest') {
      const dancer = anim === 'dance'
      tx += dancer ? 0.28 * Math.sin(beat * Math.PI / 4 + phase) : 0.82 * Math.sin(time * 0.38 + phase)
      tz += dancer ? 0.16 * Math.cos(beat * Math.PI / 4 + phase) : 0.44 * Math.sin(time * 0.52 + phase)
      if (!dancer && Math.hypot(body.vx, body.vz) > 0.19) {
        anim = 'walk'
        yaw = Math.atan2(body.vx, body.vz)
      }
      // People on the edge of a duet make room and clap toward the dancers.
      const circle = sessions.find((s) =>
        s.kind === 'dance' && Math.hypot(body.homeX - s.x, body.homeZ - s.z) < 3.6)
      if (circle) {
        const dx = tx - circle.x, dz = tz - circle.z, d = Math.hypot(dx, dz)
        const radius = Math.max(2.25, d)
        tx = circle.x + (d ? dx / d : Math.cos(phase)) * radius
        tz = circle.z + (d ? dz / d : Math.sin(phase)) * radius
        yaw = Math.atan2(circle.x - pos.x, circle.z - pos.z)
        anim = 'clap'
      }
      const wave = dropBeat == null ? -1 : beat - dropBeat - (body.homeZ + 7) * 0.095
      if (cheering || (wave >= 0 && wave < 5)) anim = 'cheer'
    } else if (a.role === 'dj' && dropBeat != null && beat >= dropBeat - 2 && beat < dropBeat + 3) {
      anim = 'cheer'
    }
    body.targetX = tx
    body.targetZ = tz
    a.anim = anim
    a.root.rotation.y += angleDelta(a.root.rotation.y, yaw) * (1 - Math.exp(-dt * 9))
  }

  constrain(body) {
    const { pos, radius } = body
    for (const box of this.fixtures.boxes) outsideBox(body, box)
    for (const post of this.fixtures.circles) {
      const dx = pos.x - post.x, dz = pos.z - post.z, span = radius + post.r
      if (dx * dx + dz * dz >= span * span) continue
      const d = Math.hypot(dx, dz)
      project(body, d ? dx / d : 1, d ? dz / d : 0, span - d)
    }
    const [xmin, xmax, zmin, zmax] = this.limits
    if (pos.x < xmin) project(body, 1, 0, xmin - pos.x)
    if (pos.x > xmax) project(body, -1, 0, pos.x - xmax)
    if (pos.z < zmin) project(body, 0, 1, zmin - pos.z)
    if (pos.z > zmax) project(body, 0, -1, pos.z - zmax)
  }

  advance(dt, { time, beat, driveX, driveZ, sessions, dropBeat, cheering, peers }) {
    if (dt <= 0) return
    const hero = this.player
    for (const b of this.people) this.plan(b, dt, time, beat, sessions, dropBeat, cheering)
    const others = peers.map((p) => ({
      pos: { x: p.x, z: p.z }, order: 100 + p.slot, radius: 0.32, invMass: 0,
      vx: Math.sin(p.yaw) * p.speed, vz: Math.cos(p.yaw) * p.speed
    }))
    const steps = Math.ceil(dt * 90), h = dt / steps
    const grip = 1 - Math.exp(-13 * h), recovery = Math.exp(-5.6 * dt)
    for (const b of this.bodies) {
      b.actor.recoilX = (b.actor.recoilX || 0) * recovery
      b.actor.recoilZ = (b.actor.recoilZ || 0) * recovery
    }
    for (let step = 0; step < steps; step++) {
      hero.vx += (driveX - hero.vx) * grip
      hero.vz += (driveZ - hero.vz) * grip
      for (const b of this.bodies) {
        if (!b.invMass) continue
        if (b !== hero) {
          const dx = b.targetX - b.pos.x, dz = b.targetZ - b.pos.z
          const gain = Math.min(b.pace, 3.4 / (Math.hypot(dx, dz) || 1))
          b.vx += (dx * gain - b.vx) * grip
          b.vz += (dz * gain - b.vz) * grip
        }
        b.pos.x += b.vx * h
        b.pos.z += b.vz * h
      }
      // Two passes transmit a shoulder bump through a group against a fixture.
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < this.bodies.length; i++) {
          const b = this.bodies[i]
          for (let j = i + 1; j < this.bodies.length; j++) separate(b, this.bodies[j])
          if (!b.invMass) continue
          for (const peer of others) separate(b, peer)
          if (b !== hero) {
            const dx = b.pos.x - b.homeX, dz = b.pos.z - b.homeZ, d = Math.hypot(dx, dz)
            if (d > guestRoam) project(b, -dx / d, -dz / d, d - guestRoam)
          }
          this.constrain(b)
        }
      }
    }
    for (const b of this.people) b.actor.speed = Math.hypot(b.vx, b.vz)
  }
}
