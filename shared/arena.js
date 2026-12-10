// The room, local practice and client prediction use the same map and simulation.
import {
  landing,
  isBreakwaterRaider,
  tower,
  dryLand,
  onTowerDeck,
  boatZ,
  boatState,
  boatLocal,
  newBoat,
  stepBoat,
  damageBoat,
  carryRider,
  floatSwimmer,
  swimLean,
  seaSpawn,
  moveLanding,
  landRects
} from './breakwater.js'
import {
  blacktop,
  newHeli,
  newBomb,
  stepHeli,
  damageHeli,
  heliLocal,
  blacktopSpawn,
  moveBlacktop
} from './blacktop.js'
import {
  alpine,
  ALPINE_Y_LOW,
  alpineFloorAt,
  alpineIntroDuration,
  alpineOpen,
  alpineRayBoxes,
  alpineSpawn,
  moveAlpine,
  syncAlpineRider
} from './alpine.js'
import {
  blackwater,
  BLACKWATER_Y_GROUND,
  blackwaterFloorAt,
  blackwaterIntroDuration,
  blackwaterOpen,
  blackwaterRayBoxes,
  blackwaterSpawn,
  moveBlackwater,
  syncBlackwaterRider
} from './blackwater.js'
import { clamp } from '../src/random.js'
import { crewNames } from './network.js'
import {
  DEFAULT_RP,
  FINISHES,
  TITLES,
  botLevelForRp,
  rankForRp,
  sanitizeRules
} from './ranking.js'
import {
  GRENADES,
  GRENADE_TYPES,
  defaultGrenades,
  flashIntensity,
  insideSmokeAmount,
  smokeBlocksSight,
  smokeOpacityAt,
  smokeRadiusAt,
  stepGrenades,
  throwGrenade,
  validGrenadeType
} from './grenades.js'
import {
  ADMIN_SPECIAL_KNIFE_ID,
  DEFAULT_KNIFE_ID,
  KNIVES,
  KNIFE_GUN_INDEX,
  KNIFE_RARITIES,
  KNIFE_SLOT,
  KNIFE_STATS,
  PREMIUM_KNIFE_ID,
  isKnifeUnlocked,
  knifeById,
  knifeRarity,
  knifeUnlockState,
  newlyUnlockedKnives,
  normalizeKnifeGrants,
  sanitizeKnife,
  sanitizeUnlockedKnife,
  unlockedKnives
} from './knives.js'
import { isPremiumGatingActive } from './premium.js'

export {
  GRENADES,
  GRENADE_TYPES,
  defaultGrenades,
  flashIntensity,
  insideSmokeAmount,
  smokeBlocksSight,
  smokeOpacityAt,
  smokeRadiusAt,
  validGrenadeType,
  ADMIN_SPECIAL_KNIFE_ID,
  DEFAULT_KNIFE_ID,
  KNIVES,
  KNIFE_GUN_INDEX,
  KNIFE_RARITIES,
  KNIFE_SLOT,
  KNIFE_STATS,
  PREMIUM_KNIFE_ID,
  isKnifeUnlocked,
  knifeById,
  knifeRarity,
  knifeUnlockState,
  newlyUnlockedKnives,
  normalizeKnifeGrants,
  sanitizeKnife,
  sanitizeUnlockedKnife,
  unlockedKnives
}

export const STEP = 1 / 30
export const WIN_SCORE = 5
export const ROUND_MS = 75000
export const ROUND_RESULT_MS = 6000
export const DRYDOCK_COUNTDOWN_MS = 9500
export const BLACKTOP_COUNTDOWN_MS = 7500
export const BLACKTOP_SWAP_COUNTDOWN_MS = 8500
export const COMP_NO_BOT_MS = 30000
export const COMP_BOT_INTERVAL_MS = 50000
export const COMP_FILL_GAPS_MS = 80000
export const EYE = 1.56
export const yard = { x: 20, z: 24 }
export const stanceScale = (p) => (p.crouch ? 0.68 : 1)
export const eyeHeight = (p) => EYE * stanceScale(p)
export const teams = ['Ember', 'Tide']
export const spawnLanes = [-6, 6, -9, 9]
export const guns = [
  {
    name: 'Vector carbine',
    family: 'Main rifle',
    trait: 'Balanced recoil',
    aimFov: 54,
    pace: 1,
    icon: 'ion',
    mag: 24,
    reserve: 96,
    delay: 135,
    damage: 26,
    headDamage: 65,
    reload: 1550,
    automatic: true,
    farDamage: 17,
    near: 9,
    far: 43,
    bloom: 0.17,
    spread: 0.048,
    climb: 0.024
  },
  {
    name: 'Relay sidearm',
    family: 'Sidearm',
    trait: 'Backup pistol',
    aimFov: 55,
    pace: 1,
    icon: 'pulse',
    mag: 12,
    reserve: 48,
    delay: 240,
    damage: 36,
    headDamage: 80,
    reload: 1050,
    automatic: false,
    farDamage: 16,
    near: 6,
    far: 35,
    bloom: 0.2,
    spread: 0.052,
    climb: 0.025
  },
  {
    name: 'Switchback SMG',
    family: 'SMG',
    trait: 'Fastest fire rate',
    aimFov: 58,
    pace: 1.04,
    icon: 'ion',
    mag: 32,
    reserve: 128,
    delay: 85,
    damage: 22,
    headDamage: 49,
    reload: 1380,
    automatic: true,
    farDamage: 10,
    near: 7,
    far: 37,
    bloom: 0.2,
    spread: 0.075,
    climb: 0.037
  },
  {
    name: 'Longview rifle',
    family: 'Semi-auto',
    trait: 'High ranged damage',
    aimFov: 39,
    pace: 0.96,
    icon: 'ion',
    mag: 10,
    reserve: 50,
    delay: 360,
    damage: 46,
    headDamage: 92,
    reload: 1850,
    automatic: false,
    farDamage: 38,
    near: 15,
    far: 50,
    bloom: 0.22,
    spread: 0.029,
    climb: 0.02
  },
  {
    name: 'Drift SMG',
    family: 'SMG',
    trait: 'Fast movement and reload',
    icon: 'ion',
    mag: 20,
    reserve: 120,
    delay: 104,
    damage: 21,
    headDamage: 46,
    reload: 920,
    automatic: true,
    farDamage: 13,
    near: 5,
    far: 34,
    bloom: 0.12,
    spread: 0.041,
    climb: 0.016,
    aimFov: 60,
    pace: 1.14
  },
  {
    name: 'Breakwater rifle',
    family: 'Main rifle',
    trait: 'Heavy automatic fire',
    icon: 'ion',
    mag: 20,
    reserve: 80,
    delay: 175,
    damage: 37,
    headDamage: 79,
    reload: 2080,
    automatic: true,
    farDamage: 26,
    near: 12,
    far: 46,
    bloom: 0.25,
    spread: 0.064,
    climb: 0.043,
    aimFov: 51,
    pace: 0.92
  },
  {
    name: 'Kestrel repeater',
    family: 'Semi-auto',
    trait: 'Rapid follow-up taps',
    icon: 'ion',
    mag: 18,
    reserve: 90,
    delay: 185,
    damage: 32,
    headDamage: 68,
    reload: 1280,
    automatic: false,
    farDamage: 21,
    near: 8,
    far: 41,
    bloom: 0.13,
    spread: 0.032,
    climb: 0.014,
    aimFov: 48,
    pace: 1.05
  },
  {
    name: 'Harrier scout',
    family: 'Sniper',
    trait: 'Lightweight, fast bolt',
    icon: 'ion',
    mag: 7,
    reserve: 28,
    delay: 780,
    damage: 78,
    headDamage: 142,
    reload: 1850,
    automatic: false,
    farDamage: 65,
    near: 14,
    far: 50,
    bloom: 0.34,
    spread: 0.035,
    climb: 0.037,
    aimFov: 29,
    pace: 1.02
  },
  {
    name: 'Atlas heavy',
    family: 'Sniper',
    trait: 'One body hit inside 25 m',
    icon: 'ion',
    mag: 5,
    reserve: 20,
    delay: 1450,
    damage: 100,
    headDamage: 165,
    reload: 2900,
    automatic: false,
    farDamage: 91,
    near: 25,
    far: 50,
    bloom: 0.65,
    spread: 0.058,
    climb: 0.069,
    aimFov: 18,
    pace: 0.78
  },
  {
    name: 'Combat knife',
    family: 'Melee',
    trait: 'Fastest sprint · 150 backstab',
    icon: 'knife',
    melee: true,
    mag: 0,
    reserve: 0,
    delay: KNIFE_STATS.slashDelay,
    heavyDelay: KNIFE_STATS.heavyDelay,
    damage: KNIFE_STATS.slashDamage,
    headDamage: KNIFE_STATS.heavyBackDamage,
    farDamage: KNIFE_STATS.heavyDamage,
    reload: 0,
    automatic: true,
    near: KNIFE_STATS.slashRange,
    far: KNIFE_STATS.heavyRange,
    bloom: 0,
    spread: 0,
    climb: 0,
    aimFov: 73,
    pace: KNIFE_STATS.pace
  }
]
export const primaries = [2, 4, 3, 6, 0, 5, 7, 8]
export const DEFAULT_PRIMARY = 0
export const ADMIN_ONLY_PRIMARY = null
export const PREMIUM_PRIMARY = null

export function primaryUnlockState(index, ctx = {}) {
  const gun = guns[index]
  const access = gun?.access || 'free'
  if (access === 'admin') {
    const isAdmin = Boolean(ctx?.isAdmin || ctx?.is_admin || ctx?.admin)
    return {
      unlocked: isAdmin,
      access: 'admin',
      badge: 'ADMIN ONLY',
      shortReq: 'Admin Only',
      requirement: isAdmin
        ? 'Unlocked · Admin exclusive rifle'
        : 'Admin only · Granted via Admin Panel'
    }
  }
  if (access === 'premium') {
    if (!isPremiumGatingActive(ctx)) {
      return {
        unlocked: true,
        access: 'premium',
        badge: 'FREE ACCESS',
        shortReq: 'Free Play',
        requirement: 'Unlocked · Premium gate currently open to all players'
      }
    }
    const isPremium = Boolean(
      ctx?.isPremium ||
        ctx?.premium ||
        ctx?.is_premium ||
        ctx?.tierStatus === 'premium' ||
        ctx?.tier_status === 'premium'
    )
    return {
      unlocked: isPremium,
      access: 'premium',
      badge: 'PREMIUM',
      shortReq: 'Premium',
      requirement: isPremium
        ? 'Unlocked with Premium membership'
        : 'Requires Premium membership'
    }
  }
  return {
    unlocked: primaries.includes(index),
    access: 'free',
    badge: '',
    shortReq: 'Standard',
    requirement: 'Standard issue primary'
  }
}
export function isPrimaryUnlocked(index, ctx = {}) {
  return primaries.includes(index) && primaryUnlockState(index, ctx).unlocked
}
export function unlockedPrimaries(ctx = {}) {
  return primaries.filter((i) => isPrimaryUnlocked(i, ctx))
}
export function sanitizeUnlockedPrimary(index, ctx = {}) {
  return isPrimaryUnlocked(index, ctx) ? index : DEFAULT_PRIMARY
}

export const equipped = (p) =>
  p.gun === KNIFE_SLOT ? KNIFE_GUN_INDEX : p.gun === 1 ? 1 : (p.primary ?? DEFAULT_PRIMARY)
export function selectKnife(s, p, knifeId, unlockCtx = null) {
  if (!p) return false
  const clean = sanitizeKnife(knifeId)
  if (unlockCtx && !isKnifeUnlocked(clean, unlockCtx)) return false
  p.knife = clean
  return true
}
export const nextRoundPurchase = (s, p) =>
  s.phase === 'live' || (s.phase === 'countdown' && (p.primaryLost || p.shotWeapon != null))
export function selectPrimary(s, p, index, unlockCtx = null) {
  if (!primaries.includes(index)) return false
  if (unlockCtx && !isPrimaryUnlocked(index, unlockCtx)) return false
  if (nextRoundPurchase(s, p)) {
    p.nextPrimary = index
    return true
  }
  p.nextPrimary = null
  p.primary = index
  if (s.phase === 'countdown') {
    p.mags[0] = guns[index].mag
    p.reserves[0] = guns[index].reserve
  }
  return true
}
export function heatAt(p, now) {
  return Math.max(0, (p.heat || 0) - Math.max(0, now - (p.shotAt ?? now) - 130) * 0.0019)
}
const MOVE_SPREAD = {
  Sidearm: 0.032,
  SMG: 0.036,
  'Main rifle': 0.058,
  'Semi-auto': 0.068,
  Sniper: 0.115
}
const JUMP_SPREAD = {
  Sidearm: 0.068,
  SMG: 0.074,
  'Main rifle': 0.105,
  'Semi-auto': 0.118,
  Sniper: 0.165
}
export function isAirborne(p, s) {
  if (!p || p.swimming || p.towerLadder || p.onLadder || p.inHeli || p.inCableCar || p.inApc)
    return false
  const py = p.y || 0
  let floorY = 0
  if (s?.map === alpine.id) {
    const hit = alpineFloorAt(p.x, p.z, py + 0.08)
    floorY = hit ? hit.y : -Infinity
  } else if (s?.map === blackwater.id) {
    const hit = blackwaterFloorAt(p.x, p.z, py + 0.08)
    floorY = hit ? hit.y : -Infinity
  } else if (s?.map === landing.id) {
    floorY = onTowerDeck(p) ? tower.h : dryLand(p.x, p.z) ? 0 : p.riding ? landing.deckY : -Infinity
  }
  return py > floorY + 0.16 || Math.abs(p.vy || 0) > 0.45
}
export const spreadAt = (gear, heat, focus, crouch, airborne = false, moving = 0) => {
  const base = gear.spread * heat * (focus ? 0.63 : 1) * (crouch ? 0.8 : 1)
  const moveAmt = typeof moving === 'number' ? clamp(moving, 0, 1) : moving ? 1 : 0
  const strideScale = crouch ? 0.42 : focus ? 0.58 : 1
  const movePenalty =
    moveAmt > 0 ? (MOVE_SPREAD[gear.family] ?? 0.058) * moveAmt * strideScale : 0
  if (airborne) {
    const jumpFloor = JUMP_SPREAD[gear.family] ?? 0.105
    return (jumpFloor + movePenalty * 0.35 + gear.spread * heat * 1.45) * (focus ? 0.85 : 1)
  }
  if (movePenalty > 0) {
    return movePenalty + base * (1 + 0.35 * moveAmt * strideScale)
  }
  return base
}
const MOVE_SPEEDS = {
  stand: { fwd: 5.45, back: 4.45, side: 4.25 },
  focus: { fwd: 2.7, back: 2.35, side: 2.25 },
  crouch: { fwd: 2.05, back: 1.9, side: 1.85 }
}
function smoothVel(v, target, accelRate, reverseRate, stopRate, dt) {
  let rate = accelRate
  if (Math.abs(target) < 0.02 || (v * target > 0 && Math.abs(target) < Math.abs(v))) {
    rate = stopRate
  } else if (v * target < -0.04) {
    rate = reverseRate
  }
  const alpha = 1 - Math.exp(-Math.max(0.5, rate) * dt)
  const next = v + (target - v) * alpha
  if (Math.abs(target) < 0.02 && Math.abs(next) < 0.04) return 0
  return next
}
export function moveSpeedFactor(p, s, focus = false) {
  if (
    !p ||
    (s && !canWalk(s)) ||
    p.driving ||
    p.piloting ||
    p.swimming ||
    p.inHeli ||
    p.inCableCar ||
    p.inApc ||
    p.towerLadder ||
    p.onLadder
  )
    return 0
  const speed = Math.hypot(p.vx || 0, p.vz || 0)
  if (speed <= 0.32) return 0
  const pace = guns[equipped(p)]?.pace ?? 1
  const aiming = focus && p.gun !== KNIFE_SLOT
  const top = (p.crouch ? MOVE_SPEEDS.crouch.fwd : aiming ? MOVE_SPEEDS.focus.fwd : 4.85) * pace
  return clamp((speed - 0.32) / Math.max(0.4, top - 0.32), 0, 1)
}
export function damageAt(gear, distance, head) {
  const fraction = clamp((distance - gear.near) / (gear.far - gear.near), 0, 1)
  const body = gear.damage + fraction * (gear.farDamage - gear.damage)
  return Math.round(body * (head ? gear.headDamage / gear.damage : 1))
}
export function weaponMetrics(g) {
  if (g.melee) {
    return [
      {
        id: 'damage',
        label: 'Slash / Back',
        score: 84,
        text: `${KNIFE_STATS.slashDamage} / ${KNIFE_STATS.heavyBackDamage} BACK`
      },
      {
        id: 'rate',
        label: 'Swing Speed',
        score: 86,
        text: `${(KNIFE_STATS.slashDelay / 1000).toFixed(2)}s / ${(KNIFE_STATS.heavyDelay / 1000).toFixed(2)}s`
      },
      {
        id: 'range',
        label: 'Reach',
        score: 38,
        text: `${KNIFE_STATS.slashRange.toFixed(1)}–${KNIFE_STATS.heavyRange.toFixed(1)}m`
      },
      {
        id: 'control',
        label: 'Heavy Stab',
        score: 94,
        text: `${KNIFE_STATS.heavyDamage} / ${KNIFE_STATS.heavyHeadDamage} HS`
      },
      {
        id: 'mobility',
        label: 'Mobility',
        score: 100,
        text: `${Math.round(g.pace * 100)}%`
      }
    ]
  }
  const rpm = Math.round(60000 / g.delay)
  const damageScore = Math.min(100, Math.round((g.damage / 100) * 100))
  const rateScore = Math.min(100, Math.round(Math.pow(rpm / 720, 0.62) * 100))
  const rangeScore = Math.min(
    100,
    Math.round(((g.far / 50) * 0.55 + (g.farDamage / Math.max(1, g.damage)) * 0.45) * 100)
  )
  const controlRaw =
    1 - Math.min(1, (g.spread / 0.085) * 0.45 + (g.bloom / 0.65) * 0.3 + (g.climb / 0.07) * 0.25)
  const controlScore = Math.max(12, Math.min(98, Math.round(controlRaw * 100)))
  const mobilityScore = Math.max(18, Math.min(100, Math.round(((g.pace - 0.65) / 0.52) * 100)))
  return [
    { id: 'damage', label: 'Damage', score: damageScore, text: `${g.damage} / ${g.headDamage} HS` },
    {
      id: 'rate',
      label: 'Fire Rate',
      score: rateScore,
      text: g.family === 'Sniper' ? `${(g.delay / 1000).toFixed(2)}s bolt` : `${rpm} RPM`
    },
    { id: 'range', label: 'Range', score: rangeScore, text: `${g.near}–${g.far}m` },
    {
      id: 'control',
      label: 'Control',
      score: controlScore,
      text: g.automatic ? 'Full-Auto' : g.family === 'Sniper' ? 'Bolt' : 'Semi-Auto'
    },
    { id: 'mobility', label: 'Mobility', score: mobilityScore, text: `${Math.round(g.pace * 100)}%` }
  ]
}

export const WEAPON_COMPONENTS = Object.freeze({
  0: Object.freeze([
    Object.freeze({ slot: 'Optic', name: 'Dovetail Open Reflex', detail: '1.25× Side-Rail AK Sight' }),
    Object.freeze({ slot: 'Barrel', name: '16" AK Barrel · Slant Brake', detail: '45° Gas Block · Hooded Front Sight' }),
    Object.freeze({ slot: 'Action', name: 'Long-Stroke Gas Piston', detail: '444 RPM · Reciprocating AK Bolt' }),
    Object.freeze({ slot: 'Mag & Grip', name: '24-Rd Ribbed Steel Banana', detail: 'Walnut Stock & Wood Handguard' })
  ]),
  1: Object.freeze([
    Object.freeze({ slot: 'Optic', name: 'Tritium 3-Dot Irons', detail: 'High-Contrast Backup Sight' }),
    Object.freeze({ slot: 'Barrel', name: '4.5" Match Steel Crown', detail: 'Compact Sidearm Slide' }),
    Object.freeze({ slot: 'Action', name: 'Crisp Single-Action', detail: '250 RPM · 80 Headshot' }),
    Object.freeze({ slot: 'Mag & Grip', name: '12-Rd Flush Magazine', detail: '1.05s Swap · Stippled Grip' })
  ]),
  2: Object.freeze([
    Object.freeze({ slot: 'Optic', name: 'Micro Reflex Dot', detail: '1.15× Fast Target Acquire' }),
    Object.freeze({ slot: 'Barrel', name: 'Shrouded CQB Barrel', detail: 'Ported Muzzle Compensator' }),
    Object.freeze({ slot: 'Action', name: 'High-Cyclic Blowback', detail: '706 RPM · Fastest Fire Rate' }),
    Object.freeze({ slot: 'Mag & Grip', name: '32-Rd Extended Stick', detail: '1.38s Reload · Folding Stock' })
  ]),
  3: Object.freeze([
    Object.freeze({ slot: 'Optic', name: 'ACOG 2.4× Prism', detail: 'Long-Range Etched Reticle' }),
    Object.freeze({ slot: 'Barrel', name: '20" Heavy Marksman', detail: 'Linear Precision Brake' }),
    Object.freeze({ slot: 'Action', name: 'Match Semi-Auto Trigger', detail: '167 RPM · 92 Headshot' }),
    Object.freeze({ slot: 'Mag & Grip', name: '10-Rd Precision Box', detail: 'Cheek-Riser Marksman Stock' })
  ]),
  4: Object.freeze([
    Object.freeze({ slot: 'Optic', name: 'Low-Pro CQB Dot', detail: '1.1× Wide-FOV Snap Sight' }),
    Object.freeze({ slot: 'Barrel', name: 'Ultralight PDW Barrel', detail: 'Minimal Cone Flash Hider' }),
    Object.freeze({ slot: 'Action', name: 'Featherweight Blowback', detail: '577 RPM · Ultra Low Bloom' }),
    Object.freeze({ slot: 'Mag & Grip', name: '20-Rd Quick-Drop Mag', detail: '0.92s Reload · 114% Strafe Pace' })
  ]),
  5: Object.freeze([
    Object.freeze({ slot: 'Optic', name: 'Tactical 1.35× Holo', detail: 'Reinforced Armored Hood' }),
    Object.freeze({ slot: 'Barrel', name: 'Heavy Free-Float Barrel', detail: 'Dual-Baffle Recoil Brake' }),
    Object.freeze({ slot: 'Action', name: 'Heavy Automatic Bolt', detail: '343 RPM · 37 High Impact' }),
    Object.freeze({ slot: 'Mag & Grip', name: '20-Rd Steel Battle Mag', detail: 'Polymer Battle Rifle Chassis' })
  ]),
  6: Object.freeze([
    Object.freeze({ slot: 'Optic', name: '1.5× Recon Reflex', detail: 'Clean Mid-Range Tracking' }),
    Object.freeze({ slot: 'Barrel', name: '16" Fluted Carbine', detail: 'Low-Climb Compensator' }),
    Object.freeze({ slot: 'Action', name: 'Rapid-Tap Semi-Auto', detail: '324 RPM · Tight Reset' }),
    Object.freeze({ slot: 'Mag & Grip', name: '18-Rd Compact Mag', detail: '1.28s Reload · 105% Mobility' })
  ]),
  7: Object.freeze([
    Object.freeze({ slot: 'Optic', name: 'Scout 4.5× Variable', detail: 'Fast-ADS Ballistic Glass' }),
    Object.freeze({ slot: 'Barrel', name: 'Carbon-Wrapped Fluted', detail: 'Titanium Thread Brake' }),
    Object.freeze({ slot: 'Action', name: 'Straight-Pull Fast Bolt', detail: '0.78s Cycle · 142 Headshot' }),
    Object.freeze({ slot: 'Mag & Grip', name: '7-Rd Lightweight Mag', detail: 'Skeleton Carbon Chassis' })
  ]),
  8: Object.freeze([
    Object.freeze({ slot: 'Optic', name: 'Long-Range 8× Scope', detail: 'Anti-Materiel Precision Glass' }),
    Object.freeze({ slot: 'Barrel', name: '28" .50 Heavy Barrel', detail: 'Twin-Chamber Tank Brake' }),
    Object.freeze({ slot: 'Action', name: 'Magnum Heavy Bolt', detail: '1.45s Cycle · 1-Hit ≤ 25m' }),
    Object.freeze({ slot: 'Mag & Grip', name: '5-Rd .50 Match Box', detail: 'Heavy Bipod Recoil Chassis' })
  ])
})

const KNIFE_GRIP_LABELS = Object.freeze({
  karambit: 'Reverse Ring · Spinning Trick',
  butterfly: 'Dual-Channel Latch · Balisong Fan',
  kunai: 'Pommel Ring · Wrist Spin',
  stiletto: 'Switchblade Bolster · Flick Open',
  tanto: 'Wrapped Tsuka · Edge Roll',
  heavy: 'Full-Tang Kukri · Heavy Cleave',
  sovereign: 'Orbital Core · Gravity Flourish',
  tactical: 'Ribbed G10 Tang · Tactical Flip'
})

export function weaponComponents(index, knifeObj = null) {
  if (knifeObj) {
    const gripLabel = KNIFE_GRIP_LABELS[knifeObj.inspectStyle] || KNIFE_GRIP_LABELS.tactical
    return [
      { slot: 'Blade Profile', name: knifeObj.design, detail: knifeObj.shortName || knifeObj.name },
      { slot: 'Finish / Alloy', name: knifeObj.skin, detail: `${knifeObj.rarity?.toUpperCase() || 'STANDARD'} Coating` },
      { slot: 'Grip & Flourish', name: gripLabel, detail: 'Key T Inspect · 3-Hit Combo' },
      {
        slot: 'Combat Specs',
        name: `${KNIFE_STATS.slashDamage} Slash · ${KNIFE_STATS.heavyBackDamage} Backstab`,
        detail: `${KNIFE_STATS.slashRange.toFixed(1)}–${KNIFE_STATS.heavyRange.toFixed(1)}m Reach · 122% Sprint`
      }
    ]
  }
  return WEAPON_COMPONENTS[index] || WEAPON_COMPONENTS[DEFAULT_PRIMARY]
}

const cover = (x, z, w, d, h, paint, landmark) => ({ x, z, w, d, h, paint, landmark })
export const covers = [
  ...[-1, 1].flatMap((side) =>
    [-7.5, 7.5].map((x) =>
      cover(x, side * 17.6, 7.4, 2.1, 3.15, side > 0 ? 'oxide' : 'teal', 'bay')
    )
  ),
  cover(0, 0, 7.2, 3.2, 3.15, 'bone', 'dispatch'),
  cover(-9.2, 4.2, 3.3, 9.4, 3.15, 'teal'),
  cover(9.2, -4.2, 3.3, 9.4, 3.15, 'oxide'),
  cover(-11.6, -10.3, 9, 3.3, 3.15, 'oxide'),
  cover(11.6, 10.3, 9, 3.3, 3.15, 'teal'),
  cover(-3.1, -8.1, 2.4, 2.4, 1.45, 'crate'),
  cover(3.1, 8.1, 2.4, 2.4, 1.45, 'crate'),
  cover(-13.6, -1.7, 2.4, 2.4, 2.5, 'crate'),
  cover(13.6, 1.7, 2.4, 2.4, 2.5, 'crate', 'power'),
  cover(-8.8, 13.5, 4.8, 1.65, 1.45, 'barrier'),
  cover(8.8, -13.5, 4.8, 1.65, 1.45, 'barrier')
]
const drydock = { id: 'drydock', name: 'Drydock', ...yard, covers, teams, swapAfter: 4, winScore: WIN_SCORE }
export const arenaMap = (id) =>
  id === landing.id
    ? landing
    : id === blacktop.id
      ? blacktop
      : id === alpine.id
        ? alpine
        : id === blackwater.id
          ? blackwater
          : drydock
export function teamDisplayName(s, team) {
  const map = arenaMap(s?.map)
  const idx = team ? 1 : 0
  if (map.id === 'drydock') return map.teams[idx]
  return s?.sidesSwapped ? map.teams[1 - idx] : map.teams[idx]
}
export function displaySides(s) {
  const swapped = !!s?.sidesSwapped
  const leftTeam = swapped ? 1 : 0
  const rightTeam = swapped ? 0 : 1
  const score = s?.score || [0, 0]
  return [
    { team: leftTeam, label: teamDisplayName(s, leftTeam), score: score[leftTeam] ?? 0 },
    { team: rightTeam, label: teamDisplayName(s, rightTeam), score: score[rightTeam] ?? 0 }
  ]
}
export const canWalk = (s) =>
  s.phase === 'live' || (s.map === landing.id && s.phase === 'countdown')
export function openFloor(x, z, id, y = 0) {
  const map = arenaMap(id)
  if (map === alpine) return alpineOpen(x, z, y)
  if (map === blackwater) return blackwaterOpen(x, z, y)
  const r = 0.34
  const minX = map.minX ?? -map.x,
    maxX = map.maxX ?? map.x,
    minZ = map.minZ ?? -map.z,
    maxZ = map.maxZ ?? map.z
  return (
    x > minX + r &&
    x < maxX - r &&
    z > minZ + r &&
    z < maxZ - r &&
    !map.covers.some(
      (b) =>
        !(b === tower && y >= tower.h - 0.04) &&
        Math.abs(x - b.x) < b.w / 2 + r &&
        Math.abs(z - b.z) < b.d / 2 + r
    )
  )
}
export function newMatch(id, options = {}) {
  const mode = options?.mode === 'competitive' ? 'competitive' : 'friendly'
  const rules = sanitizeRules(options?.rules, mode === 'competitive')
  const compFill = mode === 'competitive' && Boolean(options?.compFill)
  return {
    map: arenaMap(id).id,
    mode,
    rules,
    compFill,
    compStartedAt: compFill && Number.isFinite(options?.compStartedAt) ? options.compStartedAt : null,
    compWaves: 0,
    phase: 'lobby',
    round: 0,
    score: [0, 0],
    attackTeam: 0,
    sidesSwapped: false,
    roundReason: '',
    until: 0,
    winner: -1,
    settlement: null,
    grenades: [],
    smokes: [],
    nadeSeq: 0,
    nadeAt: 0,
    players: []
  }
}
export function spawnHeading(x, team) {
  const exitX = (Math.abs(x) < 7.5 ? -1 : 1) * Math.sign(x) * 3.6
  return Math.atan2(-exitX, team ? -2.2 : 2.2)
}
function spawn(p, s, now) {
  if (p.nextPrimary != null) p.primary = p.nextPrimary
  p.nextPrimary = null
  const primary = primaries.includes(p.primary) ? p.primary : DEFAULT_PRIMARY
  p.primary = primary
  const effectiveTeam = s.sidesSwapped ? 1 - p.team : p.team
  const side = effectiveTeam ? -1 : 1
  const x = spawnLanes[Math.floor(p.slot / teams.length)]
  const maxHp = s.rules?.maxHp || 100
  const startGun = s.rules?.weapons === 'sidearm' ? 1 : 0
  Object.assign(p, {
    x,
    y: 0,
    z: (yard.z - 3.2) * side,
    yaw: spawnHeading(x, effectiveTeam),
    pitch: -0.009,
    crouch: false,
    vx: 0,
    vy: 0,
    vz: 0,
    turnLoad: 0,
    lastSideDir: 0,
    lastFwdDir: 0,
    hp: maxHp,
    gun: startGun,
    mags: [guns[primary].mag, guns[1].mag],
    reserves: [guns[primary].reserve, guns[1].reserve],
    heat: 0,
    shotAt: 0,
    shotWeapon: null,
    meleeAt: 0,
    meleeHeavy: false,
    meleeSeq: 0,
    reloadAt: 0,
    nextShot: 0,
    trigger: false,
    altTrigger: false,
    nades: defaultGrenades(),
    nextNadeAt: 0,
    throwAt: 0,
    throwType: null,
    flashAt: 0,
    flashUntil: 0,
    flashPeak: 0,
    ...(s.map === landing.id
      ? {
          ...seaSpawn(p, s, now),
          primaryLost: false,
          waterEntry: null,
          towerLadder: false,
          fallHit: null,
          onLadder: false,
          floatAt: null,
          swimVx: 0,
          swimVz: 0
        }
      : s.map === blacktop.id
        ? {
            ...blacktopSpawn(p, s, now),
            riding: false,
            driving: false,
            swimming: false,
            primaryLost: false
          }
        : s.map === alpine.id
          ? {
              ...alpineSpawn(p, s, now),
              fallHit: null
            }
          : s.map === blackwater.id
            ? {
                ...blackwaterSpawn(p, s, now),
                fallHit: null
              }
            : {})
  })
}
function freeTeamSlot(players, team) {
  return crewNames.findIndex(
    (_, slot) => slot % teams.length === team && !players.some((p) => p.slot === slot)
  )
}
export function addFighter(
  s,
  id,
  now = s.arrival == null ? 0 : s.arrival - landing.approach,
  requestedName,
  requestedTeam,
  meta = {}
) {
  const counts = [0, 0]
  for (const p of s.players) counts[p.team]++
  let team = requestedTeam ?? (counts[0] <= counts[1] ? 0 : 1)
  if (team !== 0 && team !== 1) return null
  let slot = freeTeamSlot(s.players, team)
  if (slot < 0 && requestedTeam == null) {
    team = 1 - team
    slot = freeTeamSlot(s.players, team)
  }
  if (slot < 0 || s.players.some((p) => p.id === id)) return null
  const base =
    typeof requestedName === 'string'
      ? [
          ...requestedName
            .normalize('NFC')
            .replace(/[\p{Cc}\p{Cf}]/gu, '')
            .replace(/\s+/g, ' ')
            .trim()
        ]
          .slice(0, 20)
          .join('')
      : ''
  let display = base
  for (
    let i = 2;
    display && s.players.some((p) => p.name.toLowerCase() === display.toLowerCase());
    i++
  )
    display = base + ' ' + i
  const name =
    display || [crewNames[slot], ...crewNames].find((n) => !s.players.some((p) => p.name === n))
  const rp = Math.max(0, Math.round(Number.isFinite(meta?.rp) ? meta.rp : DEFAULT_RP))
  const rank = rankForRp(rp)
  const p = {
    id,
    key: typeof meta?.key === 'string' ? meta.key : '',
    slot,
    team,
    name,
    rp,
    rank: rank.label,
    tier: rank.id,
    finish: typeof meta?.finish === 'string' ? meta.finish : 'steel',
    knife: sanitizeKnife(meta?.knife),
    primary: primaries.includes(meta?.primary) ? meta.primary : DEFAULT_PRIMARY,
    title: typeof meta?.title === 'string' ? meta.title : 'contender',
    ready: true,
    frags: 0,
    deaths: 0,
    elimRpSum: 0,
    elimCount: 0,
    ack: 0
  }
  spawn(p, s, now)
  if (s.phase !== 'countdown' || s.map === landing.id) p.hp = 0
  s.hostId ??= id
  s.players.push(p)
  return p
}
export const botLevels = ['easy', 'medium', 'hard']
const botNames = ['Rook', 'Finch', 'Pike', 'Sable', 'Wren', 'Mako', 'Ash', 'Kite']
export function setRules(s, actor, patch) {
  if (s.mode === 'competitive' || !['lobby', 'finished'].includes(s.phase)) return false
  if (actor && s.hostId && s.hostId !== actor.id) return false
  s.rules = sanitizeRules({ ...(s.rules || {}), ...(patch || {}) }, false)
  return true
}
export function configureSquads(s, actor, change, now) {
  if (!actor || !change) return false
  if (s.mode === 'competitive') return false
  if (change.t === 'rules' && change.rules && typeof change.rules === 'object') {
    return setRules(s, actor, change.rules)
  }
  if (change.t === 'botLevel') {
    if (s.hostId !== actor.id || !botLevels.includes(change.level)) return false
    for (const p of s.players) if (p.bot) p.bot = change.level
    return true
  }
  if (s.phase !== 'lobby' && s.phase !== 'finished') return false
  if (change.t === 'team') {
    if (![0, 1].includes(change.team) || actor.team === change.team) return false
    const slot = freeTeamSlot(s.players, change.team)
    if (slot < 0) return false
    Object.assign(actor, { team: change.team, slot })
    return true
  }
  if (s.hostId !== actor.id) return false
  if (change.t === 'addBot') {
    if (!botLevels.includes(change.level) || ![0, 1].includes(change.team)) return false
    const slot = freeTeamSlot(s.players, change.team)
    if (slot < 0) return false
    const bot = addFighter(s, 'bot-' + slot, now, botNames[slot], change.team)
    if (!bot) return false
    bot.bot = change.level
    return true
  }
  if (change.t === 'removeBot' && s.players.some((p) => p.id === change.id && p.bot)) {
    removeFighter(s, change.id, now)
    return true
  }
  return false
}
function beginRound(s, now) {
  s.phase = 'countdown'
  s.round++
  s.roundStarted = now
  s.roundReason = ''
  if (s.map === landing.id) {
    const swapped = Math.floor((s.round - 1) / landing.swapAfter) % 2 === 1
    s.sidesSwapped = swapped
    s.attackTeam = swapped ? 1 : 0
    s.until = now + landing.approach
    s.arrival = s.until
    s.boat = newBoat(now)
    s.heli = null
    s.bomb = null
  } else if (s.map === blacktop.id) {
    const swapped = Math.floor((s.round - 1) / blacktop.swapAfter) % 2 === 1
    s.sidesSwapped = swapped
    s.attackTeam = swapped ? 1 : 0
    s.until =
      now +
      (s.round > 1 && (s.round - 1) % blacktop.swapAfter === 0
        ? BLACKTOP_SWAP_COUNTDOWN_MS
        : BLACKTOP_COUNTDOWN_MS)
    s.boat = null
    s.heli = newHeli(s.round, now)
    s.bomb = newBomb()
  } else if (s.map === alpine.id) {
    const swapped = Math.floor((s.round - 1) / alpine.swapAfter) % 2 === 1
    s.sidesSwapped = swapped
    s.attackTeam = swapped ? 1 : 0
    s.until = now + alpineIntroDuration(s.round)
    s.arrival = s.until
    s.boat = null
    s.heli = null
    s.bomb = newBomb()
  } else if (s.map === blackwater.id) {
    const swapped = Math.floor((s.round - 1) / blackwater.swapAfter) % 2 === 1
    s.sidesSwapped = swapped
    s.attackTeam = swapped ? 1 : 0
    s.until = now + blackwaterIntroDuration(s.round)
    s.arrival = s.until
    s.boat = null
    s.heli = null
    s.bomb = newBomb()
  } else {
    const swapped = Math.floor((s.round - 1) / drydock.swapAfter) % 2 === 1
    s.sidesSwapped = swapped
    s.attackTeam = swapped ? 1 : 0
    s.until = now + DRYDOCK_COUNTDOWN_MS
    s.boat = null
    s.heli = null
    s.bomb = null
  }
  s.winner = -1
  s.grenades = []
  s.smokes = []
  s.nadeAt = now
  for (const p of s.players) spawn(p, s, now)
}
export function forceStart(s, now) {
  if (
    !['lobby', 'finished'].includes(s.phase) ||
    !s.players.some((p) => p.team === 0) ||
    !s.players.some((p) => p.team === 1)
  )
    return false
  s.score = [0, 0]
  s.round = 0
  s.attackTeam = 0
  s.sidesSwapped = false
  s.roundReason = ''
  s.settlement = null
  for (const p of s.players) {
    p.frags = p.deaths = 0
    p.elimRpSum = p.elimCount = 0
    p.plants = p.defuses = 0
  }
  beginRound(s, now)
  return true
}
export function startMatch(s, host, now) {
  if (!host || host.id !== s.hostId || host.bot) return
  forceStart(s, now)
}
function endRound(s, winner, now, reason = '') {
  const isHeliMap = s.map === blacktop.id
  const winScore = isHeliMap ? blacktop.winScore : s.rules?.winScore || WIN_SCORE
  s.winner = winner
  s.roundReason = reason
  if (winner >= 0) s.score[winner]++
  if (s.score.includes(winScore)) {
    s.phase = 'finished'
    s.winner = s.score[0] === s.score[1] ? -1 : Number(s.score[1] > s.score[0])
    s.until = 0
  } else {
    s.phase = 'result'
    s.until = now + ROUND_RESULT_MS
  }
}
function checkBlacktopRound(s, now) {
  if (s.phase !== 'live' || !s.bomb) return
  const atk = s.attackTeam ?? 0,
    def = 1 - atk
  const bomb = s.bomb,
    heli = s.heli
  if (bomb.state === 'defused') {
    endRound(s, def, now, 'Bomb detached by defenders')
    return
  }
  if (bomb.state === 'planted' && now >= bomb.detonateAt) {
    bomb.state = 'detonated'
    if (heli?.extracted && (heli.extractedCount || 0) > 0) {
      endRound(s, atk, now, 'Bomb detonated · Squad extracted')
    } else {
      endRound(s, -1, now, 'Bomb detonated · No extraction (0–0)')
    }
    return
  }
  const liveAtk = s.players.filter((p) => p.team === atk && p.hp > 0)
  const liveDef = s.players.filter((p) => p.team === def && p.hp > 0)
  if (bomb.state === 'carried') {
    // Eliminating all defenders alone does NOT win: attackers must still plant and extract!
    // If all attackers die before planting, defenders win 1 point.
    if (liveAtk.length === 0) {
      endRound(s, def, now, 'Attackers eliminated before plant')
    }
    return
  }
  if (bomb.state === 'planted') {
    const liveGroundAtk = liveAtk.filter((p) => !p.extracted)
    if (liveDef.length === 0 && (heli?.extracted || liveGroundAtk.length === 0)) {
      bomb.detonateAt = Math.min(bomb.detonateAt, now + 2200)
    }
  }
}
function checkAlpineRound(s, now) {
  if (s.phase !== 'live' || !s.bomb) return
  const atk = s.attackTeam ?? 0,
    def = 1 - atk
  const bomb = s.bomb
  if (bomb.state === 'defused') {
    endRound(s, def, now, 'C4 detached by defenders')
    return
  }
  if (bomb.state === 'planted' && now >= bomb.detonateAt) {
    bomb.state = 'detonated'
    endRound(s, atk, now, 'C4 detonated · Facility breached')
    return
  }
  const liveAtk = s.players.filter((p) => p.team === atk && p.hp > 0)
  const liveDef = s.players.filter((p) => p.team === def && p.hp > 0)
  if (bomb.state === 'carried') {
    if (liveAtk.length === 0) {
      endRound(s, def, now, 'Attackers eliminated')
    } else if (liveDef.length === 0) {
      endRound(s, atk, now, 'Defenders eliminated')
    }
    return
  }
  if (bomb.state === 'planted' && liveDef.length === 0) {
    endRound(s, atk, now, 'Defenders eliminated · C4 armed')
  }
}
function checkSurvivors(s, now) {
  if (!canWalk(s)) return
  if (s.map === blacktop.id) {
    checkBlacktopRound(s, now)
    return
  }
  if (s.map === alpine.id || s.map === blackwater.id) {
    checkAlpineRound(s, now)
    return
  }
  const live = s.players.filter((p) => p.hp > 0)
  if (!live.some((p) => p.team === 0) || !live.some((p) => p.team === 1))
    endRound(s, live[0]?.team ?? -1, now)
}
export function removeFighter(s, id, now) {
  const hadBots = s.players.some((p) => p.bot)
  if (s.boat?.driver === id) s.boat.driver = null
  if (s.heli?.pilot === id) s.heli.pilot = null
  if (s.bomb?.planterId === id) {
    s.bomb.planterId = null
    s.bomb.plantProgress = 0
  }
  if (s.bomb?.defuserId === id) {
    s.bomb.defuserId = null
    s.bomb.defuseProgress = 0
  }
  s.players = s.players.filter((p) => p.id !== id)
  const human = s.players.find((p) => !p.bot)
  if (s.hostId === id) s.hostId = human?.id ?? null
  if (!human && s.compFill) {
    Object.assign(s, { ...newMatch(s.map, { mode: s.mode, rules: s.rules, compFill: true }), arrival: null, players: [] })
    return
  }
  if (!human || !s.players.some((p) => p.team === 0) || !s.players.some((p) => p.team === 1)) {
    const mode = s.mode,
      rules = s.rules,
      compFill = s.compFill,
      compStartedAt = s.compStartedAt,
      compWaves = s.compWaves
    Object.assign(s, {
      ...newMatch(s.map, { mode, rules, compFill }),
      compStartedAt: human ? compStartedAt : null,
      compWaves: human ? compWaves : 0,
      arrival: null,
      players: s.players
    })
    for (const p of s.players)
      Object.assign(p, { ready: true, hp: 0, frags: 0, deaths: 0, elimRpSum: 0, elimCount: 0 })
    if (hadBots || compFill) return
    // Split the remaining teammates so they can ready up again.
    for (const other of s.players.slice(Math.ceil(s.players.length / 2))) {
      other.team = 1 - s.players[0].team
      other.slot = freeTeamSlot(s.players, other.team)
    }
  } else {
    checkSurvivors(s, now)
  }
}

const competitiveCallsigns = [
  'Vex',
  'Kira',
  'Mako',
  'Nyx',
  'Talon',
  'Sable',
  'Cinder',
  'Zara',
  'Juno',
  'Echo',
  'Rio',
  'Vega',
  'Skye',
  'Dex',
  'Kestrel',
  'Bram',
  'Flux',
  'Lira',
  'Orin',
  'Tessa',
  'Kade',
  'Mina',
  'Soren',
  'Nadia'
]

function addRankedBot(s, team, now) {
  const slot = freeTeamSlot(s.players, team)
  if (slot < 0) return null
  const humans = s.players.filter((p) => !p.bot)
  const avgRp = humans.length
    ? Math.round(humans.reduce((sum, p) => sum + (p.rp ?? DEFAULT_RP), 0) / humans.length)
    : DEFAULT_RP
  const offsets = [-120, 140, -60, 180, -90, 90, -40, 210]
  const rp = clamp(avgRp + (offsets[slot % offsets.length] || 0), 120, 3400)
  const rank = rankForRp(rp)
  const seed = Math.abs((s.compStartedAt || 0) + slot * 7 + (s.compBotSeq || 0) * 13)
  let name = null
  for (let i = 0; i < competitiveCallsigns.length; i++) {
    const cand = competitiveCallsigns[(seed + i) % competitiveCallsigns.length]
    if (!s.players.some((p) => p.name.toLowerCase() === cand.toLowerCase())) {
      name = cand
      break
    }
  }
  name ||= competitiveCallsigns[slot % competitiveCallsigns.length]
  const bot = addFighter(
    s,
    'comp-' + slot + '-' + (s.compBotSeq = (s.compBotSeq || 0) + 1),
    now,
    name,
    team,
    {
      rp,
      finish: FINISHES[Math.min(FINISHES.length - 1, rank.index)].id,
      knife:
        KNIVES.filter((k) => k.unlock?.type !== 'special' && isKnifeUnlocked(k, { peakRp: rp, matches: 50 }))[
          seed %
            Math.max(
              1,
              KNIVES.filter((k) => k.unlock?.type !== 'special' && isKnifeUnlocked(k, { peakRp: rp, matches: 50 }))
                .length
            )
        ]?.id || DEFAULT_KNIFE_ID,
      title: TITLES[Math.min(TITLES.length - 1, rank.index)].id
    }
  )
  if (!bot) return null
  bot.bot = botLevelForRp(rp)
  return bot
}

export function replaceBotForHuman(s, preferredTeam, now) {
  if (s.mode !== 'competitive') return false
  const bots = s.players.filter((p) => p.bot)
  if (!bots.length) return false
  const target =
    (preferredTeam === 0 || preferredTeam === 1
      ? bots.find((b) => b.team === preferredTeam)
      : null) ||
    bots.sort((a, b) => {
      const aTeamBots = bots.filter((x) => x.team === a.team).length
      const bTeamBots = bots.filter((x) => x.team === b.team).length
      return bTeamBots - aTeamBots
    })[0]
  if (!target) return false
  s.players = s.players.filter((p) => p.id !== target.id)
  if (s.phase === 'live') checkSurvivors(s, now)
  return true
}

export function nextCompetitiveFillAt(s) {
  if (
    s.mode !== 'competitive' ||
    !s.compFill ||
    s.phase === 'finished' ||
    !s.compStartedAt ||
    !s.players.some((p) => !p.bot) ||
    s.players.length >= crewNames.length
  )
    return 0
  const waves = s.compWaves || 0
  const firstAt = s.compStartedAt + COMP_NO_BOT_MS
  const gapFillAt = s.compStartedAt + COMP_FILL_GAPS_MS
  if (waves === 0) return firstAt
  const nextWaveAt = firstAt + waves * COMP_BOT_INTERVAL_MS
  return Math.min(nextWaveAt, gapFillAt)
}

export function advanceCompetitiveFill(s, now) {
  if (s.mode !== 'competitive' || !s.compFill || s.phase === 'finished') return false
  if (!s.players.some((p) => !p.bot)) return false
  if (s.compStartedAt == null) s.compStartedAt = now
  s.compWaves ??= 0
  const elapsed = now - s.compStartedAt
  // First 30 seconds: no new bots.
  if (elapsed < COMP_NO_BOT_MS) return false

  let changed = false
  if (elapsed >= COMP_FILL_GAPS_MS) {
    // After 1 minute and 20 seconds: directly fill all remaining gaps with bots.
    while (s.players.length < crewNames.length) {
      const c0 = s.players.filter((p) => p.team === 0).length
      const c1 = s.players.filter((p) => p.team === 1).length
      const team = c0 <= c1 ? 0 : 1
      if (!addRankedBot(s, team, now)) break
      changed = true
    }
    const targetWaves = 1 + Math.floor((elapsed - COMP_NO_BOT_MS) / COMP_BOT_INTERVAL_MS)
    if (s.compWaves < targetWaves) s.compWaves = targetWaves
    if (s.phase === 'lobby' && s.players.some((p) => p.team === 0) && s.players.some((p) => p.team === 1)) {
      forceStart(s, now)
      changed = true
    }
  } else {
    // After the first 30 seconds, every 50 seconds add one bot to each team.
    const targetWaves = 1 + Math.floor((elapsed - COMP_NO_BOT_MS) / COMP_BOT_INTERVAL_MS)
    while (s.compWaves < targetWaves) {
      if (addRankedBot(s, 0, now)) changed = true
      if (addRankedBot(s, 1, now)) changed = true
      s.compWaves++
    }
  }
  return changed
}

function recordElimination(s, killer, victim) {
  victim.deaths++
  if (s.heli?.pilot === victim.id) {
    s.heli.pilot = null
    victim.piloting = false
  }
  victim.inHeli = false
  if (s.bomb?.planterId === victim.id) {
    s.bomb.planterId = null
    s.bomb.plantProgress = 0
  }
  if (s.bomb?.defuserId === victim.id) {
    s.bomb.defuserId = null
    s.bomb.defuseProgress = 0
  }
  if (killer && victim.team !== killer.team) {
    killer.frags++
    killer.elimRpSum = (killer.elimRpSum || 0) + (victim.rp ?? DEFAULT_RP)
    killer.elimCount = (killer.elimCount || 0) + 1
  }
}

function floorYAt(mapId, x, z, curY = 0) {
  if (mapId === alpine.id) {
    const hit = alpineFloorAt(x, z, curY + 0.15)
    return hit ? hit.y : ALPINE_Y_LOW
  }
  if (mapId === blackwater.id) {
    const hit = blackwaterFloorAt(x, z, curY + 0.15)
    return hit ? hit.y : BLACKWATER_Y_GROUND
  }
  if (mapId === landing.id) {
    if (onTowerDeck({ x, y: curY, z })) return tower.h
    return dryLand(x, z) ? 0 : landing.water
  }
  return 0
}

const nadeContext = {
  arenaMap,
  mapBoxes,
  wallDistance,
  lookVector,
  eyeHeight,
  deployed,
  floorYAt,
  damageBoat,
  damageHeli,
  onKill: recordElimination,
  onSurvivors: checkSurvivors
}

export function advanceMatch(s, now, events = null) {
  if (s.map === landing.id && s.boat && (!s.boat.driver || s.boat.sinking || !s.boat.manual))
    stepBoat(s, now)
  if (s.map === blacktop.id && s.heli && (!s.heli.pilot || s.heli.destroyed || s.heli.extracted))
    stepHeli(s, now)
  if (s.smokes?.length) {
    s.smokes = s.smokes.filter((sm) => now < sm.endAt)
  }
  if (s.grenades?.length) {
    const prevAt = s.nadeAt && s.nadeAt <= now ? s.nadeAt : now - STEP * 1000
    const rawMs = Math.max(0, now - prevAt)
    const totalMs = Math.min(3500, rawMs)
    if (totalMs > 0.5) {
      const steps = Math.max(1, Math.min(105, Math.ceil(totalMs / (STEP * 1000))))
      const sliceMs = totalMs / steps
      const sliceDt = sliceMs / 1000
      for (let i = 1; i <= steps; i++) {
        stepGrenades(s, i === steps ? now : prevAt + sliceMs * i, sliceDt, nadeContext, events)
      }
    } else {
      stepGrenades(s, now, 0, nadeContext, events)
    }
  }
  s.nadeAt = now
  const boat = s.map === landing.id ? boatState(s, now) : null
  for (const p of s.players) {
    if (s.map === landing.id && p.hp) {
      if (p.swimming) floatSwimmer(p, s, now)
      else carryRider(p, boat)
    }
    if (s.map === alpine.id && p.hp && p.inCableCar) {
      syncAlpineRider(p, s, now)
    }
    if (s.map === blackwater.id && p.hp && p.inApc) {
      syncBlackwaterRider(p, s, now)
    }
    if (p.reloadAt && now >= p.reloadAt) {
      if (p.gun === 0 || p.gun === 1) {
        const qty = Math.min(guns[equipped(p)].mag - p.mags[p.gun], p.reserves[p.gun])
        p.mags[p.gun] += qty
        p.reserves[p.gun] -= qty
      }
      p.reloadAt = 0
    }
  }
  if (s.bomb) {
    if (s.bomb.planterId) {
      const planter = s.players.find((q) => q.id === s.bomb.planterId)
      if (!planter || !planter.hp || s.phase !== 'live' || s.bomb.state !== 'carried') {
        s.bomb.planterId = null
        s.bomb.plantProgress = 0
        if (s.bomb.state === 'carried') s.bomb.siteId = null
      }
    }
    if (s.bomb.defuserId) {
      const defuser = s.players.find((q) => q.id === s.bomb.defuserId)
      if (!defuser || !defuser.hp || s.phase !== 'live' || s.bomb.state !== 'planted') {
        s.bomb.defuserId = null
        s.bomb.defuseProgress = 0
      }
    }
  }
  advanceCompetitiveFill(s, now)
  if (s.map === blacktop.id && s.phase === 'live') {
    checkBlacktopRound(s, now)
    if (s.phase !== 'live') return
  }
  if ((s.map === alpine.id || s.map === blackwater.id) && s.phase === 'live') {
    checkAlpineRound(s, now)
    if (s.phase !== 'live') return
  }
  if (!s.until || now < s.until) return
  if (s.phase === 'countdown') {
    s.phase = 'live'
    if (s.map === alpine.id) {
      for (const p of s.players) if (p.inCableCar) syncAlpineRider(p, s, now)
    }
    if (s.map === blackwater.id) {
      for (const p of s.players) if (p.inApc) syncBlackwaterRider(p, s, now)
    }
    const roundMs =
      s.map === blacktop.id
        ? blacktop.roundSec * 1000
        : s.rules?.roundSec
          ? s.rules.roundSec * 1000
          : s.map === alpine.id
            ? alpine.roundSec * 1000
            : s.map === blackwater.id
              ? blackwater.roundSec * 1000
              : ROUND_MS
    s.until = now + roundMs
    checkSurvivors(s, now)
  } else if (s.phase === 'result') beginRound(s, now)
  else if (s.phase === 'live') {
    if (s.map === blacktop.id) {
      if (s.bomb?.state === 'planted') {
        s.until = s.bomb.detonateAt + 500
        checkBlacktopRound(s, now)
      } else {
        endRound(s, 1 - (s.attackTeam ?? 0), now, 'Time expired · No bomb planted')
      }
      return
    }
    if (s.map === alpine.id || s.map === blackwater.id) {
      if (s.bomb?.state === 'planted') {
        s.until = s.bomb.detonateAt + 500
        checkAlpineRound(s, now)
      } else {
        endRound(
          s,
          1 - (s.attackTeam ?? 0),
          now,
          s.map === blackwater.id ? 'Time expired · Facility held' : 'Time expired · Outpost held'
        )
      }
      return
    }
    const totals = [0, 0]
    for (const p of s.players) if (p.hp > 0) totals[p.team] += 1000 + p.hp
    endRound(s, totals[0] === totals[1] ? -1 : Number(totals[1] > totals[0]), now)
  }
}
export function deployed(s, p, now) {
  return !(
    s?.map === landing.id &&
    s.phase === 'countdown' &&
    !isBreakwaterRaider(s, p) &&
    now < s.arrival - landing.approach + landing.defenderDelay
  )
}
export function walk(p, cmd, s, now) {
  if (!deployed(s, p, now)) {
    p.vx = 0
    p.vz = 0
    p.turnLoad = 0
    p.lastSideDir = 0
    p.lastFwdDir = 0
    return
  }
  p.crouch = !!cmd.crouch && !p.swimming
  const pace = guns[equipped(p)].pace
  const aiming = !!cmd.focus && p.gun !== KNIFE_SLOT
  const profile = p.crouch ? MOVE_SPEEDS.crouch : aiming ? MOVE_SPEEDS.focus : MOVE_SPEEDS.stand
  const f = clamp(cmd.forward || 0, -1, 1)
  const r = clamp(cmd.side || 0, -1, 1)
  const mag = Math.hypot(f, r)
  const nf = mag > 1 ? f / mag : f
  const nr = mag > 1 ? r / mag : r
  const sin = Math.sin(cmd.yaw),
    cos = Math.cos(cmd.yaw)
  const fx = -sin,
    fz = -cos,
    rx = cos,
    rz = -sin
  const nonFoot = !!(
    p.swimming ||
    p.driving ||
    p.piloting ||
    p.inHeli ||
    p.inCableCar ||
    p.inApc ||
    p.towerLadder ||
    p.onLadder
  )
  let dx, dz
  if (nonFoot) {
    p.vx = 0
    p.vz = 0
    p.turnLoad = 0
    p.lastSideDir = 0
    p.lastFwdDir = 0
    const tFwd = nf * (nf >= 0 ? profile.fwd : profile.back) * pace
    const tSide = nr * profile.side * pace
    dx = (fx * tFwd + rx * tSide) * STEP
    dz = (fz * tFwd + rz * tSide) * STEP
  } else {
    const airborne = isAirborne(p, s)
    const curVx = p.vx || 0
    const curVz = p.vz || 0
    const vFwd = curVx * fx + curVz * fz
    const vSide = curVx * rx + curVz * rz
    let turnLoad = Math.max(0, (p.turnLoad || 0) - STEP * 1.45)
    const sideDir = Math.abs(nr) > 0.15 ? Math.sign(nr) : 0
    const fwdDir = Math.abs(nf) > 0.15 ? Math.sign(nf) : 0
    if (sideDir !== 0) {
      if (p.lastSideDir && sideDir === -p.lastSideDir) turnLoad = Math.min(1, turnLoad + 0.48)
      p.lastSideDir = sideDir
    } else if (Math.abs(vSide) < 0.25 && turnLoad < 0.05) {
      p.lastSideDir = 0
    }
    if (fwdDir !== 0) {
      if (p.lastFwdDir && fwdDir === -p.lastFwdDir) turnLoad = Math.min(1, turnLoad + 0.42)
      p.lastFwdDir = fwdDir
    } else if (Math.abs(vFwd) < 0.25 && turnLoad < 0.05) {
      p.lastFwdDir = 0
    }
    p.turnLoad = turnLoad
    const isKnife = p.gun === KNIFE_SLOT
    const speedScale = 1 - (isKnife ? 0.34 : 0.5) * turnLoad
    const rateScale = 1 - (isKnife ? 0.38 : 0.55) * turnLoad
    const agility = isKnife ? 1.22 : 1
    const tFwd = nf * (nf >= 0 ? profile.fwd : profile.back) * pace * speedScale
    const tSide = nr * profile.side * pace * speedScale
    const nextFwd = smoothVel(
      vFwd,
      tFwd,
      (airborne ? 6.5 * agility : 11.5 * rateScale * agility) * pace,
      (airborne ? 4.5 * agility : 8.2 * rateScale * agility) * pace,
      airborne ? 1.6 : 15.0 * pace * agility,
      STEP
    )
    const nextSide = smoothVel(
      vSide,
      tSide,
      (airborne ? 5.8 * agility : 9.5 * rateScale * agility) * pace,
      (airborne ? 4.2 * agility : 7.2 * rateScale * agility) * pace,
      airborne ? 1.6 : 14.5 * pace * agility,
      STEP
    )
    p.vx = fx * nextFwd + rx * nextSide
    p.vz = fz * nextFwd + rz * nextSide
    if (Math.hypot(p.vx, p.vz) < 0.04 && mag < 0.01) {
      p.vx = 0
      p.vz = 0
    }
    dx = p.vx * STEP
    dz = p.vz * STEP
  }
  const prevX = p.x,
    prevZ = p.z
  const wasRiding = !!p.riding
  if (s?.map === landing.id) {
    moveLanding(p, s, cmd, now, dx, dz, STEP, openFloor)
  } else if (s?.map === blacktop.id) {
    moveBlacktop(p, s, cmd, now, dx, dz, STEP, openFloor)
  } else if (s?.map === alpine.id) {
    moveAlpine(p, s, cmd, now, dx, dz, STEP)
  } else if (s?.map === blackwater.id) {
    moveBlackwater(p, s, cmd, now, dx, dz, STEP)
  } else {
    const x = p.x + dx
    const z = p.z + dz
    if (openFloor(x, p.z)) p.x = x
    if (openFloor(p.x, z)) p.z = z
    if (cmd.jump && !p.y && !p.crouch) p.vy = 5.1
    p.vy -= 15 * STEP
    p.y = Math.max(0, p.y + p.vy * STEP)
    if (!p.y) p.vy = 0
  }
  const busyBomb =
    (s?.map === blacktop.id || s?.map === alpine.id || s?.map === blackwater.id) &&
    (s.bomb?.planterId === p.id || s.bomb?.defuserId === p.id)
  if (
    p.swimming ||
    p.driving ||
    p.piloting ||
    p.inHeli ||
    p.inCableCar ||
    p.inApc ||
    p.towerLadder ||
    p.onLadder ||
    busyBomb
  ) {
    p.vx = 0
    p.vz = 0
    p.turnLoad = 0
    p.lastSideDir = 0
    p.lastFwdDir = 0
  } else if (!wasRiding && !p.riding && !nonFoot) {
    if (Math.abs(dx) > 1e-4 && Math.abs(p.x - prevX) < Math.abs(dx) * 0.25) p.vx = 0
    if (Math.abs(dz) > 1e-4 && Math.abs(p.z - prevZ) < Math.abs(dz) * 0.25) p.vz = 0
  }
}
export function lookVector(yaw, pitch) {
  const h = Math.cos(pitch)
  return [-Math.sin(yaw) * h, Math.sin(pitch), -Math.cos(yaw) * h]
}
// Scalar AABB slab test (zero array allocations in hot raycast loops).
function rayBoxScalar(ox, oy, oz, dx, dy, dz, lx, ly, lz, hx, hy, hz) {
  let min = 0,
    max = Infinity
  if (Math.abs(dx) < 1e-8) {
    if (ox < lx || ox > hx) return Infinity
  } else {
    const inv = 1 / dx,
      a = (lx - ox) * inv,
      b = (hx - ox) * inv
    min = Math.max(min, a < b ? a : b)
    max = Math.min(max, a > b ? a : b)
    if (max < min) return Infinity
  }
  if (Math.abs(dy) < 1e-8) {
    if (oy < ly || oy > hy) return Infinity
  } else {
    const inv = 1 / dy,
      a = (ly - oy) * inv,
      b = (hy - oy) * inv
    min = Math.max(min, a < b ? a : b)
    max = Math.min(max, a > b ? a : b)
    if (max < min) return Infinity
  }
  if (Math.abs(dz) < 1e-8) {
    if (oz < lz || oz > hz) return Infinity
  } else {
    const inv = 1 / dz,
      a = (lz - oz) * inv,
      b = (hz - oz) * inv
    min = Math.max(min, a < b ? a : b)
    max = Math.min(max, a > b ? a : b)
    if (max < min) return Infinity
  }
  return min
}
function rayBox(o, d, low, high) {
  return rayBoxScalar(o[0], o[1], o[2], d[0], d[1], d[2], low[0], low[1], low[2], high[0], high[1], high[2])
}
const mapBoxCache = new Map()
function coverSurfaceType(b) {
  if (b.landmark === 'fuelTank' || b.landmark === 'blastWall') return 'none'
  if (b.landmark === 'power' || b.landmark === 'bay' || b.landmark === 'hangar' || b.landmark === 'radarShelter' || b.landmark === 'truck')
    return 'metal'
  if (
    b.landmark === 'dispatch' ||
    b.landmark === 'watchtower' ||
    b.landmark === 'substation' ||
    b.landmark === 'command' ||
    b.landmark === 'guardHouse'
  )
    return 'concrete'
  if (b.paint === 'crate') return 'wood'
  if (b.paint === 'barrier' || b.paint === 'concrete') return 'concrete'
  return 'metal'
}
function mapBoxes(map) {
  let boxes = mapBoxCache.get(map.id)
  if (boxes) return boxes
  if (map === alpine) {
    boxes = alpineRayBoxes()
    mapBoxCache.set(map.id, boxes)
    return boxes
  }
  if (map === blackwater) {
    boxes = blackwaterRayBoxes()
    mapBoxCache.set(map.id, boxes)
    return boxes
  }
  boxes = map.covers.map((b) => [
    b.x - b.w / 2,
    0,
    b.z - b.d / 2,
    b.x + b.w / 2,
    b.h,
    b.z + b.d / 2,
    coverSurfaceType(b)
  ])
  if (map === landing) {
    for (const b of landRects)
      boxes.push([b.x - b.w / 2, -4, b.z - b.d / 2, b.x + b.w / 2, 0, b.z + b.d / 2, 'concrete'])
  }
  mapBoxCache.set(map.id, boxes)
  return boxes
}
const _boxNormScratch = [0, 0, 0]
function rayBoxNormalScalar(ox, oy, oz, dx, dy, dz, lx, ly, lz, hx, hy, hz, outN) {
  let min = 0,
    max = Infinity,
    axis = -1,
    sign = 0
  if (Math.abs(dx) < 1e-8) {
    if (ox < lx || ox > hx) return Infinity
  } else {
    const inv = 1 / dx,
      a = (lx - ox) * inv,
      b = (hx - ox) * inv,
      near = a < b ? a : b,
      far = a > b ? a : b
    if (near > min) {
      min = near
      axis = 0
      sign = dx > 0 ? -1 : 1
    }
    if (far < max) max = far
    if (max < min) return Infinity
  }
  if (Math.abs(dy) < 1e-8) {
    if (oy < ly || oy > hy) return Infinity
  } else {
    const inv = 1 / dy,
      a = (ly - oy) * inv,
      b = (hy - oy) * inv,
      near = a < b ? a : b,
      far = a > b ? a : b
    if (near > min) {
      min = near
      axis = 1
      sign = dy > 0 ? -1 : 1
    }
    if (far < max) max = far
    if (max < min) return Infinity
  }
  if (Math.abs(dz) < 1e-8) {
    if (oz < lz || oz > hz) return Infinity
  } else {
    const inv = 1 / dz,
      a = (lz - oz) * inv,
      b = (hz - oz) * inv,
      near = a < b ? a : b,
      far = a > b ? a : b
    if (near > min) {
      min = near
      axis = 2
      sign = dz > 0 ? -1 : 1
    }
    if (far < max) max = far
    if (max < min) return Infinity
  }
  if (axis < 0) return Infinity
  outN[0] = axis === 0 ? sign : 0
  outN[1] = axis === 1 ? sign : 0
  outN[2] = axis === 2 ? sign : 0
  return min
}
export function wallSurfaceHit(origin, dir, id, out = null) {
  const map = arenaMap(id)
  const ox = origin[0],
    oy = origin[1],
    oz = origin[2],
    dx = dir[0],
    dy = dir[1],
    dz = dir[2]
  const maxRange =
    map === alpine || map === blackwater
      ? 320
      : map === landing || map === blacktop
        ? 260
        : 90
  let distance = maxRange
  let hit = false
  let nx = 0,
    ny = 1,
    nz = 0
  let surface = 'sky'
  const boxes = mapBoxes(map)
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i]
    const t = rayBoxNormalScalar(ox, oy, oz, dx, dy, dz, b[0], b[1], b[2], b[3], b[4], b[5], _boxNormScratch)
    if (t < distance) {
      distance = t
      hit = true
      nx = _boxNormScratch[0]
      ny = _boxNormScratch[1]
      nz = _boxNormScratch[2]
      surface = b[6] || 'concrete'
    }
  }
  const minX = map.minX ?? -map.x,
    maxX = map.maxX ?? map.x,
    minZ = map.minZ ?? -map.z,
    maxZ = map.maxZ ?? map.z
  if (Math.abs(dx) > 1e-8) {
    const d = ((dx > 0 ? maxX : minX) - ox) / dx
    if (d > 0 && d < distance) {
      distance = d
      hit = true
      nx = dx > 0 ? -1 : 1
      ny = 0
      nz = 0
      const hy = oy + dy * d
      if (map === drydock) {
        const parapetH = dx > 0 ? 1.16 : 0.42
        surface = hy >= 0 && hy <= parapetH ? 'concrete' : 'sky'
      } else {
        surface = 'sky'
      }
    }
  }
  if (Math.abs(dz) > 1e-8) {
    const d = ((dz > 0 ? maxZ : minZ) - oz) / dz
    if (d > 0 && d < distance) {
      distance = d
      hit = true
      nx = 0
      ny = 0
      nz = dz > 0 ? -1 : 1
      const hy = oy + dy * d
      if (map === drydock) {
        surface = hy >= 0 && hy <= 2.74 ? 'concrete' : 'sky'
      } else {
        surface = 'sky'
      }
    }
  }
  if (map === landing) {
    if (dy < 0 && oy > landing.water) {
      const d = (landing.water - oy) / dy
      if (d < distance) {
        distance = d
        hit = true
        nx = 0
        ny = 1
        nz = 0
        surface = 'water'
      }
    }
  } else if (map === alpine) {
    if (dy < 0 && oy > ALPINE_Y_LOW) {
      const d = (ALPINE_Y_LOW - oy) / dy
      if (d < distance) {
        distance = d
        hit = true
        nx = 0
        ny = 1
        nz = 0
        surface = 'concrete'
      }
    }
  } else if (map === blackwater) {
    if (dy < 0 && oy > BLACKWATER_Y_GROUND) {
      const d = (BLACKWATER_Y_GROUND - oy) / dy
      if (d < distance) {
        distance = d
        hit = true
        nx = 0
        ny = 1
        nz = 0
        surface = 'concrete'
      }
    }
  } else if (dy < 0 && oy > 0) {
    const d = -oy / dy
    if (d < distance) {
      distance = d
      hit = true
      nx = 0
      ny = 1
      nz = 0
      surface = 'concrete'
    }
  }
  const res = out || { hit: false, distance: maxRange, point: [0, 0, 0], normal: [0, 1, 0], surface: 'sky' }
  res.hit = hit && surface !== 'sky' && surface !== 'none'
  res.distance = distance
  res.point[0] = ox + dx * distance
  res.point[1] = oy + dy * distance
  res.point[2] = oz + dz * distance
  res.normal[0] = nx
  res.normal[1] = ny
  res.normal[2] = nz
  res.surface = surface
  return res
}
export function wallDistance(origin, dir, id) {
  const map = arenaMap(id)
  const ox = origin[0],
    oy = origin[1],
    oz = origin[2],
    dx = dir[0],
    dy = dir[1],
    dz = dir[2]
  let distance =
    map === alpine || map === blackwater
      ? 320
      : map === landing || map === blacktop
        ? 260
        : 90
  const boxes = mapBoxes(map)
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i]
    const hit = rayBoxScalar(ox, oy, oz, dx, dy, dz, b[0], b[1], b[2], b[3], b[4], b[5])
    if (hit < distance) distance = hit
  }
  const minX = map.minX ?? -map.x,
    maxX = map.maxX ?? map.x,
    minZ = map.minZ ?? -map.z,
    maxZ = map.maxZ ?? map.z
  if (Math.abs(dx) > 1e-8) {
    const d = ((dx > 0 ? maxX : minX) - ox) / dx
    if (d < distance) distance = d
  }
  if (Math.abs(dz) > 1e-8) {
    const d = ((dz > 0 ? maxZ : minZ) - oz) / dz
    if (d < distance) distance = d
  }
  if (map === landing) {
    if (dy < 0 && oy > landing.water) {
      const d = (landing.water - oy) / dy
      if (d < distance) distance = d
    }
  } else if (map === alpine) {
    if (dy < 0 && oy > ALPINE_Y_LOW) {
      const d = (ALPINE_Y_LOW - oy) / dy
      if (d < distance) distance = d
    }
  } else if (map === blackwater) {
    if (dy < 0 && oy > BLACKWATER_Y_GROUND) {
      const d = (BLACKWATER_Y_GROUND - oy) / dy
      if (d < distance) distance = d
    }
  } else if (dy < 0 && oy > 0) {
    const d = -oy / dy
    if (d < distance) distance = d
  }
  return distance
}
// Compact hit volumes in the avatar's own frame. Distances stay in world units
// because both the ray origin and direction undergo the same stance transform.
const hitVolumes = [
  ['head', [-0.195, 1.45, -0.2], [0.195, 1.86, 0.19]],
  ['body', [-0.315, 0.85, -0.2], [0.315, 1.45, 0.2]],
  ['body', [-0.235, 0, -0.14], [-0.018, 0.85, 0.14]],
  ['body', [0.018, 0, -0.14], [0.235, 0.85, 0.14]]
]
function fighterImpact(p, origin, dir, limit) {
  const cos = Math.cos(p.yaw),
    sin = Math.sin(p.yaw),
    scale = stanceScale(p)
  const x = origin[0] - p.x,
    z = origin[2] - p.z
  const o = [x * cos - z * sin, (origin[1] - p.y) / scale, x * sin + z * cos]
  const d = [dir[0] * cos - dir[2] * sin, dir[1] / scale, dir[0] * sin + dir[2] * cos]
  if (p.swimming) {
    // Undo the same shoulder-centered swimming pose used for remote avatars.
    const lean = swimLean(p),
      c = Math.cos(lean),
      sn = Math.sin(lean)
    const y = o[1] - 1.55,
      z = o[2],
      dy = d[1],
      dz = d[2]
    o[1] = 1.55 + c * y + sn * z
    o[2] = -sn * y + c * z
    d[1] = c * dy + sn * dz
    d[2] = -sn * dy + c * dz
  }
  let hit = null
  for (const [zone, low, high] of hitVolumes) {
    const distance = rayBox(o, d, low, high)
    if (distance >= limit) continue
    limit = distance
    const angle = Math.atan2(o[0], -o[2])
    const side = ['front', 'right', 'back', 'left'][(Math.round(angle / (Math.PI / 2)) + 4) % 4]
    hit = { distance, zone, side, x: o[0] + d[0] * distance, y: o[1] + d[1] * distance }
  }
  return hit
}
function trace(s, p, origin, dir, limit = Infinity) {
  let dist = Math.min(limit, wallDistance(origin, dir, s.map)),
    hit = null,
    impact = null
  for (const q of s.players) {
    if (!q.hp || q === p) continue
    // Armored helicopter cockpit shields the pilot from external gunfire (shots hit helicopter hull instead).
    if (q.piloting && !p.inHeli) continue
    const contact = fighterImpact(q, origin, dir, dist)
    if (contact) {
      dist = contact.distance
      hit = q
      impact = contact
    }
  }
  return { hit, impact, dist, end: origin.map((v, i) => v + dir[i] * dist) }
}
function boatImpact(s, origin, dir, limit) {
  if (s.map !== landing.id || !s.boat || s.boat.sinking) return Infinity
  const b = s.boat
  const c = Math.cos(b.yaw || 0),
    sn = Math.sin(b.yaw || 0)
  const localO = boatLocal(b, origin[0], origin[2])
  const o = [localO.x, origin[1] - (landing.deckY - (b.sinkDepth || 0)), localO.z]
  const d = [dir[0] * c - dir[2] * sn, dir[1], dir[0] * sn + dir[2] * c]
  const dist = rayBox(o, d, [-2.22, -1.05, -4.42], [2.22, 0.52, 4.45])
  return dist < limit ? dist : Infinity
}
function heliImpact(s, origin, dir, limit) {
  if (s.map !== blacktop.id || !s.heli || s.heli.destroyed || s.heli.extracted) return Infinity
  const h = s.heli
  const c = Math.cos(h.yaw || 0),
    sn = Math.sin(h.yaw || 0)
  const localO = heliLocal(h, origin[0], origin[2])
  const o = [localO.x, origin[1] - (h.y || 0), localO.z]
  const d = [dir[0] * c - dir[2] * sn, dir[1], dir[0] * sn + dir[2] * c]
  const dist = rayBox(o, d, [-1.75, 0.1, -3.7], [1.75, 2.35, 3.6])
  return dist < limit ? dist : Infinity
}
function shoot(s, p, cmd, now, events) {
  const index = equipped(p),
    gear = guns[index],
    heat = heatAt(p, now),
    airborne = isAirborne(p, s),
    moving = moveSpeedFactor(p, s, cmd.focus)
  const angle = Math.random() * Math.PI * 2
  const radius = Math.sqrt(Math.random()) * spreadAt(gear, heat, cmd.focus, p.crouch, airborne, moving)
  const dir = lookVector(
    p.yaw + Math.cos(angle) * radius,
    p.pitch + heat * gear.climb + Math.sin(angle) * radius
  )
  const eye = [p.x, p.y + eyeHeight(p), p.z]
  const aim = trace(s, p, eye, dir)
  // Converge the barrel ray on the sight picture, stopping at intervening cover.
  const forward = lookVector(p.yaw, p.pitch),
    reach = p.gun === 1 ? 0.36 : 0.53,
    side = cmd.focus ? 0 : 0.16
  const offset = [
    forward[0] * reach + Math.cos(p.yaw) * side,
    forward[1] * reach - (cmd.focus ? 0.09 : 0.15),
    forward[2] * reach - Math.sin(p.yaw) * side
  ]
  const length = Math.hypot(...offset),
    unit = offset.map((n) => n / length)
  const clearance = Math.max(0, Math.min(length, wallDistance(eye, unit, s.map) - 0.012))
  const origin = eye.map((n, i) => n + unit[i] * clearance)
  const vector = aim.end.map((n, i) => n - origin[i]),
    distance = Math.max(0.00001, Math.hypot(...vector))
  const shotDir = vector.map((n) => n / distance)
  const { hit: rawHit, impact: rawImpact, dist, end: traceEnd } = trace(
    s,
    p,
    origin,
    shotDir,
    distance + 0.002
  )
  let hit = rawHit,
    impact = rawImpact,
    end = traceEnd
  let boatHit = false,
    boatDamage = 0,
    boatSunk = false,
    heliHit = false,
    heliDamage = 0,
    heliDestroyed = false
  if (!hit && (!p.riding || !isBreakwaterRaider(s, p))) {
    const bDist = boatImpact(s, origin, shotDir, dist)
    if (Number.isFinite(bDist)) {
      boatHit = true
      boatDamage = damageAt(gear, bDist, false)
      boatSunk = damageBoat(s, boatDamage, now)
      end = origin.map((v, i) => v + shotDir[i] * bDist)
    }
  }
  if (!p.inHeli && s.map === blacktop.id) {
    // Helicopter belly & fuselage armor intercepts shots before they can pierce through to cabin riders!
    const hDist = heliImpact(s, origin, shotDir, dist)
    if (Number.isFinite(hDist) && (!hit || hit.inHeli)) {
      hit = null
      impact = null
      heliHit = true
      heliDamage = damageAt(gear, hDist, false)
      heliDestroyed = damageHeli(s, heliDamage, now)
      end = origin.map((v, i) => v + shotDir[i] * hDist)
    }
  }
  p.heat = Math.min(1, heat + gear.bloom * (airborne ? 1.25 : moving > 0 ? 1.1 : 1))
  p.shotAt = now
  p.shotWeapon = index
  p.mags[p.gun]--
  p.nextShot = now + gear.delay
  const allowFriendly = !!s.rules?.friendlyFire
  const target = hit && (hit.team !== p.team || allowFriendly) ? hit : null
  if (target && deployed(s, target, now)) {
    const rawDamage = damageAt(gear, impact.distance, impact.zone === 'head')
    // Cabin passengers behind open-door armor framing take reduced glancing damage while airborne.
    const armorScale = target.inHeli ? 0.55 : 1
    const damage = Math.max(1, Math.round(rawDamage * armorScale))
    impact.damage = Math.min(target.hp, damage)
    target.hp -= impact.damage
    if (!target.hp) {
      recordElimination(s, p, target)
    }
  }
  events.push({
    id: p.id,
    gun: p.gun,
    origin,
    end,
    weapon: index,
    hit: impact?.damage ? target.id : null,
    impact: target ? impact : null,
    out: !!target && !target.hp,
    ...(boatHit ? { boatHit: true, boatDamage, boatHp: s.boat?.hp ?? 0, boatSunk } : {}),
    ...(heliHit ? { heliHit: true, heliDamage, heliHp: s.heli?.hp ?? 0, heliDestroyed } : {})
  })
  if ((target && !target.hp) || heliDestroyed) checkSurvivors(s, now)
}
function meleeAttack(s, p, cmd, now, events, heavy = false) {
  const range = heavy ? KNIFE_STATS.heavyRange : KNIFE_STATS.slashRange
  const eye = [p.x, p.y + eyeHeight(p), p.z]
  const centerDir = lookVector(p.yaw, p.pitch)
  // Primary center ray + wide 9-ray melee sweep cone (every ray strictly respects solid walls!)
  const sweepOffsets = heavy
    ? [
        [0, 0],
        [-0.11, 0],
        [0.11, 0],
        [-0.2, -0.02],
        [0.2, -0.02],
        [0, -0.13],
        [0, 0.1],
        [-0.1, -0.1],
        [0.1, -0.1]
      ]
    : [
        [0, 0],
        [-0.14, 0],
        [0.14, 0],
        [-0.26, -0.02],
        [0.26, -0.02],
        [0, -0.14],
        [0, 0.11],
        [-0.14, -0.11],
        [0.14, -0.11]
      ]
  const allowFriendly = !!s.rules?.friendlyFire
  let hit = null
  let impact = null
  let bestDist = range
  let end = eye.map((v, i) => v + centerDir[i] * range)
  const centerHit = trace(s, p, eye, centerDir, range)
  end = centerHit.end
  if (centerHit.hit && (centerHit.hit.team !== p.team || allowFriendly)) {
    hit = centerHit.hit
    impact = centerHit.impact
    bestDist = centerHit.dist
  } else {
    for (let i = 1; i < sweepOffsets.length; i++) {
      const [dyaw, dpitch] = sweepOffsets[i]
      const rDir = lookVector(p.yaw + dyaw, clamp(p.pitch + dpitch, -1.36, 1.36))
      const res = trace(s, p, eye, rDir, bestDist)
      if (res.hit && (res.hit.team !== p.team || allowFriendly) && res.dist <= bestDist) {
        hit = res.hit
        impact = res.impact
        bestDist = res.dist
        end = res.end
      }
    }
  }
  let boatHit = false
  let boatDamage = 0
  let boatSunk = false
  let heliHit = false
  let heliDamage = 0
  let heliDestroyed = false
  let wallSurface = null
  if (!hit) {
    if (!p.riding || !isBreakwaterRaider(s, p)) {
      const bDist = boatImpact(s, eye, centerDir, Math.min(range, centerHit.dist))
      if (Number.isFinite(bDist) && bDist <= range) {
        boatHit = true
        boatDamage = heavy ? 28 : 16
        boatSunk = damageBoat(s, boatDamage, now)
        end = eye.map((v, i) => v + centerDir[i] * bDist)
      }
    }
    if (!boatHit && !p.inHeli && s.map === blacktop.id) {
      const hDist = heliImpact(s, eye, centerDir, Math.min(range, centerHit.dist))
      if (Number.isFinite(hDist) && hDist <= range) {
        heliHit = true
        heliDamage = heavy ? 28 : 16
        heliDestroyed = damageHeli(s, heliDamage, now)
        end = eye.map((v, i) => v + centerDir[i] * hDist)
      }
    }
    if (!boatHit && !heliHit) {
      const sh = wallSurfaceHit(eye, centerDir, s.map)
      if (sh.hit && sh.distance <= range) {
        wallSurface = sh.surface
        end = [...sh.point]
      }
    }
  }
  p.shotAt = now
  p.shotWeapon = KNIFE_GUN_INDEX
  p.meleeAt = now
  p.meleeHeavy = !!heavy
  p.meleeSeq = ((p.meleeSeq || 0) + 1) % 1024
  p.nextShot = now + (heavy ? KNIFE_STATS.heavyDelay : KNIFE_STATS.slashDelay)
  const target = hit && (hit.team !== p.team || allowFriendly) ? hit : null
  let backstab = false
  if (target && deployed(s, target, now)) {
    backstab = impact.side === 'back'
    const head = impact.zone === 'head'
    const rawDamage = heavy
      ? backstab
        ? KNIFE_STATS.heavyBackDamage
        : head
          ? KNIFE_STATS.heavyHeadDamage
          : KNIFE_STATS.heavyDamage
      : backstab
        ? KNIFE_STATS.slashBackDamage
        : head
          ? KNIFE_STATS.slashHeadDamage
          : KNIFE_STATS.slashDamage
    const armorScale = target.inHeli ? 0.55 : 1
    const damage = Math.max(1, Math.round(rawDamage * armorScale))
    impact.damage = Math.min(target.hp, damage)
    target.hp -= impact.damage
    if (!target.hp) {
      recordElimination(s, p, target)
    }
  }
  events.push({
    id: p.id,
    gun: KNIFE_SLOT,
    weapon: KNIFE_GUN_INDEX,
    melee: true,
    heavy: !!heavy,
    knife: p.knife || DEFAULT_KNIFE_ID,
    origin: eye,
    end,
    hit: impact?.damage ? target.id : null,
    impact: target ? impact : null,
    backstab: !!(target && impact?.damage && backstab),
    surface: wallSurface,
    out: !!target && !target.hp,
    ...(boatHit ? { boatHit: true, boatDamage, boatHp: s.boat?.hp ?? 0, boatSunk } : {}),
    ...(heliHit ? { heliHit: true, heliDamage, heliHp: s.heli?.hp ?? 0, heliDestroyed } : {})
  })
  if ((target && !target.hp) || heliDestroyed) checkSurvivors(s, now)
}
export function applyInput(s, p, cmd, now, events) {
  if (cmd.round !== s.round || !p.hp || !['live', 'countdown'].includes(s.phase)) return
  if (!deployed(s, p, now)) return
  p.yaw = cmd.yaw
  p.pitch = cmd.pitch
  if (canWalk(s)) walk(p, cmd, s, now)
  if (!p.hp) {
    p.deaths++
    checkSurvivors(s, now)
    return
  }
  if (
    (s.map === blacktop.id || s.map === alpine.id || s.map === blackwater.id) &&
    (s.bomb?.planterId === p.id || s.bomb?.defuserId === p.id)
  ) {
    p.reloadAt = 0
    p.trigger = false
    p.altTrigger = false
    return
  }
  const wantGun =
    cmd.gun === KNIFE_SLOT
      ? KNIFE_SLOT
      : s.rules?.weapons === 'sidearm'
        ? 1
        : s.rules?.weapons === 'carbine'
          ? 0
          : cmd.gun
  if (
    (wantGun === KNIFE_SLOT || wantGun === 1 || (wantGun === 0 && !p.primaryLost)) &&
    wantGun !== p.gun
  ) {
    p.gun = wantGun
    p.reloadAt = 0
    p.nextShot = Math.max(p.nextShot, now + (wantGun === KNIFE_SLOT ? KNIFE_STATS.drawMs : 180))
    p.trigger = false
    p.altTrigger = false
  }
  if (!canWalk(s) || p.driving || p.piloting || p.swimming) {
    if (p.swimming) {
      p.reloadAt = 0
      p.trigger = false
      p.altTrigger = false
    }
    return
  }
  if (cmd.throwNade && validGrenadeType(cmd.throwNade)) {
    if (throwGrenade(s, p, cmd.throwNade, !!cmd.lob, now, nadeContext, events)) {
      p.trigger = false
      p.altTrigger = false
      return
    }
  }
  const gear = guns[equipped(p)]
  if (gear.melee) {
    const wantHeavy = !!cmd.focus && !cmd.fire
    if ((cmd.fire || wantHeavy) && now >= p.nextShot) {
      meleeAttack(s, p, cmd, now, events, wantHeavy)
    }
    p.trigger = !!cmd.fire
    p.altTrigger = !!cmd.focus
    return
  }
  if (
    (cmd.reload || (cmd.fire && !p.mags[p.gun])) &&
    !p.reloadAt &&
    p.mags[p.gun] < gear.mag &&
    p.reserves[p.gun]
  )
    p.reloadAt = now + gear.reload
  if (
    cmd.fire &&
    (gear.automatic || !p.trigger) &&
    !p.reloadAt &&
    p.mags[p.gun] > 0 &&
    now >= p.nextShot
  )
    shoot(s, p, cmd, now, events)
  p.trigger = cmd.fire
}
