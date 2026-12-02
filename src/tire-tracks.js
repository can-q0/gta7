import * as T from 'three'
import { clamp } from './random.js'
import { solarUniforms, solarGLSL } from './sunlight.js'

const styles = { street: 1, avenue: 1, highway: 1, turnout: 1, sand: 2, wetSand: 3 }
const width = [0.0, 0.245, 0.32, 0.285]
const stride = 9

// All four tyres share a fixed-size mesh. Each ribbon is anchored to wheel contacts
// in world space, allowing the player to park, turn around and walk back along it.
export class TireTracks {
  constructor(scene, capacity = 12288) {
    this.capacity = capacity
    this.cursor = this.count = 0
    this.wheels = Array.from({ length: 4 }, () => ({}))
    this.resetContacts()
    this.clock = { value: 0 }
    this.buffer = new T.InterleavedBuffer(new Float32Array(capacity * 4 * stride), stride)
    this.buffer.setUsage(T.DynamicDrawUsage)
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.InterleavedBufferAttribute(this.buffer, 3, 0))
    geometry.setAttribute('trackUV', new T.InterleavedBufferAttribute(this.buffer, 2, 3))
    geometry.setAttribute('ink', new T.InterleavedBufferAttribute(this.buffer, 4, 5))
    const indices = new Uint16Array(capacity * 6)
    for (let i = 0; i < capacity; i++) {
      const v = i * 4
      indices.set([v, v + 1, v + 2, v + 1, v + 3, v + 2], i * 6)
    }
    geometry.setIndex(new T.BufferAttribute(indices, 1))
    geometry.setDrawRange(0, 0)
    const material = new T.ShaderMaterial({
      uniforms: { ...solarUniforms, clock: this.clock },
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      forceSinglePass: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
      vertexShader:
        solarGLSL +
        `
        uniform float clock; attribute vec2 trackUV; attribute vec4 ink;
        varying vec2 tread; varying vec4 pigment;
        void main(){
          tread=trackUV;
          float life=ink.x<1.5?mix(75.,135.,ink.y):(ink.x<2.5?180.:54.);
          float fade=(1.-smoothstep(life*.68,life,clock-ink.z)) *
                     (1.-smoothstep(90.,155.,length(cameraPosition.xz-position.xz)));
          float lightSide=dot(vec2(cos(ink.w),sin(ink.w)),sunDirection.xz);
          pigment=vec4(ink.xy,fade,lightSide);
          gl_Position=fade>0.?projectionMatrix*viewMatrix*vec4(position,1.):vec4(2.,2.,2.,1.);
        }`,
      fragmentShader:
        solarGLSL +
        `
        varying vec2 tread; varying vec4 pigment;
        void main(){
          float x=tread.x, edge=abs(x), aa=max(fwidth(x),.02);
          float outline=1.-smoothstep(.85-aa,1.+aa,edge);
          float phase=tread.y*9.-abs(x)*.84;
          float bars=smoothstep(-.22,.46,cos(phase*6.283));
          bars=mix(bars,.5,smoothstep(.16,.69,fwidth(phase)));
          float channels=1.-smoothstep(.035,.10+aa,min(abs(edge-.33),abs(edge-.64)));
          float slip=pigment.y;
          vec3 color;
          float opacity;
          if(pigment.x<1.5){
            color=vec3(.012,.014,.019);
            float rubber=mix(.48+.43*bars-.19*channels,.9,slip);
            opacity=outline*rubber*(.23+.66*slip);
          }else{
            float wet=step(2.5,pigment.x);
            float rim=smoothstep(.55,.87,edge);
            float litRim=rim*(.58+.42*sign(x)*pigment.w)*(.45+.55*daylight);
            color=mix(mix(vec3(.17,.107,.065),vec3(.081,.059,.047),wet),
                      mix(vec3(.72,.55,.36),vec3(.49,.37,.25),wet),litRim);
            color*=.40+.60*daylight;
            opacity=outline*(.40+.22*bars+.14*channels+.17*slip+.08*wet);
          }
          gl_FragColor=vec4(color,opacity*pigment.z*smoothstep(0.,.18,tread.y));
        }`,
    })
    this.mesh = new T.Mesh(geometry, material)
    this.mesh.name = 'Tyre marks'
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 2
    scene.add(this.mesh)
  }

  resetContacts() {
    for (const wheel of this.wheels) wheel.style = 0
  }

  setTime(time) {
    if (time < this.clock.value - 0.1) {
      this.count = this.cursor = 0
      this.mesh.geometry.setDrawRange(0, 0)
      this.resetContacts()
    }
    this.clock.value = time
  }

  contact(index, x, z, surface, height, slip, time) {
    const style = styles[surface] || 0,
      w = this.wheels[index]
    const dx = x - w.x,
      dz = z - w.z,
      distance = Math.hypot(dx, dz)
    if (!style || w.style !== style || distance > 5) {
      Object.assign(w, { x, z, y: height, style, joined: false, length: 0 })
      return
    }
    if (distance < 0.34) return
    const nx = dz / distance,
      nz = -dx / distance,
      radius = width[style] * 0.5
    // Restart the join when reversing so its left and right edges do not cross.
    const join = w.joined && nx * w.nx + nz * w.nz > 0.2
    const px = join ? w.nx : nx,
      pz = join ? w.nz : nz
    const start = this.cursor * 4 * stride,
      data = this.buffer.array
    const bearing = Math.atan2(nz, nx),
      strength = clamp(slip, 0, 1)
    for (let i = 0; i < 4; i++) {
      const end = i >= 2,
        side = i % 2 ? 1 : -1,
        offset = start + i * stride
      data[offset] = (end ? x : w.x) + side * radius * (end ? nx : px)
      data[offset + 1] = (end ? height : w.y) + 0.003
      data[offset + 2] = (end ? z : w.z) + side * radius * (end ? nz : pz)
      data[offset + 3] = side
      data[offset + 4] = end ? w.length + distance : w.length
      data[offset + 5] = style
      data[offset + 6] = strength
      data[offset + 7] = time
      data[offset + 8] = bearing
    }
    this.buffer.addUpdateRange(start, 4 * stride)
    this.buffer.needsUpdate = true
    this.cursor = (this.cursor + 1) % this.capacity
    this.count = Math.min(this.count + 1, this.capacity)
    this.mesh.geometry.setDrawRange(0, this.count * 6)
    Object.assign(w, { x, z, y: height, nx, nz, joined: true, length: w.length + distance })
  }
}
