import { clamp } from '../src/random.js'

export const DEFAULT_RP = 1000

export const RANK_TIERS = [
  { id: 'bronze', name: 'Bronze', minRp: 0, span: 600, color: '#cd8a5b', accent: '#f3b78b', divisions: 3 },
  { id: 'silver', name: 'Silver', minRp: 600, span: 600, color: '#c2cfd4', accent: '#edf6f9', divisions: 3 },
  { id: 'gold', name: 'Gold', minRp: 1200, span: 600, color: '#f2c96b', accent: '#fff0b3', divisions: 3 },
  { id: 'platinum', name: 'Platinum', minRp: 1800, span: 600, color: '#6ee0d4', accent: '#bafaf2', divisions: 3 },
  { id: 'diamond', name: 'Diamond', minRp: 2400, span: 600, color: '#7eb8ff', accent: '#c9e2ff', divisions: 3 },
  { id: 'apex', name: 'Apex', minRp: 3000, span: 0, color: '#ff7e9c', accent: '#ffd0db', divisions: 1 }
]

const ROMAN = ['I', 'II', 'III']

export function rankForRp(rawRp) {
  const rp = Math.max(0, Math.round(Number.isFinite(rawRp) ? rawRp : DEFAULT_RP))
  let index = 0
  for (let i = RANK_TIERS.length - 1; i >= 0; i--) {
    if (rp >= RANK_TIERS[i].minRp) {
      index = i
      break
    }
  }
  const tier = RANK_TIERS[index]
  if (tier.divisions === 1) {
    return {
      id: tier.id,
      index,
      tier: tier.name,
      division: '',
      label: tier.name,
      shortLabel: tier.name.slice(0, 3).toUpperCase(),
      color: tier.color,
      accent: tier.accent,
      rp,
      minRp: tier.minRp,
      nextRp: null,
      progress: 1
    }
  }
  const step = tier.span / tier.divisions
  const offset = rp - tier.minRp
  const divIdx = Math.min(tier.divisions - 1, Math.floor(offset / step))
  const divMin = tier.minRp + divIdx * step
  const divNext = divMin + step
  const division = ROMAN[divIdx]
  return {
    id: tier.id,
    index,
    tier: tier.name,
    division,
    label: `${tier.name} ${division}`,
    shortLabel: `${tier.name.slice(0, 3).toUpperCase()} ${division}`,
    color: tier.color,
    accent: tier.accent,
    rp,
    minRp: divMin,
    nextRp: divNext,
    progress: clamp((rp - divMin) / step, 0, 1)
  }
}

export const FINISHES = [
  {
    id: 'steel',
    name: 'Drydock Steel',
    tier: 'bronze',
    minRp: 0,
    shell: '#52616a',
    polymer: '#303b3d',
    inlay: '#b88c58',
    luminous: '#9be9d3',
    swatch: ['#52616a', '#b88c58']
  },
  {
    id: 'silver',
    name: 'Brushed Chrome',
    tier: 'silver',
    minRp: 600,
    shell: '#9fb0b8',
    polymer: '#334045',
    inlay: '#e3edf2',
    luminous: '#b5f3ff',
    swatch: ['#9fb0b8', '#e3edf2']
  },
  {
    id: 'gold',
    name: 'Sunburst Gold',
    tier: 'gold',
    minRp: 1200,
    shell: '#b88e3d',
    polymer: '#2a241d',
    inlay: '#ffd978',
    luminous: '#ffe38a',
    swatch: ['#b88e3d', '#ffd978']
  },
  {
    id: 'platinum',
    name: 'Tide Platinum',
    tier: 'platinum',
    minRp: 1800,
    shell: '#5eb8b4',
    polymer: '#1f3438',
    inlay: '#baf7ef',
    luminous: '#73fff0',
    swatch: ['#5eb8b4', '#baf7ef']
  },
  {
    id: 'diamond',
    name: 'Cobalt Carbon',
    tier: 'diamond',
    minRp: 2400,
    shell: '#4c7fd6',
    polymer: '#1a2538',
    inlay: '#a9ceff',
    luminous: '#8cc4ff',
    swatch: ['#4c7fd6', '#a9ceff']
  },
  {
    id: 'apex',
    name: 'Crimson Eclipse',
    tier: 'apex',
    minRp: 3000,
    shell: '#2b2229',
    polymer: '#171316',
    inlay: '#ff6f94',
    luminous: '#ff87a6',
    swatch: ['#2b2229', '#ff6f94']
  }
]

export const RETICLES = [
  { id: 'cross', name: 'Classic Cross', tier: 'bronze', minRp: 0 },
  { id: 'dot', name: 'Precision Dot', tier: 'silver', minRp: 600 },
  { id: 'bracket', name: 'Gold Bracket', tier: 'gold', minRp: 1200 },
  { id: 'diamond', name: 'Platinum Diamond', tier: 'platinum', minRp: 1800 },
  { id: 'halo', name: 'Apex Halo', tier: 'diamond', minRp: 2400 }
]

export const TITLES = [
  { id: 'contender', name: 'Contender', tier: 'bronze', minRp: 0 },
  { id: 'runner', name: 'Street Silver', tier: 'silver', minRp: 600 },
  { id: 'enforcer', name: 'Gold Enforcer', tier: 'gold', minRp: 1200 },
  { id: 'striker', name: 'Platinum Striker', tier: 'platinum', minRp: 1800 },
  { id: 'phantom', name: 'Diamond Phantom', tier: 'diamond', minRp: 2400 },
  { id: 'legend', name: 'Apex Legend', tier: 'apex', minRp: 3000 }
]

export function finishById(id) {
  return FINISHES.find((f) => f.id === id) || FINISHES[0]
}

export function reticleById(id) {
  return RETICLES.find((r) => r.id === id) || RETICLES[0]
}

export function titleById(id) {
  return TITLES.find((t) => t.id === id) || TITLES[0]
}

export function unlockedRewards(peakRp) {
  const peak = Math.max(0, Number(peakRp) || 0)
  return {
    finishes: FINISHES.filter((f) => peak >= f.minRp),
    reticles: RETICLES.filter((r) => peak >= r.minRp),
    titles: TITLES.filter((t) => peak >= t.minRp)
  }
}

export function newlyUnlockedRewards(prevPeakRp, nextPeakRp) {
  const prev = Math.max(0, Number(prevPeakRp) || 0)
  const next = Math.max(prev, Number(nextPeakRp) || 0)
  if (next <= prev) return []
  const items = []
  for (const f of FINISHES)
    if (f.minRp > prev && f.minRp <= next)
      items.push({ kind: 'finish', id: f.id, name: f.name, tier: f.tier, label: 'Weapon finish' })
  for (const r of RETICLES)
    if (r.minRp > prev && r.minRp <= next)
      items.push({ kind: 'reticle', id: r.id, name: r.name, tier: r.tier, label: 'Reticle' })
  for (const t of TITLES)
    if (t.minRp > prev && t.minRp <= next)
      items.push({ kind: 'title', id: t.id, name: t.name, tier: t.tier, label: 'Callsign title' })
  return items
}

export function sanitizeLoadout(loadout, peakRp) {
  const peak = Math.max(0, Number(peakRp) || 0)
  const finish = FINISHES.find((f) => f.id === loadout?.finish && peak >= f.minRp)?.id || 'steel'
  const reticle = RETICLES.find((r) => r.id === loadout?.reticle && peak >= r.minRp)?.id || 'cross'
  const title = TITLES.find((t) => t.id === loadout?.title && peak >= t.minRp)?.id || 'contender'
  return { finish, reticle, title }
}

export function sanitizeCallsign(raw, fallback = 'Juno') {
  const clean = String(raw || '')
    .replace(/[^a-zA-Z0-9 _-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 16)
  return clean || fallback
}

// Group rules for Friendly mode vs locked official Competitive rules
export const COMPETITIVE_RULES = Object.freeze({
  winScore: 5,
  roundSec: 75,
  weapons: 'all',
  maxHp: 100,
  friendlyFire: false
})

export const DEFAULT_RULES = Object.freeze({ ...COMPETITIVE_RULES })

const ALLOWED_WINS = [3, 5, 7]
const ALLOWED_ROUND_SEC = [45, 75, 120]
const ALLOWED_WEAPONS = ['all', 'carbine', 'sidearm']
const ALLOWED_HP = [50, 100, 150]

export function sanitizeRules(input = {}, competitive = false) {
  if (competitive) return { ...COMPETITIVE_RULES }
  const winScore = ALLOWED_WINS.includes(Number(input.winScore))
    ? Number(input.winScore)
    : DEFAULT_RULES.winScore
  const roundSec = ALLOWED_ROUND_SEC.includes(Number(input.roundSec))
    ? Number(input.roundSec)
    : DEFAULT_RULES.roundSec
  const weapons = ALLOWED_WEAPONS.includes(input.weapons) ? input.weapons : DEFAULT_RULES.weapons
  const maxHp = ALLOWED_HP.includes(Number(input.maxHp)) ? Number(input.maxHp) : DEFAULT_RULES.maxHp
  const friendlyFire = Boolean(input.friendlyFire)
  return { winScore, roundSec, weapons, maxHp, friendlyFire }
}

/**
 * Compute ranked RP delta based on:
 * - Match outcome vs opponent average RP (Elo expected score)
 * - Match K/D ratio and net eliminations
 * - Opponent rank differential on kills (beating / eliminating higher ranks grants bonus RP)
 * - Round score differential
 */
export function calculateMatchRating({
  playerRp,
  opponentAvgRp,
  elimAvgRp = null,
  frags = 0,
  deaths = 0,
  won = false,
  draw = false,
  myScore = 0,
  oppScore = 0
}) {
  const beforeRp = Math.max(0, Math.round(Number.isFinite(playerRp) ? playerRp : DEFAULT_RP))
  const oppRp = Math.max(0, Math.round(Number.isFinite(opponentAvgRp) ? opponentAvgRp : DEFAULT_RP))
  const effectiveKillRp =
    frags > 0 && Number.isFinite(elimAvgRp) ? Math.round(elimAvgRp) : oppRp

  // 1. Base Elo outcome delta (heavily influenced by opponent rank vs player rank)
  const expected = 1 / (1 + 10 ** ((oppRp - beforeRp) / 400))
  const outcome = won ? 1 : draw ? 0.5 : 0
  const K = 36
  const baseDelta = Math.round(K * (outcome - expected))

  // 2. K/D & frag performance bonus
  const kd = frags / Math.max(1, deaths)
  const net = frags - deaths
  const kdDelta =
    frags === 0 && deaths === 0
      ? 0
      : clamp(Math.round((kd - 1) * 7.5 + net * 1.6), -10, 18)

  // 3. Opponent rank combat factor (killing higher-ranked players awards bonus; struggling vs lower costs more)
  const rankGap = effectiveKillRp - beforeRp
  const killWeight = frags > 0 ? Math.min(frags, 6) : 1
  const opponentDelta = clamp(Math.round((rankGap / 220) * killWeight * 0.85), -6, 12)

  // 4. Round score margin
  const roundDelta = clamp(Math.round((myScore - oppScore) * 1.25), -5, 5)

  let delta = baseDelta + kdDelta + opponentDelta + roundDelta
  if (won) delta = Math.max(6, delta)
  else if (!draw) delta = Math.min(4, delta)
  delta = clamp(delta, -45, 60)

  const afterRp = Math.max(0, beforeRp + delta)
  const beforeRank = rankForRp(beforeRp)
  const afterRank = rankForRp(afterRp)
  const promoted =
    afterRank.index > beforeRank.index ||
    (afterRank.index === beforeRank.index && afterRank.label !== beforeRank.label && afterRp > beforeRp)
  const demoted =
    afterRank.index < beforeRank.index ||
    (afterRank.index === beforeRank.index && afterRank.label !== beforeRank.label && afterRp < beforeRp)

  return {
    beforeRp,
    afterRp,
    delta,
    opponentAvgRp: oppRp,
    kd: Number(kd.toFixed(2)),
    frags,
    deaths,
    won,
    draw,
    myScore,
    oppScore,
    beforeRank,
    afterRank,
    promoted,
    demoted,
    breakdown: {
      baseDelta,
      kdDelta,
      opponentDelta,
      roundDelta
    }
  }
}

const RIVAL_NAMES = [
  'Rook',
  'Vex',
  'Sable',
  'Kira',
  'Mako',
  'Nyx',
  'Talon',
  'Onyx',
  'Cinder',
  'Bram',
  'Zara',
  'Flux'
]

export function botSkillForRp(rp) {
  // Smoothly maps 0..3200 RP -> 0.56..1.14 bot proficiency
  return Number(clamp(0.56 + (Math.max(0, rp) / 3200) * 0.58, 0.56, 1.14).toFixed(2))
}

export function botLevelForRp(rp) {
  const n = Math.max(0, Number(rp) || 0)
  if (n >= 1600) return 'hard'
  if (n >= 800) return 'medium'
  return 'easy'
}

export function rankedRivalsFor(playerRp, teamSize = 2, excludeName = '') {
  const baseRp = Math.max(0, Math.round(Number.isFinite(playerRp) ? playerRp : DEFAULT_RP))
  const pool = RIVAL_NAMES.filter((n) => n.toLowerCase() !== String(excludeName).toLowerCase())
  const totalBots = Math.max(1, teamSize * 2 - 1)
  // Spread opponent ranks around the player (one tougher higher-rank rival, one near-rank, etc.)
  const offsets =
    teamSize === 1 ? [140] : [180, -40, 60, -130, 260, -90, 110]
  const rivals = []
  for (let i = 0; i < totalBots; i++) {
    const pickIdx = Math.floor((Math.abs(baseRp * 7 + i * 31 + Date.now()) % pool.length))
    const name = pool.splice(pickIdx, 1)[0] || `Rival ${i + 1}`
    const jitter = Math.round(((Math.random() - 0.5) * 140))
    const rp = Math.max(120, Math.min(3400, baseRp + (offsets[i] || 0) + jitter))
    const rank = rankForRp(rp)
    const team = i < teamSize ? 1 : 0 // First `teamSize` bots fill opposing team; rest fill player's team
    const finish = FINISHES[Math.min(FINISHES.length - 1, rank.index)].id
    const title = TITLES[Math.min(TITLES.length - 1, rank.index)].id
    rivals.push({
      id: 'rival-' + (i + 1),
      name,
      rp,
      rank,
      team,
      finish,
      title,
      skill: botSkillForRp(rp),
      level: botLevelForRp(rp),
      isBot: true
    })
  }
  return rivals
}

export function rankCrestSvg(tierId, size = 20) {
  const tier = RANK_TIERS.find((t) => t.id === tierId) || RANK_TIERS[0]
  const inner = {
    bronze: '<path d="M12 6.5 16.5 11 12 17.5 7.5 11Z" fill="currentColor" opacity=".88"/>',
    silver:
      '<path d="M12 5.5 17 10.5 12 18 7 10.5Z" fill="currentColor" opacity=".85"/><path d="M12 8v7" stroke="#151e20" stroke-width="1.5"/>',
    gold: '<path d="m12 5.2 2 4.1 4.5.6-3.2 3.1.8 4.5L12 15.4 7.9 17.5l.8-4.5L5.5 9.9l4.5-.6Z" fill="currentColor"/>',
    platinum:
      '<path d="M12 4.5 18 10 12 19 6 10Z" fill="currentColor" opacity=".92"/><path d="M12 7.2 15 10.5 12 15.2 9 10.5Z" fill="#151e20" opacity=".45"/>',
    diamond:
      '<path d="M7.5 6h9L20 10.5 12 19.5 4 10.5Z" fill="currentColor" opacity=".92"/><path d="M7.5 6 12 19.5 16.5 6M4 10.5h16" stroke="#151e20" stroke-width="1.2" opacity=".45"/>',
    apex: '<path d="M12 3.5 15.5 9l4.5-1.5-2.3 7.5L12 20.5 6.3 15 4 7.5 8.5 9Z" fill="currentColor"/><circle cx="12" cy="11.5" r="2.1" fill="#151e20" opacity=".55"/>'
  }[tier.id]
  return `<svg class="ar-crest" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" style="color:${tier.color}"><path d="M12 2 20 5.5v6.2c0 5.3-3.5 8.8-8 10.3-4.5-1.5-8-5-8-10.3V5.5Z" fill="#152023" stroke="currentColor" stroke-width="1.7"/>${inner}</svg>`
}
