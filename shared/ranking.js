import { clamp } from '../src/random.js'
import { KNIVES, DEFAULT_KNIFE_ID, isKnifeUnlocked } from './knives.js'

export const DEFAULT_RP = 1000

// Monthly Competitive Ranking Seasons (Season 1 launches January 1, 2027 00:00 UTC)
export const SEASON_ONE_YEAR = 2027
export const SEASON_ONE_START_UTC = Date.UTC(SEASON_ONE_YEAR, 0, 1)
export const SEASON_TOP_COUNT = 10

export const SEASON_PRIZES = Object.freeze([
  Object.freeze({ pos: 1, amount: 500, label: '$500', tier: 'gold', title: '1st Place · $500 Cash Prize' }),
  Object.freeze({ pos: 2, amount: 300, label: '$300', tier: 'silver', title: '2nd Place · $300 Cash Prize' }),
  Object.freeze({ pos: 3, amount: 200, label: '$200', tier: 'bronze', title: '3rd Place · $200 Cash Prize' }),
  Object.freeze({ pos: 4, amount: 50, label: '$50', tier: 'cash', title: '4th Place · $50 Cash Prize' }),
  Object.freeze({ pos: 5, amount: 50, label: '$50', tier: 'cash', title: '5th Place · $50 Cash Prize' }),
  Object.freeze({ pos: 6, amount: 50, label: '$50', tier: 'cash', title: '6th Place · $50 Cash Prize' }),
  Object.freeze({ pos: 7, amount: 50, label: '$50', tier: 'cash', title: '7th Place · $50 Cash Prize' }),
  Object.freeze({ pos: 8, amount: 50, label: '$50', tier: 'cash', title: '8th Place · $50 Cash Prize' }),
  Object.freeze({ pos: 9, amount: 50, label: '$50', tier: 'cash', title: '9th Place · $50 Cash Prize' }),
  Object.freeze({ pos: 10, amount: 50, label: '$50', tier: 'cash', title: '10th Place · $50 Cash Prize' })
])

export const SEASON_PRIZE_POOL = SEASON_PRIZES.reduce((sum, p) => sum + p.amount, 0)

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
]
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function seasonPrizeForRank(pos) {
  const n = Math.floor(Number(pos))
  if (!Number.isFinite(n) || n < 1 || n > SEASON_TOP_COUNT) return null
  return SEASON_PRIZES[n - 1]
}

export function seasonInfoById(id) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(id || ''))
  if (!m) return null
  const year = Number(m[1])
  const month = Number(m[2]) - 1
  if (month < 0 || month > 11) return null
  const seasonNumber = Math.max(1, (year - SEASON_ONE_YEAR) * 12 + month + 1)
  const startAt = Date.UTC(year, month, 1)
  const endAt = Date.UTC(year, month + 1, 1)
  return {
    id: `${year}-${String(month + 1).padStart(2, '0')}`,
    seasonNumber,
    label: `Season ${seasonNumber}`,
    monthName: MONTH_NAMES[month],
    monthLabel: `${MONTH_NAMES[month]} ${year}`,
    shortMonth: `${SHORT_MONTHS[month]} ${year}`,
    startAt,
    endAt
  }
}

export function seasonInfo(now = Date.now()) {
  const ts = Number.isFinite(now) ? now : Date.now()
  if (ts < SEASON_ONE_START_UTC) {
    const startAt = SEASON_ONE_START_UTC
    const endAt = Date.UTC(SEASON_ONE_YEAR, 1, 1)
    const preWindowStart = Date.UTC(SEASON_ONE_YEAR - 1, 11, 1)
    const progress = clamp((ts - preWindowStart) / Math.max(1, startAt - preWindowStart), 0, 1)
    return {
      phase: 'upcoming',
      id: `${SEASON_ONE_YEAR}-01`,
      seasonNumber: 1,
      label: 'Season 1',
      monthName: 'January',
      monthLabel: `January ${SEASON_ONE_YEAR}`,
      shortMonth: `Jan ${SEASON_ONE_YEAR}`,
      startAt,
      endAt,
      targetAt: startAt,
      countdownLabel: 'Season 1 starts in',
      payoutNote: 'Starts Jan 1 · Monthly results & rewards at month-end',
      progress,
      prizePool: SEASON_PRIZE_POOL
    }
  }
  const d = new Date(ts)
  const year = d.getUTCFullYear()
  const month = d.getUTCMonth()
  const seasonNumber = (year - SEASON_ONE_YEAR) * 12 + month + 1
  const startAt = Date.UTC(year, month, 1)
  const endAt = Date.UTC(year, month + 1, 1)
  const nextMonthIdx = (month + 1) % 12
  const nextYear = month === 11 ? year + 1 : year
  const progress = clamp((ts - startAt) / Math.max(1, endAt - startAt), 0, 1)
  return {
    phase: 'active',
    id: `${year}-${String(month + 1).padStart(2, '0')}`,
    seasonNumber,
    label: `Season ${seasonNumber}`,
    monthName: MONTH_NAMES[month],
    monthLabel: `${MONTH_NAMES[month]} ${year}`,
    shortMonth: `${SHORT_MONTHS[month]} ${year}`,
    nextLabel: `Season ${seasonNumber + 1}`,
    nextMonthLabel: `${SHORT_MONTHS[nextMonthIdx]} ${nextYear}`,
    startAt,
    endAt,
    targetAt: endAt,
    countdownLabel: 'New season in',
    payoutNote: 'Top 10 win cash · Results & rewards sent at month-end',
    progress,
    prizePool: SEASON_PRIZE_POOL
  }
}

export function seasonCountdown(now = Date.now()) {
  const info = seasonInfo(now)
  const ts = Number.isFinite(now) ? now : Date.now()
  const remainingMs = Math.max(0, info.targetAt - ts)
  const totalMinutes = Math.floor(remainingMs / 60000)
  const days = Math.floor(totalMinutes / 1440)
  const hours = Math.floor((totalMinutes % 1440) / 60)
  const minutes = totalMinutes % 60
  return {
    ...info,
    now: ts,
    remainingMs,
    days,
    hours,
    minutes,
    formatted: `${days}d ${String(hours).padStart(2, '0')}h ${String(minutes).padStart(2, '0')}m`
  }
}

export function softResetSeasonRp(rp) {
  const cur = Math.max(0, Math.round(Number.isFinite(rp) ? rp : DEFAULT_RP))
  return Math.max(0, Math.round(DEFAULT_RP + (cur - DEFAULT_RP) * 0.35))
}

export function buildSeasonSettlement(seasonId, profiles = [], now = Date.now()) {
  const info = seasonInfoById(seasonId)
  if (!info) return null
  const ordered = [...profiles].sort(
    (a, b) =>
      (b.rp ?? DEFAULT_RP) - (a.rp ?? DEFAULT_RP) ||
      (b.wins || 0) - (a.wins || 0) ||
      (b.updated_at || b.updatedAt || 0) - (a.updated_at || a.updatedAt || 0)
  )
  const ranked = ordered.map((r, i) => {
    const pos = i + 1
    const rp = Math.max(0, Math.round(Number.isFinite(r.rp) ? r.rp : DEFAULT_RP))
    const rank = rankForRp(rp)
    const frags = Math.max(0, Math.round(Number(r.frags) || 0))
    const deaths = Math.max(0, Math.round(Number(r.deaths) || 0))
    const wins = Math.max(0, Math.round(Number(r.wins) || 0))
    const losses = Math.max(0, Math.round(Number(r.losses) || 0))
    const matches = Math.max(wins + losses, Math.round(Number(r.matches) || 0))
    const kd = Number((frags / Math.max(1, deaths)).toFixed(2))
    const prize = seasonPrizeForRank(pos)
    const prizeUsd = prize ? prize.amount : 0
    const rewardLabel = prize
      ? pos <= 3
        ? `${prize.label} cash prize`
        : '$50 cash prize'
      : `${rank.label} season finish`
    return {
      pos,
      fullKey: r.key,
      key: String(r.key || '').slice(0, 8),
      name: r.name,
      rp,
      nextRp: softResetSeasonRp(rp),
      rank,
      wins,
      losses,
      matches,
      kd,
      title: r.title || 'contender',
      prize,
      prizeUsd,
      rewardLabel
    }
  })

  const standings = buildTopTenBoard(
    ranked.map(({ fullKey: _fk, nextRp: _nr, prizeUsd: _pu, rewardLabel: _rl, ...rest }) => rest),
    null
  ).slots

  return {
    season: {
      id: info.id,
      seasonNumber: info.seasonNumber,
      label: info.label,
      monthLabel: info.monthLabel,
      startAt: info.startAt,
      endAt: info.endAt,
      settledAt: now,
      totalPlayers: ranked.length,
      standings
    },
    playerRewards: ranked
  }
}

export function buildTopTenBoard(entries = [], localProfile = null) {
  const list = Array.isArray(entries) ? entries.filter(Boolean) : []
  const localKeyShort = localProfile?.key ? String(localProfile.key).slice(0, 8) : ''
  const localNameLow = localProfile?.name ? String(localProfile.name).toLowerCase() : ''

  const matchesLocal = (row) => {
    if (!localProfile || !row) return false
    if (row.isSelf) return true
    if (localKeyShort && row.key && String(row.key).slice(0, 8) === localKeyShort) return true
    if (localNameLow && row.name && String(row.name).toLowerCase() === localNameLow) return true
    return false
  }

  const normalized = list.map((row, idx) => {
    const pos = Number.isFinite(row.pos) ? row.pos : idx + 1
    const rp = Number.isFinite(row.rp) ? Math.round(row.rp) : DEFAULT_RP
    const wins = Math.max(0, Math.round(Number(row.wins) || 0))
    const losses = Math.max(0, Math.round(Number(row.losses) || 0))
    const matches = Math.max(wins + losses, Math.round(Number(row.matches) || 0))
    const kd = Number.isFinite(row.kd) ? Number(row.kd) : 0
    return {
      ...row,
      pos,
      rp,
      rank: row.rank || rankForRp(rp),
      wins,
      losses,
      matches,
      kd,
      occupied: true,
      isSelf: matchesLocal(row),
      prize: seasonPrizeForRank(pos)
    }
  })

  // If offline/unconnected with no server rows, show the local player in slot #1
  if (!normalized.length && localProfile) {
    const rp = Number.isFinite(localProfile.rp) ? Math.round(localProfile.rp) : DEFAULT_RP
    normalized.push({
      pos: 1,
      key: localKeyShort,
      name: localProfile.name,
      rp,
      rank: localProfile.rank || rankForRp(rp),
      wins: localProfile.wins || 0,
      losses: localProfile.losses || 0,
      matches: localProfile.matches || 0,
      kd: localProfile.kd || 0,
      occupied: true,
      isSelf: true,
      prize: seasonPrizeForRank(1)
    })
  }

  const slots = []
  for (let pos = 1; pos <= SEASON_TOP_COUNT; pos++) {
    const existing = normalized[pos - 1]
    if (existing) {
      slots.push({ ...existing, pos, occupied: true, prize: seasonPrizeForRank(pos) })
    } else {
      slots.push({
        pos,
        key: '',
        name: 'Open slot',
        rp: null,
        rank: null,
        wins: 0,
        losses: 0,
        matches: 0,
        kd: 0,
        occupied: false,
        isSelf: false,
        prize: seasonPrizeForRank(pos)
      })
    }
  }

  const meInTop = slots.some((s) => s.occupied && s.isSelf)
  let pinnedSelf = null
  if (localProfile && !meInTop) {
    const found = normalized.find((r) => r.isSelf)
    if (found) {
      pinnedSelf = found
    } else {
      const rp = Number.isFinite(localProfile.rp) ? Math.round(localProfile.rp) : DEFAULT_RP
      pinnedSelf = {
        pos: Math.max(SEASON_TOP_COUNT + 1, normalized.length + 1),
        key: localKeyShort,
        name: localProfile.name,
        rp,
        rank: localProfile.rank || rankForRp(rp),
        wins: localProfile.wins || 0,
        losses: localProfile.losses || 0,
        matches: localProfile.matches || 0,
        kd: localProfile.kd || 0,
        occupied: true,
        isSelf: true,
        prize: null
      }
    }
  }

  return { slots, meInTop, pinnedSelf, totalRanked: normalized.length }
}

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

export function validateUsername(raw) {
  const username = String(raw || '').trim()
  if (username.length < 3) {
    return { ok: false, username, normalized: '', error: 'Username must be at least 3 characters.' }
  }
  if (username.length > 16) {
    return { ok: false, username, normalized: '', error: 'Username must be at most 16 characters.' }
  }
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{2,15}$/.test(username)) {
    return {
      ok: false,
      username,
      normalized: '',
      error: 'Use letters, numbers, _ or - (starting with a letter or number).'
    }
  }
  return { ok: true, username, normalized: username.toLowerCase(), error: '' }
}

export function validateEmail(raw, { required = false } = {}) {
  const email = String(raw || '').trim()
  if (!email) {
    if (required) return { ok: false, email: '', normalized: '', error: 'Enter your email address.' }
    return { ok: true, email: '', normalized: '', error: '' }
  }
  if (email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return { ok: false, email, normalized: '', error: 'Enter a valid email address.' }
  }
  return { ok: true, email, normalized: email.toLowerCase(), error: '' }
}

export function validateVerificationCode(raw) {
  const digits = String(raw || '').replace(/[\s-]+/g, '')
  if (!/^\d{6}$/.test(digits)) {
    return { ok: false, code: '', error: 'Enter the 6-digit code from your email.' }
  }
  return { ok: true, code: digits, error: '' }
}

export function validatePassword(raw) {
  const password = typeof raw === 'string' ? raw : ''
  if (password.length < 6) {
    return { ok: false, error: 'Password must be at least 6 characters.' }
  }
  if (password.length > 72) {
    return { ok: false, error: 'Password must be at most 72 characters.' }
  }
  return { ok: true, error: '' }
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

// Smooth rank-tier RP scaling curve:
// RP earned per win decreases steadily as you climb from Bronze through Apex,
// while defeat penalties tighten so higher tiers require stronger win rates.
export const RANK_SCALE_CURVE = Object.freeze([
  Object.freeze({ rp: 0, gainScale: 1.35, lossScale: 0.52 }),
  Object.freeze({ rp: 600, gainScale: 1.1, lossScale: 0.7 }),
  Object.freeze({ rp: 1000, gainScale: 0.96, lossScale: 0.82 }),
  Object.freeze({ rp: 1200, gainScale: 0.9, lossScale: 0.9 }),
  Object.freeze({ rp: 1800, gainScale: 0.72, lossScale: 1.05 }),
  Object.freeze({ rp: 2400, gainScale: 0.54, lossScale: 1.18 }),
  Object.freeze({ rp: 3000, gainScale: 0.38, lossScale: 1.3 }),
  Object.freeze({ rp: 3600, gainScale: 0.28, lossScale: 1.4 }),
  Object.freeze({ rp: 4500, gainScale: 0.2, lossScale: 1.5 })
])

export function rankScaling(rawRp) {
  const rp = Math.max(0, Number.isFinite(rawRp) ? rawRp : DEFAULT_RP)
  const last = RANK_SCALE_CURVE[RANK_SCALE_CURVE.length - 1]
  let gainScale = last.gainScale
  let lossScale = last.lossScale
  for (let i = 0; i < RANK_SCALE_CURVE.length - 1; i++) {
    const a = RANK_SCALE_CURVE[i]
    const b = RANK_SCALE_CURVE[i + 1]
    if (rp <= b.rp) {
      const t = clamp((rp - a.rp) / Math.max(1, b.rp - a.rp), 0, 1)
      gainScale = a.gainScale + (b.gainScale - a.gainScale) * t
      lossScale = a.lossScale + (b.lossScale - a.lossScale) * t
      break
    }
  }
  return {
    gainScale: Number(gainScale.toFixed(3)),
    lossScale: Number(lossScale.toFixed(3))
  }
}

/**
 * Compute ranked RP delta based on:
 * - Current rank tier progression curve (higher ranks earn less RP per win and risk more on losses)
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
  const { gainScale, lossScale } = rankScaling(beforeRp)

  // 1. Base Elo outcome delta (heavily influenced by opponent rank vs player rank)
  const expected = 1 / (1 + 10 ** ((oppRp - beforeRp) / 400))
  const outcome = won ? 1 : draw ? 0.5 : 0
  const K = 40
  const rawBase = K * (outcome - expected)

  // 2. K/D & frag performance bonus
  const kd = frags / Math.max(1, deaths)
  const net = frags - deaths
  const rawKd =
    frags === 0 && deaths === 0 ? 0 : clamp((kd - 1) * 7.0 + net * 1.4, -10, 16)

  // 3. Opponent rank combat factor (softened on losses so defeats never turn into RP gains)
  const rankGap = effectiveKillRp - beforeRp
  const killWeight = frags > 0 ? Math.min(frags, 6) : 1
  const rawOppMax = !won && !draw ? 5 : 12
  const rawOpponent = clamp((rankGap / 220) * killWeight * 0.85, -6, rawOppMax)

  // 4. Round score margin
  const rawRound = clamp((myScore - oppScore) * 1.2, -5, 5)

  // 5. Apply rank-tier scaling: gains shrink smoothly at higher ranks; losses tighten
  const scaleTerm = (val) => {
    if (won) return Math.round(val * gainScale)
    return Math.round(val * (val >= 0 ? gainScale : lossScale))
  }
  const baseDelta = scaleTerm(rawBase)
  const kdDelta = scaleTerm(rawKd)
  const opponentDelta = scaleTerm(rawOpponent)
  const roundDelta = scaleTerm(rawRound)

  const minWin = Math.max(2, Math.round(7 * gainScale))
  const maxWin = Math.max(8, Math.round(52 * gainScale))
  const minLoss = Math.max(2, Math.round(4 * lossScale))
  const maxLoss = Math.min(55, Math.round(42 * lossScale))

  let delta = baseDelta + kdDelta + opponentDelta + roundDelta
  if (won) delta = clamp(delta, minWin, maxWin)
  else if (!draw) delta = clamp(delta, -maxLoss, -minLoss)
  else delta = clamp(delta, -Math.round(20 * lossScale), Math.round(20 * gainScale))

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
    rankScale: {
      gainScale,
      lossScale
    },
    breakdown: {
      baseDelta,
      kdDelta,
      opponentDelta,
      roundDelta,
      gainScale,
      lossScale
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
  // Center opponent ranks fairly around the player (no artificial upward RP inflation at high tiers)
  const offsets =
    teamSize === 1 ? [40] : [90, -70, 20, -90, 140, -110, 60]
  const rivals = []
  for (let i = 0; i < totalBots; i++) {
    const pickIdx = Math.floor((Math.abs(baseRp * 7 + i * 31 + Date.now()) % pool.length))
    const name = pool.splice(pickIdx, 1)[0] || `Rival ${i + 1}`
    const jitter = Math.round(((Math.random() - 0.5) * 120))
    const rp = Math.max(120, Math.min(3600, baseRp + (offsets[i] || 0) + jitter))
    const rank = rankForRp(rp)
    const team = i < teamSize ? 1 : 0 // First `teamSize` bots fill opposing team; rest fill player's team
    const finish = FINISHES[Math.min(FINISHES.length - 1, rank.index)].id
    const eligibleKnives = KNIVES.filter(
      (k) => k.unlock?.type !== 'special' && isKnifeUnlocked(k, { peakRp: rp, matches: 50 })
    )
    const knife = eligibleKnives[(i + rank.index) % Math.max(1, eligibleKnives.length)]?.id || DEFAULT_KNIFE_ID
    const title = TITLES[Math.min(TITLES.length - 1, rank.index)].id
    rivals.push({
      id: 'rival-' + (i + 1),
      name,
      rp,
      rank,
      team,
      finish,
      knife,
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
