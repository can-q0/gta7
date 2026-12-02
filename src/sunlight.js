import * as T from 'three'

const morningMinute = 6 * 60 + 42
const dawn = new T.Vector3(0.99, 0.155, 0.12).normalize()
const dawnColor = new T.Color('#ffb681'),
  noonColor = new T.Color('#fff2df')
const orbit = new T.Vector3(0, 0.92, 0.39)
orbit.addScaledVector(dawn, -orbit.dot(dawn)).normalize()

// One in-game minute passes every ten seconds across the club and the city.
export function cityMinutes(elapsed) {
  return (morningMinute + elapsed / 10) % 1440
}

const coastalSun = { value: dawn.clone() }
export const daylight = { value: 1 }
export const solarUniforms = { sunDirection: coastalSun, daylight }
export const solarGLSL = 'uniform vec3 sunDirection; uniform float daylight;\n'

export function updateSun(elapsed, light) {
  const angle = ((cityMinutes(elapsed) - morningMinute) * Math.PI) / 720
  const direction = coastalSun.value
    .copy(dawn)
    .multiplyScalar(Math.cos(angle))
    .addScaledVector(orbit, Math.sin(angle))
  daylight.value = T.MathUtils.smoothstep(direction.y, -0.035, 0.09)
  light.position.copy(direction)
  const highSun = T.MathUtils.smoothstep(direction.y, 0.14, 0.71)
  light.color.copy(dawnColor).lerp(noonColor, highSun)
  light.intensity = (2.02 + highSun * 0.29) * daylight.value
}

export const solarShadowGLSL = `
float visibleSun(){
#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
  if (daylight < .001) return 1.;
  DirectionalLightShadow shadow=directionalLightShadows[0];
  return getShadow(directionalShadowMap[0],shadow.shadowMapSize,shadow.shadowIntensity,shadow.shadowBias,shadow.shadowRadius,vDirectionalShadowCoord[0]);
#else
  return 1.;
#endif
}`

export const glassGLSL = `
float paneCoverage(vec2 grid, vec2 lo, vec2 hi) {
  vec2 footprint = max(fwidth(grid), vec2(.0001));
  vec2 aa = min(footprint * .5, vec2(.14));
  vec2 f = fract(grid);
  vec2 rect = smoothstep(lo - aa, lo + aa, f) * (1. - smoothstep(hi - aa, hi + aa, f));
  rect = mix(rect, hi - lo, smoothstep(vec2(.18), vec2(.85), footprint));
  return rect.x * rect.y;
}

vec3 reflectWindow(vec3 roomColor, vec3 point, vec3 normal, float paneTint, float shade) {
  vec3 view = normalize(cameraPosition - point);
  vec3 tangent = vec3(-normal.z, 0., normal.x);
  float tilt = paneTint - .5;
  vec3 n = normalize(normal + .035 * tilt * tangent + vec3(0., .018 * tilt, 0.));
  vec3 ray = reflect(-view, n);
  float grazing = pow(1. - clamp(dot(view, n), 0., 1.), 3.);
  float sunward = smoothstep(-.55, .92, dot(ray.xz, normalize(sunDirection.xz)));
  float highSun = smoothstep(.18, .68, sunDirection.y);
  vec3 horizon = mix(vec3(.14, .11, .20), mix(vec3(.55, .27, .23), vec3(.44, .53, .66), highSun), sunward);
  vec3 sky = mix(horizon, mix(vec3(.08, .13, .24), vec3(.14, .30, .57), highSun), smoothstep(.02, .50, ray.y));
  sky *= .47 + .53 * smoothstep(-.15, .04, ray.y);
  sky *= .24 + .76 * daylight;
  float facingSun = smoothstep(.015, .38, dot(n, sunDirection));
  float alignment = max(dot(ray, sunDirection), 0.);
  float halo = .41 * pow(alignment, 34.);
  float disc = 1. - smoothstep(.026, .071, length(ray - sunDirection));
  float sheen = (halo + .97 * pow(alignment, 330.) + 1.30 * disc) * facingSun * daylight * shade;
  vec3 sunColor = mix(vec3(1., .65, .37), vec3(1., .91, .78), highSun);
  return mix(roomColor, sky, .19 + .38 * grazing) + sunColor * sheen * (.82 + .29 * paneTint);
}`

// Keep the source window layout alongside the atlas UVs. Storefronts are a single pane.
export function glaze(material, layout = 'storefront') {
  material.userData.glazing = layout
  return material
}

export function shadeWindows(material, atlased = true) {
  material.name = atlased ? 'Downtown glazing' : 'Tinted glass'
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, solarUniforms)
    const varyings = 'varying vec3 paneUV; varying vec3 windowPoint; varying vec3 windowNormal;\n'
    const attribute = atlased ? 'attribute vec3 glazing;\n' : ''
    shader.vertexShader =
      varyings +
      attribute +
      shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
      paneUV = ${atlased ? 'glazing' : 'vec3(0.)'};
      windowPoint = (modelMatrix * vec4(transformed, 1.)).xyz;
      windowNormal = normalize(mat3(modelMatrix) * normal);`
      )
    shader.fragmentShader =
      varyings +
      solarGLSL +
      glassGLSL +
      '\n' +
      shader.fragmentShader
        .replace(
          '#include <shadowmap_pars_fragment>',
          '#include <shadowmap_pars_fragment>\n' + solarShadowGLSL
        )
        .replace(
          '#include <opaque_fragment>',
          `
      vec3 glassNormal = normalize(windowNormal);
      if (abs(glassNormal.y) < .5) {
        vec2 grid = vec2(paneUV.x, 1. - paneUV.y) * vec2(8., 16.);
        float mask = 1.;
        vec2 paneId = vec2(0.);
        if (paneUV.z > .5) {
          // Coordinates match the original 32-pixel window cells, including the centre mullion.
          mask = paneCoverage(grid, vec2(5., 5.) / 32., vec2(16., 23.) / 32.)
               + paneCoverage(grid, vec2(18., 5.) / 32., vec2(27., 23.) / 32.);
          paneId = floor(grid);
        }
        float tint = fract(sin(dot(paneId, vec2(12.41, 37.13)) + 1.7) * 612.41);
        outgoingLight = mix(outgoingLight, reflectWindow(diffuseColor.rgb, windowPoint, glassNormal, tint,visibleSun()), mask);
      }
      #include <opaque_fragment>`
        )
  }
  material.customProgramCacheKey = () => (atlased ? 'window-atlas' : 'window-pane')
  return material
}

export function tintedWindow(color) {
  return shadeWindows(new T.MeshPhongMaterial({ color }), false)
}
