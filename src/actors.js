import * as T from 'three'
import { unitBox, unitPlane, unitSphere, cylGeo, group, textured, blobTexture } from './geometry.js'
import { sleeveArt } from './art.js'
import { seeded, angleDelta, clamp } from './random.js'

function loft(rings, sides = 12, squareness = 1) {
  const positions = [],
    uvs = [],
    indices = []
  for (let j = 0; j < rings.length; j++) {
    const [y, rx, rz, oz = 0] = rings[j]
    for (let i = 0; i < sides; i++) {
      const a = ((i + 0.5) * Math.PI * 2) / sides,
        x = Math.cos(a),
        z = Math.sin(a)
      positions.push(
        Math.sign(x) * Math.abs(x) ** squareness * rx,
        y,
        oz + Math.sign(z) * Math.abs(z) ** squareness * rz
      )
      uvs.push(i / sides, j / (rings.length - 1))
    }
  }
  for (let j = 0; j < rings.length - 1; j++)
    for (let i = 0; i < sides; i++) {
      const a = j * sides + i,
        b = j * sides + ((i + 1) % sides)
      indices.push(a, a + sides, b, b, a + sides, b + sides)
    }
  for (let i = 1; i < sides - 1; i++) {
    indices.push(0, i, i + 1)
    const a = (rings.length - 1) * sides
    indices.push(a, a + i + 1, a + i)
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}
const shapes = {
  head: loft(
    [
      [0.015, 0.045, 0.06, 0.013],
      [0.048, 0.076, 0.087, 0.02],
      [0.096, 0.105, 0.104, 0.014],
      [0.16, 0.124, 0.119, 0.002],
      [0.227, 0.128, 0.119, -0.004],
      [0.282, 0.115, 0.106, -0.009],
      [0.316, 0.078, 0.081, -0.012],
      [0.325, 0.025, 0.032, -0.011],
    ],
    14,
    0.88
  ),
  hair: loft(
    [
      [0.186, 0.119, 0.109, -0.014],
      [0.241, 0.134, 0.129, -0.008],
      [0.293, 0.124, 0.118, -0.008],
      [0.328, 0.089, 0.086, -0.012],
      [0.342, 0.047, 0.051, -0.013],
    ],
    14,
    0.9
  ),
  jacket: loft(
    [
      [-0.017, 0.17, 0.126],
      [0.03, 0.196, 0.15],
      [0.15, 0.199, 0.154],
      [0.34, 0.221, 0.153],
      [0.44, 0.237, 0.144],
      [0.499, 0.203, 0.123],
      [0.52, 0.118, 0.1],
    ],
    12,
    0.73
  ),
  tee: loft(
    [
      [0, 0.166, 0.114],
      [0.09, 0.175, 0.126],
      [0.23, 0.173, 0.123],
      [0.36, 0.199, 0.135],
      [0.455, 0.214, 0.119],
      [0.493, 0.176, 0.098],
      [0.51, 0.083, 0.075],
    ],
    12,
    0.78
  ),
  body: loft(
    [
      [-0.012, 0.165, 0.123],
      [0.053, 0.158, 0.113],
      [0.14, 0.132, 0.1],
      [0.249, 0.146, 0.116],
      [0.36, 0.174, 0.131, 0.009],
      [0.431, 0.182, 0.111],
      [0.477, 0.167, 0.097],
      [0.5, 0.08, 0.065],
    ],
    14
  ),
  top: loft(
    [
      [0.187, 0.143, 0.114],
      [0.226, 0.155, 0.121],
      [0.353, 0.182, 0.14, 0.008],
      [0.423, 0.191, 0.121],
      [0.452, 0.166, 0.103],
      [0.472, 0.09, 0.073],
    ],
    14
  ),
  vest: loft(
    [
      [0.028, 0.181, 0.127],
      [0.15, 0.174, 0.132],
      [0.36, 0.205, 0.142],
      [0.45, 0.208, 0.125],
      [0.488, 0.167, 0.105],
    ],
    12,
    0.74
  ),
  hips: loft(
    [
      [-0.124, 0.147, 0.11],
      [-0.061, 0.173, 0.134],
      [0.055, 0.181, 0.131],
      [0.127, 0.153, 0.11],
    ],
    12
  ),
  skirt: loft(
    [
      [-0.244, 0.235, 0.171],
      [-0.202, 0.225, 0.157],
      [0.018, 0.185, 0.145],
      [0.089, 0.16, 0.115],
    ],
    14
  ),
  thigh: loft(
    [
      [-0.455, 0.076, 0.081, 0.004],
      [-0.385, 0.084, 0.089],
      [-0.233, 0.101, 0.105],
      [-0.08, 0.114, 0.121],
      [0.016, 0.1, 0.103],
    ],
    12
  ),
  shin: loft(
    [
      [-0.433, 0.061, 0.065],
      [-0.353, 0.068, 0.069],
      [-0.19, 0.081, 0.089, -0.011],
      [-0.072, 0.086, 0.091, -0.012],
      [0.024, 0.077, 0.078],
    ],
    12
  ),
  arm: loft(
    [
      [-0.291, 0.052, 0.058],
      [-0.238, 0.055, 0.06],
      [-0.113, 0.072, 0.077],
      [-0.025, 0.08, 0.084],
      [0.026, 0.06, 0.067],
    ],
    10
  ),
  sleeve: loft(
    [
      [-0.265, 0.071, 0.076],
      [-0.201, 0.076, 0.08],
      [-0.085, 0.09, 0.094],
      [0.006, 0.098, 0.096],
      [0.063, 0.064, 0.065],
    ],
    10
  ),
  fore: loft(
    [
      [-0.255, 0.04, 0.038],
      [-0.156, 0.047, 0.048],
      [-0.057, 0.06, 0.06],
      [0.018, 0.049, 0.052],
    ],
    10
  ),
  shoe: loft(
    [
      [-0.061, 0.086, 0.143, 0.052],
      [-0.032, 0.088, 0.146, 0.055],
      [0.015, 0.084, 0.137, 0.054],
      [0.056, 0.07, 0.107, 0.025],
      [0.087, 0.06, 0.069, -0.012],
    ],
    12,
    0.65
  ),
  hand: loft(
    [
      [-0.128, 0.034, 0.026, 0.012],
      [-0.099, 0.046, 0.033, 0.009],
      [-0.036, 0.048, 0.034],
      [0.007, 0.035, 0.028],
    ],
    10,
    0.8
  ),
  curl: new T.IcosahedronGeometry(0.5, 1),
}
// The hairline follows the forehead, temples, and lower nape.
const capVertices = shapes.hair.attributes.position
for (let i = 0; i < capVertices.count; i++) {
  const y = capVertices.getY(i),
    z = capVertices.getZ(i),
    nape = clamp((0.11 - z) / 0.23, 0, 1)
  capVertices.setY(i, y - Math.max(0, (0.29 - y) / 0.104) * (0.016 + 0.067 * nape))
}
shapes.hair.computeVertexNormals()
const skinTones = [
  '#ba7755',
  '#834b37',
  '#d8a080',
  '#965e49',
  '#e0aa86',
  '#794c3c',
  '#c78c66',
  '#a76d51',
]
const hairTones = [
  '#211c24',
  '#392c2a',
  '#161820',
  '#653d2b',
  '#c39762',
  '#2a2024',
  '#69364c',
  '#201e26',
]
const tops = [
  '#d76a84',
  '#6064a2',
  '#47b7ad',
  '#e59250',
  '#e4d0ad',
  '#383849',
  '#a94ea6',
  '#427fa6',
  '#b0b754',
  '#af3f57',
]
const pants = ['#343547', '#28283b', '#4a5261', '#413d55', '#392e3c', '#5b5868', '#262934']
const sharedMat = new T.MeshPhongMaterial({ color: 0xffffff, specular: 0x1d1c26, shininess: 21 })
let patchMaterial
function alter(hex, scale) {
  return new T.Color(hex).multiplyScalar(scale)
}
const tau = Math.PI * 2
const accessorySphere = new T.SphereGeometry(0.5, 8, 6)
class PoseRoot extends T.Group {
  updateMatrixWorld() {
    // Crowd.ship computes each visible rig once for all rendering passes.
  }
}

// Visible instances are packed at the start of each buffer on every update.
function uploadVisible(attribute, count) {
  if (!count) return
  attribute.clearUpdateRanges()
  if (count < attribute.count) attribute.addUpdateRange(0, count * attribute.itemSize)
  attribute.needsUpdate = true
}

export class Crowd {
  constructor(scene) {
    this.scene = scene
    this.parts = new Map()
    this.actors = []
    this.nodes = new PoseRoot()
    scene.add(this.nodes)
  }
  part(parent, geo, color, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
    const node = group(parent, x, y, z)
    node.scale.set(sx, sy, sz)
    if (!this.parts.has(geo)) this.parts.set(geo, [])
    this.parts.get(geo).push({ node, color: new T.Color(color), actor: this.actors.length })
    return node
  }
  add(opts) {
    const actor = new Character(this, opts)
    this.actors.push(actor)
    return actor
  }
  prepare() {
    this.batches = []
    for (const [geo, parts] of this.parts) {
      const mesh = new T.InstancedMesh(geo, sharedMat, parts.length)
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
      mesh.frustumCulled = false
      mesh.castShadow = true
      mesh.receiveShadow = true
      for (let i = 0; i < parts.length; i++) {
        const part = parts[i]
        mesh.setColorAt(i, part.color)
        if (part.node !== this.actors[part.actor].skirt) {
          part.node.updateMatrix()
          part.node.matrixAutoUpdate = false
        }
      }
      this.scene.add(mesh)
      this.batches.push({ parts, mesh, visibleMatrices: [] })
    }
    this.shadows = new T.InstancedMesh(
      unitPlane,
      new T.MeshBasicMaterial({
        map: blobTexture(),
        color: 0x05040c,
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
      }),
      this.actors.length
    )
    this.shadows.frustumCulled = false
    this.shadows.renderOrder = 1
    this.scene.add(this.shadows)
    this.shadowDummy = new T.Object3D()
    this.shadowDummy.rotation.x = -Math.PI / 2
    this.ship(true)
  }
  animate(dt, time, beat, amp, camera, driving) {
    const pos = camera.position,
      yaw = camera.rotation.y,
      sin = Math.sin(yaw),
      cos = Math.cos(yaw),
      width = Math.tan((camera.fov * Math.PI) / 360) * camera.aspect
    for (const a of this.actors) {
      const dx = a.root.position.x - pos.x,
        dz = a.root.position.z - pos.z,
        depth = -dx * sin - dz * cos
      a.root.visible =
        !a.absent && !(driving && a.role === 'player') &&
        depth > -2.2 &&
        depth < 90 &&
        Math.abs(dx * cos - dz * sin) < Math.max(depth, 0) * width + 2.7
      if (a.root.visible) a.update(dt, time, beat, amp)
    }
    this.ship()
  }
  ship(dirty = false) {
    let n = 0
    for (const a of this.actors) {
      if (a.drawn !== a.root.visible) {
        a.drawn = a.root.visible
        dirty = true
      }
      if (!a.drawn) continue
      a.root.updateWorldMatrix(false, true)
      const d = this.shadowDummy
      d.position.copy(a.root.position)
      d.position.y += 0.013
      d.scale.set(1.1 + a.speed * 0.035, 0.7, 1)
      d.updateMatrix()
      this.shadows.setMatrixAt(n++, d.matrix)
    }
    this.shadows.count = n
    uploadVisible(this.shadows.instanceMatrix, n)
    for (const { parts, mesh, visibleMatrices } of this.batches) {
      if (dirty) {
        visibleMatrices.length = 0
        for (const part of parts) {
          if (!this.actors[part.actor].drawn) continue
          mesh.setColorAt(visibleMatrices.length, part.color)
          visibleMatrices.push(part.node.matrixWorld)
        }
        mesh.count = visibleMatrices.length
        uploadVisible(mesh.instanceColor, mesh.count)
      }
      for (let i = 0; i < visibleMatrices.length; i++) mesh.setMatrixAt(i, visibleMatrices[i])
      uploadVisible(mesh.instanceMatrix, mesh.count)
    }
  }
}

export class Character {
  constructor(
    crowd,
    {
      id = 0,
      x = 0,
      z = 0,
      y = 0,
      turn = 0,
      role = 'guest',
      anim = 'idle',
      name = '',
      style = id % 3,
      scale = 1,
      feminine = id % 2 === 0,
    }
  ) {
    const r = seeded(id * 567 + 78),
      hero = role === 'player',
      cop = role === 'police',
      dj = role === 'dj',
      dealer = role === 'dealer',
      bar = role === 'bar'
    this.id = id
    this.name = name
    this.role = role
    this.anim = anim
    this.style = style
    this.speed = 0
    this.phase = r() * tau
    this.gait = r() * tau
    this.root = group(crowd.nodes, x, y, z)
    this.root.rotation.y = turn
    this.lastAngle = turn
    this.root.scale.setScalar(scale * (hero ? 1.035 : 0.93 + r() * 0.13))
    this.feminine = !hero && !cop && !dj && !dealer && !bar && feminine
    const fem = this.feminine,
      jacket = hero || (!fem && !cop && !dealer && !bar && id % 3 === 0)
    const skin = hero ? '#a87456' : skinTones[id % skinTones.length],
      hair = hero ? '#201c22' : hairTones[(id * 3 + 2) % hairTones.length]
    const top = hero
      ? '#3b4a58'
      : cop
        ? '#293d5b'
        : dealer
          ? '#f0e2cb'
          : bar
            ? '#353642'
            : dj
              ? '#3f3a4c'
              : tops[(id * 3) % tops.length]
    const trouser = hero
      ? '#303644'
      : cop
        ? '#293249'
        : dealer
          ? '#292738'
          : bar
            ? '#322d3b'
            : pants[(id * 3 + 2) % pants.length]
    const shoe = hero ? '#d9d1b9' : cop ? '#252635' : id % 3 ? '#c9c1c1' : '#292631',
      trim = hero ? '#dec99f' : alter(top, 0.65)
    const part = (...args) => crowd.part(...args)
    const b = (p, x, y, z, w, h, d, col) => part(p, unitBox, col, x, y, z, w, h, d)
    const el = (p, x, y, z, w, h, d, col) => part(p, accessorySphere, col, x, y, z, w, h, d)
    const disk = (p, x, y, z, w, h, d, col) => part(p, cylGeo(1, 12), col, x, y, z, w, h, d)
    const line = (p, a, end, wide, col) => {
      const delta = new T.Vector3(...end).sub(new T.Vector3(...a)),
        q = part(
          p,
          cylGeo(1, 6),
          col,
          (a[0] + end[0]) * 0.5,
          (a[1] + end[1]) * 0.5,
          (a[2] + end[2]) * 0.5,
          wide,
          delta.length(),
          wide
        )
      q.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), delta.normalize())
      return q
    }
    this.hips = group(this.root, 0, 0.952, 0)
    part(this.hips, shapes.hips, trouser)
    this.torso = group(this.hips, 0, 0.045, 0)
    if (fem) {
      part(this.torso, shapes.body, skin)
      part(this.torso, shapes.top, top)
    } else part(this.torso, jacket ? shapes.jacket : shapes.tee, top)
    if (jacket) {
      disk(this.torso, 0, 0.006, 0, 0.363, 0.055, 0.257, alter(top, 0.55))
      disk(this.torso, 0, 0.494, 0, 0.222, 0.074, 0.202, trim)
      line(this.torso, [0, 0.035, 0.145], [0, 0.465, 0.137], 0.012, '#bcb1a2')
      for (const s of [-1, 1]) {
        line(this.torso, [s * 0.096, 0.16, 0.145], [s * 0.166, 0.26, 0.128], 0.012, trim)
        line(this.torso, [s * 0.092, 0.443, -0.131], [s * 0.21, 0.402, -0.127], 0.022, trim)
      }
    }
    if (hero) {
      patchMaterial ||= textured(sleeveArt(), 0.96, true)
      const badge = new T.Mesh(unitPlane, patchMaterial)
      badge.position.set(0, 0.257, -0.155)
      badge.rotation.y = Math.PI
      badge.scale.set(0.391, 0.389, 1)
      this.torso.add(badge)
    }
    if (hero) {
      for (const side of [-1, 1]) {
        const seam = b(this.torso, side * 0.184, 0.229, -0.112, 0.014, 0.292, 0.011, '#647780')
        seam.rotation.z = -side * 0.065
        line(
          this.torso,
          [side * 0.176, 0.039, -0.09],
          [side * 0.142, 0.094, -0.135],
          0.012,
          '#c89c87'
        )
      }
      for (let k = 0; k < 4; k++)
        b(this.torso, 0, -0.014 + k * 0.014, -0.129, 0.264, 0.003, 0.007, '#69757a')
    }
    if (cop || dealer || bar) {
      part(this.torso, shapes.vest, cop ? '#273445' : bar ? '#766252' : '#63394e')
      if (cop) {
        b(this.torso, 0.111, 0.353, 0.136, 0.047, 0.062, 0.017, '#eac877')
        b(this.torso, -0.12, 0.31, 0.14, 0.075, 0.024, 0.009, '#d0d7cc')
        b(this.torso, -0.157, 0.424, 0.118, 0.055, 0.081, 0.042, '#171e2a')
        b(this.torso, 0, 0.297, -0.143, 0.24, 0.078, 0.006, '#525c6c')
      } else if (dealer) {
        b(this.torso, 0, 0.413, 0.143, 0.041, 0.134, 0.012, '#241c30')
        b(this.torso, 0, 0.466, 0.126, 0.111, 0.037, 0.028, '#261e31')
      }
    }
    disk(this.hips, 0, 0.061, 0, 0.351, 0.042, 0.255, cop ? '#1c1d26' : alter(trouser, 0.63))
    b(this.hips, 0, 0.061, 0.13, 0.047, 0.034, 0.012, '#a9a1a1')
    if (fem && id % 4 === 0) this.skirt = part(this.hips, shapes.skirt, alter(top, 0.75))
    this.head = group(this.torso, 0, 0.515, 0)
    disk(this.head, 0, 0.019, 0, 0.117, 0.137, 0.117, skin)
    const face = group(this.head, 0, 0.045, 0)
    part(face, shapes.head, skin)
    for (const s of [-1, 1]) {
      el(face, s * 0.121, 0.155, -0.001, 0.045, 0.076, 0.047, skin)
      el(face, s * 0.049, 0.17, 0.11, 0.046, 0.016, 0.012, '#dbbfab')
      el(face, s * 0.048, 0.17, 0.117, 0.017, 0.019, 0.009, '#292333')
      const brow = b(face, s * 0.052, 0.193, 0.109, 0.053, 0.011, 0.009, hair)
      brow.rotation.z = s * 0.09
    }
    el(face, 0, 0.145, 0.12, 0.041, 0.06, 0.048, skin)
    el(face, 0, 0.096, 0.114, 0.051, 0.011, 0.009, alter(skin, 0.6))
    part(face, shapes.hair, hair)
    const hairstyle = hero ? 0 : id % 6
    this.hairNode = group(face, 0, 0.237, -0.074)
    if (!cop && (hero || hairstyle === 0 || hairstyle === 3)) {
      const count = hairstyle === 3 ? 48 : 46,
        rad = hairstyle === 3 ? 0.156 : 0.119
      for (let i = 0; i < count; i++) {
        const a = i * 2.39996,
          h = (i + 0.5) / count,
          rr = rad * Math.sqrt(1 - h * h)
        const size = (hairstyle === 3 ? 0.065 : 0.043) + r() * 0.027
        part(
          face,
          shapes.curl,
          alter(hair, 0.85 + r() * 0.25),
          Math.cos(a) * rr,
          0.265 + h * (hairstyle === 3 ? 0.113 : 0.064),
          Math.sin(a) * rr - 0.012,
          size,
          size * 0.91,
          size
        )
      }
    } else if (!cop && (hairstyle === 1 || hairstyle === 4)) {
      el(face, 0, 0.284, -0.085, 0.22, 0.2, 0.19, hair)
      if (hairstyle === 1) {
        el(this.hairNode, 0, -0.084, -0.058, 0.117, 0.255, 0.124, hair)
        el(this.hairNode, 0.014, -0.203, -0.084, 0.081, 0.114, 0.085, hair)
      } else el(face, 0, 0.354, -0.092, 0.164, 0.135, 0.15, hair)
    } else if (!cop) {
      for (let k = 0; k < 7; k++) {
        const a = (k / 6) * Math.PI
        const lock = el(
          this.hairNode,
          0.117 * Math.cos(a),
          -0.06,
          -0.016 - 0.058 * Math.sin(a),
          0.072,
          0.22 + 0.1 * r(),
          0.08,
          hair
        )
        lock.rotation.z = 0.09 * Math.cos(a)
      }
    }
    if (cop || dj || (!fem && id % 9 === 7)) {
      if (dj) {
        for (const s of [-1, 1]) el(face, s * 0.14, 0.176, -0.005, 0.065, 0.109, 0.087, '#aab2bf')
        const headband = el(face, 0, 0.269, -0.005, 0.282, 0.148, 0.052, '#565666')
        headband.rotation.z = 0.06
      } else {
        el(face, 0, 0.262, -0.006, 0.277, 0.139, 0.258, cop ? '#23344d' : alter(top, 0.6))
        el(face, 0, 0.23, 0.102, 0.239, 0.026, 0.163, '#292b39')
        if (cop) b(face, 0, 0.262, 0.123, 0.044, 0.038, 0.015, '#e2bd71')
      }
    }
    if (hero || dj || id % 7 === 1) {
      for (const s of [-1, 1]) {
        b(face, s * 0.055, 0.171, 0.119, 0.091, 0.039, 0.012, '#302b45')
        b(face, s * 0.114, 0.172, 0.061, 0.008, 0.012, 0.117, '#aba59d')
      }
      b(face, 0, 0.173, 0.125, 0.033, 0.011, 0.012, '#bfb0a1')
    }
    this.charm = group(
      fem ? face : this.torso,
      fem ? 0.124 : 0.167,
      fem ? 0.137 : 0.096,
      fem ? 0.006 : -0.081
    )
    if (fem) {
      el(this.charm, 0, -0.045, 0, 0.022, 0.083, 0.021, '#f3ce96')
      el(this.charm, 0, -0.087, 0, 0.031, 0.032, 0.025, '#ecd3b0')
      for (const s of [-1, 1])
        line(this.torso, [s * 0.078, 0.463, 0.077], [0, 0.365, 0.145], 0.009, '#e8c799')
    } else {
      line(this.charm, [0, 0, 0], [0.015, -0.126, 0.015], 0.013, hero ? '#e0b37d' : '#b0a4ae')
      b(this.charm, 0.019, -0.145, 0.013, 0.038, 0.067, 0.011, hero ? '#e29260' : alter(top, 0.8))
    }
    if (hero) {
      // A two-link bandanna hangs from the belt and follows the player's momentum.
      this.tail = group(this.hips, -0.143, 0.062, -0.1)
      this.tailTip = group(this.tail, -0.016, -0.116, -0.022)
      const knot = el(this.tail, 0, 0, 0, 0.074, 0.062, 0.068, '#c66863')
      knot.rotation.z = 0.29
      const cloth = b(this.tail, -0.008, -0.061, -0.013, 0.077, 0.13, 0.018, '#b95757')
      cloth.rotation.x = 0.16
      cloth.rotation.z = -0.12
      const end = b(this.tailTip, -0.01, -0.061, -0.01, 0.062, 0.137, 0.015, '#d27562')
      end.rotation.z = -0.17
      for (let i = 0; i < 2; i++) {
        const seam = b(
          this.tailTip,
          -0.014,
          -0.077 - i * 0.021,
          -0.02,
          0.065,
          0.008,
          0.009,
          '#ecc496'
        )
        seam.rotation.z = -0.17
      }
    }
    this.legs = []
    this.arms = []
    for (const s of [-1, 1]) {
      const bare = fem && id % 4 === 0,
        legCol = bare ? skin : trouser
      const thigh = group(this.hips, s * 0.106, -0.001, 0),
        knee = group(thigh, 0, -0.443, 0),
        ankle = group(knee, 0, -0.426, 0)
      part(thigh, shapes.thigh, legCol, 0, 0, 0, bare ? 0.87 : 1, 1, bare ? 0.89 : 1)
      part(knee, shapes.shin, bare ? skin : trouser, 0, 0, 0, bare ? 0.85 : 1, 1, bare ? 0.89 : 1)
      part(ankle, shapes.shoe, shoe, 0, -0.006, 0)
      disk(ankle, 0, -0.061, 0.052, 0.177, 0.027, 0.281, hero ? '#8d7d78' : '#66616b')
      for (let k = 0; k < 3; k++)
        b(ankle, 0, 0.052 - k * 0.007, 0.055 + k * 0.022, 0.084, 0.008, 0.008, '#d7d0bf')
      if (hero || cop) {
        b(thigh, s * 0.096, -0.18, -0.002, 0.041, 0.151, 0.141, alter(trouser, 1.24))
        b(thigh, s * 0.119, -0.126, 0, 0.009, 0.032, 0.145, alter(trouser, 1.45))
      }
      if (hero || (!bare && id % 3 === 0)) {
        disk(knee, 0, -0.395, 0, 0.129, 0.045, 0.14, alter(trouser, 0.83))
        line(thigh, [s * 0.1, -0.072, -0.04], [s * 0.08, -0.38, -0.028], 0.01, alter(trouser, 1.55))
        line(
          knee,
          [s * 0.076, -0.055, -0.03],
          [s * 0.058, -0.362, -0.024],
          0.007,
          alter(trouser, 1.42)
        )
      }
      this.legs.push({ thigh, knee, ankle, s })
      const arm = group(this.torso, s * (fem ? 0.177 : 0.213), fem ? 0.427 : 0.444, 0),
        elbow = group(arm, 0, -0.264, 0),
        wrist = group(elbow, 0, -0.244, 0)
      part(arm, shapes.arm, skin)
      if (!fem) {
        part(arm, shapes.sleeve, top, 0, 0.001, 0, 1, jacket ? 1 : 0.61, 1)
        if (jacket) {
          if (hero) {
            const shoulder = part(arm, shapes.sleeve, '#b5ad98', 0, 0.011, 0, 1.028, 0.426, 1.035)
            shoulder.rotation.z = s * 0.03
          }
          disk(arm, 0, -0.117, 0, 0.181, 0.027, 0.181, trim)
          disk(arm, 0, -0.16, 0, 0.17, 0.013, 0.171, hero ? '#d47268' : trim)
          part(elbow, shapes.fore, top, 0, 0, 0, 1.28, 1, 1.25)
          disk(elbow, 0, -0.225, 0, 0.103, 0.051, 0.1, alter(top, 0.55))
        }
      }
      if (!jacket) part(elbow, shapes.fore, skin)
      if (hero) {
        disk(elbow, 0, -0.2, 0, 0.114, 0.014, 0.111, '#b9a282')
        b(arm, s * 0.083, -0.164, 0.011, 0.017, 0.053, 0.077, '#aa6158')
        for (let j = 0; j < 3; j++)
          b(arm, s * 0.094, -0.15 - j * 0.012, 0.011, 0.008, 0.004, 0.063, '#eac3a0')
      }
      if (s === 1 || fem)
        disk(elbow, 0, -0.205, 0, 0.091, 0.025, 0.086, s === 1 ? '#cdbb96' : '#d9518f')
      part(wrist, shapes.hand, skin)
      const thumb = el(wrist, -s * 0.032, -0.054, 0.024, 0.033, 0.07, 0.033, skin)
      thumb.rotation.z = -s * 0.35
      this.arms.push({ arm, elbow, wrist, s })
    }
    this.spring = 0
    this.springV = 0
    this.sideSpring = 0
    this.sideV = 0
    this.bob = 0
    this.prevBob = 0
    this.prevVelocity = 0
    this.prevY = this.root.position.y
    this.prevX = this.root.position.x
    this.prevZ = this.root.position.z
    this.oldVX = 0
    this.oldVZ = 0
    this.tipAngle = 0
    this.tipV = 0
  }
  update(dt, time, beat, amp = 1) {
    const p = this.inStep ? 0 : this.phase,
      anim = this.anim,
      dance = anim === 'dance',
      walk = anim === 'walk',
      mix = dance ? amp : 0
    const beatAngle = beat * tau + (this.role === 'player' ? 0 : p * 0.22),
      sway = Math.sin(beatAngle * 0.5 + p)
    const step = walk ? Math.sin(this.gait) : 0,
      pulse = dance ? (1 - Math.cos(beatAngle)) * 0.5 : 0
    this.gait += dt * (this.speed * 2.8 + 1.5)
    const idle = Math.sin(time * 1.8 + p)
    const shuffle = this.style === 2
    this.bob = walk
      ? -0.025 + Math.abs(step) * 0.04
      : dance
        ? -0.065 + pulse * 0.082 * mix
        : idle * 0.006
    this.hips.position.set(
      dance ? sway * (shuffle ? 0.101 : 0.057) : step * 0.016,
      0.95 + this.bob,
      dance ? 0.025 * Math.sin(beatAngle) : 0
    )
    this.hips.rotation.set(
      dance ? -0.065 + 0.048 * Math.cos(beatAngle) : walk ? 0.04 : 0,
      dance ? 0.19 * sway : step * 0.069,
      dance ? 0.064 * sway : step * 0.02
    )
    this.torso.rotation.set(
      dance ? 0.083 + 0.09 * Math.sin(beatAngle + 0.4) : walk ? 0.085 : idle * 0.015,
      dance ? -0.32 * sway : -step * 0.128,
      dance ? -0.135 * sway : idle * 0.014
    )
    const flinch = Math.max(0, (this.flinchUntil ?? 0) - time) / 0.8
    this.torso.rotation.x -= 0.4 * flinch
    const yaw = this.root.rotation.y
    const lean = (this.recoilX || 0) * Math.sin(yaw) + (this.recoilZ || 0) * Math.cos(yaw)
    const sideLean = (this.recoilX || 0) * Math.cos(yaw) - (this.recoilZ || 0) * Math.sin(yaw)
    const brace = Math.min(1, Math.hypot(lean, sideLean) * 2.4)
    this.hips.position.y -= 0.09 * brace
    this.hips.position.x += 0.12 * sideLean
    this.torso.rotation.x += lean * 0.8
    this.torso.rotation.z -= sideLean
    const cheer = anim === 'cheer', clap = anim === 'clap'
    const bounce = (1 - Math.cos(beatAngle)) * 0.5
    if (cheer || clap) this.hips.position.y -= bounce * (cheer ? 0.105 : 0.035)
    this.head.rotation.set(
      dance ? 0.05 + 0.16 * Math.sin(beatAngle - 0.45) : walk ? 0.025 * step : idle * 0.024,
      dance ? 0.22 * Math.sin(beatAngle * 0.25 + p) : 0.099 * Math.sin(time * 0.57 + p),
      dance ? 0.077 * sway : 0
    )
    this.legs.forEach(({ thigh, knee, ankle, s }) => {
      const swing = step * s
      thigh.rotation.x = walk
        ? -0.59 * swing
        : dance
          ? -0.145 -
            0.16 * pulse +
            (shuffle ? 0.19 * Math.sin(beatAngle + p + s) : 0.052 * s * sway)
          : -0.045
      thigh.rotation.z = s * (dance ? 0.12 + 0.09 * (0.5 + 0.5 * sway * s) : walk ? 0.042 : 0.07)
      knee.rotation.x = walk
        ? 0.08 + 0.73 * Math.max(0, -swing)
        : dance
          ? 0.25 + 0.2 * pulse + 0.08 * s * sway
          : 0.08
      if (cheer || clap) {
        thigh.rotation.x -= 0.24 * bounce
        knee.rotation.x += 0.48 * bounce
      }
      // Catch weight on one foot and bend the knee on the side of the contact.
      const catchStep = brace * (s * sideLean > 0 ? 1 : 0.5)
      thigh.rotation.x -= 0.32 * catchStep
      thigh.rotation.z += s * 0.17 * catchStep
      knee.rotation.x += 0.56 * catchStep
      ankle.rotation.x = -(thigh.rotation.x + knee.rotation.x) * 0.83
      ankle.rotation.z = -thigh.rotation.z * 0.5
    })
    this.arms.forEach(({ arm, elbow, wrist, s }) => {
      let ax = -0.05,
        az = s * (0.1 + idle * 0.015),
        ex = -0.16,
        ay = 0
      if (walk) {
        ax = 0.6 * step * s - 0.12
        az = s * 0.11
        ex = -0.3 - 0.35 * Math.max(0, -step * s)
      }
      if (dance) {
        const high = this.style === 1 || (this.style === 0 && s === 1)
        ax = high ? -0.66 - 0.3 * Math.cos(beatAngle * 0.5 + p + s) : -0.36 + 0.34 * sway * s
        az =
          s *
          (high
            ? 1.86 + 0.64 * Math.sin(beatAngle * 0.5 + p + s * 0.5)
            : 0.43 + 0.34 * (0.5 + 0.5 * Math.sin(beatAngle + p + s)))
        ex = high
          ? -1.0 + 0.38 * Math.cos(beatAngle + p)
          : -0.86 - 0.4 * Math.sin(beatAngle * 0.5 + p + s)
        ay = s * 0.23 * sway
      }
      if (anim === 'dj') {
        const lift = s === 1 && Math.sin(beatAngle / 16) > 0.44
        ax = lift ? -0.72 : -0.7 + 0.13 * Math.sin(beatAngle * 0.5 + s)
        ex = lift ? -0.74 : -0.53 - 0.12 * Math.cos(beatAngle + s)
        az = s * (lift ? 2.3 + 0.23 * Math.sin(beatAngle) : 0.29)
      }
      if (anim === 'deal') {
        ax = -0.37 + 0.06 * idle
        ex = -0.78
        az = s * 0.15
      }
      if (anim === 'talk') {
        ax = -0.31 + 0.25 * Math.sin(time * 3 + s)
        ex = -0.6 - 0.3 * Math.cos(time * 2 + p)
        az = s * 0.28
      }
      if (clap) {
        ax = -0.94
        ay = s * (0.13 - 0.65 * bounce)
        az = s * (0.45 - 0.8 * bounce)
        ex = -1.07
      }
      if (cheer) {
        ax = -0.5 - 0.24 * bounce
        az = s * (2.32 + 0.56 * bounce)
        ex = -0.48 - 0.34 * (1 - bounce)
      }
      if (anim === 'five' && s === (this.role === 'player' ? 1 : -1)) {
        const lift = this.five || 0
        ax -= 1.45 * lift
        az += s * 0.11 * lift
        ex -= 0.97 * lift
      }
      az += s * 0.42 * brace
      ax -= 0.54 * brace
      ex -= 0.38 * brace
      if (this.armed && s === -1) {
        ax = -1.19
        az = -0.25
        ex = -0.33
        ay = 0.07
      }
      if (flinch > 0) {
        ax -= 0.8 * flinch
        az += s * 0.48 * flinch
        ex -= 0.6 * flinch
      }
      arm.rotation.set(ax, ay, az)
      elbow.rotation.set(ex, 0, s * (dance ? 0.2 : 0.035))
      wrist.rotation.set(
        dance ? 0.25 * Math.sin(beatAngle + s) : 0,
        0,
        dance ? 0.2 * Math.cos(beatAngle + s) : 0
      )
    })
    const h = Math.max(dt, 0.001),
      pos = this.root.position
    const vy = (this.bob - this.prevBob + pos.y - this.prevY) / h,
      acceleration = clamp((vy - this.prevVelocity) / h, -28, 28)
    const vx = (pos.x - this.prevX) / h,
      vz = (pos.z - this.prevZ) / h,
      ax = clamp((vx - this.oldVX) / h, -22, 22),
      az = clamp((vz - this.oldVZ) / h, -22, 22)
    const ca = Math.cos(this.root.rotation.y),
      sa = Math.sin(this.root.rotation.y),
      sideForce = ax * ca - az * sa,
      forwardForce = ax * sa + az * ca
    this.prevX = pos.x
    this.prevY = pos.y
    this.prevZ = pos.z
    this.oldVX = vx
    this.oldVZ = vz
    const turnRate = clamp(angleDelta(this.lastAngle, this.root.rotation.y) / h, -8, 8)
    this.prevBob = this.bob
    this.prevVelocity = vy
    this.lastAngle = this.root.rotation.y
    // Damped, substepped inertial response to head motion and changes of direction.
    const sub = Math.max(1, Math.ceil(dt * 100)),
      d = dt / sub
    for (let i = 0; i < sub; i++) {
      this.springV +=
        (-70 * this.spring -
          7.7 * this.springV -
          acceleration * 0.64 -
          forwardForce * 0.73 +
          (dance ? 3.5 * sway : 0)) *
        d
      this.spring = clamp(this.spring + this.springV * d, -0.59, 0.59)
      this.sideV +=
        (-54 * this.sideSpring -
          6.7 * this.sideV -
          turnRate * 2.1 -
          sideForce * 0.84 +
          sway * mix * 6) *
        d
      this.sideSpring = clamp(this.sideSpring + this.sideV * d, -0.58, 0.58)
      this.tipV += ((this.spring - this.tipAngle) * 57 - this.tipV * 6.4) * d
      this.tipAngle += this.tipV * d
    }
    if (this.tail) {
      this.tail.rotation.set(0.14 + this.spring * 0.84, 0, 0.1 + this.sideSpring)
      this.tailTip.rotation.set(this.tipAngle * 0.89, 0, -this.sideSpring * 0.53)
    }
    if (this.skirt) {
      this.skirt.rotation.set(this.spring * 0.15, 0, this.sideSpring * 0.16)
      this.skirt.scale.z = 1 + Math.abs(this.spring) * 0.09
    }
    this.hairNode.rotation.set(this.spring, 0, this.sideSpring)
    this.charm.rotation.set(
      -this.spring * 0.83,
      0,
      this.sideSpring * 1.55 + (dance ? 0.12 * Math.sin(beatAngle - 0.5) : 0)
    )
  }
}
