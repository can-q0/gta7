import * as T from 'three'
import asphaltUrl from './assets/surfaces/asphalt.webp'
import sandUrl from './assets/surfaces/sand.webp'
import woodUrl from './assets/surfaces/wood.webp'
import feltUrl from './assets/surfaces/felt.webp'
import wearUrl from './assets/surfaces/floor-wear.webp'

export const tiles = {}

const surfaceSources = {
  asphalt: asphaltUrl,
  sand: sandUrl,
  wood: woodUrl,
  felt: feltUrl,
  wear: wearUrl,
}
const surfaceLoaded = new Set()
const surfacePending = new Map()

function makePlaceholderTile(name) {
  const grey = name === 'wear' ? 26 : name === 'felt' ? 170 : 128
  let map
  const c =
    typeof document !== 'undefined' && typeof document.createElement === 'function'
      ? document.createElement('canvas')
      : null
  if (c && typeof c.getContext === 'function') {
    c.width = c.height = 2
    const ctx = c.getContext('2d')
    if (ctx) {
      ctx.fillStyle = `rgb(${grey},${grey},${grey})`
      ctx.fillRect(0, 0, 2, 2)
    }
    map = new T.Texture(c)
  } else {
    map = new T.DataTexture(new Uint8Array([grey, grey, grey, 255]), 1, 1)
  }
  map.name = name
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.anisotropy = 8
  if (name === 'felt') map.repeat.set(5.5, 3.2)
  map.needsUpdate = true
  return map
}

for (const name of Object.keys(surfaceSources)) {
  tiles[name] = makePlaceholderTile(name)
}

export async function loadSurfaceTextures(names = null) {
  const keys = Array.isArray(names) && names.length ? names : Object.keys(surfaceSources)
  const loader = new T.TextureLoader()
  await Promise.all(
    keys.map((name) => {
      if (surfaceLoaded.has(name)) return Promise.resolve(tiles[name])
      if (surfacePending.has(name)) return surfacePending.get(name)
      const url = surfaceSources[name]
      if (!url) return Promise.resolve(null)
      const p = (async () => {
        try {
          const map = await loader.loadAsync(url)
          if (tiles[name] && !tiles[name].isDataTexture) {
            // Reallocate cleanly via fresh THREE.Source so WebGL2 immutable texStorage2D never overflows
            // when upgrading from the 2x2 placeholder to the full decoded .webp dimensions.
            tiles[name].dispose()
            tiles[name].source = map.source
            tiles[name].needsUpdate = true
          } else {
            map.name = name
            map.wrapS = map.wrapT = T.RepeatWrapping
            map.anisotropy = 8
            if (name === 'felt') map.repeat.set(5.5, 3.2)
            tiles[name] = map
          }
        } catch {
          // Retain neutral placeholder tile safely
        }
        surfaceLoaded.add(name)
        return tiles[name]
      })()
      surfacePending.set(name, p)
      return p
    })
  )
}

// The outdoor scans store luminance in red and tangent-space slope in green and blue.
// Keep the channels linear so their mip levels converge to neutral surface detail.
export const reliefGLSL = `
float surfaceRelief(vec3 texel, vec2 light, float contrast, float bump) {
  float value = clamp(1. + (texel.r - .50) * contrast, .28, 1.85);
  return value * clamp(1. + dot(texel.gb * 2. - 1., light) * bump, .58, 1.47);
}`

export const asphaltGLSL =
  reliefGLSL +
  `
uniform sampler2D roadTile;
float bitumen(vec2 p) {
  vec3 grit = texture2D(roadTile, p * .455).rgb;
  float mottling = texture2D(roadTile, p * .073 + vec2(.11, .28)).r - .5;
  return surfaceRelief(grit, vec2(-.68, .40), 3.3, .47) * (1. + mottling * .82);
}`

function worldSurface(name, color, declarations, pigment, uniforms) {
  const mat = new T.MeshPhongMaterial({ color, specular: 0x22232b, shininess: 19 })
  mat.name = name
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader =
      'varying vec3 surfacePoint;\n' +
      shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nsurfacePoint = (modelMatrix * vec4(transformed, 1.)).xyz;'
      )
    shader.fragmentShader =
      'varying vec3 surfacePoint;\n' +
      declarations +
      '\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        '#include <color_fragment>\n' + pigment
      )
  }
  mat.customProgramCacheKey = () => name
  return mat
}

export function roadPaint(color) {
  const paint = worldSurface(
    'Road paint',
    color,
    'uniform sampler2D roadTile;',
    `
    vec2 p = surfacePoint.xz;
    float fleck = smoothstep(.34, .55, texture2D(roadTile, p * .56).r);
    float islands = texture2D(roadTile, p * .118 + vec2(.13, .22)).r;
    float cover = mix(.16 + .80 * fleck, .86 + .14 * fleck, smoothstep(.43, .62, islands));
    diffuseColor.rgb = mix(vec3(.066, .064, .073), diffuseColor.rgb * .92, cover);
  `,
    { roadTile: { value: tiles.asphalt } }
  )
  paint.userData.batch = 'road-paint'
  return paint
}

export function turnoutAsphalt(origin) {
  return worldSurface(
    'Pier turnout asphalt',
    '#504f5e',
    asphaltGLSL + '\nuniform vec2 lotCenter;',
    `
    vec2 p = surfacePoint.xz - lotCenter;
    float sweep = length((p - vec2(-8., 3.7)) * vec2(1., 1.16));
    float tire = 1. - smoothstep(.035, .29, min(abs(sweep - 9.24), abs(sweep - 10.82)));
    tire *= smoothstep(-17., -8., p.x) * (1. - smoothstep(-.2, 3.4, p.y));
    float patches = .5 + .5 * sin(p.x * .39 + p.y * .24 + 1.5 * sin(p.y * .44));
    vec3 surface = mix(vec3(.069, .077, .088), vec3(.106, .106, .109), patches * .72);
    vec2 repair = mat2(.992, .126, -.126, .992) * (p - vec2(-3.6, 4.45));
    float edge = max(abs(repair.x) - 3.13, abs(repair.y) - .91) + .029 * sin(p.y * 8.8 + p.x * 2.9) + .017 * cos(p.x * 12.7);
    surface = mix(surface, vec3(.048, .053, .060), (1. - smoothstep(-.02, .045, edge)) * .69);
    float y = p.y - 1.;
    float bend = .15 * sin(y * 1.43) + .076 * cos(y * 2.87) + .029 * sin(y * 7.3);
    float joint = abs(p.x + 1.8 + y * .45 + bend);
    float fork = abs(p.x + 1.8 - y * .42 + bend * .75);
    float tar = (1. - smoothstep(.018, .045, joint)) * (1. - smoothstep(5.5, 7.2, abs(y)));
    tar = max(tar, .76 * (1. - smoothstep(.009, .028, fork)) * smoothstep(-3.8, -2.3, y) * (1. - smoothstep(-.18, .05, y)));
    diffuseColor.rgb = surface * bitumen(surfacePoint.xz) * (1. - tire * .38) * (1. - tar * .53);
  `,
    { roadTile: { value: tiles.asphalt }, lotCenter: { value: origin } }
  )
}

export function pierTimber() {
  return worldSurface(
    'Weathered pier boards',
    '#a98771',
    reliefGLSL + '\nuniform sampler2D plankTile;',
    `
    vec2 uv = surfacePoint.xz * vec2(.435, .345);
    // Take derivatives before staggering rows so board ends keep their grain.
    vec2 du = dFdx(uv), dv = dFdy(uv);
    uv.y += floor(uv.x) * .391;
    vec3 grain = textureGrad(plankTile, uv, du, dv).rgb;
    float boards = surfaceRelief(grain, vec2(-.72, .44), 4.5, .65);
    float bleaching = texture2D(plankTile, surfacePoint.xz * .081).r;
    float grey = dot(diffuseColor.rgb, vec3(.29, .57, .14));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(grey), .42) * boards * (.80 + .22 * bleaching);
  `,
    { plankTile: { value: tiles.wood } }
  )
}
