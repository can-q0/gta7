export const GAME_VERSION = '1.5.0'
export const KNOWN_MAPS = ['drydock', 'breakwater', 'blacktop', 'alpine', 'blackwater']

export const ALLOWED_EVENTS = new Set([
  // Session & lifecycle
  'page_load',
  'page_view',
  'page_exit',
  'arena_enter',
  'city_enter',
  'session_start',
  'session_end',
  'heartbeat',
  'afk_start',
  'afk_end',
  // Account & auth
  'registration_started',
  'registration_completed',
  'registration_abandoned',
  'email_verified',
  'login',
  'logout',
  'account_updated',
  'profile_ready',
  'profile_update',
  // Tutorial & onboarding
  'tutorial_started',
  'tutorial_step',
  'tutorial_completed',
  'tutorial_skipped',
  'tutorial_abandoned',
  // Matchmaking
  'queue_start',
  'queue_join',
  'queue_cancel',
  'queue_abandoned',
  'queue_matched',
  'queue_failed',
  'match_found',
  'match_accepted',
  'match_rejected',
  // Rooms & matches
  'room_create',
  'room_created',
  'room_join',
  'room_creation_failed',
  'match_start',
  'round_complete',
  'match_complete',
  'match_settled',
  'match_won',
  'match_lost',
  'match_abandoned',
  'match_surrendered',
  'spectate_start',
  'spectate_end',
  // Gameplay & mechanics
  'map_select',
  'map_reject',
  'map_loaded',
  'mode_select',
  'market_open',
  'weapon_buy',
  'weapon_kill',
  'nade_throw',
  'bomb_plant',
  'bomb_defuse',
  'bomb_detonate',
  'vehicle_enter',
  'vehicle_destroy',
  'apm_sample',
  'decision_time',
  'comeback_win',
  'lead_lost',
  'advantage_shift',
  // Ranked & progression
  'rating_changed',
  'rank_promoted',
  'rank_demoted',
  'achievement_unlocked',
  'achievement_completed',
  'reward_earned',
  'reward_claimed',
  'challenge_started',
  'challenge_completed',
  'cosmetic_unlocked',
  'cosmetic_equipped',
  'currency_earned',
  'currency_spent',
  'xp_earned',
  'season_joined',
  // Social & organic growth
  'friend_request_sent',
  'friend_request_accepted',
  'invite_sent',
  'invite_accepted',
  'invite_copied',
  'share_profile',
  'share_match',
  'share_achievement',
  'share_leaderboard',
  // Monetization & subscriptions
  'premium_offer_impression',
  'premium_page_view',
  'premium_feature_click',
  'pricing_page_view',
  'checkout_started',
  'checkout_completed',
  'checkout_abandoned',
  'purchase_completed',
  'purchase_failed',
  'refund_completed',
  'chargeback',
  'subscription_started',
  'subscription_renewed',
  'subscription_cancelled',
  'subscription_expired',
  'subscription_renewal_failed',
  'premium_feature_used',
  'premium_system_toggled',
  'premium_granted',
  'premium_revoked',
  'daily_limit_blocked',
  // Feature & UI
  'feature_used',
  'feature_abandoned',
  'button_click',
  'modal_open',
  'modal_dismiss',
  'notification_shown',
  'notification_open',
  'settings_change',
  'search_query',
  'search_failed',
  'rage_click',
  'ui_error',
  // Tournaments & events
  'tournament_registered',
  'tournament_joined',
  'tournament_completed',
  'tournament_abandoned',
  'event_participated',
  // Technical & network
  'perf_load',
  'fps_sample',
  'fps_drop',
  'memory_sample',
  'cpu_sample',
  'input_latency',
  'client_error',
  'js_exception',
  'game_crash',
  'asset_error',
  'render_error',
  'ui_freeze',
  'net_latency',
  'packet_loss',
  'ws_error',
  'ws_disconnect',
  'ws_reconnect',
  'ws_reconnect_failed',
  'sync_error',
  'state_inconsistency',
  'action_delayed',
  'action_failed',
  'hub_connect',
  // Competitive integrity & security
  'player_reported',
  'suspicious_action',
  'impossible_action',
  'invalid_state',
  'unauthorized_request',
  'duplicate_claim',
  'account_warning',
  'account_suspended',
  'account_banned',
  'ban_appeal',
  'account_reactivated'
])

export const CHURN_SIGNALS_CATALOG = [
  { id: 'loss_streak_5', label: 'Five consecutive losses', weight: 14, severity: 'warn' },
  { id: 'loss_streak_10', label: 'Ten consecutive losses', weight: 24, severity: 'crit' },
  { id: 'rating_drop', label: 'Significant rating decrease (-120+ RP)', weight: 16, severity: 'warn' },
  { id: 'multi_demotions', label: 'Multiple rank demotions', weight: 18, severity: 'crit' },
  { id: 'zero_wins_last10', label: 'No wins within the last ten matches', weight: 22, severity: 'crit' },
  { id: 'losing_lower_ranked', label: 'Repeatedly losing against lower-ranked opponents', weight: 12, severity: 'warn' },
  { id: 'matching_stronger', label: 'Repeatedly matching against stronger opponents', weight: 10, severity: 'warn' },
  { id: 'declining_daily_playtime', label: 'Declining daily playtime', weight: 10, severity: 'warn' },
  { id: 'declining_weekly_playtime', label: 'Declining weekly playtime', weight: 12, severity: 'warn' },
  { id: 'declining_session_freq', label: 'Declining session frequency', weight: 12, severity: 'warn' },
  { id: 'declining_matches_per_sess', label: 'Declining matches per session', weight: 10, severity: 'warn' },
  { id: 'declining_session_dur', label: 'Declining session duration', weight: 10, severity: 'warn' },
  { id: 'increasing_session_gap', label: 'Increasing time between sessions', weight: 12, severity: 'warn' },
  { id: 'repeated_abandonment', label: 'Repeated match abandonment', weight: 18, severity: 'crit' },
  { id: 'increasing_surrenders', label: 'Increasing surrender frequency', weight: 14, severity: 'warn' },
  { id: 'repeated_queue_cancel', label: 'Repeated matchmaking cancellation', weight: 14, severity: 'warn' },
  { id: 'excessive_queue_wait', label: 'Excessive matchmaking waiting times (>45s)', weight: 12, severity: 'warn' },
  { id: 'repeated_same_opponents', label: 'Repeatedly matching against the same opponents', weight: 8, severity: 'info' },
  { id: 'repeated_tech_errors', label: 'Repeated technical errors', weight: 16, severity: 'crit' },
  { id: 'frequent_disconnects', label: 'Frequent disconnections', weight: 16, severity: 'crit' },
  { id: 'frequent_crashes', label: 'Frequent game crashes', weight: 22, severity: 'crit' },
  { id: 'high_latency', label: 'High network latency (>140ms)', weight: 14, severity: 'warn' },
  { id: 'incomplete_tutorial', label: 'Incomplete tutorial / onboarding', weight: 10, severity: 'info' },
  { id: 'never_first_match', label: 'Never completing the first match', weight: 18, severity: 'warn' },
  { id: 'leave_after_loss', label: 'Leaving immediately after losing', weight: 12, severity: 'warn' },
  { id: 'leave_after_demotion', label: 'Leaving immediately after rank demotion', weight: 16, severity: 'crit' },
  { id: 'leave_after_update', label: 'Leaving after a game update', weight: 14, severity: 'warn' },
  { id: 'sub_cancelled', label: 'Premium subscription cancellation', weight: 20, severity: 'crit' },
  { id: 'sub_expired', label: 'Expired premium subscription', weight: 16, severity: 'warn' },
  { id: 'sub_renewal_failed', label: 'Failed subscription renewal', weight: 18, severity: 'crit' },
  { id: 'declining_premium_usage', label: 'Declining premium feature usage', weight: 12, severity: 'warn' },
  { id: 'stalled_progression', label: 'No progression over an extended period', weight: 12, severity: 'warn' },
  { id: 'core_inactive', label: 'Previously highly active player becoming inactive', weight: 24, severity: 'crit' }
]

export const TELEMETRY_DOMAINS = [
  { id: 1, key: 'playerInfo', name: 'Player Information', view: 'players', count: 20 },
  { id: 2, key: 'globalMetrics', name: 'Global Player Metrics', view: 'overview', count: 23 },
  { id: 3, key: 'realtime', name: 'Real-Time Player Activity', view: 'overview', count: 20 },
  { id: 4, key: 'playtime', name: 'Playtime & Session Analytics', view: 'engagement', count: 33 },
  { id: 5, key: 'retention', name: 'Retention Analytics', view: 'retention', count: 33 },
  { id: 6, key: 'churn', name: 'Churn & Player Risk Intelligence', view: 'churn', count: 52 },
  { id: 7, key: 'onboarding', name: 'Onboarding & Activation Funnel', view: 'onboarding', count: 36 },
  { id: 8, key: 'segments', name: 'Player Engagement Segmentation', view: 'engagement', count: 27 },
  { id: 9, key: 'gameplayStats', name: 'Individual Gameplay Statistics', view: 'players', count: 45 },
  { id: 10, key: 'matchTelemetry', name: 'Individual Match Telemetry', view: 'competitive', count: 45 },
  { id: 11, key: 'ranked', name: 'Ranked & Competitive Analytics', view: 'competitive', count: 40 },
  { id: 12, key: 'matchmaking', name: 'Matchmaking Analytics', view: 'competitive', count: 31 },
  { id: 13, key: 'maps', name: 'Map Analytics', view: 'maps', count: 26 },
  { id: 14, key: 'mechanics', name: 'Gameplay Mechanics & Balancing', view: 'maps', count: 35 },
  { id: 15, key: 'monetization', name: 'Monetization & Financial Analytics', view: 'monetization', count: 86 },
  { id: 16, key: 'playerFinance', name: 'Individual Player Financial History', view: 'players', count: 21 },
  { id: 17, key: 'features', name: 'Feature & Interface Analytics', view: 'social', count: 33 },
  { id: 18, key: 'progression', name: 'Progression, Rewards & Cosmetics', view: 'monetization', count: 31 },
  { id: 19, key: 'social', name: 'Social & Organic Growth Analytics', view: 'social', count: 29 },
  { id: 20, key: 'tournaments', name: 'Tournament & Event Analytics', view: 'social', count: 22 },
  { id: 21, key: 'technical', name: 'Technical Performance Telemetry', view: 'technical', count: 61 },
  { id: 22, key: 'security', name: 'Competitive Integrity & Security', view: 'technical', count: 27 },
  { id: 23, key: 'versions', name: 'Game Version & Update Analytics', view: 'technical', count: 23 },
  { id: 24, key: 'timeline', name: 'Individual Player Activity Timeline', view: 'players', count: 47 },
  { id: 25, key: 'alerts', name: 'Automated Intelligence & Alerts', view: 'overview', count: 36 }
]

export const str = (v, max = 64) =>
  typeof v === 'string' ? v.replace(/[\x00-\x1f]/g, '').trim().slice(0, max) : ''

export const num = (v, min = -1e9, max = 1e9, fallback = 0) => {
  const n = Number(v)
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, n))
}

export const round1 = (v) => (Number.isFinite(v) ? Math.round(v * 10) / 10 : 0)
export const round2 = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : 0)
export const pct = (part, total) => (total > 0 ? round1((part / total) * 100) : 0)

export const dayKey = (ts) => new Date(ts).toISOString().slice(0, 10)
export const hourKey = (ts) => new Date(ts).toISOString().slice(0, 13) + ':00'
export const monthKey = (ts) => new Date(ts).toISOString().slice(0, 7)

export function weekKey(ts) {
  const d = new Date(ts)
  const day = (d.getUTCDay() + 6) % 7
  const mon = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day))
  return mon.toISOString().slice(0, 10)
}

export function rangeSince(range, now) {
  if (range === '24h') return now - 24 * 3600 * 1000
  if (range === '7d') return now - 7 * 86400 * 1000
  if (range === '30d') return now - 30 * 86400 * 1000
  return 0
}

export function percentile(values, p) {
  if (!values || !values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))
  return round1(sorted[idx])
}

export function median(values) {
  if (!values || !values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? round1(sorted[mid]) : round1((sorted[mid - 1] + sorted[mid]) / 2)
}

export function average(values) {
  if (!values || !values.length) return 0
  return round1(values.reduce((s, v) => s + v, 0) / values.length)
}

export function safeMeta(meta) {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return '{}'
  try {
    const clean = {}
    let count = 0
    for (const [k, v] of Object.entries(meta)) {
      if (count >= 24) break
      const ck = str(k, 32)
      if (!ck) continue
      if (typeof v === 'string') clean[ck] = str(v, 120)
      else if (typeof v === 'number' && Number.isFinite(v)) clean[ck] = Math.round(v * 1000) / 1000
      else if (typeof v === 'boolean') clean[ck] = v
      count++
    }
    return JSON.stringify(clean)
  } catch {
    return '{}'
  }
}

export function parseJson(raw, fallback) {
  try {
    return JSON.parse(raw || '')
  } catch {
    return fallback
  }
}

export function csvCell(v) {
  const s = String(v ?? '')
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}

export function topEntries(obj, limit = 10) {
  return Object.entries(obj || {})
    .filter(([k, v]) => k && v > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([label, count]) => ({ label, count }))
}
