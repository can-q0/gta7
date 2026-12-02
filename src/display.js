import * as T from 'three'

const vertex = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}'
export class Display {
  constructor(canvas) {
    const gl = (this.renderer = new T.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    }))
    gl.outputColorSpace = T.SRGBColorSpace
    gl.shadowMap.enabled = true
    gl.shadowMap.type = T.PCFSoftShadowMap
    const maxSamples = gl.capabilities.maxSamples
    const options = {
      type: gl.extensions.has('EXT_color_buffer_float') ? T.HalfFloatType : T.UnsignedByteType,
      minFilter: T.LinearFilter,
      magFilter: T.LinearFilter,
    }
    this.frame = new T.WebGLRenderTarget(1, 1, { ...options, samples: Math.min(2, maxSamples) })
    this.glowA = new T.WebGLRenderTarget(1, 1, { ...options, depthBuffer: false })
    this.glowB = new T.WebGLRenderTarget(1, 1, { ...options, depthBuffer: false })
    this.screen = new T.Scene()
    this.eye = new T.Camera()
    this.blur = new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        image: { value: null },
        direction: { value: new T.Vector2() },
        extract: { value: 1 },
      },
      vertexShader: vertex,
      fragmentShader: `varying vec2 vUv;uniform sampler2D image;uniform vec2 direction;uniform float extract;
      vec3 tap(vec2 uv){vec3 c=texture2D(image,uv).rgb;float v=max(c.r,max(c.b,c.g));if(!(v>=0.))return vec3(0.);return mix(c,c*smoothstep(.58,1.65,v),extract);}
      void main(){vec3 c=tap(vUv)*.227027;c+=(tap(vUv+direction*1.384615)+tap(vUv-direction*1.384615))*.316216;c+=(tap(vUv+direction*3.230769)+tap(vUv-direction*3.230769))*.070270;gl_FragColor=vec4(c,1.);}`,
    })
    this.finish = new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: { image: { value: this.frame.texture }, glow: { value: this.glowB.texture } },
      vertexShader: vertex,
      fragmentShader: `varying vec2 vUv;uniform sampler2D image;uniform sampler2D glow;
      void main(){vec3 c=texture2D(image,vUv).rgb+texture2D(glow,vUv).rgb*.29;if(any(isnan(c)))c=vec3(.01,.006,.014);c=1.-exp(-1.14*max(c,vec3(0.)));float edge=dot(vUv-.5,vUv-.5);c*=1.02-.35*edge;gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
      }`,
    })
    this.quad = new T.Mesh(new T.PlaneGeometry(2, 2), this.blur)
    this.quad.frustumCulled = false
    this.screen.add(this.quad)
    this.camera = new T.PerspectiveCamera(59, 1, 0.065, 180)
    this.scale = 1
    this.frameIndex = 0
    this.resize()
  }
  resize() {
    const w = this.renderer.domElement.clientWidth || innerWidth,
      h = this.renderer.domElement.clientHeight || innerHeight,
      ratio = Math.min(devicePixelRatio || 1, 1.5, 1800 / w) * this.scale
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(w, h, false)
    this.frame.setSize(Math.max(1, Math.round(w * ratio)), Math.max(1, Math.round(h * ratio)))
    const bw = Math.max(1, Math.floor((w * ratio) / 4)),
      bh = Math.max(1, Math.floor((h * ratio) / 4))
    this.glowA.setSize(bw, bh)
    this.glowB.setSize(bw, bh)
    this.camera.aspect = w / h
    this.camera.fov = w / h < 0.85 ? 70 : 59
    this.camera.updateProjectionMatrix()
  }
  draw(world) {
    const gl = this.renderer
    const frame = this.frameIndex++
    if (world.floor) world.floor.userData.reflect = frame % (this.scale < 0.75 ? 5 : 3) === 0
    gl.shadowMap.autoUpdate =
      (!!world.floor || world.sun?.intensity > 0) &&
      frame % (world.floor || this.scale >= 0.85 ? 2 : 4) === 0
    gl.setRenderTarget(this.frame)
    gl.render(world.scene, this.camera)
    this.quad.material = this.blur
    this.blur.uniforms.extract.value = 1
    this.blur.uniforms.image.value = this.frame.texture
    this.blur.uniforms.direction.value.set(1.4 / this.glowA.width, 0)
    gl.setRenderTarget(this.glowA)
    gl.render(this.screen, this.eye)
    this.blur.uniforms.extract.value = 0
    this.blur.uniforms.image.value = this.glowA.texture
    this.blur.uniforms.direction.value.set(0, 1.4 / this.glowB.height)
    gl.setRenderTarget(this.glowB)
    gl.render(this.screen, this.eye)
    this.quad.material = this.finish
    gl.setRenderTarget(null)
    gl.render(this.screen, this.eye)
  }
}
