import * as T from 'three'
import { ball, bake, box, flare, group, neon, rod, solid } from '../geometry.js'
import { angleDelta } from '../random.js'
import {
  arenaMap,
  equipped,
  heatAt,
  eyeHeight,
  stanceScale,
  spawnLanes,
  spawnHeading,
  guns
} from '../../shared/arena.js'
import {
  BOAT_DRIVER_SEAT,
  landing,
  boatZ,
  boatState,
  boatLocal,
  boatWorld,
  boatThrottle,
  tower,
  onTowerDeck,
  seaTime,
  boatPose,
  swimLean,
  landRects
} from '../../shared/breakwater.js'
import {
  blacktop,
  HELI_PILOT_SEAT,
  HELI_CABIN_SEATS,
  heliWorld
} from '../../shared/blacktop.js'
import { buildLanding } from './landing-yard.js'
import { buildBlacktop } from './blacktop-yard.js'
import { buildYard } from './yard.js'
import { weapon, weaponPose } from './weapon-models.js'
import { applyRankFinish } from './weapon-finishes.js'

export const colors = ['#ffab68', '#75d9cd']
const tracerShape = new T.CylinderGeometry(0.42, 1, 1, 6)
const sparkShape = new T.OctahedronGeometry(0.042)
const up = new T.Vector3(0, 1, 0)
const additive = (color, opacity = 1) =>
  new T.MeshBasicMaterial({
    color,
    opacity,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending
  })
const tracerCore = additive('#fff4c9')
const tracerGlow = [additive('#ffae61', 0.52), additive('#ffd091', 0.52)]
const sparkMatHit = additive('#ffab78', 0.92)
const sparkMatWall = additive('#ffe0a2', 0.92)

function modelFor(models, parent, index, hands = false) {
  if (!models[index]) {
    const model = weapon(parent, index, hands)
    if (!hands) model.position.set(0.13, 1.28, -0.28)
    model.userData.support = model.getObjectByName('SupportHand')
    model.userData.slide = model.getObjectByName('Slide')
    model.userData.bolt = model.getObjectByName('Bolt')
    model.visible = false
    models[index] = model
  }
  return models[index]
}
function animateAction(model, player, kick, now) {
  const { slide, bolt } = model.userData
  if (slide) slide.position.z = 0.021 * kick
  if (bolt) {
    const fraction =
      player.shotWeapon === equipped(player)
        ? (now - player.shotAt) / guns[equipped(player)].delay
        : 1
    const cycle = Math.sin(Math.PI * Math.min(1, Math.max(0, fraction)))
    bolt.position.z = 0.055 * cycle * cycle
    bolt.rotation.z = 0.88 * cycle
  }
}

function avatar(scene, team) {
  const root = group(scene),
    pivot = group(root, 0, 1.55, 0),
    figure = group(pivot, 0, -1.55, 0),
    body = group(figure)
  const fabric = solid(team ? '#355d62' : '#9c5739'),
    armor = solid('#293e43'),
    boot = solid('#273335')
  const band = solid(colors[team]),
    visor = neon(team ? '#65d1c1' : '#ffab61', 0.9)
  box(body, 0, 1.1, 0, 0.49, 0.59, 0.3, fabric)
  box(body, 0, 1.21, -0.085, 0.42, 0.37, 0.21, armor)
  box(body, 0, 0.88, 0, 0.46, 0.09, 0.33, boot)
  for (let i = -1; i <= 1; i++) box(body, i * 0.112, 1.02, -0.177, 0.082, 0.15, 0.065, armor)
  ball(body, 0, 1.64, 0, 0.39, 0.42, 0.37, armor)
  box(body, 0, 1.62, -0.164, 0.31, 0.09, 0.055, visor)
  box(body, 0, 1.48, -0.103, 0.247, 0.1, 0.17, boot)
  box(body, 0, 1.31, 0.184, 0.38, 0.29, 0.12, fabric)
  const shoulders = []
  for (const s of [-1, 1]) {
    const joint = group(figure, s * 0.27, 1.31, 0),
      arm = group(joint, -s * 0.27, -1.31, 0)
    shoulders.push(joint)
    ball(arm, s * 0.274, 1.32, 0, 0.2, 0.19, 0.21, band)
    rod(arm, [s * 0.27, 1.31, 0], [s * 0.29, 1.12, -0.05], 0.093, fabric)
    rod(arm, [s * 0.29, 1.12, -0.05], [0.11 * s, 1.23, s === 1 ? -0.19 : -0.36], 0.073, armor)
    bake(arm)
  }
  const legs = [-1, 1].map((s) => {
    const hip = group(figure, s * 0.127, 0.87, 0)
    const thigh = group(hip)
    box(thigh, 0, -0.21, 0, 0.198, 0.46, 0.2, fabric)
    const shin = group(thigh, 0, -0.42, 0)
    box(shin, 0, -0.12, -0.02, 0.18, 0.27, 0.18, armor)
    const foot = group(shin, 0, -0.36, 0)
    box(foot, 0, 0, -0.04, 0.19, 0.18, 0.28, boot)
    return { hip, thigh, shin, foot }
  })
  bake(body)
  const props = []
  const shade = new T.Mesh(
    new T.CircleGeometry(0.4, 20),
    new T.MeshBasicMaterial({
      color: '#172428',
      opacity: 0.38,
      transparent: true,
      depthWrite: false
    })
  )
  shade.rotation.x = -Math.PI / 2
  scene.add(shade)
  return {
    root,
    pivot,
    figure,
    shoulders,
    legs,
    props,
    shade,
    kick: 0,
    stride: 0,
    speed: 0,
    motion: new T.Vector3()
  }
}

export class ArenaView {
  constructor(canvas, initialMap) {
    const gl = (this.gl = new T.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance'
    }))
    gl.outputColorSpace = T.SRGBColorSpace
    gl.shadowMap.enabled = true
    gl.shadowMap.type = T.PCFSoftShadowMap
    gl.shadowMap.autoUpdate = false
    gl.shadowMap.needsUpdate = true
    gl.autoClear = false
    this.environments = new Map()
    this.setMap(initialMap)
    this.eye = new T.PerspectiveCamera(69, 1, 0.06, 900)
    this.cameraTarget = new T.Vector3()
    this.eye.rotation.order = 'YXZ'
    this.handScene = new T.Scene()
    this.handEye = new T.PerspectiveCamera(54, 1, 0.018, 5)
    this.rig = group(this.handScene)
    this.weapons = []
    this.handScene.add(new T.HemisphereLight('#e8f1ff', '#aca18c', 1.18))
    const light = new T.DirectionalLight('#ffe2ba', 2.05)
    light.position.set(-3, 4, 1)
    this.handScene.add(light)
    const rim = new T.DirectionalLight('#c5dcf1', 1.35)
    rim.position.set(2, 2, -3)
    this.handScene.add(rim)
    this.flash = group(this.rig)
    const flashCore = new T.Mesh(new T.OctahedronGeometry(1), neon('#fff4c0', 1.65))
    flashCore.scale.set(0.022, 0.025, 0.09)
    this.flash.add(flashCore)
    for (let i = 0; i < 3; i++) {
      const tip = new T.Mesh(flashCore.geometry, neon('#ffad55', 1.4))
      const angle = (i * Math.PI * 2) / 3
      tip.position.set(Math.cos(angle) * 0.022, Math.sin(angle) * 0.022, -0.015)
      tip.scale.set(0.011, 0.012, 0.066)
      tip.rotation.set(Math.sin(angle) * 0.58, -Math.cos(angle) * 0.58, 0)
      this.flash.add(tip)
    }
    flare(this.flash, 0, 0, 0, '#ffbc78', 0.21, 0.65)
    this.flash.visible = false
    this.avatars = new Map()
    this.traces = []
    this.pendingShots = []
    this.kick = 0
    this.flinch = 0
    this.focus = 0
    this.bob = 0
    this.finishId = 'steel'
    this.resize()
  }
  setFinish(id) {
    this.finishId = id || 'steel'
    applyRankFinish(this.finishId)
  }
  setMap(id) {
    const name = arenaMap(id).id
    if (this.map === name) return
    if (!this.environments.has(name)) {
      const scene = new T.Scene()
      let update
      if (name === landing.id) update = buildLanding(scene)
      else if (name === blacktop.id) update = buildBlacktop(scene)
      else {
        const tide = buildYard(scene, this.gl)
        update = (s, now, time) => {
          tide.value = time
        }
      }
      this.environments.set(name, { scene, update })
    }
    this.map = name
    const env = this.environments.get(name)
    this.scene = env.scene
    this.updateEnvironment = env.update
    for (const a of this.avatars?.values() || []) this.scene.add(a.root, a.shade)
    for (const t of this.traces || []) {
      t.streak.removeFromParent()
      t.spark.removeFromParent()
    }
    if (this.traces) this.traces.length = this.pendingShots.length = 0
    this.gl.shadowMap.needsUpdate = true
  }
  resize() {
    const w = innerWidth,
      h = innerHeight
    this.gl.setPixelRatio(Math.min(devicePixelRatio || 1, 1.55, 1820 / w))
    this.gl.setSize(w, h, false)
    this.eye.aspect = this.handEye.aspect = w / h
    this.eye.updateProjectionMatrix()
    this.handEye.updateProjectionMatrix()
  }
  shot(e, local) {
    this.pendingShots.push({ e, local })
    if (local) {
      this.kick = 1
      this.flash.rotation.z = Math.random() * Math.PI * 2
    }
  }
  emitTracer(e, local) {
    const model = e.weapon ?? e.gun
    const start = new T.Vector3(...e.origin)
    if (local) {
      this.rig.updateWorldMatrix(true, false)
      start.fromArray(weaponPose[model].muzzle).applyMatrix4(this.rig.matrixWorld)
      // Match the muzzle on screen across the viewmodel and world camera projections.
      const fovScale =
        this.handEye.projectionMatrix.elements[5] / this.eye.projectionMatrix.elements[5]
      start.x *= fovScale
      start.y *= fovScale
      start.applyMatrix4(this.eye.matrixWorld)
    } else {
      const avatar = [...this.avatars.values()].find((a) => a.owner === e.id && a.root.visible)
      if (avatar) {
        modelFor(avatar.props, avatar.figure, model).localToWorld(
          start.fromArray(weaponPose[model].muzzle)
        )
        avatar.kick = 1
      }
    }
    const end = new T.Vector3(...e.end)
    const delta = end.clone().sub(start),
      distance = delta.length()
    if (distance < 0.01) return
    const streak = group(this.scene)
    streak.quaternion.setFromUnitVectors(up, delta.normalize())
    for (const [radius, material] of [
      [0.033, tracerGlow[e.gun]],
      [0.014, tracerCore]
    ]) {
      const beam = new T.Mesh(tracerShape, material)
      beam.scale.set(radius, 1, radius)
      streak.add(beam)
    }
    if (this.traces.length >= 24) {
      const oldest = this.traces.shift()
      this.scene.remove(oldest.streak, oldest.spark)
    }
    const spark = group(this.scene, ...e.end)
    const sparkMaterial = e.hit ? sparkMatHit : sparkMatWall
    for (let i = 0; i < 4; i++) {
      const particle = new T.Mesh(sparkShape, sparkMaterial)
      particle.userData.velocity = new T.Vector3(
        Math.random() - 0.5,
        Math.random() * 0.7,
        Math.random() - 0.5
      )
        .multiplyScalar(2.6)
        .addScaledVector(delta, -0.9)
      spark.add(particle)
    }
    this.traces.push({
      streak,
      spark,
      start,
      delta,
      distance,
      age: 0,
      flight: Math.min(0.14, Math.max(0.065, distance / 330))
    })
  }
  draw({ match, id, me, yaw, pitch, time, dt, move, focus, now, onBoatTurn }) {
    const raid = this.map === landing.id
    const heliMap = this.map === blacktop.id
    const rawBoat = raid ? boatState(match, now) : null
    const rawHeli = heliMap ? match?.heli || null : null
    let boat = rawBoat
    let heli = rawHeli
    let boatRenderDyaw = 0
    if (raid && rawBoat) {
      const resetBoat =
        !this.renderBoat ||
        this.renderBoatRound !== match?.round ||
        Math.hypot(rawBoat.x - this.renderBoat.x, rawBoat.z - this.renderBoat.z) > 12
      if (resetBoat || (!rawBoat.manual && !rawBoat.sinking)) {
        this.renderBoat = { ...rawBoat }
      } else {
        const prevRenderYaw = this.renderBoat.yaw || 0
        const bk = 1 - Math.exp(-dt * 26)
        this.renderBoat.x += (rawBoat.x - this.renderBoat.x) * bk
        this.renderBoat.z += (rawBoat.z - this.renderBoat.z) * bk
        const nextYaw = prevRenderYaw + angleDelta(prevRenderYaw, rawBoat.yaw || 0) * bk
        this.renderBoat.yaw = Math.atan2(Math.sin(nextYaw), Math.cos(nextYaw))
        boatRenderDyaw = angleDelta(prevRenderYaw, this.renderBoat.yaw)
        this.renderBoat.steer += ((rawBoat.steer || 0) - (this.renderBoat.steer || 0)) * bk
        this.renderBoat.throttle += ((rawBoat.throttle || 0) - (this.renderBoat.throttle || 0)) * bk
        this.renderBoat.sinkDepth += ((rawBoat.sinkDepth || 0) - (this.renderBoat.sinkDepth || 0)) * bk
        this.renderBoat.speed = rawBoat.speed
        this.renderBoat.driver = rawBoat.driver
        this.renderBoat.manual = rawBoat.manual
        this.renderBoat.sinking = rawBoat.sinking
        this.renderBoat.hp = rawBoat.hp
      }
      this.renderBoatRound = match?.round
      boat = this.renderBoat
    } else {
      this.renderBoat = null
      this.renderBoatRound = null
    }
    if (heliMap && rawHeli) {
      const resetHeli =
        !this.renderHeli ||
        this.renderHeliRound !== match?.round ||
        Math.hypot(rawHeli.x - this.renderHeli.x, rawHeli.z - this.renderHeli.z) > 18
      if (resetHeli) {
        this.renderHeli = { ...rawHeli }
      } else {
        const prevHeliYaw = this.renderHeli.yaw || 0
        const hk = 1 - Math.exp(-dt * 24)
        this.renderHeli.x += (rawHeli.x - this.renderHeli.x) * hk
        this.renderHeli.y += ((rawHeli.y || 0) - (this.renderHeli.y || 0)) * hk
        this.renderHeli.z += (rawHeli.z - this.renderHeli.z) * hk
        const nextYaw = prevHeliYaw + angleDelta(prevHeliYaw, rawHeli.yaw || 0) * hk
        this.renderHeli.yaw = Math.atan2(Math.sin(nextYaw), Math.cos(nextYaw))
        boatRenderDyaw = angleDelta(prevHeliYaw, this.renderHeli.yaw)
        this.renderHeli.pitch += ((rawHeli.pitch || 0) - (this.renderHeli.pitch || 0)) * hk
        this.renderHeli.roll += ((rawHeli.roll || 0) - (this.renderHeli.roll || 0)) * hk
        this.renderHeli.rpm += ((rawHeli.rpm ?? 1) - (this.renderHeli.rpm ?? 1)) * hk
        this.renderHeli.landed = rawHeli.landed
        this.renderHeli.destroyed = rawHeli.destroyed
        this.renderHeli.extracted = rawHeli.extracted
        this.renderHeli.pilot = rawHeli.pilot
        this.renderHeli.hp = rawHeli.hp
      }
      this.renderHeliRound = match?.round
      heli = this.renderHeli
    } else {
      this.renderHeli = null
      this.renderHeliRound = null
    }
    this.updateEnvironment(match, now, time, heliMap ? heli : boat)
    const center = boat ? boat.z : 0
    const sea = seaTime(match, now),
      hull = raid ? boatPose(boat, sea, boat.manual ? boat.throttle || 0 : boatThrottle(match, now)) : null
    const riderLocal = (p) => {
      if (p.driving) return BOAT_DRIVER_SEAT
      if (p.boatLx != null && p.boatLz != null) return { x: p.boatLx, z: p.boatLz }
      return boatLocal(rawBoat || boat, p.x, p.z)
    }
    const deckLift = (p, localOverride = null) => {
      if (!p.riding || !raid || !boat) return 0
      const loc =
        localOverride ||
        (boat.manual ? riderLocal(p) : { x: p.x - boat.x, z: p.z - (p.boatZ ?? boat.z) })
      return hull.heave + loc.x * hull.roll - loc.z * hull.pitch
    }
    const displayedZ = (p) => p.z + (raid && p.riding && !boat?.manual ? center - p.boatZ : 0)
    const overview = !match || ['lobby', 'finished'].includes(match.phase)
    const subject =
      !overview &&
      (me?.hp ? me : match.players.find((p) => p.id !== id && p.team === me?.team && p.hp))
    const vision = subject && subject.id === id,
      inHand = vision && match.phase !== 'result' && !subject.driving && !subject.piloting && !subject.swimming
    const k = 1 - Math.exp(-dt * 18)
    for (const a of this.avatars.values()) a.root.visible = a.shade.visible = false
    for (const p of match?.players || []) {
      if (overview || !p.hp || p.id === subject?.id) continue
      let a = this.avatars.get(p.slot)
      if (!a) {
        a = avatar(this.scene, p.team)
        this.avatars.set(p.slot, a)
      }
      a.root.visible = a.shade.visible = true
      a.root.scale.y += (stanceScale(p) - a.root.scale.y) * (a.round === match.round ? k : 1)
      const pos = a.root.position
      const snap = a.owner !== p.id || a.round !== match.round
      // Smooth a rider in deck coordinates. Translating or turning the boat under a still
      // teammate must neither drag their model behind the deck nor drive their gait.
      const riding = raid && p.riding
      const manualRide = !!(riding && boat?.manual)
      const loc = manualRide ? riderLocal(p) : null
      const targetX = manualRide ? loc.x : p.x
      const targetZ = manualRide ? loc.z : riding ? p.z - p.boatZ : p.z
      const motion = a.motion
      const previousX = motion.x,
        previousZ = motion.z
      const reset = snap || a.riding !== riding || a.manualRide !== manualRide
      const blend = reset ? 1 : k
      motion.x += (targetX - motion.x) * blend
      motion.y += (p.y - motion.y) * blend
      motion.z += (targetZ - motion.z) * blend
      if (heliMap && p.inHeli && heli) {
        const seat = p.piloting
          ? HELI_PILOT_SEAT
          : HELI_CABIN_SEATS[(p.heliSeat || 0) % HELI_CABIN_SEATS.length]
        const hw = heliWorld(heli, seat.x, seat.y, seat.z)
        pos.set(hw.x, hw.y, hw.z)
        motion.set(hw.x, hw.y, hw.z)
      } else if (manualRide) {
        const w = boatWorld(boat, motion.x, motion.z)
        pos.set(w.x, motion.y + deckLift(p, { x: motion.x, z: motion.z }), w.z)
      } else {
        pos.set(motion.x, motion.y + deckLift(p), motion.z + (riding ? center : 0))
      }
      const travel =
        reset || p.driving || p.inHeli ? 0 : Math.hypot(motion.x - previousX, motion.z - previousZ)
      a.riding = riding
      a.manualRide = manualRide
      const climbing = p.towerLadder || p.onLadder
      const speed =
        climbing || reset || p.driving || p.inHeli ? 0 : Math.min(7, travel / Math.max(0.001, dt))
      a.speed = reset ? 0 : a.speed + (speed - a.speed) * (1 - Math.exp(-dt * 9))
      a.owner = p.id
      a.round = match.round
      const targetYaw =
        p.driving && boat ? boat.yaw || 0 : p.piloting && heli ? heli.yaw || 0 : p.yaw
      a.root.rotation.y += angleDelta(a.root.rotation.y, targetYaw) * (snap ? 1 : k)
      a.stride = reset ? 0 : a.stride + travel * 5.6
      const stroke = sea * 5.4 + p.slot * 0.75
      const steer = p.driving && boat ? boat.steer || 0 : 0
      a.pivot.rotation.x = p.driving || p.piloting ? 0.08 : swimLean(p)
      a.pivot.rotation.z = p.driving ? -steer * 0.09 : 0
      for (const [i, joint] of a.shoulders.entries()) {
        if (p.driving || p.piloting) {
          // Animated driving/piloting posture: both arms reach forward to grip controls.
          const sideSign = i === 0 ? -1 : 1
          joint.rotation.x = -1.16 + sideSign * steer * 0.28
          joint.rotation.z = sideSign * 0.16 - steer * 0.15
        } else {
          const armStroke = stroke + i * Math.PI
          joint.rotation.x = p.swimming ? -1.1 + 1.22 * Math.sin(armStroke) : 0
          joint.rotation.z = p.swimming ? (i === 0 ? -1 : 1) * (0.42 + 0.3 * Math.cos(armStroke)) : 0
        }
      }
      const bend = Math.acos(a.root.scale.y)
      a.legs.forEach(({ hip, thigh, shin, foot }, i) => {
        hip.scale.y = 1 / a.root.scale.y
        hip.rotation.x = p.driving || p.inHeli
          ? 0.06
          : p.swimming
            ? 0.37 * Math.sin(stroke * 1.5 + i * Math.PI)
            : climbing
              ? 0.25 * Math.sin(motion.y * 5 + i * Math.PI)
              : Math.sin(a.stride + i * Math.PI) * Math.min(0.55, a.speed * 0.11)
        thigh.rotation.x = foot.rotation.x = bend
        shin.rotation.x = -2 * bend
      })
      a.kick = snap ? 0 : a.kick * Math.exp(-dt * 20)
      const active = equipped(p)
      const prop = modelFor(a.props, a.figure, active)
      a.props.forEach(
        (mesh, i) => (mesh.visible = !p.driving && !p.piloting && !p.swimming && i === active)
      )
      prop.rotation.x +=
        (Math.max(-0.8, Math.min(0.8, p.pitch)) + 0.07 * a.kick - prop.rotation.x) * (snap ? 1 : k)
      prop.scale.y = 1 / a.root.scale.y
      animateAction(prop, p, a.kick, now)
      a.shade.visible = !p.swimming && !climbing && !p.inHeli
      a.shade.rotation.set(
        -Math.PI / 2 + (riding ? hull.pitch : 0),
        0,
        riding ? hull.roll : 0,
        'ZXY'
      )
      a.shade.position.set(
        pos.x,
        p.riding
          ? landing.deckY + deckLift(p, manualRide ? { x: motion.x, z: motion.z } : null) + 0.012
          : raid && onTowerDeck(p)
            ? tower.h + 0.012
            : 0.012,
        pos.z
      )
    }
    this.flinch *= Math.exp(-dt * 13)
    this.kick *= Math.exp(-dt * 20)
    this.focus += (Number(!!(inHand && focus)) - this.focus) * k
    const nextFov = subject ? 73 - this.focus * (73 - guns[equipped(subject)].aimFov) : 53
    if (Math.abs(nextFov - this.eye.fov) > 1e-4) {
      this.eye.fov = nextFov
      this.eye.updateProjectionMatrix()
    }
    if (subject) {
      if (vision && (subject.driving || subject.piloting) && Math.abs(boatRenderDyaw) > 1e-6 && onBoatTurn) {
        yaw = onBoatTurn(boatRenderDyaw)
      }
      const climbing = !!(subject.towerLadder || subject.onLadder)
      const walking = move && inHand && !subject.swimming && !climbing && !subject.inHeli
      this.bob += walking ? dt * 10.5 : 0
      const manualOnDeck = !!(raid && boat && boat.manual && subject.riding)
      const subjLoc = manualOnDeck ? riderLocal(subject) : null
      const subjWorld = manualOnDeck ? boatWorld(boat, subjLoc.x, subjLoc.z) : null
      const pilotingHeli = !!(heliMap && heli && subject.inHeli && subject.piloting)
      const ridingHeli = !!(heliMap && heli && subject.inHeli && !subject.piloting)
      if (pilotingHeli) {
        // Elevated tactical 3rd-person chase camera behind the helicopter for clear landing & flight!
        const camYaw = vision ? yaw : heli.yaw || 0
        const camBackX = Math.sin(camYaw) * 12.2
        const camBackZ = Math.cos(camYaw) * 12.2
        this.cameraTarget.set(
          heli.x + camBackX,
          Math.max(1.8, (heli.y || 0) + 5.2 - Math.sin(vision ? pitch : -0.22) * 3.8),
          heli.z + camBackZ
        )
      } else if (ridingHeli) {
        const seat = HELI_CABIN_SEATS[(subject.heliSeat || 0) % HELI_CABIN_SEATS.length]
        const hw = heliWorld(heli, seat.x, seat.y, seat.z)
        this.cameraTarget.set(hw.x, hw.y + eyeHeight(subject) - 0.18, hw.z)
      } else {
        this.cameraTarget.set(
          subjWorld ? subjWorld.x : subject.x,
          subject.y +
            deckLift(subject, subjLoc) +
            eyeHeight(subject) +
            (walking ? Math.sin(this.bob * 2) * 0.016 : 0),
          (subjWorld ? subjWorld.z : displayedZ(subject)) - (subject.towerLadder ? 0.24 : 0)
        )
      }
      // Ease the fixed simulation steps and both ends of the ladder at render rate.
      const sameView = this.cameraOwner === subject.id && this.cameraRound === match.round
      const watching = !vision && sameView
      if (climbing) this.ladderUntil = time + 0.2
      if (watching && subject.riding && !manualOnDeck && this.cameraDeckZ != null)
        this.eye.position.z += center - this.cameraDeckZ
      if ((watching && !manualOnDeck && !pilotingHeli) || (sameView && (climbing || time < this.ladderUntil)))
        this.eye.position.lerp(this.cameraTarget, 1 - Math.exp(-dt * 24))
      else this.eye.position.copy(this.cameraTarget)
      this.cameraDeckZ = subject.riding && !manualOnDeck ? center : null
      this.cameraOwner = subject.id
      this.cameraRound = match.round
      if (pilotingHeli) {
        this.eye.lookAt(heli.x, (heli.y || 0) + 1.4, heli.z)
      } else {
        this.eye.rotation.set(
          vision
            ? pitch + heatAt(me, now) * guns[equipped(me)].climb + this.flinch * 0.012
            : watching
              ? this.eye.rotation.x + (subject.pitch - this.eye.rotation.x) * k
              : subject.pitch,
          vision
            ? yaw
            : watching
              ? this.eye.rotation.y + angleDelta(this.eye.rotation.y, subject.yaw) * k
              : subject.yaw,
          (vision ? this.flinch * 0.016 : 0) +
            (subject.riding && raid
              ? hull.roll * 0.48
              : subject.swimming
                ? 0.018 * Math.sin(sea * 5.4)
                : 0),
          'YXZ'
        )
      }
    } else {
      this.cameraOwner = null
      this.ladderUntil = 0
      const pan = Math.sin(time * 0.055) * 2
      if (raid) {
        this.eye.position.set(24 + pan * 0.6, 10.5, 62)
        this.eye.lookAt(6, -1.5, 16)
      } else if (heliMap) {
        this.eye.position.set(42 + pan * 1.4, 24, 62)
        this.eye.lookAt(0, 2, -6)
      } else {
        this.eye.position.set(16.8 + pan, 8.3, 22.8 - pan * 0.35)
        this.eye.lookAt(-6, 3.3, -4.8)
      }
    }
    if (inHand) {
      const g = guns[equipped(me)],
        reload = me.reloadAt ? Math.max(0, Math.min(1, (me.reloadAt - now) / g.reload)) : 0
      const dip = Math.sin(Math.PI * reload),
        weight = 1 - this.focus
      const { carry, sight, muzzle, yaw: carryYaw } = weaponPose[equipped(me)]
      this.rig.position.set(
        carry[0] * weight * Math.min(1, this.handEye.aspect / 1.4),
        carry[1] * weight - sight * this.focus - dip * 0.13,
        carry[2] + this.kick * 0.047
      )
      this.rig.position.x += (move ? Math.cos(this.bob) * 0.008 : 0) * weight
      this.rig.position.y += Math.sin(time * 1.6) * 0.0018
      this.rig.rotation.set(
        this.kick * 0.077 - dip * 0.45,
        carryYaw * weight + dip * 0.35,
        -0.04 * weight - dip * 0.59
      )
      const wasMissing = !this.weapons[equipped(me)]
      const model = modelFor(this.weapons, this.rig, equipped(me), true)
      if (wasMissing) applyRankFinish(this.finishId)
      this.weapons.forEach((w, i) => (w.visible = equipped(me) === i))
      const support = model.userData.support
      if (support) {
        const stroke = sea * 5.4,
          pull = me.swimming ? 1 - this.focus : 0
        support.position.set(
          -(0.32 + 0.1 * Math.cos(stroke)) * pull,
          (-0.064 + 0.1 * Math.sin(stroke)) * pull,
          (-0.08 - 0.18 * Math.cos(stroke)) * pull
        )
        support.rotation.set(-0.62 * pull, 0.58 * pull, 0.44 * pull)
        this.rig.position.y -= 0.045 * pull
      }
      animateAction(model, me, this.kick, now)
      this.flash.visible = this.kick > 0.34
      this.flash.position.fromArray(muzzle)

      this.flash.scale.setScalar(this.kick * (me.gun ? 0.82 : 1))
    }
    this.eye.updateMatrixWorld()
    // Resolve shots only after this frame's camera, recoil and muzzle pose agree.
    for (const { e, local } of this.pendingShots)
      this.emitTracer(e, local && inHand && (e.weapon ?? e.gun) === equipped(me))
    this.pendingShots.length = 0
    for (let i = this.traces.length - 1; i >= 0; i--) {
      const fx = this.traces[i],
        t = fx.age
      const front = Math.min(fx.distance, 0.72 + (t / fx.flight) * fx.distance)
      const tail = Math.min(front, Math.max(0, (t - 0.042) / fx.flight) * fx.distance)
      fx.streak.position.copy(fx.start).addScaledVector(fx.delta, (front + tail) / 2)
      fx.streak.scale.y = Math.max(0.01, front - tail)
      fx.streak.visible = t < fx.flight
      fx.spark.visible = t >= fx.flight
      if (fx.spark.visible) {
        fx.spark.scale.setScalar(Math.max(0.01, 1 - (t - fx.flight) / 0.15))
        for (const p of fx.spark.children) p.position.addScaledVector(p.userData.velocity, dt)
      }
      fx.age += dt
      if (t > fx.flight + 0.15) {
        this.scene.remove(fx.streak, fx.spark)
        this.traces.splice(i, 1)
      }
    }
    this.gl.clear()
    this.gl.render(this.scene, this.eye)
    this.scoped = !!(
      inHand &&
      (match.phase === 'live' || (raid && match.phase === 'countdown')) &&
      guns[equipped(me)].family === 'Sniper' &&
      this.focus > 0.93
    )
    if (inHand && !this.scoped) {
      this.gl.clearDepth()
      this.gl.render(this.handScene, this.handEye)
    }
  }
}

function planBounds(yard, w, h) {
  const minX = yard.minX ?? -yard.x,
    maxX = yard.maxX ?? yard.x,
    minZ = yard.minZ ?? -yard.z,
    maxZ = yard.maxZ ?? yard.z
  const spanX = maxX - minX,
    spanZ = maxZ - minZ
  const cx = (minX + maxX) / 2,
    cz = (minZ + maxZ) / 2
  const scale = Math.min((w - 22) / spanX, (h - 14) / spanZ)
  return {
    minX,
    maxX,
    minZ,
    maxZ,
    scale,
    X: (x) => w / 2 + (x - cx) * scale,
    Z: (z) => h / 2 + (z - cz) * scale
  }
}
const planCache = new Map()
function planBackdrop(yard, w, h, hasPlayers) {
  const key = `${yard.id}:${w}x${h}:${hasPlayers ? 1 : 0}`
  let bg = planCache.get(key)
  if (bg) return bg
  bg = document.createElement('canvas')
  bg.width = w
  bg.height = h
  const c = bg.getContext('2d')
  const { minX, maxX, minZ, maxZ, scale, X, Z } = planBounds(yard, w, h)
  if (yard === landing) {
    // Ocean covers the entire Breakwater map; land rects sit inside on the NW corner (South & East open).
    c.fillStyle = '#3c7585'
    c.fillRect(X(minX), Z(minZ), (maxX - minX) * scale, (maxZ - minZ) * scale)
    const quay = landRects[0]
    c.fillStyle = '#3d4f50'
    c.fillRect(X(quay.x - quay.w / 2), Z(quay.z - quay.d / 2), quay.w * scale, quay.d * scale)
    c.fillStyle = '#baa888'
    for (const r of landRects.slice(1))
      c.fillRect(X(r.x - r.w / 2), Z(r.z - r.d / 2), r.w * scale, r.d * scale)
    c.fillStyle = '#f1c774'
    for (const l of landing.ladders) c.fillRect(X(l.x) - 1.25, Z(l.z) - 1, 2.5, 2.5)
  }
  if (yard === blacktop) {
    // Outer airspace + extraction zone ring + central compound tarmac + helipads + bomb sites
    c.fillStyle = '#253136'
    c.fillRect(X(minX), Z(minZ), (maxX - minX) * scale, (maxZ - minZ) * scale)
    c.strokeStyle = '#ffb45788'
    c.setLineDash([4, 3])
    c.strokeRect(
      X(-blacktop.extractRadius),
      Z(-blacktop.extractRadius),
      blacktop.extractRadius * 2 * scale,
      blacktop.extractRadius * 2 * scale
    )
    c.setLineDash([])
    c.fillStyle = '#3d4d4d'
    c.fillRect(
      X(-blacktop.compound),
      Z(-blacktop.compound),
      blacktop.compound * 2 * scale,
      blacktop.compound * 2 * scale
    )
    for (const pad of blacktop.pads) {
      c.strokeStyle = '#e5b254'
      c.lineWidth = 1.2
      c.beginPath()
      c.arc(X(pad.x), Z(pad.z), pad.radius * scale, 0, Math.PI * 2)
      c.stroke()
    }
    for (const site of blacktop.sites) {
      c.fillStyle = site.id === 'A' ? '#ff9f5a44' : '#72e3d444'
      c.beginPath()
      c.arc(X(site.x), Z(site.z), site.radius * scale, 0, Math.PI * 2)
      c.fill()
      c.fillStyle = site.id === 'A' ? '#ffbe7d' : '#9ff5ea'
      c.font = 'bold 9px sans-serif'
      c.fillText(site.id, X(site.x) - 3, Z(site.z) + 3)
    }
  }
  const step = yard === landing ? 6 : yard === blacktop ? 12 : 3
  c.strokeStyle = '#adc0b81b'
  c.lineWidth = 1
  c.beginPath()
  for (let x = Math.ceil(minX / step) * step; x <= maxX; x += step) {
    c.moveTo(X(x), Z(minZ))
    c.lineTo(X(x), Z(maxZ))
  }
  for (let z = Math.ceil(minZ / step) * step; z <= maxZ; z += step) {
    c.moveTo(X(minX), Z(z))
    c.lineTo(X(maxX), Z(z))
  }
  c.stroke()
  c.strokeStyle = '#b6c4b999'
  c.strokeRect(X(minX), Z(minZ), (maxX - minX) * scale, (maxZ - minZ) * scale)
  for (const b of yard.covers) {
    c.fillStyle =
      b.landmark === 'dispatch'
        ? '#dbc9a4'
        : b.landmark === 'bay'
          ? b.z < 0
            ? '#63847d'
            : '#a27359'
          : b.paint === 'crate' || b.paint === 'barrier'
            ? '#929b83'
            : '#697c77'
    c.fillRect(X(b.x - b.w / 2), Z(b.z - b.d / 2), b.w * scale, b.d * scale)
  }
  if (yard === landing) {
    c.fillStyle = '#f4c77e'
    c.font = 'bold 9px sans-serif'
    c.fillText(hasPlayers ? 'T' : 'Tower', X(tower.x) + 3, Z(tower.z) + 3)
  }
  planCache.set(key, bg)
  return bg
}

export function drawPlan(canvas, match, me, now) {
  const yard = arenaMap(match?.map)
  const c = canvas.getContext('2d'),
    w = canvas.width,
    h = canvas.height
  const { scale, X, Z } = planBounds(yard, w, h)
  c.clearRect(0, 0, w, h)
  c.drawImage(planBackdrop(yard, w, h, !!match?.players), 0, 0)
  if (yard === landing) {
    const b = boatState(match, now ?? match?.arrival ?? 0)
    if (!b.sinking || b.sinkDepth < 2.2) {
      c.save()
      c.translate(X(b.x), Z(b.z))
      c.rotate(-(b.yaw || 0))
      c.fillStyle = b.sinking ? '#e06458' : '#f1c774'
      c.fillRect(-2 * scale, -4 * scale, 4 * scale, 8 * scale)
      c.restore()
    }
  }
  if (yard === blacktop && match) {
    const h = match.heli
    if (h && !h.destroyed) {
      c.save()
      c.translate(X(h.x), Z(h.z))
      c.rotate(-(h.yaw || 0))
      c.strokeStyle = '#ffe599'
      c.lineWidth = 1.4
      c.beginPath()
      c.moveTo(-4, -4)
      c.lineTo(4, 4)
      c.moveTo(4, -4)
      c.lineTo(-4, 4)
      c.stroke()
      c.fillStyle = h.extracted ? '#7ef5a6' : '#f1c774'
      c.fillRect(-1.8, -3.4, 3.6, 6.8)
      c.restore()
    }
    if (match.bomb?.state === 'planted') {
      c.fillStyle = '#ff4d3b'
      c.beginPath()
      c.arc(X(match.bomb.x), Z(match.bomb.z), 3.6, 0, Math.PI * 2)
      c.fill()
    }
  }
  const markers = match?.players
    ? match.players.filter((p) => p.hp && p.team === me?.team)
    : yard === landing
      ? [
          { x: -8, z: landing.launchZ, yaw: 0, team: 0 },
          { x: 0, z: -63, yaw: Math.PI, team: 1 }
        ]
      : yard === blacktop
        ? [
            { x: 0, z: 92, yaw: 0, team: 0 },
            { x: -12, z: -22, yaw: 0, team: 1 }
          ]
        : spawnLanes.flatMap((x) => [
          { x, z: -(yard.z - 3.2), yaw: spawnHeading(x, 1), team: 1 },
          { x, z: yard.z - 3.2, yaw: spawnHeading(x, 0), team: 0 }
        ])
  for (const p of markers) {
    c.save()
    c.translate(X(p.x), Z(p.z))
    c.rotate(-p.yaw)
    c.fillStyle = colors[p.team]
    c.beginPath()
    c.moveTo(0, -6)
    c.lineTo(4.7, 4.8)
    c.lineTo(0, 3)
    c.lineTo(-4.7, 4.8)
    c.closePath()
    c.fill()
    c.restore()
  }
}
