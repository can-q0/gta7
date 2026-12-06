import * as T from 'three'

const vertex = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}'
export class Display {
  constructor(canvas) {
    const gl = (this.renderer = new T.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
    }))
    gl.outputColorSpace = T.SRGBColorSpace
    gl.shadowMap.enabled = true
    gl.shadowMap.type = T.PCFSoftShadowMap
    const maxSamples = gl.capabilities.maxSamples || 0
    const options = {
      type: gl.extensions.has('EXT_color_buffer_float') ? T.HalfFloatType : T.UnsignedByteType,
      minFilter: T.LinearFilter,
      magFilter: T.LinearFilter,
    }
    this.frame = new T.WebGLRenderTarget(1, 1, { ...options, samples: Math.min(2, maxSamples) })
    this.glowA = new T.WebGLRenderTarget(1, 1, { ...options, depthBuffer: false })
    this.glowB = new T.WebGLRenderTarget(1, 1, { ...options, depthBuffer: false })
    this.glowC = new T.WebGLRenderTarget(1, 1, { ...options, depthBuffer: false })
    this.glowD = new T.WebGLRenderTarget(1, 1, { ...options, depthBuffer: false })
    this.screen = new T.Scene()
    this.eye = new T.Camera()
    this.blur = new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        image: { value: null },
        direction: { value: new T.Vector2() },
        extract: { value: 1 },
      },
      vertexShader: vertex,
      fragmentShader: `varying vec2 vUv;uniform sampler2D image;uniform vec2 direction;uniform float extract;
      vec3 tap(vec2 uv){vec3 c=texture2D(image,uv).rgb;float v=max(c.r,max(c.b,c.g));if(!(v>=0.&&v<65000.))return vec3(0.);c=min(c,vec3(24.));
        if(extract>.5){float l=dot(c,vec3(.2126,.7152,.0722));return c*smoothstep(.60,1.72,v)/(1.+l*.25);}return c;}
      void main(){vec3 c=tap(vUv)*.227027;c+=(tap(vUv+direction*1.384615)+tap(vUv-direction*1.384615))*.316216;c+=(tap(vUv+direction*3.230769)+tap(vUv-direction*3.230769))*.070270;gl_FragColor=vec4(c,1.);}`,
    })
    this.finish = new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        image: { value: this.frame.texture },
        glow: { value: this.glowB.texture },
        glowWide: { value: this.glowD.texture },
        uTexel: { value: new T.Vector2(1 / 1280, 1 / 720) },
      },
      vertexShader: vertex,
      fragmentShader: `varying vec2 vUv;uniform sampler2D image;uniform sampler2D glow;uniform sampler2D glowWide;uniform vec2 uTexel;
      vec3 safeRgb(vec3 c){float v=max(c.r,max(c.g,c.b));return (v>=0.&&v<65000.)?min(c,vec3(28.)):vec3(.01,.006,.014);}
      float lumaOf(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
      vec3 acesFilm(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
      float ignDither(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))))-.5;}
      void main(){
        vec3 base=safeRgb(texture2D(image,vUv).rgb);
        // Zero-extra-pass edge-aware CAS luminance sharpening
        float cL=lumaOf(base);
        float nL=lumaOf(safeRgb(texture2D(image,vUv+vec2(0.,uTexel.y)).rgb));
        float sL=lumaOf(safeRgb(texture2D(image,vUv-vec2(0.,uTexel.y)).rgb));
        float eL=lumaOf(safeRgb(texture2D(image,vUv+vec2(uTexel.x,0.)).rgb));
        float wL=lumaOf(safeRgb(texture2D(image,vUv-vec2(uTexel.x,0.)).rgb));
        float mC=cL/(1.+cL),mN=nL/(1.+nL),mS=sL/(1.+sL),mE=eL/(1.+eL),mW=wL/(1.+wL);
        float mnL=min(mC,min(min(mN,mS),min(mE,mW))),mxL=max(mC,max(max(mN,mS),max(mE,mW)));
        float amp=clamp(min(mnL,1.-mxL)/max(mxL,1e-4),0.,1.);
        float dL=clamp((mC-.25*(mN+mS+mE+mW))*sqrt(amp)*.52,(mnL-mC)*.6,(mxL-mC)*.6);
        base*=clamp(1.+dL/max(mC,.04),.76,1.32);
        vec3 c=base+safeRgb(texture2D(glow,vUv).rgb)*.22+safeRgb(texture2D(glowWide,vUv).rgb)*.16;
        c=acesFilm(max(c,vec3(0.))*1.12);
        float l=lumaOf(c);c=mix(vec3(l),c,1.06);
        float edge=dot(vUv-.5,vUv-.5);c*=1.02-.30*edge;
        c=clamp(c+ignDither(gl_FragCoord.xy)/255.,0.,1.);
        gl_FragColor=vec4(c,1.);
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
      ratio = Math.min(devicePixelRatio || 1, 1.5, 1800 / Math.max(1, w)) * this.scale
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(w, h, false)
    const rw = Math.max(1, Math.round(w * ratio)),
      rh = Math.max(1, Math.round(h * ratio))
    this.frame.setSize(rw, rh)
    this.finish.uniforms.uTexel.value.set(1 / rw, 1 / rh)
    const bw = Math.max(1, Math.floor(rw / 4)),
      bh = Math.max(1, Math.floor(rh / 4))
    this.glowA.setSize(bw, bh)
    this.glowB.setSize(bw, bh)
    const cw = Math.max(1, Math.floor(rw / 8)),
      ch = Math.max(1, Math.floor(rh / 8))
    this.glowC.setSize(cw, ch)
    this.glowD.setSize(cw, ch)
    this.camera.aspect = w / Math.max(1, h)
    this.camera.fov = w / Math.max(1, h) < 0.85 ? 70 : 59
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
    this.blur.uniforms.image.value = this.glowB.texture
    this.blur.uniforms.direction.value.set(2.0 / this.glowC.width, 0)
    gl.setRenderTarget(this.glowC)
    gl.render(this.screen, this.eye)
    this.blur.uniforms.image.value = this.glowC.texture
    this.blur.uniforms.direction.value.set(0, 2.0 / this.glowD.height)
    gl.setRenderTarget(this.glowD)
    gl.render(this.screen, this.eye)
    this.quad.material = this.finish
    gl.setRenderTarget(null)
    gl.render(this.screen, this.eye)
  }
}
