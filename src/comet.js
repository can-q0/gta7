import * as T from 'three'
import { axleOffset, halfTrack, tireRadius, CarDynamics } from './vehicle-physics.js'
import { drivingSurface, surfaceHeight, downtown } from './city-layout.js'
import {
  group,
  put,
  box,
  ball,
  cylinder,
  rod,
  solid,
  neon,
  sign,
  bake,
  blobTexture,
  unitPlane,
} from './geometry.js'

function reflections() {
  const faces = Array.from({ length: 6 }, (_, i) => {
    const c = document.createElement('canvas')
    c.width = c.height = 96
    const ctx = c.getContext('2d'),
      g = ctx.createLinearGradient(0, 0, 0, 96)
    g.addColorStop(0, i === 3 ? '#393044' : '#93adcf')
    g.addColorStop(0.42, '#e1c0c7')
    g.addColorStop(0.53, '#f9c4a7')
    g.addColorStop(0.57, '#534a66')
    g.addColorStop(1, '#211e33')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 96, 96)
    for (let k = 0; k < 12; k++) {
      const y = 32 + Math.sin(k * 3 + i) * 12
      ctx.fillStyle = k % 3 ? '#394359' : '#575269'
      ctx.fillRect(k * 9, y, 8, 59 - y)
    }
    ctx.fillStyle = i % 2 ? '#c5e5f6' : '#ffe1ba'
    ctx.fillRect(4, 22, 86, 2)
    return c
  })
  const texture = new T.CubeTexture(faces)
  texture.colorSpace = T.SRGBColorSpace
  texture.needsUpdate = true
  return texture
}
function sculpt(rings) {
  const positions = [],
    indices = [],
    count = rings[0].length
  for (const ring of rings) for (const point of ring) positions.push(...point)
  for (let j = 1; j < rings.length; j++)
    for (let i = 0; i < count; i++) {
      const a = (j - 1) * count + i,
        b = (j - 1) * count + ((i + 1) % count)
      indices.push(a, b, a + count, b, b + count, a + count)
    }
  for (let i = 1; i < count - 1; i++) {
    const last = (rings.length - 1) * count
    indices.push(0, i + 1, i, last, last + i, last + i + 1)
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  g.setIndex(indices)
  g.computeVertexNormals()
  g.setAttribute(
    'uv',
    new T.Float32BufferAttribute(new Float32Array((positions.length / 3) * 2), 2)
  )
  return g
}
function curve(p, points, r, mat) {
  const spline = new T.CatmullRomCurve3(points.map((v) => new T.Vector3(...v)))
  return put(
    p,
    new T.TubeGeometry(spline, Math.max(5, points.length * 3), r, 6, false),
    mat,
    0,
    0,
    0
  )
}
function wheel(parent, side, z) {
  const steer = group(parent, side * halfTrack, tireRadius, z),
    spin = group(steer)
  const rubber = solid('#22232a'),
    alloy = solid('#abb5c1', 'metal'),
    carbon = solid('#373743', 'metal')
  const axle = group(spin)
  axle.rotation.z = Math.PI / 2
  cylinder(axle, 0, 0, 0, 0.761, 0.24, rubber, 1, 32)
  cylinder(axle, 0, -side * 0.124, 0, 0.603, 0.022, alloy, 1, 32)
  cylinder(axle, 0, -side * 0.141, 0, 0.541, 0.028, carbon, 1, 32)
  for (let i = 0; i < 9; i++) {
    const a = (i * Math.PI * 2) / 9,
      start = [0, -side * 0.172, 0]
    for (const skew of [-0.12, 0.12])
      rod(
        axle,
        start,
        [Math.cos(a + skew) * 0.269, -side * 0.163, Math.sin(a + skew) * 0.269],
        0.013,
        alloy,
        5
      )
  }
  cylinder(axle, 0, -side * 0.178, 0, 0.13, 0.026, alloy, 1, 12)
  bake(spin)
  return { steer, spin, front: z > 0, x: side * halfTrack, z, height: 0 }
}
export function createComet(scene) {
  const root = group(scene, -5.16, 0.022, 1)
  root.rotation.y = Math.PI
  const body = group(root),
    envMap = reflections()
  const paint = new T.MeshPhysicalMaterial({
    color: '#e98039',
    metalness: 0.75,
    roughness: 0.24,
    clearcoat: 1,
    clearcoatRoughness: 0.13,
    envMap,
    envMapIntensity: 1.02,
  })
  const glass = new T.MeshPhysicalMaterial({
    color: '#273747',
    metalness: 0.66,
    roughness: 0.12,
    clearcoat: 1,
    envMap,
    envMapIntensity: 0.82,
  })
  const trim = solid('#343340', 'metal'),
    alloy = solid('#9a9eac', 'metal'),
    black = solid('#212431')
  const head = neon('#d4f6ff', 2.9),
    tail = new T.MeshBasicMaterial({ color: new T.Color('#ff385f').multiplyScalar(1.65) })
  const bodyProfile = [
    [-2.33, 0.81, 0.7],
    [-2.22, 1.02, 0.81],
    [-1.8, 1.085, 0.95],
    [-1.34, 1.105, 0.98],
    [-0.75, 0.995, 0.89],
    [0, 0.989, 0.84],
    [0.72, 1.035, 0.82],
    [1.37, 1.084, 0.88],
    [1.79, 1.055, 0.766],
    [2.18, 0.983, 0.64],
    [2.34, 0.854, 0.553],
  ]
  const sample = (z, i) => {
    const n = bodyProfile.findIndex((row) => row[0] >= z)
    if (n <= 0) return bodyProfile[n === 0 ? 0 : bodyProfile.length - 1][i]
    const a = bodyProfile[n - 1],
      b = bodyProfile[n]
    return a[i] + ((b[i] - a[i]) * (z - a[0])) / (b[0] - a[0])
  }
  const zs = [
    ...new Set([
      ...bodyProfile.map((r) => r[0]),
      ...[-1.39, 1.39].flatMap((center) =>
        [-0.44, -0.38, -0.29, -0.16, 0, 0.16, 0.29, 0.38, 0.44].map((n) => center + n)
      ),
    ]),
  ].sort((a, b) => a - b)
  const rings = zs.map((z) => {
    const w = sample(z, 1),
      h = sample(z, 2),
      gap = Math.min(Math.abs(z - 1.39), Math.abs(z + 1.39)),
      arch = gap < 0.446 ? 0.38 + Math.sqrt(0.446 ** 2 - gap ** 2) : 0.265
    const brow = Math.max(h, arch + 0.067)
    return [
      [-0.78 * w, 0.225, z],
      [0.78 * w, 0.225, z],
      [0.9 * w, arch, z],
      [w, arch + 0.025, z],
      [w * 1.012, brow - 0.06, z],
      [0.88 * w, brow, z],
      [0.64 * w, h + 0.012, z],
      [0, h + 0.041, z],
      [-0.64 * w, h + 0.012, z],
      [-0.88 * w, brow, z],
      [-w * 1.012, brow - 0.06, z],
      [-w, arch + 0.025, z],
      [-0.9 * w, arch, z],
    ]
  })
  put(body, sculpt(rings), paint, 0, 0, 0)
  const canopy = [
    [-1.48, 0.77, 0.86, 0.9],
    [-1.02, 0.83, 0.89, 1.21],
    [-0.64, 0.832, 0.89, 1.36],
    [-0.18, 0.842, 0.87, 1.395],
    [0.14, 0.817, 0.85, 1.35],
    [0.68, 0.825, 0.83, 1.1],
    [1.02, 0.79, 0.815, 0.86],
  ]
  put(
    body,
    sculpt(
      canopy.map(([z, w, b, h]) => [
        [-w, b, z],
        [w, b, z],
        [w * 0.96, b + (h - b) * 0.22, z],
        [w * 0.78, h - 0.028, z],
        [w * 0.48, h + 0.018, z],
        [0, h + 0.031, z],
        [-w * 0.48, h + 0.018, z],
        [-w * 0.78, h - 0.028, z],
        [-w * 0.96, b + (h - b) * 0.22, z],
      ])
    ),
    glass,
    0,
    0,
    0
  )
  const roofRows = [
    [-0.68, 0.49, 1.394],
    [-0.53, 0.565, 1.412],
    [-0.2, 0.574, 1.436],
    [0.025, 0.532, 1.413],
    [0.11, 0.477, 1.394],
  ]
  const roofVerts = [],
    roofIndices = []
  for (const [z, w, y] of roofRows) {
    for (const a of [-1, 0, 1]) roofVerts.push(a * w, y - 0.009 * a * a, z)
  }
  for (let i = 0; i < roofRows.length - 1; i++)
    for (let k = 0; k < 2; k++) {
      const n = i * 3 + k
      roofIndices.push(n, n + 3, n + 1, n + 1, n + 3, n + 4)
    }
  const roofGeo = new T.BufferGeometry()
  roofGeo.setAttribute('position', new T.Float32BufferAttribute(roofVerts, 3))
  roofGeo.setAttribute(
    'uv',
    new T.Float32BufferAttribute(new Float32Array((roofVerts.length / 3) * 2), 2)
  )
  roofGeo.setIndex(roofIndices)
  roofGeo.computeVertexNormals()
  put(body, roofGeo, paint, 0, 0, 0)
  for (const s of [-1, 1]) {
    curve(
      body,
      [
        [s * 0.76, 0.91, -1.44],
        [s * 0.67, 1.23, -0.98],
        [s * 0.621, 1.351, -0.65],
        [s * 0.59, 1.373, -0.14],
        [s * 0.62, 1.31, 0.21],
        [s * 0.79, 0.857, 0.99],
      ],
      0.023,
      paint
    )
    curve(
      body,
      [
        [s * 0.81, 0.898, -1.01],
        [s * 0.84, 0.881, -0.16],
        [s * 0.795, 0.853, 0.94],
      ],
      0.014,
      alloy
    )
    rod(body, [s * 0.823, 0.88, -0.5], [s * 0.648, 1.35, -0.52], 0.025, trim)
    curve(
      body,
      [
        [s * 1.0, 0.387, -0.85],
        [s * 1.046, 0.325, -0.38],
        [s * 1.05, 0.327, 0.72],
        [s * 1.007, 0.402, 0.9],
      ],
      0.04,
      trim
    )
    curve(
      body,
      [
        [s * 1.039, 0.79, -0.79],
        [s * 1.005, 0.75, -0.29],
        [s * 1.045, 0.78, 0.69],
      ],
      0.01,
      trim
    )
    box(body, s * 0.999, 0.765, -0.42, 0.038, 0.038, 0.225, alloy)
    rod(body, [s * 0.795, 0.929, 0.59], [s * 1.015, 0.985, 0.58], 0.029, trim)
    ball(body, s * 1.045, 1.005, 0.56, 0.225, 0.131, 0.281, paint)
    curve(
      body,
      [
        [s * 1.042, 0.706, -0.87],
        [s * 1.022, 0.699, -0.69],
        [s * 1.01, 0.65, -0.57],
      ],
      0.02,
      trim
    )
    for (let j = 0; j < 3; j++)
      curve(
        body,
        [
          [s * 1.04, 0.67 - j * 0.032, -0.85],
          [s * 1.018, 0.655 - j * 0.03, -0.687],
        ],
        0.013,
        black
      )
    curve(
      body,
      [
        [s * 0.26, 0.604, 2.318],
        [s * 0.67, 0.638, 2.248],
        [s * 0.947, 0.694, 2.085],
        [s * 0.991, 0.715, 1.93],
      ],
      0.028,
      head
    )
    curve(
      body,
      [
        [s * 0.48, 0.536, 2.326],
        [s * 0.78, 0.564, 2.265],
        [s * 0.92, 0.593, 2.18],
      ],
      0.012,
      head
    )
    curve(
      body,
      [
        [s * 0.32, 0.878, 1.008],
        [s * 0.46, 0.866, 1.41],
        [s * 0.63, 0.75, 1.94],
      ],
      0.012,
      alloy
    )
    curve(
      body,
      [
        [s * 0.26, 0.71, -2.343],
        [s * 0.76, 0.751, -2.317],
        [s * 0.965, 0.787, -2.201],
        [s * 1.031, 0.808, -2.081],
      ],
      0.029,
      tail
    )
    curve(
      body,
      [
        [s * 0.47, 0.648, -2.345],
        [s * 0.799, 0.686, -2.31],
        [s * 0.957, 0.749, -2.218],
      ],
      0.017,
      tail
    )
    for (const z of [-1.39, 1.39]) {
      const lip = []
      for (let i = 0; i <= 10; i++) {
        const a = (i * Math.PI) / 10,
          zz = z + 0.44 * Math.cos(a)
        lip.push([s * sample(zz, 1) * 1.006, 0.385 + 0.44 * Math.sin(a), zz])
      }
      curve(body, lip, 0.017, trim)
    }
    const exhaust = cylinder(body, s * 0.65, 0.358, -2.267, 0.17, 0.25, alloy, 1, 18)
    exhaust.rotation.x = Math.PI / 2
    const pipe = cylinder(body, s * 0.65, 0.358, -2.398, 0.123, 0.018, black, 1, 16)
    pipe.rotation.x = Math.PI / 2
    box(body, s * 0.64, 0.895, -2.0, 0.063, 0.17, 0.125, trim)
  }
  box(body, 0, 0.433, 2.312, 1.55, 0.145, 0.084, black)
  box(body, 0, 0.313, 2.295, 1.84, 0.051, 0.141, trim)
  for (let i = -2; i <= 2; i++) box(body, i * 0.24, 0.278, -2.23, 0.042, 0.145, 0.311, trim)
  box(body, 0, 0.935, -2.02, 1.96, 0.059, 0.29, trim)
  box(body, 0, 0.968, -2.01, 1.94, 0.018, 0.21, paint)
  for (let i = 0; i < 6; i++) {
    const z = -1.86 + i * 0.071
    box(body, 0, sample(z, 2) + 0.049, z, 1.12 - i * 0.045, 0.036, 0.034, black)
  }
  box(body, 0, 0.698, -2.344, 1.46, 0.048, 0.031, tail)
  box(body, 0, 0.491, -2.351, 0.55, 0.151, 0.032, solid('#d8cba6'))
  sign(body, 'VS  •  008', 0, 0.492, -2.373, 0.51, 0.112, '#322f40', Math.PI, { brightness: 1 })
  sign(body, 'C O M E T', 0, 0.603, -2.35, 0.55, 0.066, '#e2e4d8', Math.PI, { brightness: 1.25 })
  bake(body)
  const wheels = []
  for (const s of [-1, 1]) for (const z of [-axleOffset, axleOffset]) wheels.push(wheel(root, s, z))
  root.traverse((o) => {
    if (o.isMesh && !o.material.alphaTest) o.castShadow = o.receiveShadow = true
  })
  const shadow = put(
    root,
    unitPlane,
    new T.MeshBasicMaterial({
      map: blobTexture(),
      color: '#14141e',
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    }),
    0,
    0.016,
    0,
    3.33,
    6.0,
    1
  )
  shadow.rotation.x = -Math.PI / 2
  const motion = new CarDynamics()
  const pitch = { angle: 0, rate: 0 },
    roll = { angle: 0, rate: 0 }
  function spring(state, target, dt) {
    if (!dt) {
      state.angle = target
      state.rate = 0
      return target
    }
    // Closed-form damped suspension with a small rebound after releasing the brake.
    const error = state.angle - target,
      decay = Math.exp(-7.6 * dt),
      phase = 8.4 * dt
    const residual = (state.rate + 7.6 * error) / 8.4
    state.angle = target + decay * (error * Math.cos(phase) + residual * Math.sin(phase))
    state.rate =
      decay * (state.rate * Math.cos(phase) - (7.6 * residual + 8.4 * error) * Math.sin(phase))
    return state.angle
  }
  function animate(dt, braking = motion.braking, tracks = null, time = 0) {
    const p = root.position,
      yaw = root.rotation.y,
      c = Math.cos(yaw),
      s = Math.sin(yaw)
    const tangent = Math.tan(motion.steerAngle)
    let average = 0,
      slope = 0,
      bank = 0
    for (const [i, w] of wheels.entries()) {
      const x = p.x + w.x * c + w.z * s,
        z = p.z - w.x * s + w.z * c
      const surface = drivingSurface(x, z),
        height = surfaceHeight(surface, x, z)
      const rough =
        surface === 'sand'
          ? 0.019
          : surface === 'wetSand'
            ? 0.008
            : surface === 'ground'
              ? 0.014
              : 0.0017
      w.height = height + rough * Math.sin(x * 2.2 + z * 0.87) * Math.cos(z * 1.9 - x * 0.61)
      average += w.height * 0.25
      slope -= (w.height * Math.sign(w.z)) / (4 * axleOffset)
      bank += (w.height * Math.sign(w.x)) / (4 * halfTrack)
      if (w.front)
        w.steer.rotation.y = Math.atan2(2 * axleOffset * tangent, 2 * axleOffset - w.x * tangent)
      const wheelAngle = w.steer.rotation.y
      const rolling =
        (motion.speed - motion.yawRate * w.x) * Math.cos(wheelAngle) +
        (motion.vx * c - motion.vz * s + motion.yawRate * w.z) * Math.sin(wheelAngle)
      if (w.front || !motion.rearLocked) w.spin.rotation.x += (rolling * dt) / tireRadius
      if (tracks) {
        // Painted lines are raised geometry in the turnout and on Neon Mile.
        const markHeight =
          surface === 'turnout' || (surface === 'avenue' && downtown(x, z)) ? 0.034 : height
        tracks.contact(
          i,
          x,
          z,
          surface,
          markHeight,
          w.front ? motion.frontSlip : motion.rearSlip,
          time
        )
      }
    }
    p.y = average + 0.004
    for (const w of wheels) w.steer.position.y = tireRadius + w.height - average
    body.rotation.x = spring(
      pitch,
      T.MathUtils.clamp(slope - motion.longAccel * 0.0065, -0.15, 0.15),
      dt
    )
    body.rotation.z = spring(
      roll,
      T.MathUtils.clamp(bank + motion.sideAccel * 0.009, -0.14, 0.14),
      dt
    )
    tail.color.set('#ff385f').multiplyScalar(braking ? 4.8 : 1.42)
  }
  animate(0)
  return {
    root,
    motion,
    animate,
    get speed() {
      return motion.speed
    },
    get groundSpeed() {
      return Math.hypot(motion.vx, motion.vz)
    },
    set speed(value) {
      motion.speed = value
      motion.vx = value * Math.sin(root.rotation.y)
      motion.vz = value * Math.cos(root.rotation.y)
    },
    get steer() {
      return motion.steerAngle / 0.61
    },
    set steer(value) {
      motion.steerAngle = T.MathUtils.clamp(value, -1, 1) * 0.61
    },
    park() {
      motion.reset()
      animate(0)
    },
    applyDaylight(level) {
      paint.envMapIntensity = 0.33 + 0.71 * level
      glass.envMapIntensity = 0.26 + 0.6 * level
    },
  }
}
