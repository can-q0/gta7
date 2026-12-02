import * as T from 'three'
import { box, group, rod, cylinder, solid, neon, sign, bake, unitBox } from './geometry.js'
import {
  routes,
  WORLD_SIZE,
  CELL_COUNT,
  cellIndex,
  makeCell,
  barriers,
  beachTurnout,
} from './city-layout.js'
import { seeded, clamp } from './random.js'
import {
  asphaltGLSL,
  reliefGLSL,
  pierTimber,
  roadPaint,
  tiles,
  turnoutAsphalt,
} from './surface-materials.js'
import { glassGLSL, solarGLSL, solarUniforms, tintedWindow } from './sunlight.js'
import { shadowVertex, streetLightGLSL } from './street-lighting.js'
export { pierHeight } from './city-layout.js'

const steel = solid('#637887', 'metal'),
  dark = solid('#35445a', 'metal'),
  cream = solid('#f1cb9c'),
  pink = neon('#ff779b', 1.9),
  teal = neon('#76e9de', 1.8),
  gold = neon('#ffd199', 1.8)
const shaderHead =
  solarGLSL +
  streetLightGLSL +
  `varying vec3 world;uniform float clock;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float coast(float z){return 1810.+33.*sin(z/344.)+17.*cos(z/166.);}
vec3 haze(vec3 c){
  float f=1.-exp(-pow(distance(world,cameraPosition)*.00185,2.));
  vec3 fog=mix(vec3(.116,.082,.135),vec3(.24,.31,.42),smoothstep(.18,.68,sunDirection.y));
  return mix(c,fog*(.32+.68*daylight),f);
}`
const groundVert = `varying vec3 world;void main(){world=(modelMatrix*vec4(position,1.)).xyz;projectStreetShadow(world);gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);}`
function material(lighting, fragment, uniforms = {}, vertex = groundVert) {
  return new T.ShaderMaterial({
    vertexShader: shadowVertex + vertex,
    fragmentShader: fragment,
    lights: true,
    uniforms: {
      ...T.UniformsUtils.clone(T.UniformsLib.lights),
      ...solarUniforms,
      ...lighting.uniforms,
      ...uniforms,
    },
  })
}
function terrain(scene, clock, lighting) {
  const land = new T.Mesh(
    new T.PlaneGeometry(WORLD_SIZE, WORLD_SIZE),
    material(
      lighting,
      shaderHead +
        reliefGLSL +
        `uniform sampler2D sandTile;
  void main(){vec2 p=world.xz;float shore=coast(p.y)-p.x;
  vec3 field=mix(vec3(.055,.091,.092),vec3(.084,.117,.106),.5+.5*sin(p.x*.06+sin(p.y*.03))*sin(p.y*.039));
  vec3 base=mix(field,vec3(.089,.081,.115),1.-smoothstep(300.,720.,length(p*vec2(.92,1.))));
  float sand=1.-smoothstep(235.,258.,shore);
  if (sand > 0.) {
    vec2 uv=mat2(.94,-.342,.342,.94)*p/2.84;
    vec3 grain=texture2D(sandTile,uv).rgb;
    float height=texture2D(sandTile,p*.076+vec2(.41,.19)).r-.5;
    float wet=1.-smoothstep(2.,16.,shore+height*8.);
    vec3 dry=mix(vec3(.478,.393,.323),vec3(.53,.434,.345),clamp(.55+height*2.,0.,1.));
    vec3 damp=vec3(.238,.179,.142)*(1.+height*.7);
    vec3 beach=mix(dry,damp,wet)*surfaceRelief(grain,vec2(.92,.14),3.68,.95)*(1.+height*.8);
    vec3 view=normalize(cameraPosition-world);
    float sheen=pow(1.-max(0.,view.y),4.)*wet*(.35+.65*smoothstep(.18,.71,grain.g));
    base=mix(base,beach+sheen*vec3(.099,.093,.105),sand);
  }
  gl_FragColor=vec4(haze(lightSurface(base,world,vec3(0.,1.,0.),visibleSun())),1.);}`,
      { sandTile: { value: tiles.sand } }
    )
  )
  land.rotation.x = -Math.PI / 2
  land.receiveShadow = true
  land.position.y = -0.065
  scene.add(land)
  // Foam, swell and the sun's reflection follow the mapped shoreline.
  const water = new T.Mesh(
    new T.PlaneGeometry(1500, 5000),
    material(
      lighting,
      shaderHead +
        `
  void main(){vec2 p=world.xz;float fromShore=p.x-coast(p.y);
  float surf=1.6*sin(p.y*.135+clock*.78)+.75*sin(p.y*.37-clock*.63);
  if(fromShore<surf-2.)discard;
  float d=max(0.,fromShore-surf+2.);
  vec2 viewSlope=normalize(cameraPosition.xz-p);
  float a=p.x*.51+p.y*.21-clock*1.62+sin(p.y*.34)*.56;
  float b=p.x*1.53-p.y*.58-clock*2.27+sin(p.x*.42+p.y*.59);
  float f=p.x*3.97+p.y*1.16-clock*3.63;
  vec3 normal=normalize(vec3(.097*cos(a)+.079*cos(b)+.049*cos(f),1.,.059*cos(b)-.032*cos(a)+.044*sin(f)));
  vec3 view=normalize(cameraPosition-world),halfVec=normalize(view+sunDirection);
  float shine=pow(max(0.,dot(normal,halfVec)),110.);
  float fresnel=pow(1.-clamp(dot(view,normal),0.,1.),3.);
  vec3 sea=mix(vec3(.026,.249,.253),vec3(.014,.068,.132),smoothstep(0.,100.,d));
  sea=mix(sea,vec3(.161,.162,.241)+vec3(.12,.04,.026)*max(0.,-viewSlope.x),fresnel*.58);
  float shadow=visibleSun();
  sea=sea*(.37+.63*daylight)*(.67+.33*shadow)+shine*vec3(1.97,1.32,.87)*daylight*shadow+.024*(normal.x*4.+normal.z);
  float curl=sin(p.y*.37+sin(p.y*.66))*1.15+sin(p.y*1.14)*.32;
  float band=exp(-1.7*abs(mod(d+curl-clock*.72+88.,10.)-2.1));
  float foam=clamp(exp(-d*.68)+band*exp(-d*.089)*(.96+.36*sin(p.y*.75+p.x*.6)),0.,1.);
  sea=mix(sea,vec3(.67,.80,.82),foam);
  gl_FragColor=vec4(haze(sea),1.);}`,
      { clock }
    )
  )
  water.rotation.x = -Math.PI / 2
  water.receiveShadow = true
  water.position.set(2350, -0.043, 0)
  scene.add(water)
}
function asphalt(scene, lighting) {
  const positions = [],
    uv = [],
    style = [],
    indices = []
  const classes = { street: 0, avenue: 1, highway: 2 }
  for (const road of routes) {
    let length = 0,
      base = positions.length / 3
    for (let i = 0; i < road.path.length; i++) {
      const p = road.path[i],
        a = road.path[Math.max(0, i - 1)],
        b = road.path[Math.min(road.path.length - 1, i + 1)]
      const dx = b.x - a.x,
        dz = b.z - a.z,
        extent = (road.width * 0.5) / Math.hypot(dx, dz)
      if (i) length += Math.hypot(p.x - a.x, p.z - a.z)
      for (const side of [-1, 1]) {
        positions.push(
          p.x + side * dz * extent,
          -0.012 + classes[road.kind] * 0.009,
          p.z - side * dx * extent
        )
        uv.push(side * road.width * 0.5, length)
        style.push(road.width * 0.5, classes[road.kind])
      }
      if (i) {
        const n = base + i * 2
        indices.push(n - 2, n, n - 1, n - 1, n, n + 1)
      }
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setAttribute('style', new T.Float32BufferAttribute(style, 2))
  g.setIndex(indices)
  const m = material(
    lighting,
    shaderHead +
      asphaltGLSL +
      `varying vec2 roadUV;varying vec2 roadStyle;
  float stripe(float offset,float width){
    float aa=max(.008,.5*fwidth(offset));
    return clamp((min(offset+aa,width)-max(offset-aa,-width))/(2.*aa),0.,1.);
  }
  void main(){float u=abs(roadUV.x),v=roadUV.y,h=roadStyle.x;bool freeway=roadStyle.y>1.5;
    float tire=min(abs(u-(freeway?6.65:1.38)),abs(u-(freeway?8.32:3.05)));
    float tracks=(1.-smoothstep(.12,.47,tire))*(.14+.07*sin(v*.06));
    vec3 col=vec3(.078,.085,.094)*bitumen(world.xz)*(1.-tracks);
    float segment=floor(v/87.), seed=hash(vec2(segment,h));
    vec2 repairUV=vec2(roadUV.x-(seed-.5)*h,mod(v,87.)-26.-seed*30.);
    float edge=max(abs(repairUV.x+repairUV.y*.06)-1.42,abs(repairUV.y)-2.4-seed*2.);
    float repair=1.-smoothstep(-.03,.065,edge);
    col*=1.-.20*repair;
    float side=stripe(u-(h-.54),.07);float divider=stripe(u-(freeway?1.35:.16),.075);
    float phase=mod(v-5.5,13.5), aa=clamp(fwidth(v)*.5,.01,1.9);
    float dash=smoothstep(0.,aa,phase)*(1.-smoothstep(8.-aa,8.,phase));
    dash=mix(dash,8./13.5,smoothstep(3.8,13.5,fwidth(v)));
    float lanes=freeway?max(stripe(u-5.65,.075),stripe(u-10.08,.075)):0.;
    float coverage=.42+.53*smoothstep(.37,.58,texture2D(roadTile,world.xz*.64).r);
    col=mix(col,vec3(.54,.54,.56),max(side,lanes*dash)*coverage);
    col=mix(col,vec3(.80,.49,.19),divider*.88*coverage);
    if(freeway&&u<.91){col=mix(vec3(.145,.137,.146),vec3(.22,.201,.184),step(5.,mod(v+u*2.,10.))*.60);}
    gl_FragColor=vec4(haze(lightSurface(col,world,vec3(0.,1.,0.),visibleSun())),1.);}`,
    { roadTile: { value: tiles.asphalt } },
    `attribute vec2 style;varying vec3 world;varying vec2 roadUV;varying vec2 roadStyle;void main(){world=position;roadUV=uv;roadStyle=style;projectStreetShadow(world);gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`
  )
  m.side = T.DoubleSide
  const mesh = new T.Mesh(g, m)
  mesh.receiveShadow = true
  scene.add(mesh)
}
function palmGeometry() {
  const pos = [],
    colors = [],
    indices = [],
    trunk = new T.Color('#9b7870'),
    leaf = new T.Color('#40766b'),
    tip = new T.Color('#71a494')
  const v = (x, y, z, c) => {
    pos.push(x, y, z)
    colors.push(c.r, c.g, c.b)
    return pos.length / 3 - 1
  }
  for (let j = 0; j < 4; j++)
    for (let k = 0; k < 7; k++) {
      const a = (k * Math.PI * 2) / 7,
        b = ((k + 1) * Math.PI * 2) / 7,
        h = j / 4,
        h2 = (j + 1) / 4,
        r = 0.034 - 0.015 * h,
        s = 0.034 - 0.015 * h2
      const n = v(Math.cos(a) * r + h * h * 0.1, h, Math.sin(a) * r, trunk)
      v(Math.cos(b) * r + h * h * 0.1, h, Math.sin(b) * r, trunk)
      v(Math.cos(a) * s + h2 * h2 * 0.1, h2, Math.sin(a) * s, trunk)
      v(Math.cos(b) * s + h2 * h2 * 0.1, h2, Math.sin(b) * s, trunk)
      indices.push(n, n + 2, n + 1, n + 1, n + 2, n + 3)
    }
  for (let k = 0; k < 11; k++) {
    const a = k * 2.4,
      dx = Math.cos(a),
      dz = Math.sin(a),
      len = 0.38 + 0.105 * Math.cos(k * 3.3)
    for (let j = 0; j < 9; j++) {
      const f = j / 9,
        h = 1 + 0.17 * Math.sin(f * Math.PI) - 0.16 * f * f,
        span = 0.088 * (1 - f * 0.65),
        x = 0.1 + dx * f * len,
        z = dz * f * len
      for (const side of [-1, 1]) {
        const n = v(x, h, z, leaf)
        v(x + dx * 0.057, h - 0.004, z + dz * 0.057, leaf)
        v(x + dx * 0.098 - side * dz * span, h - 0.049, z + dz * 0.098 + side * dx * span, tip)
        indices.push(n, n + 1, n + 2)
      }
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}
const palmMat = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
function streamedLots(scene, lighting) {
  const geometry = palmGeometry(),
    dummy = new T.Object3D()
  const cache = new Map(),
    batches = {}
  function batch(id, geo, mat, capacity) {
    const mesh = new T.InstancedMesh(geo, mat, capacity)
    mesh.count = 0
    mesh.castShadow = id !== 'pads'
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    scene.add(mesh)
    batches[id] = mesh
  }
  const facade = material(
    lighting,
    shaderHead +
      glassGLSL +
      `varying vec3 surfaceNormal;varying vec3 seed;
  void main(){
    vec3 n=normalize(surfaceNormal);
    float block=hash(seed.xz);
    vec3 wall=mix(vec3(.102,.094,.119),vec3(.24,.197,.195),block)*(.77+.21*max(0.,n.x));
    wall=mix(wall,vec3(.086,.094,.117),step(.63,block)*.58);
    float shade=visibleSun();
    wall=lightSurface(wall,world,n,shade);
    vec3 col=wall;
    if(abs(n.y)<.5){
      float side=abs(n.x)>.5?world.z:world.x;
      vec2 grid=vec2(side*.38,world.y*.32), f=fract(grid);
      float room=hash(floor(grid)+seed.xz);
      float coverage=paneCoverage(grid,vec2(.13,.21),vec2(.85,.82));
      vec3 interior=mix(vec3(.063,.108,.15),vec3(.97,.62,.37),step(.72,room));
      interior=mix(interior,vec3(.52,.63,.77),step(.93,room))*(.75+.25*f.y)*(.86+.14*room);
      float resolved=1.-smoothstep(.13,.64,max(fwidth(grid.x),fwidth(grid.y)));
      interior=mix(vec3(.24,.21,.19),interior,resolved);
      float floorBand=smoothstep(.019,.06,f.y)*smoothstep(.006,.038,f.x);
      col*=.74+.26*mix(1.,floorBand,resolved);
      if(world.y<3.4){
        coverage=paneCoverage(grid,vec2(.16,.10),vec2(.85,.89));
        interior=mix(vec3(.07,.102,.142),vec3(.43,.233,.143),room*.72);
        col=vec3(.09,.081,.106)+vec3(.16,.10,.07)*step(.89,f.y)*step(f.y,.96);
      }
      float distanceFade=1.-smoothstep(240.,560.,distance(world,cameraPosition));
      vec3 glass=reflectWindow(interior,world,n,mix(.5,room,resolved),shade);
      col=mix(col,glass,coverage*distanceFade);
    }
    col*=.78+.22*smoothstep(0.,10.,world.y);
    gl_FragColor=vec4(haze(col),1.);
  }`,
    {},
    `varying vec3 world;varying vec3 surfaceNormal;varying vec3 seed;void main(){world=(instanceMatrix*vec4(position,1.)).xyz;surfaceNormal=normal;seed=instanceMatrix[3].xyz;projectStreetShadow(world+normal*.06);gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);}`
  )
  batch('pads', unitBox, solid('#79747b'), 625)
  batch('buildings', unitBox, facade, 625)
  batch('roofs', unitBox, solid('#58606b'), 625)
  batch('trunks', unitBox, solid('#775f5c'), 625)
  batch('trees', new T.IcosahedronGeometry(0.5, 0), solid('#49675c'), 625)
  batch('palms', geometry, palmMat, 125)
  let last = ''
  function cell(ix, iz) {
    const k = ix + ':' + iz
    if (!cache.has(k)) cache.set(k, makeCell(ix, iz))
    return cache.get(k)
  }
  function emit(name, x, y, z, w, h, d, angle = 0) {
    const m = batches[name]
    dummy.position.set(x, y, z)
    dummy.scale.set(w, h, d)
    dummy.rotation.y = angle
    dummy.updateMatrix()
    m.setMatrixAt(m.count++, dummy.matrix)
  }
  function stream(x, z) {
    const ix = cellIndex(x),
      iz = cellIndex(z),
      key = ix + ':' + iz
    if (key === last) return false
    last = key
    for (const m of Object.values(batches)) m.count = 0
    const keep = new Set()
    for (let i = Math.max(0, ix - 2); i <= Math.min(CELL_COUNT - 1, ix + 2); i++)
      for (let j = Math.max(0, iz - 2); j <= Math.min(CELL_COUNT - 1, iz + 2); j++) {
        const key = i + ':' + j
        keep.add(key)
        const tile = cell(i, j)
        for (const b of tile.buildings) {
          emit('pads', b.x, 0.036, b.z, b.w + 4.2, 0.14, b.d + 4.2)
          emit('buildings', b.x, b.h / 2, b.z, b.w, b.h, b.d)
          emit('roofs', b.x, b.h + 0.49, b.z, b.w * 0.84, 0.98, b.d * 0.86)
        }
        for (const t of tile.trees) {
          emit('trunks', t.x, t.h * 0.22, t.z, 0.39, t.h * 0.44, 0.39)
          emit('trees', t.x, t.h * 0.67, t.z, t.h * 0.79, t.h * 0.84, t.h * 0.81, t.x * 0.25)
        }
        for (const t of tile.palms) emit('palms', t.x, 0, t.z, t.h, t.h, t.h, t.z)
      }
    for (const k of cache.keys()) if (!keep.has(k)) cache.delete(k)
    for (const m of Object.values(batches)) m.instanceMatrix.needsUpdate = true
    return true
  }
  function clear(x, z, r) {
    for (let i = cellIndex(x - r); i <= cellIndex(x + r); i++)
      for (let j = cellIndex(z - r); j <= cellIndex(z + r); j++) {
        const tile = cell(i, j)
        if (
          tile.boxes.some((b) => Math.abs(x - b.x) < b.hw + r && Math.abs(z - b.z) < b.hd + r) ||
          tile.trees.some((t) => (t.x - x) ** 2 + (t.z - z) ** 2 < (r + 0.24) ** 2) ||
          tile.palms.some((t) => (t.x - x) ** 2 + (t.z - z) ** 2 < (r + 0.2) ** 2)
        )
          return false
      }
    return true
  }
  return { stream, clear, geometry }
}
function beach(scene, colliders, palmGeo) {
  const anchor = group(scene, 1614, 0, 245),
    p = group(anchor)
  const wood = solid('#a98771'),
    coral = solid('#d67c80'),
    aqua = solid('#81bcb6'),
    brass = solid('#c59a76', 'metal')
  // The beach access ends in a marked turnout overlooking the pier.
  const turnout = group(
    p,
    beachTurnout.x - anchor.position.x,
    0,
    beachTurnout.z - anchor.position.z
  )
  const lotCenter = new T.Vector2(beachTurnout.x, beachTurnout.z)
  box(turnout, 0, 0, 0, beachTurnout.width, 0.038, beachTurnout.depth, turnoutAsphalt(lotCenter))
  const paint = roadPaint('#d7ccb7')
  for (let slot = -2; slot <= 2; slot++) {
    const stripe = box(turnout, slot * 3.35, 0.026, -1.78, 0.095, 0.013, 5.65, paint)
    stripe.rotation.y = -0.45
    box(turnout, slot * 3.35 + 2.75, 0.09, -4.69, 1.42, 0.18, 0.3, solid('#b4a399'))
  }
  for (const x of [-14, -10, 10, 14]) cylinder(turnout, x, 0.38, -7.39, 0.22, 0.76, wood)
  const parkingSign = group(turnout, 13.5, 0, -6.6)
  parkingSign.rotation.y = -0.33
  box(parkingSign, 0, 1.26, 0, 0.091, 2.5, 0.091, steel)
  box(parkingSign, 0, 2.28, 0, 0.91, 0.84, 0.1, aqua)
  sign(parkingSign, 'P', 0, 2.31, 0.057, 0.62, 0.66, '#f7f1d5')
  // A walkable ramp rises smoothly from the sand onto the pier deck.
  const deck = pierTimber()
  const ramp = box(p, 30.5, 1.08, 0, 25.12, 0.24, 10.8, deck)
  ramp.rotation.z = Math.atan2(2.4, 25)
  box(p, 189, 2.22, 0, 292, 0.36, 10.8, deck)
  for (let x = 44; x < 336; x += 5) {
    box(p, x, 2.405, 0, 0.034, 0.01, 10.7, dark)
    for (const side of [-1, 1]) {
      box(p, x, 1.54, side * 5.1, 0.18, 3.52, 0.18, wood)
      if (x < 332) rod(p, [x, 3.32, side * 5.1], [x + 5, 3.32, side * 5.1], 0.048, cream)
      if ((x - 44) % 25 === 0) {
        cylinder(p, x, 3.58, side * 5.1, 0.21, 0.28, gold)
        cylinder(p, x, 3.76, side * 5.1, 0.3, 0.08, dark)
      }
    }
  }
  const gateway = group(p, 17, 0, 0)
  gateway.rotation.y = -Math.PI / 2
  for (const s of [-1, 1]) {
    box(gateway, s * 5.83, 3.4, 0, 0.66, 6.8, 0.67, coral)
    box(gateway, s * 5.83, 3.49, 0.36, 0.075, 6.7, 0.04, pink)
  }
  box(gateway, 0, 6, 0, 12.4, 1.2, 0.65, aqua)
  sign(gateway, 'SOLANA   PIER', 0, 6.05, 0.35, 11, 0.93, '#fff3ce', 0, {
    italic: true,
    brightness: 1.55,
  })
  const rng = seeded(533)
  const palms = new T.InstancedMesh(palmGeo, palmMat, 50),
    dummy = new T.Object3D()
  for (let i = 0; i < 50; i++) {
    const x = i < 14 ? -9 + (i % 2) * 12 : 22 + rng() * 90,
      z = i < 14 ? -104 + i * 14 : -218 + rng() * 430
    if (Math.abs(z) < 8) {
      dummy.position.set(x, 0, z + 16)
    } else dummy.position.set(x, 0, z)
    const h = 6.7 + rng() * 4
    dummy.scale.set(h, h, h)
    dummy.rotation.y = rng() * 6.28
    dummy.updateMatrix()
    palms.setMatrixAt(i, dummy.matrix)
  }
  anchor.add(palms)
  for (let i = 0; i < 23; i++) {
    const x = 41 + rng() * 110,
      z = (i % 2 ? -1 : 1) * (15 + rng() * 82)
    cylinder(p, x, 1.14, z, 0.064, 2.28, wood)
    cylinder(p, x, 2.27, z, 3.45, 0.73, i % 3 === 0 ? coral : i % 3 === 1 ? cream : aqua, 0.04, 10)
    const towel = box(p, x - 0.35, 0.027, z + 1.15, 0.84, 0.04, 2.1, i % 2 ? coral : aqua)
    towel.rotation.y = i * 0.66
  }
  const hut = group(p, 146, 0, 28)
  hut.rotation.y = -0.3
  for (const dx of [-1.8, 1.8])
    for (const dz of [-1.5, 1.5]) box(hut, dx, 0.83, dz, 0.18, 1.66, 0.18, wood)
  box(hut, 0, 1.58, 0, 5.25, 0.24, 4.65, cream)
  box(hut, 0, 2.74, 0, 4.35, 2.25, 3.1, coral)
  box(hut, 0, 3.01, 1.57, 3.63, 0.8, 0.045, tintedWindow('#365166'))
  box(hut, 0, 3.99, 0, 5.41, 0.25, 4.1, aqua)
  sign(hut, 'OCEAN RESCUE', 0, 2.12, 1.59, 3.74, 0.38, '#fff3cb')
  colliders.add(1760, 273, 5.4, 4.6)
  for (let i = 0; i < 5; i++) box(hut, 0, 0.18 + i * 0.29, 3.78 - i * 0.4, 1.42, 0.17, 0.49, wood)
  for (const s of [-1, 1]) {
    rod(hut, [s * 0.8, 1.1, 3.85], [s * 0.8, 2.39, 1.75], 0.043, cream)
    box(hut, s * 2.45, 1.95, 0, 0.12, 0.84, 3.98, cream)
  }
  rod(hut, [1.7, 3.98, 0], [1.7, 6.35, 0], 0.037, cream)
  box(hut, 2.19, 6.05, 0, 1.01, 0.55, 0.036, coral)
  for (const [x, z] of [
    [184, 29],
    [170, 59],
    [196, 73],
    [161, -19],
    [180, -59],
    [193, -95],
  ]) {
    cylinder(p, x, 1.22, z, 0.071, 2.44, wood)
    cylinder(p, x, 2.55, z, 4.35, 0.81, cream, 0.05, 12)
    cylinder(p, x, 2.44, z, 3.64, 0.11, coral, 0.89, 12)
    for (const s of [-1, 1]) {
      const chair = group(p, x + s * 1.31, 0.1, z + 1.25)
      chair.rotation.y = 1.24
      box(chair, 0, 0.18, 0, 0.75, 0.085, 1.64, aqua)
      const back = box(chair, 0, 0.48, -0.66, 0.75, 0.67, 0.09, cream)
      back.rotation.x = -0.37
      for (const k of [-1, 1]) box(chair, k * 0.32, 0.09, 0, 0.052, 0.18, 1.32, wood)
    }
  }
  // The wheel turns as a rigid assembly. Cabins remain upright on their pivots.
  box(p, 231, 2.2, -26, 32, 0.4, 52, deck)
  for (let dx = -14; dx <= 14; dx += 7)
    for (let dz = -49; dz < 0; dz += 12) box(p, 231 + dx, 1.02, dz, 0.33, 2.04, 0.33, wood)
  const ride = group(anchor, 231, 2.4, -30)
  ride.rotation.y = 0.88
  const wheel = group(ride, 0, 18.55, 0),
    rim = group(wheel),
    cabins = []
  const hub = cylinder(rim, 0, 0, 0, 3.12, 2.6, teal, 1, 28)
  hub.rotation.z = Math.PI / 2
  for (const side of [-1, 1]) {
    const cap = cylinder(rim, side * 1.37, 0, 0, 2.22, 0.11, pink, 1, 28)
    cap.rotation.z = Math.PI / 2
  }
  for (let i = 0; i < 24; i++) {
    const a = (i * Math.PI) / 12,
      b = ((i + 1) * Math.PI) / 12,
      cy = 16.8 * Math.cos(a),
      cz = 16.8 * Math.sin(a),
      dy = 16.8 * Math.cos(b),
      dz = 16.8 * Math.sin(b)
    for (const s of [-1, 1]) {
      rod(rim, [s * 1.1, cy, cz], [s * 1.1, dy, dz], 0.13, s < 0 ? pink : teal)
      if (i % 2 === 0)
        rod(rim, [s * 1.0, 0, 0], [s * 1.1, cy, cz], 0.075, i % 4 === 0 ? gold : cream)
      box(rim, s * 1.13, cy, cz, 0.2, 0.32, 0.32, gold)
    }
    if (i % 2 === 0) {
      const cabin = group(ride)
      box(cabin, 0, -0.56, 0, 2.72, 1.16, 1.64, i % 4 ? coral : aqua)
      box(cabin, 0, 0.43, 0, 2.81, 0.14, 1.79, cream)
      for (const s of [-1, 1]) rod(cabin, [0, 0.42, s * 0.81], [0, 0.96, 0], 0.047, brass)
      bake(cabin)
      cabins.push({ cabin, a })
    }
  }
  bake(rim)
  const frame = group(ride)
  for (const s of [-1, 1])
    for (const side of [-1, 1]) rod(frame, [s * 4, 0, side * 9], [s * 1.6, 18.55, 0], 0.32, cream)
  bake(frame)
  colliders.add(1845, 215, 8.4, 16)
  const shorePalms = new T.InstancedMesh(palmGeo, palmMat, 8)
  for (const [i, [x, z, h]] of [
    [172, 32, 8.8],
    [183, 12, 9.5],
    [201, 30, 8.4],
    [163, 84, 9.3],
    [181, 90, 7.7],
    [113, -90, 8.4],
    [164, -76, 9.1],
    [131, 72, 7.2],
  ].entries()) {
    dummy.position.set(x, 0, z)
    dummy.rotation.y = i * 1.7
    dummy.scale.setScalar(h)
    dummy.updateMatrix()
    shorePalms.setMatrixAt(i, dummy.matrix)
  }
  anchor.add(shorePalms)
  const marker = group(p, 182, 0, 30)
  marker.rotation.y = 0.63
  for (const x of [-1.03, 1.03]) box(marker, x, 0.8, 0, 0.17, 1.6, 0.19, wood)
  box(marker, 0, 1.49, 0, 2.68, 0.64, 0.16, aqua)
  sign(marker, 'SOLANA BEACH', 0, 1.51, 0.087, 2.5, 0.43, '#fff1d6')
  const rescue = group(p, 172, 0, 46)
  rescue.rotation.y = -0.38
  for (const x of [-1.9, 1.9]) box(rescue, x, 0.99, 0, 0.095, 1.98, 0.11, wood)
  for (let i = 0; i < 4; i++) {
    const board = new T.Mesh(new T.SphereGeometry(1, 14, 10), i % 2 ? coral : aqua)
    board.scale.set(0.268, 1.19, 0.085)
    board.position.set(-1.32 + i * 0.8, 1.22, 0)
    board.rotation.z = (i - 1.4) * 0.14
    rescue.add(board)
  }
  box(rescue, 0, 1.3, -0.13, 3.88, 0.09, 0.1, wood)
  bake(p)
  anchor.traverse((o) => {
    if (o.isMesh && !o.material.transparent && !o.material.alphaTest)
      o.castShadow = o.receiveShadow = true
  })
  return (t, x, z) => {
    anchor.visible = Math.hypot(x - 1720, z - 245) < 760
    if (!anchor.visible) return
    wheel.rotation.x = t * 0.075
    for (const { cabin, a } of cabins)
      cabin.position.set(
        0,
        18.55 + 16.8 * Math.cos(a + wheel.rotation.x) - 0.95,
        16.8 * Math.sin(a + wheel.rotation.x)
      )
  }
}
function port(scene, colliders) {
  const area = group(scene, -1320, 0, 1080),
    p = group(area),
    r = seeded(4491)
  const paints = ['#987c77', '#826274', '#447b7e', '#9c845b'].map((c) => solid(c, 'metal'))
  for (let i = 0; i < 48; i++) {
    const x = 27 + (i % 8) * 15,
      z = -91 + Math.floor(i / 8) * 18
    box(p, x, 1.51, z, 11.8, 3.02, 3.45, paints[i % 4])
    if (r() > 0.42) box(p, x, 4.53, z, 11.8, 3.02, 3.45, paints[(i + 1) % 4])
    for (let k = -5; k <= 5; k++) box(p, x + k, 1.51, z + 1.748, 0.043, 2.9, 0.054, steel)
    colliders.add(x - 1320, z + 1080, 11.8, 3.45)
  }
  const orange = solid('#c98661', 'metal')
  for (let i = 0; i < 3; i++) {
    const x = -48 - i * 42,
      z = -28 + i * 23
    for (const a of [-6, 6])
      for (const b of [-4.5, 4.5]) {
        rod(p, [x + a, 0, z + b], [x + a * 0.65, 22, z + b * 0.65], 0.56, orange)
        colliders.add(x + a - 1320, z + b + 1080, 1.4, 1.4)
      }
    box(p, x, 22, z, 11, 2.4, 8.4, orange)
    box(p, x + 1, 25, z, 4.2, 3.6, 3.7, steel)
    rod(p, [x, 24, z], [x - 27, 40, z], 0.64, orange)
    rod(p, [x + 6, 27, z], [x - 27, 40, z], 0.13, cream)
    rod(p, [x - 27, 40, z], [x - 27, 13, z], 0.071, steel)
    box(p, x - 27, 12, z, 7.8, 0.8, 2.8, orange)
  }
  sign(p, 'PORT   CALDER', 35, 7.3, 67, 22, 2.1, '#f3c08c', 0, { italic: true })
  box(p, 37, 0.85, 83, 0.20, 1.7, 0.20, steel)
  box(p, 37, 1.68, 83, 2.7, 0.85, 0.14, steel)
  sign(p, 'DRYDOCK  /  PVP', 37, 1.7, 83.08, 2.44, 0.46, '#ffc387')
  colliders.add(-1283, 1163, 2.7, 0.2)
  for (const a of [24, 46]) box(p, a, 3.8, 66, 0.39, 7.6, 0.39, steel)
  bake(p)
  return area
}
function roadFurniture(scene, lighting) {
  const boards = group(scene)
  function board(x, z, angle, name, sub) {
    const p = group(boards, x, 0, z)
    p.rotation.y = angle
    for (const side of [-1, 1]) box(p, side * 16.6, 4.35, 0, 0.23, 8.7, 0.24, steel)
    box(p, 0, 8.55, 0, 33.5, 0.25, 0.3, steel)
    box(p, 0, 7.57, 0, 12.8, 2.1, 0.25, solid('#25584f'))
    box(p, 0, 8.54, 0.15, 12.6, 0.061, 0.03, cream)
    sign(p, name, 0, 7.79, 0.14, 11.7, 0.92, '#f8f1d6')
    sign(p, sub, 0, 6.98, 0.14, 11.1, 0.39, '#d3ecbd')
  }
  board(200, -180, -Math.PI / 2, 'SOLANA BEACH   ↑', 'ROUTE  8     /     EAST')
  board(-490, -310, -1.96, 'NEON MILE   ↗', 'DOWNTOWN     /     NEXT JUNCTION')
  board(1418, 233, -1.88, 'BEACHFRONT   →', 'OCEAN DRIVE     /     END ROUTE 8')
  board(-1320, 719, Math.PI, 'PORT CALDER   ↑', 'HARBOR WAY     /     SOUTH')
  bake(boards, true)
  const count = barriers.length,
    dummy = new T.Object3D()
  const blocks = new T.InstancedMesh(unitBox, solid('#a4979a'), count),
    rails = new T.InstancedMesh(unitBox, steel, count),
    posts = new T.InstancedMesh(unitBox, dark, count * 2),
    markers = new T.InstancedMesh(unitBox, neon('#ffca82', 1.07), count)
  const batches = [blocks, rails, posts, markers]
  for (const mesh of batches) {
    mesh.count = 0
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    scene.add(mesh)
  }
  const add = (mesh, x, y, z, w, h, d, yaw) => {
    dummy.position.set(x, y, z)
    dummy.rotation.y = yaw
    dummy.scale.set(w, h, d)
    dummy.updateMatrix()
    mesh.setMatrixAt(mesh.count++, dummy.matrix)
  }
  const freeway = routes[0],
    lamps = group(scene)
  let total = 0,
    next = 18
  for (let j = 1; j < freeway.path.length; j++) {
    const a = freeway.path[j - 1],
      b = freeway.path[j],
      dx = b.x - a.x,
      dz = b.z - a.z,
      len = Math.hypot(dx, dz)
    while (next < total + len) {
      const t = (next - total) / len,
        x = a.x + t * dx,
        z = a.z + t * dz,
        s = Math.floor(next / 66) % 2 ? 1 : -1
      const ox = (s * dz) / len,
        oz = (-s * dx) / len,
        px = x + ox * 16.6,
        pz = z + oz * 16.6
      box(lamps, px, 4.7, pz, 0.14, 9.4, 0.14, steel)
      rod(lamps, [px, 9.18, pz], [px - ox * 2.3, 9.72, pz - oz * 2.3], 0.075, steel)
      box(lamps, px - ox * 2.3, 9.72, pz - oz * 2.3, 0.91, 0.13, 0.73, gold)
      lighting.addLamp(px - ox * 2.3, 9.55, pz - oz * 2.3)
      next += 66
    }
    total += len
  }
  bake(lamps)
  return (x, z) => {
    for (const mesh of batches) mesh.count = 0
    for (const b of barriers) {
      if (Math.abs(b.x - x) > 860 || Math.abs(b.z - z) > 860) continue
      const y = Math.atan2(b.dx, b.dz)
      if (!b.side) {
        add(blocks, b.x, 0.38, b.z, 0.77, 0.76, b.len, y)
        add(markers, b.x, 0.773, b.z, 0.57, 0.017, 0.18, y)
      } else {
        add(rails, b.x, 0.72, b.z, 0.16, 0.23, b.len, y)
        for (const k of [-0.25, 0.25])
          add(posts, b.x + b.dx * b.len * k, 0.37, b.z + b.dz * b.len * k, 0.095, 0.71, 0.14, y)
      }
    }
    for (const mesh of batches) {
      mesh.instanceMatrix.needsUpdate = true
      mesh.computeBoundingSphere()
    }
  }
}
function traffic(scene) {
  const lanes = [
    routes[0],
    routes.find((r) => r.name === 'Ocean Drive'),
    routes.find((r) => r.name === 'Harbor Way'),
  ]
  const paths = lanes.map((road) => {
    const line = []
    let length = 0
    for (let i = 1; i < road.path.length; i++) {
      const a = road.path[i - 1],
        b = road.path[i],
        dx = b.x - a.x,
        dz = b.z - a.z,
        len = Math.hypot(dx, dz)
      line.push({ a, dx: dx / len, dz: dz / len, len, start: length })
      length += len
    }
    return { line, length, width: road.width }
  })
  const cars = Array.from({ length: 38 }, (_, i) => ({
    path: paths[i % 3],
    phase: i * 337 + 114,
    speed: 15 + (i % 7) * 2.4,
    x: 0,
    z: 0,
    dx: 0,
    dz: 0,
    initialized: false,
  }))
  function shell(profile) {
    const pos = [],
      idx = []
    for (const [z, w, base, top, cap] of profile)
      pos.push(-w, base, z, w, base, z, cap, top, z, -cap, top, z)
    for (let i = 0; i < profile.length - 1; i++)
      for (let j = 0; j < 4; j++) {
        const a = i * 4 + j,
          b = i * 4 + ((j + 1) % 4)
        idx.push(a, b, a + 4, b, b + 4, a + 4)
      }
    const end = (profile.length - 1) * 4
    idx.push(0, 2, 1, 0, 3, 2, end, end + 1, end + 2, end, end + 2, end + 3)
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    g.setIndex(idx)
    g.computeVertexNormals()
    return g
  }
  const shapes = [
    shell([
      [-2.16, 0.75, 0.31, 0.66, 0.73],
      [-1.83, 0.93, 0.29, 0.84, 0.88],
      [-1.26, 0.96, 0.27, 0.9, 0.91],
      [0.8, 0.95, 0.27, 0.82, 0.89],
      [1.8, 0.88, 0.3, 0.68, 0.84],
      [2.16, 0.74, 0.34, 0.57, 0.73],
    ]),
    shell([
      [-1.41, 0.77, 0.82, 0.84, 0.73],
      [-0.75, 0.81, 0.85, 1.31, 0.63],
      [0.14, 0.81, 0.82, 1.33, 0.65],
      [0.91, 0.78, 0.79, 0.84, 0.71],
    ]),
    unitBox,
    unitBox,
    new T.CylinderGeometry(0.347, 0.347, 0.2, 12).rotateZ(Math.PI / 2),
  ]
  const dummy = new T.Object3D(),
    parts = [
      solid('#c4c2bc', 'metal'),
      solid('#3f4757', 'metal'),
      neon('#ffcda2', 1.6),
      neon('#fa547b', 1.7),
      solid('#292b34'),
    ].map((m, i) => {
      const p = new T.InstancedMesh(shapes[i], m, cars.length * (i === 4 ? 4 : 1))
      p.frustumCulled = false
      p.instanceMatrix.setUsage(T.DynamicDrawUsage)
      scene.add(p)
      return p
    })
  const tint = new T.Color()
  return {
    cars,
    update(t, px, pz, dt, shared) {
      let n = 0,
        wheels = 0
      for (const [i, c] of cars.entries()) {
        const relX = px - c.x,
          relZ = pz - c.z,
          front = relX * c.dx + relZ * c.dz,
          side = Math.abs(relX * c.dz - relZ * c.dx)
        const follow = c.initialized && side < 2.3 && front > 0 ? clamp((front - 5) / 13, 0, 1) : 1
        c.phase = shared ? i * 337 + 114 + c.speed * t : c.phase + c.speed * dt * follow
        const path = c.path,
          step = c.phase % (path.length * 2),
          dir = step < path.length ? 1 : -1,
          s = dir === 1 ? step : 2 * path.length - step
        const seg = path.line.find((l) => s <= l.start + l.len) || path.line.at(-1),
          lane = dir * (path.width * 0.23)
        c.x = seg.a.x + seg.dx * (s - seg.start) - seg.dz * lane
        c.z = seg.a.z + seg.dz * (s - seg.start) + seg.dx * lane
        c.dx = dir * seg.dx
        c.dz = dir * seg.dz
        c.initialized = true
        if (Math.abs(c.x - px) > 440 || Math.abs(c.z - pz) > 440) continue
        const yaw = Math.atan2(c.dx, c.dz)
        dummy.rotation.y = yaw
        dummy.scale.set(1, 1, 1)
        dummy.position.set(c.x, 0, c.z)
        dummy.updateMatrix()
        parts[0].setMatrixAt(n, dummy.matrix)
        parts[1].setMatrixAt(n, dummy.matrix)
        for (const [j, dist, h, w] of [
          [2, 2.16, 0.54, 1.45],
          [3, -2.168, 0.64, 1.55],
        ]) {
          dummy.position.set(c.x + c.dx * dist, h, c.z + c.dz * dist)
          dummy.scale.set(w, 0.061, 0.032)
          dummy.updateMatrix()
          parts[j].setMatrixAt(n, dummy.matrix)
        }
        if (Math.abs(c.x - px) < 135 && Math.abs(c.z - pz) < 135) {
          dummy.scale.set(1, 1, 1)
          for (const a of [-0.91, 0.91])
            for (const b of [-1.32, 1.29]) {
              dummy.position.set(c.x + c.dz * a + c.dx * b, 0.351, c.z - c.dx * a + c.dz * b)
              dummy.updateMatrix()
              parts[4].setMatrixAt(wheels++, dummy.matrix)
            }
        }
        parts[0].setColorAt(
          n,
          tint.set(['#fbddb3', '#cc777d', '#b0bdcd', '#81a7a2', '#8b87a6'][i % 5])
        )
        n++
      }
      for (const [i, p] of parts.entries()) {
        p.count = i === 4 ? wheels : n
        p.instanceMatrix.needsUpdate = true
      }
      if (parts[0].instanceColor) parts[0].instanceColor.needsUpdate = true
    },
  }
}
export function buildDistricts(scene, colliders, lighting) {
  const clock = { value: 0 }
  terrain(scene, clock, lighting)
  asphalt(scene, lighting)
  const updateBarriers = roadFurniture(scene, lighting)
  const lots = streamedLots(scene, lighting),
    updateBeach = beach(scene, colliders, lots.geometry),
    docks = port(scene, colliders),
    motorists = traffic(scene)
  return {
    clear: lots.clear,
    traffic: motorists.cars,
    update(t, x, z, dt, shared) {
      clock.value = t
      if (lots.stream(x, z)) updateBarriers(x, z)
      updateBeach(t, x, z)
      docks.visible = Math.hypot(x + 1320, z - 1080) < 720
      motorists.update(t, x, z, dt, shared)
    },
  }
}
