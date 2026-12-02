import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { glowTexture, labelTexture } from './art.js'
import { shadeWindows } from './sunlight.js'
import { tiles } from './surface-materials.js'

export const unitBox = new T.BoxGeometry(1, 1, 1)
export const unitPlane = new T.PlaneGeometry(1, 1)
export const unitSphere = new T.SphereGeometry(0.5, 12, 9)
const cylinderGeos = new Map(),
  materialCache = new Map(),
  bakeMats = new Map()
export function cylGeo(top = 1, n = 16) {
  const key = top + ':' + n
  if (!cylinderGeos.has(key)) cylinderGeos.set(key, new T.CylinderGeometry(top * 0.5, 0.5, 1, n))
  return cylinderGeos.get(key)
}
export function solid(color, finish = 'matte') {
  const key = finish + color
  if (!materialCache.has(key)) {
    const m = new T.MeshPhongMaterial({
      color,
      specular: finish === 'metal' ? 0x777d90 : 0x22232b,
      shininess: finish === 'metal' ? 70 : 19,
      flatShading: true,
    })
    m.userData.batch = finish
    materialCache.set(key, m)
  }
  return materialCache.get(key)
}
export function neon(color, power = 1.8) {
  const key = 'lit' + color + power
  if (!materialCache.has(key)) {
    const m = new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(power) })
    m.userData.batch = 'lit'
    materialCache.set(key, m)
  }
  return materialCache.get(key)
}
export function textured(map, brightness = 1, cutout = false) {
  return new T.MeshBasicMaterial({
    map,
    color: new T.Color().setRGB(brightness, brightness, brightness),
    alphaTest: cutout ? 0.32 : 0,
    side: T.DoubleSide,
  })
}
export function put(parent, geo, material, x, y, z, sx = 1, sy = 1, sz = 1) {
  const mesh = new T.Mesh(geo, material)
  mesh.position.set(x, y, z)
  mesh.scale.set(sx, sy, sz)
  parent.add(mesh)
  return mesh
}
export const box = (p, x, y, z, w, h, d, m) => put(p, unitBox, m, x, y, z, w, h, d)
export const ball = (p, x, y, z, w, h, d, m) => put(p, unitSphere, m, x, y, z, w, h, d)
export const cylinder = (p, x, y, z, diam, h, m, top = 1, n = 16) =>
  put(p, cylGeo(top, n), m, x, y, z, diam, h, diam)
export function group(parent, x = 0, y = 0, z = 0) {
  const g = new T.Group()
  g.position.set(x, y, z)
  parent.add(g)
  return g
}
const up = new T.Vector3(0, 1, 0)
export function rod(p, a, b, r, m, n = 6) {
  const start = new T.Vector3(...a),
    end = new T.Vector3(...b),
    v = end.clone().sub(start)
  const o = cylinder(
    p,
    (a[0] + b[0]) / 2,
    (a[1] + b[1]) / 2,
    (a[2] + b[2]) / 2,
    r * 2,
    v.length(),
    m,
    1,
    n
  )
  o.quaternion.setFromUnitVectors(up, v.normalize())
  return o
}
export function panel(p, x, y, z, w, h, m, rot = 0) {
  const plane = put(p, unitPlane, m, x, y, z, w, h, 1)
  plane.rotation.y = rot
  return plane
}
export function sign(p, words, x, y, z, w, h, color = '#fff0db', rot = 0, opts = {}) {
  const tex = labelTexture(words, { fill: color, ...opts })
  return panel(p, x, y, z, w, h, textured(tex, opts.brightness || 1.8, true), rot)
}
// Pack each group of architectural surfaces that can share a draw call.
function staticAtlases(root) {
  const entries = new Map()
  root.traverse((obj) => {
    const m = obj.material,
      t = m?.map
    if (
      !obj.isMesh ||
      !m.isMeshBasicMaterial ||
      !t?.isCanvasTexture ||
      !t.image ||
      m.transparent ||
      t.wrapS !== T.ClampToEdgeWrapping ||
      t.wrapT !== T.ClampToEdgeWrapping
    )
      return
    const type = m.userData.glazing ? 'glazing' : m.alphaTest > 0 ? 'cutout' : 'opaque'
    if (!entries.has(type)) entries.set(type, new Set())
    entries.get(type).add(m)
  })
  const packed = new Map()
  for (const [type, mats] of entries) {
    const rects = new Map(),
      width = 2048
    let x = 2,
      y = 2,
      row = 0
    for (const { map } of mats) {
      if (rects.has(map)) continue
      const source = map.image,
        scale = Math.min(1, 768 / source.width, 512 / source.height),
        w = Math.max(1, Math.round(source.width * scale)),
        h = Math.max(1, Math.round(source.height * scale))
      if (x + w + 2 > width) {
        x = 2
        y += row + 4
        row = 0
      }
      rects.set(map, { x, y, w, h })
      x += w + 4
      row = Math.max(row, h)
    }
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = T.MathUtils.ceilPowerOfTwo(y + row + 2)
    const ctx = canvas.getContext('2d')
    for (const [t, r] of rects) {
      ctx.drawImage(t.image, r.x, r.y, r.w, r.h)
      for (const side of [0, 1]) {
        ctx.drawImage(
          t.image,
          side * (t.image.width - 1),
          0,
          1,
          t.image.height,
          r.x + (side ? r.w : -2),
          r.y,
          2,
          r.h
        )
        ctx.drawImage(
          t.image,
          0,
          side * (t.image.height - 1),
          t.image.width,
          1,
          r.x,
          r.y + (side ? r.h : -2),
          r.w,
          2
        )
      }
    }
    const map = new T.CanvasTexture(canvas)
    map.colorSpace = T.SRGBColorSpace
    map.anisotropy = 4
    const AtlasMaterial = type === 'glazing' ? T.MeshPhongMaterial : T.MeshBasicMaterial
    const material = new AtlasMaterial({
      map,
      vertexColors: true,
      side: T.DoubleSide,
      alphaTest: type === 'cutout' ? 0.32 : 0,
    })
    if (type === 'glazing') shadeWindows(material)
    for (const m of mats) {
      const r = rects.get(m.map)
      packed.set(m, {
        material,
        u: r.x / width,
        v: 1 - (r.y + r.h) / canvas.height,
        w: r.w / width,
        h: r.h / canvas.height,
      })
    }
  }
  return packed
}
// Bake unmoving architecture by surface finish. Characters use separate articulated batches.
export function bake(group, packTextures = false) {
  const atlas = packTextures ? staticAtlases(group) : null
  group.updateWorldMatrix(true, true)
  const inverse = group.matrixWorld.clone().invert(),
    batches = new Map()
  group.traverse((obj) => {
    if (!obj.isMesh) return
    const m = obj.material,
      entry = atlas?.get(m),
      key = entry?.material.uuid || m.userData.batch || m.uuid
    const g = obj.geometry.clone()
    g.applyMatrix4(new T.Matrix4().multiplyMatrices(inverse, obj.matrixWorld))
    if (entry) {
      const uv = g.attributes.uv
      const glazing = m.userData.glazing && new T.BufferAttribute(new Float32Array(uv.count * 3), 3)
      for (let i = 0; i < uv.count; i++) {
        const u = uv.getX(i),
          v = uv.getY(i)
        if (glazing) glazing.setXYZ(i, u, v, m.userData.glazing === 'facade' ? 1 : 0)
        uv.setXY(i, entry.u + u * entry.w, entry.v + v * entry.h)
      }
      if (glazing) g.setAttribute('glazing', glazing)
    }
    if (m.userData.batch || entry) {
      const colors = new Float32Array(g.attributes.position.count * 3),
        c = m.color
      for (let i = 0; i < colors.length; i += 3) {
        colors[i] = c.r
        colors[i + 1] = c.g
        colors[i + 2] = c.b
      }
      g.setAttribute('color', new T.BufferAttribute(colors, 3))
    }
    if (!batches.has(key)) batches.set(key, { m: entry?.material || m, geos: [] })
    batches.get(key).geos.push(g)
  })
  group.clear()
  for (const [key, { m, geos }] of batches) {
    let material = m
    if (m.userData.batch) {
      if (!bakeMats.has(key)) {
        const clone = m.clone()
        clone.onBeforeCompile = m.onBeforeCompile
        clone.customProgramCacheKey = m.customProgramCacheKey
        clone.color.set(0xffffff)
        clone.vertexColors = true
        bakeMats.set(key, clone)
      }
      material = bakeMats.get(key)
    }
    // A batch can mix indexed primitives and triangle lists. Give only the latter
    // sequential indices so the original winding, UV seams and hard edges survive.
    if (geos.some((geo) => geo.index)) {
      for (const geo of geos) {
        if (geo.index) continue
        const count = geo.attributes.position.count
        const indices = count > 65535 ? new Uint32Array(count) : new Uint16Array(count)
        for (let i = 0; i < count; i++) indices[i] = i
        geo.setIndex(new T.BufferAttribute(indices, 1))
      }
    }
    const merged = mergeGeometries(geos, false)
    group.add(new T.Mesh(merged, material))
    geos.forEach((g) => g.dispose())
  }
}
let glow
export function flare(p, x, y, z, color, size, opacity = 0.35) {
  glow ||= glowTexture()
  const sprite = new T.Sprite(
    new T.SpriteMaterial({
      map: glow,
      color,
      opacity,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
    })
  )
  sprite.position.set(x, y, z)
  sprite.scale.setScalar(size)
  p.add(sprite)
  return sprite
}
export function point(p, color, intensity, distance, x, y, z) {
  const l = new T.PointLight(color, intensity, distance, 1.55)
  l.position.set(x, y, z)
  p.add(l)
  return l
}
export function blobTexture() {
  return (glow ||= glowTexture())
}
export function reflectiveFloor(scene, w, d, outdoor = false) {
  const shader = {
    uniforms: T.UniformsUtils.clone(Reflector.ReflectorShader.uniforms),
    vertexShader: `uniform mat4 textureMatrix; varying vec4 mirror; varying vec3 world;
    void main(){mirror=textureMatrix*vec4(position,1.);world=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform float clock;uniform sampler2D tDiffuse;uniform sampler2D wearMap;uniform vec4 beamPools[8];uniform vec4 beamColors[8];varying vec4 mirror;varying vec3 world;
    float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    void main(){
      vec2 uv=mirror.xy/mirror.w;vec2 p=world.xz;
      float scuffs=texture2D(wearMap,p*.38).r;
      float patina=texture2D(wearMap,p.yx*.17+vec2(.29,.43)).r;
      float wear=clamp(scuffs*1.23+patina*.39,0.,1.);
      vec2 smear=vec2(.0014,.0032)*(.43+2.7*wear);
      vec3 reflection=texture2D(tDiffuse,uv).rgb*.28;
      reflection+=texture2D(tDiffuse,uv+smear).rgb*.18+texture2D(tDiffuse,uv-smear).rgb*.18;
      reflection+=texture2D(tDiffuse,uv+smear*vec2(-2.,2.5)).rgb*.18+texture2D(tDiffuse,uv+smear*vec2(2.,-2.5)).rgb*.18;
      vec2 cell=abs(fract(p/${outdoor ? '3.7' : '1.48'}+.5)-.5)/max(fwidth(p/${outdoor ? '3.7' : '1.48'}),vec2(.001));
      float grout=1.-smoothstep(.35,1.4,min(cell.x,cell.y));
      float tile=hash(floor(p/${outdoor ? '3.7' : '1.48'}));
      vec3 base=vec3(${outdoor ? '.011,.014,.026' : '.017,.012,.03'})*(.83+.4*tile);
      base+=vec3(.044,.035,.051)*wear*wear;
      vec3 col=base+min(reflection,vec3(3.))*(${outdoor ? '.155' : '.33'}+.08*tile)*(1.-.60*wear);
      ${
        outdoor
          ? ''
          : `
      float angle=clock*.049;vec2 g=mat2(cos(angle),-sin(angle),sin(angle),cos(angle))*(p-vec2(-2.15,-3.34))*.83;
      vec2 id=floor(g);float noise=hash(id);vec2 center=vec2(.21+.56*noise,.22+.55*hash(id+12.3));
      float glint=(1.-smoothstep(.012,.083,length(fract(g)-center)))*smoothstep(.37,.83,noise);
      col+=mix(vec3(.28,.11,.36),vec3(.21,.34,.42),noise)*glint*(.64+.36*sin(clock*1.15+id.x+id.y));
      for(int i=0;i<8;i++){
        vec4 beam=beamPools[i], tint=beamColors[i];
        vec2 d=p-beam.xy;
        vec2 ellipse=vec2(dot(d,beam.zw),dot(d,vec2(-beam.w,beam.z))*tint.w);
        float r=dot(ellipse,ellipse);
        col+=tint.rgb*(1.-smoothstep(.47,1.30,r))*exp(-1.35*r)*(.72+.44*wear);
      }`
      }
      col=mix(col,col*.35+.002,grout*.82);
      gl_FragColor=vec4(col,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  }
  shader.uniforms.clock = { value: 0 }
  shader.uniforms.wearMap = { value: null }
  shader.uniforms.beamPools = { value: Array.from({ length: 8 }, () => new T.Vector4()) }
  shader.uniforms.beamColors = { value: Array.from({ length: 8 }, () => new T.Vector4()) }
  const floor = new Reflector(new T.PlaneGeometry(w, d), {
    textureWidth: 640,
    textureHeight: 384,
    multisample: 0,
    clipBias: 0.003,
    shader,
  })
  floor.material.uniforms.wearMap.value = tiles.wear
  floor.rotation.x = -Math.PI / 2
  scene.add(floor)
  const render = floor.onBeforeRender
  floor.userData.reflect = true
  floor.onBeforeRender = function (...args) {
    if (this.userData.reflect) render.apply(this, args)
  }
  return floor
}
export function bounds() {
  const boxes = []
  const circles = []
  return {
    boxes,
    circles,
    add(x, z, w, d) {
      boxes.push({ x, z, hw: w * 0.5, hd: d * 0.5 })
    },
    addCircle(x, z, r) {
      circles.push({ x, z, r })
    },
    clear(x, z, r = 0.32) {
      return !boxes.some((b) => Math.abs(x - b.x) < b.hw + r && Math.abs(z - b.z) < b.hd + r) &&
        !circles.some((b) => (x - b.x) ** 2 + (z - b.z) ** 2 < (r + b.r) ** 2)
    },
  }
}
