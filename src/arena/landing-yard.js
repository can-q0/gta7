import { harborSurface, harborSplashes } from './harbor-water.js'
import * as T from 'three'
import { bake, ball, box, cylinder, group, neon, rod, sign, solid } from '../geometry.js'
import { pierTimber, turnoutAsphalt } from '../surface-materials.js'
import {
  landing,
  boatZ,
  boatThrottle,
  boatLane,
  seaTime,
  boatPose,
  surfaceOffset,
  landRects
} from '../../shared/breakwater.js'
import { container, coverPaint, crane, dockLighting } from './yard.js'
import { dispatchCabin, turbineHall } from './dockworks.js'
import { weatheredPaint } from './quay-materials.js'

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
    shell = group(vessel)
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
      const positions = []
      for (const [low, high, wl, wh] of [
        [-1.2, -0.55, 0.42, 0.9],
        [-0.55, 0.03, 0.9, 1]
      ]) {
        const a = [side * wa * wl, low, za],
          b = [side * wb * wl, low, zb],
          c = [side * wa * wh, high, za],
          d = [side * wb * wh, high, zb]
        positions.push(...(side > 0 ? [a, c, b, b, c, d] : [a, b, c, b, d, c]).flat())
      }
      const geo = new T.BufferGeometry()
      geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
      geo.computeVertexNormals()
      geo.setAttribute(
        'uv',
        new T.Float32BufferAttribute(new Float32Array((positions.length / 3) * 2), 2)
      )
      shell.add(new T.Mesh(geo, cream))
      const a = [side * wa, ya, za],
        b = [side * wb, yb, zb]
      const collar = solid('#31454b'),
        tube = solid('#5d716f')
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
    box(shell, side * 0.91, -0.18, 4.3, 0.63, 0.86, 0.57, iron)
    box(shell, side * 0.91, 0.34, 4.47, 0.65, 0.52, 0.83, solid('#374449'))
    box(shell, side * 0.91, 0.56, 4.51, 0.58, 0.08, 0.61, rust)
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
  const wheel = new T.Mesh(new T.TorusGeometry(0.17, 0.028, 8, 18), iron)
  wheel.position.set(1.65, 0.85, 3.46)
  wheel.rotation.x = -0.41
  shell.add(wheel)
  for (const side of [-1, 1]) box(shell, side * 1.58, 0.075, -2.5, 0.41, 0.13, 0.44, yellow)
  // Stern instrument arch, swept windscreen and twin vented motor cowls.
  for (const side of [-1, 1]) {
    rod(shell, [side * 1.91, 0.1, 3.9], [side * 1.73, 1.85, 3.64], 0.062, steel, 12)
    rod(shell, [side * 1.93, 0.1, 3.11], [side * 1.73, 1.85, 3.64], 0.047, steel, 12)
    ball(shell, side * 0.91, 0.45, 4.47, 0.76, 0.68, 1.04, iron)
    for (let i = 0; i < 4; i++)
      box(shell, side * 0.91, 0.53, 4.91, 0.42, 0.028, 0.03, steel).position.y += i * 0.055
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
  const glass = solid('#78999e', 'metal')
  box(shell, 1.65, 1.09, 2.94, 0.74, 0.39, 0.056, glass).rotation.x = -0.32
  for (let i = 0; i < 2; i++)
    cylinder(shell, 1.48 + i * 0.26, 0.86, 3.56, 0.14, 0.04, iron, 1, 12).rotation.x = Math.PI / 2
  bake(shell, true)
  return vessel
}

function lighthouse(p, x, z) {
  const l = group(p, x, 0, z)
  cylinder(l, 0, 0.3, 0, 7.3, 1.2, stone, 0.9, 14)
  for (let i = 0; i < 4; i++)
    cylinder(l, 0, 2.5 + i * 3.6, 0, 4.35 - i * 0.42, 3.64, i === 2 ? rust : cream, 0.91, 24)
  cylinder(l, 0, 15.4, 0, 4.6, 0.35, iron, 1, 24)
  cylinder(l, 0, 16.35, 0, 2.65, 1.68, solid('#7ba7a7'), 1, 12)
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

export function buildLanding(scene) {
  dockLighting(scene, 65)
  scene.fog = new T.FogExp2('#b9c6c3', 0.0074)
  const p = group(scene)
  // A single connected quay and two projecting piers match the shared ground mask.
  const quay = landRects[0]
  box(p, 0, -2, quay.z, quay.w, 3.98, quay.d, stone)
  const floor = box(
    scene,
    0,
    -0.018,
    quay.z,
    quay.w,
    0.036,
    quay.d,
    turnoutAsphalt(new T.Vector2(-3, -7))
  )
  floor.receiveShadow = true
  const timber = pierTimber(),
    crateSkin = coverPaint(true),
    concreteSkin = coverPaint(false)
  for (let x = 2 - landing.x; x <= landing.x - 2; x += 3.2) {
    const atPier = landing.piers.some((d) => Math.abs(d.x - x) < d.width / 2 + 0.6)
    if (atPier) continue
    box(p, x, -0.22, 10.02, 3.08, 0.32, 0.18, steel)
    box(p, x, -0.82, 10.18, 0.44, 1.26, 0.38, iron)
    for (const y of [-0.4, -1.13])
      cylinder(p, x, y, 10.39, 0.092, 0.045, steel, 1, 8).rotation.x = Math.PI / 2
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
    new T.MeshPhongMaterial({ vertexColors: true }),
    markers.length
  )
  buoys.frustumCulled = false
  scene.add(buoys)
  const markerMatrix = new T.Matrix4()
  for (const l of landing.ladders) {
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
    if (b.landmark === 'dispatch') dispatchCabin(p, b)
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
  for (const side of [-1, 1]) {
    box(p, side * (landing.x + 0.24), 1.2, quay.z, 0.48, 2.4, quay.d, stone)
    for (let z = -50; z < 9; z += 4) box(p, side * 26, 0.014, z, 0.13, 0.02, 1.8, yellow)
    for (let z = -42; z < 9; z += 17) {
      rod(p, [side * (landing.x + 0.5), 0, z], [side * (landing.x + 0.5), 9, z], 0.12, steel, 10)
      box(p, side * (landing.x + 0.5), 9, z, 2.8, 0.34, 0.67, iron)
      box(p, side * (landing.x + 0.5), 8.83, z, 2.55, 0.07, 0.57, neon('#ffe1b2', 1.3))
    }
    for (let z = 27; z < landing.z; z += 7) {
      cylinder(p, side * landing.x, -1, z, 1.25, 1.1, rust, 0.63, 10)
      cylinder(p, side * landing.x, -0.15, z, 0.16, 0.9, cream, 1, 8)
    }
  }
  box(p, 0, 1.8, -landing.z - 0.3, quay.w + 1, 3.6, 0.64, stone)
  sign(p, 'BREAKWATER   /   NORTH GATE', 0, 2.3, -landing.z + 0.06, 10, 0.82, '#38474a', 0, options)
  const hall = group(p, 22, 0, -24)
  turbineHall(hall)
  crane(p, -51, -7, 1.15, -0.24)
  crane(p, 58, -53, 1.25, 0.34)
  box(p, -56, -1.39, 9, 18, 2.85, 75, stone)
  lighthouse(p, -54, 37)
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
    boat = boatMesh(scene)
  return (s, now, time) => {
    const t = s?.arrival != null ? seaTime(s, now) : time
    const z = boatZ(s, now),
      throttle = boatThrottle(s, now)
    u.clock.value = t
    u.center.value = z
    u.throttle.value = throttle
    u.sailed.value = s?.arrival != null ? 47.5 - z : 0
    u.sinceDock.value = s?.arrival != null ? (now - s.arrival) / 1000 : 100
    const pose = boatPose(z, t, throttle)
    boat.position.set(-8, landing.deckY + pose.heave, z)
    boat.rotation.set(pose.pitch, 0, pose.roll)
    for (const [i, m] of markers.entries()) {
      markerMatrix.makeTranslation(
        m.x,
        landing.water + 0.045 + surfaceOffset(m.x, m.z, t, z, u.sinceDock.value),
        m.z
      )
      buoys.setMatrixAt(i, markerMatrix)
    }
    buoys.instanceMatrix.needsUpdate = true
    splashes(s, now, t, z, u.sinceDock.value)
  }
}
