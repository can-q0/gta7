// Shared melee knife catalog, distinct 3D blade designs, bespoke PBR skins, unlock rules,
// and authoritative melee stats. Used identically across simulation, MatchHub persistence,
// ArenaRoom sync, Admin Telemetry entitlements, 3D models, and UI.

import { isPremiumGatingActive } from './premium.js'

export const KNIFE_SLOT = 2
export const KNIFE_GUN_INDEX = 9
export const DEFAULT_KNIFE_ID = 'tactical'
export const PREMIUM_KNIFE_ID = 'karambit_fade'
export const ADMIN_SPECIAL_KNIFE_ID = 'sovereign_void'

export const KNIFE_RARITIES = Object.freeze({
  standard: Object.freeze({ id: 'standard', label: 'STANDARD', color: '#aebbc0', glow: '#93a6ad' }),
  tactical: Object.freeze({ id: 'tactical', label: 'TACTICAL', color: '#6fd8c6', glow: '#4fd1bc' }),
  classified: Object.freeze({ id: 'classified', label: 'CLASSIFIED', color: '#78b8ff', glow: '#539dff' }),
  covert: Object.freeze({ id: 'covert', label: 'COVERT', color: '#ff6f91', glow: '#ff4d79' }),
  mythic: Object.freeze({ id: 'mythic', label: 'MYTHIC', color: '#ffd166', glow: '#ffb732' }),
  premium: Object.freeze({ id: 'premium', label: 'PREMIUM', color: '#f3a6ff', glow: '#d972ff' }),
  special: Object.freeze({ id: 'special', label: 'ADMIN ONLY', color: '#ffe066', glow: '#ffbe2e' })
})

export const KNIFE_STATS = Object.freeze({
  slashDamage: 52,
  slashHeadDamage: 68,
  slashBackDamage: 85,
  heavyDamage: 72,
  heavyHeadDamage: 100,
  heavyBackDamage: 150,
  slashDelay: 420,
  heavyDelay: 760,
  slashRange: 3.45,
  heavyRange: 3.85,
  pace: 1.22,
  drawMs: 260
})

const RANK_LABELS = Object.freeze({
  bronze: 'Bronze',
  silver: 'Silver',
  gold: 'Gold',
  platinum: 'Platinum',
  diamond: 'Diamond',
  apex: 'Apex'
})

// Ordered by progression: Default -> Missions (5 Games / 10 Wins / 100 Kills) -> Rank Goals (Gold / Plat / Dia / Apex) -> Premium -> Admin Only
export const KNIVES = Object.freeze([
  Object.freeze({
    id: 'tactical',
    name: 'K-09 Field Knife',
    shortName: 'K-09 Field',
    design: 'Drop-Point Combat',
    skin: 'Parkerized Steel',
    rarity: 'standard',
    isDefault: true,
    unlock: Object.freeze({ type: 'default' }),
    gripStyle: 'standard',
    inspectStyle: 'tactical',
    tagline: 'Standard-issue full-tang combat blade with matte parkerized steel and ribbed G10 grip.',
    swatch: ['#59656c', '#2e3438', '#c6a267'],
    accent: '#9eb2ba'
  }),
  Object.freeze({
    id: 'skeleton_glacier',
    name: 'Skeleton · Arctic Prism',
    shortName: 'Arctic Skeleton',
    design: 'CNC Skeleton Blade',
    skin: 'Glacial Facet',
    rarity: 'classified',
    isDefault: false,
    unlock: Object.freeze({ type: 'games', games: 5 }),
    gripStyle: 'kunai',
    inspectStyle: 'karambit',
    tagline: 'One-piece CNC-milled stealth tang with ring cutout and shimmering crystalline ice facets.',
    swatch: ['#3c8ec9', '#9ae9ff', '#eefbff'],
    accent: '#90e8ff'
  }),
  Object.freeze({
    id: 'stiletto_emerald',
    name: 'Stiletto · Emerald Viper',
    shortName: 'Emerald Stiletto',
    design: 'Italian Switchblade',
    skin: 'Gamma Emerald',
    rarity: 'classified',
    isDefault: false,
    unlock: Object.freeze({ type: 'wins', wins: 10 }),
    gripStyle: 'standard',
    inspectStyle: 'stiletto',
    tagline: 'Needle-slim switchblade with gleaming gold S-guard bolsters and jewel-grade emerald chrome.',
    swatch: ['#073b24', '#1ed47b', '#e6c15c'],
    accent: '#49f2a1'
  }),
  Object.freeze({
    id: 'm9_crimson',
    name: 'M9 Bayonet · Crimson Web',
    shortName: 'Crimson Bayonet',
    design: 'M9 Sawback Bayonet',
    skin: 'Crimson Web',
    rarity: 'covert',
    isDefault: false,
    unlock: Object.freeze({ type: 'kills', kills: 100 }),
    gripStyle: 'standard',
    inspectStyle: 'heavy',
    tagline: 'Heavy sawback military bayonet coated in anodized blood crimson with obsidian web etchings.',
    swatch: ['#b81624', '#5c0c14', '#17191c'],
    accent: '#ff5c6c'
  }),
  Object.freeze({
    id: 'tanto_damascus',
    name: 'Tanto · Gold Damascus',
    shortName: 'Gold Damascus',
    design: 'Neo-Tanto',
    skin: 'Forged Gold Damascus',
    rarity: 'covert',
    isDefault: false,
    unlock: Object.freeze({ type: 'rank', tier: 'gold', minRp: 1200 }),
    gripStyle: 'standard',
    inspectStyle: 'tanto',
    tagline: 'Chisel-point tactical tanto forged from layered obsidian steel and 24k gold Damascus waves.',
    swatch: ['#24272d', '#e5b84b', '#8f242c'],
    accent: '#f5cb69'
  }),
  Object.freeze({
    id: 'kunai_neon',
    name: 'Cyber Kunai · Voltage',
    shortName: 'Voltage Kunai',
    design: 'Tactical Kunai',
    skin: 'Neon Plasma',
    rarity: 'covert',
    isDefault: false,
    unlock: Object.freeze({ type: 'rank', tier: 'platinum', minRp: 1800 }),
    gripStyle: 'kunai',
    inspectStyle: 'kunai',
    tagline: 'Balanced double-edged stealth kunai with spinning pommel ring and glowing cyan-magenta conduits.',
    swatch: ['#161e29', '#2cf5ff', '#ff3bb8'],
    accent: '#42f5ff'
  }),
  Object.freeze({
    id: 'butterfly_doppler',
    name: 'Balisong · Sapphire Doppler',
    shortName: 'Sapphire Balisong',
    design: 'Butterfly Balisong',
    skin: 'Sapphire Nebula',
    rarity: 'mythic',
    isDefault: false,
    unlock: Object.freeze({ type: 'rank', tier: 'diamond', minRp: 2400 }),
    gripStyle: 'butterfly',
    inspectStyle: 'butterfly',
    tagline: 'Twin-channel skeletonized butterfly knife swirled in deep cobalt and electric sapphire.',
    swatch: ['#0a163d', '#1f5eff', '#7be8ff'],
    accent: '#6ac4ff'
  }),
  Object.freeze({
    id: 'kukri_magma',
    name: 'Kukri · Obsidian Magma',
    shortName: 'Magma Kukri',
    design: 'Heavy Kukri',
    skin: 'Volcanic Ember',
    rarity: 'mythic',
    isDefault: false,
    unlock: Object.freeze({ type: 'rank', tier: 'apex', minRp: 3000 }),
    gripStyle: 'standard',
    inspectStyle: 'heavy',
    tagline: 'Forward-swept armored chopping kukri split by incandescent molten magma fissures.',
    swatch: ['#1e181b', '#ff6418', '#ffe47a'],
    accent: '#ff8a42'
  }),
  Object.freeze({
    id: 'karambit_fade',
    name: 'Karambit · Solar Fade',
    shortName: 'Solar Fade',
    design: 'Karambit Claw',
    skin: 'Prismatic Fade',
    rarity: 'premium',
    isDefault: false,
    unlock: Object.freeze({ type: 'premium' }),
    gripStyle: 'reverse',
    inspectStyle: 'karambit',
    tagline: 'Premium exclusive tiger-claw karambit bathed in violet-to-gold mirror chrome fade.',
    swatch: ['#6d38e8', '#e63b8e', '#ffd452'],
    accent: '#f3a6ff'
  }),
  Object.freeze({
    id: 'sovereign_void',
    name: 'Sovereign · Void Relic',
    shortName: 'Void Sovereign',
    design: 'Ceremonial Relic Blade',
    skin: 'Astral Obsidian & Gold',
    rarity: 'special',
    isDefault: false,
    unlock: Object.freeze({ type: 'special' }),
    gripStyle: 'standard',
    inspectStyle: 'sovereign',
    tagline: 'Admin-only ceremonial relic blade with crescent crossguard, gilded astral runes, and floating void core.',
    swatch: ['#120b24', '#8e44ff', '#ffd85e'],
    accent: '#ffe066'
  })
])

const KNIFE_ID_SET = new Set(KNIVES.map((k) => k.id))

export function knifeById(id) {
  return KNIVES.find((k) => k.id === id) || KNIVES[0]
}

export function sanitizeKnife(id) {
  return knifeById(id).id
}

export function knifeRarity(knifeOrId) {
  const k = typeof knifeOrId === 'string' ? knifeById(knifeOrId) : knifeOrId || KNIVES[0]
  return KNIFE_RARITIES[k.rarity] || KNIFE_RARITIES.standard
}

export function normalizeKnifeGrants(raw) {
  let list = raw
  if (typeof raw === 'string') {
    try {
      list = JSON.parse(raw)
    } catch {
      list = []
    }
  }
  if (!Array.isArray(list)) return []
  const seen = new Set()
  const out = []
  for (const item of list) {
    if (typeof item === 'string' && KNIFE_ID_SET.has(item) && !seen.has(item)) {
      seen.add(item)
      out.push(item)
    }
  }
  return out
}

export function knifeUnlockState(knifeOrId, ctx = {}) {
  const k = typeof knifeOrId === 'string' ? knifeById(knifeOrId) : knifeOrId || KNIVES[0]
  const u = k.unlock || { type: 'default' }
  const wins = Math.max(0, Number(ctx?.wins) || 0)
  const losses = Math.max(0, Number(ctx?.losses) || 0)
  const draws = Math.max(0, Number(ctx?.draws) || 0)
  const frags = Math.max(0, Math.round(Number(ctx?.frags ?? ctx?.kills) || 0))
  const matches = Math.max(wins + losses + draws, Math.round(Number(ctx?.matches) || 0))
  const peakRp = Math.max(
    0,
    Math.round(Number(ctx?.peakRp ?? ctx?.peak_rp ?? ctx?.rp) || 0)
  )
  const isAdmin = Boolean(ctx?.isAdmin || ctx?.is_admin || ctx?.admin)
  const isPremium = Boolean(
    ctx?.isPremium ||
      ctx?.premium ||
      ctx?.is_premium ||
      ctx?.tierStatus === 'premium' ||
      ctx?.tier_status === 'premium'
  )
  const granted = normalizeKnifeGrants(ctx?.grantedKnives ?? ctx?.granted_knives)
  const grantedByAdmin = granted.includes(k.id)

  if (k.isDefault || u.type === 'default') {
    return {
      unlocked: true,
      type: 'default',
      grantedByAdmin: false,
      badge: 'DEFAULT',
      shortReq: 'Default',
      requirement: 'Default standard-issue combat knife',
      progress: 1,
      current: 1,
      target: 1
    }
  }

  if (grantedByAdmin) {
    return {
      unlocked: true,
      type: u.type,
      grantedByAdmin: true,
      badge: u.type === 'special' ? 'ADMIN ONLY' : 'ADMIN GRANTED',
      shortReq: u.type === 'special' ? 'Admin Only' : 'Admin Granted',
      requirement: u.type === 'special' ? 'Admin-only relic bestowed by Admin' : 'Granted by Admin',
      progress: 1,
      current: 1,
      target: 1
    }
  }

  if (u.type === 'games') {
    const target = Math.max(1, Number(u.games) || 1)
    const current = Math.min(matches, target)
    const unlocked = matches >= target
    return {
      unlocked,
      type: 'games',
      grantedByAdmin: false,
      badge: `MISSION · ${target} GAMES`,
      shortReq: unlocked ? `${target} Matches` : `${current}/${target} Matches`,
      requirement: unlocked
        ? `Mission complete · Played ${target} matches`
        : `Mission: Play ${target} matches (${current}/${target})`,
      progress: Math.min(1, matches / target),
      current,
      target
    }
  }

  if (u.type === 'wins') {
    const target = Math.max(1, Number(u.wins) || 1)
    const current = Math.min(wins, target)
    const unlocked = wins >= target
    return {
      unlocked,
      type: 'wins',
      grantedByAdmin: false,
      badge: `MISSION · ${target} WINS`,
      shortReq: unlocked ? `${target} Wins` : `${current}/${target} Wins`,
      requirement: unlocked
        ? `Mission complete · Won ${target} matches`
        : `Mission: Win ${target} matches (${current}/${target})`,
      progress: Math.min(1, wins / target),
      current,
      target
    }
  }

  if (u.type === 'kills') {
    const target = Math.max(1, Number(u.kills) || 1)
    const current = Math.min(frags, target)
    const unlocked = frags >= target
    return {
      unlocked,
      type: 'kills',
      grantedByAdmin: false,
      badge: `MISSION · ${target} KILLS`,
      shortReq: unlocked ? `${target} Kills` : `${current}/${target} Kills`,
      requirement: unlocked
        ? `Mission complete · ${target} eliminations`
        : `Mission: Get ${target} kills (${current}/${target})`,
      progress: Math.min(1, frags / target),
      current,
      target
    }
  }

  if (u.type === 'rank') {
    const minRp = Math.max(0, Number(u.minRp) || 0)
    const tierName = RANK_LABELS[u.tier] || String(u.tier || 'Rank')
    const unlocked = peakRp >= minRp
    return {
      unlocked,
      type: 'rank',
      tier: u.tier,
      minRp,
      grantedByAdmin: false,
      badge: `${tierName.toUpperCase()}`,
      shortReq: `${tierName} · ${minRp} RP`,
      requirement: unlocked
        ? `Goal complete · Reached ${tierName} (${minRp}+ RP)`
        : `Goal: Reach ${tierName} rank (${minRp} RP)`,
      progress: minRp > 0 ? Math.min(1, peakRp / minRp) : 1,
      current: Math.min(peakRp, minRp),
      target: minRp
    }
  }

  if (u.type === 'premium') {
    if (!isPremiumGatingActive(ctx)) {
      return {
        unlocked: true,
        type: 'premium',
        grantedByAdmin: false,
        badge: 'FREE ACCESS',
        shortReq: 'Free Play',
        requirement: 'Unlocked · Premium gate currently open to all players',
        progress: 1,
        current: 1,
        target: 1
      }
    }
    return {
      unlocked: isPremium,
      type: 'premium',
      grantedByAdmin: false,
      badge: 'PREMIUM',
      shortReq: 'Premium',
      requirement: isPremium
        ? 'Unlocked with Premium membership'
        : 'Requires Premium membership',
      progress: isPremium ? 1 : 0,
      current: isPremium ? 1 : 0,
      target: 1
    }
  }

  return {
    unlocked: isAdmin,
    type: 'special',
    grantedByAdmin: isAdmin,
    badge: 'ADMIN ONLY',
    shortReq: 'Admin Only',
    requirement: isAdmin
      ? 'Unlocked · Admin-only relic blade'
      : 'Admin only · Granted via Admin Panel',
    progress: isAdmin ? 1 : 0,
    current: isAdmin ? 1 : 0,
    target: 1
  }
}

export function isKnifeUnlocked(knifeOrId, ctx = {}) {
  return knifeUnlockState(knifeOrId, ctx).unlocked
}

export function sanitizeUnlockedKnife(rawId, ctx = {}) {
  const id = sanitizeKnife(rawId)
  return isKnifeUnlocked(id, ctx) ? id : DEFAULT_KNIFE_ID
}

export function unlockedKnives(ctx = {}) {
  return KNIVES.filter((k) => isKnifeUnlocked(k, ctx)).map((k) => k.id)
}

export function newlyUnlockedKnives(prevCtx = {}, nextCtx = {}) {
  return KNIVES.filter((k) => !isKnifeUnlocked(k, prevCtx) && isKnifeUnlocked(k, nextCtx)).map((k) => ({
    kind: 'knife',
    id: k.id,
    name: k.name
  }))
}
