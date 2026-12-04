import * as T from 'three'
import { canvasSurface } from '../art.js'
import { tiles } from '../surface-materials.js'
import { covers, yard } from '../../shared/arena.js'

// Shared PBR world-space surface compiler with normal bump & per-pixel roughness modulation.
function dockPBR(material, name, { uniforms = {}, pigment = '', roughness = '', normal = '' } = {}) {
  material.name = name
  material.onBeforeCompile = (shader) => {
    shader.uniforms.aggregate = { value: tiles.asphalt }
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
    if (pigment) {
      frag = frag.replace('#include <color_fragment>', '#include <color_fragment>\n' + pigment)
    }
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
    shader.fragmentShader = frag
  }
  material.customProgramCacheKey = () => name
  return material
}

// Convert Arena architectural matte/metal materials to full PBR with tri-planar micro-normal relief,
// salt/rain weathering, ground contact AO, and waterline wetness.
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
    metalness: isMetal ? 0.66 : 0.06,
    roughness: isMetal ? 0.36 : 0.8,
    envMapIntensity: isMetal ? 1.15 : 0.72,
    flatShading: false
  })
  pbr.userData.batch = material.userData?.batch
  const key = (localSpace ? 'VehiclePBR' : 'MarinePBR') + (isMetal ? 'Metal' : 'Matte')
  if (localSpace) {
    pbr.name = key
    pbr.onBeforeCompile = (shader) => {
      shader.uniforms.aggregate = { value: tiles.asphalt }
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
            vec3 vhAxis = abs(normalize(hullNormal));
            vec2 vhTile = vhAxis.y > 0.64
              ? hullPoint.xz
              : vec2(vhAxis.x > vhAxis.z ? hullPoint.z : hullPoint.x, hullPoint.y);
            float vhGrain = texture2D(aggregate, vhTile * 1.15).r - 0.5;
            float vhWear = texture2D(aggregate, vhTile * 0.24 + vec2(0.13, 0.29)).r - 0.5;
            diffuseColor.rgb *= clamp(1.0 + vhGrain * 0.36 + vhWear * 0.32, 0.72, 1.24);`
          )
          .replace(
            '#include <roughnessmap_fragment>',
            `#include <roughnessmap_fragment>
            vec3 vrAxis = abs(normalize(hullNormal));
            vec2 vrTile = vrAxis.y > 0.64
              ? hullPoint.xz
              : vec2(vrAxis.x > vrAxis.z ? hullPoint.z : hullPoint.x, hullPoint.y);
            float vrNoise = texture2D(aggregate, vrTile * 0.32).r;
            roughnessFactor = clamp(roughnessFactor + (vrNoise - 0.5) * ${isMetal ? '0.22' : '0.18'}, 0.16, 0.92);`
          )
    }
    pbr.customProgramCacheKey = () => key
    return pbr
  }
  return dockPBR(pbr, key, {
    pigment: `
      vec3 wpAxis = abs(normalize(dockNormal));
      vec2 wpTile = wpAxis.y > 0.64
        ? dockPoint.xz
        : vec2(wpAxis.x > wpAxis.z ? dockPoint.z : dockPoint.x, dockPoint.y);
      vec3 wpTex = texture2D(aggregate, wpTile * 0.72).rgb;
      float wpGrain = wpTex.r - 0.5;
      float wpSalt = texture2D(aggregate, wpTile * 0.11 + vec2(0.17, 0.31)).r - 0.5;
      float wpStreak = texture2D(aggregate, wpTile * vec2(0.58, 0.068)).r - 0.5;
      float wpBaseAO = 1.0 - smoothstep(-0.04, 0.68 + 1.6 * wpSalt, dockPoint.y);
      float wpTide = (1.0 - smoothstep(-1.6, -0.05, dockPoint.y)) * step(-2.8, dockPoint.y);
      diffuseColor.rgb *= clamp(1.0 + wpGrain * 0.74 + wpSalt * 0.62 + wpStreak * 0.44 - wpBaseAO * 0.28, 0.52, 1.32);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.095, 0.072, 0.048), 0.13 * wpBaseAO);
      // Damp marine tide darkening & algae tint below quay waterline
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.46, 0.52, 0.44), wpTide * 0.68);
    `,
    roughness: `
      vec3 wrAxis = abs(normalize(dockNormal));
      vec2 wrTile = wrAxis.y > 0.64
        ? dockPoint.xz
        : vec2(wrAxis.x > wrAxis.z ? dockPoint.z : dockPoint.x, dockPoint.y);
      float wrNoise = texture2D(aggregate, wrTile * 0.18).r;
      float wrTide = (1.0 - smoothstep(-1.5, 0.08, dockPoint.y)) * step(-2.8, dockPoint.y);
      roughnessFactor = clamp(roughnessFactor + (wrNoise - 0.5) * ${isMetal ? '0.26' : '0.22'}, 0.14, 0.96);
      roughnessFactor = mix(roughnessFactor, 0.20, wrTide * 0.75);
    `,
    normal: `
      float wnFade = 1.0 - smoothstep(24.0, 72.0, length(cameraPosition - dockPoint));
      vec3 wnAxis = abs(normalize(dockNormal));
      vec2 wnTile = wnAxis.y > 0.64
        ? dockPoint.xz
        : vec2(wnAxis.x > wnAxis.z ? dockPoint.z : dockPoint.x, dockPoint.y);
      vec2 wnSlope = (texture2D(aggregate, wnTile * 0.72).gb * 2.0 - 1.0) * ${isMetal ? '0.075' : '0.14'} * wnFade;
      vec3 wnWorld = wnAxis.y > 0.64
        ? vec3(wnSlope.x, 0.0, wnSlope.y)
        : (wnAxis.x > wnAxis.z ? vec3(0.0, wnSlope.y, wnSlope.x) : vec3(wnSlope.x, wnSlope.y, 0.0));
      normal = normalize(normal + mat3(viewMatrix) * wnWorld);
    `
  })
}

export function dockGlass() {
  return dockPBR(
    new T.MeshStandardMaterial({
      color: '#6b888c',
      metalness: 0.16,
      roughness: 0.065,
      envMapIntensity: 1.65
    }),
    'DockGlazingPBR',
    {
      pigment: `
        vec3 gView = normalize(cameraPosition - dockPoint);
        vec3 gN = normalize(dockNormal);
        float gFresnel = pow(1.0 - max(dot(gView, gN), 0.0), 3.2);
        float gBlinds = 0.5 + 0.5 * sin(dockPoint.y * 28.0);
        vec3 gInside = mix(vec3(0.022, 0.052, 0.058), vec3(0.095, 0.135, 0.132), gBlinds * 0.42);
        vec3 gTint = vec3(0.24, 0.36, 0.39);
        diffuseColor.rgb = mix(gInside, gTint, 0.18 + 0.62 * gFresnel);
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
    c.shadowColor = '#283133'
    c.shadowBlur = Math.max(4, Math.min(ux, uz) * 0.85)
    c.fillStyle = '#485052'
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
      roughness: 0.86,
      metalness: 0.04,
      envMapIntensity: 0.98
    }),
    'QuaySlabsPBR',
    {
      uniforms: { contactMap: { value: contact } },
      pigment: `
        vec2 qp = dockPoint.xz;
        vec3 qFine = texture2D(aggregate, qp * 0.54).rgb;
        float qNoise = texture2D(aggregate, qp * 0.095).r - 0.5;
        float qRelief = clamp(1.0 + (qFine.r - 0.50) * 2.4 + dot(qFine.gb - 0.5, vec2(-0.74, 0.48)), 0.55, 1.48);
        vec2 qSlabs = qp + vec2(0.68, 1.9);
        vec2 qGrid = abs(fract(qSlabs / vec2(4.9, 6.1) + 0.5) - 0.5) * vec2(4.9, 6.1);
        float qExp = 1.0 - smoothstep(0.008, 0.036, min(qGrid.x, qGrid.y) + qNoise * 0.03);
        float qApron = smoothstep(11.8, 12.1, abs(qp.x)) * 0.62 + smoothstep(14.4, 14.7, abs(qp.y)) * 0.64;
        vec3 qGround = mix(vec3(0.112, 0.124, 0.129), vec3(0.235, 0.224, 0.190), clamp(qApron, 0.0, 1.0));
        vec2 qSlabID = floor(qSlabs / vec2(4.9, 6.1));
        qGround *= 0.95 + 0.095 * fract(sin(dot(qSlabID, vec2(71.3, 35.7))) * 1432.0);
        float qTrack = abs(length((qp - vec2(-5.0, 5.0)) * vec2(0.9, 1.12)) - 9.2);
        float qTire = (1.0 - smoothstep(0.08, 0.27, abs(qTrack - 0.68))) * smoothstep(-14.0, -4.0, qp.x) * (1.0 - smoothstep(9.0, 14.0, qp.y));
        qGround *= qRelief * (1.0 + qNoise * 0.85) * (1.0 - qExp * 0.48) * (1.0 - qTire * 0.34);

        // Weathered painted bay lines & safety hatching
        float qLane = min(abs(abs(qp.x) - 15.5), abs(abs(qp.y) - 15.05));
        float qHatch = (1.0 - smoothstep(0.07, 0.14, abs(fract((qp.x + qp.y) * 0.58) - 0.5)))
          * step(16.0, abs(qp.y)) * step(abs(qp.y), 16.8) * step(abs(qp.x), 11.3);
        float qPaint = max(1.0 - smoothstep(0.036, 0.076, qLane), qHatch);
        qGround = mix(qGround, vec3(0.55, 0.39, 0.155), qPaint * clamp((qFine.r - 0.35) * 4.0 + qNoise, 0.12, 0.90));

        // Rainwater puddles with darkened damp rings
        float qPoolDist = min(
          length((qp - vec2(-16.2, 2.2)) * vec2(1.55, 0.44)),
          length((qp - vec2(12.6, -13.4)) * vec2(0.78, 1.60))
        );
        float qDamp = 1.0 - smoothstep(1.50, 2.15, qPoolDist + qNoise * 2.5);
        float qPool = 1.0 - smoothstep(1.48, 1.60, qPoolDist + qNoise * 2.5 + (qFine.r - 0.5) * 0.22);
        qGround *= mix(1.0, 0.56, qDamp * 0.72);
        qGround = mix(qGround, qGround * 0.48 + vec3(0.02, 0.03, 0.035), qPool * 0.75);

        float qAO = texture2D(contactMap, vec2(0.5 + qp.x / 64.0, 0.5 - qp.y / 64.0)).r;
        diffuseColor.rgb = qGround * mix(0.58, 1.0, qAO);
      `,
      roughness: `
        vec2 qrp = dockPoint.xz;
        float qrNoise = texture2D(aggregate, qrp * 0.095).r - 0.5;
        float qrFine = texture2D(aggregate, qrp * 0.54).r;
        float qrDist = min(
          length((qrp - vec2(-16.2, 2.2)) * vec2(1.55, 0.44)),
          length((qrp - vec2(12.6, -13.4)) * vec2(0.78, 1.60))
        );
        float qrDamp = 1.0 - smoothstep(1.50, 2.15, qrDist + qrNoise * 2.5);
        float qrPool = 1.0 - smoothstep(1.48, 1.60, qrDist + qrNoise * 2.5 + (qrFine - 0.5) * 0.22);
        roughnessFactor = clamp(0.84 + (qrFine - 0.5) * 0.24 - qrDamp * 0.26, 0.35, 0.96);
        roughnessFactor = mix(roughnessFactor, 0.045, qrPool * 0.96);
      `,
      normal: `
        vec2 qnp = dockPoint.xz;
        float qnNoise = texture2D(aggregate, qnp * 0.095).r - 0.5;
        vec3 qnFine = texture2D(aggregate, qnp * 0.54).rgb;
        float qnDist = min(
          length((qnp - vec2(-16.2, 2.2)) * vec2(1.55, 0.44)),
          length((qnp - vec2(12.6, -13.4)) * vec2(0.78, 1.60))
        );
        float qnPool = 1.0 - smoothstep(1.48, 1.60, qnDist + qnNoise * 2.5 + (qnFine.r - 0.5) * 0.22);
        vec2 qSlope = (qnFine.gb * 2.0 - 1.0) * 0.24 * (1.0 - qnPool * 0.94);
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
      envMapIntensity: 0.92
    }),
    'BreakwaterQuayPBR',
    {
      uniforms: {
        contactMap: { value: contact },
        quayMin: { value: new T.Vector2(minX, minZ) },
        quaySpan: { value: new T.Vector2(quayRect.w, quayRect.d) }
      },
      pigment: `
        vec2 bp = dockPoint.xz;
        vec3 bFine = texture2D(aggregate, bp * 0.48).rgb;
        float bMacro = texture2D(aggregate, bp * 0.075 + vec2(0.11, 0.28)).r - 0.5;
        float bRelief = clamp(1.0 + (bFine.r - 0.5) * 2.6 + dot(bFine.gb - 0.5, vec2(-0.70, 0.42)), 0.52, 1.50);
        float bPatch = 0.5 + 0.5 * sin(bp.x * 0.19 + bp.y * 0.14 + 1.3 * sin(bp.y * 0.21));
        vec3 bSurf = mix(vec3(0.088, 0.096, 0.102), vec3(0.132, 0.133, 0.128), bPatch * 0.72);

        // Weathered concrete wharf apron along the south & east sea edges
        float southEdge = smoothstep(6.2, 9.8, bp.y);
        float eastEdge = smoothstep(33.0, 37.8, bp.x);
        float seaEdge = clamp(max(southEdge, eastEdge), 0.0, 1.0);
        bSurf = mix(bSurf, vec3(0.205, 0.200, 0.178), seaEdge * 0.65);

        // Tar crack seams & sea-spray wet rim at the waterfront
        float bJoint = 1.0 - smoothstep(0.015, 0.048, abs(fract(bp.x / 7.5 + 0.5) - 0.5) * 7.5);
        float bSpray = clamp(max(smoothstep(8.6, 10.0, bp.y), smoothstep(36.4, 38.0, bp.x)), 0.0, 1.0);
        bSurf *= bRelief * (1.0 + bMacro * 0.78) * (1.0 - bJoint * 0.26);
        bSurf *= mix(1.0, 0.68, bSpray * (0.55 + 0.45 * bFine.r));

        vec2 bUV = vec2((bp.x - quayMin.x) / quaySpan.x, 1.0 - (bp.y - quayMin.y) / quaySpan.y);
        float bAO = texture2D(contactMap, clamp(bUV, 0.0, 1.0)).r;
        diffuseColor.rgb = bSurf * mix(0.56, 1.0, bAO);
      `,
      roughness: `
        vec2 brp = dockPoint.xz;
        float brFine = texture2D(aggregate, brp * 0.48).r;
        float brSpray = clamp(max(smoothstep(8.6, 10.0, brp.y), smoothstep(36.4, 38.0, brp.x)), 0.0, 1.0);
        roughnessFactor = clamp(0.84 + (brFine - 0.5) * 0.26 - brSpray * 0.42, 0.22, 0.96);
      `,
      normal: `
        vec2 bnp = dockPoint.xz;
        vec2 bSlope = (texture2D(aggregate, bnp * 0.48).gb * 2.0 - 1.0) * 0.25;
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
      envMapIntensity: 0.88
    }),
    'BlacktopTarmacPBR',
    {
      uniforms: {
        contactMap: { value: contact },
        halfSpan: { value: compoundHalf }
      },
      pigment: `
        vec2 tp = dockPoint.xz;
        vec3 tFine = texture2D(aggregate, tp * 0.46).rgb;
        float tMacro = texture2D(aggregate, tp * 0.068 + vec2(0.19, 0.37)).r - 0.5;
        float tRelief = clamp(1.0 + (tFine.r - 0.5) * 2.6 + dot(tFine.gb - 0.5, vec2(-0.68, 0.40)), 0.52, 1.48);

        // Realistic airfield tarmac with subtle aggregate patches, expansion seams & dust drift near edges
        float tPatch = 0.5 + 0.5 * sin(tp.x * 0.14 + tp.y * 0.11 + 1.4 * sin(tp.y * 0.17));
        vec3 tSurf = mix(vec3(0.084, 0.090, 0.094), vec3(0.124, 0.123, 0.118), tPatch * 0.72);

        // Expansion tar joints on a 9m airfield slab grid
        vec2 tGrid = abs(fract(tp / 9.0 + 0.5) - 0.5) * 9.0;
        float tSeam = 1.0 - smoothstep(0.014, 0.046, min(tGrid.x, tGrid.y) + tMacro * 0.04);

        // Tire rubber & oil patina along main compound lanes and approach roads
        float laneTrack = exp(-pow((abs(tp.x - 2.0) - 26.0) / 3.2, 2.0)) * 0.22
          + exp(-pow((tp.y - 22.0) / 3.4, 2.0)) * 0.18;
        // Subtle windblown desert grit near the perimeter
        float dustEdge = smoothstep(38.0, 52.0, max(abs(tp.x), abs(tp.y)));
        tSurf = mix(tSurf, vec3(0.22, 0.20, 0.165), dustEdge * (0.28 + 0.22 * tFine.r));

        // Subtle oil/damp sheen patches
        float oil = smoothstep(0.66, 0.82, texture2D(aggregate, tp * 0.045 + vec2(0.41, 0.13)).r);
        tSurf *= tRelief * (1.0 + tMacro * 0.75) * (1.0 - tSeam * 0.42) * (1.0 - laneTrack) * (1.0 - oil * 0.24);

        // Baked cover contact ambient occlusion inside compound bounds
        float inBox = step(abs(tp.x), halfSpan) * step(abs(tp.y), halfSpan);
        vec2 tUV = vec2(0.5 + tp.x / (halfSpan * 2.0), 0.5 - tp.y / (halfSpan * 2.0));
        float tAO = mix(1.0, texture2D(contactMap, clamp(tUV, 0.0, 1.0)).r, inBox);
        diffuseColor.rgb = tSurf * mix(0.54, 1.0, tAO);
      `,
      roughness: `
        vec2 trp = dockPoint.xz;
        float trFine = texture2D(aggregate, trp * 0.46).r;
        float trOil = smoothstep(0.66, 0.82, texture2D(aggregate, trp * 0.045 + vec2(0.41, 0.13)).r);
        roughnessFactor = clamp(0.86 + (trFine - 0.5) * 0.24 - trOil * 0.36, 0.28, 0.96);
      `,
      normal: `
        vec2 tnp = dockPoint.xz;
        vec2 tSlope = (texture2D(aggregate, tnp * 0.46).gb * 2.0 - 1.0) * 0.26;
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
      envMapIntensity: 0.55
    }),
    'CoastalGravelTerrainPBR',
    {
      uniforms: { sandTile: { value: tiles.sand } },
      pigment: `
        vec2 cp = dockPoint.xz;
        vec3 sFine = texture2D(sandTile, cp * 0.28).rgb;
        vec3 gRock = texture2D(aggregate, cp * 0.14 + vec2(0.31, 0.17)).rgb;
        float macro = texture2D(sandTile, cp * 0.022).r;
        float scrub = smoothstep(0.46, 0.72, texture2D(aggregate, cp * 0.031 + vec2(0.7, 0.2)).r);
        vec3 dryEarth = vec3(0.27, 0.245, 0.200);
        vec3 gravel = vec3(0.215, 0.205, 0.182);
        vec3 scrubCol = vec3(0.185, 0.195, 0.145);
        vec3 col = mix(dryEarth, gravel, smoothstep(0.35, 0.68, macro));
        col = mix(col, scrubCol, scrub * 0.52);
        float relief = clamp(1.0 + (sFine.r - 0.5) * 1.45 + (gRock.r - 0.5) * 1.1, 0.58, 1.42);
        // Subtle darker apron right around the airbase perimeter wall
        float perimAO = 1.0 - smoothstep(52.0, 56.5, max(abs(cp.x), abs(cp.y)));
        diffuseColor.rgb = col * relief * mix(1.0, 0.72, perimAO);
      `,
      normal: `
        vec2 cnp = dockPoint.xz;
        vec2 cSlope = (texture2D(sandTile, cnp * 0.28).gb * 2.0 - 1.0) * 0.24
          + (texture2D(aggregate, cnp * 0.14).gb * 2.0 - 1.0) * 0.14;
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
      envMapIntensity: 0.75
    }),
    'MarinePierTimberPBR',
    {
      uniforms: { plankTile: { value: tiles.wood } },
      pigment: `
        vec2 uv = dockPoint.xz * vec2(0.435, 0.345);
        vec2 du = dFdx(uv), dv = dFdy(uv);
        uv.y += floor(uv.x) * 0.391;
        vec3 grain = textureGrad(plankTile, uv, du, dv).rgb;
        float boards = clamp(1.0 + (grain.r - 0.5) * 3.8, 0.38, 1.65)
          * clamp(1.0 + dot(grain.gb * 2.0 - 1.0, vec2(-0.72, 0.44)) * 0.58, 0.62, 1.44);
        float bleach = texture2D(plankTile, dockPoint.xz * 0.081).r;
        float grey = dot(diffuseColor.rgb, vec3(0.29, 0.57, 0.14));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(grey), 0.44) * boards * (0.78 + 0.24 * bleach);
      `,
      roughness: `
        float wBleach = texture2D(plankTile, dockPoint.xz * 0.14).r;
        roughnessFactor = clamp(0.76 + (wBleach - 0.5) * 0.28, 0.48, 0.94);
      `,
      normal: `
        vec2 nuv = dockPoint.xz * vec2(0.435, 0.345);
        nuv.y += floor(nuv.x) * 0.391;
        vec2 wSlope = (texture2D(plankTile, nuv).gb * 2.0 - 1.0) * 0.28;
        normal = normalize(normal + mat3(viewMatrix) * vec3(wSlope.x, 0.0, wSlope.y));
      `
    }
  )
}

// ============================================================================
// ALPINE OUTPOST PBR MATERIAL SUITE (High-Altitude Cold Concrete, Steel, Snow, Grate & Glass)
// ============================================================================

// Snow-covered exterior alpine deck with cleared heated-concrete footways & subtle ice sheen
export function alpineSnowPaving() {
  return dockPBR(
    new T.MeshStandardMaterial({
      color: '#dce8f0',
      roughness: 0.72,
      metalness: 0.03,
      envMapIntensity: 0.95
    }),
    'AlpineSnowDeckPBR',
    {
      uniforms: { sandTile: { value: tiles.sand } },
      pigment: `
        vec2 sp = dockPoint.xz;
        vec3 sFine = texture2D(sandTile, sp * 0.52).rgb;
        float sMacro = texture2D(sandTile, sp * 0.055 + vec2(0.17, 0.31)).r;
        float sGrain = texture2D(aggregate, sp * 0.38).r;

        // Heated/shoveled concrete walkways along primary plaza corridors vs deep crisp snowbanks
        float mainPathX = exp(-pow(sp.x / 4.2, 2.0)) * smoothstep(-14.0, -9.0, sp.y) * (1.0 - smoothstep(13.0, 17.5, sp.y));
        float crossPath = exp(-pow((sp.y - 4.0) / 3.4, 2.0)) * (1.0 - smoothstep(15.0, 20.0, abs(sp.x)));
        float cleared = clamp(max(mainPathX, crossPath) * (0.68 + 0.45 * sMacro), 0.0, 1.0);

        vec3 snowLit = vec3(0.84, 0.90, 0.95);
        vec3 snowBlue = vec3(0.66, 0.76, 0.85);
        vec3 snowCol = mix(snowBlue, snowLit, smoothstep(0.28, 0.74, sMacro * 0.7 + sFine.r * 0.3));
        vec3 concreteCol = vec3(0.24, 0.27, 0.30) * (0.86 + 0.28 * sGrain);

        // Expansion slab seams on cleared concrete paths (screen-space fwidth anti-aliased -> zero shimmer!)
        vec2 cGrid = abs(fract(sp / 4.0 + 0.5) - 0.5) * 4.0;
        vec2 cFw = max(fwidth(sp), vec2(0.012));
        float cDistFade = 1.0 - smoothstep(14.0, 42.0, length(cameraPosition - dockPoint));
        float cSeamX = 1.0 - smoothstep(0.016, 0.032 + cFw.x * 1.4, cGrid.x);
        float cSeamY = 1.0 - smoothstep(0.016, 0.032 + cFw.y * 1.4, cGrid.y);
        float cSeam = max(cSeamX, cSeamY) * cDistFade;
        concreteCol *= (1.0 - cSeam * 0.30);

        // Compressed snowy boot-tread rim between snow and cleared concrete
        float slush = smoothstep(0.18, 0.55, cleared) * (1.0 - smoothstep(0.55, 0.88, cleared));
        vec3 col = mix(snowCol, concreteCol, smoothstep(0.32, 0.72, cleared));
        col = mix(col, vec3(0.46, 0.52, 0.58), slush * 0.42);

        // Subtle wind-sculpted snow ripple relief
        float ripple = 0.94 + 0.11 * sin(sp.x * 0.9 + sp.y * 0.45 + sMacro * 4.0);
        diffuseColor.rgb = col * mix(ripple, 1.0, cleared);
      `,
      roughness: `
        vec2 srp = dockPoint.xz;
        float srMacro = texture2D(sandTile, srp * 0.06).r;
        float srFine = texture2D(aggregate, srp * 0.42).r;
        // Ice patches shimmer cleanly without blinding glare
        float ice = smoothstep(0.68, 0.84, srMacro);
        roughnessFactor = clamp(0.76 + (srFine - 0.5) * 0.18 - ice * 0.42, 0.24, 0.94);
      `,
      normal: `
        float snFade = 1.0 - smoothstep(20.0, 62.0, length(cameraPosition - dockPoint));
        vec2 sSlope = (texture2D(sandTile, dockPoint.xz * 0.52).gb * 2.0 - 1.0) * 0.18 * snFade;
        normal = normalize(normal + mat3(viewMatrix) * vec3(sSlope.x, 0.0, sSlope.y));
      `
    }
  )
}

// Weathered alpine architectural PBR (auto-snow/frost cap on exterior upward surfaces!)
export function alpineArchitecturalPBR(material, { snowCap = true, localSpace = false } = {}) {
  const isMetal = material.userData?.batch === 'metal'
  const pbr = new T.MeshStandardMaterial({
    color: material.color ? material.color.clone() : new T.Color('#ffffff'),
    vertexColors: !!material.vertexColors,
    map: material.map || null,
    side: material.side,
    transparent: !!material.transparent,
    opacity: material.opacity ?? 1,
    metalness: isMetal ? 0.7 : 0.06,
    roughness: isMetal ? 0.34 : 0.82,
    envMapIntensity: isMetal ? 1.18 : 0.72,
    flatShading: false
  })
  pbr.userData.batch = material.userData?.batch
  const key = `AlpineArchPBR_${isMetal ? 'M' : 'C'}_${snowCap ? 'S' : 'N'}_${localSpace ? 'L' : 'W'}`
  if (localSpace) {
    pbr.name = key
    pbr.onBeforeCompile = (shader) => {
      shader.uniforms.aggregate = { value: tiles.asphalt }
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
            vec3 laAxis = abs(normalize(alNormal));
            vec2 laTile = laAxis.y > 0.64 ? alPoint.xz : vec2(laAxis.x > laAxis.z ? alPoint.z : alPoint.x, alPoint.y);
            float laG = texture2D(aggregate, laTile * 1.1).r - 0.5;
            float laW = texture2D(aggregate, laTile * 0.22 + vec2(0.14, 0.28)).r - 0.5;
            diffuseColor.rgb *= clamp(1.0 + laG * 0.30 + laW * 0.26, 0.76, 1.22);
            float frost = smoothstep(0.62, 0.88, normalize(alNormal).y) * smoothstep(-0.2, 0.4, laW + 0.15);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.90, 0.95), frost * 0.42);`
          )
          .replace(
            '#include <roughnessmap_fragment>',
            `#include <roughnessmap_fragment>
            vec3 lrAxis = abs(normalize(alNormal));
            vec2 lrTile = lrAxis.y > 0.64 ? alPoint.xz : vec2(lrAxis.x > lrAxis.z ? alPoint.z : alPoint.x, alPoint.y);
            float lrN = texture2D(aggregate, lrTile * 0.28).r;
            roughnessFactor = clamp(roughnessFactor + (lrN - 0.5) * 0.22, 0.18, 0.92);`
          )
    }
    pbr.customProgramCacheKey = () => key
    return pbr
  }
  return dockPBR(pbr, key, {
    pigment: `
      vec3 apN = normalize(dockNormal);
      vec3 apAxis = abs(apN);
      vec2 apTile = apAxis.y > 0.64
        ? dockPoint.xz
        : vec2(apAxis.x > apAxis.z ? dockPoint.z : dockPoint.x, dockPoint.y);
      float apGrain = texture2D(aggregate, apTile * 0.68).r - 0.5;
      float apMacro = texture2D(aggregate, apTile * 0.12 + vec2(0.23, 0.41)).r - 0.5;
      float apStreak = texture2D(aggregate, apTile * vec2(0.52, 0.075)).r - 0.5;
      // Subtle concrete formwork horizontal joints on vertical concrete surfaces (fwidth anti-aliased!)
      float apDist = length(cameraPosition - dockPoint);
      float apFormFw = max(fwidth(dockPoint.y), 0.01);
      float apForm = ${isMetal ? '0.0' : 'step(apAxis.y, 0.5) * (1.0 - smoothstep(0.018, 0.036 + apFormFw * 1.5, abs(fract(dockPoint.y / 1.45) - 0.5) * 1.45)) * (1.0 - smoothstep(14.0, 40.0, apDist)) * 0.13'};
      // Vertical contact darkening near each floor tier (-3.6, 0.0, 4.0)
      float dTier = min(abs(dockPoint.y + 3.6), min(abs(dockPoint.y), abs(dockPoint.y - 4.0)));
      float apBaseAO = (1.0 - smoothstep(0.0, 0.58, dTier)) * step(apAxis.y, 0.6);
      diffuseColor.rgb *= clamp(1.0 + apGrain * 0.52 + apMacro * 0.44 + apStreak * 0.28 - apBaseAO * 0.24 - apForm, 0.58, 1.26);
      ${
        snowCap
          ? `
      // Natural snow accumulation on upward-facing exterior ledges & rooftops (above y = 0.2)
      float apSnow = smoothstep(0.76, 0.94, apN.y) * smoothstep(0.15, 0.6, dockPoint.y) * smoothstep(-0.35, 0.25, apMacro + 0.18);
      // Avoid snowing over indoor concrete floors (y ~ 0.0 or y ~ 4.0 inside buildings) -> apply mainly on roofs, ledges & props
      float onRoofOrProp = smoothstep(0.3, 0.8, dockPoint.y) * (1.0 - smoothstep(3.85, 4.02, dockPoint.y) * (1.0 - smoothstep(4.08, 4.25, dockPoint.y)));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.90, 0.95), apSnow * onRoofOrProp * 0.78);
      `
          : ''
      }
    `,
    roughness: `
      vec3 arAxis = abs(normalize(dockNormal));
      vec2 arTile = arAxis.y > 0.64
        ? dockPoint.xz
        : vec2(arAxis.x > arAxis.z ? dockPoint.z : dockPoint.x, dockPoint.y);
      float arNoise = texture2D(aggregate, arTile * 0.2).r;
      roughnessFactor = clamp(roughnessFactor + (arNoise - 0.5) * ${isMetal ? '0.24' : '0.20'}, 0.16, 0.95);
    `,
    normal: `
      float anFade = 1.0 - smoothstep(22.0, 68.0, length(cameraPosition - dockPoint));
      vec3 anAxis = abs(normalize(dockNormal));
      vec2 anTile = anAxis.y > 0.64
        ? dockPoint.xz
        : vec2(anAxis.x > anAxis.z ? dockPoint.z : dockPoint.x, dockPoint.y);
      vec2 anSlope = (texture2D(aggregate, anTile * 0.68).gb * 2.0 - 1.0) * ${isMetal ? '0.07' : '0.13'} * anFade;
      vec3 anWorld = anAxis.y > 0.64
        ? vec3(anSlope.x, 0.0, anSlope.y)
        : (anAxis.x > anAxis.z ? vec3(0.0, anSlope.y, anSlope.x) : vec3(anSlope.x, anSlope.y, 0.0));
      normal = normalize(normal + mat3(viewMatrix) * anWorld);
    `
  })
}

// Industrial steel diamond-plate / grating floor material for Skybridge, Galleries & Service Tunnels
export function alpineGrateFloor() {
  return dockPBR(
    new T.MeshStandardMaterial({
      color: '#4c5761',
      roughness: 0.44,
      metalness: 0.68,
      envMapIntensity: 1.05
    }),
    'AlpineGrateFloorPBR',
    {
      pigment: `
        vec2 gp = dockPoint.xz;
        float gDist = length(cameraPosition - dockPoint);
        // Anti-aliased grating grid using fwidth() + analytical distance fade (zero Moire shimmer!)
        vec2 gUv = gp * 4.5;
        vec2 gCell = abs(fract(gUv) - 0.5);
        vec2 gFw = max(fwidth(gUv), vec2(0.02));
        float barX = 1.0 - smoothstep(0.09, 0.14 + gFw.x * 1.35, gCell.x);
        float barY = 1.0 - smoothstep(0.09, 0.14 + gFw.y * 1.35, gCell.y);
        float gFade = 1.0 - smoothstep(7.0, 22.0, gDist);
        float bar = mix(0.36, max(barX, barY), gFade);

        vec2 gPanel = abs(fract(gp / 2.0 + 0.5) - 0.5) * 2.0;
        vec2 gPFw = max(fwidth(gp), vec2(0.012));
        float seamX = 1.0 - smoothstep(0.016, 0.032 + gPFw.x * 1.35, gPanel.x);
        float seamY = 1.0 - smoothstep(0.016, 0.032 + gPFw.y * 1.35, gPanel.y);
        float seam = max(seamX, seamY) * (1.0 - smoothstep(14.0, 38.0, gDist));

        float wear = texture2D(aggregate, gp * 0.35).r;
        vec3 col = mix(vec3(0.13, 0.155, 0.18), vec3(0.32, 0.37, 0.41), bar * 0.68 + 0.30);
        col *= (0.86 + 0.28 * wear) * (1.0 - seam * 0.34);
        diffuseColor.rgb = col;
      `,
      roughness: `
        float grWear = texture2D(aggregate, dockPoint.xz * 0.35).r;
        roughnessFactor = clamp(0.42 + (grWear - 0.5) * 0.24, 0.22, 0.74);
      `
    }
  )
}

// Crisp semi-transparent alpine architectural window glazing (readable silhouettes + cold mountain reflections)
export function alpineWindowGlass() {
  return new T.MeshStandardMaterial({
    color: '#9ec4d9',
    metalness: 0.22,
    roughness: 0.08,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    side: T.DoubleSide,
    envMapIntensity: 1.65
  })
}

// ============================================================================
// BLACKWATER DAM PBR MATERIAL SUITE (Wet Concrete, Puddles, Brutalist Formwork,
// Modern Office Slate & Rain-Tinted Industrial Glazing)
// ============================================================================

// Wet rain-slick exterior concrete & asphalt with realistic low-roughness puddles & anti-aliased expansion seams
export function blackwaterWetPaving(asphalt = false) {
  const key = asphalt ? 'BlackwaterWetAsphaltPBR' : 'BlackwaterWetConcretePBR'
  const uTime = { value: 0 }
  const mat = dockPBR(
    new T.MeshStandardMaterial({
      color: asphalt ? '#3e4445' : '#6f7576',
      roughness: 0.56,
      metalness: 0.05,
      envMapIntensity: 1.25
    }),
    key,
    {
      uniforms: { uTime },
      pigment: `
        vec2 bp = dockPoint.xz;
        float bDist = length(cameraPosition - dockPoint);
        vec3 bFine = texture2D(aggregate, bp * 0.52).rgb;
        float bMacro = texture2D(aggregate, bp * 0.072 + vec2(0.19, 0.37)).r;
        float bPuddleN = texture2D(aggregate, bp * 0.042 + vec2(0.41, 0.13)).r;
        float bRelief = clamp(1.0 + (bFine.r - 0.5) * 1.9 + dot(bFine.gb - 0.5, vec2(-0.65, 0.42)), 0.58, 1.38);

        // Expansion slab grid on wet concrete (fwidth anti-aliased -> zero shimmer!)
        vec2 bGrid = abs(fract(bp / ${asphalt ? '8.5' : '4.5'} + 0.5) - 0.5) * ${asphalt ? '8.5' : '4.5'};
        vec2 bFw = max(fwidth(bp), vec2(0.012));
        float bFade = 1.0 - smoothstep(14.0, 44.0, bDist);
        float bSeamX = 1.0 - smoothstep(0.016, 0.032 + bFw.x * 1.4, bGrid.x);
        float bSeamY = 1.0 - smoothstep(0.016, 0.032 + bFw.y * 1.4, bGrid.y);
        float bSeam = max(bSeamX, bSeamY) * bFade;

        vec3 baseCol = ${
          asphalt
            ? 'mix(vec3(0.078, 0.088, 0.090), vec3(0.118, 0.128, 0.126), bMacro)'
            : 'mix(vec3(0.185, 0.198, 0.200), vec3(0.265, 0.278, 0.276), bMacro)'
        };
        // Subtle moss/dampness tint near outer perimeter edges
        float moss = smoothstep(0.62, 0.86, texture2D(aggregate, bp * 0.085 + vec2(0.7, 0.2)).r) * 0.22;
        baseCol = mix(baseCol, vec3(0.11, 0.16, 0.12), moss);
        baseCol *= bRelief * (1.0 - bSeam * ${asphalt ? '0.18' : '0.32'});

        // Rain puddles: darkened damp rim + deep wet mirror basin reflecting overcast morning sky
        float pMask = smoothstep(0.56, 0.66, bPuddleN * 0.78 + (1.0 - bMacro) * 0.22);
        float pDamp = smoothstep(0.45, 0.60, bPuddleN * 0.78 + (1.0 - bMacro) * 0.22);
        baseCol *= mix(1.0, 0.62, pDamp * 0.65);
        baseCol = mix(baseCol, baseCol * 0.52 + vec3(0.035, 0.048, 0.052), pMask * 0.78);
        diffuseColor.rgb = baseCol;
      `,
      roughness: `
        vec2 brp = dockPoint.xz;
        float brFine = texture2D(aggregate, brp * 0.52).r;
        float brMacro = texture2D(aggregate, brp * 0.072 + vec2(0.19, 0.37)).r;
        float brPud = texture2D(aggregate, brp * 0.042 + vec2(0.41, 0.13)).r;
        float brMask = smoothstep(0.56, 0.66, brPud * 0.78 + (1.0 - brMacro) * 0.22);
        float brDamp = smoothstep(0.45, 0.60, brPud * 0.78 + (1.0 - brMacro) * 0.22);
        // Rain-damp concrete sits at 0.44-0.62; puddles drop to crisp specular 0.045!
        roughnessFactor = clamp(0.58 + (brFine - 0.5) * 0.22 - brDamp * 0.20, 0.22, 0.88);
        roughnessFactor = mix(roughnessFactor, 0.045, brMask * 0.96);
      `,
      normal: `
        vec2 bnp = dockPoint.xz;
        float bnDist = length(cameraPosition - dockPoint);
        float bnFade = 1.0 - smoothstep(18.0, 58.0, bnDist);
        vec3 bnFine = texture2D(aggregate, bnp * 0.52).rgb;
        float bnMacro = texture2D(aggregate, bnp * 0.072 + vec2(0.19, 0.37)).r;
        float bnPud = texture2D(aggregate, bnp * 0.042 + vec2(0.41, 0.13)).r;
        float bnMask = smoothstep(0.56, 0.66, bnPud * 0.78 + (1.0 - bnMacro) * 0.22);
        // Subtle raindrop ripple micro-normals inside puddles
        float rip = sin(length(fract(bnp * 0.65) - 0.5) * 28.0 - uTime * 5.2) * 0.035 * bnMask;
        vec2 bSlope = (bnFine.gb * 2.0 - 1.0) * 0.20 * (1.0 - bnMask * 0.92) * bnFade + vec2(rip, -rip) * bnFade;
        normal = normalize(normal + mat3(viewMatrix) * vec3(bSlope.x, 0.0, bSlope.y));
      `
    }
  )
  mat.userData.uTime = uTime
  return mat
}

// Brutalist hydroelectric poured concrete & weathered dark steel PBR (moisture streaks, formwork seams & wet sheen)
export function blackwaterArchitecturalPBR(material, { wetWall = true, localSpace = false } = {}) {
  const isMetal = material.userData?.batch === 'metal'
  const pbr = new T.MeshStandardMaterial({
    color: material.color ? material.color.clone() : new T.Color('#ffffff'),
    vertexColors: !!material.vertexColors,
    map: material.map || null,
    side: material.side,
    transparent: !!material.transparent,
    opacity: material.opacity ?? 1,
    metalness: isMetal ? 0.68 : 0.05,
    roughness: isMetal ? 0.36 : wetWall ? 0.68 : 0.82,
    envMapIntensity: isMetal ? 1.15 : wetWall ? 0.88 : 0.68,
    flatShading: false
  })
  pbr.userData.batch = material.userData?.batch
  const key = `BlackwaterArchPBR_${isMetal ? 'M' : 'C'}_${wetWall ? 'W' : 'D'}_${localSpace ? 'L' : 'G'}`
  if (localSpace) {
    pbr.name = key
    pbr.onBeforeCompile = (shader) => {
      shader.uniforms.aggregate = { value: tiles.asphalt }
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
            vec3 bAxis = abs(normalize(bwNormal));
            vec2 bTile = bAxis.y > 0.64 ? bwPoint.xz : vec2(bAxis.x > bAxis.z ? bwPoint.z : bwPoint.x, bwPoint.y);
            float bG = texture2D(aggregate, bTile * 1.15).r - 0.5;
            float bW = texture2D(aggregate, bTile * 0.24 + vec2(0.18, 0.33)).r - 0.5;
            // Subtle rain-wet mud spatter near lower APC chassis
            float mud = (1.0 - smoothstep(0.15, 0.85, bwPoint.y)) * smoothstep(-0.15, 0.35, bW);
            diffuseColor.rgb *= clamp(1.0 + bG * 0.30 + bW * 0.24, 0.72, 1.22);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.08, 0.085, 0.072), mud * 0.36);`
          )
          .replace(
            '#include <roughnessmap_fragment>',
            `#include <roughnessmap_fragment>
            vec3 brAxis = abs(normalize(bwNormal));
            vec2 brTile = brAxis.y > 0.64 ? bwPoint.xz : vec2(brAxis.x > brAxis.z ? bwPoint.z : bwPoint.x, bwPoint.y);
            float brN = texture2D(aggregate, brTile * 0.3).r;
            // Rain-wet upper surfaces gleam cleanly in early-morning overcast light
            float topWet = smoothstep(0.65, 0.92, normalize(bwNormal).y);
            roughnessFactor = clamp(roughnessFactor + (brN - 0.5) * 0.20 - topWet * 0.16, 0.14, 0.88);`
          )
    }
    pbr.customProgramCacheKey = () => key
    return pbr
  }
  return dockPBR(pbr, key, {
    pigment: `
      vec3 bwN = normalize(dockNormal);
      vec3 bwAxis = abs(bwN);
      vec2 bwTile = bwAxis.y > 0.64
        ? dockPoint.xz
        : vec2(bwAxis.x > bwAxis.z ? dockPoint.z : dockPoint.x, dockPoint.y);
      float bwGrain = texture2D(aggregate, bwTile * 0.65).r - 0.5;
      float bwMacro = texture2D(aggregate, bwTile * 0.10 + vec2(0.27, 0.39)).r - 0.5;
      // Vertical rainwater runoff streaks down brutalist concrete monoliths
      float bwStreak = texture2D(aggregate, bwTile * vec2(0.62, 0.055)).r - 0.5;
      float bwDist = length(cameraPosition - dockPoint);
      float bwFw = max(fwidth(dockPoint.y), 0.01);
      // Brutalist cast-in-place horizontal concrete pour lift seams (anti-aliased!)
      float bwForm = ${
        isMetal
          ? '0.0'
          : 'step(bwAxis.y, 0.5) * (1.0 - smoothstep(0.018, 0.036 + bwFw * 1.5, abs(fract(dockPoint.y / 1.6) - 0.5) * 1.6)) * (1.0 - smoothstep(16.0, 48.0, bwDist)) * 0.16'
      };
      // Ground & upper-deck contact AO + damp splash-back darkening
      float dLvl = min(abs(dockPoint.y), abs(dockPoint.y - 4.2));
      float bwBaseAO = (1.0 - smoothstep(0.0, 0.68, dLvl)) * step(bwAxis.y, 0.6);
      diffuseColor.rgb *= clamp(1.0 + bwGrain * 0.52 + bwMacro * 0.44 + bwStreak * ${wetWall ? '0.42' : '0.20'} - bwBaseAO * 0.28 - bwForm, 0.50, 1.24);
      // Subtle dark damp moss stain near exterior ground footings
      float dampFoot = (1.0 - smoothstep(-0.1, 0.95, dockPoint.y)) * step(bwAxis.y, 0.6) * smoothstep(-0.15, 0.35, bwMacro);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085, 0.115, 0.092), dampFoot * ${wetWall ? '0.26' : '0.08'});
    `,
    roughness: `
      vec3 wrAxis = abs(normalize(dockNormal));
      vec2 wrTile = wrAxis.y > 0.64
        ? dockPoint.xz
        : vec2(wrAxis.x > wrAxis.z ? dockPoint.z : dockPoint.x, dockPoint.y);
      float wrNoise = texture2D(aggregate, wrTile * 0.18).r;
      float wrStreak = texture2D(aggregate, wrTile * vec2(0.62, 0.055)).r;
      float topWet = smoothstep(0.7, 0.95, normalize(dockNormal).y);
      roughnessFactor = clamp(roughnessFactor + (wrNoise - 0.5) * 0.22 - ${wetWall ? 'wrStreak * 0.18 - topWet * 0.22' : '0.0'}, 0.16, 0.94);
    `,
    normal: `
      float wnFade = 1.0 - smoothstep(22.0, 68.0, length(cameraPosition - dockPoint));
      vec3 wnAxis = abs(normalize(dockNormal));
      vec2 wnTile = wnAxis.y > 0.64
        ? dockPoint.xz
        : vec2(wnAxis.x > wnAxis.z ? dockPoint.z : dockPoint.x, dockPoint.y);
      vec2 wnSlope = (texture2D(aggregate, wnTile * 0.65).gb * 2.0 - 1.0) * ${isMetal ? '0.07' : '0.14'} * wnFade;
      vec3 wnWorld = wnAxis.y > 0.64
        ? vec3(wnSlope.x, 0.0, wnSlope.y)
        : (wnAxis.x > wnAxis.z ? vec3(0.0, wnSlope.y, wnSlope.x) : vec3(wnSlope.x, wnSlope.y, 0.0));
      normal = normalize(normal + mat3(viewMatrix) * wnWorld);
    `
  })
}

// Refined clean architectural slate-concrete tile flooring for the Operations Building
export function blackwaterOfficeFloor() {
  return dockPBR(
    new T.MeshStandardMaterial({
      color: '#7f878a',
      roughness: 0.38,
      metalness: 0.08,
      envMapIntensity: 1.05
    }),
    'BlackwaterOfficeFloorPBR',
    {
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
        float oMicro = texture2D(aggregate, op * 0.45).r;
        vec3 col = vec3(0.32, 0.345, 0.355) * oVar * (0.92 + 0.16 * oMicro);
        diffuseColor.rgb = col * (1.0 - oSeam * 0.24);
      `,
      roughness: `
        float orM = texture2D(aggregate, dockPoint.xz * 0.25).r;
        roughnessFactor = clamp(0.34 + (orM - 0.5) * 0.16, 0.20, 0.58);
      `
    }
  )
}

// Rain-tinted architectural glass for Industrial Hall windows, Crossover Bridge & Operations Building curtain walls
export function blackwaterWindowGlass() {
  return new T.MeshStandardMaterial({
    color: '#7da0a3',
    metalness: 0.24,
    roughness: 0.07,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    side: T.DoubleSide,
    envMapIntensity: 1.75
  })
}
