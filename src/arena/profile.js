import {
  DEFAULT_RP,
  calculateMatchRating,
  newlyUnlockedRewards,
  rankForRp,
  sanitizeCallsign,
  sanitizeLoadout,
  unlockedRewards
} from '../../shared/ranking.js'
import { crewNames } from '../../shared/network.js'
import { unlockedPrimaries } from '../../shared/arena.js'
import { normalizeKnifeGrants, sanitizeUnlockedKnife, unlockedKnives } from '../../shared/knives.js'
import { DEFAULT_FREE_DAILY_MATCHES, computeDailyMatchAllowance } from '../../shared/premium.js'

const PROFILE_STORAGE = 'nightshift.arena.profile.v1'
const AUTH_STORAGE = 'nightshift.arena.auth.v1'

export function loadAuthSession() {
  try {
    const raw = JSON.parse(localStorage.getItem(AUTH_STORAGE) || 'null')
    if (raw && typeof raw.token === 'string' && /^[a-f0-9]{64}$/i.test(raw.token) && raw.account?.username) {
      return { token: raw.token, account: raw.account }
    }
  } catch {}
  return null
}

export function saveAuthSession(token, account) {
  try {
    if (!token || !account) {
      localStorage.removeItem(AUTH_STORAGE)
      return
    }
    localStorage.setItem(AUTH_STORAGE, JSON.stringify({ token, account }))
  } catch {}
}

export function clearAuthSession() {
  try {
    localStorage.removeItem(AUTH_STORAGE)
  } catch {}
}

export function resetGuestProfile() {
  const fresh = hydrateLocalProfile({})
  saveLocalProfile(fresh)
  return fresh
}

function makeKey() {
  try {
    return crypto.randomUUID().replaceAll('-', '')
  } catch {
    return Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('')
  }
}

function defaultName(key) {
  let h = 0
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0
  return crewNames[h % crewNames.length]
}

export function hydrateLocalProfile(raw = {}) {
  const key =
    typeof raw.key === 'string' && /^[a-f0-9]{16,64}$/i.test(raw.key) ? raw.key : makeKey()
  const rp = Math.max(0, Math.round(Number.isFinite(raw.rp) ? raw.rp : DEFAULT_RP))
  const peakRp = Math.max(rp, Math.round(Number.isFinite(raw.peakRp) ? raw.peakRp : rp))
  const wins = Math.max(0, Math.round(Number(raw.wins) || 0))
  const losses = Math.max(0, Math.round(Number(raw.losses) || 0))
  const draws = Math.max(0, Math.round(Number(raw.draws) || 0))
  const frags = Math.max(0, Math.round(Number(raw.frags) || 0))
  const deaths = Math.max(0, Math.round(Number(raw.deaths) || 0))
  const matches = Math.max(wins + losses + draws, Math.round(Number(raw.matches) || 0))
  const isAdmin = Boolean(raw.isAdmin || raw.is_admin || raw.admin)
  const isPremium = Boolean(raw.isPremium || raw.is_premium || raw.tierStatus === 'premium')
  const premiumSystemEnabled =
    raw.premiumSystemEnabled === undefined ? true : Boolean(raw.premiumSystemEnabled)
  const dailyMatches = computeDailyMatchAllowance({
    isPremium,
    isAdmin,
    premiumSystemEnabled,
    dailyFreeMatchLimit: raw.dailyMatches?.limit ?? DEFAULT_FREE_DAILY_MATCHES,
    usedToday: raw.dailyMatches?.used ?? 0
  })
  const grantedKnives = normalizeKnifeGrants(raw.grantedKnives ?? raw.granted_knives)
  const knifeCtx = {
    matches,
    wins,
    losses,
    draws,
    frags,
    peakRp,
    rp,
    isAdmin,
    isPremium,
    premiumSystemEnabled,
    grantedKnives
  }
  const loadout = {
    ...sanitizeLoadout(raw.loadout || raw, peakRp),
    knife: sanitizeUnlockedKnife(raw.loadout?.knife ?? raw.knife, knifeCtx)
  }
  const history = Array.isArray(raw.history) ? raw.history.slice(0, 10) : []
  const seasonResults = Array.isArray(raw.seasonResults) ? raw.seasonResults.slice(0, 6) : []
  return {
    key,
    name: sanitizeCallsign(raw.name, defaultName(key)),
    rp,
    peakRp,
    rank: rankForRp(rp),
    peakRank: rankForRp(peakRp),
    wins,
    losses,
    draws,
    frags,
    deaths,
    matches,
    kd: Number((frags / Math.max(1, deaths)).toFixed(2)),
    isAdmin,
    isPremium,
    premiumSystemEnabled,
    dailyMatches,
    subscription: raw.subscription && typeof raw.subscription === 'object' ? raw.subscription : null,
    grantedKnives,
    unlockedKnives: unlockedKnives(knifeCtx),
    unlockedPrimaries: unlockedPrimaries({ isAdmin, isPremium, premiumSystemEnabled }),
    loadout,
    unlocked: unlockedRewards(peakRp),
    history,
    seasonResults
  }
}

export function loadLocalProfile() {
  try {
    const saved = JSON.parse(localStorage.getItem(PROFILE_STORAGE) || '{}')
    const profile = hydrateLocalProfile(saved)
    saveLocalProfile(profile)
    return profile
  } catch {
    return hydrateLocalProfile({})
  }
}

export function saveLocalProfile(profile) {
  try {
    localStorage.setItem(
      PROFILE_STORAGE,
      JSON.stringify({
        key: profile.key,
        name: profile.name,
        rp: profile.rp,
        peakRp: profile.peakRp,
        wins: profile.wins,
        losses: profile.losses,
        draws: profile.draws,
        frags: profile.frags,
        deaths: profile.deaths,
        matches: profile.matches,
        isAdmin: Boolean(profile.isAdmin),
        isPremium: Boolean(profile.isPremium),
        premiumSystemEnabled: profile.premiumSystemEnabled !== false,
        dailyMatches: profile.dailyMatches || null,
        grantedKnives: normalizeKnifeGrants(profile.grantedKnives),
        loadout: profile.loadout,
        history: (profile.history || []).slice(0, 10),
        seasonResults: (profile.seasonResults || []).slice(0, 6)
      })
    )
  } catch {
    /* private mode */
  }
}

export function mergeServerProfile(
  localProfile,
  serverProfile,
  serverHistory = null,
  serverSeasonResults = null
) {
  if (!serverProfile) return localProfile
  const merged = hydrateLocalProfile({
    ...localProfile,
    ...serverProfile,
    history: Array.isArray(serverHistory) ? serverHistory : localProfile.history,
    seasonResults: Array.isArray(serverSeasonResults)
      ? serverSeasonResults
      : localProfile.seasonResults
  })
  saveLocalProfile(merged)
  return merged
}

export function settleLocalProfile(profile, ratingArgs) {
  const result = calculateMatchRating({ ...ratingArgs, playerRp: profile.rp })
  const prevPeak = profile.peakRp
  const nextPeak = Math.max(prevPeak, result.afterRp)
  const newUnlocks = newlyUnlockedRewards(prevPeak, nextPeak)
  const entry = {
    mode: 'competitive-rivals',
    won: result.won ? 1 : result.draw ? 2 : 0,
    score: `${result.myScore}–${result.oppScore}`,
    frags: result.frags,
    deaths: result.deaths,
    oppRp: result.opponentAvgRp,
    rpBefore: result.beforeRp,
    rpAfter: result.afterRp,
    delta: result.delta,
    at: Date.now()
  }
  const updated = hydrateLocalProfile({
    ...profile,
    rp: result.afterRp,
    peakRp: nextPeak,
    wins: profile.wins + (result.won ? 1 : 0),
    losses: profile.losses + (!result.won && !result.draw ? 1 : 0),
    draws: profile.draws + (result.draw ? 1 : 0),
    frags: profile.frags + result.frags,
    deaths: profile.deaths + result.deaths,
    matches: profile.matches + 1,
    history: [entry, ...(profile.history || [])].slice(0, 10)
  })
  saveLocalProfile(updated)
  return {
    settlement: { ...result, peakRp: nextPeak, newUnlocks, profile: updated },
    profile: updated
  }
}
