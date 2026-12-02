import * as T from 'three'
import { solarUniforms, solarShadowGLSL, daylight } from './sunlight.js'

// The terrain and street meshes use custom surface shaders. Sample the same
// directional shadow map that Three uses on the Comet, pedestrians and street furniture.
export const shadowVertex = `
#include <shadowmap_pars_vertex>
void projectStreetShadow(vec3 p){
#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
  vDirectionalShadowCoord[0]=directionalShadowMatrix[0]*vec4(p+vec3(0.,.025,0.),1.);
#endif
}`

export const streetLightGLSL =
  `
#include <common>
#include <packing>
#include <shadowmap_pars_fragment>
uniform vec3 carLamps;
uniform vec2 beamAxis;
uniform vec3 lampPositions[3];
uniform float lampLevel;
uniform float headlampLevel;
` +
  solarShadowGLSL +
  `
vec3 localLight(vec3 p,vec3 n){
  vec3 color=vec3(0.);
  for(int i=0;i<3;i++){
    vec3 delta=lampPositions[i]-p;
    float d2=max(dot(delta,delta),1.);
    float pool=(1.-smoothstep(100.,480.,d2))*max(0.,dot(n,delta))*inversesqrt(d2);
    color+=vec3(1.,.65,.34)*(46./(d2+2.))*pool*lampLevel;
  }
  vec3 offset=p-carLamps;
  float reach=dot(offset.xz,beamAxis);
  float crossRoad=abs(dot(offset.xz,vec2(beamAxis.y,-beamAxis.x)));
  float width=.42+max(reach,0.)*.12;
  float spread=(crossRoad-.76)/width;
  float vertical=smoothstep(-2.1,-.52,offset.y)*(1.-smoothstep(.08,.38,offset.y+reach*.019));
  float beam=exp(-.92*spread*spread)*smoothstep(.2,2.2,reach)*(1.-smoothstep(9.,45.,reach))*vertical;
  return color+vec3(.78,.87,1.)*beam*1.85*headlampLevel;
}
vec3 lightSurface(vec3 base,vec3 p,vec3 n,float shade){
  float highSun=smoothstep(.17,.70,sunDirection.y);
  float direct=smoothstep(-.08,.67,dot(n,sunDirection));
  vec3 fill=mix(vec3(.25,.31,.43),vec3(.61,.68,.79),daylight);
  vec3 sun=mix(vec3(.91,.63,.39),vec3(.67,.66,.58),highSun);
  return base*(fill+sun*(.27+.77*direct)*shade*daylight)+(base+.047)*localLight(p,n);
}`

export function createStreetLighting(scene, sun) {
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  Object.assign(sun.shadow.camera, {
    left: -62,
    right: 62,
    top: 62,
    bottom: -62,
    near: 1,
    far: 315,
  })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.bias = -0.00042
  sun.shadow.normalBias = 0.045
  scene.add(sun.target)
  const right = new T.Vector3(),
    up = new T.Vector3(),
    skyUp = new T.Vector3(0, 1, 0)
  const fixtures = [],
    nearest = Array(3),
    distances = Array(3)
  const lamps = Array.from({ length: 3 }, () => {
    const lamp = new T.PointLight('#ffc68d', 0, 23, 1.65)
    scene.add(lamp)
    return lamp
  })
  const headlights = new T.SpotLight('#daeaff', 0, 47, 0.34, 0.72, 1.32)
  scene.add(headlights, headlights.target)
  const uniforms = {
    carLamps: { value: headlights.position },
    beamAxis: { value: new T.Vector2(0, 1) },
    lampPositions: { value: lamps.map((l) => l.position) },
    lampLevel: { value: 0 },
    headlampLevel: { value: 0 },
  }
  let lastX = Infinity,
    lastZ = Infinity
  return {
    uniforms,
    addLamp(x, y, z) {
      fixtures.push(new T.Vector3(x, y, z))
    },
    update(focus, car) {
      const direction = solarUniforms.sunDirection.value
      const target = sun.target.position.set(focus.x, 2, focus.z)
      right.crossVectors(skyUp, direction).normalize()
      up.crossVectors(direction, right)
      // Snap in light space. Shadows stay put on the pavement while the camera moves.
      const texel = 124 / sun.shadow.mapSize.x
      const u = target.dot(right),
        v = target.dot(up)
      target.addScaledVector(right, Math.round(u / texel) * texel - u)
      target.addScaledVector(up, Math.round(v / texel) * texel - v)
      sun.position.copy(direction).multiplyScalar(154).add(target)
      if (Math.abs(focus.x - lastX) + Math.abs(focus.z - lastZ) > 3) {
        distances.fill(Infinity)
        nearest.fill(null)
        for (const f of fixtures) {
          const d = (f.x - focus.x) ** 2 + (f.z - focus.z) ** 2
          for (let i = 0; i < 3; i++) {
            if (d >= distances[i]) continue
            for (let j = 2; j > i; j--) {
              distances[j] = distances[j - 1]
              nearest[j] = nearest[j - 1]
            }
            distances[i] = d
            nearest[i] = f
            break
          }
        }
        for (let i = 0; i < 3; i++) if (nearest[i]) lamps[i].position.copy(nearest[i])
        lastX = focus.x
        lastZ = focus.z
      }
      const dusk = 1 - T.MathUtils.smoothstep(direction.y, -0.06, 0.18)
      uniforms.lampLevel.value = 0.09 + 1.3 * dusk
      for (const lamp of lamps) lamp.intensity = 43 * uniforms.lampLevel.value
      const pos = car.root.position,
        yaw = car.root.rotation.y,
        dx = Math.sin(yaw),
        dz = Math.cos(yaw)
      const power = 0.085 + 1.08 * dusk
      uniforms.headlampLevel.value = power
      car.applyDaylight(daylight.value)
      uniforms.beamAxis.value.set(dx, dz)
      headlights.position.set(pos.x + dx * 2.05, pos.y + 0.6, pos.z + dz * 2.05)
      headlights.target.position.set(pos.x + dx * 32, pos.y - 0.5, pos.z + dz * 32)
      headlights.intensity = 93 * power
      sun.shadow.intensity = daylight.value
    },
  }
}
