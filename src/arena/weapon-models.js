import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { bake, ball, group, rod } from '../geometry.js'
import { weaponFinishes } from './weapon-finishes.js'

const prototypes = new Map()
export const weaponPose = [
  { muzzle: [0, 0.019, -0.526], sight: 0.116, carry: [0.217, -0.169, -0.579] },
  { muzzle: [0, 0.033, -0.186], sight: 0.073, carry: [0.164, -0.129, -0.52] },
  { muzzle: [0, 0.02, -0.34], sight: 0.087, carry: [0.19, -0.15, -0.55] },
  { muzzle: [0, 0.019, -0.68], sight: 0.116, carry: [0.22, -0.168, -0.6] },
  { muzzle: [0, 0.02, -0.405], sight: 0.087, carry: [0.198, -0.146, -0.55] },
  { muzzle: [0, 0.019, -0.595], sight: 0.116, carry: [0.224, -0.174, -0.58] },
  { muzzle: [0, 0.019, -0.526], sight: 0.073, carry: [0.207, -0.153, -0.56] },
  { muzzle: [0, 0.025, -0.66], sight: 0.121, carry: [0.213, -0.155, -0.57] },
  { muzzle: [0, 0.025, -0.79], sight: 0.135, carry: [0.225, -0.174, -0.58] }
]

function mesh(parent, geometry, finish, x = 0, y = 0, z = 0) {
  const part = new T.Mesh(geometry, finish)
  part.position.set(x, y, z)
  parent.add(part)
  return part
}

function pad(parent, x, y, z, w, h, d, finish, radius = 0.002) {
  return mesh(parent, new RoundedBoxGeometry(w, h, d, 1, radius), finish, x, y, z)
}

// Cross sections round the cheek of the stock, the fore-end and the forged upper.
// Each row is the longitudinal position, centre height and the two silhouette radii.
function shell(parent, sections, finish, exponent = 0.62) {
  const vertices = [],
    indices = [],
    segments = 24
  const curve = (v) => Math.sign(v) * Math.pow(Math.abs(v), exponent)
  for (const [z, y, rx, ry] of sections) {
    for (let n = 0; n < segments; n++) {
      const t = (n * Math.PI * 2) / segments
      vertices.push(rx * curve(Math.cos(t)), y + ry * curve(Math.sin(t)), z)
    }
  }
  for (let ring = 1; ring < sections.length; ring++)
    for (let n = 0; n < segments; n++) {
      const a = (ring - 1) * segments + n,
        b = (ring - 1) * segments + ((n + 1) % segments)
      indices.push(a, b, a + segments, b, b + segments, a + segments)
    }
  for (let n = 1; n < segments - 1; n++) {
    const last = (sections.length - 1) * segments
    indices.push(0, n + 1, n, last, last + n, last + n + 1)
  }
  const geom = new T.BufferGeometry()
  geom.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geom.setAttribute(
    'uv',
    new T.Float32BufferAttribute(new Float32Array((vertices.length / 3) * 2), 2)
  )
  geom.setIndex(indices)
  geom.computeVertexNormals()
  return mesh(parent, geom, finish)
}

// Flat side castings can have genuine openings, visible against the yard.
function profile(parent, outline, width, finish, bevel = 0.002, cutouts = []) {
  function trace(path, points) {
    path.moveTo(...points[0])
    for (const pt of points.slice(1)) path.lineTo(...pt)
    path.closePath()
    return path
  }
  const shape = trace(new T.Shape(), outline)
  shape.holes = cutouts.map((points) => trace(new T.Path(), points))
  const geom = new T.ExtrudeGeometry(shape, {
    depth: width,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 8
  })
  geom.translate(0, 0, -width / 2)
  geom.rotateY(-Math.PI / 2)
  return mesh(parent, geom, finish)
}

// Turned exterior contours, including open rims and the inside of the sight hood.
function turned(parent, y, contour, finish) {
  const geom = new T.LatheGeometry(
    contour.map(([z, r]) => new T.Vector2(r, z)),
    32
  )
  geom.rotateX(Math.PI / 2)
  return mesh(parent, geom, finish, 0, y, 0)
}

function badges(parent, x, y, z, lines) {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 144
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#c1bfb1'
  ctx.font = 'bold 40px monospace'
  ctx.fillText(lines[0], 12, 55)
  ctx.font = '30px monospace'
  ctx.fillText(lines[1], 12, 109)
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  const ink = new T.MeshBasicMaterial({
    map,
    transparent: true,
    opacity: 0.63,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1
  })
  const plate = mesh(parent, new T.PlaneGeometry(0.073, 0.021), ink, x, y, z)
  plate.rotation.y = -Math.PI / 2
}

function fastener(parent, x, y, z, m) {
  rod(parent, [x - 0.001, y, z], [x + 0.001, y, z], 0.004, m.edge, 12)
  const slot = pad(parent, x + Math.sign(x) * 0.0013, y, z, 0.001, 0.001, 0.005, m.recess, 0.00025)
  slot.rotation.x = 0.64
}

function carbine(g, m, label = 'VC   /   0241', optical = true) {
  // Walnut furniture has a continuous comb and heel, with a narrow wrist.
  shell(
    g,
    [
      [0.071, -0.014, 0.027, 0.027],
      [0.085, -0.019, 0.031, 0.031],
      [0.14, -0.031, 0.024, 0.035],
      [0.198, -0.036, 0.027, 0.041],
      [0.245, -0.035, 0.033, 0.052],
      [0.33, -0.041, 0.036, 0.067],
      [0.349, -0.041, 0.034, 0.066]
    ],
    m.wood,
    0.75
  )
  shell(
    g,
    [
      [0.348, -0.041, 0.035, 0.067],
      [0.353, -0.041, 0.037, 0.069],
      [0.363, -0.042, 0.035, 0.066]
    ],
    m.rubber
  )
  shell(
    g,
    [
      [-0.505, 0.019, 0.01, 0.01],
      [-0.48, 0.019, 0.012, 0.012],
      [-0.33, 0.019, 0.015, 0.015],
      [-0.15, 0.019, 0.02, 0.02]
    ],
    m.satin,
    1
  )
  turned(
    g,
    0.019,
    [
      [-0.526, 0.009],
      [-0.526, 0.014],
      [-0.523, 0.016],
      [-0.49, 0.016],
      [-0.487, 0.013]
    ],
    m.dark
  )
  shell(
    g,
    [
      [-0.37, -0.001, 0.02, 0.016],
      [-0.36, -0.004, 0.031, 0.028],
      [-0.328, -0.008, 0.037, 0.035],
      [-0.24, -0.013, 0.039, 0.036],
      [-0.183, -0.012, 0.034, 0.031],
      [-0.17, -0.009, 0.028, 0.026]
    ],
    m.wood
  )
  shell(
    g,
    [
      [-0.353, 0.025, 0.019, 0.02],
      [-0.345, 0.029, 0.024, 0.022],
      [-0.215, 0.034, 0.026, 0.024],
      [-0.192, 0.03, 0.023, 0.02]
    ],
    m.wood
  )
  for (const z of [-0.355, -0.191]) {
    shell(
      g,
      [
        [z - 0.005, 0.002, 0.031, 0.039],
        [z - 0.003, 0.002, 0.034, 0.043],
        [z + 0.005, 0.002, 0.034, 0.043]
      ],
      m.dark
    )
  }
  for (const side of [-1, 1])
    for (let n = 0; n < 4; n++) {
      const p = pad(g, side * 0.03, 0.014, -0.311 + n * 0.028, 0.003, 0.008, 0.018, m.recess, 0.003)
      p.rotation.z = side * 0.18
    }
  profile(
    g,
    [
      [-0.185, 0.032],
      [0.084, 0.032],
      [0.097, 0.017],
      [0.092, -0.035],
      [0.051, -0.039],
      [0.04, -0.052],
      [-0.111, -0.06],
      [-0.155, -0.046],
      [-0.183, -0.022]
    ],
    0.057,
    m.blue,
    0.004
  )
  shell(
    g,
    [
      [-0.182, 0.027, 0.027, 0.021],
      [-0.168, 0.028, 0.034, 0.03],
      [0.071, 0.028, 0.034, 0.03],
      [0.087, 0.026, 0.032, 0.027],
      [0.094, 0.023, 0.03, 0.024],
      [0.097, 0.022, 0.029, 0.023]
    ],
    m.blue,
    0.56
  )
  shell(
    g,
    [
      [0.092, 0.024, 0.031, 0.024],
      [0.094, 0.024, 0.033, 0.026],
      [0.098, 0.024, 0.033, 0.026],
      [0.101, 0.022, 0.029, 0.023]
    ],
    m.dark,
    0.6
  )
  pad(g, 0, 0.029, 0.1, 0.023, 0.017, 0.009, m.satin, 0.004)
  for (const y of [0.025, 0.029, 0.033]) pad(g, 0, y, 0.106, 0.017, 0.001, 0.0015, m.dark, 0.0004)
  for (const side of [-1, 1]) {
    rod(g, [side * 0.03, 0.035, -0.151], [side * 0.03, 0.035, 0.075], 0.0018, m.satin, 10)
    pad(g, side * 0.03, 0.002, 0.062, 0.004, 0.008, 0.031, m.dark, 0.002)
  }
  for (const side of [-1, 1]) {
    pad(g, side * 0.031, -0.012, -0.05, 0.004, 0.031, 0.152, m.blue, 0.004)
    const dimple = profile(
      g,
      [
        [-0.124, -0.026],
        [-0.118, -0.032],
        [-0.07, -0.032],
        [-0.064, -0.025],
        [-0.071, -0.021],
        [-0.115, -0.021]
      ],
      0.0016,
      m.dark,
      0.0015
    )
    dimple.position.x = side * 0.031
    for (const z of [-0.152, -0.13, 0.039, 0.069]) fastener(g, side * 0.034, -0.015, z, m)
    for (const z of [-0.136, -0.106]) {
      const rib = profile(
        g,
        [
          [z, 0.048],
          [z + 0.006, 0.055],
          [z + 0.034, 0.055],
          [z + 0.029, 0.051]
        ],
        0.002,
        m.satin,
        0.001
      )
      rib.position.x = side * 0.02
    }
  }
  badges(g, -0.0337, -0.011, -0.048, ['CALDER WORKS', label])
  // Curved magazine with pressed channels and a folded floor plate.
  const mag = [
    [-0.135, -0.045],
    [-0.071, -0.051],
    [-0.076, -0.116],
    [-0.092, -0.172],
    [-0.12, -0.216],
    [-0.181, -0.192],
    [-0.154, -0.146],
    [-0.139, -0.094]
  ]
  profile(g, mag, 0.04, m.dark, 0.004)
  for (const side of [-1, 1])
    for (let n = 0; n < 3; n++) {
      const z = -0.127 + 0.019 * n
      const rib = profile(
        g,
        [
          [z, -0.064],
          [z + 0.006, -0.064],
          [z + 0.001, -0.12],
          [z - 0.014, -0.164],
          [z - 0.03, -0.19],
          [z - 0.035, -0.188],
          [z - 0.019, -0.158],
          [z - 0.006, -0.116]
        ],
        0.002,
        m.blue,
        0.001
      )
      rib.position.x = side * 0.023
    }
  profile(
    g,
    [
      [-0.18, -0.187],
      [-0.117, -0.211],
      [-0.121, -0.219],
      [-0.186, -0.196]
    ],
    0.047,
    m.satin
  )
  profile(
    g,
    [
      [0.02, -0.036],
      [0.052, -0.038],
      [0.087, -0.127],
      [0.081, -0.143],
      [0.052, -0.149],
      [0.032, -0.129],
      [0.025, -0.091],
      [0.004, -0.069]
    ],
    0.038,
    m.wood,
    0.007
  )
  profile(
    g,
    [
      [-0.067, -0.039],
      [0.032, -0.038],
      [0.043, -0.094],
      [0.021, -0.103],
      [-0.044, -0.101],
      [-0.063, -0.088]
    ],
    0.018,
    m.blue,
    0.002,
    [
      [
        [-0.056, -0.047],
        [-0.052, -0.082],
        [-0.038, -0.094],
        [0.019, -0.095],
        [0.032, -0.087],
        [0.023, -0.047]
      ]
    ]
  )
  profile(
    g,
    [
      [-0.008, -0.044],
      [0.003, -0.047],
      [-0.005, -0.067],
      [-0.015, -0.075],
      [-0.02, -0.074],
      [-0.012, -0.061]
    ],
    0.009,
    m.satin,
    0.001
  )
  // A short optical tube has a stepped inner wall and separate knurled collars.
  if (optical) {
    const optic = group(g, 0, 0, -0.054)
    pad(optic, 0, 0.061, -0.004, 0.042, 0.015, 0.096, m.dark)
    for (const z of [-0.032, 0.024]) pad(optic, 0, 0.079, z, 0.036, 0.032, 0.018, m.blue)
    turned(
      optic,
      0.116,
      [
        [-0.079, 0.028],
        [-0.079, 0.034],
        [-0.075, 0.037],
        [-0.05, 0.037],
        [-0.044, 0.03],
        [0.017, 0.03],
        [0.031, 0.038],
        [0.058, 0.038],
        [0.062, 0.035],
        [0.062, 0.03],
        [0.048, 0.028],
        [-0.079, 0.028]
      ],
      m.blue
    )
    for (const z of [-0.07, 0.038, 0.054])
      turned(
        optic,
        0.116,
        [
          [z - 0.002, 0.037],
          [z, 0.039],
          [z + 0.002, 0.037]
        ],
        m.dark
      )
    for (let n = 0; n < 32; n++) {
      const a = (n * Math.PI) / 16
      const ridge = pad(
        optic,
        0.0378 * Math.cos(a),
        0.116 + 0.0378 * Math.sin(a),
        0.046,
        0.002,
        0.002,
        0.012,
        m.dark,
        0.0005
      )
      ridge.rotation.z = a
    }
    turned(
      optic,
      0.116,
      [
        [0.061, 0.03],
        [0.062, 0.031],
        [0.062, 0.032]
      ],
      m.edge
    )
    mesh(optic, new T.CircleGeometry(0.028, 40), m.lens, 0, 0.116, 0.045)
    rod(optic, [0, 0.14, -0.011], [0, 0.154, -0.011], 0.012, m.dark, 20)
    rod(optic, [-0.029, 0.116, -0.009], [-0.041, 0.116, -0.009], 0.012, m.satin, 20)
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6
      pad(
        optic,
        0.0118 * Math.cos(a),
        0.151,
        -0.011 + 0.0118 * Math.sin(a),
        0.002,
        0.006,
        0.002,
        m.blue,
        0.0005
      )
    }
  } else {
    pad(g, 0, 0.059, 0.075, 0.048, 0.013, 0.017, m.dark)
    for (const side of [-1, 1]) pad(g, side * 0.014, 0.071, 0.075, 0.007, 0.021, 0.013, m.blue)
  }
  // Slim front sight wings leave the optical window clear.
  pad(g, 0, 0.043, -0.429, 0.023, 0.053, 0.016, m.blue)
  for (const side of [-1, 1]) pad(g, side * 0.012, 0.068, -0.429, 0.003, 0.022, 0.013, m.dark)
  pad(g, 0, 0.065, -0.429, 0.003, 0.017, 0.007, m.edge)
}

function switchback(g, m, label = 'SWITCHBACK') {
  pad(g, 0, 0.01, -0.07, 0.066, 0.081, 0.35, m.blue, 0.012)
  pad(g, 0, -0.041, -0.208, 0.073, 0.055, 0.11, m.grip, 0.011)
  for (let i = 0; i < 5; i++) pad(g, 0, -0.042, -0.244 + i * 0.018, 0.078, 0.059, 0.005, m.dark)
  turned(
    g,
    0.02,
    [
      [-0.34, 0.012],
      [-0.34, 0.02],
      [-0.32, 0.02],
      [-0.31, 0.014],
      [-0.23, 0.014]
    ],
    m.dark
  )
  for (const side of [-1, 1]) {
    rod(g, [side * 0.024, 0.015, 0.092], [side * 0.024, 0.003, 0.265], 0.008, m.satin)
    pad(g, side * 0.034, 0.021, -0.072, 0.004, 0.017, 0.077, m.dark)
    for (let i = 0; i < 3; i++)
      pad(g, side * 0.034, 0.024, -0.21 + i * 0.02, 0.003, 0.015, 0.012, m.recess)
  }
  pad(g, 0, -0.028, 0.265, 0.057, 0.1, 0.022, m.rubber, 0.007)
  pad(g, 0, -0.086, 0.05, 0.044, 0.132, 0.056, m.grip, 0.008).rotation.x = -0.23
  pad(g, 0, -0.105, -0.088, 0.04, 0.178, 0.043, m.dark, 0.004).rotation.x = 0.08
  pad(g, 0, -0.08, -0.014, 0.017, 0.009, 0.072, m.blue)
  pad(g, 0, -0.057, -0.047, 0.017, 0.055, 0.01, m.blue)
  for (const z of [-0.21, 0.07]) {
    pad(g, 0, 0.06, z, 0.032, 0.025, 0.019, m.dark)
    if (z > 0)
      for (const side of [-1, 1]) pad(g, side * 0.012, 0.076, z, 0.009, 0.024, 0.013, m.blue)
    else pad(g, 0, 0.079, z, 0.004, 0.018, 0.008, m.white)
  }
  badges(g, -0.034, 0.005, -0.13, [label, 'PORT CALDER'])
}

function sniper(g, m, heavy) {
  const { muzzle, sight } = weaponPose[heavy ? 8 : 7]
  const stock = heavy ? m.grip : m.wood
  // Continuous stock silhouette, with a raised comb for the heavy optic.
  shell(
    g,
    [
      [-0.4, -0.008, 0.019, 0.024],
      [-0.36, -0.012, 0.033, 0.035],
      [-0.14, -0.018, 0.039, 0.041],
      [0.024, -0.022, 0.034, 0.043],
      [0.095, -0.04, 0.023, 0.034],
      [0.16, -0.04, 0.03, 0.04],
      [0.27, -0.031, 0.039, 0.061],
      [0.345, -0.035, 0.039, 0.071]
    ],
    stock
  )
  shell(
    g,
    [
      [0.34, -0.035, 0.04, 0.07],
      [0.36, -0.035, 0.041, 0.072],
      [0.37, -0.035, 0.039, 0.07]
    ],
    m.rubber
  )
  if (heavy) pad(g, 0, 0.031, 0.238, 0.067, 0.03, 0.143, m.rubber, 0.01)
  pad(g, 0, -0.08, -0.077, 0.047, heavy ? 0.085 : 0.053, 0.087, m.dark, 0.006)
  for (const side of [-1, 1]) {
    for (const z of [-0.11, -0.087, -0.064])
      pad(g, side * 0.024, -0.079, z, 0.004, 0.044, 0.007, m.blue)
    if (heavy) rod(g, [side * 0.027, -0.018, -0.29], [side * 0.05, -0.049, -0.51], 0.008, m.satin)
  }
  profile(
    g,
    [
      [0.015, -0.038],
      [0.051, -0.047],
      [0.093, -0.13],
      [0.084, -0.149],
      [0.052, -0.139],
      [0.025, -0.082]
    ],
    0.037,
    stock,
    0.005
  )
  rod(g, [-0.004, -0.056, -0.033], [-0.004, -0.084, -0.024], 0.004, m.satin)
  rod(g, [0, -0.044, -0.054], [0, -0.09, -0.043], 0.005, m.dark)
  rod(g, [0, -0.09, -0.043], [0, -0.09, 0.033], 0.005, m.dark)
  turned(
    g,
    0.025,
    [
      [muzzle[2], 0.009],
      [muzzle[2], heavy ? 0.025 : 0.016],
      [muzzle[2] + 0.044, heavy ? 0.025 : 0.017],
      [muzzle[2] + 0.052, 0.014],
      [-0.35, heavy ? 0.026 : 0.02],
      [-0.113, 0.027],
      [0.055, 0.029],
      [0.057, 0.024],
      [0.057, 0.001]
    ],
    m.blue
  )
  for (const z of [-0.147, 0.001]) {
    pad(g, 0, 0.065, z, 0.033, 0.054, 0.023, m.dark)
    turned(
      g,
      sight,
      [
        [z - 0.009, 0.022],
        [z - 0.009, 0.03],
        [z + 0.009, 0.03],
        [z + 0.009, 0.022]
      ],
      m.satin
    )
  }
  const front = heavy ? -0.3 : -0.225,
    rear = heavy ? 0.093 : 0.06,
    bell = heavy ? 0.049 : 0.036
  turned(
    g,
    sight,
    [
      [front, bell - 0.005],
      [front, bell],
      [front + 0.047, bell],
      [front + 0.101, 0.025],
      [rear - 0.064, 0.025],
      [rear - 0.039, 0.036],
      [rear, 0.036],
      [rear, 0.031],
      [rear - 0.012, 0.029],
      [front, 0.022]
    ],
    m.dark
  )
  mesh(g, new T.CircleGeometry(0.03, 40), m.lens, 0, sight, rear - 0.012)
  rod(g, [0, sight + 0.02, -0.068], [0, sight + 0.044, -0.068], 0.015, m.satin, 16)
  for (const z of [rear - 0.01, rear - 0.017, rear - 0.024])
    turned(
      g,
      sight,
      [
        [z - 0.001, 0.036],
        [z, 0.038],
        [z + 0.002, 0.036]
      ],
      m.grip
    )
  const bolt = group(g, 0, 0.025, 0)
  bolt.name = 'Bolt'
  rod(bolt, [0.014, 0, 0.027], [0.057, -0.018, 0.048], 0.006, m.satin)
  ball(bolt, 0.059, -0.019, 0.048, 0.027, 0.027, 0.031, m.dark)
  badges(g, -0.038, -0.022, -0.125, [heavy ? 'ATLAS' : 'HARRIER', 'CALDER WORKS'])
}

function pistol(g, m) {
  profile(
    g,
    [
      [-0.183, 0.025],
      [-0.177, 0.044],
      [0.083, 0.044],
      [0.09, 0.026],
      [0.098, 0.019],
      [0.099, 0.015],
      [0.094, 0.01],
      [0.079, 0.001],
      [0.066, -0.023],
      [0.096, -0.142],
      [0.084, -0.158],
      [0.029, -0.161],
      [0.014, -0.143],
      [0.004, -0.068],
      [-0.01, -0.044],
      [-0.027, -0.031],
      [-0.159, -0.012],
      [-0.18, -0.006]
    ],
    0.045,
    m.grip,
    0.005
  )
  profile(
    g,
    [
      [-0.092, -0.011],
      [0.024, -0.004],
      [0.026, -0.064],
      [0.009, -0.078],
      [-0.034, -0.08],
      [-0.077, -0.067],
      [-0.091, -0.047]
    ],
    0.018,
    m.grip,
    0.0025,
    [
      [
        [-0.08, -0.018],
        [-0.076, -0.045],
        [-0.064, -0.058],
        [-0.032, -0.071],
        [0.006, -0.069],
        [0.016, -0.06],
        [0.012, -0.016]
      ]
    ]
  )
  profile(
    g,
    [
      [-0.025, -0.015],
      [-0.013, -0.015],
      [-0.019, -0.037],
      [-0.031, -0.051],
      [-0.042, -0.055],
      [-0.045, -0.053],
      [-0.032, -0.042]
    ],
    0.01,
    m.dark
  )
  const upper = group(g)
  upper.name = 'Slide'
  shell(
    upper,
    [
      [-0.186, 0.034, 0.023, 0.02],
      [-0.181, 0.035, 0.028, 0.026],
      [-0.15, 0.035, 0.029, 0.027],
      [0.068, 0.035, 0.029, 0.027],
      [0.084, 0.034, 0.028, 0.025],
      [0.09, 0.032, 0.026, 0.022]
    ],
    m.satin,
    0.32
  )

  // A dark inset and a brighter bevel break the long flats of the slide.
  for (const side of [-1, 1]) {
    for (const [start, count] of [
      [0.033, 6],
      [-0.159, 4]
    ])
      for (let n = 0; n < count; n++) {
        const ridge = pad(
          upper,
          side * 0.0291,
          0.035,
          start + n * 0.007,
          0.0015,
          0.031,
          0.0031,
          m.dark,
          0.0007
        )
        ridge.rotation.x = -0.27
      }
    const panel = profile(
      g,
      [
        [0.028, -0.044],
        [0.052, -0.043],
        [0.083, -0.137],
        [0.068, -0.15],
        [0.037, -0.143],
        [0.018, -0.071]
      ],
      0.003,
      m.rubber,
      0.003
    )
    panel.position.x = side * 0.025
    fastener(g, side * 0.031, -0.109, 0.05, m)
  }
  pad(upper, 0, 0.06, -0.039, 0.037, 0.003, 0.059, m.dark, 0.0015)
  pad(upper, 0.005, 0.061, -0.039, 0.026, 0.003, 0.05, m.blue, 0.001)
  badges(upper, -0.0305, 0.035, -0.057, ['RELAY    R / 12', 'CALDER  WORKS'])
  pad(upper, 0, 0.035, 0.09, 0.039, 0.033, 0.006, m.blue, 0.003)
  for (let n = 0; n < 5; n++)
    pad(upper, 0, 0.023 + n * 0.005, 0.094, 0.029, 0.0013, 0.001, m.dark, 0.0005)
  // The two rear blades frame the front bead at the existing aim point.
  pad(upper, 0, 0.058, 0.068, 0.045, 0.009, 0.018, m.dark)
  for (const side of [-1, 1]) {
    pad(upper, side * 0.016, 0.067, 0.068, 0.012, 0.017, 0.018, m.dark)
    ball(upper, side * 0.016, 0.069, 0.077, 0.005, 0.005, 0.0018, m.white)
  }
  pad(upper, 0, 0.066, -0.164, 0.006, 0.015, 0.01, m.dark)
  ball(upper, 0, 0.072, -0.158, 0.004, 0.004, 0.002, m.white)
  const back = ball(g, 0, -0.083, 0.071, 0.049, 0.145, 0.04, m.rubber)
  back.rotation.x = -0.23
  for (let i = 0; i < 7; i++) {
    const y = -0.05 - i * 0.012
    pad(g, 0, y, 0.079 + i * 0.0028, 0.039, 0.0025, 0.004, m.grip, 0.001).rotation.x = -0.23
  }
  pad(g, 0, -0.155, 0.055, 0.062, 0.009, 0.065, m.dark, 0.003).rotation.x = -0.08
  pad(g, -0.028, 0.005, 0.003, 0.007, 0.007, 0.04, m.blue, 0.002)
}

function gloves(root, isLong, m) {
  function hand(side, x, y, z, angle) {
    const h = group(root, x, y, z)
    h.rotation.z = side * 0.29
    h.rotation.x = angle
    ball(h, 0, 0, 0, 0.063, 0.092, 0.082, m.glove)
    ball(h, side * 0.022, -0.002, 0.007, 0.035, 0.071, 0.061, m.leather)
    for (let j = 0; j < 3; j++) {
      const patch = ball(h, side * 0.027, 0.026 - j * 0.016, 0.008, 0.025, 0.012, 0.046, m.glove)
      patch.rotation.x = 0.21
    }
    for (let i = 0; i < 4; i++) {
      const fy = 0.026 - i * 0.018,
        fz = -0.018 + i * 0.004
      ball(h, -side * 0.01, fy, fz - 0.018, 0.057, 0.021, 0.027, m.glove).rotation.z = side * 0.11
      ball(h, -side * 0.034, fy + 0.001, fz - 0.01, 0.019, 0.02, 0.029, m.leather)
      ball(h, side * 0.018, fy, fz - 0.006, 0.024, 0.018, 0.025, m.leather)
    }
    ball(h, -side * 0.017, 0.031, 0.021, 0.026, 0.027, 0.069, m.glove).rotation.y = side * 0.6
    h.updateMatrix()
    const cuff = new T.Vector3(side * 0.015, -0.045, 0.035).applyMatrix4(h.matrix)
    const elbow = new T.Vector3(side * (isLong && side < 0 ? 0.2 : 0.17), -0.35, 0.36)
    const axis = elbow.clone().sub(cuff),
      length = axis.length()
    const arm = group(root, ...cuff.toArray())
    arm.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), axis.normalize())
    shell(
      arm,
      [
        [0, 0, 0.031, 0.031],
        [0.012, 0, 0.04, 0.034],
        [0.031, 0, 0.042, 0.036],
        [0.037, 0, 0.041, 0.035]
      ],
      m.leather
    )
    shell(
      arm,
      [
        [0.034, 0, 0.039, 0.035],
        [0.042, 0, 0.047, 0.041],
        [0.056, 0, 0.049, 0.044],
        [0.068, -0.002, 0.044, 0.039],
        [0.092, 0, 0.049, 0.043],
        [0.106, 0.002, 0.048, 0.043],
        [0.147, 0, 0.055, 0.049],
        [0.169, 0, 0.052, 0.048],
        [length, 0, 0.064, 0.059]
      ],
      m.sleeve,
      0.89
    )
    pad(arm, side * 0.038, 0, 0.022, 0.008, 0.024, 0.023, m.rubber, 0.002)
  }
  hand(1, 0.023, -0.072, isLong ? 0.061 : 0.078, -0.26)
  if (isLong) hand(-1, -0.034, -0.035, -0.244, -0.4)
  else {
    hand(-1, -0.026, -0.072, 0.042, -0.38)
    ball(root, -0.029, -0.033, 0.017, 0.023, 0.024, 0.075, m.glove).rotation.x = -0.17
  }
}

// Project the finish on the already assembled mesh. Adjacent faces share grain
// direction and density regardless of the primitive used to model them.
function mapFinish(part) {
  const scale = part.material.userData.tileSize
  if (!scale) return
  const geometry = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry
  if (geometry !== part.geometry) part.geometry.dispose()
  part.geometry = geometry
  const { position, normal, uv } = geometry.attributes
  for (let i = 0; i < position.count; i += 3) {
    const nx = Math.abs(normal.getX(i) + normal.getX(i + 1) + normal.getX(i + 2))
    const ny = Math.abs(normal.getY(i) + normal.getY(i + 1) + normal.getY(i + 2))
    const nz = Math.abs(normal.getZ(i) + normal.getZ(i + 1) + normal.getZ(i + 2))
    for (let j = i; j < i + 3; j++) {
      const x = position.getX(j),
        y = position.getY(j),
        z = position.getZ(j)
      uv.setXY(j, (nz > nx && nz > ny ? x : z) / scale, (ny > nx && ny > nz ? x : y) / scale)
    }
  }
}

export function weapon(parent, index, hands = false) {
  const key = index + (hands ? '-view' : '-world')
  if (!prototypes.has(key)) {
    const model = new T.Group(),
      finishes = weaponFinishes()
    if (index === 0) carbine(model, finishes)
    else if (index === 1) pistol(model, finishes)
    else if (index === 2) switchback(model, finishes)
    else if (index === 3) {
      carbine(model, { ...finishes, wood: finishes.grip }, 'LONGVIEW')
      turned(
        model,
        0.019,
        [
          [-0.68, 0.012],
          [-0.68, 0.019],
          [-0.64, 0.019],
          [-0.63, 0.013],
          [-0.51, 0.015]
        ],
        finishes.satin
      )
      turned(
        model,
        0.116,
        [
          [-0.235, 0.027],
          [-0.235, 0.038],
          [-0.196, 0.038],
          [-0.164, 0.029],
          [-0.117, 0.029],
          [-0.117, 0.026],
          [-0.235, 0.027]
        ],
        finishes.dark
      )
    } else if (index === 4) {
      switchback(model, { ...finishes, blue: finishes.satin }, 'DRIFT')
      turned(
        model,
        0.02,
        [
          [-0.405, 0.011],
          [-0.405, 0.028],
          [-0.394, 0.031],
          [-0.276, 0.031],
          [-0.265, 0.022]
        ],
        finishes.dark
      )
      shell(
        model,
        [
          [0.094, 0.004, 0.027, 0.036],
          [0.13, 0.003, 0.031, 0.032],
          [0.22, -0.016, 0.03, 0.039],
          [0.262, -0.02, 0.027, 0.047]
        ],
        finishes.grip
      )
    } else if (index === 5) {
      carbine(model, { ...finishes, wood: finishes.grip }, 'BREAKWATER')
      turned(
        model,
        0.019,
        [
          [-0.595, 0.011],
          [-0.595, 0.025],
          [-0.545, 0.025],
          [-0.536, 0.017],
          [-0.483, 0.017]
        ],
        finishes.dark
      )
      for (const z of [-0.34, -0.313, -0.286, -0.259, -0.232])
        pad(model, 0, -0.014, z, 0.083, 0.065, 0.009, finishes.rubber, 0.004)
    } else if (index === 6) {
      carbine(model, { ...finishes, blue: finishes.satin }, 'KESTREL', false)
    } else if (index === 7 || index === 8) sniper(model, finishes, index === 8)
    if (hands) gloves(model, index !== 1, finishes)
    const joint = model.getObjectByName('Slide') || model.getObjectByName('Bolt')
    if (joint) model.remove(joint)
    bake(model)
    model.children.forEach(mapFinish)
    if (joint) {
      bake(joint)
      joint.children.forEach(mapFinish)
      model.add(joint)
    }
    prototypes.set(key, model)
  }
  const instance = prototypes.get(key).clone()
  parent.add(instance)
  return instance
}
