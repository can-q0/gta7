// High-feel first-person knife animation & spring-physics motion engine.
// Pure math (zero DOM / WebGL dependency) so every curve, combo, draw flourish,
// inspect trick, and spring response is deterministic and unit-testable.

const PI = Math.PI
const TAU = PI * 2

export const KNIFE_DRAW_DUR = 0.56
export const KNIFE_INSPECT_DUR = 2.35
export const KNIFE_SLASH_DUR = 0.36
export const KNIFE_HEAVY_DUR = 0.56

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v
}

function lerp(a, b, t) {
  return a + (b - a) * t
}

function easeOutCubic(t) {
  const x = 1 - clamp(t, 0, 1)
  return 1 - x * x * x
}

function easeOutQuart(t) {
  const x = 1 - clamp(t, 0, 1)
  return 1 - x * x * x * x
}

function easeInQuad(t) {
  const x = clamp(t, 0, 1)
  return x * x
}

function easeInOutCubic(t) {
  const x = clamp(t, 0, 1)
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2
}

function easeOutBack(t, overshoot = 1.45) {
  const x = clamp(t, 0, 1) - 1
  return 1 + (overshoot + 1) * x * x * x + overshoot * x * x
}

// Smooth S-curve finger-ring spin with a crisp tactile catch overshoot right as the fingers close
function easeSpinCatch(t, overshoot = 0.085) {
  const x = clamp(t, 0, 1)
  if (x < 0.78) {
    return easeInOutCubic(x / 0.78) * (1 + overshoot)
  }
  const c = (x - 0.78) / 0.22
  return 1 + overshoot * (1 - easeInOutCubic(c))
}

function bell(t, peak = 0.5) {
  const x = clamp(t, 0, 1)
  if (x <= peak) return easeOutCubic(x / Math.max(0.001, peak))
  return 1 - easeInOutCubic((x - peak) / Math.max(0.001, 1 - peak))
}

export function createKnifeMotionState() {
  return {
    // Second-order wrist aim-lag spring
    lagX: 0,
    lagY: 0,
    lagVx: 0,
    lagVy: 0,
    // Strafe bank & forward sprint lean
    strafeRoll: 0,
    fwdLean: 0,
    crouchBlend: 0,
    sprintFov: 0,
    // Landing impact dip spring
    landY: 0,
    landVy: 0,
    wasAirborne: false,
    lastVy: 0,
    // Attack & hit-confirm state
    comboStep: 0,
    lastSwingAt: -9,
    hitRecoil: 0,
    hitHeavy: false,
    // Smoothed camera melee punch
    camPitch: 0,
    camRoll: 0
  }
}

export function resetKnifeMotionState(st) {
  st.lagX = 0
  st.lagY = 0
  st.lagVx = 0
  st.lagVy = 0
  st.strafeRoll = 0
  st.fwdLean = 0
  st.crouchBlend = 0
  st.sprintFov = 0
  st.landY = 0
  st.landVy = 0
  st.wasAirborne = false
  st.lastVy = 0
  st.hitRecoil = 0
  st.camPitch = 0
  st.camRoll = 0
}

export function registerKnifeHitImpact(st, heavy = false) {
  st.hitRecoil = heavy ? 1.0 : 0.65
  st.hitHeavy = !!heavy
}

export function nextKnifeComboStep(st, nowSec) {
  // Chain 3 distinct quick-slash angles within 0.95s; reset to forehand after pause
  if (nowSec - st.lastSwingAt < 0.95) {
    st.comboStep = (st.comboStep + 1) % 3
  } else {
    st.comboStep = 0
  }
  st.lastSwingAt = nowSec
  return st.comboStep
}

// Integrate second-order springs for wrist inertia, strafe banking, crouch tuck & landing impact.
export function stepKnifeSprings(st, input) {
  const dt = clamp(input.dt || 0.016, 0.001, 0.05)
  const dYaw = clamp(input.dYaw || 0, -0.35, 0.35)
  const dPitch = clamp(input.dPitch || 0, -0.35, 0.35)

  // 1. Wrist inertia spring (gives mouse flicks real blade weight + micro-overshoot)
  const targetLagX = clamp(dYaw * 0.58, -0.14, 0.14)
  const targetLagY = clamp(dPitch * 0.46, -0.11, 0.11)
  const kLag = 175
  const cLag = 22
  st.lagVx += ((targetLagX - st.lagX) * kLag - st.lagVx * cLag) * dt
  st.lagVy += ((targetLagY - st.lagY) * kLag - st.lagVy * cLag) * dt
  st.lagX = clamp(st.lagX + st.lagVx * dt, -0.11, 0.11)
  st.lagY = clamp(st.lagY + st.lagVy * dt, -0.09, 0.09)

  // 2. Strafe bank & forward sprint cadence from local velocity projected onto camera yaw
  const yaw = input.yaw || 0
  const vx = input.vx || 0
  const vz = input.vz || 0
  const fx = -Math.sin(yaw)
  const fz = -Math.cos(yaw)
  const rx = Math.cos(yaw)
  const rz = -Math.sin(yaw)
  const vFwd = clamp((vx * fx + vz * fz) / 7.2, -1, 1)
  const vSide = clamp((vx * rx + vz * rz) / 6.2, -1, 1)
  const smoothMove = 1 - Math.exp(-dt * 12)
  st.strafeRoll += (vSide - st.strafeRoll) * smoothMove
  st.fwdLean += (vFwd - st.fwdLean) * smoothMove

  // 3. Crouch stealth tuck
  const wantCrouch = input.crouch ? 1 : 0
  st.crouchBlend += (wantCrouch - st.crouchBlend) * (1 - Math.exp(-dt * 14))

  // 4. Sprint FOV rush while running forward/diagonally with knife out
  const speedMag = Math.min(1, Math.hypot(vx, vz) / 6.6)
  const wantFov =
    input.holdingKnife && !input.crouch && !input.airborne && speedMag > 0.25
      ? (speedMag - 0.25) / 0.75 * 3.2
      : 0
  st.sprintFov += (wantFov - st.sprintFov) * (1 - Math.exp(-dt * 7.5))

  // 5. Landing compression spring when feet touch down after a jump/drop
  const airborne = !!input.airborne
  const vy = input.vy || 0
  if (st.wasAirborne && !airborne) {
    const impact = clamp(Math.abs(st.lastVy) / 6.5, 0.22, 1.0)
    st.landVy -= impact * 0.56
  }
  st.wasAirborne = airborne
  st.lastVy = vy
  const kLand = 230
  const cLand = 20
  st.landVy += (-st.landY * kLand - st.landVy * cLand) * dt
  st.landY = clamp(st.landY + st.landVy * dt, -0.095, 0.045)

  // 6. Hit-confirm physical recoil shudder decay
  st.hitRecoil *= Math.exp(-dt * 18)
  if (st.hitRecoil < 0.002) st.hitRecoil = 0
}

// Choreographed per-knife Draw / Unsheathe Flourish (0..1)
export function evalKnifeDraw(uRaw, inspectStyle) {
  const u = clamp(uRaw, 0, 1)
  const rise = easeOutCubic(Math.min(1, u / 0.68))
  const inv = 1 - rise
  const settle = u > 0.58 ? Math.sin(((u - 0.58) / 0.42) * PI) * 0.012 : 0

  let px = inv * 0.08
  let py = -inv * 0.27 - settle
  let pz = inv * 0.13
  let rx = -inv * 0.58
  let ry = -inv * 0.34
  let rz = -inv * 0.44
  let bRx = 0,
    bRy = 0,
    bRz = 0
  let sFan = 0.015,
    bFan = -0.015
  let lOx = -inv * 0.06,
    lOy = -inv * 0.09,
    lOz = inv * 0.05
  let fingerOpen = 0,
    thumbLift = 0
  let coreBoost = 1

  if (inspectStyle === 'karambit') {
    // Iconic Karambit unsheathe: rises with open lower fingers -> blazing 360° reverse spin strictly
    // around the index finger inside the ring -> fingers & thumb clamp shut with a crisp tactile catch kick!
    const spinT = easeSpinCatch(clamp((u - 0.06) / 0.8, 0, 1), 0.09)
    bRx += -(1 - spinT) * TAU
    fingerOpen = bell(clamp((u - 0.01) / 0.78, 0, 1), 0.34)
    thumbLift = bell(clamp((u - 0.01) / 0.8, 0, 1), 0.36)
    const catchKick = Math.sin(clamp((u - 0.76) / 0.2, 0, 1) * PI)
    px -= Math.sin(u * PI) * 0.058
    py += Math.sin(u * PI) * 0.024 - catchKick * 0.012
    rx += catchKick * 0.11
    ry += Math.sin(u * PI) * 0.34
    rz += Math.sin(u * PI) * 0.16
  } else if (inspectStyle === 'butterfly') {
    // Authentic 3-beat Balisong Bali-Flip: throw open -> blade roll -> whip-snap shut!
    if (u < 0.38) {
      const a = easeOutCubic(u / 0.38)
      sFan = 0.015 + a * 1.62
      bFan = -0.015 - a * 1.42
      bRy += a * 0.85
      rz += a * 0.28
    } else if (u < 0.72) {
      const b = easeInOutCubic((u - 0.38) / 0.34)
      sFan = 0.015 + (1.62 - b * 0.32)
      bFan = -0.015 - (1.42 - b * 0.18)
      bRy += 0.85 - b * 1.72
      bRz += Math.sin(b * PI) * 0.92
      px -= Math.sin(b * PI) * 0.04
    } else {
      const c = easeOutBack((u - 0.72) / 0.28, 1.6)
      const rem = Math.max(0, 1 - c)
      sFan = 0.015 + rem * 1.3
      bFan = -0.015 - rem * 1.24
      bRy += -0.87 * rem
      // Tactile wrist snap-stop kick when handles clack shut!
      const clack = Math.sin(clamp((u - 0.8) / 0.2, 0, 1) * PI)
      rx += clack * 0.12
      py -= clack * 0.014
    }
  } else if (inspectStyle === 'kunai') {
    // Double-rotation 720° high-speed index-ring spin catching cleanly into combat palm
    const spinT = easeOutQuart(clamp((u - 0.04) / 0.82, 0, 1))
    bRz += (1 - spinT) * TAU * 2
    px -= Math.sin(u * PI) * 0.045
    ry += Math.sin(u * PI) * 0.22
  } else if (inspectStyle === 'stiletto') {
    // Vertical switchblade rise -> instant spring-loaded 165° blade snap-out with micro recoil!
    const snapU = clamp((u - 0.34) / 0.18, 0, 1)
    const snap = easeOutBack(snapU, 2.1)
    bRx += (1 - snap) * -2.65
    rx += Math.sin(snapU * PI) * 0.24
    py -= Math.sin(snapU * PI) * 0.018
    rz -= (1 - rise) * 0.25
  } else if (inspectStyle === 'sovereign') {
    // Ceremonial Sovereign palm levitation roll + VoidCore burst
    const spinT = easeOutBack(clamp((u - 0.05) / 0.82, 0, 1), 1.15)
    bRz += (1 - spinT) * TAU
    bRy += Math.sin(u * PI) * 0.75
    py += Math.sin(u * PI) * 0.045
    coreBoost = 1 + Math.sin(u * PI) * 5.5
  } else if (inspectStyle === 'tanto') {
    // Crisp samurai unsheathe sweeping diagonally from lower-left hip
    px -= inv * 0.26
    ry += inv * 0.92
    rz += inv * 0.65
    bRy += Math.sin(u * PI) * 0.42
  } else if (inspectStyle === 'heavy') {
    // Weighty military bottom-up wrist flip catch (M9 / Kukri)
    const flip = easeOutBack(clamp((u - 0.12) / 0.74, 0, 1), 1.2)
    bRx += (1 - flip) * -1.85
    bRy += Math.sin(u * PI) * 0.48
    py -= Math.sin(u * PI) * 0.025
  } else {
    // Default K-09 Field Knife: snappy reverse-to-forward tactical catch
    const flip = easeOutBack(clamp((u - 0.1) / 0.72, 0, 1), 1.3)
    bRz += (1 - flip) * 1.95
    bRy += Math.sin(u * PI) * 0.38
  }

  return {
    px,
    py,
    pz,
    rx,
    ry,
    rz,
    bRx,
    bRy,
    bRz,
    sFan,
    bFan,
    lOx,
    lOy,
    lOz,
    fingerOpen,
    thumbLift,
    coreBoost
  }
}

// 4-phase kinetic attack choreography (Anticipation -> Explosive Whip -> Follow-Through -> Elastic Settle)
export function evalKnifeSwing(uRaw, heavy, comboStep, inspectStyle) {
  const u = clamp(uRaw, 0, 1)
  let px = 0,
    py = 0,
    pz = 0,
    rx = 0,
    ry = 0,
    rz = 0
  let bRx = 0,
    bRy = 0,
    bRz = 0
  let sFan = 0.015,
    bFan = -0.015
  let lOx = 0,
    lOy = 0,
    lOz = 0
  let fingerOpen = 0,
    thumbLift = 0
  let camPitch = 0,
    camRoll = 0
  let trailAlpha = 0,
    trailAngle = 0,
    trailDir = 1
  let coreBoost = 1

  if (inspectStyle === 'karambit') {
    // Dedicated authentic reverse-grip Karambit choreography:
    // Ring stays coaxial with index finger (bRy=0, bRz=0), thumb braces ring on impact,
    // and heavy rips + 3rd combo finishers flow into slick 360° finger-ring recovery spins!
    if (heavy) {
      // HEAVY CLAW RIP (RMB): Coiled overhead hoist -> violent downward tiger-claw rip -> 360° finger-spin catch!
      if (u < 0.2) {
        const w = easeOutCubic(u / 0.2)
        px = 0.088 * w
        py = 0.122 * w
        pz = 0.106 * w
        rx = 0.76 * w
        ry = -0.36 * w
        rz = -0.44 * w
        bRx = -0.32 * w
        lOx = -0.048 * w
        lOy = 0.032 * w
        lOz = 0.058 * w
        camPitch = 0.011 * w
        camRoll = -0.01 * w
      } else if (u < 0.4) {
        const linP = (u - 0.2) / 0.2
        const p = easeOutQuart(linP)
        px = lerp(0.088, -0.152, p)
        py = lerp(0.122, -0.108, p)
        pz = lerp(0.106, -0.268, p)
        rx = lerp(0.76, -0.94, p)
        ry = lerp(-0.36, 0.48, p)
        rz = lerp(-0.44, 0.74, p)
        bRx = lerp(-0.32, 0.36, p)
        lOx = lerp(-0.048, 0.078, p)
        lOy = lerp(0.032, -0.022, p)
        lOz = lerp(0.058, 0.096, p)
        camPitch = lerp(0.011, -0.034, p)
        camRoll = lerp(-0.01, 0.025, p)
        trailAlpha = Math.sin(linP * PI) * 0.96
        trailAngle = -0.38
        trailDir = 1
        coreBoost = 1 + p * 5.5
      } else if (u < 0.54) {
        const h = (u - 0.4) / 0.14
        const trem = Math.sin(h * PI * 3) * 0.0045 * (1 - h)
        px = -0.152 + h * 0.018 + trem
        py = -0.108 + h * 0.014 + trem
        pz = -0.268 + h * 0.032
        rx = -0.94 + h * 0.08
        ry = 0.48 - h * 0.05
        rz = 0.74 - h * 0.06
        bRx = 0.36 * (1 - h * 0.22)
        lOx = 0.078 * (1 - h * 0.25)
        lOz = 0.096 * (1 - h * 0.25)
        camPitch = -0.034 * (1 - h * 0.38)
        camRoll = 0.025 * (1 - h * 0.38)
      } else {
        // Pull back up with a razor-crisp 360° finger-ring recovery spin & snap catch!
        const recU = (u - 0.54) / 0.46
        const r = easeInOutCubic(recU)
        const inv = 1 - r
        const spinT = easeSpinCatch(clamp((recU - 0.06) / 0.8, 0, 1), 0.085)
        const catchKick = Math.sin(clamp((recU - 0.78) / 0.22, 0, 1) * PI)
        px = -0.134 * inv
        py = -0.094 * inv - catchKick * 0.01
        pz = -0.236 * inv
        rx = -0.86 * inv + catchKick * 0.09
        ry = 0.43 * inv
        rz = 0.68 * inv
        bRx = 0.28 * inv - (1 - spinT) * TAU
        fingerOpen = bell(clamp((recU - 0.02) / 0.78, 0, 1), 0.34)
        thumbLift = bell(clamp((recU - 0.02) / 0.8, 0, 1), 0.36)
        lOx = 0.058 * inv
        lOz = 0.072 * inv
        camPitch = -0.021 * inv
        camRoll = 0.015 * inv
      }
    } else {
      // QUICK KARAMBIT 3-HIT COMBO (LMB):
      // 0: High-right -> low-left crescent rip
      // 1: Low-left -> high-right rising backhand talon hook
      // 2: Wide horizontal throat-slice -> blazing 360° finger-spin finisher!
      const step = comboStep % 3
      const s = step === 1 ? -1 : 1
      const isHoriz = step === 2
      if (u < 0.13) {
        const w = easeOutCubic(u / 0.13)
        px = (step === 2 ? 0.102 : s > 0 ? 0.084 : -0.078) * w
        py = (step === 0 ? 0.072 : step === 1 ? -0.074 : 0.014) * w
        pz = (isHoriz ? 0.068 : 0.058) * w
        rx = (step === 1 ? -0.32 : 0.36) * w
        ry = (isHoriz ? -0.62 : -0.46 * s) * w
        rz = (isHoriz ? -0.78 : -0.52 * s) * w
        bRx = (step === 1 ? 0.18 : -0.22) * w
        lOx = -0.032 * s * w
        camRoll = -0.006 * s * w
      } else if (u < 0.36) {
        const linP = (u - 0.13) / 0.23
        const p = easeOutQuart(linP)
        const startX = step === 2 ? 0.102 : s > 0 ? 0.084 : -0.078
        const endX = step === 2 ? -0.275 : s > 0 ? -0.265 : 0.068
        const startY = step === 0 ? 0.072 : step === 1 ? -0.074 : 0.014
        const endY = step === 0 ? -0.092 : step === 1 ? 0.094 : -0.016
        px = lerp(startX, endX, p)
        py = lerp(startY, endY, p) - Math.sin(linP * PI) * (step === 1 ? -0.016 : 0.02)
        pz = lerp(isHoriz ? 0.068 : 0.058, isHoriz ? -0.215 : -0.184, p)
        rx = lerp(step === 1 ? -0.32 : 0.36, step === 1 ? 0.34 : isHoriz ? -0.16 : -0.44, p)
        ry = lerp(isHoriz ? -0.62 : -0.46 * s, isHoriz ? 1.3 : step === 1 ? -0.82 : 1.14, p)
        rz = lerp(isHoriz ? -0.78 : -0.52 * s, isHoriz ? 1.34 : step === 1 ? -0.94 : 1.18, p)
        bRx = lerp(step === 1 ? 0.18 : -0.22, step === 1 ? -0.28 : 0.28, p)
        lOx = lerp(-0.032 * s, 0.052 * s, p)
        lOz = 0.055 * p
        camPitch = (step === 1 ? 0.011 : -0.014) * Math.sin(linP * PI)
        camRoll = 0.017 * s * Math.sin(linP * PI)
        trailAlpha = Math.sin(linP * PI) * 0.92
        trailAngle = step === 0 ? -0.54 : step === 1 ? 0.52 : 0.04
        trailDir = s
        coreBoost = 1 + Math.sin(linP * PI) * 4.5
      } else if (u < 0.55) {
        const f = (u - 0.36) / 0.19
        const o = Math.sin(f * PI) * 0.024
        const endX = step === 2 ? -0.275 : s > 0 ? -0.265 : 0.068
        const endY = step === 0 ? -0.092 : step === 1 ? 0.094 : -0.016
        px = endX - o * s
        py = endY + (step === 1 ? o * 0.45 : -o * 0.5)
        pz = (isHoriz ? -0.215 : -0.184) + f * 0.038
        rx = (step === 1 ? 0.34 : isHoriz ? -0.16 : -0.44) * (1 - f * 0.16)
        ry = (isHoriz ? 1.3 : step === 1 ? -0.82 : 1.14) * (1 - f * 0.14)
        rz = (isHoriz ? 1.34 : step === 1 ? -0.94 : 1.18) * (1 - f * 0.14)
        bRx = (step === 1 ? -0.28 : 0.28) * (1 - f * 0.2)
        lOx = 0.052 * s * (1 - f * 0.3)
        lOz = 0.055 * (1 - f * 0.3)
      } else {
        const recU = (u - 0.55) / 0.45
        const r = easeOutBack(recU, 0.65)
        const inv = Math.max(0, 1 - r)
        const endX = step === 2 ? -0.275 : s > 0 ? -0.265 : 0.068
        const endY = step === 0 ? -0.092 : step === 1 ? 0.094 : -0.016
        px = endX * inv
        py = endY * inv
        pz = (isHoriz ? -0.177 : -0.146) * inv
        rx = (step === 1 ? 0.28 : isHoriz ? -0.13 : -0.37) * inv
        ry = (isHoriz ? 1.12 : step === 1 ? -0.7 : 0.98) * inv
        rz = (isHoriz ? 1.15 : step === 1 ? -0.8 : 1.01) * inv
        bRx = (step === 1 ? -0.22 : 0.22) * inv
        if (isHoriz) {
          // 3rd-hit finisher spins 360° around the index finger cleanly on recovery!
          const spinT = easeSpinCatch(clamp((recU - 0.05) / 0.82, 0, 1), 0.08)
          const catchKick = Math.sin(clamp((recU - 0.78) / 0.22, 0, 1) * PI)
          bRx += -(1 - spinT) * TAU
          rx += catchKick * 0.08
          py -= catchKick * 0.009
          fingerOpen = bell(clamp(recU / 0.84, 0, 1), 0.35)
          thumbLift = bell(clamp(recU / 0.86, 0, 1), 0.38)
        }
        lOx = 0.036 * s * inv
        lOz = 0.038 * inv
      }
    }

    return {
      px,
      py,
      pz,
      rx,
      ry,
      rz,
      bRx,
      bRy,
      bRz,
      sFan,
      bFan,
      lOx,
      lOy,
      lOz,
      fingerOpen,
      thumbLift,
      camPitch,
      camRoll,
      trailAlpha,
      trailAngle,
      trailDir,
      coreBoost
    }
  }

  if (heavy) {
    // HEAVY STAB (RMB): Deep coiled windup -> violent corkscrew piston thrust -> hold -> weighted draw-back
    const isReverse = inspectStyle === 'karambit'
    if (u < 0.22) {
      const w = easeOutCubic(u / 0.22)
      px = 0.072 * w
      py = (isReverse ? 0.095 : 0.068) * w
      pz = 0.115 * w
      rx = (isReverse ? 0.62 : 0.44) * w
      ry = -0.32 * w
      rz = (isReverse ? -0.38 : -0.24) * w
      bRz = -0.22 * w
      lOx = -0.045 * w
      lOy = 0.028 * w
      lOz = 0.055 * w
      camPitch = 0.008 * w
      camRoll = -0.008 * w
      if (inspectStyle === 'butterfly') {
        sFan = 0.015 + w * 0.28
        bFan = -0.015 - w * 0.28
      }
    } else if (u < 0.42) {
      // Explosive piston plunge!
      const linP = (u - 0.22) / 0.2
      const p = easeOutQuart(linP)
      px = lerp(0.072, -0.155, p)
      py = lerp(isReverse ? 0.095 : 0.068, isReverse ? -0.068 : -0.022, p)
      pz = lerp(0.115, -0.275, p)
      rx = lerp(isReverse ? 0.62 : 0.44, isReverse ? -0.82 : -0.56, p)
      ry = lerp(-0.32, 0.44, p)
      rz = lerp(isReverse ? -0.38 : -0.24, isReverse ? 0.78 : 0.68, p)
      // Lethal corkscrew wrist twist through target!
      bRz = lerp(-0.22, isReverse ? 0.95 : 1.18, p)
      bRx = isReverse ? -0.38 * p : -0.18 * p
      lOx = lerp(-0.045, 0.075, p)
      lOy = lerp(0.028, -0.02, p)
      lOz = lerp(0.055, 0.095, p)
      camPitch = lerp(0.008, -0.028, p)
      camRoll = lerp(-0.008, 0.022, p)
      trailAlpha = Math.sin(linP * PI) * 0.92
      trailAngle = isReverse ? -0.45 : 0.08
      trailDir = 1
      coreBoost = 1 + p * 6.5
    } else if (u < 0.58) {
      // Taut impact hold with subtle micro-rebound tension
      const h = (u - 0.42) / 0.16
      const trem = Math.sin(h * PI * 3) * 0.004 * (1 - h)
      px = -0.155 + h * 0.016 + trem
      py = (isReverse ? -0.068 : -0.022) + trem
      pz = -0.275 + h * 0.028
      rx = (isReverse ? -0.82 : -0.56) + h * 0.06
      ry = 0.44 - h * 0.04
      rz = (isReverse ? 0.78 : 0.68) - h * 0.05
      bRz = (isReverse ? 0.95 : 1.18) - h * 0.12
      bRx = isReverse ? -0.38 : -0.18
      lOx = 0.075 * (1 - h * 0.25)
      lOz = 0.095 * (1 - h * 0.25)
      camPitch = -0.028 * (1 - h * 0.35)
      camRoll = 0.022 * (1 - h * 0.35)
      coreBoost = 4.5 - h * 2.5
    } else {
      // Weighted elastic draw-back recovery
      const r = easeInOutCubic((u - 0.58) / 0.42)
      const inv = 1 - r
      px = -0.139 * inv
      py = (isReverse ? -0.068 : -0.022) * inv
      pz = -0.247 * inv
      rx = (isReverse ? -0.76 : -0.5) * inv
      ry = 0.4 * inv
      rz = (isReverse ? 0.73 : 0.63) * inv
      bRz = (isReverse ? 0.83 : 1.06) * inv
      bRx = (isReverse ? -0.38 : -0.18) * inv
      lOx = 0.056 * inv
      lOz = 0.071 * inv
      camPitch = -0.018 * inv
      camRoll = 0.014 * inv
      coreBoost = 1 + inv * 1.5
    }
  } else {
    // QUICK SLASH (LMB): 3-hit alternating combo with Anticipation -> Explosive Whip -> Follow-Through -> Elastic Settle!
    const step = comboStep % 3
    // Combo 0: High-right -> Low-left diagonal forehand
    // Combo 1: Low-left -> High-right rising backhand
    // Combo 2: Wide horizontal razor cross-cut
    const s = step === 1 ? -1 : 1
    const isHoriz = step === 2
    const isKarambit = inspectStyle === 'karambit'

    if (u < 0.14) {
      // Snappy anticipation cock-back
      const w = easeOutCubic(u / 0.14)
      px = (s > 0 ? 0.078 : -0.055) * w
      py = (step === 0 ? 0.062 : step === 1 ? -0.058 : 0.014) * w
      pz = 0.062 * w
      rx = (step === 1 ? -0.28 : 0.32) * w
      ry = -0.44 * s * w
      rz = -0.48 * s * w
      bRz = -0.25 * s * w
      lOx = -0.03 * s * w
      camRoll = -0.005 * s * w
    } else if (u < 0.38) {
      // Explosive whip-snap right across camera center!
      const linP = (u - 0.14) / 0.24
      const p = easeOutQuart(linP)
      const startX = s > 0 ? 0.078 : -0.055
      const endX = s > 0 ? -0.245 : -0.095
      const startY = step === 0 ? 0.062 : step === 1 ? -0.058 : 0.014
      const endY = step === 0 ? -0.088 : step === 1 ? 0.076 : -0.018
      px = lerp(startX, endX, p)
      py = lerp(startY, endY, p) - Math.sin(linP * PI) * 0.018
      pz = lerp(0.062, isHoriz ? -0.195 : -0.165, p)
      rx = lerp(step === 1 ? -0.28 : 0.32, isHoriz ? -0.18 : -0.46, p)
      ry = lerp(-0.44 * s, (isHoriz ? 1.08 : 0.92) * s, p)
      rz = lerp(-0.48 * s, (isHoriz ? 1.25 : 1.04) * s, p)
      bRz = lerp(-0.25 * s, (isKarambit ? 0.85 : 0.56) * s, p)
      bRy = Math.sin(linP * PI) * 0.34 * s
      lOx = lerp(-0.03 * s, 0.045 * s, p)
      lOz = 0.05 * p
      camPitch = (step === 1 ? 0.009 : -0.013) * Math.sin(linP * PI)
      camRoll = 0.015 * s * Math.sin(linP * PI)
      trailAlpha = Math.sin(linP * PI) * 0.88
      trailAngle = step === 0 ? -0.58 : step === 1 ? 0.52 : 0.04
      trailDir = s
      coreBoost = 1 + Math.sin(linP * PI) * 5.0
    } else if (u < 0.58) {
      // Follow-through momentum overshoot
      const f = (u - 0.38) / 0.2
      const o = Math.sin(f * PI) * 0.025
      const endX = s > 0 ? -0.245 : -0.095
      const endY = step === 0 ? -0.088 : step === 1 ? 0.076 : -0.018
      px = endX - o * s
      py = endY - o * 0.5
      pz = (isHoriz ? -0.195 : -0.165) + f * 0.035
      rx = (isHoriz ? -0.18 : -0.46) + f * 0.08
      ry = (isHoriz ? 1.08 : 0.92) * s * (1 - f * 0.14)
      rz = (isHoriz ? 1.25 : 1.04) * s * (1 - f * 0.14)
      bRz = (isKarambit ? 0.85 : 0.56) * s * (1 - f * 0.2)
      lOx = 0.045 * s * (1 - f * 0.3)
      lOz = 0.05 * (1 - f * 0.3)
      coreBoost = 2.6 - f * 1.2
    } else {
      // Damped spring recovery back to ready (+ quick Kunai ring-catch twirl!)
      const r = easeOutBack((u - 0.58) / 0.42, 0.65)
      const inv = Math.max(0, 1 - r)
      const endX = s > 0 ? -0.245 : -0.095
      const endY = step === 0 ? -0.088 : step === 1 ? 0.076 : -0.018
      px = endX * inv
      py = endY * inv
      pz = (isHoriz ? -0.16 : -0.13) * inv
      rx = (isHoriz ? -0.1 : -0.38) * inv
      ry = (isHoriz ? 0.93 : 0.79) * s * inv
      rz = (isHoriz ? 1.07 : 0.89) * s * inv
      bRz = (isKarambit ? 0.68 : 0.45) * s * inv
      if (inspectStyle === 'kunai') {
        const twirl = easeOutCubic((u - 0.58) / 0.42)
        bRz += (1 - twirl) * PI * 2 * s
      }
      lOx = 0.031 * s * inv
      lOz = 0.035 * inv
    }
  }

  return {
    px,
    py,
    pz,
    rx,
    ry,
    rz,
    bRx,
    bRy,
    bRz,
    sFan,
    bFan,
    lOx,
    lOy,
    lOz,
    fingerOpen,
    thumbLift,
    camPitch,
    camRoll,
    trailAlpha,
    trailAngle,
    trailDir,
    coreBoost
  }
}

// Showcase-grade Inspect Flourish (0..1 over 2.35s) admiring both bevels + per-knife tricks!
export function evalKnifeInspect(uRaw, inspectStyle) {
  const u = clamp(uRaw, 0, 1)
  const enter = easeOutCubic(clamp(u / 0.15, 0, 1))
  const exit = easeInOutCubic(clamp((u - 0.84) / 0.16, 0, 1))
  const env = enter * (1 - exit)

  // Two-phase theatrical side-to-side presentation roll so both bevel faces gleam in sunlight
  const lookPhase = Math.sin(u * PI * 2)
  const flipPhase = Math.sin(clamp((u - 0.25) / 0.5, 0, 1) * PI)

  let px = -0.155 * env + Math.sin(u * PI * 2) * 0.018 * env
  let py = 0.074 * env + Math.sin(u * PI * 3) * 0.008 * env
  let pz = 0.068 * env + flipPhase * 0.022 * env
  let rx = 0.16 * env + lookPhase * 0.14 * env
  let ry = 0.92 * env + lookPhase * 0.58 * env
  let rz = -0.36 * env + Math.cos(u * PI * 2) * 0.28 * env
  let bRx = 0,
    bRy = 0,
    bRz = 0
  let sFan = 0.015,
    bFan = -0.015
  let lOx = 0.075 * env,
    lOy = 0.042 * env,
    lOz = -0.02 * env
  let fingerOpen = 0,
    thumbLift = 0
  let coreBoost = 1

  if (inspectStyle === 'karambit') {
    // Iconic CS2/Valorant Karambit Finger-Ring Inspect:
    // 1. Raises fist cleanly so the index finger inside the gold ring is center-stage
    // 2. Lower 3 fingers & thumb open -> blazing 720° forward spin strictly around the index finger!
    // 3. Crisp palm catch & thumb-guard lock -> slow two-bevel Solar Fade glare showcase
    // 4. Fingers pop open again -> slick 360° reverse-direction spin -> authoritative snap catch!
    // Note: total cumulative spin = +2*TAU - 1*TAU = +1*TAU (seamless 0° mod 2π at u=1, zero rewind!)
    const showU = clamp((u - 0.42) / 0.2, 0, 1)
    const showGlint = Math.sin(showU * PI)
    const spin1U = clamp((u - 0.08) / 0.34, 0, 1)
    const spin2U = clamp((u - 0.63) / 0.24, 0, 1)
    const spin1 = easeSpinCatch(spin1U, 0.05) * TAU * 2
    const spin2 = easeSpinCatch(spin2U, 0.09) * -TAU
    const catch1 = Math.sin(clamp((u - 0.4) / 0.08, 0, 1) * PI)
    const catch2 = Math.sin(clamp((u - 0.83) / 0.1, 0, 1) * PI)

    const open1 = bell(clamp((u - 0.04) / 0.39, 0, 1), 0.24)
    const open2 = bell(clamp((u - 0.6) / 0.27, 0, 1), 0.28)
    fingerOpen = Math.max(open1, open2)
    thumbLift = Math.max(
      bell(clamp((u - 0.04) / 0.4, 0, 1), 0.24),
      bell(clamp((u - 0.6) / 0.28, 0, 1), 0.28)
    )

    // Keep hand framed cleanly so both the index-finger ring and the spinning claw arc stay in view!
    px = -0.142 * env + showGlint * 0.018
    py = 0.068 * env + Math.sin(u * PI * 2) * 0.01 * env - (catch1 * 0.008 + catch2 * 0.012)
    pz = 0.062 * env + showGlint * 0.018
    rx = 0.14 * env + showGlint * 0.22 + (catch1 * 0.08 + catch2 * 0.12)
    ry = 0.72 * env + showGlint * 0.56 - Math.sin(spin1U * PI) * 0.14
    rz = -0.22 * env + showGlint * 0.34 + Math.sin(spin2U * PI) * 0.16
    bRx = spin1 + spin2
  } else if (inspectStyle === 'butterfly') {
    // Full Y2K Rollover + Chaplin Butterfly Fan Combo!
    const f1 = bell(clamp((u - 0.08) / 0.34, 0, 1), 0.45)
    const f2 = bell(clamp((u - 0.44) / 0.36, 0, 1), 0.5)
    const fan = Math.max(f1, f2 * 0.92)
    sFan = 0.015 + fan * 1.64 * env
    bFan = -0.015 - fan * 1.56 * env
    bRy += Math.sin(u * PI * 4) * 0.88 * env
    bRz += Math.sin(u * PI * 2) * 0.48 * env
  } else if (inspectStyle === 'kunai') {
    // Double spin -> hold flat to inspect glowing plasma conduits / crystal facets -> reverse spin catch
    const spA = easeOutCubic(clamp((u - 0.06) / 0.28, 0, 1)) * TAU * 2
    const spB = easeOutBack(clamp((u - 0.66) / 0.24, 0, 1), 1.1) * -TAU
    bRz += (spA + spB) * env
    bRy += flipPhase * 0.55 * env
  } else if (inspectStyle === 'sovereign') {
    // Raise Sovereign blade upright while floating VoidCore flares & spins rapidly
    px -= 0.025 * env
    py += 0.02 * env
    bRz += easeInOutCubic(clamp((u - 0.12) / 0.72, 0, 1)) * TAU * env
    bRy += Math.sin(u * PI * 3) * 0.52 * env
    coreBoost = 1 + env * 7.5
  } else if (inspectStyle === 'stiletto') {
    // Showcase filigree S-guard -> slight switchblade wrist-flick -> admire emerald needle
    bRy += Math.sin(u * PI * 2) * 0.72 * env
    bRx += Math.sin(u * PI * 4) * 0.18 * env
  } else if (inspectStyle === 'tanto') {
    // Ceremonial katana/tanto bevel turn catching forged gold Damascus waves
    bRy += Math.sin(u * PI * 2) * 0.85 * env
    bRz += flipPhase * 0.48 * env
  } else {
    // Tactical / Heavy (K-09, M9 Bayonet, Kukri): deliberate two-side blade roll + slight toss catch
    bRy += Math.sin(u * PI * 2) * 0.78 * env
    bRz += Math.sin(u * PI * 2) * 0.55 * env
    const toss = bell(clamp((u - 0.58) / 0.2, 0, 1), 0.45)
    py += toss * 0.028 * env
    bRx += toss * 0.45 * env
  }

  return {
    px,
    py,
    pz,
    rx,
    ry,
    rz,
    bRx,
    bRy,
    bRz,
    sFan,
    bFan,
    lOx,
    lOy,
    lOz,
    fingerOpen,
    thumbLift,
    coreBoost
  }
}
