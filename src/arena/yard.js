import * as T from 'three'
import { bake, box, group, panel, rod, sign, solid } from '../geometry.js'
import { canvasSurface } from '../art.js'
import { seeded } from '../random.js'
import { quayPaving, weatheredPaint } from './quay-materials.js'
import {
  deploymentBay,
  dispatchCabin,
  harbor,
  harborWater,
  quayFloor,
  powerCabinet,
  signalBridge,
  turbineHall
} from './dockworks.js'
import { covers, yard } from '../../shared/arena.js'

const paints = { oxide: '#b25235', teal: '#377673', bone: '#c5b898' }
const steel = solid('#35444a'),
  rust = solid('#a34d2f'),
  concrete = solid('#aaa798')
const warm = solid('#e7b45f'),
  rail = solid('#566066'),
  dark = solid('#303b3d')
const skins = new Map()

function skin(paint, end) {
  const key = paint + end
  if (skins.has(key)) return skins.get(key)
  const map = canvasSurface(end ? 384 : 1024, 384, (c, w, h) => {
    const random = seeded(w + paint.charCodeAt(0))
    c.fillStyle = paints[paint]
    c.fillRect(0, 0, w, h)
    const grain = c.createLinearGradient(0, 0, 0, h)
    grain.addColorStop(0, '#ffebc31c')
    grain.addColorStop(0.18, '#321c1400')
    grain.addColorStop(1, '#27231d54')
    c.fillStyle = grain
    c.fillRect(0, 0, w, h)
    const spacing = end ? 42 : 33
    for (let x = 9; x < w; x += spacing) {
      c.fillStyle = '#0e1d2240'
      c.fillRect(x, 12, spacing * 0.32, h - 24)
      c.fillStyle = '#10202435'
      c.fillRect(x, 13, 3, h - 26)
      c.fillStyle = '#fff3cb36'
      c.fillRect(x + spacing * 0.32, 13, 3, h - 26)
    }
    c.fillStyle = paint === 'bone' ? '#404f4d' : '#e8dfc6'
    c.textAlign = 'left'
    if (end) {
      c.font = '800 27px Condensed, sans-serif'
      c.fillText('PCDU  042 619', 202, 65)
      c.font = '600 13px Barlow, sans-serif'
      c.fillText('CALDER  /  PORT AUTHORITY', 202, 85)
      c.fillStyle = '#162a2c'
      c.fillRect(83, 240, 37, 25)
      c.fillStyle = '#e4b650'
      c.fillRect(86, 243, 31, 19)
      c.fillStyle = '#25313280'
      c.fillRect(w / 2 - 2, 0, 5, h)
    } else {
      c.font = 'italic 800 74px Condensed, sans-serif'
      c.fillText(
        paint === 'bone' ? 'NORTH LINE' : paint === 'teal' ? 'CALDER' : 'MERIDIAN',
        74,
        192
      )
      c.font = '600 19px Barlow, sans-serif'
      c.fillText(
        paint === 'oxide' ? 'M A R I N E    F R E I G H T' : 'P O R T   A U T H O R I T Y',
        80,
        221
      )
      c.font = '800 29px Condensed, sans-serif'
      c.fillText('PCDU', w - 180, 65)
      c.fillText(paint === 'teal' ? '287106' : '042619', w - 180, 100)
      for (let i = 0; i < 3; i++) c.fillRect(w - 176 + i * 26, h - 69, 15, 21)
    }
    for (let i = 0; i < w * 4; i++) {
      c.fillStyle = i % 3 ? '#352e2726' : '#ffe8b93b'
      c.fillRect(random() * w, random() * h, 0.5 + random() * 5, 0.6 + random() * 2)
    }
    for (let i = 0; i < w / 8; i++) {
      c.fillStyle = '#593c2a30'
      c.fillRect(random() * w, 0, 0.8 + random() * 2, random() ** 3 * 100)
    }
  })
  const mat = new T.MeshLambertMaterial({ map })
  skins.set(key, mat)
  return mat
}

// Pressed steel alternates between broad flat ribs and recessed channels. The
// raised crest follows the cover boundary so the player's view agrees with hits.
function corrugatedFace(p, face, w, d, h, paint) {
  const points = [],
    uv = [],
    indices = []
  const ribs = Math.round(w / 0.32),
    pitch = w / ribs
  const section = [
    [0, 0],
    [0.17, -0.036],
    [0.43, -0.036],
    [0.6, 0],
    [1, 0]
  ]
  for (let i = 0; i < ribs; i++) {
    for (let j = 0; j < section.length - 1; j++) {
      const offset = points.length / 3
      const [a, za] = section[j],
        [b, zb] = section[j + 1]
      const xa = (i + a) * pitch - w / 2,
        xb = (i + b) * pitch - w / 2
      points.push(
        face * xa,
        0.061,
        face * (d / 2 + za),
        face * xb,
        0.061,
        face * (d / 2 + zb),
        face * xa,
        h - 0.06,
        face * (d / 2 + za),
        face * xb,
        h - 0.06,
        face * (d / 2 + zb)
      )
      uv.push((i + a) / ribs, 0, (i + b) / ribs, 0, (i + a) / ribs, 1, (i + b) / ribs, 1)
      indices.push(offset, offset + 1, offset + 2, offset + 1, offset + 3, offset + 2)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(indices)
  g.computeVertexNormals()
  p.add(new T.Mesh(g, skin(paint, false)))
}
export function container(parent, x, y, z, w, d, h, paint, distant = false) {
  const p = group(parent, x, y, z)
  if (d > w) {
    ;[w, d] = [d, w]
    p.rotation.y = Math.PI / 2
  }
  const body = solid(paints[paint])
  box(p, 0, h / 2, 0, w, h, distant ? d : d - 0.085, body)
  for (const face of [-1, 1]) {
    if (distant)
      panel(p, 0, h / 2, face * (d / 2 + 0.008), w, h, skin(paint, false), face === 1 ? 0 : Math.PI)
    else corrugatedFace(p, face, w, d, h, paint)
    panel(p, face * (w / 2 + 0.008), h / 2, 0, d, h, skin(paint, true), (face * Math.PI) / 2)
    if (distant) continue
    for (const yy of [0.07, h - 0.07]) box(p, 0, yy, (face * d) / 2, w + 0.04, 0.14, 0.09, body)
    for (const zz of [-0.35, -0.16, 0.16, 0.35]) {
      const xx = face * (w / 2 + 0.035)
      box(p, xx, h / 2, zz * d, 0.055, h * 0.95, 0.046, rail)
      box(p, xx + face * 0.03, h * 0.34, zz * d + 0.085, 0.05, 0.055, 0.19, dark)
    }
    for (const edge of [-1, 1]) {
      box(p, (face * w) / 2, h / 2, (edge * d) / 2, 0.12, h, 0.12, body)
      for (const yy of [0.1, h - 0.1])
        box(p, (face * w) / 2, yy, (edge * d) / 2, 0.22, 0.2, 0.2, rail)
    }
  }
  for (let xx = 0.36 - w / 2; !distant && xx < w / 2; xx += 0.44)
    box(p, xx, h + 0.012, 0, 0.065, 0.035, d * 0.94, body)
}
export function coverPaint(crate) {
  const random = seeded(crate ? 281 : 911)
  const map = canvasSurface(512, 256, (c, w, h) => {
    c.fillStyle = crate ? '#a28a65' : '#b0b0a1'
    c.fillRect(0, 0, w, h)
    if (crate) {
      for (let y = 0; y < h; y += 42.5) {
        c.fillStyle = '#3d332e'
        c.fillRect(0, y, w, 2.5)
        c.fillStyle = '#e2c39b'
        c.fillRect(0, y + 3, w, 1)
      }
    } else {
      c.fillStyle = '#c39250'
      c.fillRect(0, 16, w, 43)
      c.save()
      c.beginPath()
      c.rect(0, 16, w, 43)
      c.clip()
      c.fillStyle = '#373e3b'
      for (let x = -50; x < w; x += 86) {
        c.beginPath()
        c.moveTo(x, 59)
        c.lineTo(x + 36, 59)
        c.lineTo(x + 80, 16)
        c.lineTo(x + 44, 16)
        c.fill()
      }
      c.restore()
      c.font = '800 23px Condensed,sans-serif'
      c.fillStyle = '#555e57'
      c.fillText('PC  /  QUAY', 35, 182)
    }
    for (let i = 0; i < 4500; i++) {
      c.fillStyle = i % 2 ? '#503e2d24' : '#f9ead130'
      c.fillRect(random() * w, random() * h, random() * (crate ? 48 : 4), 0.5 + random() * 2)
    }
  })
  return new T.MeshLambertMaterial({ map })
}
export function crane(parent, x, z, scale, yaw) {
  const c = group(parent, x, 0, z)
  c.scale.setScalar(scale)
  c.rotation.y = yaw
  const paint = solid('#bc603b'),
    light = solid('#d07c4d')
  for (const a of [-1, 1])
    for (const b of [-1, 1]) {
      rod(c, [a * 5, 0, b * 4], [a * 3.2, 15, b * 3], 0.44, paint)
      box(c, a * 5, 0.75, b * 4, 1.4, 1.5, 2.7, steel)
      rod(c, [a * 4.7, 3, b * 3.8], [-a * 3.4, 12.8, b * 3], 0.18, paint)
    }
  box(c, 0, 14.6, 0, 8.6, 1.7, 7.4, paint)
  box(c, -2.3, 17, 0, 3.6, 3, 4.1, light)
  box(c, 3.7, 14.4, 2.6, 1.9, 2.3, 2.2, solid('#e8c79a'))
  box(c, 3.7, 14.7, 3.72, 1.5, 0.86, 0.02, steel)
  for (const side of [-1, 1]) {
    const zz = side * 1.22
    rod(c, [-6, 18, zz], [21, 24, zz], 0.16, paint)
    rod(c, [-6, 19.8, zz], [21, 25.4, zz], 0.15, light)
    rod(c, [-3, 18, zz], [0, 27, zz], 0.19, paint)
    rod(c, [0, 27, zz], [18, 24, zz], 0.047, steel)
    for (let j = 0; j < 12; j++) {
      const xx = -6 + j * 2.25,
        yy = 18 + j * 0.5
      rod(c, [xx, yy, zz], [xx + 2.25, yy + 2.05, zz], 0.075, light)
      rod(c, [xx, yy + 1.75, zz], [xx, yy, zz], 0.072, light)
    }
    rod(c, [20.7, 24, zz], [20.7, 9, zz], 0.032, steel)
  }
  box(c, 20.7, 8.9, 0, 4.4, 0.52, 2.8, warm)
}
function sky(scene) {
  const mesh = new T.Mesh(
    new T.SphereGeometry(185, 40, 24),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      vertexShader:
        'varying vec3 vDir; void main(){vDir=position;vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position=clip.xyww;}',
      fragmentShader: `varying vec3 vDir;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.545);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
      void main(){vec3 d=normalize(vDir),s=normalize(vec3(-.65,.49,-.66));float h=max(d.y,0.);
      vec3 col=mix(vec3(.85,.64,.43),vec3(.15,.34,.49),smoothstep(-.06,.74,h));
      vec2 p=d.xz/(h+.23)*2.; float cloud=noise(p*2.)*.53+noise(p*4.)*.29+noise(p*9.)*.13+noise(p*21.)*.05;
      col=mix(col,vec3(.89,.79,.65),smoothstep(.49,.74,cloud)*smoothstep(.015,.2,h)*.79);
      float sun=max(dot(d,s),0.);col+=vec3(.64,.38,.12)*pow(sun,42.)+vec3(.85,.78,.51)*smoothstep(.9993,.9997,sun);
      gl_FragColor=vec4(col,1.);
      #include <colorspace_fragment>
      }`
    })
  )
  mesh.renderOrder = -10
  scene.add(mesh)
}

export function dockLighting(scene, extent = 39) {
  scene.fog = new T.FogExp2('#bcbeb5', 0.009)
  sky(scene)
  scene.add(new T.HemisphereLight('#dcebf5', '#9d9380', 1.5))
  const sun = new T.DirectionalLight('#ffdbac', 2.16)
  sun.position.set(-34, 26, -35).multiplyScalar(extent / 39)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, {
    left: -extent,
    right: extent,
    top: extent + 4,
    bottom: -extent,
    near: 1,
    far: (115 * extent) / 39
  })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.bias = -0.00035
  sun.shadow.normalBias = 0.025
  scene.add(sun)
}
export function buildYard(scene, gl) {
  dockLighting(scene)
  const p = group(scene),
    random = seeded(617)
  const floor = box(scene, 37, -0.13, 0, 115.2, 0.25, 165, quayPaving())
  floor.receiveShadow = true
  box(p, -20.38, -1.45, 0, 0.55, 2.92, 56, concrete)
  box(p, -16, -1.63, -44, 88, 3.1, 29, concrete)
  box(p, -30, -1.33, -61, 128, 2.75, 4.5, rail)
  quayFloor(p)
  const lines = solid('#b6a076'),
    seams = solid('#4f5050')
  for (const side of [-1, 1]) {
    for (let z = -20; z <= 20; z += 4) box(p, side * 7.5, 0.006, z, 0.12, 0.018, 1.65, lines)
    const parapet = side < 0 ? 0.44 : 1.18
    box(p, side * (yard.x + 0.28), parapet / 2, 0, 0.56, parapet, yard.z * 2 + 1.1, concrete)
    box(p, 0, 1.38, side * (yard.z + 0.28), yard.x * 2, 2.76, 0.56, concrete)
    for (let z = -yard.z; z <= yard.z; z += 3.65) {
      box(p, side * (yard.x + 0.25), parapet + 0.54, z, 0.095, 1.08, 0.11, rail)
      box(p, side * (yard.x + 0.24), parapet + 1.06, z + 1.8, 0.047, 0.06, 3.65, rail)
      box(p, side * (yard.x + 0.24), parapet + 0.52, z + 1.8, 0.047, 0.04, 3.65, rail)
    }
    for (let x = 1 - yard.x; x < yard.x; x += 3) {
      box(p, x, 1.38, side * (yard.z - 0.005), 0.035, 2.73, 0.025, seams)
      box(p, x, 0.26, side * (yard.z - 0.03), 2.82, 0.34, 0.04, x % 2 ? warm : dark)
    }
    sign(
      p,
      side === 1 ? 'EMBER   /   SOUTH' : 'TIDE   /   NORTH',
      0,
      1.62,
      side * (yard.z - 0.05),
      6.2,
      0.65,
      '#414c4b',
      side === 1 ? Math.PI : 0,
      { brightness: 0.9 }
    )
  }
  const wood = coverPaint(true),
    stripe = coverPaint(false)
  for (const b of covers) {
    if (b.landmark === 'dispatch') dispatchCabin(p, b)
    else if (b.landmark === 'bay') deploymentBay(p, b)
    else if (b.landmark === 'power') powerCabinet(p, b)
    else if (paints[b.paint]) container(p, b.x, 0, b.z, b.w, b.d, b.h, b.paint)
    else if (b.paint === 'crate') {
      const frame = solid('#5a5446'),
        face = solid('#a48d67')
      box(p, b.x, b.h / 2, b.z, b.w, b.h, b.d, face)
      for (const s of [-1, 1]) {
        panel(p, b.x, b.h / 2, b.z + s * (b.d / 2 + 0.005), b.w, b.h, wood, s > 0 ? 0 : Math.PI)
        panel(p, b.x + s * (b.w / 2 + 0.005), b.h / 2, b.z, b.d, b.h, wood, (s * Math.PI) / 2)
        box(p, b.x + s * b.w * 0.33, b.h / 2, b.z, 0.085, b.h + 0.05, b.d + 0.045, frame)
        for (const yy of [0.1, b.h - 0.1])
          box(p, b.x, yy, b.z + (s * b.d) / 2, b.w, 0.14, 0.07, frame)
      }
      for (const side of [-1, 1]) {
        rod(
          p,
          [b.x - b.w * 0.44, 0.16, b.z + side * (b.d / 2 + 0.025)],
          [b.x + b.w * 0.44, b.h - 0.16, b.z + side * (b.d / 2 + 0.025)],
          0.068,
          face,
          4
        )
      }
      panel(p, b.x + 0.18, b.h * 0.6, b.z + b.d / 2 + 0.008, 0.46, 0.34, solid('#dacfb0'))
    } else {
      box(p, b.x, b.h / 2, b.z, b.w, b.h, b.d, concrete)
      for (const s of [-1, 1])
        panel(p, b.x, b.h / 2, b.z + s * (b.d / 2 + 0.008), b.w, b.h, stripe, s > 0 ? 0 : Math.PI)
    }
  }
  const tide = harborWater(scene, gl, harbor(p))
  turbineHall(p)
  signalBridge(p)
  // The working port continues beyond the playable quay.
  for (let i = 0; i < 32; i++) {
    const x = -47 + (i % 8) * 12.2,
      z = -30 - Math.floor(i / 8) * 6
    const palette = ['teal', 'bone', 'oxide']
    for (let level = 0, count = 1 + Math.floor(random() * 3); level < count; level++)
      container(p, x, level * 3.15, z, 11.7, 3.4, 3.15, palette[Math.floor(random() * 3)], true)
  }
  for (const side of [-1, 1]) {
    for (const z of [-20, 17]) {
      rod(p, [side * (yard.x + 2), 0, z], [side * (yard.x + 2), 11, z], 0.13, steel)
      box(p, side * (yard.x + 2), 11, z, 2.35, 0.27, 0.64, steel)
      box(p, side * (yard.x + 2), 10.84, z + 0.02, 2.15, 0.08, 0.6, solid('#e4d9b7'))
    }
  }
  crane(p, 11, -34, 1.03, 0.17)
  crane(p, -37, -51, 1.3, -0.46)
  crane(p, 43, 31, 0.94, 2.75)
  const ridge = new T.Shape()
  ridge.moveTo(-92, -4)
  for (let z = -92; z <= 92; z += 3)
    ridge.lineTo(z, 2.6 + 2.8 * Math.sin(z * 0.059) + 1.85 * Math.cos(z * 0.125) + random() * 0.9)
  ridge.lineTo(92, -4)
  ridge.closePath()
  const hills = new T.Mesh(
    new T.ShapeGeometry(ridge),
    new T.MeshLambertMaterial({ color: '#718681', side: T.DoubleSide })
  )
  hills.rotation.y = Math.PI / 2
  hills.position.x = -88
  scene.add(hills)
  for (let i = 0; i < 36; i++) {
    const x = 27 + random() * 58,
      z = -67 + random() * 124,
      h = 3 + random() ** 2 * 16
    box(p, x, h / 2 - 0.3, z, 4 + random() * 7, h, 5.4, solid('#80908b'))
  }
  bake(p, true)
  p.traverse((o) => {
    if (!o.isMesh) return
    o.castShadow = o.receiveShadow = true
    // Boxes already carry face normals. Use them even at glancing camera angles.
    if (o.material.userData.batch === 'matte' || o.material.userData.batch === 'metal')
      o.material = weatheredPaint(o.material)
    if (o.material.isMeshPhongMaterial) o.material.flatShading = false
  })
  return tide
}
