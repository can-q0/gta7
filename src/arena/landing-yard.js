import { harborSurface, harborSplashes } from './harbor-water.js'
import * as T from 'three'
import { bake, ball, box, cylinder, group, neon, rod, sign, solid } from '../geometry.js'
import { seeded } from '../random.js'
import {
  landing,
  tower,
  boatZ,
  boatState,
  boatThrottle,
  boatLane,
  seaTime,
  boatPose,
  surfaceOffset,
  landRects
} from '../../shared/breakwater.js'
import { container, coverPaint, crane, dockLighting } from './yard.js'
import { dispatchCabin, turbineHall } from './dockworks.js'
import { breakwaterPaving, dockGlass, marineTimber, weatheredPaint } from './quay-materials.js'
import { createCoastalRidge, createSeabirds } from './atmosphere.js'

const stone = solid('#a29d89'),
  iron = solid('#35474c'),
  yellow = solid('#d8ad55'),
  steel = solid('#889591', 'metal'),
  cream = solid('#e6dec6'),
  rust = solid('#b8583d'),
  teal = solid('#446e70')
const options = { brightness: 0.92 }

function boatMesh(scene) {
  const vessel = group(scene),
    shell = group(vessel),
    motors = []
  // Width and sheer narrow into the bow while the floor stays level for riders.
  const stations = [
    [-4.42, 0.3, 0.31],
    [-4, 1.1, 0.21],
    [-3.4, 1.62, 0.14],
    [-2.65, 2.04, 0.08],
    [-1.65, 2.16, 0.03],
    [2.95, 2.16, 0.03],
    [4.12, 2.11, 0.03]
  ]
  const deck = new T.Shape()
  stations.forEach(([z, w], i) => (i ? deck.lineTo(w, -z) : deck.moveTo(w, -z)))
  for (const [z, w] of [...stations].reverse()) deck.lineTo(-w, -z)
  const floor = new T.Mesh(new T.ShapeGeometry(deck), solid('#697773'))
  floor.rotation.x = -Math.PI / 2
  shell.add(floor)
  for (const side of [-1, 1]) {
    for (let i = 1; i < stations.length; i++) {
      const [za, wa, ya] = stations[i - 1],
        [zb, wb, yb] = stations[i]
      // Molded V-bottom, twin chines and an enamel stripe that sweeps up at the stem.
      for (const [low, high, wl, wh, finish] of [
        [-1.27, -0.87, 0.008, 0.62, iron],
        [-0.87, -0.66, 0.62, 0.87, teal],
        [-0.66, -0.59, 0.87, 0.905, cream],
        [-0.59, -0.38, 0.905, 0.955, solid('#d58242')],
        [-0.38, -0.32, 0.955, 0.967, cream],
        [-0.32, 0.03, 0.967, 1, solid('#294955')]
      ]) {
        const a = [side * wa * wl, low + ya, za],
          b = [side * wb * wl, low + yb, zb],
          c = [side * wa * wh, high + ya, za],
          d = [side * wb * wh, high + yb, zb]
        const positions = (side > 0 ? [a, c, b, b, c, d] : [a, b, c, b, d, c]).flat()
        const geo = new T.BufferGeometry()
        geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
        geo.setAttribute(
          'uv',
          new T.Float32BufferAttribute([0, 0, 0, 1, 1, 0, 1, 0, 0, 1, 1, 1], 2)
        )
        geo.computeVertexNormals()
        shell.add(new T.Mesh(geo, finish))
      }
      const a = [side * wa, ya, za],
        b = [side * wb, yb, zb]
      const collar = solid('#31454b'),
        tube = solid('#354851')
      rod(shell, a, b, 0.285, tube, 18)
      ball(shell, ...a, 0.566, 0.566, 0.566, tube)
      const end = b.map((v, j) => a[j] + (v - a[j]) * Math.min(0.21, 0.09 / (zb - za)))
      rod(shell, a, end, 0.294, collar, 18)
      rod(shell, [side * wa, ya + 0.12, za], [side * wb, yb + 0.12, zb], 0.052, rust, 10)
    }
    for (const z of [-1.45, 0.25, 1.95]) {
      rod(shell, [side * 2.12, 0.18, z], [side * 2.12, 0.32, z + 0.12], 0.043, steel, 8)
      rod(shell, [side * 2.12, 0.32, z + 0.12], [side * 2.12, 0.32, z + 0.52], 0.043, steel, 8)
      rod(shell, [side * 2.12, 0.32, z + 0.52], [side * 2.12, 0.18, z + 0.64], 0.043, steel, 8)
    }
    box(shell, side * 1.88, 0.2, 1.54, 0.38, 0.39, 2.04, teal)
    box(shell, side * 1.88, 0.43, 1.54, 0.39, 0.09, 2.06, cream)
    // Keep twin outboard motors unbaked on the vessel so they swivel smoothly with steering.
    const motor = group(vessel, side * 0.91, 0, 4.5)
    motors.push(motor)
    const profile = [
      [0.03, -0.14],
      [0.28, -0.11],
      [0.35, -0.04],
      [0.39, 0.1],
      [0.39, 0.46],
      [0.35, 0.59],
      [0.27, 0.66],
      [0.03, 0.69]
    ]
    const cowl = new T.Mesh(
      new T.LatheGeometry(
        profile.map(([r, y]) => new T.Vector2(r, y)),
        32
      ),
      solid('#223843', 'metal')
    )
    cowl.scale.z = 1.46
    cowl.rotation.x = -0.1
    motor.add(cowl)
    ball(motor, 0, 0.54, 0.04, 0.7, 0.21, 0.87, solid('#43626a', 'metal'))
    box(motor, 0, -0.37, -0.07, 0.31, 0.61, 0.43, iron)
    ball(motor, 0, -0.73, 0.08, 0.25, 0.23, 0.62, steel)
    cylinder(motor, 0, -0.73, 0.44, 0.16, 0.14, steel, 0.72, 12).rotation.x = Math.PI / 2
    box(motor, 0, -0.62, 0.07, 0.62, 0.045, 0.59, iron)
    for (let i = 0; i < 4; i++)
      box(motor, 0, 0.18 + i * 0.055, 0.55, 0.26, 0.028, 0.03, steel)
    sign(
      motor,
      '200',
      side * 0.395,
      0.24,
      0.035,
      0.35,
      0.16,
      '#f0c47e',
      (side * Math.PI) / 2,
      options
    )
    bake(motor, true)
    motor.traverse((o) => {
      if (!o.isMesh) return
      o.castShadow = o.receiveShadow = true
      if (['matte', 'metal'].includes(o.material.userData.batch)) o.material = weatheredPaint(o.material, true)
    })
    for (let i = 0; i < 3; i++) {
      const z = -0.82 + i * 1.22
      rod(shell, [side * 2.25, 0.28, z], [side * 2.36, 0.18, z + 0.37], 0.021, cream, 8)
      rod(shell, [side * 2.36, 0.18, z + 0.37], [side * 2.25, 0.28, z + 0.79], 0.021, cream, 8)
    }
    box(shell, side * 1.88, 0.61, 1.53, 0.12, 0.39, 2.04, teal)
    for (let i = 0; i < 4; i++)
      box(shell, side * 1.88, 0.487, 0.72 + i * 0.48, 0.34, 0.016, 0.026, teal)
  }
  rod(shell, [-0.3, 0.31, -4.42], [0.3, 0.31, -4.42], 0.2, iron, 12)
  rod(shell, [-0.3, 0.43, -4.42], [0.3, 0.43, -4.42], 0.052, rust, 10)
  // Low bow rails, a foredeck locker, and navigation lamps frame the landing.
  box(shell, 0, 0.047, -2.66, 1.35, 0.09, 1.05, iron)
  box(shell, 0, 0.098, -2.66, 1.27, 0.04, 0.97, solid('#84918a'))
  box(shell, 0, 0.122, -2.42, 0.22, 0.03, 0.046, steel)
  for (const side of [-1, 1]) {
    const rail = [
      [side * 1.98, 0.48, -2.43],
      [side * 1.52, 0.53, -3.38],
      [side * 0.92, 0.56, -4.02]
    ]
    for (const [i, point] of rail.entries()) {
      rod(shell, [point[0], 0.13, point[2]], point, 0.032, steel, 9)
      if (i) rod(shell, rail[i - 1], point, 0.035, steel, 10)
    }
    box(shell, side * 1.78, 0.19, -2.85, 0.2, 0.16, 0.28, iron)
    box(
      shell,
      side * 1.78,
      0.29,
      -2.85,
      0.17,
      0.07,
      0.22,
      neon(side < 0 ? '#f45d44' : '#6be7a5', 1.25)
    )
  }
  box(shell, 0, -0.35, 4.1, 4.1, 0.78, 0.12, cream)
  for (let i = -4; i <= 4; i++)
    box(shell, i * 0.37, 0.007, 0.14, 0.022, 0.011, 6.9, solid('#465753'))
  // Stern helm leaves the middle of the deck open for the whole squad.
  box(shell, 1.65, 0.42, 3.2, 0.68, 0.86, 0.68, cream)
  box(shell, 1.65, 0.93, 3.03, 0.61, 0.24, 0.09, teal).rotation.x = -0.27
  // Illuminated marine chartplotter MFD, binnacle compass & throttle lever
  box(shell, 1.61, 0.95, 3.12, 0.32, 0.18, 0.05, iron).rotation.x = -0.32
  box(shell, 1.61, 0.955, 3.148, 0.26, 0.13, 0.015, neon('#58d4be', 1.1)).rotation.x = -0.32
  ball(shell, 1.85, 0.94, 3.12, 0.11, 0.09, 0.11, iron)
  rod(shell, [1.96, 0.84, 3.3], [1.96, 1.0, 3.18], 0.016, steel, 8)
  ball(shell, 1.96, 1.01, 3.17, 0.055, 0.055, 0.055, rust)
  // Animated steering wheel & driver hands mounted directly on vessel so they rotate with steering.
  const wheelPivot = group(vessel, 1.65, 0.85, 3.46)
  wheelPivot.rotation.x = -0.41
  const wheelSpin = group(wheelPivot)
  const wheelRimMat = new T.MeshStandardMaterial({ color: '#283236', roughness: 0.48, metalness: 0.35 })
  const wheelHubMat = new T.MeshStandardMaterial({ color: '#8f9b98', roughness: 0.28, metalness: 0.82 })
  wheelSpin.add(new T.Mesh(new T.TorusGeometry(0.17, 0.028, 10, 24), wheelRimMat))
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3 + Math.PI / 2
    rod(wheelSpin, [0, 0, 0], [Math.cos(a) * 0.16, Math.sin(a) * 0.16, 0], 0.014, wheelHubMat, 8)
  }
  ball(wheelSpin, 0, 0, 0, 0.075, 0.075, 0.055, wheelHubMat)
  const wheelHands = group(wheelSpin)
  const glove = new T.MeshStandardMaterial({ color: '#2b2d2a', roughness: 0.78, metalness: 0.05 }),
    sleeve = new T.MeshStandardMaterial({ color: '#85583d', roughness: 0.86, metalness: 0.02 })
  for (const side of [-1, 1]) {
    ball(wheelHands, side * 0.165, 0.015, 0.01, 0.085, 0.085, 0.095, glove)
    rod(wheelHands, [side * 0.17, 0.01, 0.03], [side * 0.24, -0.11, 0.25], 0.046, sleeve, 10)
  }
  wheelHands.visible = false
  for (const side of [-1, 1]) box(shell, side * 1.58, 0.075, -2.5, 0.41, 0.13, 0.44, yellow)
  // Stern instrument arch, swept windscreen and twin vented motor cowls.
  for (const side of [-1, 1]) {
    rod(shell, [side * 1.91, 0.1, 3.9], [side * 1.73, 1.85, 3.64], 0.062, steel, 12)
    rod(shell, [side * 1.93, 0.1, 3.11], [side * 1.73, 1.85, 3.64], 0.047, steel, 12)

    for (let i = 0; i < 6; i++)
      box(shell, side * 2.19, 0.12, -1.38 + i * 0.74, 0.12, 0.25, 0.1, iron)
    sign(
      shell,
      'CALDER  •  R07',
      side * 2.167,
      -0.29,
      0.22,
      1.92,
      0.24,
      '#253d40',
      (side * Math.PI) / 2,
      options
    )
  }
  rod(shell, [-1.73, 1.85, 3.64], [1.73, 1.85, 3.64], 0.065, steel, 14)
  rod(shell, [-1.48, 1.85, 3.64], [-1.55, 2.68, 3.75], 0.019, iron, 8)
  cylinder(shell, 0, 1.98, 3.64, 0.17, 0.18, cream, 1, 12)
  // A molded hardtop shades the aft helm, leaving both aisles and the bow open.
  const roof = new T.Shape()
  roof.moveTo(-1.74, -0.64)
  roof.quadraticCurveTo(-1.96, -0.58, -1.94, -0.21)
  roof.lineTo(-1.64, 0.82)
  roof.quadraticCurveTo(0, 1.24, 1.64, 0.82)
  roof.lineTo(1.94, -0.21)
  roof.quadraticCurveTo(1.96, -0.58, 1.74, -0.64)
  roof.closePath()
  const hood = new T.Mesh(
    new T.ExtrudeGeometry(roof, {
      depth: 0.082,
      bevelEnabled: true,
      bevelThickness: 0.038,
      bevelSize: 0.045,
      bevelSegments: 3,
      steps: 1
    }),
    cream
  )
  hood.rotation.x = -Math.PI / 2
  hood.position.set(0, 1.92, 3.38)
  shell.add(hood)
  for (const side of [-1, 1]) {
    rod(shell, [side * 1.84, 0.37, 2.22], [side * 1.54, 1.94, 2.6], 0.045, steel, 12)
    box(shell, side * 0.89, 1.905, 3, 0.57, 0.04, 0.24, neon('#ffedc9', 1.15))
    const lifering = new T.Mesh(new T.TorusGeometry(0.238, 0.062, 12, 40), solid('#dc683c'))
    lifering.rotation.y = (side * Math.PI) / 2
    lifering.position.set(side * 1.99, 0.62, 1.83)
    shell.add(lifering)
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + 0.45
      ball(
        shell,
        side * 1.99,
        0.62 + 0.238 * Math.sin(a),
        1.83 + 0.238 * Math.cos(a),
        0.13,
        0.135,
        0.135,
        cream
      )
    }
    sign(
      shell,
      'R  /  07',
      side * 2.435,
      0.055,
      0.16,
      1.06,
      0.235,
      '#f0c47e',
      (side * Math.PI) / 2,
      options
    )
    rod(shell, [side * 0.45, 0.13, -3.12], [side * 0.31, 0.13, -3.74], 0.036, steel, 10)
  }
  // Coiled mooring line and a black rubber anchor roller on the foredeck.
  for (let i = 0; i < 4; i++) {
    const line = new T.Mesh(new T.TorusGeometry(0.23 + i * 0.035, 0.023, 7, 36), solid('#caa57d'))
    line.rotation.x = -Math.PI / 2
    line.position.set(0.59, 0.086, -2.98)
    shell.add(line)
  }
  box(shell, 0, 0.18, -3.87, 0.25, 0.16, 0.52, steel)
  cylinder(shell, 0, 0.29, -4.02, 0.16, 0.3, iron, 1, 16).rotation.z = Math.PI / 2
  // Hardtop marine radar radome, twin VHF whip antennas & stern anchor beacon
  cylinder(shell, 0, 2.13, 3.15, 0.64, 0.24, cream, 0.88, 18)
  cylinder(shell, 0, 2.02, 3.15, 0.22, 0.14, iron, 1, 12)
  rod(shell, [1.48, 1.98, 3.55], [1.56, 3.15, 3.72], 0.014, steel, 8)
  cylinder(shell, 0, 2.34, 3.64, 0.09, 0.12, neon('#ffe8b8', 1.7), 1, 10)
  const glass = dockGlass()
  box(shell, 1.65, 1.09, 2.94, 0.74, 0.39, 0.056, glass).rotation.x = -0.32
  for (let i = 0; i < 2; i++)
    cylinder(shell, 1.48 + i * 0.26, 0.86, 3.56, 0.14, 0.04, iron, 1, 12).rotation.x = Math.PI / 2
  bake(shell, true)
  shell.traverse((o) => {
    if (!o.isMesh) return
    o.castShadow = o.receiveShadow = true
    if (['matte', 'metal'].includes(o.material.userData.batch)) o.material = weatheredPaint(o.material, true)
  })
  return { root: vessel, motors, wheel: wheelSpin, hands: wheelHands }
}

// Port control: a solid service shaft, glazed lookout and an open roof deck.
function harborTower(parent) {
  const { x, z, w, d, h } = tower
  const g = group(parent, x, 0, z),
    enamel = solid('#426566'),
    trim = solid('#dca85a')
  const shaftH = h - 3
  const post = 0.24
  // Wall panels meet at the corner posts; no painted face shares the concrete plane.
  box(g, 0, shaftH / 2, 0, w - 2 * post, shaftH, d - 0.04, stone)
  const glazing = dockGlass()
  box(g, 0, h - 1.55, 0, w - 0.18, 2.86, d - 0.18, glazing)
  for (const side of [-1, 1]) {
    box(
      g,
      side * (w / 2 - post / 2 - 0.025),
      shaftH / 2,
      0,
      post - 0.05,
      shaftH,
      d - 2 * post,
      stone
    )
    for (const end of [-1, 1]) {
      box(
        g,
        (side * (w - post)) / 2,
        shaftH / 2,
        (end * (d - post)) / 2,
        post,
        shaftH,
        post,
        enamel
      )
      box(g, side * (w / 2 - 0.075), h - 1.55, end * (d / 2 - 0.075), 0.15, 2.86, 0.15, enamel)
    }
    for (let y = 1; y < shaftH; y += 2)
      box(g, 0, y, side * (d / 2 - 0.005), w - 2 * post, 0.06, 0.04, iron)
    for (let i = -2; i <= 2; i++)
      box(g, i * (w / 6), h - 1.55, side * (d / 2 - 0.055), 0.085, 2.86, 0.08, cream)
    for (const i of [-1, 1])
      box(g, side * (w / 2 - 0.055), h - 1.55, (i * d) / 6, 0.08, 2.86, 0.085, cream)
    for (const zz of [-1.65, 1.65]) {
      rod(g, [side * w * 0.47, h, zz], [side * w * 0.47, h + 0.82, zz], 0.049, steel)
    }
    rod(g, [side * w * 0.47, h + 0.82, -1.65], [side * w * 0.47, h + 0.82, 1.65], 0.052, steel)
  }
  box(g, 0, h - 3, 0, w + 0.13, 0.22, d + 0.13, trim)
  box(g, 0, h - 0.12, 0, w + 0.12, 0.24, d + 0.12, iron)
  const plateZ = d / 2 + 0.045
  box(g, 0, h - 3.65, plateZ, w - 0.74, 0.76, 0.07, enamel)
  sign(g, 'PORT CONTROL', 0, h - 3.65, plateZ + 0.045, w - 0.94, 0.54, '#f3e6c9', 0, options)
  sign(g, '07', 0, 8, d / 2 + 0.01, 1.72, 1.32, '#eee0c1', 0, {
    ...options,
    width: 240,
    height: 180
  })
  // Broad matte faces stay legible at oblique angles; the brackets sit behind the rails.
  const rail = new T.MeshStandardMaterial({ color: '#e5ac47', roughness: 0.55, metalness: 0.22 })
  const tread = new T.MeshStandardMaterial({ color: '#8f9a95', roughness: 0.48, metalness: 0.52 })
  const ladderZ = -d / 2 - 0.24
  for (const side of [-1, 1]) {
    const xx = side * 0.45
    box(g, xx, (h + 0.8) / 2, ladderZ, 0.12, h + 0.8, 0.1, rail)
    box(g, xx, h + 0.75, ladderZ + 0.26, 0.12, 0.1, 0.42, rail)
    for (let y = 0.55; y < h; y += 2.15) box(g, xx, y, ladderZ + 0.155, 0.09, 0.09, 0.21, tread)
  }
  sign(g, 'ROOF ACCESS', 1.46, 1.72, -d / 2 - 0.04, 1.65, 0.32, '#ffe0a4', Math.PI, options)
  for (let y = 0.26; y < h + 0.32; y += 0.34) box(g, 0, y, ladderZ, 0.78, 0.085, 0.13, tread)
  cylinder(g, w * 0.39, h + 0.29, -d * 0.35, 0.2, 0.59, iron, 1, 12)
  cylinder(g, w * 0.39, h + 0.68, -d * 0.35, 0.16, 0.2, neon('#ffa14a', 1.85), 1, 12)
  // Roof harbor radar pedestal
  cylinder(g, -w * 0.34, h + 0.45, -d * 0.32, 0.42, 0.9, steel, 0.8, 12)
  box(g, -w * 0.34, h + 0.95, -d * 0.32, 1.45, 0.16, 0.22, cream)
}
function lighthouse(p, x, z) {
  const l = group(p, x, 0, z)
  cylinder(l, 0, 0.3, 0, 7.3, 1.2, stone, 0.9, 18)
  for (let i = 0; i < 4; i++)
    cylinder(l, 0, 2.5 + i * 3.6, 0, 4.35 - i * 0.42, 3.64, i === 2 ? rust : cream, 0.91, 24)
  cylinder(l, 0, 15.4, 0, 4.6, 0.35, iron, 1, 24)
  cylinder(l, 0, 16.35, 0, 2.65, 1.68, dockGlass(), 1, 16)
  cylinder(l, 0, 16.35, 0, 1.25, 1.1, neon('#ffe6aa', 2.2), 1, 12)
  cylinder(l, 0, 17.68, 0, 3.56, 1.1, iron, 0.08, 16)
  for (let j = 0; j < 12; j++) {
    const a = (j * Math.PI) / 6,
      b = a + Math.PI / 6
    rod(
      l,
      [2.02 * Math.sin(a), 15.53, 2.02 * Math.cos(a)],
      [2.02 * Math.sin(a), 16.33, 2.02 * Math.cos(a)],
      0.045,
      iron
    )
    rod(
      l,
      [2.02 * Math.sin(a), 16.33, 2.02 * Math.cos(a)],
      [2.02 * Math.sin(b), 16.33, 2.02 * Math.cos(b)],
      0.042,
      iron
    )
  }
}

export function buildLanding(scene, gl) {
  const { sun, skyDome } = dockLighting(scene, 68, gl, 'breakwater')
  const p = group(scene)
  // A single connected corner quay open to the sea on both South and East sides.
  const quay = landRects[0]
  box(p, quay.x, -2, quay.z, quay.w, 3.98, quay.d, stone)
  const floor = box(
    scene,
    quay.x,
    -0.018,
    quay.z,
    quay.w,
    0.036,
    quay.d,
    breakwaterPaving(landing.covers, quay)
  )
  floor.receiveShadow = true
  const timber = marineTimber(),
    crateSkin = coverPaint(true),
    concreteSkin = coverPaint(false)
  // South quay fenders
  for (let x = 2 + landing.minX; x <= landing.eastShore - 2; x += 3.2) {
    const atPier = landing.piers.some((d) => Math.abs(d.x - x) < d.width / 2 + 0.6)
    if (atPier) continue
    box(p, x, -0.22, 10.02, 3.08, 0.32, 0.18, steel)
    box(p, x, -0.82, 10.18, 0.44, 1.26, 0.38, iron)
    for (const y of [-0.4, -1.13])
      cylinder(p, x, y, 10.39, 0.092, 0.045, steel, 1, 8).rotation.x = Math.PI / 2
  }
  // East quay fenders (open East waterfront)
  for (let z = landing.minZ + 2; z <= landing.shore - 2; z += 3.2) {
    const atEastPier = landing.eastPiers.some((d) => Math.abs(d.z - z) < d.width / 2 + 0.6)
    if (atEastPier) continue
    box(p, landing.eastShore + 0.02, -0.22, z, 0.18, 0.32, 3.08, steel)
    box(p, landing.eastShore + 0.18, -0.82, z, 0.38, 1.26, 0.44, iron)
    for (const y of [-0.4, -1.13])
      cylinder(p, landing.eastShore + 0.39, y, z, 0.092, 0.045, steel, 1, 8).rotation.z = Math.PI / 2
  }
  // East piers projecting into the East Bay (Pier 03)
  for (const [idx, dock] of landing.eastPiers.entries()) {
    const len = dock.tip - landing.eastShore,
      x = landing.eastShore + len / 2
    box(p, x, -0.23, dock.z, len, 0.44, dock.width, timber)
    box(p, dock.tip + 0.015, -0.33, dock.z, 0.12, 0.48, dock.width, iron)
    sign(
      p,
      '0' + (landing.piers.length + idx + 1),
      dock.tip + 0.083,
      -0.31,
      dock.z - dock.width * 0.31,
      0.76,
      0.36,
      '#fff0cc',
      Math.PI / 2,
      options
    )
    for (const side of [-1, 1]) {
      for (let xx = landing.eastShore + 1.1; xx < dock.tip; xx += 1.1)
        box(p, xx, 0.014, dock.z + side * (dock.width / 2 - 0.15), 0.74, 0.022, 0.13, yellow)
      box(p, x, -0.32, dock.z + side * (dock.width / 2 - 0.12), len, 0.48, 0.24, iron)
      for (let xx = landing.eastShore + 1; xx < dock.tip + 0.01; xx += 3.6) {
        cylinder(
          p,
          xx,
          -1.52,
          dock.z + side * (dock.width / 2 - 0.27),
          0.5,
          3.1,
          solid('#61584a'),
          1,
          14
        )
        box(p, xx, -0.42, dock.z + side * (dock.width / 2 - 0.2), 0.43, 0.83, 0.49, iron)
      }
    }
  }
  for (const dock of landing.piers) {
    const len = dock.tip - landing.shore,
      z = landing.shore + len / 2
    box(p, dock.x, -0.23, z, dock.width, 0.44, len, timber)
    const west = dock.x < 0
    box(p, dock.x, -0.33, dock.tip + 0.015, dock.width, 0.48, 0.12, iron)
    sign(
      p,
      west ? '01' : '02',
      dock.x + dock.width * 0.31,
      -0.31,
      dock.tip + 0.083,
      0.76,
      0.36,
      '#fff0cc',
      0,
      options
    )
    for (const side of [-1, 1]) {
      for (let zz = 11.1; zz < dock.tip; zz += 1.1)
        box(p, dock.x + side * (dock.width / 2 - 0.15), 0.014, zz, 0.13, 0.022, 0.74, yellow)
      box(p, dock.x + side * (dock.width / 2 - 0.12), -0.32, z, 0.24, 0.48, len, iron)
      for (let zz = 11; zz < dock.tip + 0.01; zz += 3.6) {
        cylinder(
          p,
          dock.x + side * (dock.width / 2 - 0.27),
          -1.52,
          zz,
          0.5,
          3.1,
          solid('#61584a'),
          1,
          14
        )
        box(p, dock.x + side * (dock.width / 2 - 0.2), -0.42, zz, 0.49, 0.83, 0.43, iron)
      }
    }
  }
  const markers = []
  for (const side of [-1, 1])
    for (let z = boatLane.bow + 2; z <= boatLane.stern; z += 4.5)
      markers.push({ x: boatLane.x + side * boatLane.halfWidth, z })
  const floatGeo = new T.SphereGeometry(0.19, 14, 12)
  const colors = [],
    orange = new T.Color('#dd713e'),
    stripe = new T.Color('#efe4bd')
  for (let i = 0; i < floatGeo.attributes.position.count; i++) {
    const y = floatGeo.attributes.position.getY(i)
    const color = y > 0.012 && y < 0.094 ? stripe : orange
    colors.push(color.r, color.g, color.b)
  }
  floatGeo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  const buoys = new T.InstancedMesh(
    floatGeo,
    new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.28,
      metalness: 0.14,
      envMapIntensity: 1.15
    }),
    markers.length
  )
  buoys.frustumCulled = false
  scene.add(buoys)
  const markerMatrix = new T.Matrix4()
  for (const l of landing.ladders) {
    if (l.face === 'east') {
      for (const side of [-1, 1]) {
        rod(
          p,
          [l.x + 0.15, -2.45, l.z + side * 0.48],
          [l.x + 0.15, 0.48, l.z + side * 0.48],
          0.067,
          yellow,
          10
        )
        rod(
          p,
          [l.x + 0.15, 0.48, l.z + side * 0.48],
          [l.x - 0.22, 0.48, l.z + side * 0.48],
          0.067,
          yellow,
          10
        )
        rod(
          p,
          [l.x - 0.22, 0.48, l.z + side * 0.48],
          [l.x - 0.22, 0, l.z + side * 0.48],
          0.067,
          yellow,
          10
        )
      }
      for (let y = -2.15; y < 0.25; y += 0.32)
        rod(p, [l.x + 0.16, y, l.z - 0.46], [l.x + 0.16, y, l.z + 0.46], 0.04, steel, 8)
      box(p, l.x - 0.49, 0.011, l.z, 0.18, 0.018, 1.38, yellow)
      continue
    }
    for (const side of [-1, 1]) {
      rod(
        p,
        [l.x + side * 0.48, -2.45, l.z + 0.15],
        [l.x + side * 0.48, 0.48, l.z + 0.15],
        0.067,
        yellow,
        10
      )
      rod(
        p,
        [l.x + side * 0.48, 0.48, l.z + 0.15],
        [l.x + side * 0.48, 0.48, l.z - 0.22],
        0.067,
        yellow,
        10
      )
      rod(
        p,
        [l.x + side * 0.48, 0.48, l.z - 0.22],
        [l.x + side * 0.48, 0, l.z - 0.22],
        0.067,
        yellow,
        10
      )
    }
    for (let y = -2.15; y < 0.25; y += 0.32)
      rod(p, [l.x - 0.46, y, l.z + 0.16], [l.x + 0.46, y, l.z + 0.16], 0.04, steel, 8)
    box(p, l.x, 0.011, l.z - 0.49, 1.38, 0.018, 0.18, yellow)
  }
  for (const b of landing.covers) {
    if (b === tower) harborTower(p)
    else if (b.landmark === 'dispatch') dispatchCabin(p, b)
    else if (['teal', 'oxide', 'bone'].includes(b.paint))
      container(p, b.x, 0, b.z, b.w, b.d, b.h, b.paint)
    else {
      const crate = b.paint === 'crate'
      box(p, b.x, b.h / 2, b.z, b.w, b.h, b.d, crate ? crateSkin : concreteSkin)
      for (const side of [-1, 1]) {
        box(
          p,
          b.x + side * b.w * 0.36,
          b.h / 2,
          b.z,
          0.105,
          b.h + 0.016,
          b.d + 0.032,
          crate ? iron : yellow
        )
        if (crate)
          rod(
            p,
            [b.x - b.w * 0.44, 0.13, b.z + side * b.d * 0.5],
            [b.x + b.w * 0.44, b.h - 0.13, b.z + side * b.d * 0.5],
            0.061,
            solid('#685b4d'),
            4
          )
      }
    }
  }
  // Closed West stone wall and yard lights (East side stays open to the sea)
  box(p, landing.minX - 0.24, 1.2, quay.z, 0.48, 2.4, quay.d, stone)
  for (const side of [-1, 1]) {
    for (let z = -50; z < 9; z += 4) box(p, side * 26, 0.014, z, 0.13, 0.02, 1.8, yellow)
  }
  for (let z = -42; z < 9; z += 17) {
    rod(p, [landing.minX - 0.5, 0, z], [landing.minX - 0.5, 9, z], 0.12, steel, 10)
    box(p, landing.minX - 0.5, 9, z, 2.8, 0.34, 0.67, iron)
    box(p, landing.minX - 0.5, 8.83, z, 2.55, 0.07, 0.57, neon('#ffe1b2', 1.3))
  }
  // Harbor boundary buoys marking the wide open South & East sea perimeter
  const seaBuoy = (x, z) => {
    cylinder(p, x, -1, z, 1.25, 1.1, rust, 0.63, 10)
    cylinder(p, x, -0.15, z, 0.16, 0.9, cream, 1, 8)
  }
  for (let z = 27; z <= landing.maxZ; z += 10) seaBuoy(landing.minX, z)
  for (let z = landing.minZ + 4; z <= landing.maxZ; z += 14) seaBuoy(landing.maxX, z)
  for (let x = landing.minX + 10; x < landing.maxX; x += 14) seaBuoy(x, landing.maxZ)
  for (let x = landing.eastShore + 6; x < landing.maxX; x += 12) seaBuoy(x, landing.minZ)
  box(p, 0, 1.8, landing.minZ - 0.3, quay.w + 1, 3.6, 0.64, stone)
  sign(p, 'BREAKWATER   /   NORTH GATE', 0, 2.3, landing.minZ + 0.06, 10, 0.82, '#38474a', 0, options)
  // Solid North industrial quay behind the North boundary (z < -65.65) supporting backdrop warehouses, containers & Turbine Hall
  box(p, 16, -2.0, -78.65, 162, 4.0, 26, stone)
  const hall = group(p, 61.2, 0, -47.0)
  hall.rotation.y = Math.PI / 2
  turbineHall(hall)
  crane(p, -51, -7, 1.15, -0.24)
  crane(p, -56, -52, 1.25, 0.34)
  box(p, -56, -1.39, -9.575, 18, 2.85, 112.15, stone)
  // Weathered coastal rip-rap boulders reinforcing the breakwater jetty
  const randRock = seeded(771)
  const boulderMat = solid('#6b6c63')
  for (let i = 0; i < 28; i++) {
    const rz = -22 + i * 2.55 + (randRock() - 0.5) * 1.1
    const rx = -46.8 + (randRock() - 0.5) * 2.4
    const s = 1.1 + randRock() * 1.4
    ball(p, rx, -1.15 + randRock() * 0.45, rz, s * 1.25, s * 0.78, s * 1.15, boulderMat)
  }
  lighthouse(p, -54, 37)
  // Sculpted distant coastal headlands & harbor islands framing the open bay
  createCoastalRidge(scene, {
    x: -168,
    z: 18,
    width: 310,
    depth: 76,
    height: 34,
    yaw: Math.PI / 2,
    seed: 511,
    rockColor: '#5c6b69',
    scrubColor: '#667568',
    peakColor: '#828e88'
  })
  createCoastalRidge(scene, {
    x: 24,
    z: -168,
    width: 340,
    depth: 80,
    height: 36,
    yaw: 0,
    seed: 823,
    rockColor: '#62706f',
    scrubColor: '#6c796e',
    peakColor: '#87918b'
  })
  createCoastalRidge(scene, {
    x: 215,
    z: -55,
    width: 240,
    depth: 65,
    height: 25,
    yaw: -Math.PI / 2 + 0.18,
    seed: 917,
    rockColor: '#697878',
    scrubColor: '#72807a',
    peakColor: '#8c9894'
  })
  for (let i = 0; i < 9; i++)
    for (let level = 0; level < 1 + (i % 3); level++)
      container(
        p,
        -48 + i * 11.3,
        level * 3.0,
        -73,
        10.9,
        3.5,
        3,
        ['bone', 'oxide', 'teal'][(i + level) % 3],
        true
      )
  for (const x of [-17, 16]) {
    box(p, x, 6, -81, 24, 12, 12, solid('#788b8a'))
    box(p, x, 12, -81, 25, 0.45, 13, iron)
    for (let dx = -10; dx <= 10; dx += 4) {
      box(p, x + dx, 8.4, -74.96, 3.54, 2.14, 0.14, iron)
      box(p, x + dx, 8.42, -74.86, 3.34, 1.84, 0.12, solid('#798f94'))
      box(p, x + dx, 8.42, -74.78, 0.085, 1.9, 0.1, cream)
      box(p, x + dx, 8.42, -74.76, 3.4, 0.085, 0.12, iron)
    }
    for (let dx = -9; dx <= 9; dx += 9) {
      box(p, x + dx, 13, -81, 4.7, 1.9, 7.6, teal)
      box(p, x + dx, 14, -81, 5.5, 0.28, 8.1, iron).rotation.z = 0.11
    }
  }
  bake(p, true)
  p.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = o.receiveShadow = true
      if (['matte', 'metal'].includes(o.material.userData.batch))
        o.material = weatheredPaint(o.material)
    }
  })
  const u = harborSurface(scene),
    splashes = harborSplashes(scene),
    boat = boatMesh(scene),
    updateBirds = createSeabirds(scene, { x: 8, y: 26, z: 22, radius: 46, count: 6 })
  boat.root.rotation.order = 'YXZ'
  const update = (s, now, time, overrideBoat = null) => {
    if (skyDome.material.uniforms?.uTime) skyDome.material.uniforms.uTime.value = time % 2400
    updateBirds(time)
    const t = s?.arrival != null ? seaTime(s, now) : time
    const b = overrideBoat || boatState(s, now),
      z = b.z,
      throttle = b.manual ? Math.min(1, Math.max(0, b.throttle || 0)) : boatThrottle(s, now)
    const yaw = b.yaw || 0
    u.clock.value = t
    u.center.value = z
    u.boatX.value = b.x
    u.boatCos.value = Math.cos(yaw)
    u.boatSin.value = Math.sin(yaw)
    u.throttle.value = throttle
    u.sailed.value = b.manual ? 24 : s?.arrival != null ? landing.launchZ - z : 0
    u.sinceDock.value = b.manual ? (throttle > 0.05 ? 0 : 4) : s?.arrival != null ? (now - s.arrival) / 1000 : 100
    const pose = boatPose(b, t, throttle)
    boat.root.position.set(b.x, landing.deckY + pose.heave, b.z)
    boat.root.rotation.set(pose.pitch, b.yaw || 0, pose.roll, 'YXZ')
    // Turn twin outboard motors & steering wheel according to the driver's steering.
    const steer = b.steer || 0
    for (const m of boat.motors) m.rotation.y = steer * 0.52
    boat.wheel.rotation.z = -steer * 1.35
    boat.hands.visible = !!(b.driver && !b.sinking)
    for (const [i, m] of markers.entries()) {
      markerMatrix.makeTranslation(
        m.x,
        landing.water + 0.045 + surfaceOffset(m.x, m.z, t, z, u.sinceDock.value, b.x, b.yaw || 0),
        m.z
      )
      buoys.setMatrixAt(i, markerMatrix)
    }
    buoys.instanceMatrix.needsUpdate = true
    splashes(s, now, t, z, u.sinceDock.value)
  }
  update.setQuality = (level) => {
    const shadowSize = level === 'low' ? 1024 : level === 'high' ? 2048 : 1536
    if (sun.shadow.mapSize.x !== shadowSize) {
      sun.shadow.mapSize.set(shadowSize, shadowSize)
      sun.shadow.map?.dispose()
      sun.shadow.map = null
    }
  }
  return update
}
