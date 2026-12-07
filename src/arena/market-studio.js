import * as T from 'three'
import { guns } from '../../shared/arena.js'
import { KNIVES, knifeById, knifeRarity, sanitizeKnife } from '../../shared/knives.js'
import { weapon } from './weapon-models.js'
import { knifeModel, knifeStudioFraming } from './knife-models.js'
import { applyRankFinish, weaponFinishes } from './weapon-finishes.js'

const STUDIO_VERT =
  'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'
const STUDIO_FRAG = `
varying vec2 vUv;
uniform sampler2D image;
vec3 acesFilm(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}
void main() {
  vec4 raw = texture2D(image, vUv);
  vec3 c = max(raw.rgb, vec3(0.0));
  c = acesFilm(c * 1.06);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}
`

const CLASS_GLOW = {
  SMG: '#4ee2cc',
  'Main rifle': '#ffb464',
  'Semi-auto': '#7ecbff',
  Sniper: '#ff6f61',
  Sidearm: '#d2dcc8'
}

// Reuses ArenaView's single WebGL2 renderer to render crisp 4x MSAA 3D weapon thumbnails
// and a live 60fps interactive turntable inspector with zero second WebGL context or readPixels stalls.
export class MarketStudio {
  constructor(gl) {
    this.gl = gl
    const maxSamples = gl.capabilities.maxSamples || 0
    const rtOpts = {
      type: gl.extensions.has('EXT_color_buffer_float') ? T.HalfFloatType : T.UnsignedByteType,
      minFilter: T.LinearFilter,
      magFilter: T.LinearFilter,
      samples: Math.min(4, maxSamples)
    }
    this.thumbW = 320
    this.thumbH = 120
    this.stageW = 560
    this.stageH = 260
    this.thumbTarget = new T.WebGLRenderTarget(this.thumbW, this.thumbH, rtOpts)
    this.stageTarget = new T.WebGLRenderTarget(this.stageW, this.stageH, rtOpts)

    this.copyScene = new T.Scene()
    this.copyCam = new T.Camera()
    this.copyMat = new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: { image: { value: null } },
      vertexShader: STUDIO_VERT,
      fragmentShader: STUDIO_FRAG
    })
    const quad = new T.Mesh(new T.PlaneGeometry(2, 2), this.copyMat)
    quad.frustumCulled = false
    this.copyScene.add(quad)

    this.scene = new T.Scene()
    this.cam = new T.PerspectiveCamera(27, this.stageW / this.stageH, 0.05, 12)
    this.cam.position.set(1.58, 0.14, 0)
    this.cam.lookAt(0, -0.01, 0)

    // Illuminated tactical armory bay lighting (rim dynamically shifts to match selected weapon class/rarity!)
    this.scene.add(new T.HemisphereLight('#d6ebfa', '#202d34', 1.28))
    const key = new T.DirectionalLight('#ffebd0', 3.0)
    key.position.set(3.2, 2.9, 2.2)
    this.scene.add(key)
    this.rimLight = new T.DirectionalLight('#7be2f6', 2.35)
    this.rimLight.position.set(-2.6, 1.9, -2.5)
    this.scene.add(this.rimLight)
    const fill = new T.DirectionalLight('#d79d65', 0.95)
    fill.position.set(1.4, -1.8, -1.6)
    this.scene.add(fill)

    // Subtle studio plinth ring beneath the weapon on the live turntable
    this.plinth = new T.Group()
    this.plinth.position.set(0, -0.22, 0)
    const outerRing = new T.Mesh(
      new T.RingGeometry(0.42, 0.438, 64),
      new T.MeshBasicMaterial({
        color: '#ffb464',
        transparent: true,
        opacity: 0.42,
        side: T.DoubleSide
      })
    )
    outerRing.rotation.x = -Math.PI / 2
    this.plinth.add(outerRing)
    this.ringMat = outerRing.material

    const innerDisc = new T.Mesh(
      new T.CircleGeometry(0.415, 48),
      new T.MeshBasicMaterial({
        color: '#0e161d',
        transparent: true,
        opacity: 0.48,
        side: T.DoubleSide
      })
    )
    innerDisc.rotation.x = -Math.PI / 2
    innerDisc.position.y = -0.002
    this.plinth.add(innerDisc)

    const tickRing = new T.Mesh(
      new T.RingGeometry(0.28, 0.286, 48),
      new T.MeshBasicMaterial({
        color: '#7ed8e8',
        transparent: true,
        opacity: 0.22,
        side: T.DoubleSide
      })
    )
    tickRing.rotation.x = -Math.PI / 2
    tickRing.position.y = 0.001
    this.plinth.add(tickRing)
    this.tickMat = tickRing.material
    this.scene.add(this.plinth)

    this.stageTilt = new T.Group()
    this.turntable = new T.Group()
    this.stageTilt.add(this.turntable)
    this.scene.add(this.stageTilt)

    this.models = new Map()
    this.knifeModels = new Map()
    this.thumbCache = new Map()
    this.knifeThumbCache = null
    this.activeGun = -1
    this.activeKnife = null
    this.swapEase = 1
    this.dragYaw = 0
    this.dragPitch = 0
    this.dragging = false
    this.savedClearColor = new T.Color()
    this.savedViewport = new T.Vector4()
    this.savedScissor = new T.Vector4()
  }

  ensureModel(index) {
    if (this.models.has(index)) return this.models.get(index)
    weaponFinishes()
    const pivot = new T.Group()
    const raw = weapon(pivot, index, false)
    raw.updateMatrixWorld(true)
    const box = new T.Box3().setFromObject(raw)
    const center = box.getCenter(new T.Vector3())
    const size = box.getSize(new T.Vector3())
    raw.position.sub(center)
    // Preserve mild real-world silhouette hierarchy (sidearm compact, sniper imposing) while framing cleanly
    const targetLen = index === 1 ? 0.62 : guns[index]?.family === 'SMG' ? 0.84 : guns[index]?.family === 'Sniper' ? 1.06 : 0.94
    const maxLen = Math.max(0.2, size.z)
    const maxH = Math.max(0.1, size.y)
    const scale = Math.min(targetLen / maxLen, 0.34 / maxH)
    pivot.scale.setScalar(scale)
    pivot.visible = false
    this.turntable.add(pivot)
    this.models.set(index, pivot)
    return pivot
  }

  ensureKnifeModel(rawId) {
    const id = sanitizeKnife(rawId)
    if (this.knifeModels.has(id)) return this.knifeModels.get(id)
    weaponFinishes()
    const pivot = new T.Group()
    const raw = knifeModel(pivot, id, false)
    raw.updateMatrixWorld(true)
    const box = new T.Box3().setFromObject(raw)
    const center = box.getCenter(new T.Vector3())
    const size = box.getSize(new T.Vector3())
    raw.position.sub(center)
    const frame = knifeStudioFraming(id)
    const maxLen = Math.max(0.12, size.z)
    const maxH = Math.max(0.05, size.y)
    const scale = Math.min(frame.targetLen / maxLen, 0.32 / maxH)
    pivot.scale.setScalar(scale)
    pivot.visible = false
    this.turntable.add(pivot)
    this.knifeModels.set(id, pivot)
    return pivot
  }

  showOnly(index) {
    const model = this.ensureModel(index)
    for (const [id, m] of this.models) m.visible = id === index
    for (const m of this.knifeModels.values()) m.visible = false
    return model
  }

  showOnlyKnife(rawId) {
    const id = sanitizeKnife(rawId)
    const model = this.ensureKnifeModel(id)
    for (const m of this.models.values()) m.visible = false
    for (const [kid, m] of this.knifeModels) m.visible = kid === id
    return model
  }

  // GPU-to-GPU blit from our 4x MSAA studio render target into a 2D destination canvas
  blitToCanvas(target, dstCanvas, bgHex, drawBackdrop = null) {
    const gl = this.gl
    const dom = gl.domElement
    if (!dstCanvas || dom.width < 4 || dom.height < 4) return
    const bw = Math.min(target.width, dom.width)
    const bh = Math.min(target.height, dom.height)

    // Save main renderer state cleanly
    gl.getClearColor(this.savedClearColor)
    const savedAlpha = gl.getClearAlpha()
    const savedAutoClear = gl.autoClear
    const savedScissorTest = gl.getScissorTest()
    gl.getViewport(this.savedViewport)
    gl.getScissor(this.savedScissor)

    gl.autoClear = false
    gl.setRenderTarget(target)
    gl.setScissorTest(false)
    gl.setClearColor(bgHex, 1)
    gl.clear(true, true, true)
    gl.render(this.scene, this.cam)

    // Copy tone-mapped MSAA result to top-left rect of gl.domElement (WebGL y=0 is bottom!)
    const pr = gl.getPixelRatio()
    const cssW = bw / pr
    const cssH = bh / pr
    const cssCanvasH = dom.height / pr
    this.copyMat.uniforms.image.value = target.texture
    gl.setRenderTarget(null)
    gl.setScissorTest(true)
    gl.setViewport(0, cssCanvasH - cssH, cssW, cssH)
    gl.setScissor(0, cssCanvasH - cssH, cssW, cssH)
    gl.render(this.copyScene, this.copyCam)

    // Synchronously copy from WebGL backbuffer to 2D canvas before the main scene overwrites it
    const ctx = dstCanvas.getContext('2d')
    if (ctx) {
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      ctx.clearRect(0, 0, dstCanvas.width, dstCanvas.height)
      ctx.drawImage(dom, 0, 0, bw, bh, 0, 0, dstCanvas.width, dstCanvas.height)
      if (drawBackdrop) drawBackdrop(ctx, dstCanvas.width, dstCanvas.height)
    }

    // Restore main renderer state
    gl.setScissorTest(savedScissorTest)
    gl.setViewport(this.savedViewport)
    gl.setScissor(this.savedScissor)
    gl.setClearColor(this.savedClearColor, savedAlpha)
    gl.autoClear = savedAutoClear
  }

  ensureThumbnails(finishId, activeFinishId) {
    const key = finishId || 'steel'
    if (this.thumbCache.has(key)) return this.thumbCache.get(key)
    const prevFinish = activeFinishId || 'steel'
    applyRankFinish(key)
    this.plinth.visible = false
    this.cam.aspect = this.thumbW / this.thumbH
    this.cam.fov = 23
    this.cam.position.set(1.42, 0.08, 0)
    this.cam.lookAt(0, -0.01, 0)
    this.cam.updateProjectionMatrix()

    const thumbs = new Map()
    for (let i = 0; i < guns.length; i++) {
      if (guns[i]?.melee) continue
      const glow = CLASS_GLOW[guns[i]?.family] || '#7be2f6'
      this.rimLight.color.set(glow)
      const m = this.showOnly(i)
      m.position.set(0, 0, 0)
      this.stageTilt.rotation.set(0.045, 0, -0.09)
      this.stageTilt.position.set(0, 0, 0)
      this.stageTilt.scale.setScalar(1)
      this.turntable.rotation.set(0, -0.16, 0)
      const c = document.createElement('canvas')
      c.width = this.thumbW
      c.height = this.thumbH
      this.blitToCanvas(this.thumbTarget, c, '#0a0f14')
      thumbs.set(i, c)
    }

    applyRankFinish(prevFinish)
    this.thumbCache.set(key, thumbs)
    return thumbs
  }

  ensureKnifeThumbnails() {
    if (this.knifeThumbCache) return this.knifeThumbCache
    this.plinth.visible = false
    this.cam.aspect = this.thumbW / this.thumbH
    this.cam.fov = 22
    this.cam.position.set(1.32, 0.08, 0)
    this.cam.lookAt(0, -0.01, 0)
    this.cam.updateProjectionMatrix()

    const thumbs = new Map()
    for (const k of KNIVES) {
      this.rimLight.color.set(k.accent || '#7cead6')
      const m = this.showOnlyKnife(k.id)
      const frame = knifeStudioFraming(k.id)
      m.position.set(0, 0, 0)
      this.stageTilt.rotation.set(0.06, 0, frame.tiltZ)
      this.stageTilt.position.set(0, 0, 0)
      this.stageTilt.scale.setScalar(1)
      this.turntable.rotation.set(0, frame.yawOff, 0)
      const c = document.createElement('canvas')
      c.width = this.thumbW
      c.height = this.thumbH
      this.blitToCanvas(this.thumbTarget, c, '#0a0f14')
      thumbs.set(k.id, c)
    }
    this.knifeThumbCache = thumbs
    return thumbs
  }

  paintThumbnails(container, finishId, activeFinishId) {
    if (!container) return
    const thumbs = this.ensureThumbnails(finishId, activeFinishId)
    for (const canvas of container.querySelectorAll('canvas[data-gun-thumb]')) {
      const idx = Number(canvas.dataset.gunThumb)
      const src = thumbs.get(idx)
      if (!src) continue
      const ctx = canvas.getContext('2d')
      if (!ctx) continue
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(src, 0, 0, canvas.width, canvas.height)
    }
    this.paintKnifeThumbnails(container)
  }

  paintKnifeThumbnails(container) {
    if (!container) return
    const knifeCanvases = container.querySelectorAll('canvas[data-knife-thumb]')
    if (!knifeCanvases.length) return
    const thumbs = this.ensureKnifeThumbnails()
    for (const canvas of knifeCanvases) {
      const id = sanitizeKnife(canvas.dataset.knifeThumb)
      const src = thumbs.get(id)
      if (!src) continue
      const ctx = canvas.getContext('2d')
      if (!ctx) continue
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(src, 0, 0, canvas.width, canvas.height)
    }
  }

  nudgeDrag(dx, dy) {
    this.dragYaw += dx * 0.011
    this.dragPitch = Math.max(-0.55, Math.min(0.55, this.dragPitch + dy * 0.008))
  }

  setDragging(active) {
    this.dragging = !!active
  }

  resetDrag() {
    this.dragYaw = 0
    this.dragPitch = 0
    this.dragging = false
  }

  renderStage(dstCanvas, gunIndex, previewFinishId, activeFinishId, time, dt) {
    if (!dstCanvas || gunIndex == null || gunIndex < 0 || gunIndex >= guns.length || guns[gunIndex]?.melee)
      return
    if (gunIndex !== this.activeGun || this.activeKnife !== null) {
      this.activeGun = gunIndex
      this.activeKnife = null
      this.swapEase = 0
      this.dragYaw *= 0.25
      this.dragPitch *= 0.25
    }
    this.swapEase = Math.min(1, this.swapEase + Math.max(0.01, dt || 0.016) * 5.2)
    const ease = 1 - Math.pow(1 - this.swapEase, 3)

    if (!this.dragging) {
      const relax = 1 - Math.exp(-(dt || 0.016) * 2.4)
      this.dragPitch += (0 - this.dragPitch) * relax
    }

    const fin = previewFinishId || activeFinishId || 'steel'
    applyRankFinish(fin)

    const g = guns[gunIndex]
    const glow =
      g?.access === 'admin'
        ? '#ffe066'
        : g?.access === 'premium'
          ? '#f3a6ff'
          : CLASS_GLOW[g?.family] || '#ffb464'
    this.ringMat.color.set(glow)
    this.tickMat.color.set(glow)
    this.rimLight.color.set(glow)
    this.plinth.visible = true
    this.plinth.rotation.y = time * 0.3

    this.showOnly(gunIndex)
    this.cam.aspect = this.stageW / this.stageH
    this.cam.fov = 26
    this.cam.position.set(1.54, 0.17, 0)
    this.cam.lookAt(0, -0.025, 0)
    this.cam.updateProjectionMatrix()

    const autoYaw = this.dragging ? 0 : Math.sin(time * 0.62) * 0.38 - 0.16
    const autoTilt = this.dragging ? 0 : Math.sin(time * 0.44) * 0.05 - 0.12
    this.stageTilt.rotation.set(0.05, 0, autoTilt - this.dragPitch)
    this.stageTilt.position.set(0, Math.sin(time * 1.45) * 0.012 + (1 - ease) * -0.032, 0)
    this.stageTilt.scale.setScalar(0.86 + 0.14 * ease)
    this.turntable.rotation.set(0, autoYaw + this.dragYaw + (1 - ease) * 0.54, 0)

    this.blitToCanvas(this.stageTarget, dstCanvas, '#090e13', (ctx, w, h) => {
      // Subtle class-reactive studio key wash + clean vignette matching matte stage
      ctx.save()
      ctx.globalCompositeOperation = 'screen'
      const spot = ctx.createRadialGradient(w * 0.5, h * 0.52, h * 0.04, w * 0.5, h * 0.52, w * 0.46)
      spot.addColorStop(0, glow + '1a')
      spot.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = spot
      ctx.fillRect(0, 0, w, h)
      ctx.restore()
      const vig = ctx.createRadialGradient(w * 0.5, h * 0.46, h * 0.24, w * 0.5, h * 0.5, w * 0.65)
      vig.addColorStop(0, 'rgba(0,0,0,0)')
      vig.addColorStop(1, 'rgba(5,9,13,0.52)')
      ctx.fillStyle = vig
      ctx.fillRect(0, 0, w, h)
    })

    // Always restore player's real equipped finish before main first-person render
    applyRankFinish(activeFinishId || 'steel')
  }

  renderKnifeStage(dstCanvas, rawKnifeId, time, dt) {
    if (!dstCanvas) return
    const id = sanitizeKnife(rawKnifeId)
    if (id !== this.activeKnife) {
      this.activeKnife = id
      this.activeGun = -1
      this.swapEase = 0
      this.dragYaw *= 0.25
      this.dragPitch *= 0.25
    }
    this.swapEase = Math.min(1, this.swapEase + Math.max(0.01, dt || 0.016) * 5.2)
    const ease = 1 - Math.pow(1 - this.swapEase, 3)

    if (!this.dragging) {
      const relax = 1 - Math.exp(-(dt || 0.016) * 2.4)
      this.dragPitch += (0 - this.dragPitch) * relax
    }

    const info = knifeById(id)
    const rarity = knifeRarity(info)
    const frame = knifeStudioFraming(id)
    const accent = info.accent || rarity.glow || '#ffb464'
    this.ringMat.color.set(accent)
    this.tickMat.color.set(accent)
    this.rimLight.color.set(accent)
    this.plinth.visible = true
    this.plinth.rotation.y = time * 0.38

    const model = this.showOnlyKnife(id)
    // Gentle signature butterfly channel breathing on Balisong turntable!
    const safeH = model.getObjectByName('SafeHandle')
    const biteH = model.getObjectByName('BiteHandle')
    if (safeH && biteH) {
      const fan = Math.max(0, Math.sin(time * 1.15)) * 0.16
      safeH.rotation.x = 0.015 + fan
      biteH.rotation.x = -0.015 - fan
    }
    const voidCore = model.getObjectByName('VoidCore')
    if (voidCore) {
      voidCore.rotation.z = time * 1.85
      voidCore.rotation.x = Math.sin(time * 2.1) * 0.25
    }

    this.cam.aspect = this.stageW / this.stageH
    this.cam.fov = 25
    this.cam.position.set(1.38, 0.15, 0)
    this.cam.lookAt(0, -0.015, 0)
    this.cam.updateProjectionMatrix()

    const autoYaw = this.dragging ? 0 : Math.sin(time * 0.72) * 0.56 + frame.yawOff
    const autoTilt = this.dragging ? 0 : Math.sin(time * 0.52) * 0.07 + frame.tiltZ
    this.stageTilt.rotation.set(0.08, 0, autoTilt - this.dragPitch)
    this.stageTilt.position.set(0, Math.sin(time * 1.65) * 0.014 + (1 - ease) * -0.03, 0)
    this.stageTilt.scale.setScalar(0.88 + 0.12 * ease)
    this.turntable.rotation.set(0, autoYaw + this.dragYaw + (1 - ease) * 0.65, 0)

    this.blitToCanvas(this.stageTarget, dstCanvas, '#090e13', (ctx, w, h) => {
      ctx.save()
      ctx.globalCompositeOperation = 'screen'
      const spot = ctx.createRadialGradient(w * 0.5, h * 0.5, h * 0.04, w * 0.5, h * 0.5, w * 0.48)
      spot.addColorStop(0, accent + '1e')
      spot.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = spot
      ctx.fillRect(0, 0, w, h)
      ctx.restore()
      const vig = ctx.createRadialGradient(w * 0.5, h * 0.46, h * 0.22, w * 0.5, h * 0.5, w * 0.66)
      vig.addColorStop(0, 'rgba(0,0,0,0)')
      vig.addColorStop(1, 'rgba(5,9,13,0.54)')
      ctx.fillStyle = vig
      ctx.fillRect(0, 0, w, h)
    })
  }
}
