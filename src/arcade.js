import * as T from 'three'
import { group, box, cylinder, solid, neon, sign, bake } from './geometry.js'

export const loadout = [
  { id: 'none', name: 'Holstered', icon: 'hand', color: '#d4d0c8', detail: 'Free hands', cost: 0 },
  {
    id: 'pulse',
    name: 'Pulse Sidearm',
    icon: 'pulse',
    color: '#82f0d6',
    detail: 'Pistol · Single shot',
    cost: 12,
    delay: 0.31,
    speed: 81,
  },
  {
    id: 'ion',
    name: 'Ion Repeater',
    icon: 'ion',
    color: '#ffc179',
    detail: 'Compact automatic · Hold to fire',
    cost: 5,
    delay: 0.115,
    speed: 71,
  },
  {
    id: 'nova',
    name: 'Nova Scattergun',
    icon: 'nova',
    color: '#e9a3fc',
    detail: 'Scattergun · Short-range spread',
    cost: 30,
    delay: 0.66,
    speed: 52,
  },
]
const stations = [
  { x: 83, z: 108 },
  { x: 1662, z: 306 },
  { x: -1283, z: 1166 },
]
const orbGeometry = new T.IcosahedronGeometry(1, 1),
  haloGeometry = new T.TorusGeometry(0.8, 0.058, 6, 28)
const up = new T.Vector3(0, 1, 0),
  forward = new T.Vector3(0, 0, 1)
const single = [0],
  spread = [0, -0.11, 0.11, -0.23, 0.23]
export class Arcade {
  constructor(scene, hero) {
    this.targets = []
    this.bolts = []
    this.puffs = []
    this.held = []
    this.muzzles = []
    this.ray = new T.Raycaster()
    this.ray.near = 0.1
    this.ray.far = 118
    this.ndc = new T.Vector2()
    this.sphere = new T.Sphere()
    this.impact = new T.Vector3()
    this.aim = new T.Vector3()
    this.start = new T.Vector3()
    this.direction = new T.Vector3()
    this.actorCenter = new T.Vector3()
    this.next = new T.Vector3()
    this.line = new T.Line3()
    this.fx = loadout.map(
      (w) => new T.MeshBasicMaterial({ color: new T.Color(w.color).multiplyScalar(2.4) })
    )
    const hand = hero.arms.find((arm) => arm.s === -1).wrist
    for (let i = 1; i <= 3; i++) {
      const w = loadout[i],
        part = group(hand, 0, -0.074, -0.037),
        ink = solid('#4c5062', 'metal'),
        light = solid('#aba5a3', 'metal'),
        col = neon(w.color, 2.4)
      const len = [0, 0.24, 0.43, 0.35][i],
        width = [0, 0.073, 0.095, 0.15][i]
      box(part, 0, -0.054, 0.045, width, 0.19, 0.127, ink)
      box(part, 0, -len * 0.48, -0.016, width, len, 0.093, light)
      for (const s of [-1, 1]) {
        box(part, s * width * 0.52, -len * 0.54, -0.008, 0.012, len * 0.66, 0.043, ink)
        box(part, s * width * 0.64, -len * 0.54, -0.012, 0.014, len * 0.47, 0.016, col)
      }
      if (i === 2) {
        box(part, 0, 0.115, -0.017, 0.08, 0.2, 0.073, ink)
        box(part, 0, -0.14, 0.062, 0.086, 0.077, 0.13, ink)
      }
      if (i === 3) {
        for (const s of [-1, 1]) {
          cylinder(part, s * 0.049, -0.235, -0.01, 0.085, 0.21, col, 1, 10)
          cylinder(part, s * 0.049, -0.275, -0.01, 0.101, 0.081, ink, 1, 10)
        }
      }
      cylinder(part, 0, -len, -0.016, width * 1.17, 0.049, ink, 1, 12)
      cylinder(part, 0, -len - 0.028, -0.016, width * 0.77, 0.015, col, 1, 12)
      bake(part)
      this.muzzles[i] = group(part, 0, -len - 0.044, -0.016)
      part.visible = false
      this.held[i] = part
    }
    for (const [i, site] of stations.entries()) {
      const holder = group(scene, site.x, 0, site.z - 12)
      if (i === 0) {
        const frame = group(holder)
        box(frame, 0, 0.04, 0, 31, 0.08, 24, solid('#414352'))
        for (const s of [-1, 1]) {
          box(frame, s * 14.8, 0.28, 0, 0.19, 0.48, 23.7, solid('#7c7889'))
          box(frame, s * 14.8, 0.54, 0, 0.12, 0.045, 23.7, neon('#a3e9df', 1.4))
        }
        for (const x of [-8, 8])
          box(frame, x, 2.38, -11, 0.18, 4.76, 0.18, solid('#747b87', 'metal'))
        box(frame, 0, 4.4, -11, 17.2, 1.05, 0.21, solid('#283548'))
        sign(frame, 'P U L S E   Y A R D', 0, 4.42, -10.88, 15.4, 0.73, '#a7f5dc', 0, {
          italic: true,
        })
        bake(frame)
      }
      for (let k = 0; k < 5; k++) {
        const x = (k - 2) * 3.75,
          z = (k % 2) * -3.5 - 1,
          root = group(holder, x, 1.8, z),
          ring = new T.Mesh(haloGeometry, this.fx[1 + (k % 3)]),
          core = new T.Mesh(orbGeometry, this.fx[1 + (k % 3)])
        core.scale.set(0.37, 0.37, 0.37)
        root.add(ring, core)
        this.targets.push({
          site,
          holder,
          root,
          core,
          ring,
          k,
          phase: k * 1.85 + i,
          x,
          z,
          cool: 0,
          position: new T.Vector3(),
        })
      }
    }
    this.shotGeometry = new T.SphereGeometry(1, 8, 5)
    for (let i = 0; i < 22; i++) {
      const mesh = new T.Mesh(this.shotGeometry, this.fx[1])
      mesh.visible = false
      scene.add(mesh)
      this.bolts.push({ mesh, velocity: new T.Vector3(), left: 0, type: 0 })
    }
    for (let i = 0; i < 10; i++) {
      const mesh = new T.Mesh(
        new T.IcosahedronGeometry(1, 0),
        new T.MeshBasicMaterial({ wireframe: true, transparent: true, depthWrite: false })
      )
      mesh.visible = false
      scene.add(mesh)
      this.puffs.push({ mesh, left: 0, size: 1 })
    }
  }
  equip(index) {
    for (let i = 1; i <= 3; i++) this.held[i].visible = i === index
  }
  burst(p, col, size) {
    const fx = this.puffs.find((v) => v.left <= 0) || this.puffs[0]
    fx.left = 0.36
    fx.size = size
    fx.mesh.position.copy(p)
    fx.mesh.material.color.copy(col)
    fx.mesh.visible = true
  }
  fire(game, ndcX = 0, ndcY = 0) {
    const idx = game.weapon,
      w = loadout[idx]
    if (!idx || game.time < game.nextShot || game.energy < w.cost) return
    this.ray.setFromCamera(this.ndc.set(ndcX, ndcY), game.display.camera)
    this.ray.ray.at(96, this.aim)
    let best = 118
    const sight = (center, radius) => {
      this.sphere.set(center, radius)
      if (this.ray.ray.intersectSphere(this.sphere, this.impact)) {
        const d = this.impact.distanceTo(this.ray.ray.origin)
        if (d < best) {
          best = d
          this.aim.copy(this.impact)
        }
      }
    }
    for (const target of this.targets) {
      if (target.root.visible && target.holder.visible) sight(target.position, 0.94)
    }
    const hero = game.city.hero,
      p = hero.root.position
    for (const actor of game.city.people.actors) {
      if (actor === hero || !actor.root.visible) continue
      this.actorCenter.copy(actor.root.position)
      this.actorCenter.y += 1.15
      sight(this.actorCenter, 0.4)
    }
    hero.root.rotation.y = Math.atan2(this.aim.x - p.x, this.aim.z - p.z)
    this.muzzles[idx].getWorldPosition(this.start)
    this.direction.subVectors(this.aim, this.start).normalize()
    for (const offset of idx === 3 ? spread : single) {
      const bolt = this.bolts.find((b) => b.left <= 0)
      if (!bolt) break
      bolt.type = idx
      bolt.left = idx === 3 ? 42 : 115
      bolt.mesh.position.copy(this.start)
      bolt.mesh.material = this.fx[idx]
      bolt.mesh.visible = true
      bolt.velocity.copy(this.direction).applyAxisAngle(up, offset)
      bolt.mesh.quaternion.setFromUnitVectors(forward, bolt.velocity)
      bolt.velocity.multiplyScalar(w.speed)
      const radius = idx === 3 ? 0.12 : 0.089
      bolt.mesh.scale.set(radius, radius, idx === 3 ? 0.3 : 0.44)
    }
    game.nextShot = game.time + w.delay
    game.lastShot = game.time
    game.energy -= w.cost
    game.music.cue(w.id)
    if (!stations.some((s) => Math.hypot(p.x - s.x, p.z - s.z) < 46)) this.report(game, p)
  }
  report(game, p) {
    if (game.time - (game.lastWeaponReport ?? -20) < 6) return
    game.heat = Math.min(5, game.heat + 1)
    game.lastNoise = game.time
    game.lastWeaponReport = game.time
    for (const w of game.city.walkers) {
      const pos = w.a.root.position
      if (Math.hypot(pos.x - p.x, pos.z - p.z) < 29) {
        w.startledUntil = game.cityClock + 4
        w.dir = pos.z >= p.z ? 1 : -1
      }
    }
    game.ui.toast('Disturbance reported · Police alerted', 1800)
  }
  update(dt, game, p) {
    for (const v of this.targets) {
      const nearby = Math.abs(p.x - v.site.x) < 170 && Math.abs(p.z - v.site.z) < 170
      v.holder.visible = nearby
      if (!nearby) continue
      v.cool = Math.max(0, v.cool - dt)
      v.root.visible = v.cool <= 0
      v.root.position.set(
        v.x + 0.62 * Math.sin(game.time * 0.68 + v.phase),
        1.8 + 0.54 * Math.sin(game.time * 1.2 + v.phase),
        v.z
      )
      v.ring.rotation.y = 0.31 * Math.sin(game.time + v.phase)
      v.core.rotation.y = game.time * 1.5
      v.position.set(v.site.x + v.root.position.x, v.root.position.y, v.site.z - 12 + v.z)
    }
    const pop = (target, bolt) => {
      target.cool = 3.4
      target.root.visible = false
      game.tags++
      this.burst(target.position, this.fx[bolt.type].color, 2.1)
    }
    for (const bolt of this.bolts) {
      if (bolt.left <= 0) continue
      const from = bolt.mesh.position
      this.next.copy(from).addScaledVector(bolt.velocity, dt)
      this.line.set(from, this.next)
      let hit = null
      for (const v of this.targets) {
        if (!v.root.visible || !v.holder.visible) continue
        this.line.closestPointToPoint(v.position, true, this.impact)
        if (this.impact.distanceToSquared(v.position) < 1.04) {
          hit = v
          break
        }
      }
      let person = null
      for (const actor of game.city.people.actors) {
        const pos = actor.root.position
        if (
          actor === game.city.hero ||
          Math.abs(pos.x - from.x) > 7 ||
          Math.abs(pos.z - from.z) > 7
        )
          continue
        this.actorCenter.set(pos.x, pos.y + 1.15, pos.z)
        this.line.closestPointToPoint(this.actorCenter, true, this.impact)
        if (this.impact.distanceToSquared(this.actorCenter) < 0.23) {
          person = actor
          break
        }
      }
      const impact =
        hit ||
        person ||
        this.next.y < 0.02 ||
        !game.city.colliders.clear(this.next.x, this.next.z, 0.02)
      bolt.left -= bolt.velocity.length() * dt
      from.copy(this.next)
      if (impact) {
        if (person) {
          person.flinchUntil = game.time + 0.8
          this.report(game, person.root.position)
        }
        this.burst(hit ? hit.position : from, this.fx[bolt.type].color, bolt.type === 3 ? 2 : 1.15)
        let count = 0
        for (const v of this.targets)
          if (
            v.root.visible &&
            v.holder.visible &&
            (v === hit ||
              (bolt.type === 3 && v.position.distanceToSquared(hit ? hit.position : from) < 4))
          ) {
            pop(v, bolt)
            count++
          }
        if (count) {
          game.music.cue('tag')
          game.ui.toast('Hologram tagged · ' + game.tags + ' total', 1000)
          game.save()
        }
        bolt.left = 0
      }
      if (bolt.left <= 0) bolt.mesh.visible = false
    }
    for (const fx of this.puffs)
      if (fx.left > 0) {
        fx.left = Math.max(0, fx.left - dt)
        fx.mesh.scale.setScalar(0.11 + fx.size * (1 - fx.left / 0.36))
        fx.mesh.material.opacity = fx.left / 0.36
        fx.mesh.visible = fx.left > 0
      }
  }
}
