// High-feel first-person firearm & Vector Carbine spring-physics motion engine.
// Pure math (zero DOM / WebGL dependency) so every spring, draw, recoil kick,
// 4-phase tactical reload, and inspect curve is deterministic and unit-testable.

const PI = Math.PI

export const GUN_DRAW_DUR = 0.42
export const GUN_INSPECT_DUR = 1.9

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

function easeInOutCubic(t) {
  const x = clamp(t, 0, 1)
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2
}

function easeOutBack(t, overshoot = 1.35) {
  const x = clamp(t, 0, 1) - 1
  return 1 + (overshoot + 1) * x * x * x + overshoot * x * x
}

export function createGunMotionState() {
  return {
    // Second-order mouse-turn inertia spring
    lagX: 0,
    lagY: 0,
    lagVx: 0,
    lagVy: 0,
    // Movement posture states
    strafeRoll: 0,
    fwdLean: 0,
    sprintCarry: 0,
    crouchBlend: 0,
    adsEase: 0,
    // Landing compression spring
    landY: 0,
    landVy: 0,
    wasAirborne: false,
    lastVy: 0,
    // Second-order snappy recoil kick spring
    recZ: 0,
    recVz: 0,
    recPitch: 0,
    recVp: 0,
    recRoll: 0,
    recVr: 0,
    recSign: 1,
    // Smoothed camera recoil micro-punch
    camPitch: 0,
    camRoll: 0
  }
}

export function resetGunMotionState(st) {
  st.lagX = 0
  st.lagY = 0
  st.lagVx = 0
  st.lagVy = 0
  st.strafeRoll = 0
  st.fwdLean = 0
  st.sprintCarry = 0
  st.crouchBlend = 0
  st.adsEase = 0
  st.landY = 0
  st.landVy = 0
  st.wasAirborne = false
  st.lastVy = 0
  st.recZ = 0
  st.recVz = 0
  st.recPitch = 0
  st.recVp = 0
  st.recRoll = 0
  st.recVr = 0
  st.camPitch = 0
  st.camRoll = 0
}

// Fire a tactile shoulder-punch + muzzle-climb recoil impulse (tighter when ADS!)
export function triggerGunKick(st, { isCarbine = false, ads = 0 } = {}) {
  const adsScale = 1 - clamp(ads, 0, 1) * 0.48
  const power = isCarbine ? 1.05 : 0.92
  st.recSign = -st.recSign
  st.recVz += 0.95 * power * adsScale
  st.recVp += 1.85 * power * adsScale
  st.recVr += st.recSign * (0.55 + (isCarbine ? 0.25 : 0.15)) * adsScale
}

// Integrate all second-order springs for rifle inertia, strafe bank, sprint low-ready, landing & recoil.
export function stepGunSprings(st, input) {
  const dt = clamp(input.dt || 0.016, 0.001, 0.05)
  const dYaw = clamp(input.dYaw || 0, -0.35, 0.35)
  const dPitch = clamp(input.dPitch || 0, -0.35, 0.35)
  const focus = clamp(input.focus || 0, 0, 1)

  // Smooth S-curve ADS transition weight
  st.adsEase = focus * focus * (3 - 2 * focus)
  const hipWeight = 1 - st.adsEase

  // 1. Second-order mouse-flick wrist/barrel inertia spring
  const targetLagX = clamp(dYaw * 0.44, -0.1, 0.1)
  const targetLagY = clamp(dPitch * 0.36, -0.08, 0.08)
  const kLag = 195
  const cLag = 24
  st.lagVx += ((targetLagX - st.lagX) * kLag - st.lagVx * cLag) * dt
  st.lagVy += ((targetLagY - st.lagY) * kLag - st.lagVy * cLag) * dt
  st.lagX = clamp(st.lagX + st.lagVx * dt, -0.085, 0.085)
  st.lagY = clamp(st.lagY + st.lagVy * dt, -0.068, 0.068)

  // 2. Local velocity projected onto camera yaw -> strafe bank & tactical sprint carry
  const yaw = input.yaw || 0
  const vx = input.vx || 0
  const vz = input.vz || 0
  const fx = -Math.sin(yaw)
  const fz = -Math.cos(yaw)
  const rx = Math.cos(yaw)
  const rz = -Math.sin(yaw)
  const vFwd = clamp((vx * fx + vz * fz) / 5.4, -1, 1)
  const vSide = clamp((vx * rx + vz * rz) / 4.8, -1, 1)
  const smoothMove = 1 - Math.exp(-dt * 12)
  st.strafeRoll += (vSide - st.strafeRoll) * smoothMove
  st.fwdLean += (vFwd - st.fwdLean) * smoothMove

  // Sprint tactical cant engages when moving forward quickly without firing/ADS/reloading
  const wantSprint =
    !input.crouch &&
    !input.airborne &&
    !input.reloading &&
    !input.recentlyFired &&
    hipWeight > 0.7 &&
    vFwd > 0.55
      ? clamp((vFwd - 0.55) / 0.45, 0, 1)
      : 0
  st.sprintCarry += (wantSprint - st.sprintCarry) * (1 - Math.exp(-dt * 9.5))

  // 3. Crouch shoulder brace
  st.crouchBlend += ((input.crouch ? 1 : 0) - st.crouchBlend) * (1 - Math.exp(-dt * 14))

  // 4. Landing impact spring
  const airborne = !!input.airborne
  const vy = input.vy || 0
  if (st.wasAirborne && !airborne) {
    const impact = clamp(Math.abs(st.lastVy) / 6.5, 0.2, 1.0)
    st.landVy -= impact * 0.44
  }
  st.wasAirborne = airborne
  st.lastVy = vy
  st.landVy += (-st.landY * 240 - st.landVy * 22) * dt
  st.landY = clamp(st.landY + st.landVy * dt, -0.075, 0.032)

  // 5. Crisp damped recoil spring (backward shoulder punch + muzzle flip + micro barrel roll)
  const kRec = 320
  const cRec = 28
  st.recVz += (-st.recZ * kRec - st.recVz * cRec) * dt
  st.recZ = clamp(st.recZ + st.recVz * dt, -0.012, 0.068)

  st.recVp += (-st.recPitch * 290 - st.recVp * 25) * dt
  st.recPitch = clamp(st.recPitch + st.recVp * dt, -0.03, 0.14)

  st.recVr += (-st.recRoll * 240 - st.recVr * 21) * dt
  st.recRoll = clamp(st.recRoll + st.recVr * dt, -0.09, 0.09)

  // Subtle camera punch tied to recoil + landing (keeps crosshair crisp while adding weight)
  const wantCamPitch = st.recPitch * 0.065 + st.landY * 0.11
  const wantCamRoll = st.recRoll * 0.08 - st.strafeRoll * 0.007 * hipWeight
  const camK = 1 - Math.exp(-dt * 24)
  st.camPitch += (wantCamPitch - st.camPitch) * camK
  st.camRoll += (wantCamRoll - st.camRoll) * camK
}

// Snappy tactical Carbine draw / shoulder-seat animation (0..1 over 0.42s)
export function evalGunDraw(uRaw, isCarbine = true) {
  const u = clamp(uRaw, 0, 1)
  const raise = easeOutBack(clamp(u / 0.78, 0, 1), 0.72)
  const inv = Math.max(0, 1 - raise)
  const cant = Math.sin(u * PI)
  // Quick tactical bolt press-check flick on Carbine draw!
  const slideRack = isCarbine && u > 0.24 && u < 0.62 ? Math.sin(((u - 0.24) / 0.38) * PI) * 0.026 : 0
  return {
    px: inv * 0.09 - cant * 0.018,
    py: -inv * 0.24,
    pz: inv * 0.08,
    rx: -inv * 0.56 + cant * 0.06,
    ry: inv * 0.28 + cant * 0.1,
    rz: -inv * 0.34 + cant * 0.24,
    slideZ: slideRack
  }
}

// 4-Phase Tactical Carbine Reload Choreography (progress 0..1 from start to finish of reload)
// 1. Cant & Drop Mag -> 2. Insert Fresh Mag -> 3. Mag Seat Bump & Bolt-Handle Slap -> 4. Shoulder Settle
export function evalCarbineReload(progressRaw) {
  const u = clamp(progressRaw, 0, 1)
  let px = 0,
    py = 0,
    pz = 0,
    rx = 0,
    ry = 0,
    rz = 0
  let magY = 0,
    magZ = 0,
    magRx = 0,
    slideZ = 0
  let handX = 0,
    handY = 0,
    handZ = 0

  if (u < 0.22) {
    // Phase 1: Cant rifle left to expose magwell + flick empty mag down & out
    const a = easeOutCubic(u / 0.22)
    px = -0.045 * a
    py = -0.032 * a
    pz = 0.032 * a
    rx = 0.22 * a
    ry = 0.28 * a
    rz = -0.58 * a
    const drop = easeInOutCubic(clamp((u - 0.07) / 0.15, 0, 1))
    magY = -0.25 * drop
    magZ = 0.025 * drop
    magRx = 0.32 * drop
    handX = 0.014 * a
    handY = -0.04 * a - 0.11 * drop
    handZ = 0.11 * a
  } else if (u < 0.56) {
    // Phase 2: Hold canted steady while fresh magazine rises into flared magwell
    const b = (u - 0.22) / 0.34
    const sway = Math.sin(b * PI)
    px = -0.045 - sway * 0.008
    py = -0.032 - sway * 0.014
    pz = 0.032
    rx = 0.22 + sway * 0.04
    ry = 0.28
    rz = -0.58 - sway * 0.06
    const rise = easeOutQuart(clamp((b - 0.18) / 0.82, 0, 1))
    magY = lerp(-0.27, 0, rise)
    magZ = lerp(0.035, 0, rise)
    magRx = lerp(0.28, 0, rise)
    handX = 0.014
    handY = lerp(-0.15, -0.072, rise)
    handZ = 0.11
  } else if (u < 0.78) {
    // Phase 3: Tactile mag-seat bump + crisp left-side charging handle rack / bolt slap!
    const c = (u - 0.56) / 0.22
    const seatBump = Math.sin(clamp(c / 0.34, 0, 1) * PI)
    const slapPhase = clamp((c - 0.32) / 0.68, 0, 1)
    const rack = Math.sin(slapPhase * PI)
    const reachHandle = easeInOutCubic(clamp((c - 0.18) / 0.35, 0, 1))
    px = -0.045 + seatBump * 0.014 + rack * 0.018
    py = -0.032 + seatBump * 0.028 - rack * 0.014
    pz = 0.032 + rack * 0.028
    rx = 0.22 + seatBump * 0.08 - rack * 0.07
    ry = 0.28 - slapPhase * 0.1
    rz = -0.58 + seatBump * 0.09 + slapPhase * 0.18
    // Bolt carrier visibly snaps all the way back & slams shut!
    slideZ = Math.pow(rack, 0.75) * 0.056
    handX = lerp(0.014, -0.006, reachHandle)
    handY = lerp(-0.072, 0.062, reachHandle) + seatBump * 0.018
    handZ = 0.11 + slideZ
  } else {
    // Phase 4: Smooth damped shoulder-seat settle back to ready
    const d = easeOutBack((u - 0.78) / 0.22, 0.55)
    const inv = Math.max(0, 1 - d)
    const invHand = 1 - easeOutCubic((u - 0.78) / 0.22)
    px = -0.045 * inv
    py = -0.032 * inv
    pz = 0.032 * inv
    rx = 0.22 * inv
    ry = 0.18 * inv
    rz = -0.4 * inv
    handX = -0.006 * invHand
    handY = 0.062 * invHand
    handZ = 0.11 * invHand
  }

  return { px, py, pz, rx, ry, rz, magY, magZ, magRx, slideZ, handX, handY, handZ }
}

// Theatrical Carbine Weapon Inspect ('T' key, 0..1 over 1.9s) showing both receiver faces, M-LOK rail & brass mag!
export function evalCarbineInspect(uRaw) {
  const u = clamp(uRaw, 0, 1)
  const enter = easeOutCubic(clamp(u / 0.18, 0, 1))
  const exit = easeInOutCubic(clamp((u - 0.8) / 0.2, 0, 1))
  const env = enter * (1 - exit)
  const rollSide = Math.sin(clamp((u - 0.14) / 0.68, 0, 1) * PI * 2)
  const pressCheck = u > 0.38 && u < 0.62 ? Math.sin(((u - 0.38) / 0.24) * PI) * 0.028 : 0

  return {
    px: -0.085 * env + rollSide * 0.016 * env,
    py: 0.034 * env + Math.sin(u * PI * 2) * 0.009 * env,
    pz: 0.055 * env,
    rx: 0.14 * env + Math.sin(u * PI * 2) * 0.08 * env,
    ry: 0.62 * env + rollSide * 0.38 * env,
    rz: -0.42 * env + rollSide * 0.48 * env,
    slideZ: pressCheck
  }
}
