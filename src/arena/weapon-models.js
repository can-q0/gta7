import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { bake, ball, group, rod } from '../geometry.js'
import { weaponFinishes } from './weapon-finishes.js'

const prototypes = new Map()
export const weaponPose = [
  { yaw: 0.032, pitch: 0.015, muzzle: [0, 0.019, -0.538], sight: 0.114, carry: [0.204, -0.156, -0.532] },
  { yaw: 0.014, pitch: 0.008, muzzle: [0, 0.033, -0.186], sight: 0.073, carry: [0.164, -0.129, -0.52] },
  { yaw: 0.017, pitch: 0.011, muzzle: [0, 0.02, -0.34], sight: 0.087, carry: [0.19, -0.15, -0.55] },
  { yaw: 0.019, pitch: 0.013, muzzle: [0, 0.019, -0.68], sight: 0.116, carry: [0.22, -0.168, -0.6] },
  { yaw: 0.017, pitch: 0.011, muzzle: [0, 0.02, -0.405], sight: 0.12, carry: [0.198, -0.146, -0.55] },
  { yaw: 0.02, pitch: 0.014, muzzle: [0, 0.019, -0.595], sight: 0.116, carry: [0.224, -0.174, -0.58] },
  { yaw: 0.018, pitch: 0.012, muzzle: [0, 0.019, -0.526], sight: 0.067, carry: [0.207, -0.153, -0.56] },
  { yaw: 0.019, pitch: 0.011, muzzle: [0, 0.025, -0.66], sight: 0.121, carry: [0.213, -0.155, -0.57] },
  { yaw: 0.02, pitch: 0.013, muzzle: [0, 0.025, -0.79], sight: 0.135, carry: [0.225, -0.174, -0.58] },
  { yaw: -0.06, pitch: 0.04, muzzle: [0, 0.03, -0.28], sight: 0.06, carry: [0.205, -0.165, -0.44] }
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
function profile(parent, outline, width, finish, bevel = 0.002, cutouts = [], molded = false) {
  function trace(path, points) {
    if (molded) {
      for (const [i, [x, y]] of points.entries()) {
        const prev = points[(i + points.length - 1) % points.length],
          next = points[(i + 1) % points.length]
        const into = [x + (prev[0] - x) * 0.23, y + (prev[1] - y) * 0.23]
        if (i === 0) path.moveTo(...into)
        else path.lineTo(...into)
        path.quadraticCurveTo(x, y, x + (next[0] - x) * 0.23, y + (next[1] - y) * 0.23)
      }
    } else {
      path.moveTo(...points[0])
      for (const pt of points.slice(1)) path.lineTo(...pt)
    }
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
  if (typeof document === 'undefined') return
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

function carbine(g, m) {
  // === VECTOR CARBINE (CLASSIC WOODY AK-47 / AKM) ===
  // Rich oiled walnut wood furniture (sloped buttstock, upper + lower handguards, carved pistol grip),
  // stamped blued-steel receiver with ribbed dust cover & rivets, curved ribbed banana magazine,
  // 45° gas block, hooded AK front sight post, cleaning rod, slant muzzle brake, and dovetail reflex sight.

  // 1. Classic Solid Walnut AK-47 Sloped Buttstock (+Z: 0.082..0.354)
  shell(
    g,
    [
      [0.082, -0.012, 0.026, 0.027],
      [0.098, -0.018, 0.029, 0.03],
      [0.146, -0.03, 0.025, 0.036],
      [0.204, -0.035, 0.028, 0.043],
      [0.262, -0.038, 0.033, 0.055],
      [0.334, -0.042, 0.035, 0.067],
      [0.35, -0.042, 0.033, 0.066]
    ],
    m.wood,
    0.72
  )
  // Stamped dark steel AK buttplate & cleaning-kit trapdoor cap
  shell(
    g,
    [
      [0.349, -0.042, 0.034, 0.067],
      [0.355, -0.042, 0.036, 0.068],
      [0.363, -0.042, 0.034, 0.065]
    ],
    m.dark
  )
  pad(g, 0, -0.042, 0.365, 0.014, 0.026, 0.004, m.satin, 0.001)
  // Rear upper tang plate & wood-stock screws + left-side steel sling swivel
  pad(g, 0, 0.016, 0.118, 0.016, 0.006, 0.056, m.dark, 0.0015).rotation.x = -0.24
  eyelet(g, m, -0.029, -0.072, 0.305)

  // 2. AK-47 Barrel, Gas Tube, 45° Gas Block, Cleaning Rod, Hooded Front Sight & Slant Muzzle Brake
  shell(
    g,
    [
      [-0.504, 0.019, 0.0095, 0.0095],
      [-0.472, 0.019, 0.0112, 0.0112],
      [-0.36, 0.019, 0.0138, 0.0138],
      [-0.178, 0.019, 0.0185, 0.0185]
    ],
    m.satin,
    1
  )
  // Upper steel gas tube extending forward from the wooden handguard into the 45° gas block
  rod(g, [0, 0.042, -0.408], [0, 0.042, -0.18], 0.0082, m.dark, 14)
  // Iconic 45° slanted AK gas block (-0.420..-0.388)
  profile(
    g,
    [
      [-0.422, 0.005],
      [-0.39, 0.005],
      [-0.39, 0.054],
      [-0.412, 0.054],
      [-0.422, 0.032]
    ],
    0.024,
    m.dark,
    0.0025
  )
  // Classic steel under-barrel cleaning rod running from handguard retainer to front sight base
  rod(g, [0, 0.001, -0.492], [0, 0.001, -0.355], 0.0025, m.satin, 10)
  // Iconic hooded AK-47 A-frame front sight tower (-0.502..-0.472)
  profile(
    g,
    [
      [-0.502, 0.004],
      [-0.472, 0.004],
      [-0.478, 0.06],
      [-0.496, 0.06]
    ],
    0.02,
    m.dark,
    0.002
  )
  // Front sight hood ring & central steel post (cleanly below the reflex window at y=0.114!)
  const frontHood = mesh(g, new T.TorusGeometry(0.012, 0.0026, 8, 20), m.dark, 0, 0.068, -0.487)
  frontHood.scale.set(1, 1.08, 2.2)
  pad(g, 0, 0.066, -0.487, 0.0024, 0.014, 0.004, m.satin, 0.0005)
  // Classic AKM slanted compensator / muzzle brake (-0.502..-0.538)
  turned(
    g,
    0.019,
    [
      [-0.538, 0.0075],
      [-0.538, 0.0132],
      [-0.534, 0.0148],
      [-0.502, 0.0148],
      [-0.499, 0.0112]
    ],
    m.dark
  )
  // Signature angled AKM slant-cut scoop on muzzle brake
  pad(g, 0.003, 0.025, -0.535, 0.016, 0.012, 0.012, m.recess, 0.0015).rotation.x = 0.55
  pad(g, 0, 0.019, -0.538, 0.013, 0.013, 0.003, m.recess, 0.001)

  // 3. Iconic Two-Piece Sculpted Walnut AK-47 Handguard (-0.176..-0.366)
  // Plump ergonomic lower walnut handguard with classic AK palm swell
  shell(
    g,
    [
      [-0.366, 0.002, 0.019, 0.017],
      [-0.354, -0.002, 0.028, 0.026],
      [-0.318, -0.007, 0.035, 0.032],
      [-0.244, -0.011, 0.037, 0.034],
      [-0.19, -0.01, 0.032, 0.03],
      [-0.176, -0.007, 0.027, 0.026]
    ],
    m.wood,
    0.68
  )
  // Matching curved upper walnut wooden gas-tube cover (prominently visible in 1st-person view!)
  shell(
    g,
    [
      [-0.356, 0.036, 0.017, 0.016],
      [-0.344, 0.04, 0.023, 0.019],
      [-0.268, 0.042, 0.025, 0.02],
      [-0.206, 0.04, 0.024, 0.019],
      [-0.192, 0.036, 0.02, 0.016]
    ],
    m.wood,
    0.72
  )
  // Stamped blued-steel front & rear AK handguard retainer ferrules + sling loop
  for (const z of [-0.362, -0.184]) {
    shell(
      g,
      [
        [z - 0.006, 0.006, 0.026, 0.034],
        [z - 0.003, 0.006, 0.03, 0.039],
        [z + 0.006, 0.006, 0.03, 0.039]
      ],
      m.dark,
      0.64
    )
  }
  eyelet(g, m, -0.03, 0.004, -0.362)
  // Authentic side wooden palm-swell vent slots along the upper/lower handguard seam
  for (const side of [-1, 1]) {
    for (let n = 0; n < 2; n++) {
      const sz = -0.318 + n * 0.056
      pad(g, side * 0.031, 0.018, sz, 0.005, 0.0085, 0.034, m.recess, 0.0025).rotation.z = side * 0.16
    }
    // Classic recessed wooden finger-grip flute along lower handguard cheek
    pad(g, side * 0.034, -0.004, -0.268, 0.004, 0.012, 0.115, m.cherry, 0.003)
  }
  // Classic AK tangent rear iron sight leaf block right behind the wooden handguard (-0.184..-0.122)
  pad(g, 0, 0.049, -0.156, 0.03, 0.02, 0.058, m.dark, 0.0025)
  pad(g, 0, 0.06, -0.148, 0.016, 0.006, 0.042, m.satin, 0.001)
  pad(g, 0, 0.063, -0.136, 0.02, 0.007, 0.01, m.dark, 0.001)

  // 4. Stamped Blued-Steel AK-47 Receiver & Ribbed Dust Cover (-0.184..0.098)
  profile(
    g,
    [
      [-0.184, 0.032],
      [0.086, 0.032],
      [0.098, 0.018],
      [0.093, -0.034],
      [0.052, -0.04],
      [0.04, -0.054],
      [-0.114, -0.06],
      [-0.158, -0.048],
      [-0.184, -0.022]
    ],
    0.056,
    m.blue,
    0.0035
  )
  // Iconic rounded AKM stamped steel top dust cover (-0.168..0.098)
  shell(
    g,
    [
      [-0.168, 0.027, 0.026, 0.021],
      [-0.152, 0.029, 0.032, 0.029],
      [0.072, 0.029, 0.032, 0.029],
      [0.088, 0.026, 0.03, 0.026],
      [0.098, 0.022, 0.027, 0.022]
    ],
    m.blue,
    0.58
  )
  // Stamped dust-cover reinforcing ribs & rear recoil-spring guide lock button
  for (const rz of [-0.116, -0.058, 0.004, 0.054]) {
    shell(
      g,
      [
        [rz - 0.004, 0.031, 0.031, 0.029],
        [rz, 0.032, 0.0328, 0.0308],
        [rz + 0.004, 0.031, 0.031, 0.029]
      ],
      m.satin,
      0.58
    )
  }
  pad(g, 0, 0.029, 0.101, 0.022, 0.017, 0.009, m.satin, 0.0035)
  // Stamped AK magwell dimples, authentic receiver rivets & right-side Kalashnikov safety/selector bar
  for (const side of [-1, 1]) {
    const dimple = profile(
      g,
      [
        [-0.128, -0.024],
        [-0.12, -0.032],
        [-0.074, -0.032],
        [-0.068, -0.024],
        [-0.076, -0.018],
        [-0.118, -0.018]
      ],
      0.002,
      m.dark,
      0.0012
    )
    dimple.position.x = side * 0.029
    for (const z of [-0.156, -0.132, -0.062, 0.038, 0.072]) fastener(g, side * 0.03, -0.015, z, m)
  }
  // Iconic long stamped AK fire-selector lever & dust-cover notch on right side (+X)
  pad(g, 0.031, -0.002, -0.006, 0.004, 0.013, 0.118, m.dark, 0.0015).rotation.x = 0.09
  pad(g, 0.035, -0.008, -0.062, 0.009, 0.014, 0.012, m.satin, 0.0015)
  // Recessed right-side AK ejection slot
  pad(g, 0.027, 0.023, -0.058, 0.008, 0.021, 0.078, m.recess, 0.0015)
  // Authentic left-side AK dovetail optics mounting rail
  pad(g, -0.031, -0.004, -0.042, 0.006, 0.02, 0.108, m.dark, 0.0015)
  badges(g, -0.0302, -0.022, -0.046, ['CALDER WORKS', 'AK-47 / VC'])

  // 5. ANIMATED JOINT: Reciprocating AK Bolt Carrier + Classic Hooked Charging Handle ('Slide')
  const slide = group(g)
  slide.name = 'Slide'
  // Polished stainless-steel AK bolt carrier gleaming inside the right ejection port
  pad(slide, 0.0255, 0.023, -0.058, 0.006, 0.017, 0.072, m.edge, 0.0015)
  // Iconic curved AK right-side charging handle!
  rod(slide, [0.027, 0.022, -0.092], [0.052, 0.027, -0.092], 0.0052, m.edge, 12)
  pad(slide, 0.052, 0.029, -0.092, 0.008, 0.014, 0.012, m.satin, 0.0025).rotation.z = -0.25
  // Subtle left-side forward tactical assist knob so reload bolt-rack stays crisp in 1st-person
  pad(slide, -0.031, 0.026, -0.124, 0.012, 0.008, 0.016, m.dark, 0.002)
  rod(slide, [-0.031, 0.026, -0.124], [-0.044, 0.026, -0.124], 0.0042, m.edge, 10)

  // 6. ANIMATED JOINT: Iconic Curved 7.62x39 Ribbed Steel AK-47 Banana Magazine ('Mag')
  const magGroup = group(g)
  magGroup.name = 'Mag'
  const magOutline = [
    [-0.138, -0.048],
    [-0.074, -0.054],
    [-0.079, -0.12],
    [-0.098, -0.18],
    [-0.13, -0.228],
    [-0.192, -0.2],
    [-0.162, -0.15],
    [-0.144, -0.096]
  ]
  profile(magGroup, magOutline, 0.04, m.dark, 0.004)
  // Authentic pressed steel curved AK reinforcing ribs on both sides + top brass round glint
  for (const side of [-1, 1]) {
    for (let n = 0; n < 3; n++) {
      const z = -0.13 + 0.019 * n
      const rib = profile(
        magGroup,
        [
          [z, -0.066],
          [z + 0.006, -0.066],
          [z, -0.124],
          [z - 0.016, -0.17],
          [z - 0.034, -0.2],
          [z - 0.039, -0.197],
          [z - 0.021, -0.164],
          [z - 0.006, -0.12]
        ],
        0.0022,
        m.blue,
        0.001
      )
      rib.position.x = side * 0.022
    }
    // Subtle ammo check slot with gleaming 7.62 brass cartridge glints
    pad(magGroup, side * 0.0215, -0.118, -0.118, 0.002, 0.036, 0.009, m.recess, 0.001).rotation.x = 0.24
    for (let r = 0; r < 3; r++) {
      pad(
        magGroup,
        side * 0.022,
        -0.106 - r * 0.011,
        -0.115 - r * 0.003,
        0.0018,
        0.0065,
        0.007,
        m.bronze,
        0.0008
      ).rotation.x = 0.24
    }
  }
  // Folded stamped-steel AK magazine floorplate + paddle mag-release latch behind magwell
  profile(
    magGroup,
    [
      [-0.194, -0.195],
      [-0.128, -0.223],
      [-0.132, -0.233],
      [-0.2, -0.205]
    ],
    0.047,
    m.satin,
    0.002
  )
  pad(g, 0, -0.067, -0.067, 0.016, 0.024, 0.008, m.dark, 0.0015).rotation.x = -0.28

  // 7. Classic Carved Walnut AK-47 Pistol Grip, Stamped Trigger Guard & Curved Steel Trigger
  profile(
    g,
    [
      [0.02, -0.036],
      [0.054, -0.038],
      [0.088, -0.128],
      [0.082, -0.145],
      [0.052, -0.15],
      [0.031, -0.13],
      [0.024, -0.092],
      [0.004, -0.07]
    ],
    0.038,
    m.wood,
    0.007
  )
  // Blued steel grip ferrule collar at top of walnut grip + steel baseplate screw
  pad(g, 0, -0.042, 0.038, 0.042, 0.012, 0.04, m.dark, 0.002)
  pad(g, 0, -0.148, 0.068, 0.032, 0.006, 0.032, m.dark, 0.0015).rotation.x = -0.18
  // Stamped steel AK trigger guard
  profile(
    g,
    [
      [-0.067, -0.041],
      [0.032, -0.04],
      [0.042, -0.095],
      [0.02, -0.104],
      [-0.045, -0.102],
      [-0.063, -0.088]
    ],
    0.017,
    m.blue,
    0.002,
    [
      [
        [-0.056, -0.049],
        [-0.052, -0.083],
        [-0.038, -0.095],
        [0.018, -0.096],
        [0.031, -0.087],
        [0.022, -0.049]
      ]
    ]
  )
  // Classic curved satin-steel AK trigger
  profile(
    g,
    [
      [-0.008, -0.045],
      [0.003, -0.048],
      [-0.005, -0.068],
      [-0.015, -0.076],
      [-0.02, -0.075],
      [-0.012, -0.062]
    ],
    0.009,
    m.satin,
    0.001
  )

  // 8. Side-Rail Dovetail Open-Window Reflex Sight (authentic AK mount, crisp ADS sightline at y = 0.114!)
  const optic = group(g, 0, 0, -0.048)
  // Left-side AK dovetail quick-release arm curving cleanly over the ribbed dust cover
  profile(
    optic,
    [
      [-0.04, -0.01],
      [0.042, -0.01],
      [0.036, 0.066],
      [-0.034, 0.066]
    ],
    0.008,
    m.dark,
    0.0018,
    [
      [
        [-0.024, 0.006],
        [0.024, 0.006],
        [0.02, 0.048],
        [-0.02, 0.048]
      ]
    ]
  ).position.x = -0.035
  // Top rail bridge + compact reflex housing
  pad(optic, -0.014, 0.066, 0.002, 0.054, 0.01, 0.086, m.dark, 0.0025)
  pad(optic, 0, 0.079, -0.004, 0.04, 0.015, 0.064, m.blue, 0.0025)
  // Open armored protective U-hood (crystal-clear see-through window!)
  const hood = new T.Shape()
  hood.moveTo(-0.026, 0.086)
  hood.lineTo(-0.026, 0.132)
  hood.lineTo(-0.018, 0.141)
  hood.lineTo(0.018, 0.141)
  hood.lineTo(0.026, 0.132)
  hood.lineTo(0.026, 0.086)
  hood.closePath()
  const win = new T.Path()
  win.moveTo(-0.02, 0.092)
  win.lineTo(-0.02, 0.128)
  win.lineTo(-0.014, 0.134)
  win.lineTo(0.014, 0.134)
  win.lineTo(0.02, 0.128)
  win.lineTo(0.02, 0.092)
  win.closePath()
  hood.holes = [win]
  const hoodGeo = new T.ExtrudeGeometry(hood, {
    depth: 0.048,
    bevelThickness: 0.002,
    bevelSize: 0.002,
    bevelSegments: 2
  })
  hoodGeo.translate(0, 0, -0.024)
  mesh(optic, hoodGeo, m.blue, 0, 0, -0.002)
  for (const side of [-1, 1]) {
    pad(optic, side * 0.027, 0.112, -0.002, 0.0038, 0.02, 0.028, m.dark, 0.0015)
    fastener(optic, side * 0.0285, 0.104, -0.002, m)
  }
  // Tinted anti-reflective reflex glass + crisp glowing reticle dot & ring
  mesh(optic, new T.PlaneGeometry(0.039, 0.04), m.lens, 0, 0.114, -0.02)
  mesh(optic, new T.CircleGeometry(0.0015, 12), m.redDot, 0, 0.114, -0.016)
  mesh(optic, new T.RingGeometry(0.0068, 0.0079, 28), m.redDot, 0, 0.114, -0.016)
  for (const [rx, ry] of [
    [0, 0.0096],
    [0, -0.0096],
    [0.0096, 0],
    [-0.0096, 0]
  ]) {
    mesh(optic, new T.PlaneGeometry(rx ? 0.0036 : 0.001, ry ? 0.0036 : 0.001), m.redDot, rx, 0.114 + ry, -0.016)
  }
}

function switchback(g, m) {
  turned(
    g,
    0.022,
    [
      [-0.268, 0.016],
      [-0.262, 0.032],
      [-0.244, 0.035],
      [0.081, 0.035],
      [0.097, 0.033],
      [0.099, 0.001]
    ],
    m.blue
  )
  turned(
    g,
    0.087,
    [
      [-0.221, 0.017],
      [-0.221, 0.021],
      [-0.206, 0.021],
      [-0.206, 0.017],
      [-0.221, 0.017]
    ],
    m.dark
  )

  pad(g, 0, 0.01, -0.07, 0.06, 0.058, 0.35, m.blue, 0.012)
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
  profile(
    g,
    [
      [-0.123, -0.038],
      [-0.071, -0.038],
      [-0.074, -0.12],
      [-0.081, -0.163],
      [-0.105, -0.212],
      [-0.154, -0.193],
      [-0.133, -0.149],
      [-0.125, -0.107]
    ],
    0.036,
    m.blue,
    0.004
  )
  for (const side of [-1, 1]) {
    rod(g, [side * 0.019, -0.064, -0.092], [side * 0.019, -0.147, -0.1], 0.0025, m.satin, 8)
    rod(g, [side * 0.019, -0.147, -0.1], [side * 0.019, -0.188, -0.118], 0.0025, m.satin, 8)
    fastener(g, side * 0.031, 0.003, 0.057, m)
  }
  pad(g, 0, -0.08, -0.014, 0.017, 0.009, 0.072, m.blue)
  pad(g, 0, -0.057, -0.047, 0.017, 0.055, 0.01, m.blue)
  for (const z of [-0.21, 0.07]) {
    pad(g, 0, 0.06, z, 0.032, 0.025, 0.019, m.dark)
    if (z > 0)
      for (const side of [-1, 1]) pad(g, side * 0.012, 0.076, z, 0.009, 0.024, 0.013, m.blue)
    else pad(g, 0, 0.079, z, 0.004, 0.018, 0.008, m.white)
  }
  badges(g, -0.034, 0.005, -0.13, ['SWITCHBACK', 'PORT CALDER'])
}

// Hard edges, open frames and different sight pictures carry the silhouette at game distance.
function windowSight(g, m, z, height) {
  const frame = group(g, 0, height, z)
  const w = 0.039
  pad(frame, 0, -0.045, 0, 0.039, 0.027, 0.05, m.satin, 0.004)
  pad(frame, 0, -0.032, 0, w * 2 + 0.012, 0.017, 0.061, m.dark, 0.005)
  for (const side of [-1, 1]) {
    pad(frame, side * w, 0, 0, 0.009, 0.057, 0.045, m.blue, 0.004).rotation.z = side * 0.09
    fastener(frame, side * (w + 0.002), -0.018, 0, m)
  }
  pad(frame, 0, 0.028, 0, w * 2, 0.008, 0.043, m.blue, 0.004)
  pad(frame, 0, 0, -0.004, w * 2 - 0.006, 0.048, 0.002, m.lens, 0.0006)
  ball(frame, 0, 0, 0.002, 0.0024, 0.0024, 0.001, m.redDot)
}

function glassScope(g, m, front, rear, sight, bell, ocular) {
  const waist = 0.0285
  const bore = 0.0255
  const frontShoulder = front + 0.034
  const frontWaist = front + 0.078
  const rearWaist = rear - 0.056
  const rearShoulder = rear - 0.038
  turned(
    g,
    sight,
    [
      [front, bell - 0.004],
      [front, bell],
      [frontShoulder, bell],
      [frontWaist, waist],
      [rearWaist, waist],
      [rearShoulder, ocular],
      [rear, ocular],
      [rear, ocular - 0.004],
      [rearShoulder, ocular - 0.005],
      [rearWaist, bore],
      [frontWaist, bore],
      [frontShoulder, bell - 0.004],
      [front, bell - 0.004]
    ],
    m.dark
  )
  mesh(g, new T.CircleGeometry(ocular - 0.0045, 32), m.lens, 0, sight, rear - 0.01)
  const mountBottom = 0.046
  const mountTop = sight - waist + 0.001
  const mountH = Math.max(0.012, mountTop - mountBottom)
  for (const z of [frontWaist + 0.014, rearWaist - 0.014]) {
    pad(g, 0, mountBottom + mountH / 2, z, 0.032, mountH, 0.02, m.blue)
    turned(
      g,
      sight,
      [
        [z - 0.008, waist],
        [z - 0.008, waist + 0.0045],
        [z + 0.008, waist + 0.0045],
        [z + 0.008, waist]
      ],
      m.satin
    )
  }
  for (let i = 0; i < 5; i++) {
    const z = rear - 0.006 - i * 0.006
    turned(
      g,
      sight,
      [
        [z - 0.001, ocular],
        [z, ocular + 0.0017],
        [z + 0.001, ocular]
      ],
      m.grip
    )
  }
  const mid = (frontWaist + rearWaist) / 2
  rod(g, [0, sight + waist - 0.001, mid], [0, sight + waist + 0.024, mid], 0.014, m.dark, 16)
  rod(g, [-(waist - 0.001), sight, mid], [-(waist + 0.018), sight, mid], 0.011, m.satin, 16)
}

function eyelet(g, m, x, y, z) {
  const loop = mesh(g, new T.TorusGeometry(0.012, 0.0024, 6, 18), m.satin, x, y, z)
  loop.rotation.y = Math.PI / 2
}

function guard(g, m) {
  profile(
    g,
    [
      [-0.061, -0.033],
      [0.035, -0.035],
      [0.051, -0.087],
      [0.031, -0.103],
      [-0.042, -0.099],
      [-0.061, -0.078]
    ],
    0.015,
    m.dark,
    0.002,
    [
      [
        [-0.053, -0.043],
        [0.027, -0.044],
        [0.038, -0.081],
        [0.027, -0.093],
        [-0.036, -0.089],
        [-0.053, -0.074]
      ]
    ]
  )
  rod(g, [0, -0.039, -0.004], [0, -0.072, -0.014], 0.004, m.satin)
}

function longview(g, m) {
  // Pale laminated shell wraps the action and continues into a single pierced stock.
  profile(
    g,
    [
      [-0.416, 0.022],
      [-0.398, -0.043],
      [-0.16, -0.059],
      [-0.115, -0.079],
      [-0.067, -0.059],
      [0.002, -0.05],
      [0.041, -0.141],
      [0.09, -0.158],
      [0.304, -0.14],
      [0.334, -0.115],
      [0.334, 0.031],
      [0.177, 0.038],
      [0.11, 0.022],
      [-0.13, 0.037]
    ],
    0.066,
    m.chalk,
    0.007,
    [
      [
        [0.087, -0.064],
        [0.121, -0.029],
        [0.276, -0.025],
        [0.284, -0.101],
        [0.113, -0.12]
      ]
    ]
  )
  pad(g, 0, -0.045, 0.343, 0.076, 0.164, 0.021, m.rubber, 0.009)
  pad(g, 0, 0.037, 0.227, 0.071, 0.026, 0.146, m.grip, 0.009)
  turned(
    g,
    0.019,
    [
      [-0.68, 0.009],
      [-0.68, 0.016],
      [-0.642, 0.017],
      [-0.632, 0.013],
      [-0.37, 0.018],
      [-0.162, 0.025],
      [0.061, 0.026],
      [0.064, 0.001]
    ],
    m.satin
  )
  pad(g, 0, 0.027, -0.044, 0.064, 0.055, 0.226, m.blue, 0.008)
  pad(g, 0, -0.08, -0.105, 0.047, 0.091, 0.076, m.dark, 0.006)
  guard(g, m)
  for (const side of [-1, 1]) {
    const gripPanel = profile(
      g,
      [
        [0.015, -0.042],
        [0.048, -0.127],
        [0.08, -0.133],
        [0.085, -0.093],
        [0.056, -0.036]
      ],
      0.002,
      m.grip,
      0.002
    )
    gripPanel.position.x = side * 0.04
    pad(g, side * 0.041, 0.017, -0.057, 0.005, 0.028, 0.173, m.blue, 0.004)
    pad(g, side * 0.044, 0.019, -0.068, 0.003, 0.009, 0.096, m.satin, 0.002)
    for (let i = 0; i < 5; i++) {
      const z = -0.366 + i * 0.038
      const inset = pad(g, side * 0.041, -0.002, z, 0.004, 0.014, 0.027, m.recess, 0.005)
      inset.rotation.x = -0.25
    }
    for (const z of [-0.18, 0.073, 0.252]) fastener(g, side * 0.041, -0.016, z, m)
  }
  glassScope(g, m, -0.178, 0.064, 0.116, 0.039, 0.036)
  eyelet(g, m, -0.035, -0.098, 0.298)
  badges(g, -0.043, -0.018, -0.067, ['LONGVIEW', 'LV / MATCH SERIES'])
}

function drift(g, m) {
  // Low, continuous body and horizontal amber spine contrast with the open wire-stock SMG.
  profile(
    g,
    [
      [-0.31, 0.031],
      [-0.286, 0.052],
      [0.227, 0.054],
      [0.258, 0.026],
      [0.252, -0.119],
      [0.217, -0.136],
      [0.088, -0.125],
      [0.037, -0.094],
      [-0.105, -0.091],
      [-0.168, -0.123],
      [-0.227, -0.112],
      [-0.237, -0.065],
      [-0.292, -0.049]
    ],
    0.073,
    m.petrol,
    0.01,
    [
      [
        [0.019, -0.035],
        [0.115, -0.043],
        [0.173, -0.096],
        [0.105, -0.102],
        [0.05, -0.079]
      ],
      [
        [-0.184, -0.046],
        [-0.112, -0.036],
        [-0.135, -0.073],
        [-0.172, -0.093],
        [-0.203, -0.087]
      ]
    ],
    true
  )
  shell(
    g,
    [
      [-0.266, 0.053, 0.029, 0.012],
      [-0.246, 0.061, 0.036, 0.019],
      [0.159, 0.061, 0.037, 0.019],
      [0.178, 0.053, 0.03, 0.014]
    ],
    m.amber,
    0.45
  )
  for (const side of [-1, 1]) {
    const grip = profile(
      g,
      [
        [0.04, -0.054],
        [0.082, -0.076],
        [0.112, -0.107],
        [0.085, -0.119],
        [0.02, -0.086],
        [-0.011, -0.05]
      ],
      0.002,
      m.grip,
      0.002,
      [],
      true
    )
    grip.position.x = side * 0.046
    for (let i = 0; i < 4; i++)
      pad(
        g,
        side * 0.049,
        -0.072 - i * 0.009,
        0.046 + i * 0.012,
        0.003,
        0.003,
        0.021,
        m.petrol,
        0.001
      )
    const insert = profile(
      g,
      [
        [-0.28, 0.031],
        [-0.245, 0.042],
        [-0.098, 0.043],
        [-0.096, 0.018],
        [-0.24, -0.003],
        [-0.278, 0.003]
      ],
      0.002,
      m.dark,
      0.002
    )
    insert.position.x = side * 0.047
    for (let j = 0; j < 5; j++)
      pad(g, side * 0.05, 0.024, -0.242 + j * 0.024, 0.002, 0.009, 0.011, m.satin, 0.002)
    for (let i = 0; i < 15; i++)
      pad(g, side * 0.036, 0.061, -0.225 + i * 0.026, 0.002, 0.02, 0.003, m.bronze, 0.001)
    for (const z of [-0.254, -0.039, 0.202]) fastener(g, side * 0.0475, 0.009, z, m)
    pad(g, side * 0.047, -0.004, 0.139, 0.003, 0.019, 0.102, m.grip, 0.004)
  }
  turned(
    g,
    0.02,
    [
      [-0.405, 0.009],
      [-0.405, 0.023],
      [-0.396, 0.026],
      [-0.316, 0.026],
      [-0.3, 0.017],
      [-0.28, 0.017]
    ],
    m.dark
  )
  for (let i = 0; i < 4; i++) {
    const z = -0.39 + i * 0.018
    turned(
      g,
      0.02,
      [
        [z, 0.026],
        [z + 0.002, 0.028],
        [z + 0.005, 0.026]
      ],
      m.satin
    )
  }
  for (const z of [-0.247, 0.158]) {
    shell(
      g,
      [
        [z - 0.007, 0.061, 0.036, 0.018],
        [z + 0.006, 0.061, 0.038, 0.02]
      ],
      m.dark,
      0.45
    )
  }
  pad(g, 0, -0.036, 0.26, 0.101, 0.16, 0.026, m.rubber, 0.009)
  // A raised ring clears the spine.
  for (const z of [-0.081, -0.035]) pad(g, 0, 0.082, z, 0.037, 0.035, 0.022, m.blue, 0.004)
  turned(
    g,
    0.12,
    [
      [-0.102, 0.026],
      [-0.102, 0.032],
      [-0.09, 0.034],
      [-0.023, 0.034],
      [-0.017, 0.031],
      [-0.017, 0.026],
      [-0.102, 0.026]
    ],
    m.blue
  )
  mesh(g, new T.CircleGeometry(0.026, 32), m.lens, 0, 0.12, -0.03)
  ball(g, 0, 0.12, -0.021, 0.0024, 0.0024, 0.001, m.redDot)
  badges(g, -0.048, 0.012, -0.104, ['DRIFT', 'D20 / MARINE'])
}

function breakwater(g, m) {
  const slots = Array.from({ length: 6 }, (_, i) => {
    const z = -0.44 + i * 0.045
    return [
      [z, 0.01],
      [z + 0.008, 0.031],
      [z + 0.032, 0.031],
      [z + 0.025, 0.01]
    ]
  })
  turned(
    g,
    0.019,
    [
      [-0.595, 0.009],
      [-0.595, 0.029],
      [-0.586, 0.031],
      [-0.534, 0.031],
      [-0.526, 0.018],
      [-0.146, 0.018]
    ],
    m.dark
  )
  profile(
    g,
    [
      [-0.474, 0.045],
      [-0.458, -0.028],
      [-0.161, -0.038],
      [-0.14, -0.081],
      [-0.065, -0.086],
      [-0.038, -0.046],
      [0.077, -0.043],
      [0.107, -0.015],
      [0.104, 0.047],
      [0.082, 0.061],
      [-0.452, 0.061]
    ],
    0.072,
    m.sand,
    0.003,
    slots
  )
  profile(
    g,
    [
      [0.079, 0.033],
      [0.256, 0.033],
      [0.31, -0.005],
      [0.312, -0.112],
      [0.283, -0.12],
      [0.209, -0.061],
      [0.087, -0.034]
    ],
    0.059,
    m.sand,
    0.004,
    [
      [
        [0.125, 0.011],
        [0.229, 0.011],
        [0.266, -0.035],
        [0.218, -0.036],
        [0.132, -0.015]
      ]
    ]
  )
  pad(g, 0, -0.05, 0.312, 0.073, 0.136, 0.019, m.rubber, 0.006)
  pad(g, 0, 0.041, 0.192, 0.065, 0.022, 0.117, m.grip, 0.005)
  pad(g, 0, -0.093, 0.045, 0.046, 0.124, 0.05, m.grip, 0.009).rotation.x = -0.3
  pad(g, 0, -0.122, -0.105, 0.055, 0.137, 0.085, m.grip, 0.004).rotation.x = 0.09
  for (let n = 0; n < 4; n++)
    pad(g, 0, -0.098 - n * 0.024, -0.109, 0.057, 0.005, 0.083, m.dark, 0.002)
  guard(g, m)
  for (let i = 0; i < 23; i++)
    pad(g, 0, 0.065, -0.45 + i * 0.024, 0.041, 0.009, 0.013, m.dark, 0.002)
  for (const side of [-1, 1]) {
    pad(g, side * 0.038, 0.014, -0.048, 0.003, 0.012, 0.098, m.recess)
    for (const z of [-0.14, 0.033, 0.078]) fastener(g, side * 0.04, -0.018, z, m)
  }
  for (const side of [-1, 1]) {
    pad(g, side * 0.04, 0.018, 0.079, 0.007, 0.057, 0.025, m.blue, 0.005)
    pad(g, side * 0.041, -0.002, -0.312, 0.006, 0.02, 0.188, m.grip, 0.003)
    for (const z of [-0.37, -0.25]) fastener(g, side * 0.045, -0.002, z, m)
  }
  windowSight(g, m, -0.047, 0.116)
  eyelet(g, m, -0.035, -0.087, 0.29)
  badges(g, -0.039, -0.018, -0.088, ['BREAKWATER', 'BW / 20'])
}

function kestrel(g, m) {
  // Slender sporting profile with a swept wrist and continuous wood fore-end.
  shell(
    g,
    [
      [-0.39, 0.001, 0.019, 0.019],
      [-0.373, -0.008, 0.029, 0.027],
      [-0.184, -0.014, 0.034, 0.033],
      [-0.095, -0.021, 0.034, 0.037],
      [0.025, -0.024, 0.032, 0.038],
      [0.08, -0.052, 0.023, 0.026],
      [0.12, -0.066, 0.024, 0.026],
      [0.174, -0.032, 0.028, 0.039],
      [0.243, -0.026, 0.034, 0.046],
      [0.303, -0.047, 0.034, 0.069]
    ],
    m.cherry
  )
  pad(g, 0, -0.047, 0.308, 0.073, 0.138, 0.014, m.bronze, 0.006)
  turned(
    g,
    0.019,
    [
      [-0.526, 0.008],
      [-0.526, 0.013],
      [-0.403, 0.014],
      [-0.146, 0.018],
      [-0.128, 0.022],
      [0.042, 0.022],
      [0.05, 0.009]
    ],
    m.nickel
  )
  rod(g, [0, -0.007, -0.491], [0, -0.007, -0.248], 0.012, m.blue, 18)
  pad(g, 0, 0.018, -0.035, 0.064, 0.053, 0.158, m.nickel, 0.008)
  for (const z of [-0.362, -0.212]) {
    shell(
      g,
      [
        [z - 0.005, -0.002, 0.03, 0.033],
        [z + 0.005, -0.002, 0.031, 0.034]
      ],
      m.bronze
    )
  }
  guard(g, m)
  pad(g, 0, 0.047, 0.018, 0.047, 0.013, 0.017, m.dark)
  for (const side of [-1, 1]) pad(g, side * 0.015, 0.059, 0.018, 0.008, 0.019, 0.012, m.blue)
  pad(g, 0, 0.044, -0.483, 0.013, 0.04, 0.015, m.dark)
  ball(g, 0, 0.067, -0.482, 0.006, 0.006, 0.009, m.bronze)
  for (const z of [-0.079, -0.002]) fastener(g, -0.033, 0.018, z, m)
  eyelet(g, m, -0.018, -0.093, 0.253)
  badges(g, -0.033, 0.02, -0.04, ['KESTREL', 'K / SPORT'])
}

function sniper(g, m, heavy) {
  const { muzzle, sight } = weaponPose[heavy ? 8 : 7]
  const stock = heavy ? m.grip : m.wood
  if (heavy) {
    // Skeleton chassis, separate raised cheek pad and folded bipod.
    profile(
      g,
      [
        [-0.49, 0.04],
        [-0.485, -0.032],
        [-0.17, -0.055],
        [-0.12, -0.09],
        [-0.047, -0.081],
        [0.041, -0.041],
        [0.119, -0.023],
        [0.128, 0.039]
      ],
      0.079,
      m.olive,
      0.006,
      Array.from({ length: 5 }, (_, i) => {
        const z = -0.456 + i * 0.059
        return [
          [z, 0.002],
          [z + 0.011, 0.025],
          [z + 0.042, 0.025],
          [z + 0.032, 0.002]
        ]
      })
    )
    profile(
      g,
      [
        [0.115, 0.031],
        [0.29, 0.014],
        [0.354, -0.011],
        [0.355, -0.129],
        [0.311, -0.126],
        [0.234, -0.072],
        [0.119, -0.033]
      ],
      0.059,
      m.olive,
      0.005,
      [
        [
          [0.152, 0.008],
          [0.254, -0.012],
          [0.298, -0.051],
          [0.255, -0.055],
          [0.158, -0.021]
        ]
      ]
    )
    shell(
      g,
      [
        [-0.178, 0.043, 0.03, 0.018],
        [-0.161, 0.046, 0.034, 0.019],
        [0.074, 0.046, 0.034, 0.021],
        [0.091, 0.04, 0.029, 0.017]
      ],
      m.blue
    )
    for (let n = 0; n < 13; n++)
      pad(g, 0, 0.068, -0.169 + n * 0.019, 0.042, 0.011, 0.01, m.dark, 0.002)
    for (const side of [-1, 1]) {
      pad(g, side * 0.046, 0.004, -0.078, 0.005, 0.021, 0.132, m.blue, 0.003)
      for (const z of [-0.172, 0.034, 0.091]) fastener(g, side * 0.046, -0.014, z, m)
    }
    pad(g, 0, -0.064, 0.362, 0.082, 0.153, 0.019, m.rubber, 0.008)
    for (const z of [0.181, 0.26]) rod(g, [0, 0.005, z], [0, 0.046, z], 0.008, m.satin, 12)
    pad(g, 0, 0.045, 0.224, 0.077, 0.026, 0.154, m.grip, 0.01)
    for (const side of [-1, 1]) {
      rod(g, [side * 0.042, -0.033, -0.316], [side * 0.052, -0.051, -0.579], 0.009, m.satin, 14)
      pad(g, side * 0.052, -0.051, -0.578, 0.026, 0.027, 0.036, m.rubber)
      fastener(g, side * 0.043, -0.022, -0.314, m)
    }
  } else {
    // A slim walnut comb follows the scout receiver.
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

    // Two woven bands are visible behind the forward-mounted scout optic.
    for (const z of [0.218, 0.248])
      shell(
        g,
        [
          [z, -0.036, 0.035, 0.049],
          [z + 0.016, -0.036, 0.037, 0.052]
        ],
        m.canvas
      )
  }
  pad(g, 0, -0.08, -0.077, 0.047, heavy ? 0.085 : 0.053, 0.087, m.dark, 0.006)
  for (const side of [-1, 1]) {
    for (const z of [-0.11, -0.087, -0.064])
      pad(g, side * 0.024, -0.079, z, 0.004, 0.044, 0.007, m.blue)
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
  if (heavy) {
    turned(
      g,
      0.025,
      [
        [-0.79, 0.011],
        [-0.79, 0.034],
        [-0.784, 0.037],
        [-0.696, 0.037],
        [-0.684, 0.021]
      ],
      m.dark
    )
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++)
        pad(g, side * 0.036, 0.025, -0.771 + i * 0.026, 0.004, 0.017, 0.014, m.recess, 0.003)
    }
  }
  const optic = group(g, 0, 0, heavy ? 0.005 : -0.151)
  const front = heavy ? -0.3 : -0.225,
    rear = heavy ? 0.093 : 0.06,
    bell = heavy ? 0.049 : 0.036,
    waist = 0.025,
    bore = 0.021
  const sMountBottom = 0.022
  const sMountTop = sight - waist + 0.001
  const sMountH = Math.max(0.012, sMountTop - sMountBottom)
  for (const z of [-0.147, 0.001]) {
    pad(optic, 0, sMountBottom + sMountH / 2, z, 0.033, sMountH, 0.023, m.dark)
    turned(
      optic,
      sight,
      [
        [z - 0.009, waist],
        [z - 0.009, 0.03],
        [z + 0.009, 0.03],
        [z + 0.009, waist]
      ],
      m.satin
    )
  }
  turned(
    optic,
    sight,
    [
      [front, bell - 0.005],
      [front, bell],
      [front + 0.047, bell],
      [front + 0.101, waist],
      [rear - 0.064, waist],
      [rear - 0.039, 0.036],
      [rear, 0.036],
      [rear, 0.031],
      [rear - 0.039, 0.031],
      [rear - 0.064, bore],
      [front + 0.101, bore],
      [front + 0.047, bell - 0.005],
      [front, bell - 0.005]
    ],
    m.dark
  )
  mesh(optic, new T.CircleGeometry(0.03, 40), m.lens, 0, sight, rear - 0.012)
  rod(optic, [0, sight + waist - 0.001, -0.068], [0, sight + waist + 0.022, -0.068], 0.015, m.satin, 16)
  for (const z of [rear - 0.01, rear - 0.017, rear - 0.024])
    turned(
      optic,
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
  badges(g, heavy ? -0.047 : -0.039, -0.022, -0.125, [heavy ? 'ATLAS' : 'HARRIER', 'CALDER WORKS'])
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
    m.nickel,
    0.32
  )

  // Concentric dark and polished faces give the short slide a readable muzzle.
  for (const [radius, finish, z] of [
    [0.014, m.dark, -0.1866],
    [0.0105, m.satin, -0.187],
    [0.008, m.recess, -0.1874]
  ]) {
    const face = mesh(g, new T.CircleGeometry(radius, 32), finish, 0, 0.033, z)
    face.rotation.y = Math.PI
  }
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
      m.cherry,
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

function gloves(root, index, m) {
  const isLong = index !== 1
  function hand(side, x, y, z, angle, parent = root) {
    const h = group(parent, x, y, z)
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
    const arm = group(parent, ...cuff.toArray())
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
  if (isLong) {
    const support = [-0.244, 0, -0.209, -0.296, -0.192, -0.305, -0.26, -0.281, -0.358][index]
    if (index === 0) {
      const carbineHand = group(root)
      carbineHand.name = 'CarbineHand'
      hand(-1, -0.034, -0.035, support, -0.4, carbineHand)
    } else {
      hand(-1, -0.034, index === 4 ? -0.064 : -0.035, support, -0.4)
    }
  } else {
    const support = group(root)
    support.name = 'SupportHand'
    hand(-1, -0.026, -0.072, 0.042, -0.38, support)
    ball(support, -0.029, -0.033, 0.017, 0.023, 0.024, 0.075, m.glove).rotation.x = -0.17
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

const silhouettes = [
  carbine,
  pistol,
  switchback,
  longview,
  drift,
  breakwater,
  kestrel,
  (g, m) => sniper(g, m, false),
  (g, m) => sniper(g, m, true)
]

export function weapon(parent, index, hands = false) {
  const key = index + (hands ? '-view' : '-world')
  if (!prototypes.has(key)) {
    const model = new T.Group(),
      finishes = weaponFinishes()
    silhouettes[index](model, finishes)
    if (hands) gloves(model, index, finishes)
    const joints = ['Slide', 'Bolt', 'Mag', 'SupportHand', 'CarbineHand']
      .map((name) => model.getObjectByName(name))
      .filter(Boolean)
    for (const joint of joints) model.remove(joint)
    bake(model)
    model.children.forEach(mapFinish)
    for (const joint of joints) {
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

const nadeMaterials = {}
function nadeMat(key, color, roughness, metalness, emissive = null, emissiveIntensity = 0) {
  if (!nadeMaterials[key]) {
    nadeMaterials[key] = new T.MeshStandardMaterial({
      color,
      roughness,
      metalness,
      envMapIntensity: 1.15,
      ...(emissive ? { emissive: new T.Color(emissive), emissiveIntensity } : {})
    })
  }
  return nadeMaterials[key]
}

// High-craft 3D tactical grenades: Smoke Canister, Stun Flashbang & Frag Bomb (view + world models)
export function grenadeModel(parent, type = 'frag', hands = false) {
  const key = `nade-${type}-${hands ? 'view' : 'world'}`
  if (!prototypes.has(key)) {
    const model = new T.Group()
    const m = weaponFinishes()
    const steel = nadeMat('steel', '#5b666b', 0.34, 0.82)
    const darkMetal = nadeMat('darkMetal', '#262d31', 0.44, 0.72)
    const brass = nadeMat('brass', '#d8b45a', 0.28, 0.88)

    const body = group(model)
    if (type === 'smoke') {
      const canMat = nadeMat('smokeBody', '#384641', 0.56, 0.36)
      const bandMat = nadeMat('smokeBand', '#4fd4c1', 0.4, 0.16, '#238577', 0.45)
      // Cylindrical M18 tactical smoke canister
      mesh(body, new T.CylinderGeometry(0.031, 0.031, 0.122, 16), canMat, 0, 0, 0)
      mesh(body, new T.CylinderGeometry(0.0322, 0.0322, 0.022, 16), bandMat, 0, 0.024, 0)
      mesh(body, new T.CylinderGeometry(0.0322, 0.0322, 0.01, 16), darkMetal, 0, -0.024, 0)
      mesh(body, new T.CylinderGeometry(0.032, 0.032, 0.01, 16), steel, 0, 0.062, 0)
      mesh(body, new T.CylinderGeometry(0.032, 0.032, 0.01, 16), steel, 0, -0.062, 0)
      // Vent holes + fuse assembly
      mesh(body, new T.CylinderGeometry(0.013, 0.015, 0.024, 12), steel, 0, 0.076, 0)
    } else if (type === 'flash') {
      const stunMat = nadeMat('flashBody', '#2a3136', 0.38, 0.72)
      const bandMat = nadeMat('flashBand', '#9cecff', 0.28, 0.25, '#59d4ff', 0.85)
      // Perforated M84 tactical stun canister
      mesh(body, new T.CylinderGeometry(0.028, 0.028, 0.116, 12), stunMat, 0, 0, 0)
      mesh(body, new T.CylinderGeometry(0.0294, 0.0294, 0.016, 12), bandMat, 0, 0.028, 0)
      mesh(body, new T.CylinderGeometry(0.0294, 0.0294, 0.01, 12), bandMat, 0, -0.028, 0)
      mesh(body, new T.CylinderGeometry(0.03, 0.03, 0.014, 12), steel, 0, 0.056, 0)
      mesh(body, new T.CylinderGeometry(0.03, 0.03, 0.014, 12), steel, 0, -0.056, 0)
      mesh(body, new T.CylinderGeometry(0.013, 0.014, 0.024, 12), steel, 0, 0.074, 0)
    } else {
      const fragMat = nadeMat('fragBody', '#313d2f', 0.58, 0.38)
      const bandMat = nadeMat('fragBand', '#ff853d', 0.42, 0.14, '#c74810', 0.55)
      // Classic M67 cast-iron fragmentation sphere with ribs & HE amber band
      const orb = new T.Mesh(new T.SphereGeometry(0.038, 16, 12), fragMat)
      orb.scale.set(1, 1.12, 1)
      body.add(orb)
      mesh(body, new T.TorusGeometry(0.0375, 0.0042, 8, 18), bandMat, 0, 0.01, 0).rotation.x = Math.PI / 2
      mesh(body, new T.TorusGeometry(0.0355, 0.0032, 6, 16), darkMetal, 0, -0.014, 0).rotation.x = Math.PI / 2
      mesh(body, new T.CylinderGeometry(0.015, 0.018, 0.028, 12), steel, 0, 0.052, 0)
    }

    // Spring-loaded safety spoon lever & brass pull-ring pin
    const topY = type === 'frag' ? 0.062 : 0.084
    pad(body, 0.026, topY - 0.036, 0, 0.008, 0.074, 0.016, darkMetal, 0.002).rotation.z = 0.12
    pad(body, 0.014, topY, 0, 0.03, 0.01, 0.018, steel, 0.002)
    const ring = mesh(body, new T.TorusGeometry(0.014, 0.0024, 8, 16), brass, -0.022, topY - 0.004, 0)
    ring.rotation.y = Math.PI * 0.18

    if (hands) {
      // Tactical gloved right hand gripping the canister + left pin-pull hand!
      const rHand = group(model, 0.032, -0.028, 0.026)
      rHand.rotation.set(0.32, -0.22, 0.18)
      ball(rHand, 0, 0, 0.015, 0.036, 0.044, 0.056, m.glove)
      for (let i = 0; i < 4; i++) {
        pad(rHand, -0.024, 0.026 - i * 0.017, -0.018, 0.036, 0.013, 0.024, m.glove, 0.004)
      }
      pad(rHand, -0.01, 0.038, 0.004, 0.016, 0.016, 0.042, m.glove, 0.005)
      // Right forearm sleeve extending down-right off screen
      const rArm = group(rHand, 0.024, -0.055, 0.145)
      rArm.rotation.set(0.45, 0.12, -0.15)
      mesh(rArm, new T.CylinderGeometry(0.044, 0.054, 0.28, 12), m.sleeve, 0, 0, 0).rotation.x = Math.PI / 2

      // Left gloved hand poised near the brass pin ring!
      const pinHand = group(model, -0.068, 0.024, 0.018)
      pinHand.name = 'PinHand'
      pinHand.rotation.set(0.18, 0.32, -0.24)
      ball(pinHand, 0, 0, 0.016, 0.034, 0.04, 0.05, m.glove)
      pad(pinHand, 0.026, 0.014, -0.01, 0.032, 0.013, 0.016, m.glove, 0.004)
      pad(pinHand, 0.022, -0.004, -0.01, 0.03, 0.013, 0.016, m.glove, 0.004)
      const lArm = group(pinHand, -0.048, -0.068, 0.155)
      lArm.rotation.set(0.42, -0.28, 0.25)
      mesh(lArm, new T.CylinderGeometry(0.042, 0.052, 0.28, 12), m.sleeve, 0, 0, 0).rotation.x = Math.PI / 2
    } else {
      // Scale up slightly for clear mid-air silhouette readability + subtle fuse beacon dot
      body.scale.setScalar(1.45)
      const pipCol = type === 'smoke' ? '#58e3cf' : type === 'flash' ? '#c2f6ff' : '#ff6b35'
      const pip = new T.Mesh(
        new T.SphereGeometry(0.024, 8, 6),
        new T.MeshBasicMaterial({ color: new T.Color(pipCol).multiplyScalar(2.4) })
      )
      pip.position.set(0, topY * 1.45 + 0.018, 0)
      model.add(pip)
    }

    prototypes.set(key, model)
  }
  const instance = prototypes.get(key).clone()
  parent.add(instance)
  return instance
}
