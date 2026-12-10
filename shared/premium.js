export const DEFAULT_FREE_DAILY_MATCHES = 6
export const MIN_FREE_DAILY_MATCHES = 1
export const MAX_FREE_DAILY_MATCHES = 100
export const PREMIUM_PRICE_USD = 4.99
export const PREMIUM_PRICE_CENTS = 499
export const PREMIUM_PRICE_LABEL = '$4.99/mo'
export const PREMIUM_PLAN_NAME = 'Nightshift Arena Premium'

export const DEFAULT_PREMIUM_SETTINGS = Object.freeze({
  enabled: true,
  dailyFreeMatchLimit: DEFAULT_FREE_DAILY_MATCHES,
  updatedAt: 0
})

export const PREMIUM_PERKS = Object.freeze([
  {
    id: 'unlimited_matches',
    title: 'Unlimited Daily Matches',
    detail: 'Play unlimited Competitive, Rivals, and Friendly matches every day with zero cooldowns.'
  },
  {
    id: 'exclusive_knives',
    title: 'Exclusive Karambit · Solar Fade',
    detail: 'Instant access to Premium 3D melee blades and future Premium arsenal drops.'
  },
  {
    id: 'operator_badge',
    title: 'Premium Operator Crest',
    detail: 'Stand out with a gold & violet Premium tier badge on your Operator card and profile.'
  },
  {
    id: 'supporter_status',
    title: 'Priority Competitive Standing',
    detail: 'Support Port Calder Arena servers and unlock early access to upcoming seasonal perks.'
  }
])

export function utcDayKey(now = Date.now()) {
  const d = new Date(Number.isFinite(now) ? now : Date.now())
  return d.toISOString().slice(0, 10)
}

export function nextUtcMidnight(now = Date.now()) {
  const d = new Date(Number.isFinite(now) ? now : Date.now())
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 0, 0)
}

export function formatResetCountdown(resetAt, now = Date.now()) {
  const diffMs = Math.max(0, (Number(resetAt) || nextUtcMidnight(now)) - now)
  const totalMin = Math.ceil(diffMs / 60000)
  if (totalMin <= 1) return '<1m'
  const hours = Math.floor(totalMin / 60)
  const mins = totalMin % 60
  if (hours <= 0) return `${mins}m`
  return `${hours}h ${String(mins).padStart(2, '0')}m`
}

export function normalizePremiumSettings(raw = {}) {
  const enabled =
    raw?.enabled === undefined || raw?.enabled === null
      ? DEFAULT_PREMIUM_SETTINGS.enabled
      : raw.enabled === true || raw.enabled === '1' || raw.enabled === 'true' || raw.enabled === 1
  const rawLimit = Number(raw?.dailyFreeMatchLimit ?? raw?.dailyLimit ?? DEFAULT_FREE_DAILY_MATCHES)
  const dailyFreeMatchLimit = Number.isFinite(rawLimit)
    ? Math.max(MIN_FREE_DAILY_MATCHES, Math.min(MAX_FREE_DAILY_MATCHES, Math.round(rawLimit)))
    : DEFAULT_FREE_DAILY_MATCHES
  const updatedAt = Math.max(0, Math.round(Number(raw?.updatedAt) || 0))
  return { enabled, dailyFreeMatchLimit, updatedAt }
}

export function isPremiumGatingActive(ctx = {}) {
  if (!ctx || typeof ctx !== 'object') return true
  if (ctx.premiumSystemEnabled === false) return false
  if (ctx.premiumSystem && ctx.premiumSystem.enabled === false) return false
  return true
}

export function computeDailyMatchAllowance({
  isPremium = false,
  isAdmin = false,
  premiumSystemEnabled = true,
  dailyFreeMatchLimit = DEFAULT_FREE_DAILY_MATCHES,
  usedToday = 0,
  now = Date.now()
} = {}) {
  const settings = normalizePremiumSettings({
    enabled: premiumSystemEnabled,
    dailyFreeMatchLimit
  })
  const used = Math.max(0, Math.round(Number(usedToday) || 0))
  const limit = settings.dailyFreeMatchLimit
  const enforced = settings.enabled
  const unlimited = !enforced || Boolean(isPremium) || Boolean(isAdmin)
  const remaining = unlimited ? null : Math.max(0, limit - used)
  const allowed = unlimited || used < limit
  const reason = !enforced
    ? 'system_disabled'
    : isAdmin
      ? 'admin'
      : isPremium
        ? 'premium'
        : allowed
          ? 'freemium_ok'
          : 'daily_limit_reached'

  return {
    day: utcDayKey(now),
    used,
    limit,
    remaining,
    unlimited,
    enforced,
    allowed,
    reason,
    resetAt: nextUtcMidnight(now)
  }
}

export function dailyLimitErrorMessage(allowance) {
  const limit = allowance?.limit ?? DEFAULT_FREE_DAILY_MATCHES
  const used = allowance?.used ?? limit
  return `Daily match limit reached (${used}/${limit}). Upgrade to Premium for unlimited daily matches.`
}
