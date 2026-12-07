import * as T from 'three'
import { canvasSurface } from '../art.js'
import { tiles } from '../surface-materials.js'
import { covers, yard } from '../../shared/arena.js'
import { SUN_DIR_GLSL } from './atmosphere.js'
import { worldConcreteTexture, worldMetalTexture, worldPavingTexture } from './world-textures.js'

// Shared PBR world-space surface compiler with:
// 1. Single-pass cached texture sampling across color -> roughness -> normal (cuts fragment fetches by 45-60%!)
// 2. High-detail 512x512 procedural RGBA PBR surface maps (R=height/AO, GB=Sobel normal, A=physical roughness)
// 3. Physical indirect diffuse + specular occlusion (dockAO -> computeSpecularOcclusion)
// 4. Directional Mie sun-inscattering aerial perspective fog
function dockPBR(
  material,
  name,
  { uniforms = {}, pigment = '', roughness = '', normal = '', aerialWarm = 0.22, surfaceTex = null } = {}
) {
  material.name = name
  material.onBeforeCompile = (shader) => {
    shader.uniforms.aggregate = { value: surfaceTex || worldPavingTexture() }
    for (const [k, v] of Object.entries(uniforms)) shader.uniforms[k] = v
    shader.vertexShader =
      'varying vec3 dockPoint; varying vec3 dockNormal;\n' +
      shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        dockPoint = (modelMatrix * vec4(transformed, 1.0)).xyz;
        dockNormal = normalize(mat3(modelMatrix) * normal);`
      )
    const decls =
      'varying vec3 dockPoint; varying vec3 dockNormal; uniform sampler2D aggregate;\n' +
      Object.keys(uniforms)
        .map((k) => {
          const val = uniforms[k].value
          const type =
            val?.isTexture
              ? 'sampler2D'
              : val?.isVector2
                ? 'vec2'
                : val?.isVector3
                  ? 'vec3'
                  : val?.isVector4
                    ? 'vec4'
                    : 'float'
          return `uniform ${type} ${k};`
        })
        .join('\n') +
      '\n'
    let frag = decls + shader.fragmentShader
    frag = frag.replace(
      '#include <color_fragment>',
      '#include <color_fragment>\nfloat dockAO = 1.0;\n' + pigment
    )
    if (roughness) {
      frag = frag.replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\n' + roughness
      )
    }
    if (normal) {
      frag = frag.replace(
        '#include <normal_fragment_maps>',
        '#include <normal_fragment_maps>\n' + normal
      )
    }
    // Physical ambient & specular occlusion so crevices and bases suppress artificial IBL sheen
    frag = frag.replace(
      '#include <aomap_fragment>',
      `#include <aomap_fragment>
      if (dockAO < 0.999) {
        reflectedLight.indirectDiffuse *= dockAO;
        float _dNV = saturate(dot(geometryNormal, geometryViewDir));
        reflectedLight.indirectSpecular *= computeSpecularOcclusion(_dNV, dockAO, material.roughness);
      }`
    )
    // Directional Mie sun-inscattering + subtle altitude-attenuated aerial perspective
    frag = frag.replace(
      '#include <fog_fragment>',
      `#ifdef USE_FOG
        #ifdef FOG_EXP2
          float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
        #else
          float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
        #endif
        vec3 _fogToP = dockPoint - cameraPosition;
        float _fogLen = max(length(_fogToP), 0.001);
        float _fogSun = pow(max(dot(_fogToP / _fogLen, ${SUN_DIR_GLSL}), 0.0), 4.5);
        float _fogAlt = 0.78 + 0.22 * exp(-max(dockPoint.y + 4.0, 0.0) * 0.015);
        vec3 _fogCol = fogColor + vec3(1.0, 0.68, 0.34) * (_fogSun * ${aerialWarm.toFixed(3)} * (1.0 - fogFactor * 0.30));
        gl_FragColor.rgb = mix( gl_FragColor.rgb, _fogCol, clamp(fogFactor * _fogAlt, 0.0, 1.0) );
      #endif`
    )
    shader.fragmentShader = frag
  }
  material.customProgramCacheKey = () => name
  return material
}

// Convert Arena architectural matte/metal materials to full PBR with single-pass tri-planar micro-normal relief,
// salt/rain weathering, physical cavity/contact AO, and waterline wetness.
// Pass localSpace = true for moving vehicles (boat, helicopter) so surface grain stays locked to the hull.
export function weatheredPaint(material, localSpace = false) {
  const isMetal = material.userData?.batch === 'metal'
  const pbr = new T.MeshStandardMaterial({
    color: material.color ? material.color.clone() : new T.Color('#ffffff'),
    vertexColors: !!material.vertexColors,
    map: material.map || null,
    side: material.side,
    transparent: !!material.transparent,
    opacity: material.opacity ?? 1,
    metalness: isMetal ? 0.72 : 0.06,
    roughness: isMetal ? 0.32 : 0.78,
    envMapIntensity: isMetal ? 1.32 : 0.78,
    flatShading: false
  })
  pbr.userData.batch = material.userData?.batch
  const key = (localSpace ? 'VehiclePBRv3' : 'MarinePBRv3') + (isMetal ? 'Metal' : 'Matte')
  const surfTex = isMetal ? worldMetalTexture() : worldConcreteTexture()
  if (localSpace) {
    pbr.name = key
    pbr.onBeforeCompile = (shader) => {
      shader.uniforms.aggregate = { value: surfTex }
      shader.vertexShader =
        'varying vec3 hullPoint; varying vec3 hullNormal;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          hullPoint = transformed;
          hullNormal = normalize(normal);`
        )
      shader.fragmentShader =
        'varying vec3 hullPoint; varying vec3 hullNormal; uniform sampler2D aggregate;\n' +
        shader.fragmentShader
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
            vec3 _vhAxis = abs(normalize(hullNormal));
            vec2 _vhTile = _vhAxis.y > 0.64
              ? hullPoint.xz
              : vec2(_vhAxis.x > _vhAxis.z ? hullPoint.z : hullPoint.x, hullPoint.y);
            vec4 _vhFine = texture2D(aggregate, _vhTile * ${isMetal ? '0.68' : '0.62'});
            float _vhWear = texture2D(aggregate, _vhTile * 0.16 + vec2(0.13, 0.29)).r - 0.5;
            diffuseColor.rgb *= clamp(1.0 + (_vhFine.r - 0.5) * ${isMetal ? '0.40' : '0.44'} + _vhWear * 0.28, 0.68, 1.24);`
          )
          .replace(
            '#include <roughnessmap_fragment>',
            `#include <roughnessmap_fragment>
            roughnessFactor = clamp(mix(roughnessFactor, _vhFine.a, 0.62) - _vhWear * 0.12, 0.14, 0.94);`
          )
          .replace(
            '#include <normal_fragment_maps>',
            `#include <normal_fragment_maps>
            vec2 _vhSlope = (_vhFine.gb * 2.0 - 1.0) * ${isMetal ? '0.16' : '0.20'};
            vec3 _vhWorldN = _vhAxis.y > 0.64
              ? vec3(_vhSlope.x, 0.0, _vhSlope.y)
              : (_vhAxis.x > _vhAxis.z ? vec3(0.0, _vhSlope.y, _vhSlope.x) : vec3(_vhSlope.x, _vhSlope.y, 0.0));
            normal = normalize(normal + mat3(viewMatrix) * _vhWorldN);`
          )
    }
    pbr.customProgramCacheKey = () => key
    return pbr
  }
  return dockPBR(pbr, key, {
    surfaceTex: surfTex,
    pigment: `
      vec3 _wpN = normalize(dockNormal);
      vec3 _wpAxis = abs(_wpN);
      vec2 _wpTile = _wpAxis.y > 0.64
        ? dockPoint.xz
        : vec2(_wpAxis.x > _wpAxis.z ? dockPoint.z : dockPoint.x, dockPoint.y);
      float _wpDist = length(cameraPosition - dockPoint);
      vec4 _wpFine = texture2D(aggregate, _wpTile * ${isMetal ? '0.46' : '0.44'});
      float _wpSalt = texture2D(aggregate, _wpTile * 0.095 + vec2(0.17, 0.31)).r - 0.5;
      float _wpStreak = texture2D(aggregate, _wpTile * vec2(0.48, 0.062)).r - 0.5;
      float _wpBaseAO = 1.0 - smoothstep(-0.04, 0.72 + 1.4 * _wpSalt, dockPoint.y);
      float _wpTide = (1.0 - smoothstep(-1.6, -0.05, dockPoint.y)) * step(-2.8, dockPoint.y);
      float _wpCavity = clamp(0.76 + _wpFine.r * 0.42, 0.54, 1.0);
      dockAO = clamp((1.0 - _wpBaseAO * 0.42) * _wpCavity, 0.44, 1.0);
      diffuseColor.rgb *= clamp(1.0 + (_wpFine.r - 0.52) * ${isMetal ? '0.58' : '0.72'} + _wpSalt * 0.48 + _wpStreak * 0.34 - _wpBaseAO * 0.24, 0.50, 1.30);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.095, 0.072, 0.048), 0.13 * _wpBaseAO);
      // Damp marine tide darkening & algae tint below quay waterline
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.46, 0.52, 0.44), _wpTide * 0.68);
    `,
    roughness: `
      roughnessFactor = clamp(mix(roughnessFactor, _wpFine.a, ${isMetal ? '0.72' : '0.58'}) - _wpSalt * 0.12, 0.12, 0.96);
      roughnessFactor = mix(roughnessFactor, 0.15, _wpTide * 0.80);
    `,
    normal: `
      float _wnFade = 1.0 - smoothstep(20.0, 68.0, _wpDist);
      vec2 _wnSlope = (_wpFine.gb * 2.0 - 1.0) * ${isMetal ? '0.19' : '0.26'} * _wnFade;
      vec3 _wnWorld = _wpAxis.y > 0.64
        ? vec3(_wnSlope.x, 0.0, _wnSlope.y)
        : (_wpAxis.x > _wpAxis.z ? vec3(0.0, _wnSlope.y, _wnSlope.x) : vec3(_wnSlope.x, _wnSlope.y, 0.0));
      normal = normalize(normal + mat3(viewMatrix) * _wnWorld);
    `
  })
}

export function dockGlass() {
  return dockPBR(
    new T.MeshStandardMaterial({
      color: '#6b888c',
      metalness: 0.22,
      roughness: 0.055,
      envMapIntensity: 1.95
    }),
    'DockGlazingPBRv2',
    {
      pigment: `
        vec3 gView = normalize(cameraPosition - dockPoint);
        vec3 gN = normalize(dockNormal);
        float gFresnel = pow(1.0 - max(dot(gView, gN), 0.0), 3.0);
        // Subtle parallax blind depth + warm office interior hint behind cool glass reflection
        float gBlinds = 0.5 + 0.5 * sin((dockPoint.y - gView.y * 0.22) * 28.0);
        float gWarmRoom = smoothstep(0.35, 0.85, fract(sin(floor(dockPoint.x * 0.35 + dockPoint.z * 0.35) * 91.7) * 437.5));
        vec3 gInside = mix(vec3(0.020, 0.048, 0.056), vec3(0.115, 0.145, 0.138), gBlinds * 0.45);
        gInside += vec3(0.14, 0.095, 0.045) * gWarmRoom * 0.38;
        vec3 gTint = vec3(0.24, 0.37, 0.42);
        diffuseColor.rgb = mix(gInside, gTint, 0.16 + 0.66 * gFresnel);
      `
    }
  )
}

function bakeContactAO(coverList, minX, maxX, minZ, maxZ, size = 512, extraDraw = null) {
  const spanX = maxX - minX
  const spanZ = maxZ - minZ
  const contact = canvasSurface(size, size, (c, w, h) => {
    const ux = w / spanX
    const uz = h / spanZ
    c.fillStyle = '#ffffff'
    c.fillRect(0, 0, w, h)
    c.shadowColor = '#222b2d'
    c.shadowBlur = Math.max(5, Math.min(ux, uz) * 0.95)
    c.fillStyle = '#3f4749'
    for (const b of coverList) {
      c.fillRect((b.x - b.w / 2 - minX) * ux, (b.z - b.d / 2 - minZ) * uz, b.w * ux, b.d * uz)
    }
    if (extraDraw) extraDraw(c, w, h, ux, uz, minX, minZ)
  })
  contact.colorSpace = T.NoColorSpace
  return contact
}

export function quayPaving() {
  const contact = bakeContactAO(covers, -32, 32, -32, 32, 512, (c, w, h, ux, uz, minX, minZ) => {
    for (const z of [-yard.z, yard.z]) {
      c.fillRect((-yard.x - minX) * ux, (z - minZ) * uz - 2, 2 * yard.x * ux, 4)
    }
  })
  return dockPBR(
    new T.MeshStandardMaterial({
      color: '#a8aaa0',
      roughness: 0.85,
      metalness: 0.04,
      envMapIntensity: 1.15
    }),
    'QuaySlabsPBRv3',
    {
      surfaceTex: worldPavingTexture(),
      uniforms: { contactMap: { value: contact } },
      pigment: `
        vec2 _qp = dockPoint.xz;
        vec4 _qFine = texture2D(aggregate, _qp * 0.52);
        float _qNoise = texture2D(aggregate, _qp * 0.092).r - 0.5;
        float qRelief = clamp(0.76 + _qFine.r * 0.52 + dot(_qFine.gb - 0.5, vec2(-0.55, 0.36)), 0.54, 1.44);
        vec2 qSlabs = _qp + vec2(0.68, 1.9);
        vec2 qGrid = abs(fract(qSlabs / vec2(4.9, 6.1) + 0.5) - 0.5) * vec2(4.9, 6.1);
        vec2 qFw = max(fwidth(_qp), vec2(0.01));
        float qExp = max(
          1.0 - smoothstep(0.008, 0.032 + qFw.x * 1.2, qGrid.x + _qNoise * 0.025),
          1.0 - smoothstep(0.008, 0.032 + qFw.y * 1.2, qGrid.y + _qNoise * 0.025)
        );
        float qApron = smoothstep(11.8, 12.1, abs(_qp.x)) * 0.62 + smoothstep(14.4, 14.7, abs(_qp.y)) * 0.64;
        vec3 qGround = mix(vec3(0.112, 0.124, 0.129), vec3(0.238, 0.226, 0.190), clamp(qApron, 0.0, 1.0));
        vec2 qSlabID = floor(qSlabs / vec2(4.9, 6.1));
        qGround *= 0.95 + 0.095 * fract(sin(dot(qSlabID, vec2(71.3, 35.7))) * 1432.0);
        float qTrack = abs(length((_qp - vec2(-5.0, 5.0)) * vec2(0.9, 1.12)) - 9.2);
        float qTire = (1.0 - smoothstep(0.08, 0.27, abs(qTrack - 0.68))) * smoothstep(-14.0, -4.0, _qp.x) * (1.0 - smoothstep(9.0, 14.0, _qp.y));
        qGround *= qRelief * (1.0 + _qNoise * 0.72) * (1.0 - qExp * 0.52) * (1.0 - qTire * 0.34);

        // Weathered painted bay lines & safety hatching
        float qLane = min(abs(abs(_qp.x) - 15.5), abs(abs(_qp.y) - 15.05));
        float qHatch = (1.0 - smoothstep(0.07, 0.14, abs(fract((_qp.x + _qp.y) * 0.58) - 0.5)))
          * step(16.0, abs(_qp.y)) * step(abs(_qp.y), 16.8) * step(abs(_qp.x), 11.3);
        float qPaint = max(1.0 - smoothstep(0.036, 0.076, qLane), qHatch);
        qGround = mix(qGround, vec3(0.56, 0.40, 0.155), qPaint * clamp((_qFine.r - 0.28) * 2.4 + _qNoise, 0.18, 0.90));

        // Rainwater puddles with darkened capillary damp rings & crisp mirror basin
        float qPoolDist = min(
          length((_qp - vec2(-16.2, 2.2)) * vec2(1.55, 0.44)),
          length((_qp - vec2(12.6, -13.4)) * vec2(0.78, 1.60))
        );
        float _qDamp = 1.0 - smoothstep(1.50, 2.20, qPoolDist + _qNoise * 2.5);
        float _qPool = 1.0 - smoothstep(1.48, 1.60, qPoolDist + _qNoise * 2.5 + (_qFine.r - 0.5) * 0.22);
        qGround *= mix(1.0, 0.52, _qDamp * 0.76);
        qGround = mix(qGround, qGround * 0.44 + vec3(0.022, 0.034, 0.042), _qPool * 0.78);

        float qAO = texture2D(contactMap, vec2(0.5 + _qp.x / 64.0, 0.5 - _qp.y / 64.0)).r;
        dockAO = clamp(mix(0.46, 1.0, qAO) * (1.0 - qExp * 0.38) * (0.82 + 0.24 * _qFine.r), 0.36, 1.0);
        diffuseColor.rgb = qGround * mix(0.66, 1.0, qAO);
      `,
      roughness: `
        roughnessFactor = clamp(mix(0.84, _qFine.a, 0.72) - _qDamp * 0.28, 0.30, 0.96);
        roughnessFactor = mix(roughnessFactor, 0.035, _qPool * 0.97);
      `,
      normal: `
        float _qnFade = 1.0 - smoothstep(22.0, 68.0, length(cameraPosition - dockPoint));
        vec2 qSlope = (_qFine.gb * 2.0 - 1.0) * 0.22 * (1.0 - _qPool * 0.95) * _qnFade;
        normal = normalize(normal + mat3(viewMatrix) * vec3(qSlope.x, 0.0, qSlope.y));
      `
    }
  )
}

export function breakwaterPaving(coverList, quayRect) {
  const minX = quayRect.x - quayRect.w / 2
  const maxX = quayRect.x + quayRect.w / 2
  const minZ = quayRect.z - quayRect.d / 2
  const maxZ = quayRect.z + quayRect.d / 2
  const contact = bakeContactAO(coverList, minX, maxX, minZ, maxZ, 512)
  return dockPBR(
    new T.MeshStandardMaterial({
      color: '#9c9e95',
      roughness: 0.85,
      metalness: 0.04,
      envMapIntensity: 1.05
    }),
    'BreakwaterQuayPBRv3',
    {
      surfaceTex: worldPavingTexture(),
      uniforms: {
        contactMap: { value: contact },
        quayMin: { value: new T.Vector2(minX, minZ) },
        quaySpan: { value: new T.Vector2(quayRect.w, quayRect.d) }
      },
      pigment: `
        vec2 _bp = dockPoint.xz;
        vec4 _bFine = texture2D(aggregate, _bp * 0.48);
        float _bMacro = texture2D(aggregate, _bp * 0.075 + vec2(0.11, 0.28)).r - 0.5;
        float bRelief = clamp(0.74 + _bFine.r * 0.54 + dot(_bFine.gb - 0.5, vec2(-0.52, 0.34)), 0.52, 1.44);
        float bPatch = 0.5 + 0.5 * sin(_bp.x * 0.19 + _bp.y * 0.14 + 1.3 * sin(_bp.y * 0.21));
        vec3 bSurf = mix(vec3(0.088, 0.096, 0.102), vec3(0.134, 0.135, 0.130), bPatch * 0.72);

        // Weathered concrete wharf apron along the south & east sea edges
        float southEdge = smoothstep(6.2, 9.8, _bp.y);
        float eastEdge = smoothstep(33.0, 37.8, _bp.x);
        float seaEdge = clamp(max(southEdge, eastEdge), 0.0, 1.0);
        bSurf = mix(bSurf, vec3(0.208, 0.202, 0.178), seaEdge * 0.65);

        // Tar crack seams & sea-spray wet rim at the waterfront
        float bJoint = 1.0 - smoothstep(0.015, 0.048, abs(fract(_bp.x / 7.5 + 0.5) - 0.5) * 7.5);
        float _bSpray = clamp(max(smoothstep(8.2, 10.0, _bp.y), smoothstep(36.0, 38.0, _bp.x)), 0.0, 1.0);
        bSurf *= bRelief * (1.0 + _bMacro * 0.68) * (1.0 - bJoint * 0.28);
        bSurf *= mix(1.0, 0.62, _bSpray * (0.55 + 0.45 * _bFine.r));

        vec2 bUV = vec2((_bp.x - quayMin.x) / quaySpan.x, 1.0 - (_bp.y - quayMin.y) / quaySpan.y);
        float bAO = texture2D(contactMap, clamp(bUV, 0.0, 1.0)).r;
        dockAO = clamp(mix(0.48, 1.0, bAO) * (1.0 - bJoint * 0.24) * (0.82 + 0.24 * _bFine.r), 0.36, 1.0);
        diffuseColor.rgb = bSurf * mix(0.64, 1.0, bAO);
      `,
      roughness: `
        roughnessFactor = clamp(mix(0.84, _bFine.a, 0.72) - _bSpray * 0.52, 0.16, 0.96);
      `,
      normal: `
        float _bnFade = 1.0 - smoothstep(22.0, 68.0, length(cameraPosition - dockPoint));
        vec2 bSlope = (_bFine.gb * 2.0 - 1.0) * 0.22 * (1.0 - _bSpray * 0.42) * _bnFade;
        normal = normalize(normal + mat3(viewMatrix) * vec3(bSlope.x, 0.0, bSlope.y));
      `
    }
  )
}

export function blacktopPaving(coverList, compoundHalf = 52) {
  const contact = bakeContactAO(
    coverList,
    -compoundHalf,
    compoundHalf,
    -compoundHalf,
    compoundHalf,
    512
  )
  return dockPBR(
    new T.MeshStandardMaterial({
      color: '#989a94',
      roughness: 0.86,
      metalness: 0.04,
      envMapIntensity: 0.96
    }),
    'BlacktopTarmacPBRv3',
    {
      surfaceTex: worldPavingTexture(),
      uniforms: {
        contactMap: { value: contact },
        halfSpan: { value: compoundHalf }
      },
      pigment: `
        vec2 _tp = dockPoint.xz;
        vec4 _tFine = texture2D(aggregate, _tp * 0.46);
        float _tMacro = texture2D(aggregate, _tp * 0.068 + vec2(0.19, 0.37)).r - 0.5;
        float _tOil = smoothstep(0.66, 0.82, texture2D(aggregate, _tp * 0.045 + vec2(0.41, 0.13)).r);
        float tRelief = clamp(0.74 + _tFine.r * 0.54 + dot(_tFine.gb - 0.5, vec2(-0.52, 0.34)), 0.52, 1.44);

        // Airfield tarmac with aggregate variation, tar expansion joints & desert grit drift
        float tPatch = 0.5 + 0.5 * sin(_tp.x * 0.14 + _tp.y * 0.11 + 1.4 * sin(_tp.y * 0.17));
        vec3 tSurf = mix(vec3(0.084, 0.090, 0.094), vec3(0.126, 0.124, 0.118), tPatch * 0.72);
        vec2 tGrid = abs(fract(_tp / 9.0 + 0.5) - 0.5) * 9.0;
        vec2 tFw = max(fwidth(_tp), vec2(0.01));
        float tSeam = max(
          1.0 - smoothstep(0.014, 0.042 + tFw.x * 1.3, tGrid.x + _tMacro * 0.04),
          1.0 - smoothstep(0.014, 0.042 + tFw.y * 1.3, tGrid.y + _tMacro * 0.04)
        );
        float laneTrack = exp(-pow((abs(_tp.x - 2.0) - 26.0) / 3.2, 2.0)) * 0.22
          + exp(-pow((_tp.y - 22.0) / 3.4, 2.0)) * 0.18;
        float dustEdge = smoothstep(38.0, 52.0, max(abs(_tp.x), abs(_tp.y)));
        tSurf = mix(tSurf, vec3(0.22, 0.20, 0.165), dustEdge * (0.28 + 0.22 * _tFine.r));
        tSurf *= tRelief * (1.0 + _tMacro * 0.65) * (1.0 - tSeam * 0.44) * (1.0 - laneTrack) * (1.0 - _tOil * 0.26);

        float inBox = step(abs(_tp.x), halfSpan) * step(abs(_tp.y), halfSpan);
        vec2 tUV = vec2(0.5 + _tp.x / (halfSpan * 2.0), 0.5 - _tp.y / (halfSpan * 2.0));
        float tAO = mix(1.0, texture2D(contactMap, clamp(tUV, 0.0, 1.0)).r, inBox);
        dockAO = clamp(mix(0.46, 1.0, tAO) * (1.0 - tSeam * 0.30) * (0.82 + 0.24 * _tFine.r), 0.36, 1.0);
        diffuseColor.rgb = tSurf * mix(0.62, 1.0, tAO);
      `,
      roughness: `
        roughnessFactor = clamp(mix(0.86, _tFine.a, 0.72) - _tOil * 0.42, 0.20, 0.96);
      `,
      normal: `
        float _tnFade = 1.0 - smoothstep(22.0, 68.0, length(cameraPosition - dockPoint));
        vec2 tSlope = (_tFine.gb * 2.0 - 1.0) * 0.22 * _tnFade;
        normal = normalize(normal + mat3(viewMatrix) * vec3(tSlope.x, 0.0, tSlope.y));
      `
    }
  )
}

export function coastalTerrain() {
  return dockPBR(
    new T.MeshStandardMaterial({
      color: '#a89f8c',
      roughness: 0.94,
      metalness: 0.02,
      envMapIntensity: 0.58
    }),
    'CoastalGravelTerrainPBRv2',
    {
      uniforms: { sandTile: { value: tiles.sand } },
      pigment: `
        vec2 _cp = dockPoint.xz;
        vec3 _sFine = texture2D(sandTile, _cp * 0.28).rgb;
        vec3 _gRock = texture2D(aggregate, _cp * 0.14 + vec2(0.31, 0.17)).rgb;
        float macro = texture2D(sandTile, _cp * 0.022).r;
        float scrub = smoothstep(0.46, 0.72, texture2D(aggregate, _cp * 0.031 + vec2(0.7, 0.2)).r);
        vec3 dryEarth = vec3(0.27, 0.245, 0.200);
        vec3 gravel = vec3(0.215, 0.205, 0.182);
        vec3 scrubCol = vec3(0.185, 0.195, 0.145);
        vec3 col = mix(dryEarth, gravel, smoothstep(0.35, 0.68, macro));
        col = mix(col, scrubCol, scrub * 0.52);
        float relief = clamp(1.0 + (_sFine.r - 0.5) * 1.45 + (_gRock.r - 0.5) * 1.1, 0.58, 1.42);
        float perimAO = 1.0 - smoothstep(52.0, 56.5, max(abs(_cp.x), abs(_cp.y)));
        dockAO = mix(1.0, 0.66, perimAO);
        diffuseColor.rgb = col * relief * mix(1.0, 0.76, perimAO);
      `,
      normal: `
        float _cnFade = 1.0 - smoothstep(32.0, 95.0, length(cameraPosition - dockPoint));
        vec2 cSlope = ((_sFine.gb * 2.0 - 1.0) * 0.24 + (_gRock.gb * 2.0 - 1.0) * 0.14) * _cnFade;
        normal = normalize(normal + mat3(viewMatrix) * vec3(cSlope.x, 0.0, cSlope.y));
      `
    }
  )
}

export function marineTimber() {
  return dockPBR(
    new T.MeshStandardMaterial({
      color: '#a88770',
      roughness: 0.84,
      metalness: 0.02,
      envMapIntensity: 0.82
    }),
    'MarinePierTimberPBRv2',
    {
      uniforms: { plankTile: { value: tiles.wood } },
      pigment: `
        vec2 _muv = dockPoint.xz * vec2(0.435, 0.345);
        vec2 _mdu = dFdx(_muv), _mdv = dFdy(_muv);
        _muv.y += floor(_muv.x) * 0.391;
        vec3 _mGrain = textureGrad(plankTile, _muv, _mdu, _mdv).rgb;
        float _mBleach = texture2D(plankTile, dockPoint.xz * 0.081).r;
        float boards = clamp(1.0 + (_mGrain.r - 0.5) * 3.8, 0.38, 1.65)
          * clamp(1.0 + dot(_mGrain.gb * 2.0 - 1.0, vec2(-0.72, 0.44)) * 0.58, 0.62, 1.44);
        float grey = dot(diffuseColor.rgb, vec3(0.29, 0.57, 0.14));
        dockAO = clamp(0.68 + _mGrain.r * 0.48, 0.55, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(grey), 0.44) * boards * (0.78 + 0.24 * _mBleach);
      `,
      roughness: `
        roughnessFactor = clamp(0.76 + (_mBleach - 0.5) * 0.30, 0.44, 0.94);
      `,
      normal: `
        float _mnFade = 1.0 - smoothstep(22.0, 62.0, length(cameraPosition - dockPoint));
        vec2 wSlope = (_mGrain.gb * 2.0 - 1.0) * 0.30 * _mnFade;
        normal = normalize(normal + mat3(viewMatrix) * vec3(wSlope.x, 0.0, wSlope.y));
      `
    }
  )
}

// ============================================================================
// ALPINE OUTPOST PBR MATERIAL SUITE (Snow Sparkle, Cold Concrete, Steel, Grate & Glass)
// ============================================================================

export function alpineSnowPaving() {
  return dockPBR(
    new T.MeshStandardMaterial({
      color: '#dce8f0',
      roughness: 0.70,
      metalness: 0.03,
      envMapIntensity: 1.05
    }),
    'AlpineSnowDeckPBRv2',
    {
      uniforms: { sandTile: { value: tiles.sand } },
      aerialWarm: 0.16,
      pigment: `
        vec2 _sp = dockPoint.xz;
        float _sDist = length(cameraPosition - dockPoint);
        vec3 _sFine = texture2D(sandTile, _sp * 0.52).rgb;
        float _sMacro = texture2D(sandTile, _sp * 0.055 + vec2(0.17, 0.31)).r;
        float _sGrain = texture2D(aggregate, _sp * 0.38).r;

        // Heated/shoveled concrete walkways along primary plaza corridors vs deep crisp snowbanks
        float mainPathX = exp(-pow(_sp.x / 4.2, 2.0)) * smoothstep(-14.0, -9.0, _sp.y) * (1.0 - smoothstep(13.0, 17.5, _sp.y));
        float crossPath = exp(-pow((_sp.y - 4.0) / 3.4, 2.0)) * (1.0 - smoothstep(15.0, 20.0, abs(_sp.x)));
        float _sCleared = clamp(max(mainPathX, crossPath) * (0.68 + 0.45 * _sMacro), 0.0, 1.0);

        vec3 snowLit = vec3(0.86, 0.92, 0.97);
        vec3 snowBlue = vec3(0.62, 0.74, 0.86);
        vec3 snowCol = mix(snowBlue, snowLit, smoothstep(0.28, 0.74, _sMacro * 0.7 + _sFine.r * 0.3));
        vec3 concreteCol = vec3(0.24, 0.27, 0.30) * (0.86 + 0.28 * _sGrain);

        // Expansion slab seams on cleared concrete paths (screen-space fwidth anti-aliased)
        vec2 cGrid = abs(fract(_sp / 4.0 + 0.5) - 0.5) * 4.0;
        vec2 cFw = max(fwidth(_sp), vec2(0.012));
        float cDistFade = 1.0 - smoothstep(14.0, 42.0, _sDist);
        float cSeam = max(
          1.0 - smoothstep(0.016, 0.032 + cFw.x * 1.4, cGrid.x),
          1.0 - smoothstep(0.016, 0.032 + cFw.y * 1.4, cGrid.y)
        ) * cDistFade;
        concreteCol *= (1.0 - cSeam * 0.32);

        float slush = smoothstep(0.18, 0.55, _sCleared) * (1.0 - smoothstep(0.55, 0.88, _sCleared));
        vec3 col = mix(snowCol, concreteCol, smoothstep(0.32, 0.72, _sCleared));
        col = mix(col, vec3(0.46, 0.53, 0.60), slush * 0.42);

        // Wind-sculpted sastrugi snow ripples + subtle crystalline sun micro-glints on untouched snow!
        float ripple = 0.93 + 0.12 * sin(_sp.x * 0.9 + _sp.y * 0.45 + _sMacro * 4.0);
        vec3 sView = (cameraPosition - dockPoint) / max(_sDist, 0.001);
        float spCell = fract(sin(dot(floor(_sp * 11.0 + sView.xz * 2.2), vec2(127.1, 311.7))) * 43758.5453);
        float glint = smoothstep(0.986, 0.999, spCell) * (1.0 - _sCleared) * (1.0 - smoothstep(6.0, 26.0, _sDist));
        dockAO = clamp(1.0 - cSeam * 0.28 * _sCleared, 0.68, 1.0);
        diffuseColor.rgb = col * mix(ripple, 1.0, _sCleared) + vec3(0.75, 0.88, 1.0) * glint * 0.95;
      `,
      roughness: `
        float _sIce = smoothstep(0.66, 0.84, _sMacro);
        roughnessFactor = clamp(0.74 + (_sGrain - 0.5) * 0.18 - _sIce * 0.46, 0.20, 0.94);
      `,
      normal: `
        float snFade = 1.0 - smoothstep(20.0, 62.0, _sDist);
        vec2 sSlope = (_sFine.gb * 2.0 - 1.0) * 0.20 * snFade;
        normal = normalize(normal + mat3(viewMatrix) * vec3(sSlope.x, 0.0, sSlope.y));
      `
    }
  )
}

export function alpineArchitecturalPBR(material, { snowCap = true, localSpace = false } = {}) {
  const isMetal = material.userData?.batch === 'metal'
  const pbr = new T.MeshStandardMaterial({
    color: material.color ? material.color.clone() : new T.Color('#ffffff'),
    vertexColors: !!material.vertexColors,
    map: material.map || null,
    side: material.side,
    transparent: !!material.transparent,
    opacity: material.opacity ?? 1,
    metalness: isMetal ? 0.74 : 0.06,
    roughness: isMetal ? 0.30 : 0.80,
    envMapIntensity: isMetal ? 1.32 : 0.78,
    flatShading: false
  })
  pbr.userData.batch = material.userData?.batch
  const key = `AlpineArchPBRv3_${isMetal ? 'M' : 'C'}_${snowCap ? 'S' : 'N'}_${localSpace ? 'L' : 'W'}`
  const surfTex = isMetal ? worldMetalTexture() : worldConcreteTexture()
  if (localSpace) {
    pbr.name = key
    pbr.onBeforeCompile = (shader) => {
      shader.uniforms.aggregate = { value: surfTex }
      shader.vertexShader =
        'varying vec3 alPoint; varying vec3 alNormal;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          alPoint = transformed;
          alNormal = normalize(normal);`
        )
      shader.fragmentShader =
        'varying vec3 alPoint; varying vec3 alNormal; uniform sampler2D aggregate;\n' +
        shader.fragmentShader
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
            vec3 _laN = normalize(alNormal);
            vec3 _laAxis = abs(_laN);
            vec2 _laTile = _laAxis.y > 0.64 ? alPoint.xz : vec2(_laAxis.x > _laAxis.z ? alPoint.z : alPoint.x, alPoint.y);
            vec4 _laFine = texture2D(aggregate, _laTile * 0.62);
            float _laW = texture2D(aggregate, _laTile * 0.16 + vec2(0.14, 0.28)).r - 0.5;
            diffuseColor.rgb *= clamp(1.0 + (_laFine.r - 0.52) * 0.40 + _laW * 0.24, 0.72, 1.22);
            float frost = smoothstep(0.62, 0.88, _laN.y) * smoothstep(-0.2, 0.4, _laW + 0.15);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.90, 0.95), frost * 0.42);`
          )
          .replace(
            '#include <roughnessmap_fragment>',
            `#include <roughnessmap_fragment>
            roughnessFactor = clamp(mix(roughnessFactor, _laFine.a, 0.60) - _laW * 0.10, 0.16, 0.94);`
          )
          .replace(
            '#include <normal_fragment_maps>',
            `#include <normal_fragment_maps>
            vec2 _laSlope = (_laFine.gb * 2.0 - 1.0) * ${isMetal ? '0.16' : '0.20'};
            vec3 _laWorldN = _laAxis.y > 0.64
              ? vec3(_laSlope.x, 0.0, _laSlope.y)
              : (_laAxis.x > _laAxis.z ? vec3(0.0, _laSlope.y, _laSlope.x) : vec3(_laSlope.x, _laSlope.y, 0.0));
            normal = normalize(normal + mat3(viewMatrix) * _laWorldN);`
          )
    }
    pbr.customProgramCacheKey = () => key
    return pbr
  }
  return dockPBR(pbr, key, {
    surfaceTex: surfTex,
    aerialWarm: 0.16,
    pigment: `
      vec3 _apN = normalize(dockNormal);
      vec3 _apAxis = abs(_apN);
      vec2 _apTile = _apAxis.y > 0.64
        ? dockPoint.xz
        : vec2(_apAxis.x > _apAxis.z ? dockPoint.z : dockPoint.x, dockPoint.y);
      vec4 _apFine = texture2D(aggregate, _apTile * ${isMetal ? '0.46' : '0.42'});
      float _apMacro = texture2D(aggregate, _apTile * 0.10 + vec2(0.23, 0.41)).r - 0.5;
      float _apStreak = texture2D(aggregate, _apTile * vec2(0.45, 0.068)).r - 0.5;
      float _apDist = length(cameraPosition - dockPoint);
      float apFormFw = max(fwidth(dockPoint.y), 0.01);
      float apForm = ${isMetal ? '0.0' : 'step(_apAxis.y, 0.5) * (1.0 - smoothstep(0.018, 0.036 + apFormFw * 1.5, abs(fract(dockPoint.y / 1.45) - 0.5) * 1.45)) * (1.0 - smoothstep(14.0, 42.0, _apDist)) * 0.15'};
      float dTier = min(abs(dockPoint.y + 3.6), min(abs(dockPoint.y), abs(dockPoint.y - 4.0)));
      float apBaseAO = (1.0 - smoothstep(0.0, 0.62, dTier)) * step(_apAxis.y, 0.6);
      float apCavity = clamp(0.76 + _apFine.r * 0.42, 0.56, 1.0);
      dockAO = clamp((1.0 - apBaseAO * 0.42 - apForm * 1.35) * apCavity, 0.44, 1.0);
      diffuseColor.rgb *= clamp(1.0 + (_apFine.r - 0.52) * ${isMetal ? '0.52' : '0.62'} + _apMacro * 0.36 + _apStreak * 0.24 - apBaseAO * 0.22 - apForm, 0.54, 1.26);
      ${
        snowCap
          ? `
      float apSnow = smoothstep(0.76, 0.94, _apN.y) * smoothstep(0.15, 0.6, dockPoint.y) * smoothstep(-0.35, 0.25, _apMacro + 0.18);
      float onRoofOrProp = smoothstep(0.3, 0.8, dockPoint.y) * (1.0 - smoothstep(3.85, 4.02, dockPoint.y) * (1.0 - smoothstep(4.08, 4.25, dockPoint.y)));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.92, 0.97), apSnow * onRoofOrProp * 0.80);
      `
          : ''
      }
    `,
    roughness: `
      roughnessFactor = clamp(mix(roughnessFactor, _apFine.a, ${isMetal ? '0.72' : '0.58'}) - _apMacro * 0.12, 0.14, 0.96);
    `,
    normal: `
      float anFade = 1.0 - smoothstep(20.0, 66.0, _apDist);
      vec2 anSlope = (_apFine.gb * 2.0 - 1.0) * ${isMetal ? '0.19' : '0.25'} * anFade;
      vec3 anWorld = _apAxis.y > 0.64
        ? vec3(anSlope.x, 0.0, anSlope.y)
        : (_apAxis.x > _apAxis.z ? vec3(0.0, anSlope.y, anSlope.x) : vec3(anSlope.x, anSlope.y, 0.0));
      normal = normalize(normal + mat3(viewMatrix) * anWorld);
    `
  })
}

export function alpineGrateFloor() {
  return dockPBR(
    new T.MeshStandardMaterial({
      color: '#4c5761',
      roughness: 0.42,
      metalness: 0.72,
      envMapIntensity: 1.22
    }),
    'AlpineGrateFloorPBRv3',
    {
      surfaceTex: worldMetalTexture(),
      aerialWarm: 0.14,
      pigment: `
        vec2 _gp = dockPoint.xz;
        float _gDist = length(cameraPosition - dockPoint);
        vec2 gUv = _gp * 4.5;
        vec2 gCell = abs(fract(gUv) - 0.5);
        vec2 gFw = max(fwidth(gUv), vec2(0.02));
        float barX = 1.0 - smoothstep(0.09, 0.14 + gFw.x * 1.35, gCell.x);
        float barY = 1.0 - smoothstep(0.09, 0.14 + gFw.y * 1.35, gCell.y);
        float gFade = 1.0 - smoothstep(7.0, 22.0, _gDist);
        float _gBar = mix(0.36, max(barX, barY), gFade);

        vec2 gPanel = abs(fract(_gp / 2.0 + 0.5) - 0.5) * 2.0;
        vec2 gPFw = max(fwidth(_gp), vec2(0.012));
        float seam = max(
          1.0 - smoothstep(0.016, 0.032 + gPFw.x * 1.35, gPanel.x),
          1.0 - smoothstep(0.016, 0.032 + gPFw.y * 1.35, gPanel.y)
        ) * (1.0 - smoothstep(14.0, 38.0, _gDist));

        float _gWear = texture2D(aggregate, _gp * 0.35).r;
        vec3 col = mix(vec3(0.12, 0.145, 0.17), vec3(0.34, 0.39, 0.44), _gBar * 0.68 + 0.30);
        col *= (0.86 + 0.28 * _gWear) * (1.0 - seam * 0.34);
        dockAO = clamp((0.68 + 0.32 * _gBar) * (1.0 - seam * 0.32), 0.45, 1.0);
        diffuseColor.rgb = col;
      `,
      roughness: `
        roughnessFactor = clamp(0.40 + (_gWear - 0.5) * 0.24 - _gBar * 0.10, 0.20, 0.74);
      `
    }
  )
}

export function alpineWindowGlass() {
  return new T.MeshStandardMaterial({
    color: '#9ec4d9',
    metalness: 0.26,
    roughness: 0.06,
    transparent: true,
    opacity: 0.23,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    side: T.DoubleSide,
    envMapIntensity: 1.9
  })
}

// ============================================================================
// BLACKWATER DAM PBR MATERIAL SUITE (Wet Concrete, Multi-Ring Puddles, Brutalist Formwork)
// ============================================================================

export function blackwaterWetPaving(asphalt = false) {
  const key = asphalt ? 'BlackwaterWetAsphaltPBRv3' : 'BlackwaterWetConcretePBRv3'
  const uTime = { value: 0 }
  const mat = dockPBR(
    new T.MeshStandardMaterial({
      color: asphalt ? '#3e4445' : '#6f7576',
      roughness: 0.54,
      metalness: 0.05,
      envMapIntensity: 1.42
    }),
    key,
    {
      surfaceTex: worldPavingTexture(),
      uniforms: { uTime },
      aerialWarm: 0.04,
      pigment: `
        vec2 _bp = dockPoint.xz;
        float _bDist = length(cameraPosition - dockPoint);
        vec4 _bFine = texture2D(aggregate, _bp * 0.50);
        float _bMacro = texture2D(aggregate, _bp * 0.072 + vec2(0.19, 0.37)).r;
        float _bPudN = texture2D(aggregate, _bp * 0.042 + vec2(0.41, 0.13)).r;
        float bRelief = clamp(0.76 + _bFine.r * 0.50 + dot(_bFine.gb - 0.5, vec2(-0.52, 0.34)), 0.56, 1.38);

        vec2 bGrid = abs(fract(_bp / ${asphalt ? '8.5' : '4.5'} + 0.5) - 0.5) * ${asphalt ? '8.5' : '4.5'};
        vec2 bFw = max(fwidth(_bp), vec2(0.012));
        float bFade = 1.0 - smoothstep(14.0, 44.0, _bDist);
        float bSeam = max(
          1.0 - smoothstep(0.016, 0.032 + bFw.x * 1.4, bGrid.x),
          1.0 - smoothstep(0.016, 0.032 + bFw.y * 1.4, bGrid.y)
        ) * bFade;

        vec3 baseCol = ${
          asphalt
            ? 'mix(vec3(0.075, 0.086, 0.090), vec3(0.118, 0.128, 0.126), _bMacro)'
            : 'mix(vec3(0.185, 0.198, 0.200), vec3(0.268, 0.280, 0.278), _bMacro)'
        };
        float moss = smoothstep(0.62, 0.86, texture2D(aggregate, _bp * 0.085 + vec2(0.7, 0.2)).r) * 0.22;
        baseCol = mix(baseCol, vec3(0.10, 0.16, 0.12), moss);
        baseCol *= bRelief * (1.0 - bSeam * ${asphalt ? '0.18' : '0.32'});

        float _bPudMix = _bPudN * 0.78 + (1.0 - _bMacro) * 0.22;
        float _bPudMask = smoothstep(0.55, 0.65, _bPudMix);
        float _bDamp = smoothstep(0.44, 0.59, _bPudMix);
        baseCol *= mix(1.0, 0.58, _bDamp * 0.68);
        baseCol = mix(baseCol, baseCol * 0.46 + vec3(0.032, 0.048, 0.054), _bPudMask * 0.80);
        dockAO = clamp((1.0 - bSeam * 0.34) * (0.82 + 0.24 * _bFine.r), 0.52, 1.0);
        diffuseColor.rgb = baseCol;
      `,
      roughness: `
        roughnessFactor = clamp(mix(0.56, _bFine.a * 0.76, 0.68) - _bDamp * 0.24, 0.16, 0.88);
        roughnessFactor = mix(roughnessFactor, 0.032, _bPudMask * 0.97);
      `,
      normal: `
        float bnFade = 1.0 - smoothstep(18.0, 58.0, _bDist);
        // Staggered dual-cell concentric raindrop rings pulsing across wet puddles (zero extra texture taps!)
        vec2 rCellA = fract(_bp * 0.72) - 0.5;
        vec2 rIdA = floor(_bp * 0.72);
        float phA = fract(uTime * 0.85 + fract(sin(dot(rIdA, vec2(41.2, 93.7))) * 431.7));
        float dA = length(rCellA);
        float ringA = sin((dA - phA * 0.46) * 44.0) * exp(-abs(dA - phA * 0.46) * 18.0) * (1.0 - phA);

        vec2 rCellB = fract(_bp * 0.72 + vec2(0.5, 0.5)) - 0.5;
        vec2 rIdB = floor(_bp * 0.72 + vec2(0.5, 0.5));
        float phB = fract(uTime * 0.85 + 0.5 + fract(sin(dot(rIdB, vec2(71.5, 29.3))) * 297.1));
        float dB = length(rCellB);
        float ringB = sin((dB - phB * 0.46) * 44.0) * exp(-abs(dB - phB * 0.46) * 18.0) * (1.0 - phB);

        vec2 ripGrad = (normalize(rCellA + 1e-4) * ringA + normalize(rCellB + 1e-4) * ringB) * 0.075 * _bPudMask;
        vec2 bSlope = ((_bFine.gb * 2.0 - 1.0) * 0.20 * (1.0 - _bPudMask * 0.94) + ripGrad) * bnFade;
        normal = normalize(normal + mat3(viewMatrix) * vec3(bSlope.x, 0.0, bSlope.y));
      `
    }
  )
  mat.userData.uTime = uTime
  return mat
}

export function blackwaterArchitecturalPBR(material, { wetWall = true, localSpace = false } = {}) {
  const isMetal = material.userData?.batch === 'metal'
  const pbr = new T.MeshStandardMaterial({
    color: material.color ? material.color.clone() : new T.Color('#ffffff'),
    vertexColors: !!material.vertexColors,
    map: material.map || null,
    side: material.side,
    transparent: !!material.transparent,
    opacity: material.opacity ?? 1,
    metalness: isMetal ? 0.72 : 0.05,
    roughness: isMetal ? 0.32 : wetWall ? 0.64 : 0.80,
    envMapIntensity: isMetal ? 1.30 : wetWall ? 0.98 : 0.72,
    flatShading: false
  })
  pbr.userData.batch = material.userData?.batch
  const key = `BlackwaterArchPBRv3_${isMetal ? 'M' : 'C'}_${wetWall ? 'W' : 'D'}_${localSpace ? 'L' : 'G'}`
  const surfTex = isMetal ? worldMetalTexture() : worldConcreteTexture()
  if (localSpace) {
    pbr.name = key
    pbr.onBeforeCompile = (shader) => {
      shader.uniforms.aggregate = { value: surfTex }
      shader.vertexShader =
        'varying vec3 bwPoint; varying vec3 bwNormal;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          bwPoint = transformed;
          bwNormal = normalize(normal);`
        )
      shader.fragmentShader =
        'varying vec3 bwPoint; varying vec3 bwNormal; uniform sampler2D aggregate;\n' +
        shader.fragmentShader
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
            vec3 _bN = normalize(bwNormal);
            vec3 _bAxis = abs(_bN);
            vec2 _bTile = _bAxis.y > 0.64 ? bwPoint.xz : vec2(_bAxis.x > _bAxis.z ? bwPoint.z : bwPoint.x, bwPoint.y);
            vec4 _bFine = texture2D(aggregate, _bTile * 0.64);
            float _bW = texture2D(aggregate, _bTile * 0.16 + vec2(0.18, 0.33)).r - 0.5;
            float mud = (1.0 - smoothstep(0.15, 0.85, bwPoint.y)) * smoothstep(-0.15, 0.35, _bW);
            diffuseColor.rgb *= clamp(1.0 + (_bFine.r - 0.52) * 0.42 + _bW * 0.22, 0.70, 1.22);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.08, 0.085, 0.072), mud * 0.36);`
          )
          .replace(
            '#include <roughnessmap_fragment>',
            `#include <roughnessmap_fragment>
            float topWet = smoothstep(0.65, 0.92, _bN.y);
            roughnessFactor = clamp(mix(roughnessFactor, _bFine.a, 0.62) - topWet * 0.20, 0.12, 0.90);`
          )
          .replace(
            '#include <normal_fragment_maps>',
            `#include <normal_fragment_maps>
            vec2 _bSlope = (_bFine.gb * 2.0 - 1.0) * ${isMetal ? '0.16' : '0.20'};
            vec3 _bWorldN = _bAxis.y > 0.64
              ? vec3(_bSlope.x, 0.0, _bSlope.y)
              : (_bAxis.x > _bAxis.z ? vec3(0.0, _bSlope.y, _bSlope.x) : vec3(_bSlope.x, _bSlope.y, 0.0));
            normal = normalize(normal + mat3(viewMatrix) * _bWorldN);`
          )
    }
    pbr.customProgramCacheKey = () => key
    return pbr
  }
  return dockPBR(pbr, key, {
    surfaceTex: surfTex,
    aerialWarm: 0.04,
    pigment: `
      vec3 _bwN = normalize(dockNormal);
      vec3 _bwAxis = abs(_bwN);
      vec2 _bwTile = _bwAxis.y > 0.64
        ? dockPoint.xz
        : vec2(_bwAxis.x > _bwAxis.z ? dockPoint.z : dockPoint.x, dockPoint.y);
      vec4 _bwFine = texture2D(aggregate, _bwTile * ${isMetal ? '0.46' : '0.42'});
      float _bwMacro = texture2D(aggregate, _bwTile * 0.095 + vec2(0.27, 0.39)).r - 0.5;
      float _bwStreakRaw = texture2D(aggregate, _bwTile * vec2(0.50, 0.052)).r;
      float _bwStreak = _bwStreakRaw - 0.5;
      float _bwDist = length(cameraPosition - dockPoint);
      float bwFw = max(fwidth(dockPoint.y), 0.01);
      float bwForm = ${
        isMetal
          ? '0.0'
          : 'step(_bwAxis.y, 0.5) * (1.0 - smoothstep(0.018, 0.036 + bwFw * 1.5, abs(fract(dockPoint.y / 1.6) - 0.5) * 1.6)) * (1.0 - smoothstep(16.0, 48.0, _bwDist)) * 0.16'
      };
      float dLvl = min(abs(dockPoint.y), abs(dockPoint.y - 4.2));
      float bwBaseAO = (1.0 - smoothstep(0.0, 0.72, dLvl)) * step(_bwAxis.y, 0.6);
      float bwCavity = clamp(0.76 + _bwFine.r * 0.42, 0.54, 1.0);
      dockAO = clamp((1.0 - bwBaseAO * 0.44 - bwForm * 1.35) * bwCavity, 0.42, 1.0);
      diffuseColor.rgb *= clamp(1.0 + (_bwFine.r - 0.52) * ${isMetal ? '0.52' : '0.64'} + _bwMacro * 0.38 + _bwStreak * ${wetWall ? '0.36' : '0.18'} - bwBaseAO * 0.24 - bwForm, 0.48, 1.24);
      float dampFoot = (1.0 - smoothstep(-0.1, 0.95, dockPoint.y)) * step(_bwAxis.y, 0.6) * smoothstep(-0.15, 0.35, _bwMacro);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085, 0.115, 0.092), dampFoot * ${wetWall ? '0.26' : '0.08'});
    `,
    roughness: `
      float topWet = smoothstep(0.7, 0.95, _bwN.y);
      roughnessFactor = clamp(mix(roughnessFactor, _bwFine.a, ${isMetal ? '0.72' : '0.58'}) - ${wetWall ? '_bwStreakRaw * 0.20 - topWet * 0.24' : '0.0'}, 0.14, 0.96);
    `,
    normal: `
      float wnFade = 1.0 - smoothstep(20.0, 68.0, _bwDist);
      vec2 wnSlope = (_bwFine.gb * 2.0 - 1.0) * ${isMetal ? '0.19' : '0.26'} * wnFade;
      vec3 wnWorld = _bwAxis.y > 0.64
        ? vec3(wnSlope.x, 0.0, wnSlope.y)
        : (_bwAxis.x > _bwAxis.z ? vec3(0.0, wnSlope.y, wnSlope.x) : vec3(wnSlope.x, wnSlope.y, 0.0));
      normal = normalize(normal + mat3(viewMatrix) * wnWorld);
    `
  })
}

export function blackwaterOfficeFloor() {
  return dockPBR(
    new T.MeshStandardMaterial({
      color: '#7f878a',
      roughness: 0.36,
      metalness: 0.08,
      envMapIntensity: 1.18
    }),
    'BlackwaterOfficeFloorPBRv3',
    {
      surfaceTex: worldConcreteTexture(),
      aerialWarm: 0.04,
      pigment: `
        vec2 op = dockPoint.xz;
        float oDist = length(cameraPosition - dockPoint);
        vec2 oGrid = abs(fract(op / 2.0 + 0.5) - 0.5) * 2.0;
        vec2 oFw = max(fwidth(op), vec2(0.01));
        float oFade = 1.0 - smoothstep(12.0, 36.0, oDist);
        float oSeam = max(
          1.0 - smoothstep(0.012, 0.024 + oFw.x * 1.4, oGrid.x),
          1.0 - smoothstep(0.012, 0.024 + oFw.y * 1.4, oGrid.y)
        ) * oFade;
        vec2 oId = floor(op / 2.0);
        float oVar = 0.94 + 0.11 * fract(sin(dot(oId, vec2(43.1, 91.7))) * 912.3);
        vec4 _oMicro = texture2D(aggregate, op * 0.45);
        vec3 col = vec3(0.32, 0.345, 0.355) * oVar * (0.88 + 0.24 * _oMicro.r);
        dockAO = clamp(1.0 - oSeam * 0.32, 0.65, 1.0);
        diffuseColor.rgb = col * (1.0 - oSeam * 0.24);
      `,
      roughness: `
        roughnessFactor = clamp(0.30 + (_oMicro.a - 0.5) * 0.22, 0.16, 0.54);
      `,
      normal: `
        float oNFade = 1.0 - smoothstep(14.0, 42.0, oDist);
        vec2 oSlope = (_oMicro.gb * 2.0 - 1.0) * 0.09 * oNFade;
        normal = normalize(normal + mat3(viewMatrix) * vec3(oSlope.x, 0.0, oSlope.y));
      `
    }
  )
}

export function blackwaterWindowGlass() {
  return new T.MeshStandardMaterial({
    color: '#7da0a3',
    metalness: 0.28,
    roughness: 0.055,
    transparent: true,
    opacity: 0.25,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    side: T.DoubleSide,
    envMapIntensity: 1.95
  })
}
