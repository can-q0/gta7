import * as T from 'three'
import { ball, bake, box, flare, group, neon, rod, solid } from '../geometry.js'
import { angleDelta } from '../random.js'
import { covers, eyeHeight, stanceScale, spawnLanes, guns, yard } from '../../shared/arena.js'
import { buildYard } from './yard.js'

export const colors = ['#ffab68', '#75d9cd']
const shell = solid('#52616a', 'metal'),
  polymer = solid('#303b3d'),
  sight = solid('#2d3636')
const inlay = solid('#b88c58'),
  luminous = neon('#9be9d3', 1.1)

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

// A bevelled side profile gives both arcade weapons a distinct silhouette.
function casting(parent, outline, width, material) {
  const shape = new T.Shape(outline.map(([z, y]) => new T.Vector2(z, y)))
  const geometry = new T.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: true,
    bevelSize: 0.004,
    bevelThickness: 0.004,
    bevelSegments: 1
  })
  geometry.translate(0, 0, -width / 2)
  geometry.rotateY(-Math.PI / 2)
  const mesh = new T.Mesh(geometry, material)
  parent.add(mesh)
  return mesh
}
const ceramic = solid('#a0aba4', 'metal'),
  accent = solid('#be784a', 'metal')
function weapon(parent, index, hands = false) {
  const g = group(parent),
    long = index === 0
  const len = long ? 0.48 : 0.24,
    tip = long ? -0.44 : -0.2
  const front = long ? -0.26 : -0.159,
    rear = long ? 0.203 : 0.113
  casting(
    g,
    [
      [front, -0.023],
      [front, 0.041],
      [front + 0.045, 0.065],
      [rear - 0.045, 0.065],
      [rear, 0.034],
      [rear, -0.029],
      [0.095, -0.051],
      [-0.057, -0.056]
    ],
    0.097,
    long ? ceramic : shell
  )
  box(g, 0, 0.055, -0.01, 0.093, 0.025, len - 0.018, polymer)
  box(g, 0, -0.089, 0.07, 0.079, 0.16, 0.092, polymer).rotation.x = -0.29
  box(g, 0, -0.082, -0.018, 0.034, 0.022, 0.1, shell)
  box(g, 0.052, 0.012, 0.068, 0.006, 0.039, 0.077, inlay)
  if (long) {
    casting(
      g,
      [
        [0.164, 0.023],
        [0.305, 0.024],
        [0.351, 0.049],
        [0.362, -0.094],
        [0.31, -0.102],
        [0.278, -0.054],
        [0.18, -0.041]
      ],
      0.081,
      polymer
    )
    box(g, 0, -0.024, 0.35, 0.11, 0.16, 0.04, shell)
    for (let i = 0; i < 6; i++) box(g, 0, -0.081 + i * 0.022, 0.372, 0.097, 0.008, 0.007, polymer)
    box(g, 0, -0.025, -0.22, 0.119, 0.098, 0.21, polymer)
    casting(
      g,
      [
        [-0.135, -0.046],
        [-0.049, -0.045],
        [-0.044, -0.158],
        [-0.055, -0.229],
        [-0.147, -0.213],
        [-0.135, -0.14]
      ],
      0.07,
      shell
    )
    for (const y of [-0.12, -0.15, -0.18]) box(g, 0, y, -0.093, 0.079, 0.011, 0.08, polymer)
    for (const side of [-1, 1]) {
      box(g, side * 0.06, -0.01, -0.22, 0.008, 0.045, 0.174, ceramic)
      for (let i = 0; i < 5; i++)
        box(g, side * 0.065, -0.008, -0.159 - i * 0.031, 0.006, 0.023, 0.016, sight).rotation.x =
          -0.36
      box(g, side * 0.054, 0.024, 0.03, 0.008, 0.026, 0.098, polymer)
      box(g, side * 0.061, 0.022, 0.066, 0.024, 0.02, 0.026, accent)
    }
    for (let i = 0; i < 5; i++) box(g, 0, 0.072, -0.13 - i * 0.035, 0.108, 0.026, 0.015, shell)
    for (let i = 0; i < 4; i++) box(g, 0, -0.018, -0.155 - i * 0.044, 0.122, 0.021, 0.018, inlay)
    box(g, -0.052, 0.025, 0.066, 0.008, 0.018, 0.125, inlay)
    for (const z of [-0.08, 0.134]) ball(g, -0.053, -0.007, z, 0.009, 0.015, 0.015, polymer)
    const optic = new T.Mesh(new T.TorusGeometry(0.039, 0.009, 8, 16), shell)
    optic.position.set(0, 0.118, 0.015)
    g.add(optic)
    box(g, 0, 0.074, 0.015, 0.052, 0.027, 0.046, sight)
  } else {
    casting(
      g,
      [
        [-0.151, 0.044],
        [-0.135, 0.079],
        [0.086, 0.078],
        [0.115, 0.055],
        [0.109, 0.026],
        [-0.149, 0.025]
      ],
      0.092,
      ceramic
    )
    for (const side of [-1, 1]) {
      for (let i = 0; i < 5; i++)
        box(g, side * 0.051, 0.05, 0.017 + i * 0.015, 0.006, 0.037, 0.006, polymer).rotation.x =
          0.23
      box(g, side * 0.032, 0.089, 0.084, 0.014, 0.022, 0.018, sight)
      box(g, side * 0.032, 0.099, 0.092, 0.006, 0.006, 0.006, luminous)
    }
    box(g, 0, 0.044, 0.116, 0.072, 0.036, 0.006, shell)
    for (let i = 0; i < 3; i++) box(g, 0, 0.034 + i * 0.009, 0.121, 0.047, 0.003, 0.004, polymer)
    box(g, 0, -0.162, 0.096, 0.087, 0.022, 0.1, accent)
  }
  rod(g, [0, 0.021, -len / 2], [0, 0.021, tip], 0.022, shell, 10)
  box(g, 0, 0.022, tip, 0.065, 0.063, 0.08, polymer)
  box(g, 0, 0.082, long ? -0.275 : -0.12, 0.014, 0.025, 0.023, luminous)
  if (hands) {
    const glove = solid('#403e34'),
      cloth = solid('#65716a')
    ball(g, 0.041, -0.08, 0.085, 0.121, 0.122, 0.136, glove)
    rod(g, [0.055, -0.1, 0.11], [0.145, -0.18, 0.27], 0.066, cloth, 8)
    if (long) {
      ball(g, -0.04, -0.08, -0.22, 0.12, 0.1, 0.13, glove)
      rod(g, [-0.067, -0.09, -0.19], [-0.13, -0.23, -0.04], 0.057, cloth, 8)
    }
  }
  bake(g)
  return g
}
function avatar(scene, team) {
  const root = group(scene),
    body = group(root)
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
  for (const s of [-1, 1]) {
    ball(body, s * 0.274, 1.32, 0, 0.2, 0.19, 0.21, band)
    rod(body, [s * 0.27, 1.31, 0], [s * 0.29, 1.12, -0.05], 0.093, fabric)
    rod(body, [s * 0.29, 1.12, -0.05], [0.11 * s, 1.23, s === 1 ? -0.19 : -0.36], 0.073, armor)
  }
  const legs = [-1, 1].map((s) => {
    const hip = group(root, s * 0.127, 0.87, 0)
    const thigh = group(hip)
    box(thigh, 0, -0.21, 0, 0.198, 0.46, 0.2, fabric)
    const shin = group(thigh, 0, -0.42, 0)
    box(shin, 0, -0.12, -0.02, 0.18, 0.27, 0.18, armor)
    const foot = group(shin, 0, -0.36, 0)
    box(foot, 0, 0, -0.04, 0.19, 0.18, 0.28, boot)
    return { hip, thigh, shin, foot }
  })
  bake(body)
  const props = guns.map((_, i) => {
    const g = weapon(root, i)
    g.position.set(0.13, 1.28, -0.28)
    return g
  })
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
  return { root, legs, props, shade, stride: 0 }
}

export class ArenaView {
  constructor(canvas) {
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
    this.scene = new T.Scene()
    buildYard(this.scene)
    this.eye = new T.PerspectiveCamera(69, 1, 0.06, 235)
    this.eye.rotation.order = 'YXZ'
    this.handScene = new T.Scene()
    this.handEye = new T.PerspectiveCamera(54, 1, 0.018, 5)
    this.rig = group(this.handScene)
    this.weapons = guns.map((_, i) => weapon(this.rig, i, true))
    this.handScene.add(new T.HemisphereLight('#fff1d8', '#83918f', 2.1))
    const light = new T.DirectionalLight('#ffdeaf', 2.3)
    light.position.set(-2, 4, -4)
    this.handScene.add(light)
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
    this.kick = 0
    this.flinch = 0
    this.focus = 0
    this.bob = 0
    this.resize()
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
    const start = new T.Vector3(...e.origin)
    if (local) {
      this.kick = 1
      this.flash.rotation.z = Math.random() * Math.PI * 2
      this.rig.updateWorldMatrix(true, false)
      start
        .set(0, 0.022, e.gun ? -0.2 : -0.44)
        .applyMatrix4(this.rig.matrixWorld)
        .applyMatrix4(this.eye.matrixWorld)
    } else start.y -= 0.19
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
    const spark = group(this.scene, ...e.end)
    const sparkMaterial = additive(e.hit ? '#ffab78' : '#ffe0a2')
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
      sparkMaterial,
      start,
      delta,
      distance,
      age: 0,
      flight: Math.min(0.105, Math.max(0.032, distance / 330))
    })
  }
  draw({ match, id, me, yaw, pitch, time, dt, move, focus, now }) {
    const overview = !match || ['lobby', 'finished'].includes(match.phase)
    const subject =
      !overview &&
      (me?.hp ? me : match.players.find((p) => p.id !== id && p.team === me?.team && p.hp))
    const vision = subject && subject.id === id,
      inHand = vision && match.phase !== 'result'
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
      const dist = Math.hypot(p.x - pos.x, p.z - pos.z)
      pos.lerp(new T.Vector3(p.x, p.y, p.z), snap ? 1 : k)
      a.owner = p.id
      a.round = match.round
      a.root.rotation.y += angleDelta(a.root.rotation.y, p.yaw) * (snap ? 1 : k)
      a.stride += Math.min(0.4, dist) * k * 5.6
      const bend = Math.acos(a.root.scale.y)
      a.legs.forEach(({ hip, thigh, shin, foot }, i) => {
        hip.scale.y = 1 / a.root.scale.y
        hip.rotation.x = Math.sin(a.stride + i * Math.PI) * Math.min(0.55, dist * 1.8)
        thigh.rotation.x = foot.rotation.x = bend
        shin.rotation.x = -2 * bend
      })
      a.props.forEach((g, i) => (g.visible = i === p.gun))
      a.shade.position.set(pos.x, 0.012, pos.z)
    }
    this.flinch *= Math.exp(-dt * 13)
    this.kick *= Math.exp(-dt * 20)
    this.focus += (Number(!!(inHand && focus)) - this.focus) * k
    this.eye.fov = subject ? 73 - this.focus * 19 : 53
    this.eye.updateProjectionMatrix()
    if (subject) {
      this.bob += move && inHand ? dt * 10.5 : 0
      this.eye.position.set(
        subject.x,
        subject.y + eyeHeight(subject) + (vision && move ? Math.sin(this.bob * 2) * 0.016 : 0),
        subject.z
      )
      this.eye.rotation.set(
        vision ? pitch + this.flinch * 0.012 : subject.pitch,
        vision ? yaw : subject.yaw,
        vision ? this.flinch * 0.016 : 0,
        'YXZ'
      )
    } else {
      const pan = Math.sin(time * 0.055) * 2
      this.eye.position.set(15.8 + pan, 7.4, 18.8 - pan * 0.35)
      this.eye.lookAt(-2.5, 4.5, -7.2)
    }
    for (let i = this.traces.length - 1; i >= 0; i--) {
      const fx = this.traces[i],
        t = fx.age
      const front = Math.min(1, (t + 0.012) / fx.flight) * fx.distance
      const tail = Math.min(front, Math.max(0, t / fx.flight - 0.31) * fx.distance)
      fx.streak.position.copy(fx.start).addScaledVector(fx.delta, (front + tail) / 2)
      fx.streak.scale.y = Math.max(0.01, front - tail)
      fx.streak.visible = t < fx.flight
      fx.spark.visible = t >= fx.flight
      if (fx.spark.visible) {
        fx.sparkMaterial.opacity = Math.max(0, 1 - (t - fx.flight) / 0.15)
        for (const p of fx.spark.children) p.position.addScaledVector(p.userData.velocity, dt)
      }
      fx.age += dt
      if (t > fx.flight + 0.15) {
        this.scene.remove(fx.streak, fx.spark)
        fx.sparkMaterial.dispose()
        this.traces.splice(i, 1)
      }
    }
    this.gl.clear()
    this.gl.render(this.scene, this.eye)
    if (inHand) {
      const g = guns[me.gun],
        reload = me.reloadAt ? Math.max(0, Math.min(1, (me.reloadAt - now) / g.reload)) : 0
      const dip = Math.sin(Math.PI * reload),
        weight = 1 - this.focus
      this.rig.position.set(
        0.227 * weight * Math.min(1, this.handEye.aspect / 1.4),
        -0.2 + this.focus * (me.gun ? 0.108 : 0.082) - dip * 0.13,
        -0.57 + this.kick * 0.047
      )
      this.rig.position.x += (move ? Math.cos(this.bob) * 0.008 : 0) * weight
      this.rig.position.y += Math.sin(time * 1.6) * 0.0018
      this.rig.rotation.set(
        this.kick * 0.077 - dip * 0.45,
        0.13 * weight + dip * 0.35,
        -0.04 * weight - dip * 0.59
      )
      this.weapons.forEach((w, i) => (w.visible = me.gun === i))
      this.flash.visible = this.kick > 0.34
      this.flash.position.set(0, 0.022, me.gun ? -0.265 : -0.52)
      this.flash.scale.setScalar(this.kick * (me.gun ? 0.82 : 1))
      this.gl.clearDepth()
      this.gl.render(this.handScene, this.handEye)
    }
  }
}

export function drawPlan(canvas, match, me) {
  const c = canvas.getContext('2d'),
    w = canvas.width,
    h = canvas.height
  const scale = Math.min((w - 30) / (yard.x * 2), (h - 18) / (yard.z * 2))
  const X = (x) => w / 2 + x * scale,
    Z = (z) => h / 2 + z * scale
  c.clearRect(0, 0, w, h)
  c.strokeStyle = '#adc0b81b'
  c.lineWidth = 1
  for (let x = -yard.x; x <= yard.x; x += 3) {
    c.beginPath()
    c.moveTo(X(x), Z(-yard.z))
    c.lineTo(X(x), Z(yard.z))
    c.stroke()
  }
  for (let z = -yard.z; z <= yard.z; z += 3) {
    c.beginPath()
    c.moveTo(X(-yard.x), Z(z))
    c.lineTo(X(yard.x), Z(z))
    c.stroke()
  }
  c.strokeStyle = '#b6c4b999'
  c.strokeRect(X(-yard.x), Z(-yard.z), yard.x * 2 * scale, yard.z * 2 * scale)
  for (const b of covers) {
    c.fillStyle = b.paint === 'crate' || b.paint === 'barrier' ? '#929b83' : '#697c77'
    c.fillRect(X(b.x - b.w / 2), Z(b.z - b.d / 2), b.w * scale, b.d * scale)
  }
  const markers = match
    ? match.players.filter((p) => p.hp && p.team === me?.team)
    : spawnLanes.flatMap((x) => [
        { x, z: -(yard.z - 3.2), yaw: Math.PI, team: 1 },
        { x, z: yard.z - 3.2, yaw: 0, team: 0 }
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
