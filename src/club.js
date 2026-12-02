import * as T from 'three'
import {
  solid,
  neon,
  textured,
  box,
  ball,
  cylinder,
  rod,
  group,
  panel,
  sign,
  bake,
  flare,
  point,
  reflectiveFloor,
  bounds,
  put,
  unitPlane,
} from './geometry.js'
import { canvasSurface, eclipseArt, roughTexture } from './art.js'
import { Crowd } from './actors.js'
import { ClubFloor } from './club-floor.js'
import { clubCast, clubReach, socialDistance, dropEnergy } from '../shared/club.js'
import { seeded } from './random.js'
import { tiles } from './surface-materials.js'

export { clubPlaces } from '../shared/places.js'
import { clubPlaces } from '../shared/places.js'
const iron = solid('#303442', 'metal'),
  dark = solid('#282333'),
  black = solid('#171925'),
  steel = solid('#888396', 'metal'),
  velvet = solid('#71344f'),
  leather = solid('#382e46'),
  gold = solid('#b69b77', 'metal')
const pink = neon('#ff3898', 2.6),
  cyan = neon('#45e7ff', 2.2),
  amber = neon('#ffb26a', 2.4),
  violet = neon('#8c65ff', 2.3)
function trussX(p, from, to, y, z, depth = 0.33) {
  for (const h of [0, depth])
    for (const d of [-depth / 2, depth / 2])
      rod(p, [from, y + h, z + d], [to, y + h, z + d], 0.029, steel)
  const count = Math.ceil((to - from) / 0.7),
    w = (to - from) / count
  for (let i = 0; i < count; i++)
    for (const d of [-depth / 2, depth / 2])
      rod(
        p,
        [from + i * w, y + (i % 2) * depth, z + d],
        [from + (i + 1) * w, y + ((i + 1) % 2) * depth, z + d],
        0.021,
        steel
      )
}
function trussZ(p, x, y, from, to) {
  const g = group(p, x, y, to)
  g.rotation.y = Math.PI / 2
  trussX(g, 0, to - from, 0, 0)
}
function speakerSkin() {
  return canvasSurface(256, 512, (c, w, h) => {
    c.fillStyle = '#242434'
    c.fillRect(0, 0, w, h)
    c.strokeStyle = '#525468'
    c.lineWidth = 4
    c.strokeRect(5, 5, w - 10, h - 10)
    for (const [x, y, r] of [
      [128, 146, 87],
      [128, 355, 90],
    ]) {
      let g = c.createRadialGradient(x - 10, y - 10, 3, x, y, r)
      for (const [s, v] of [
        [0, '#404453'],
        [0.21, '#15151d'],
        [0.27, '#757583'],
        [0.31, '#1b1a27'],
        [0.69, '#3f3c4c'],
        [0.74, '#1d1c29'],
        [0.84, '#595969'],
        [0.9, '#14131e'],
        [1, '#434450'],
      ])
        g.addColorStop(s, v)
      c.fillStyle = g
      c.beginPath()
      c.arc(x, y, r, 0, Math.PI * 2)
      c.fill()
    }
    c.fillStyle = '#12131b7d'
    for (let y = 8; y < h - 6; y += 6)
      for (let x = 8 + (y % 12 ? 3 : 0); x < w - 6; x += 6) c.fillRect(x, y, 2.6, 2.4)
    c.fillStyle = '#c8c0b4'
    c.fillRect(111, 467, 34, 8)
  })
}
function sofa(p, x, z, rot = 0) {
  const g = group(p, x, 0, z)
  g.rotation.y = rot
  box(g, 0, 0.24, 0, 3.36, 0.3, 1.14, dark)
  box(g, 0, 0.39, 0, 3.42, 0.12, 1.12, leather)
  for (let i = -1; i <= 1; i++) {
    box(g, i * 1.07, 0.52, -0.03, 1.03, 0.2, 1.02, velvet)
    const back = box(g, i * 1.07, 0.851, -0.47, 1.03, 0.66, 0.23, velvet)
    back.rotation.x = -0.095
  }
  for (const s of [-1, 1]) box(g, s * 1.68, 0.62, 0, 0.18, 0.48, 1.16, leather)
  box(g, 0, 0.28, 0.565, 3.2, 0.025, 0.02, neon('#ff558b', 1.3))
}
function stool(p, x, z, colliders) {
  cylinder(p, x, 0.07, z, 0.49, 0.11, iron)
  cylinder(p, x, 0.45, z, 0.091, 0.8, steel)
  cylinder(p, x, 0.88, z, 0.53, 0.13, velvet, 1, 20)
  const center = p.localToWorld(new T.Vector3(x, 0, z))
  colliders.addCircle(center.x, center.z, 0.265)
}
function barRoom(p, colliders, r) {
  const g = group(p, -13.6, 0, 1.15)
  g.rotation.y = Math.PI / 2
  box(g, 0, 2.52, -0.04, 9.5, 4.8, 0.2, iron)
  box(g, 0, 2.15, 0.09, 8.8, 2.76, 0.12, solid('#61404d', 'metal'))
  for (let tier = 0; tier < 3; tier++) {
    const y = 1.09 + tier * 0.77
    box(g, 0, y, 0.27, 8.6, 0.09, 0.58, steel)
    box(g, 0, y - 0.056, 0.565, 8.58, 0.032, 0.022, amber)
    for (let i = 0; i < 20; i++) {
      const x = -4.01 + i * 0.422 + (r() - 0.5) * 0.16,
        h = 0.21 + r() * 0.19,
        z = 0.34 + r() * 0.11
      const col = ['#296d5d', '#805a31', '#9c493f', '#7a8293', '#304a6f'][Math.floor(r() * 5)]
      const bm = solid(col, 'metal')
      cylinder(g, x, y + 0.04 + h * 0.5, z, 0.114 + r() * 0.038, h, bm, 0.87, 8)
      cylinder(g, x, y + h + 0.115, z, 0.061, 0.17, bm, 0.75, 8)
      cylinder(g, x, y + h + 0.196, z, 0.054, 0.038, gold)
      box(
        g,
        x,
        y + h * 0.51 + 0.04,
        z + 0.062,
        0.071,
        0.093,
        0.011,
        solid(i % 3 ? '#c6ac92' : '#987a73')
      )
    }
  }
  sign(g, 'ECLIPSE   BAR', 0, 3.98, 0.15, 5.2, 0.68, '#ffc28b', 0, { italic: true })
  box(g, 0, 0.63, 2.83, 9.5, 1.24, 1.04, leather)
  box(g, 0, 1.295, 2.83, 9.8, 0.095, 1.22, solid('#8c7581', 'metal'))
  box(g, 0, 1.19, 3.36, 9.57, 0.047, 0.036, amber)
  for (let i = -21; i <= 21; i++) box(g, i * 0.215, 0.66, 3.361, 0.034, 1, 0.05, gold)
  for (let i = -3; i <= 3; i += 2) {
    const z = 2.4
    const x = -13.6 + 3.96
    stool(p, x, 1.15 - i * 1.13, colliders)
    cylinder(g, i, 0.13 + 1.32, z, 0.23, 0.25, solid('#b9a798', 'metal'), 1.18, 10)
  }
  colliders.add(-10.77, 1.15, 1.1, 9.6)
}
function tableRoom(p, colliders) {
  const table = group(p, 10.92, 0, -1.1)
  table.rotation.y = -1.16
  const felt = new T.MeshLambertMaterial({ color: '#1a7663', map: tiles.felt }),
    rail = solid('#513649'),
    brass = solid('#b58b56', 'metal')
  for (const x of [-0.97, 0.97]) {
    cylinder(table, x, 0.45, 0, 0.29, 0.82, brass)
    cylinder(table, x, 0.075, 0, 0.58, 0.1, iron)
  }
  const top = cylinder(table, 0, 1.012, 0, 3.34, 0.193, rail, 1, 64)
  top.scale.z *= 0.6
  const rim = cylinder(table, 0, 1.116, 0, 3.19, 0.016, brass, 1, 64)
  rim.scale.z *= 0.59
  const surface = cylinder(table, 0, 1.132, 0, 3.05, 0.019, felt, 1, 64)
  surface.scale.z *= 0.575
  const cloth = canvasSurface(640, 320, (c, w, h) => {
    c.strokeStyle = '#e7d49c'
    c.lineWidth = 3
    c.beginPath()
    c.ellipse(320, -22, 284, 202, 0, 0, Math.PI)
    c.stroke()
    c.fillStyle = '#eee1b0'
    c.textAlign = 'center'
    c.font = 'italic 800 40px Condensed'
    c.fillText('BLACKJACK', 320, 103)
    c.font = '600 16px Barlow'
    c.fillText('PAYS   3   TO   2', 320, 132)
    for (let i = 0; i < 5; i++) {
      c.save()
      c.translate(112 + i * 104, 178 + Math.sin((i * Math.PI) / 4) * 50)
      c.rotate((i - 2) * -0.23)
      c.strokeRect(-27, -20, 54, 40)
      c.restore()
    }
  })
  const decal = put(table, unitPlane, textured(cloth, 1.25, true), 0, 1.147, 0, 2.56, 1.22, 1)
  decal.rotation.x = -Math.PI / 2
  for (let k = 0; k < 6; k++)
    for (let j = 0; j < 3 + (k % 3); j++)
      cylinder(
        table,
        -0.59 + k * 0.12,
        1.16 + j * 0.022,
        -0.4,
        0.098,
        0.023,
        k % 2 ? pink : cyan,
        1,
        12
      )
  for (let i = 0; i < 3; i++) {
    const card = box(table, 0.6 + i * 0.11, 1.163, 0.14, 0.114, 0.013, 0.169, solid('#f1e5d6'))
    card.rotation.y = i * 0.2
  }
  for (let i = 0; i < 3; i++) {
    const a = 0.45 + i * 1.12
    stool(table, 1.91 * Math.cos(a), 1.36 * Math.sin(a), colliders)
  }
  sign(p, 'BLACKJACK', 13.54, 3.54, -1.1, 5.44, 0.86, '#8bffdf', -Math.PI / 2, { italic: true })
  const fixture = group(p, 10.92, 3.48, -1.1)
  cylinder(fixture, 0, 0, 0, 1.15, 0.2, iron, 0.57, 32)
  cylinder(fixture, 0, -0.111, 0, 0.96, 0.026, neon('#ffdb9c', 2.6))
  rod(fixture, [0, 0.1, 0], [0, 3.55, 0], 0.027, steel)
  colliders.add(10.92, -1.1, 2.22, 3.3)
}
function disco(scene, x, y, z) {
  const mat = new T.ShaderMaterial({
    uniforms: { time: { value: 0 } },
    vertexShader: `varying vec2 vUv;varying vec3 wp;void main(){vUv=uv;wp=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}`,
    fragmentShader: `varying vec2 vUv;varying vec3 wp;uniform float time;
    void main(){vec2 tile=vec2(36.,19.);vec2 cell=floor(vUv*tile);vec2 ang=(cell+.5)/tile*vec2(6.283185,3.141593);
    float angle=ang.x+time*.14;vec3 n=vec3(-cos(angle)*sin(ang.y),-cos(ang.y),sin(angle)*sin(ang.y));
    vec3 ray=reflect(normalize(wp-cameraPosition),n);float nse=fract(sin(dot(cell,vec2(94.22,28.35)))*4135.23);
    vec3 col=vec3(.10,.105,.16)+vec3(.25,.26,.33)*pow(nse,2.);
    col+=vec3(.87,.72,.77)*pow(abs(ray.y),4.)+vec3(1.8,.12,.56)*pow(max(0.,ray.x),6.)+vec3(.03,.9,1.45)*pow(max(0.,-ray.x),7.);
    col+=vec3(2.6,2.5,2.3)*pow(max(0.,dot(ray,normalize(vec3(.1,.45,1.)))),32.);
    vec2 f=fract(vUv*tile);vec2 edge=min(f,1.-f);col*=.44+.56*smoothstep(.02,.12,min(edge.x,edge.y));gl_FragColor=vec4(col,1.);}`,
  })
  const ballMesh = new T.Mesh(new T.SphereGeometry(0.71, 48, 30), mat)
  ballMesh.position.set(x, y, z)
  scene.add(ballMesh)
  return mat.uniforms.time
}
const down = new T.Vector3(0, -1, 0)
function spotlightRig(scene, p, x, y, z, color, aim, phase, long = false) {
  const base = group(p, x, y, z)
  cylinder(base, 0, 0, 0, 0.46, 0.16, iron)
  for (const s of [-1, 1]) box(base, s * 0.211, -0.22, 0, 0.075, 0.42, 0.14, black)
  const source = group(scene, x, y - 0.28, z)
  const head = cylinder(source, 0, 0, 0, 0.329, 0.39, black, 0.88, 14)
  cylinder(source, 0, -0.202, 0, 0.266, 0.015, neon(color, 4), 1, 16)
  const length = long ? 16 : 12,
    cone = new T.CylinderGeometry(long ? 1.65 : 1.12, 0.068, length, 36, 1, true)
  cone.rotateZ(Math.PI)
  cone.translate(0, -length * 0.5 - 0.21, 0)
  const m = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.FrontSide,
    uniforms: { tint: { value: new T.Color(color) }, strength: { value: 0.32 } },
    vertexShader: `varying vec2 vUv;varying vec3 nrm;varying vec3 eye;void main(){vUv=uv;vec4 mv=modelViewMatrix*vec4(position,1.);eye=normalize(-mv.xyz);nrm=normalize(normalMatrix*normal);gl_Position=projectionMatrix*mv;}`,
    fragmentShader: `varying vec2 vUv;varying vec3 nrm;varying vec3 eye;uniform vec3 tint;uniform float strength;void main(){
    float f=pow(clamp(1.-vUv.y,0.,1.),1.6);float slices=.70+.22*pow(sin(vUv.x*69.)*.5+.5,2.);float edge=pow(max(.0,dot(normalize(nrm),normalize(eye))),1.06);
    gl_FragColor=vec4(tint,f*strength*slices*edge);}`,
  })
  source.add(new T.Mesh(cone, m))
  flare(source, 0, -0.232, 0, color, 1.15, 0.53)
  return { source, m, aim, phase, x, y, z, vec: new T.Vector3(), home: new T.Color(color), head }
}
function laserFan(scene, x, y, z, side, col) {
  const pos = []
  for (let i = 0; i < 8; i++) {
    pos.push(0, 0, 0, side * (6.4 + i * 0.58), -1.5 + i * 0.33, 10.5 + i * 0.5)
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  const m = new T.LineBasicMaterial({
    color: col,
    transparent: true,
    opacity: 0.28,
    blending: T.AdditiveBlending,
    depthWrite: false,
  })
  const fan = new T.LineSegments(g, m)
  fan.position.set(x, y, z)
  scene.add(fan)
  return fan
}
export function createClub() {
  const scene = new T.Scene(),
    architecture = group(scene),
    r = seeded(25),
    colliders = bounds()
  scene.background = new T.Color('#191023')
  scene.fog = new T.FogExp2('#211329', 0.024)
  const p = architecture
  const floor = reflectiveFloor(scene, 28.4, 25.6)
  const wallGrain = roughTexture([61, 50, 69])
  wallGrain.wrapS = wallGrain.wrapT = T.RepeatWrapping
  wallGrain.repeat.set(5, 2)
  const wall = new T.MeshPhongMaterial({ map: wallGrain, specular: 0x1e1d25, shininess: 13 }),
    trim = solid('#51405a', 'metal')
  box(p, 0, 3.74, -12.55, 28.2, 7.6, 0.36, wall)
  box(p, 0, 3.74, 12.55, 28.2, 7.6, 0.36, wall)
  for (const s of [-1, 1]) {
    box(p, s * 13.95, 3.73, 0, 0.35, 7.58, 25.2, wall)
    for (let k = 0; k <= 25; k++) {
      box(p, s * 13.72, 2.5, -12.15 + k * 0.97, 0.23, 4.96, 0.088, trim)
    }
    box(p, s * 13.64, 4.74, 0, 0.13, 0.074, 24.9, s < 0 ? pink : cyan)
    box(p, s * 13.65, 0.2, 0, 0.09, 0.039, 24.9, s < 0 ? amber : violet)
    for (const z of [-10.6, -5.7, 5.7, 10.7]) {
      box(p, s * 13.49, 3.54, z, 0.47, 7.08, 0.58, iron)
      box(p, s * 13.23, 3.22, z, 0.028, 5.45, 0.092, s < 0 ? pink : cyan)
    }
  }
  box(p, 0, 7.48, 0, 28.5, 0.27, 25.5, black)
  for (let i = -10; i <= 10; i++) box(p, i * 1.3, 7.23, 0, 0.093, 0.18, 25.1, iron)
  for (let k = 0; k < 4; k++) {
    const z = -10.38 + k * 5.7
    trussX(p, -13.55, 13.55, 6.74, z)
  }
  for (const x of [-7.6, 7.6]) trussZ(p, x, 6.85, -11.8, 12.0)
  // Suspended luminous strips trace the ceiling toward the stage.
  for (const x of [-10.9, -7.15, 7.15, 10.9])
    for (let i = 0; i < 5; i++)
      box(p, x, 7.17, -9 + i * 4.44, 0.055, 0.045, 3.57, x < 0 ? violet : cyan)
  box(p, 0, 0.414, -10.02, 18.4, 0.825, 4.88, black)
  box(p, 0, 0.835, -10.0, 18.45, 0.052, 4.91, iron)
  box(p, 0, 0.68, -7.557, 18.4, 0.046, 0.034, pink)
  box(p, 0, 0.155, -7.557, 18.4, 0.033, 0.03, violet)
  for (let i = -17; i <= 17; i++) box(p, i * 0.513, 0.4, -7.55, 0.016, 0.39, 0.02, steel)
  colliders.add(0, -10.06, 18.4, 4.97)
  const art = eclipseArt(),
    visuals = { beat: { value: 0 }, track: { value: 0 } }
  const ledVert =
    'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}'
  const ledWall = new T.ShaderMaterial({
    uniforms: { ...visuals, artwork: { value: art } },
    vertexShader: ledVert,
    fragmentShader: `varying vec2 v;uniform sampler2D artwork;uniform float beat;uniform float track;
    void main(){float pulse=.5+.5*cos(beat*6.283);vec3 c=texture2D(artwork,v).rgb;
    float sweep=exp(-17.*abs(fract(v.x*.71+v.y*.29-beat*.028)-.5));
    c*=1.03+.12*sweep+.09*pulse*(1.-v.y);c+=vec3(.05,.008,.037)*sweep;
    vec2 edge=min(fract(v*vec2(8.,3.)),1.-fract(v*vec2(8.,3.)));
    c*=.89+.11*smoothstep(.0,.008,min(edge.x,edge.y));gl_FragColor=vec4(c,1.);}`,
  })
  const meter = new T.ShaderMaterial({
    uniforms: visuals,
    vertexShader: ledVert,
    fragmentShader: `varying vec2 v;uniform float beat;uniform float track;
    void main(){vec2 cell=floor(v*vec2(48.,12.));float x=cell.x/48.;float t=beat*1.57;
    float h=.19+.35*abs(sin(x*9.+t))+.28*abs(cos(x*17.-t*.75))+.13*cos(t*4.-x);
    vec2 f=fract(v*vec2(48.,12.));float bars=step(cell.y/12.,h)*smoothstep(.03,.14,min(f.x,1.-f.x))*smoothstep(.03,.15,min(f.y,1.-f.y));
    vec3 col=mix(vec3(.28,.022,.47),vec3(1.8,.34,.13),v.y*v.y);gl_FragColor=vec4(vec3(.018,.009,.028)+col*bars,1.);}`,
  })
  box(p, 0, 4.1, -12.16, 14.35, 5.82, 0.4, black)
  panel(p, 0, 4.1, -11.935, 14.05, 5.58, ledWall)
  for (const s of [-1, 1]) {
    box(p, s * 7.16, 4.12, -11.915, 0.052, 5.83, 0.05, amber)
    for (let i = 0; i < 4; i++) {
      const x = s * (7.62 + i * 0.4),
        y = 3.84 + 0.2 * Math.cos(i)
      box(p, x, y, -11.91, 0.31, 5.77 - i * 0.45, 0.28, iron)
      for (let j = 0; j < 17 - i; j++)
        box(
          p,
          x,
          0.99 + 0.318 * j,
          -11.74,
          0.219,
          0.195,
          0.042,
          j % 4 === 0 ? amber : s < 0 ? pink : violet
        )
    }
    for (const x of [10.2, 11.9]) {
      box(p, s * x, 3.9, -12.21, 0.29, 7.11, 0.4, iron)
      box(p, s * x, 3.9, -11.988, 0.057, 6.75, 0.042, s < 0 ? pink : cyan)
    }
  }
  // Booth, flight cases, turntables, and channel controls.
  box(p, 0, 1.4, -9.24, 6.3, 1.06, 1.04, solid('#292533', 'metal'))
  box(p, 0, 1.955, -9.24, 6.53, 0.105, 1.15, steel)
  box(p, 0, 1.985, -8.657, 6.52, 0.042, 0.028, cyan)
  panel(p, 0, 1.405, -8.702, 5.9, 0.86, meter)
  for (const x of [-1.25, 1.25]) {
    box(p, x, 2.049, -9.3, 1.02, 0.105, 0.7, black)
    cylinder(p, x, 2.11, -9.3, 0.49, 0.031, steel)
    cylinder(p, x, 2.133, -9.3, 0.369, 0.018, black)
    cylinder(p, x, 2.148, -9.3, 0.115, 0.018, pink)
  }
  box(p, 0, 2.049, -9.3, 1.17, 0.093, 0.72, black)
  for (let i = 0; i < 7; i++)
    for (let j = 0; j < 4; j++)
      cylinder(
        p,
        -0.42 + i * 0.14,
        2.119,
        -9.57 + j * 0.138,
        0.043,
        0.061,
        (i + j) % 3 ? steel : cyan
      )
  const speakers = textured(speakerSkin(), 0.93)
  for (const s of [-1, 1]) {
    for (const x of [5.37, 6.67]) {
      box(p, s * x, 1.59, -9.17, 1.21, 1.52, 1.03, dark)
      panel(p, s * x, 1.6, -8.643, 1.12, 1.4, speakers)
    }
    box(p, s * 6.09, 3.14, -9.41, 1.2, 1.58, 0.95, black)
    panel(p, s * 6.09, 3.14, -8.927, 1.11, 1.48, speakers)
    for (let k = 0; k < 3; k++) {
      const g = group(p, s * 8.52, 5.92 - k * 0.394, -8.9 + k * 0.1)
      g.rotation.x = 0.06 + k * 0.055
      box(g, 0, 0, 0, 1.11, 0.382, 0.642, black)
      box(g, 0, 0.018, 0.33, 1.03, 0.26, 0.029, iron)
      for (let j = 0; j < 5; j++) box(g, 0, -0.085 + j * 0.046, 0.35, 0.97, 0.009, 0.012, steel)
    }
    rod(p, [s * 8.52, 6.13, -8.9], [s * 8.52, 7.3, -8.9], 0.025, steel)
  }
  for (const x of [-6.0, -3.0, 0, 3.0, 6.0]) {
    box(p, x, 0.014, -6.66, 2.63, 0.012, 0.024, violet)
  }
  for (const s of [-1, 1]) {
    for (const z of [-5, -2, 1, 4.0, 7])
      box(p, s * 7.6, 0.014, z, 0.026, 0.016, 2.44, s < 0 ? pink : cyan)
    for (let i = 0; i < 6; i++)
      box(p, s * (0.7 + i * 1.23), 0.015, 8.04, 0.93, 0.014, 0.031, s < 0 ? pink : cyan)
  }
  barRoom(p, colliders, r)
  tableRoom(p, colliders)
  for (const [x, z, rot] of [
    [-12, -7.55, Math.PI / 2],
    [12, -7.5, -Math.PI / 2],
    [-11, 8.8, Math.PI],
    [10.4, 8.8, Math.PI],
  ]) {
    sofa(p, x, z, rot)
    colliders.add(
      x,
      z,
      Math.abs(rot) === Math.PI ? 3.5 : 1.18,
      Math.abs(rot) === Math.PI ? 1.18 : 3.5
    )
    const tx = x + Math.sin(rot) * 1.65,
      tz = z + Math.cos(rot) * 1.65
    cylinder(p, tx, 0.26, tz, 0.2, 0.5, gold)
    cylinder(p, tx, 0.57, tz, 1.05, 0.099, iron, 1, 32)
    colliders.addCircle(tx, tz, 0.525)
    cylinder(p, tx, 0.72, tz, 0.122, 0.21, amber, 1, 12)
  }
  const exit = group(p, 0, 0, 12.29)
  exit.rotation.y = Math.PI
  box(exit, 0, 1.49, 0, 2.88, 2.98, 0.18, black)
  for (const s of [-1, 1]) {
    box(exit, s * 0.678, 1.38, 0.107, 1.308, 2.76, 0.09, iron)
    box(exit, s * 0.68, 1.11, 0.18, 0.95, 0.059, 0.061, steel)
    box(exit, s * 1.44, 1.49, 0.14, 0.044, 2.96, 0.03, cyan)
  }
  sign(exit, 'EXIT  /  NEON MILE', 0, 3.27, 0.14, 2.9, 0.38, '#b6ffce')
  for (const x of [-6.0, 6.0]) {
    const poster = group(p, x, 2.0, 12.32)
    poster.rotation.y = Math.PI
    box(poster, 0, 0, 0, 2.78, 2.13, 0.11, iron)
    panel(poster, 0, 0, 0.065, 2.62, 1.98, textured(art, 0.95))
  }
  // Suspended wayfinding stays visible above the dancers.
  for (const [x, words, tint] of [
    [-9.75, '‹   BAR', '#ffc28f'],
    [9.68, '♠   BLACKJACK   ›', '#8effdc'],
  ]) {
    const board = group(p, x, 3.83, -5.05)
    board.rotation.y = x < 0 ? 0.19 : -0.19
    const width = x < 0 ? 2.2 : 3.35
    box(board, 0, 0, 0, width, 0.63, 0.125, black)
    box(board, 0, -0.315, 0.071, width, 0.022, 0.023, neon(tint, 1.35))
    sign(board, words, 0, 0.008, 0.074, width * 0.91, 0.384, tint, 0, { brightness: 1.62 })
    for (const side of [-1, 1])
      rod(board, [side * width * 0.39, 0.32, 0], [side * width * 0.39, 2.89, 0], 0.015, steel)
  }
  const ballTime = disco(scene, -2.15, 5.38, -3.34)
  rod(p, [-2.15, 6.07, -3.34], [-2.15, 7.45, -3.34], 0.023, steel)
  const beams = []
  for (const [x, y, z, col, aim, ph, len] of [
    [-7.3, 6.72, -9.85, '#fa3f9e', [3.3, 0.02, -1.6], 0, true],
    [7.3, 6.72, -9.85, '#49dcff', [-2, 0.02, -1.5], 2, true],
    [-4.21, 6.73, -9.85, '#ffb06e', [-6.9, 0.1, -3.4], 3, false],
    [4.21, 6.73, -9.85, '#ad55ff', [6.0, 0.1, -2.5], 5, false],
    [-6.1, 6.72, -4.69, '#424dff', [-1.7, 0.1, 2], 2, false],
    [6.2, 6.72, -4.69, '#f568b9', [2.0, 0.1, 1.6], 4, false],
    [-7.5, 6.71, 1.0, '#b54bff', [-3, 0.1, 3.4], 1, false],
    [7.52, 6.71, 1.0, '#36cced', [3.6, 0.1, 4.2], 3, false],
  ]) {
    beams.push(spotlightRig(scene, p, x, y, z, col, aim, ph, len))
  }
  const lasers = [
    laserFan(scene, -7.28, 3.1, -9.01, 1, '#ff429a'),
    laserFan(scene, 7.26, 3.1, -9, -1, '#64dafe'),
  ]
  for (const [x, y, z, col, size] of [
    [-7.1, 3.2, -10, '#ff2987', 6],
    [7.2, 3.4, -10, '#6851fe', 7],
    [-10.2, 3.2, 1.5, '#e19353', 3.9],
    [11.4, 2.8, -1, '#23bda5', 4.8],
  ]) {
    flare(scene, x, y, z, col, size, 0.21)
  }
  bake(architecture)
  scene.add(new T.HemisphereLight('#c2b6dd', '#825783', 0.94))
  const key = new T.DirectionalLight('#f4c9a3', 0.89)
  key.position.set(1.5, 5, 6)
  scene.add(key)
  key.position.set(-5.6, 8.2, 7)
  key.target.position.set(0, 0, -1.5)
  scene.add(key.target)
  key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  Object.assign(key.shadow.camera, {
    left: -15,
    right: 15,
    top: 13,
    bottom: -12,
    near: 0.3,
    far: 34,
  })
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.normalBias = 0.028
  key.shadow.bias = -0.00035
  const contact = new T.Mesh(
    new T.PlaneGeometry(28.2, 25.3),
    new T.ShadowMaterial({ opacity: 0.36, depthWrite: false })
  )
  contact.receiveShadow = true
  contact.rotation.x = -Math.PI / 2
  contact.position.y = 0.006
  scene.add(contact)
  const rim = new T.DirectionalLight('#89c9ff', 1.78)
  rim.position.set(-4, 3.3, -8)
  scene.add(rim)
  const pinkLight = point(scene, '#ff3895', 135, 27, -5.4, 4.2, -3),
    blueLight = point(scene, '#48ceff', 137, 29, 5.9, 4.5, -1.9)
  point(scene, '#ff9167', 58, 12, -10.2, 3, 1.5)
  const people = new Crowd(scene)
  const hero = people.add({ id: 99, role: 'player', name: 'Player', x: 0, z: 4.2, turn: Math.PI })
  for (const npc of clubCast) {
    const i = npc.id - 1
    const turn = npc.role === 'guest'
      ? [0, 3, 6, 10, 15, 17].includes(i)
        ? (i % 2 ? 0.45 : -0.65) + r() * 1.3
        : i < 18 ? Math.PI + (r() - 0.5) * 2.9 : r() * 6.28
      : npc.turn
    const actor = people.add({ ...npc, turn, style: i % 3 })
    actor.counter = npc.counter
    actor.greeting = npc.greeting
    actor.tip = npc.tip
  }
  const limits = [-13.37, 13.37, -11.91, 11.95]
  const crowdFloor = new ClubFloor(people.actors, colliders, limits)
  const picker = new T.Raycaster(), feet = new T.Vector3(), head = new T.Vector3()
  people.prepare()
  const particleGeo = new T.BufferGeometry(),
    dust = []
  for (let i = 0; i < 260; i++) dust.push((r() - 0.5) * 26, 0.2 + r() * 6.4, (r() - 0.5) * 23)
  particleGeo.setAttribute('position', new T.Float32BufferAttribute(dust, 3))
  const particles = new T.Points(
    particleGeo,
    new T.PointsMaterial({
      size: 0.021,
      color: '#f9c9ee',
      transparent: true,
      opacity: 0.37,
      depthWrite: false,
    })
  )
  scene.add(particles)
  return {
    scene,
    people,
    hero,
    colliders,
    floor,
    art,
    places: clubPlaces,
    limits,
    crowdFloor,
    personAt(camera, x, y) {
      picker.setFromCamera({ x, y }, camera)
      let target = null, depth = Infinity
      for (const { actor, pos } of crowdFloor.people) {
        if (socialDistance(actor, hero.root.position, pos) > clubReach) continue
        feet.copy(pos)
        feet.y += 0.22
        head.copy(pos)
        head.y += 1.76 * actor.root.scale.y
        if (picker.ray.distanceSqToSegment(feet, head) > 0.34 ** 2) continue
        const distance = pos.distanceToSquared(camera.position)
        if (distance < depth) { target = actor; depth = distance }
      }
      return target
    },
    tick(t, beat, track, show = 'orbit', dropBeat = null) {
      ballTime.value = t
      visuals.beat.value = beat
      visuals.track.value = track
      floor.material.uniforms.clock.value = t
      const energy = dropEnergy(beat, dropBeat)
      const buildup = energy > 0 && beat < dropBeat
      const focus = buildup ? energy * 1.6 : 0
      const pulse = (1 + Math.cos(beat * Math.PI * 2)) * 0.5,
        sweep = show === 'rush' ? 1.65 : show === 'drift' ? 0.48 : 1
      for (const [i, b] of beams.entries()) {
        const a = t * 0.29 * sweep + b.phase + energy * 2,
          amp = show === 'drift' ? 0.65 : 1.65
        b.vec
          .set(
            (b.aim[0] + Math.sin(a) * amp) * (1 - focus) - b.x,
            b.aim[1] - b.y,
            (b.aim[2] + Math.cos(a * 0.76) * amp) * (1 - focus) - b.z
          )
          .normalize()
        b.source.quaternion.setFromUnitVectors(down, b.vec)
        b.m.uniforms.strength.value = (0.36 + 0.14 * pulse + energy * 0.34) * (show === 'drift' ? 0.78 : 1)
        b.m.uniforms.tint.value.copy(b.home).offsetHSL(track * 0.1, 0, 0)
        const reach = -b.source.position.y / b.vec.y,
          stretch = -1 / b.vec.y
        const horizontal = Math.hypot(b.vec.x, b.vec.z) || 1
        const scale = 1 / (horizontal * stretch * reach * 0.12)
        const uniforms = floor.material.uniforms
        uniforms.beamPools.value[i].set(
          b.x + b.vec.x * reach,
          b.z + b.vec.z * reach,
          b.vec.x * scale,
          b.vec.z * scale
        )
        const tint = b.m.uniforms.tint.value,
          power = 0.19 + 0.2 * pulse + 0.32 * energy
        uniforms.beamColors.value[i].set(tint.r * power, tint.g * power, tint.b * power, stretch)
      }
      lasers.forEach((l, i) => {
        l.rotation.z = Math.sin(t * 0.21 * sweep + i) * 0.105
        l.rotation.y = Math.sin(t * 0.13 + i) * 0.095 + (i ? -1 : 1) * energy * 0.26
        l.material.opacity = (show === 'drift' ? 0.1 : 0.2) + pulse * 0.13 + energy * 0.21
      })
      pinkLight.intensity = 118 + 22 * pulse
      blueLight.intensity = 125 + 18 * (1 - pulse)
      pinkLight.color.copy(beams[0].m.uniforms.tint.value)
      blueLight.color.copy(beams[1].m.uniforms.tint.value)
      particles.position.y = Math.sin(t * 0.35) * 0.12
    },
  }
}
