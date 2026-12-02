import * as T from 'three'
import { canvasSurface } from '../art.js'
import { tiles } from '../surface-materials.js'
import { covers, yard } from '../../shared/arena.js'

// The diffuse, slope and wear maps are shared with the city's scanned surfaces.
function dockSurface(material, name, pigment) {
  material.name = name
  material.onBeforeCompile = (shader) => {
    shader.uniforms.aggregate = { value: tiles.asphalt }
    shader.vertexShader =
      'varying vec3 dockPoint; varying vec3 dockNormal;\n' +
      shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\ndockPoint=(modelMatrix*vec4(transformed,1.)).xyz; dockNormal=normalize(mat3(modelMatrix)*normal);'
      )
    shader.fragmentShader =
      'varying vec3 dockPoint; varying vec3 dockNormal; uniform sampler2D aggregate;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        '#include <color_fragment>\n' + pigment
      )
  }
  material.customProgramCacheKey = () => name
  return material
}

export function weatheredPaint(material) {
  return dockSurface(
    material.clone(),
    'Marine paint',
    `
    vec3 axis=abs(normalize(dockNormal)); vec2 tile=axis.y>.64 ? dockPoint.xz : vec2(axis.x>axis.z?dockPoint.z:dockPoint.x,dockPoint.y);
    float grain=texture2D(aggregate,tile*.73).r-.5;
    float salt=texture2D(aggregate,tile*.105).r-.5;
    float streak=texture2D(aggregate,tile*vec2(.56,.067)).r-.5;
    float base=1.-smoothstep(-.04,.61+2.*salt,dockPoint.y);
    diffuseColor.rgb*=clamp(1.+grain*.80+salt*.75+streak*.58-base*.26,.54,1.38);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.12,.084,.051),.10*base);
  `
  )
}

export function dockGlass() {
  return dockSurface(
    new T.MeshPhongMaterial({ color: '#758e8e', shininess: 76, specular: '#9dada7' }),
    'Dock glazing',
    `
    vec3 ray=reflect(normalize(dockPoint-cameraPosition),normalize(dockNormal));
    float horizon=smoothstep(-.1,.36,ray.y+.045*sin(ray.x*18.+ray.z*3.));
    float blinds=.5+.5*sin(dockPoint.y*27.);
    vec3 inside=mix(vec3(.035,.081,.084),vec3(.14,.185,.175),blinds*.44);
    diffuseColor.rgb=mix(inside,vec3(.40,.52,.54),.16+.65*horizon);
  `
  )
}

export function quayPaving() {
  // Soft contact darkening follows the same footprint data used by the match.
  const size = 512,
    extent = 32
  const contact = canvasSurface(size, size, (c, w, h) => {
    const unit = w / (extent * 2)
    c.fillStyle = '#fff'
    c.fillRect(0, 0, w, h)
    c.shadowColor = '#394345'
    c.shadowBlur = unit * 0.74
    c.fillStyle = '#59605f'
    for (const b of covers)
      c.fillRect(
        w / 2 + (b.x - b.w / 2) * unit,
        h / 2 + (b.z - b.d / 2) * unit,
        b.w * unit,
        b.d * unit
      )
    for (const z of [-yard.z, yard.z])
      c.fillRect(w / 2 - yard.x * unit, h / 2 + z * unit - 2, 2 * yard.x * unit, 4)
  })
  contact.colorSpace = T.NoColorSpace
  const m = dockSurface(
    new T.MeshPhongMaterial({ color: '#9b9d94', shininess: 34, specular: '#393d3a' }),
    'Quay slabs',
    `
    vec2 p=dockPoint.xz;
    vec3 fine=texture2D(aggregate,p*.52).rgb;
    float noise=texture2D(aggregate,p*.093).r-.5;
    float relief=clamp(1.+(fine.r-.50)*2.7+dot(fine.gb-.5,vec2(-.78,.51)),.55,1.50);
    vec2 slabs=p+vec2(.68,1.9);
    vec2 grid=abs(fract(slabs/vec2(4.9,6.1)+.5)-.5)*vec2(4.9,6.1);
    float expansion=1.-smoothstep(.009,.035,min(grid.x,grid.y)+noise*.03);
    float apron=smoothstep(11.8,12.,abs(p.x))*.62+smoothstep(14.4,14.6,abs(p.y))*.64;
    vec3 ground=mix(vec3(.116,.128,.133),vec3(.24,.23,.196),clamp(apron,0.,1.));
    vec2 slabID=floor(slabs/vec2(4.9,6.1));
    ground*=.96+.085*fract(sin(dot(slabID,vec2(71.3,35.7)))*1432.);
    float track=abs(length((p-vec2(-5.,5.))*vec2(.9,1.12))-9.2);
    float tire=(1.-smoothstep(.08,.26,abs(track-.68)))*smoothstep(-14.,-4.,p.x)*(1.-smoothstep(9.,14.,p.y));
    ground*=relief*(1.+noise*.9)*(1.-expansion*.45)*(1.-tire*.32);
    // Faded bay lines are part of the paving so they collect wear and shadows.
    float lane=min(abs(abs(p.x)-15.5),abs(abs(p.y)-15.05));
    float hatch=(1.-smoothstep(.07,.14,abs(fract((p.x+p.y)*.58)-.5)))*step(16.0,abs(p.y))*step(abs(p.y),16.8)*step(abs(p.x),11.3);
    float paint=max(1.-smoothstep(.037,.078,lane),hatch);
    ground=mix(ground,vec3(.56,.40,.164),paint*clamp((fine.r-.35)*4.+noise,.1,.90));
    float poolDistance=min(length((p-vec2(-16.2,2.2))*vec2(1.6,.44)),length((p-vec2(12.6,-13.4))*vec2(.78,1.64)));
    float pool=1.-smoothstep(1.53,1.63,poolDistance+noise*2.7+(fine.r-.5)*.25);
    vec3 refl=reflect(normalize(dockPoint-cameraPosition),vec3(0.,1.,0.));
    vec3 sky=mix(vec3(.21,.24,.22),vec3(.43,.50,.52),smoothstep(.02,.48,refl.y));
    ground=mix(ground,ground*.37+sky*pow(1.-max(dot(normalize(cameraPosition-dockPoint),vec3(0.,1.,0.)),0.),2.)*.62,pool*.86);
    float ao=texture2D(contactMap,vec2(.5+p.x/64.,.5-p.y/64.)).r;
    diffuseColor.rgb=ground*mix(.65,1.,ao);
  `
  )
  const compile = m.onBeforeCompile
  m.onBeforeCompile = (shader) => {
    compile(shader)
    shader.uniforms.contactMap = { value: contact }
    shader.fragmentShader = 'uniform sampler2D contactMap;\n' + shader.fragmentShader
  }
  return m
}
