import * as T from 'three'
import {
  group,
  put,
  solid,
  neon,
  textured,
  box,
  ball,
  cylinder,
  rod,
  panel,
  sign,
  bake,
  flare,
  point,
  reflectiveFloor,
  bounds,
} from './geometry.js'
import { windowsTexture, canvasSurface } from './art.js'
import { Crowd } from './actors.js'
import { seeded } from './random.js'

export const streetPlaces = [
  {
    id: 'club',
    name: 'Club Eclipse',
    category: 'Nightclub entrance',
    icon: 'door',
    color: '#ff82b4',
    x: -11.55,
    z: 4,
    arrival: [-10.25, 4, Math.PI / 2],
  },
  {
    id: 'car',
    name: 'Comet GT',
    category: 'Drive',
    icon: 'car',
    color: '#ffc274',
    x: -5.1,
    z: 1,
    arrival: [-6.85, 1, -Math.PI / 2],
  },
  {
    id: 'police',
    name: 'Police patrol',
    category: 'Officer Vega',
    icon: 'shield',
    color: '#8bb8ff',
    x: -8.73,
    z: 0,
    arrival: [-9.85, 0.95, -1.19],
  },
  {
    id: 'dispatch',
    name: 'Night dispatch',
    category: 'Courier work',
    icon: 'parcel',
    color: '#9cf5d1',
    x: 10.4,
    z: -7.5,
    arrival: [9.2, -7.5, -Math.PI / 2],
  },
]
const asphalt = solid('#4c4855'),
  iron = solid('#383845', 'metal'),
  metal = solid('#938c96', 'metal'),
  glass = solid('#354456', 'metal'),
  black = solid('#191e2a'),
  white = neon('#ffe8bc', 2.3)
function carHull(layers) {
  const p = [],
    ind = []
  for (const [z, half, bottom, top, upperHalf = half] of layers)
    p.push(-half, bottom, z, half, bottom, z, upperHalf, top, z, -upperHalf, top, z)
  for (let i = 0; i < layers.length - 1; i++)
    for (let k = 0; k < 4; k++) {
      const a = i * 4 + k,
        b = i * 4 + ((k + 1) % 4)
      ind.push(a, b, a + 4, b, b + 4, a + 4)
    }
  ind.push(0, 2, 1, 0, 3, 2)
  const e = (layers.length - 1) * 4
  ind.push(e, e + 1, e + 2, e, e + 2, e + 3)
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  g.setIndex(ind)
  g.computeVertexNormals()
  g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array((p.length / 3) * 2), 2))
  return g
}
function vehicle(scene, x, z, yaw, police = false) {
  const root = group(scene, x, 0.015, z)
  root.rotation.y = yaw
  const body = group(root)
  const paint = solid(police ? '#e0e2e1' : '#dc684b', 'metal'),
    roof = solid(police ? '#273248' : '#5b3640', 'metal')
  put(
    body,
    carHull([
      [-2.1, 0.76, 0.38, 0.79],
      [-1.72, 0.95, 0.31, 0.9],
      [0.76, 0.95, 0.29, 0.81],
      [1.86, 0.89, 0.32, 0.67],
      [2.09, 0.78, 0.39, 0.6],
    ]),
    paint,
    0,
    0,
    0
  )
  put(
    body,
    carHull([
      [-1.39, 0.81, 0.84, 0.86],
      [-0.83, 0.84, 0.84, 1.4, 0.66],
      [0.24, 0.83, 0.8, 1.42, 0.68],
      [0.96, 0.8, 0.76, 0.81],
    ]),
    glass,
    0,
    0,
    0
  )
  box(body, 0, 1.42, -0.29, 1.37, 0.058, 1.09, roof)
  for (const s of [-1, 1]) {
    rod(body, [s * 0.8, 0.86, -1.39], [s * 0.66, 1.4, -0.83], 0.04, paint)
    rod(body, [s * 0.81, 0.81, 0.93], [s * 0.67, 1.42, 0.23], 0.036, paint)
    rod(body, [s * 0.83, 0.84, -0.32], [s * 0.676, 1.41, -0.32], 0.036, roof)
    box(body, s * 0.95, 0.37, -0.04, 0.077, 0.135, 2.26, roof)
    box(body, s * 0.928, 0.771, -0.41, 0.041, 0.055, 0.22, metal)
    box(body, s * 0.93, 0.937, 0.55, 0.226, 0.123, 0.235, paint)
    box(body, s * 0.62, 0.622, 2.087, 0.37, 0.082, 0.034, white)
    box(body, s * 0.604, 0.743, -2.113, 0.44, 0.081, 0.035, neon('#ff345d', 2.5))
    for (const at of [-1.31, 1.3]) {
      const w = group(body, s * 0.898, 0.357, at)
      w.rotation.z = Math.PI / 2
      cylinder(w, 0, 0, 0, 0.708, 0.246, black, 1, 20)
      cylinder(w, 0, -s * 0.128, 0, 0.466, 0.018, metal, 1, 20)
      cylinder(w, 0, -s * 0.14, 0, 0.365, 0.025, iron, 1, 20)
      for (let k = 0; k < 5; k++) {
        const spoke = box(w, 0, -s * 0.155, 0, 0.061, 0.018, 0.421, metal)
        spoke.rotation.y = (k * Math.PI) / 5
      }
      cylinder(w, 0, -s * 0.17, 0, 0.108, 0.02, paint, 1, 12)
    }
    if (police) {
      box(body, s * 0.949, 0.66, -0.08, 0.021, 0.25, 2.54, solid('#293c61'))
      sign(body, 'POLICE', s * 0.971, 0.685, -0.05, 1.12, 0.233, '#fff6d6', (s * Math.PI) / 2, {
        italic: true,
        brightness: 0.93,
      })
    }
  }
  box(body, 0, 0.448, 2.085, 1.14, 0.13, 0.036, black)
  box(body, 0, 0.452, -2.112, 0.45, 0.103, 0.033, solid('#f7d295'))
  if (!police) {
    for (const s of [-1, 1]) box(body, s * 0.53, 0.918, -1.79, 0.082, 0.175, 0.106, roof)
    box(body, 0, 1.0, -1.83, 1.8, 0.083, 0.267, roof)
  }
  if (police) {
    box(body, 0, 1.511, -0.18, 1.09, 0.112, 0.25, black)
    for (const s of [-1, 1])
      box(
        body,
        s * 0.338,
        1.59,
        -0.18,
        0.395,
        0.095,
        0.235,
        neon(s < 0 ? '#ff3f65' : '#5399ff', 2.2)
      )
  }
  bake(body)
  return { root, x, z, yaw, speed: 0, steer: 0 }
}
function palm(p, x, z, seed) {
  const r = seeded(seed),
    g = group(p, x, 0.17, z),
    wood = solid('#7c6964'),
    leaf = solid('#34514d')
  const bend = (r() - 0.5) * 0.83
  for (let i = 0; i < 9; i++) {
    const f = i / 9,
      w = 0.22 - 0.075 * f
    rod(g, [bend * f * f, i * 0.62, 0], [bend * ((i + 1) / 9) ** 2, (i + 1) * 0.62, 0], w, wood, 9)
    cylinder(g, bend * f * f, i * 0.62 + 0.061, 0, w * 2.07, 0.11, solid('#554e4e'), 0.87, 9)
  }
  const points = [],
    indices = []
  for (let i = 0; i < 12; i++) {
    const a = i * 2.4 + r() * 0.26,
      len = 1.76 + r() * 1.04
    for (let j = 0; j < 9; j++) {
      const f = j / 9,
        dist = f * len,
        yy = 5.52 + Math.sin(f * Math.PI) * 0.72 - f * f * 0.68
      const center = [bend + Math.cos(a) * dist, yy, Math.sin(a) * dist]
      const nx = -Math.sin(a),
        nz = Math.cos(a),
        wide = 0.23 * (1 - f * 0.58)
      for (const s of [-1, 1]) {
        const idx = points.length / 3
        points.push(
          ...center,
          center[0] + Math.cos(a) * 0.31,
          yy + 0.002,
          center[2] + Math.sin(a) * 0.31,
          center[0] + Math.cos(a) * 0.39 + s * nx * wide,
          yy - 0.21,
          center[2] + Math.sin(a) * 0.39 + s * nz * wide
        )
        indices.push(idx, idx + 1, idx + 2, idx + 2, idx + 1, idx)
      }
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array((points.length / 3) * 2), 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  put(g, geo, leaf, 0, 0, 0)
}
export function createCity(art) {
  const scene = new T.Scene(),
    p = group(scene),
    r = seeded(71),
    colliders = bounds()
  scene.background = new T.Color('#242337')
  scene.fog = new T.FogExp2('#393048', 0.014)
  const sky = new T.Mesh(
    new T.SphereGeometry(128, 32, 20),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      vertexShader:
        'varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec3 v;void main(){vec3 dir=normalize(v);float h=max(.0,dir.y);vec3 col=mix(vec3(.103,.054,.108),vec3(.007,.012,.039),smoothstep(.0,.63,h));vec2 q=floor(dir.xz/(h+.30)*330.);float star=fract(sin(dot(q,vec2(84.1,132.2)))*24856.);col+=step(.9993,star)*smoothstep(.03,.27,h)*.64;float moon=distance(dir,normalize(vec3(.32,.39,-.91)));col+=vec3(.92,.81,.77)*(1.-smoothstep(.040,.043,moon)) + vec3(.15,.085,.08)*exp(-moon*19.);gl_FragColor=vec4(col,1.);}`,
    })
  )
  scene.add(sky)
  const floor = reflectiveFloor(scene, 72, 132, true)
  for (const s of [-1, 1]) {
    box(p, s * 10.04, 0.064, 0, 6.65, 0.128, 100, asphalt)
    box(p, s * 6.74, 0.096, 0, 0.147, 0.18, 100, solid('#8b8391'))
    for (let i = -24; i <= 24; i++) box(p, s * 10.1, 0.134, i * 2.06, 6.47, 0.012, 0.016, iron)
    for (let j = -9; j <= 9; j++)
      box(p, s * 3.35, 0.012, j * 5.1, 0.088, 0.018, 2.3, solid('#aaa8ae'))
    box(p, s * 0.11, 0.016, 0, 0.083, 0.02, 96, solid('#b59b73'))
    for (let i = -3; i <= 3; i++) {
      const z = i * 13.1 + (s < 0 ? 0 : 4)
      const lamp = group(p, s * 7.56, 0.13, z)
      cylinder(lamp, 0, 2.67, 0, 0.142, 5.35, iron, 0.7)
      cylinder(lamp, 0, 0.22, 0, 0.313, 0.44, metal, 0.91)
      rod(lamp, [0, 5.24, 0], [-s * 1.17, 5.62, 0], 0.053, iron)
      box(lamp, -s * 1.29, 5.6, 0, 0.76, 0.12, 0.38, iron)
      box(lamp, -s * 1.29, 5.524, 0, 0.62, 0.025, 0.31, white)
      flare(scene, s * 7.56 - s * 1.29, 5.67, z, '#ffca98', 2.03, 0.52)
      if (i % 2) palm(p, s * 8.22, z + 3.76, 300 + i + s)
    }
  }
  for (const z of [-23, 24])
    for (let k = 0; k < 11; k++)
      box(p, -5.65 + k * 1.13, 0.025, z, 0.56, 0.014, 2.43, solid('#c6b8ba'))
  const skins = Array.from({ length: 6 }, (_, i) =>
    textured(
      windowsTexture(17 + i * 14, ['#a393b0', '#bf8b85', '#a7aec2'][i % 3], 0.25 + i * 0.055),
      0.77
    )
  )
  function building(x, z, w, h, d, i) {
    box(p, x, h / 2, z, w, h, d, skins[i % 6])
    box(p, x, h + 0.13, z, w + 0.24, 0.26, d + 0.24, iron)
    for (let k = 5; k < h; k += 5) box(p, x, k, z, w + 0.11, 0.13, d + 0.11, iron)
  }
  for (const s of [-1, 1])
    for (let i = -4; i <= 4; i++) {
      const z = i * 10.7
      building(s * (17.8 + r() * 0.5), z, 10, 7 + r() * 10, 10.5, i + 5 + (s === 1 ? 1 : 0))
      building(s * (29 + r() * 7), z, 9 + r() * 6, 16 + r() * 23, 9.9, i + 5)
    }
  for (const s of [-1, 1])
    for (let i = -5; i <= 5; i++)
      building(i * 8.55, s * (53 + r() * 8), 7.9, 11 + r() * 25, 8.8, i + 6)
  for (const s of [-1, 1]) {
    for (const [i, words, tint] of [
      [-3, 'SATELLITE RECORDS', '#c1adff'],
      [-2, 'NOVA   MOTEL', '#ff91a5'],
      [-1, 'NIGHT DISPATCH', '#a4ffcc'],
      [0, 'GOLDEN   HOUR', '#ffc18f'],
      [1, 'ARCADE  82', '#8bdbff'],
      [2, 'MILE  DINER', '#ffa3bb'],
      [3, 'LATE  EDITION', '#ffd5a5'],
    ]) {
      if (s < 0 && (i === 0 || i === 1)) continue
      const g = group(p, s * 12.83, 0.13, i * 10.7)
      g.rotation.y = (-s * Math.PI) / 2
      const shop =
        s > 0
          ? words
          : {
              '-3': 'LOW TIDE BOOKS',
              '-2': 'ASTER CINEMA',
              '-1': 'ORBIT SOUND',
              2: 'SEVEN PALMS',
              3: 'EAST END CAFÉ',
            }[i] || 'OPEN LATE'
      const display = textured(
        canvasSurface(192, 144, (c, w, h) => {
          const light = c.createLinearGradient(0, 0, w, h)
          light.addColorStop(0, i % 2 ? '#5f4655' : '#40505b')
          light.addColorStop(0.4, i % 2 ? '#826964' : '#607376')
          light.addColorStop(1, '#2e2e3c')
          c.fillStyle = light
          c.fillRect(0, 0, w, h)
          for (let j = 0; j < 3; j++) {
            const y = 54 + j * 33
            c.fillStyle = '#292734'
            c.fillRect(7, y, 177, 4)
            for (let k = 0; k < 12; k++) {
              const hh = 8 + r() * 15
              c.fillStyle = ['#ac927f', '#bf9a9a', '#8a919b', '#565168'][Math.floor(r() * 4)]
              c.fillRect(8 + k * 14, y - hh, 6 + r() * 6, hh)
            }
          }
          c.fillStyle = '#11132654'
          c.fillRect(0, 0, w, h)
          c.fillStyle = '#e0bcc313'
          c.beginPath()
          c.moveTo(0, 0)
          c.lineTo(70, 0)
          c.lineTo(155, h)
          c.lineTo(105, h)
          c.fill()
        }),
        0.78
      )
      box(g, 0, 2.05, 0, 9.7, 4.1, 0.57, solid('#494253'))
      for (const k of [-1, 0, 1]) {
        box(g, k * 2.76, 1.54, 0.317, 2.51, 2.55, 0.1, glass)
        panel(g, k * 2.76, 1.54, 0.372, 2.4, 2.46, display)
        box(g, k * 2.76, 2.77, 0.389, 2.46, 0.055, 0.03, neon(tint, 1.18))
      }
      for (let k = -6; k <= 6; k++) box(g, k * 0.659, 1.53, 0.386, 0.041, 2.52, 0.019, metal)
      sign(g, shop, 0, 3.45, 0.34, 8.48, 0.74, tint, 0, { italic: true })
      box(g, 0, 3.986, 0.68, 9.72, 0.13, 1.35, iron)
    }
  }
  const club = group(p, -12.83, 0.13, 4)
  club.rotation.y = Math.PI / 2
  box(club, 0, 3.2, -0.02, 12.83, 6.4, 0.66, solid('#413147'))
  for (const s of [-1, 1]) {
    box(club, s * 3.93, 2.75, 0.38, 3.9, 4.45, 0.19, black)
    panel(club, s * 3.91, 2.91, 0.49, 3.54, 2.21, textured(art, 1.2))
    for (let i = 0; i < 4; i++)
      box(
        club,
        s * (5.91 + i * 0.14),
        3.32,
        0.43,
        0.049,
        5.78,
        0.04,
        neon(i % 2 ? '#ff8d65' : '#f951ae', 2.3)
      )
    box(club, s * 0.74, 1.36, 0.39, 1.39, 2.72, 0.11, glass)
    box(club, s * 0.152, 1.3, 0.49, 0.053, 0.52, 0.07, metal)
    for (let i = 0; i < 4; i++) {
      cylinder(club, s * 1.65, 0.55, 1.05 + i * 0.75, 0.079, 1.06, metal)
      ball(club, s * 1.65, 1.12, 1.05 + i * 0.75, 0.144, 0.144, 0.144, metal)
      if (i < 3)
        rod(
          club,
          [s * 1.65, 0.99, 1.05 + i * 0.75],
          [s * 1.65, 0.99, 1.8 + i * 0.75],
          0.046,
          solid('#a24762')
        )
    }
  }
  box(club, 0, 3.24, 0.86, 5.14, 0.28, 2.09, iron)
  box(club, 0, 3.22, 1.92, 5.17, 0.064, 0.038, neon('#ff4798', 2.7))
  sign(club, 'E C L I P S E', 0, 5.08, 0.38, 10.13, 1.51, '#ffb9a4', 0, {
    italic: true,
    brightness: 2.25,
  })
  sign(club, 'C L U B', 0, 6.04, 0.39, 2.76, 0.4, '#f991a1')
  // Ticket kiosk gives the player a renewable source of play money.
  const kiosk = group(p, 10.74, 0.13, -7.46)
  kiosk.rotation.y = -Math.PI / 2
  box(kiosk, 0, 0.9, 0, 1.0, 1.8, 0.55, iron)
  box(kiosk, 0, 1.43, 0.287, 0.78, 0.56, 0.041, neon('#48736d', 1.2))
  sign(kiosk, 'DISPATCH', 0, 1.45, 0.323, 0.75, 0.22, '#c7ffe8')
  for (const x of [-1, 1]) box(kiosk, x * 0.46, 0.93, 0.28, 0.029, 1.66, 0.03, neon('#91ffca', 1.8))
  colliders.add(10.74, -7.46, 0.7, 1.1)
  for (const [x, z] of [
    [8.55, 13],
    [-8.55, -18],
    [8.62, -31],
  ]) {
    const g = group(p, x, 0.13, z)
    g.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2
    for (const k of [-1, 1]) box(g, k * 0.76, 0.25, 0, 0.09, 0.5, 0.42, iron)
    for (let j = 0; j < 3; j++)
      box(g, 0, 0.49, -0.19 + j * 0.18, 1.94, 0.092, 0.16, solid('#886b67'))
    box(g, 0, 0.77, -0.23, 1.94, 0.43, 0.071, solid('#886b67'))
    colliders.add(x, z, 0.62, 2.0)
  }
  for (const z of [-43, 43]) {
    for (const x of [-4.65, 0, 4.65]) {
      box(p, x, 0.43, z, 3.85, 0.85, 0.69, asphalt)
      for (const s of [-1, 1])
        box(
          p,
          x + s * 1.27,
          0.61,
          z - Math.sign(z) * 0.351,
          0.58,
          0.16,
          0.02,
          neon('#ffab67', 1.08)
        )
    }
    sign(p, 'ROADWORKS', 0, 1.32, z, 2.0, 0.42, '#ffca89', z > 0 ? Math.PI : 0, {
      bg: '#302936',
      brightness: 1.15,
    })
  }
  bake(p)
  const car = vehicle(scene, -5.16, 1, Math.PI, false),
    copCar = vehicle(scene, 2.6, 16, Math.PI, true)
  const red = flare(copCar.root, -0.34, 1.63, -0.18, '#ff3159', 1.41, 0.66),
    blue = flare(copCar.root, 0.34, 1.63, -0.18, '#477aff', 1.43, 0.66)
  scene.add(new T.HemisphereLight('#ccd3f1', '#9b7195', 1.55))
  const sun = new T.DirectionalLight('#ffb6a0', 1.54)
  sun.position.set(-12, 17, 4)
  scene.add(sun)
  point(scene, '#ff4797', 192, 31, -12, 4, 4)
  point(scene, '#61d5ff', 106, 30, 8, 5, -1)
  const people = new Crowd(scene),
    hero = people.add({
      id: 99,
      role: 'player',
      name: 'Player',
      x: -9.7,
      y: 0.13,
      z: 4,
      turn: 1.51,
    })
  const walkers = []
  for (const [i, x, z] of [
    [0, -8.4, -7],
    [1, 9.15, 4],
    [2, -9.56, 13],
    [3, 9.7, -21],
    [4, -8.72, 27],
    [5, 10.65, 21],
    [6, -10.51, -27],
  ]) {
    const a = people.add({
      id: i + 14,
      x,
      y: 0.13,
      z,
      turn: i % 2 ? 0 : Math.PI,
      name: ['Inez', 'Kit', 'Jae', 'Luz', 'Enzo', 'Mar', 'Remy'][i],
      anim: 'walk',
    })
    walkers.push({ a, dir: i % 2 ? 1 : -1, pace: 0.47 + r() * 0.32 })
  }
  const police = people.add({
    id: 72,
    x: -8.68,
    y: 0.13,
    z: 0.3,
    turn: -0.61,
    role: 'police',
    name: 'Officer Vega',
    anim: 'walk',
  })
  const second = people.add({
    id: 75,
    x: 8.81,
    y: 0.13,
    z: 13.6,
    turn: Math.PI,
    role: 'police',
    name: 'Officer Lane',
    anim: 'idle',
  })
  people.prepare()
  return {
    scene,
    people,
    hero,
    police,
    second,
    walkers,
    colliders,
    car,
    copCar,
    floor,
    places: streetPlaces,
    limits: [-12.03, 12.03, -41.85, 41.85],
    tick(t, dt) {
      red.material.opacity = Math.sin(t * 6.9) > 0.3 ? 0.81 : 0.13
      blue.material.opacity = Math.sin(t * 6.9) < -0.3 ? 0.83 : 0.13
      const theta = t * 0.075 + 1.4
      copCar.root.position.set(2.75 * Math.sin(theta), 0.014, 29.6 * Math.cos(theta))
      copCar.root.rotation.y = Math.atan2(2.75 * Math.cos(theta), -29.6 * Math.sin(theta))
      for (const w of walkers) {
        if (w.a.anim === 'talk') continue
        let z = w.a.root.position.z + w.dir * w.pace * dt
        if (Math.abs(z) > 35.5) {
          w.dir *= -1
          z = Math.sign(z) * 35.45
        }
        w.a.root.position.z = z
        w.a.root.rotation.y = w.dir > 0 ? 0 : Math.PI
        w.a.speed = w.pace
      }
    },
  }
}
