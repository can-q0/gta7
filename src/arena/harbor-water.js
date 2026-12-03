import * as T from 'three'
import { landing, surfaceOffset } from '../../shared/breakwater.js'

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
  const geometry = new T.PlaneGeometry(1, 1, 112, 88)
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
      varying vec3 wp;
      void main(){vec2 p=wp.xz;
        vec2 lb=toBoatLocal(p);
        float sh=swellHeight(p), wake=wakeFromLocal(lb);
        float h=sh+wake;
        vec3 toCam=cameraPosition-wp;
        float dist=length(toCam);
        vec3 v=toCam/max(dist,0.0001);
        float nearField=1.-smoothstep(10.,65.,dist);
        vec2 drift=p+vec2(sin(.87*p.y+.29*p.x+clock*.36),sin(.96*p.x-.17*p.y-clock*.41))*.41;
        vec2 ripple=vec2(sin(dot(drift,vec2(4.8,3.9))+clock*2.+h*7.),cos(dot(drift,vec2(-3.6,5.2))-clock*2.4));
        float hx=swellHeight(p+vec2(.09,0.));
        float hz=swellHeight(p+vec2(0.,.09));
        if(abs(wake)>0.002){
          hx+=wakeFromLocal(lb+vec2(.09*boatCos,.09*boatSin));
          hz+=wakeFromLocal(lb+vec2(-.09*boatSin,.09*boatCos));
        }
        vec3 n=normalize(vec3((h-hx)/.09,1.,(h-hz)/.09)+vec3(ripple.x,0.,ripple.y)*.072*nearField);
        float fresnel=pow(1.-max(0.,dot(n,v)),2.5);
        vec3 c=mix(vec3(.016,.109,.124),vec3(.41,.55,.57),fresnel);
        c+=vec3(.8,.64,.36)*pow(max(dot(n,normalize(v+normalize(vec3(-.63,.48,-.64)))),0.),78.);
        float aft=lb.y-3.5,beam=abs(lb.x);
        float jet=step(0.,aft)*exp(-max(aft,0.)*.23)*exp(-pow(beam/(1.25+.09*max(0.,aft)),2.))*throttle;
        float bubbles=.54+.28*sin(p.y*5.6+clock*4.7+sin(p.x*8.))+.18*ripple.x;
        float foam=smoothstep(.09,.26,wake)*(.51+.31*bubbles)+jet*(.37+.48*bubbles);
        c=mix(c,vec3(.74,.84,.79),clamp(foam,0.,.94));
        c*=1.-.35*(1.-smoothstep(.8,1.43,length(lb*vec2(.43,.22))));
        c=mix(c,vec3(.69,.65,.55),smoothstep(105.,780.,dist)*.92);
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`
    })
  )
  water.rotation.x = -Math.PI / 2
  water.position.set(26, landing.water, 24)
  scene.add(water)
  return uniforms
}

const drops = new T.IcosahedronGeometry(1, 0),
  ring = new T.RingGeometry(0.9, 1, 52)
const pose = new T.Object3D()
function splashMesh(scene) {
  const spray = new T.InstancedMesh(
    drops,
    new T.MeshBasicMaterial({ color: 0xd8f9f4, transparent: true, depthWrite: false }),
    38
  )
  spray.frustumCulled = false
  const ripple = new T.Mesh(
    ring,
    new T.MeshBasicMaterial({
      color: 0xd1ece4,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide
    })
  )
  ripple.rotation.x = -Math.PI / 2
  scene.add(spray, ripple)
  return { spray, ripple }
}
// Snapshots carry the impact time and coordinates, so a remote camera sees
// the splash where the player entered even after they start swimming away.
export function harborSplashes(scene) {
  const pool = []
  return (match, now, t, center, sinceDock) => {
    for (const f of pool) if (f) f.spray.visible = f.ripple.visible = false
    for (const p of match?.players || []) {
      const e = p.waterEntry
      if (!e) continue
      const age = (now - e.at) / 1000
      if (age < 0 || age > 1.55) continue
      const { spray, ripple } = (pool[p.slot] ||= splashMesh(scene))
      const waterline = landing.water + surfaceOffset(e.x, e.z, t, center, sinceDock)
      ripple.visible = true
      ripple.position.set(e.x, waterline + 0.055, e.z)
      ripple.scale.setScalar(0.32 + age * 1.6)
      ripple.material.opacity = 0.78 * (1 - age / 1.55) ** 1.5
      spray.visible = age < 0.83
      if (!spray.visible) continue
      spray.position.set(e.x, waterline, e.z)
      spray.material.opacity = Math.min(1, (0.83 - age) * 3.6)
      for (let i = 0; i < spray.count; i++) {
        const a = i * 2.4 + p.slot,
          speed = 0.72 + (i % 9) * 0.21,
          vertical = 1.5 + (i % 7) * 0.47
        const r = 0.16 + age * speed,
          y = vertical * age - 5.8 * age * age
        pose.position.set(r * Math.cos(a), y, r * Math.sin(a))
        const size = y < -0.04 ? 0 : 0.032 + (i % 4) * 0.012
        pose.scale.set(size, size * 1.7, size)
        pose.updateMatrix()
        spray.setMatrixAt(i, pose.matrix)
      }
      spray.instanceMatrix.needsUpdate = true
    }
  }
}
