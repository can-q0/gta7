import * as T from 'three'
import { landing, surfaceOffset } from '../../shared/breakwater.js'
import { SKY_PRESETS, SUN_DIR_GLSL, cloudNoiseTexture } from './atmosphere.js'

// Displacement and shading sample the same waves. The wake travels out from the
// sailing line and continues spreading for several seconds after docking.
const surface = `
uniform float clock, center, throttle, sinceDock, sailed, boatX, boatCos, boatSin;
float swellHeight(vec2 p){
  return .070*sin(.72*p.x+.54*p.y-1.55*clock+.68*sin(.23*p.y+.13*p.x))+.043*sin(.19*p.x-.84*p.y+1.13*clock+.56*cos(.29*p.x-.14*p.y));
}
vec2 toBoatLocal(vec2 p){
  vec2 d=p-vec2(boatX,center);
  return vec2(d.x*boatCos-d.y*boatSin, d.x*boatSin+d.y*boatCos);
}
float wakeFromLocal(vec2 l){
  float aft=l.y+3.6;
  float distCap=max(22.,sailed);
  if(aft<-1.||aft>distCap+10.||sinceDock>28.) return 0.;
  float side=abs(l.x);
  float travel=clamp(aft,0.,26.);
  float after=max(0.,sinceDock);
  float edge=side-(1.32+.31*travel+min(after,10.)*.78);
  if(abs(edge)>7.) return 0.;
  float envelope=smoothstep(-1.,1.6,aft)*(1.-smoothstep(distCap+4.,distCap+10.,aft))
    *exp(-.065*travel-.20*after)*exp(-abs(edge)*.69);
  return .35*envelope*cos(edge*3.5+.24*sin(aft*.81-clock*1.1));
}
float wakeHeight(vec2 p){return wakeFromLocal(toBoatLocal(p));}
float heightAt(vec2 p){return swellHeight(p)+wakeHeight(p);}
`
export function harborSurface(scene) {
  const uniforms = Object.fromEntries(
    ['clock', 'center', 'throttle', 'sinceDock', 'sailed', 'boatX', 'boatCos', 'boatSin'].map((k) => [
      k,
      { value: k === 'boatX' ? -8 : k === 'boatCos' ? 1 : 0 }
    ])
  )
  uniforms.uCloudTex = { value: cloudNoiseTexture() }
  const fogC = new T.Color(SKY_PRESETS.breakwater.fogHex)
  const fogVec = `vec3(${fogC.r.toFixed(4)}, ${fogC.g.toFixed(4)}, ${fogC.b.toFixed(4)})`
  const geometry = new T.PlaneGeometry(1, 1, 96, 76)
  // Concentrate vertices around the harbor while keeping the distant horizon.
  const pos = geometry.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) * 2,
      y = pos.getY(i) * 2
    pos.setXY(
      i,
      x * 54 + Math.sign(x) * (118 * Math.abs(x) ** 6 + 1400 * Math.abs(x) ** 18),
      y * 48 + Math.sign(y) * (125 * Math.abs(y) ** 6 + 1400 * Math.abs(y) ** 18)
    )
  }
  geometry.computeBoundingSphere()
  const water = new T.Mesh(
    geometry,
    new T.ShaderMaterial({
      uniforms,
      vertexShader:
        surface +
        `
      varying vec3 wp;
      void main(){vec4 world=modelMatrix*vec4(position,1.);world.y+=heightAt(world.xz);wp=world.xyz;
      gl_Position=projectionMatrix*viewMatrix*world;}`,
      fragmentShader:
        surface +
        `
      uniform sampler2D uCloudTex;
      varying vec3 wp;
      void main(){
        vec2 p = wp.xz;
        vec2 lb = toBoatLocal(p);
        float sh = swellHeight(p), wake = wakeFromLocal(lb);
        float h = sh + wake;
        vec3 toCam = cameraPosition - wp;
        float dist = length(toCam);
        vec3 v = toCam / max(dist, 0.0001);
        float nearField = 1.0 - smoothstep(14.0, 95.0, dist);
        float midField = 1.0 - smoothstep(45.0, 260.0, dist);

        // Multi-octave crossing wind chop and crisp capillary micro-ripples
        vec2 drift = p + vec2(sin(0.87 * p.y + 0.29 * p.x + clock * 0.42), sin(0.96 * p.x - 0.17 * p.y - clock * 0.46)) * 0.44;
        vec2 r1 = vec2(sin(dot(drift, vec2(4.4, 3.6)) + clock * 2.1 + h * 7.0), cos(dot(drift, vec2(-3.3, 4.9)) - clock * 2.4));
        vec2 r2 = vec2(sin(dot(p, vec2(11.6, -7.8)) - clock * 3.1 + r1.x), cos(dot(p, vec2(8.4, 12.2)) + clock * 2.8 + r1.y));
        vec2 r3 = vec2(sin(dot(p, vec2(-22.0, 17.5)) + clock * 4.2), cos(dot(p, vec2(19.5, 24.0)) - clock * 3.9));

        float hx = swellHeight(p + vec2(0.09, 0.0));
        float hz = swellHeight(p + vec2(0.0, 0.09));
        if (abs(wake) > 0.002) {
          hx += wakeFromLocal(lb + vec2(0.09 * boatCos, 0.09 * boatSin));
          hz += wakeFromLocal(lb + vec2(-0.09 * boatSin, 0.09 * boatCos));
        }
        vec3 n = normalize(
          vec3((h - hx) / 0.09, 1.0, (h - hz) / 0.09)
          + vec3(r1.x, 0.0, r1.y) * 0.072 * midField
          + vec3(r2.x, 0.0, r2.y) * 0.038 * nearField
          + vec3(r3.x, 0.0, r3.y) * 0.020 * nearField
        );

        vec3 sunDir = ${SUN_DIR_GLSL};
        float ndv = max(0.0, dot(n, v));
        // Physical Schlick Fresnel (F0 = 0.024 for coastal seawater)
        float fresnel = 0.024 + 0.976 * pow(1.0 - ndv, 4.5);
        vec3 reflDir = reflect(-v, n);
        float reflH = max(reflDir.y, 0.02);
        vec3 skyRefl = mix(vec3(0.76, 0.67, 0.54), vec3(0.11, 0.31, 0.50), smoothstep(0.0, 0.56, reflH));
        // Live drifting sunlit cloud reflection across the ocean surface!
        vec2 cUV = reflDir.xz / (reflH + 0.22) * 0.28 + vec2(clock * 0.0038, -clock * 0.0019);
        vec2 cRef = texture2D(uCloudTex, cUV).rg;
        float cMask = smoothstep(0.46, 0.78, cRef.r * 0.65 + cRef.g * 0.35) * smoothstep(0.04, 0.24, reflH);
        skyRefl = mix(skyRefl, vec3(0.95, 0.88, 0.78), cMask * 0.42);
        float sunRefl = pow(max(dot(reflDir, sunDir), 0.0), 6.0);
        skyRefl += vec3(0.62, 0.42, 0.20) * sunRefl * 0.48;

        // Deep coastal ocean color + emerald-turquoise subsurface crest backlighting & shallow quay glow
        float nearSouth = (1.0 - smoothstep(0.0, 1.75, abs(p.y - 10.05))) * step(-38.5, p.x) * step(p.x, 38.8);
        float nearEast = (1.0 - smoothstep(0.0, 1.75, abs(p.x - 38.05))) * step(-68.0, p.y) * step(p.y, 10.8);
        float nearJetty = (1.0 - smoothstep(0.0, 2.2, abs(p.x + 47.0))) * step(-28.0, p.y) * step(p.y, 46.5);
        float shallowMask = clamp(max(max(nearSouth, nearEast), nearJetty) * 1.4, 0.0, 1.0);
        vec3 deepSea = mix(vec3(0.009, 0.054, 0.076), vec3(0.022, 0.135, 0.145), shallowMask * 0.65);
        vec3 sssTint = vec3(0.036, 0.24, 0.20);
        float crest = smoothstep(-0.02, 0.14, h);
        float backLit = pow(max(dot(-v, sunDir + n * 0.45), 0.0), 3.0) * (0.45 + 0.55 * crest);
        vec3 waterBody = deepSea + sssTint * (0.30 * crest + 0.78 * backLit);

        vec3 c = mix(waterBody, skyRefl, clamp(fresnel * 1.10, 0.0, 0.96));

        // Dual-lobe HDR golden GGX-style solar glitter across the ripples
        vec3 halfV = normalize(v + sunDir);
        float ndh = max(dot(n, halfV), 0.0);
        c += vec3(2.85, 1.98, 1.05) * pow(ndh, 280.0) + vec3(0.62, 0.44, 0.23) * pow(ndh, 36.0) * 0.48;

        // Frothy boat stern wake, twin-outboard jet wash & bow wave spray
        float aft = lb.y - 3.5, beam = abs(lb.x);
        float jet = step(0.0, aft) * exp(-max(aft, 0.0) * 0.21) * exp(-pow(beam / (1.3 + 0.10 * max(0.0, aft)), 2.0)) * throttle;
        float bowSpray = exp(-pow((lb.y + 3.8) / 1.4, 2.0)) * exp(-pow((beam - 0.9) / 0.85, 2.0)) * throttle * 0.65;
        float foamTex = texture2D(uCloudTex, p * 0.22 + vec2(clock * 0.02, -clock * 0.015)).b;
        float cell = 0.44 + 0.36 * foamTex + 0.20 * r2.x;
        float wakeFoam = smoothstep(0.08, 0.24, wake) * (0.50 + 0.36 * cell) + (jet + bowSpray) * (0.42 + 0.52 * cell);

        // Realistic coastal shoreline surf foam lapping along South quay, East quay & lighthouse jetty
        float shoreWave = 0.55 + 0.45 * sin(clock * 2.2 + (p.x + p.y) * 1.4 + r1.x * 1.5);
        float shoreFoam = max(max(nearSouth, nearEast), nearJetty) * shoreWave * (0.46 + 0.54 * cell) * 0.76;

        float totalFoam = clamp(wakeFoam + shoreFoam, 0.0, 0.94);
        vec3 foamCol = vec3(0.86, 0.91, 0.88) * (0.86 + 0.22 * max(dot(n, sunDir), 0.0));
        c = mix(c, foamCol, totalFoam);

        // Ambient occlusion directly beneath the RHIB hull
        c *= 1.0 - 0.44 * (1.0 - smoothstep(0.75, 1.48, length(lb * vec2(0.43, 0.22))));

        // Seamless Breakwater coastal horizon fog with directional warm Mie sun inscattering
        float fogAmt = 1.0 - exp(-pow(dist * ${SKY_PRESETS.breakwater.fogDensity.toFixed(4)}, 1.75));
        float sunInscatter = pow(max(dot(-v, sunDir), 0.0), 4.5);
        vec3 fogCol = ${fogVec} + vec3(0.24, 0.17, 0.09) * sunInscatter;
        c = mix(c, fogCol, clamp(fogAmt, 0.0, 0.96));

        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
    })
  )
  water.rotation.x = -Math.PI / 2
  water.position.set(26, landing.water, 24)
  scene.add(water)
  return uniforms
}

const drops = new T.IcosahedronGeometry(1, 1),
  ring = new T.RingGeometry(0.86, 1, 52)
const pose = new T.Object3D()
function splashMesh(scene) {
  const spray = new T.InstancedMesh(
    drops,
    new T.MeshStandardMaterial({
      color: 0xeaf6f4,
      roughness: 0.35,
      metalness: 0.05,
      transparent: true,
      depthWrite: false
    }),
    42
  )
  spray.frustumCulled = false
  const ripple = new T.Mesh(
    ring,
    new T.MeshBasicMaterial({
      color: 0xdff2ec,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide
    })
  )
  const rippleInner = new T.Mesh(
    ring,
    new T.MeshBasicMaterial({
      color: 0xeef8f5,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide
    })
  )
  ripple.rotation.x = rippleInner.rotation.x = -Math.PI / 2
  scene.add(spray, ripple, rippleInner)
  return { spray, ripple, rippleInner }
}
// Snapshots carry the impact time and coordinates, so a remote camera sees
// the splash where the player entered even after they start swimming away.
export function harborSplashes(scene) {
  const pool = []
  return (match, now, t, center, sinceDock) => {
    for (const f of pool) if (f) f.spray.visible = f.ripple.visible = f.rippleInner.visible = false
    for (const p of match?.players || []) {
      const e = p.waterEntry
      if (!e) continue
      const age = (now - e.at) / 1000
      if (age < 0 || age > 1.65) continue
      const { spray, ripple, rippleInner } = (pool[p.slot] ||= splashMesh(scene))
      const waterline = landing.water + surfaceOffset(e.x, e.z, t, center, sinceDock)
      ripple.visible = true
      ripple.position.set(e.x, waterline + 0.055, e.z)
      ripple.scale.setScalar(0.32 + age * 1.75)
      ripple.material.opacity = 0.72 * (1 - age / 1.65) ** 1.5
      rippleInner.visible = age > 0.14 && age < 1.35
      if (rippleInner.visible) {
        const ia = (age - 0.14) / 1.21
        rippleInner.position.set(e.x, waterline + 0.06, e.z)
        rippleInner.scale.setScalar(0.2 + ia * 1.65)
        rippleInner.material.opacity = 0.54 * (1 - ia) ** 1.6
      }
      spray.visible = age < 0.88
      if (!spray.visible) continue
      spray.position.set(e.x, waterline, e.z)
      spray.material.opacity = Math.min(0.92, (0.88 - age) * 3.4)
      for (let i = 0; i < spray.count; i++) {
        const a = i * 2.4 + p.slot,
          speed = 0.72 + (i % 9) * 0.22,
          vertical = 1.6 + (i % 7) * 0.5
        const r = 0.16 + age * speed,
          y = vertical * age - 5.8 * age * age
        pose.position.set(r * Math.cos(a), y, r * Math.sin(a))
        const size = y < -0.04 ? 0 : 0.032 + (i % 4) * 0.013
        pose.scale.set(size, size * 1.75, size)
        pose.updateMatrix()
        spray.setMatrixAt(i, pose.matrix)
      }
      spray.instanceMatrix.needsUpdate = true
    }
  }
}
