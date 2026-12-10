import { DurableObject } from 'cloudflare:workers'
import {
  DEFAULT_RP,
  buildSeasonSettlement,
  calculateMatchRating,
  newlyUnlockedRewards,
  rankForRp,
  rankedRivalsFor,
  sanitizeCallsign,
  sanitizeLoadout,
  seasonCountdown,
  seasonInfo,
  seasonInfoById,
  seasonPrizeForRank,
  unlockedRewards,
  validateEmail,
  validatePassword,
  validateUsername,
  validateVerificationCode
} from '../shared/ranking.js'
import { crewNames } from '../shared/network.js'
import { AnalyticsStore } from './analytics-store.js'
import { emailConfig, sendPasswordResetEmail, sendVerificationEmail } from './email.js'
import { clerkConfig, verifyClerkToken } from './clerk.js'
import {
  createPolarCheckout,
  createPolarCustomerPortal,
  extractPolarPlayerKey,
  getPolarCheckout,
  polarConfig,
  publicPolarConfig
} from './polar.js'
import { calculateCreatorPayout, validateCreatorSubmission } from '../shared/creator-program.js'
import {
  ADMIN_SPECIAL_KNIFE_ID,
  DEFAULT_KNIFE_ID,
  isKnifeUnlocked,
  knifeById,
  newlyUnlockedKnives,
  normalizeKnifeGrants,
  sanitizeKnife,
  sanitizeUnlockedKnife,
  unlockedKnives
} from '../shared/knives.js'
import { unlockedPrimaries } from '../shared/arena.js'
import { extractRequestBotSignals } from '../shared/bot-detect.js'
import {
  DEFAULT_FREE_DAILY_MATCHES,
  computeDailyMatchAllowance,
  dailyLimitErrorMessage,
  normalizePremiumSettings,
  utcDayKey
} from '../shared/premium.js'

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const roomCode = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => alphabet[n % 32]).join('')
const randomHex = (bytes) =>
  Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, '0')).join('')
const randomSixDigitCode = () => {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1000000
  return String(n).padStart(6, '0')
}

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000
const EMAIL_TOKEN_TTL_MS = 15 * 60 * 1000
const EMAIL_RESEND_COOLDOWN_MS = 60 * 1000
const EMAIL_MAX_ATTEMPTS = 5
const PBKDF2_ITERS = 100000

const normMap = (m) =>
  m === 'breakwater' || m === 'blacktop' || m === 'alpine' || m === 'blackwater' ? m : 'drydock'
export const validPlayerKey = (key) => typeof key === 'string' && /^[a-f0-9]{16,64}$/i.test(key)
export const validSessionToken = (token) => typeof token === 'string' && /^[a-f0-9]{64}$/i.test(token)

function hexToBytes(hex) {
  const out = new Uint8Array(hex.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return out
}

function bytesToHex(buf) {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('')
}

function timingSafeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

async function hashPassword(password, saltHex = randomHex(16), iterations = PBKDF2_ITERS) {
  const enc = new TextEncoder()
  const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, [
    'deriveBits'
  ])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: hexToBytes(saltHex), iterations, hash: 'SHA-256' },
    keyMaterial,
    256
  )
  return `pbkdf2$${iterations}$${saltHex}$${bytesToHex(bits)}`
}

async function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$')
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false
  const iterations = Number(parts[1])
  const saltHex = parts[2]
  if (!Number.isFinite(iterations) || iterations < 10000 || iterations > 200000 || !/^[a-f0-9]{32}$/i.test(saltHex))
    return false
  const candidate = await hashPassword(password, saltHex, iterations)
  return timingSafeEqualHex(candidate, stored)
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text)))
  return bytesToHex(digest)
}

function publicAccount(row) {
  if (!row) return null
  return {
    id: row.id,
    username: row.username,
    email: row.email || '',
    emailVerified: Boolean(row.email_verified),
    verifiedAt: row.verified_at || 0,
    authProvider: row.clerk_user_id ? 'clerk' : 'local',
    playerKey: row.player_key,
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at
  }
}

function defaultNameFor(key) {
  let h = 0
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0
  return crewNames[h % crewNames.length]
}

function hydrateProfile(row, isPremiumExternal = false, opts = {}) {
  const rank = rankForRp(row.rp)
  const peakRank = rankForRp(row.peak_rp)
  const grantedKnives = normalizeKnifeGrants(row.granted_knives)
  const isPremium = Boolean(row.is_premium || isPremiumExternal)
  const isAdmin = Boolean(row.is_admin)
  const premiumSystem = normalizePremiumSettings(opts?.premiumSystem || {})
  const premiumSystemEnabled = premiumSystem.enabled
  const knifeCtx = {
    matches: row.matches,
    wins: row.wins,
    losses: row.losses,
    draws: row.draws,
    frags: row.frags,
    peakRp: row.peak_rp,
    rp: row.rp,
    isPremium,
    isAdmin,
    premiumSystemEnabled,
    grantedKnives
  }
  const loadout = {
    ...sanitizeLoadout({ finish: row.finish, reticle: row.reticle, title: row.title }, row.peak_rp),
    knife: sanitizeUnlockedKnife(row.knife, knifeCtx)
  }
  const kd = row.frags / Math.max(1, row.deaths)
  const dailyMatches =
    opts?.dailyMatches ||
    computeDailyMatchAllowance({
      isPremium,
      isAdmin,
      premiumSystemEnabled,
      dailyFreeMatchLimit: premiumSystem.dailyFreeMatchLimit,
      usedToday: opts?.usedToday || 0
    })
  return {
    key: row.key,
    name: row.name,
    rp: row.rp,
    peakRp: row.peak_rp,
    rank,
    peakRank,
    wins: row.wins,
    losses: row.losses,
    draws: row.draws,
    frags: row.frags,
    deaths: row.deaths,
    matches: row.matches,
    kd: Number(kd.toFixed(2)),
    isAdmin,
    isPremium,
    premiumSystemEnabled,
    dailyMatches,
    grantedKnives,
    unlockedKnives: unlockedKnives(knifeCtx),
    unlockedPrimaries: unlockedPrimaries({ isAdmin, isPremium, premiumSystemEnabled }),
    loadout,
    unlocked: unlockedRewards(row.peak_rp)
  }
}

export class MatchHub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    this.sql = ctx.storage.sql
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS profiles (
        key TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        rp INTEGER NOT NULL,
        peak_rp INTEGER NOT NULL,
        wins INTEGER NOT NULL DEFAULT 0,
        losses INTEGER NOT NULL DEFAULT 0,
        draws INTEGER NOT NULL DEFAULT 0,
        frags INTEGER NOT NULL DEFAULT 0,
        deaths INTEGER NOT NULL DEFAULT 0,
        matches INTEGER NOT NULL DEFAULT 0,
        finish TEXT NOT NULL DEFAULT 'steel',
        reticle TEXT NOT NULL DEFAULT 'cross',
        title TEXT NOT NULL DEFAULT 'contender',
        knife TEXT NOT NULL DEFAULT 'tactical',
        granted_knives TEXT NOT NULL DEFAULT '[]',
        is_premium INTEGER NOT NULL DEFAULT 0,
        is_admin INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        player_key TEXT NOT NULL,
        mode TEXT NOT NULL,
        won INTEGER NOT NULL,
        score TEXT NOT NULL,
        frags INTEGER NOT NULL,
        deaths INTEGER NOT NULL,
        opp_rp INTEGER NOT NULL,
        rp_before INTEGER NOT NULL,
        rp_after INTEGER NOT NULL,
        delta INTEGER NOT NULL,
        at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS solo_tickets (
        ticket TEXT PRIMARY KEY,
        player_key TEXT NOT NULL,
        rivals TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS season_meta (
        k TEXT PRIMARY KEY,
        v TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS seasons (
        id TEXT PRIMARY KEY,
        season_number INTEGER NOT NULL,
        label TEXT NOT NULL,
        month_label TEXT NOT NULL,
        start_at INTEGER NOT NULL,
        end_at INTEGER NOT NULL,
        settled_at INTEGER NOT NULL,
        total_players INTEGER NOT NULL DEFAULT 0,
        standings TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS season_rewards (
        season_id TEXT NOT NULL,
        player_key TEXT NOT NULL,
        player_name TEXT NOT NULL,
        final_pos INTEGER NOT NULL,
        final_rp INTEGER NOT NULL,
        rank_label TEXT NOT NULL,
        rank_id TEXT NOT NULL,
        wins INTEGER NOT NULL DEFAULT 0,
        losses INTEGER NOT NULL DEFAULT 0,
        kd REAL NOT NULL DEFAULT 0,
        prize_usd INTEGER NOT NULL DEFAULT 0,
        reward_label TEXT NOT NULL,
        settled_at INTEGER NOT NULL,
        PRIMARY KEY (season_id, player_key)
      );
      CREATE TABLE IF NOT EXISTS accounts (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL,
        username_norm TEXT NOT NULL UNIQUE,
        email TEXT NOT NULL DEFAULT '',
        email_norm TEXT NOT NULL DEFAULT '',
        password_hash TEXT NOT NULL,
        player_key TEXT NOT NULL UNIQUE,
        email_verified INTEGER NOT NULL DEFAULT 0,
        verified_at INTEGER NOT NULL DEFAULT 0,
        clerk_user_id TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL,
        last_login_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        account_id TEXT NOT NULL,
        player_key TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS email_tokens (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL,
        purpose TEXT NOT NULL,
        email TEXT NOT NULL,
        code_hash TEXT NOT NULL,
        link_hash TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS creator_submissions (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL,
        player_key TEXT NOT NULL,
        username TEXT NOT NULL,
        platform TEXT NOT NULL,
        format TEXT NOT NULL,
        url TEXT NOT NULL,
        url_norm TEXT NOT NULL,
        views INTEGER NOT NULL,
        estimated_usd REAL NOT NULL,
        payout_contact TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS daily_match_usage (
        player_key TEXT NOT NULL,
        day TEXT NOT NULL,
        matches_used INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (player_key, day)
      );
      CREATE TABLE IF NOT EXISTS daily_match_ledger (
        match_ref TEXT NOT NULL,
        player_key TEXT NOT NULL,
        day TEXT NOT NULL,
        mode TEXT NOT NULL,
        at INTEGER NOT NULL,
        PRIMARY KEY (match_ref, player_key)
      );
      CREATE TABLE IF NOT EXISTS polar_customers (
        player_key TEXT PRIMARY KEY,
        polar_customer_id TEXT NOT NULL DEFAULT '',
        polar_subscription_id TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT '',
        current_period_end INTEGER NOT NULL DEFAULT 0,
        cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS polar_webhook_events (
        event_id TEXT PRIMARY KEY,
        event_type TEXT NOT NULL,
        player_key TEXT NOT NULL DEFAULT '',
        at INTEGER NOT NULL
      );
    `)
    try {
      this.sql.exec('ALTER TABLE accounts ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0')
    } catch {}
    try {
      this.sql.exec('ALTER TABLE accounts ADD COLUMN verified_at INTEGER NOT NULL DEFAULT 0')
    } catch {}
    try {
      this.sql.exec("ALTER TABLE accounts ADD COLUMN clerk_user_id TEXT NOT NULL DEFAULT ''")
    } catch {}
    try {
      this.sql.exec("ALTER TABLE profiles ADD COLUMN knife TEXT NOT NULL DEFAULT 'tactical'")
    } catch {}
    try {
      this.sql.exec("ALTER TABLE profiles ADD COLUMN granted_knives TEXT NOT NULL DEFAULT '[]'")
    } catch {}
    try {
      this.sql.exec('ALTER TABLE profiles ADD COLUMN is_premium INTEGER NOT NULL DEFAULT 0')
    } catch {}
    try {
      this.sql.exec('ALTER TABLE profiles ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0')
    } catch {}
    this.analytics = new AnalyticsStore(this.sql)
    this.clients = new Map()
    this.rooms = new Map()
    for (const ws of ctx.getWebSockets()) {
      const att = ws.deserializeAttachment()
      if (att && ws.readyState === 1) {
        this.clients.set(ws, {
          key: att.key || '',
          name: att.name || 'Guest',
          rp: att.rp ?? DEFAULT_RP,
          status: att.status || 'online',
          mode: att.mode || null,
          queuedAt: att.queuedAt || 0,
          roomCode: att.roomCode || ''
        })
      }
    }
    this.checkSeasonRollover()
  }

  getSeasonMeta(k) {
    const row = this.sql.exec('SELECT v FROM season_meta WHERE k = ?', k).toArray()[0]
    return row ? row.v : null
  }

  setSeasonMeta(k, v) {
    this.sql.exec(
      'INSERT INTO season_meta(k, v) VALUES(?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v',
      k,
      String(v)
    )
  }

  getPremiumSettings() {
    const rawEnabled = this.getSeasonMeta('premium_system_enabled')
    const rawLimit = this.getSeasonMeta('premium_daily_match_limit')
    const rawUpdated = this.getSeasonMeta('premium_updated_at')
    return normalizePremiumSettings({
      enabled: rawEnabled == null ? true : rawEnabled === '1' || rawEnabled === 'true',
      dailyFreeMatchLimit: rawLimit == null ? DEFAULT_FREE_DAILY_MATCHES : Number(rawLimit),
      updatedAt: rawUpdated == null ? 0 : Number(rawUpdated)
    })
  }

  getPremiumSettingsSummary(now = Date.now()) {
    const settings = this.getPremiumSettings()
    const day = utcDayKey(now)
    const usageRows = this.sql
      .exec('SELECT player_key, matches_used FROM daily_match_usage WHERE day = ?', day)
      .toArray()
    const usageMap = new Map(usageRows.map((r) => [r.player_key, Number(r.matches_used) || 0]))
    const profileRows = this.sql
      .exec('SELECT key, is_premium, is_admin FROM profiles')
      .toArray()
    let premiumAccounts = 0
    let freemiumAccounts = 0
    let atCapToday = 0
    for (const p of profileRows) {
      const prem = this.isPlayerPremium(p.key, p)
      if (prem) premiumAccounts++
      else freemiumAccounts++
      const used = usageMap.get(p.key) || 0
      if (settings.enabled && !prem && !p.is_admin && used >= settings.dailyFreeMatchLimit) {
        atCapToday++
      }
    }
    const matchesTodayTotal = usageRows.reduce((s, r) => s + (Number(r.matches_used) || 0), 0)
    return {
      ...settings,
      day,
      premiumAccounts,
      freemiumAccounts,
      atCapToday,
      matchesTodayTotal
    }
  }

  setPremiumSettings(patch = {}, now = Date.now()) {
    const cur = this.getPremiumSettings()
    const next = normalizePremiumSettings({
      enabled: patch.enabled !== undefined ? patch.enabled : cur.enabled,
      dailyFreeMatchLimit:
        patch.dailyFreeMatchLimit !== undefined
          ? patch.dailyFreeMatchLimit
          : patch.dailyLimit !== undefined
            ? patch.dailyLimit
            : cur.dailyFreeMatchLimit,
      updatedAt: now
    })
    this.setSeasonMeta('premium_system_enabled', next.enabled ? '1' : '0')
    this.setSeasonMeta('premium_daily_match_limit', String(next.dailyFreeMatchLimit))
    this.setSeasonMeta('premium_updated_at', String(now))
    this.analytics.recordServerEvent(
      'premium_system_toggled',
      {
        playerKey: 'admin',
        playerName: 'Admin',
        value: next.enabled ? 1 : 0,
        meta: {
          enabled: next.enabled,
          dailyFreeMatchLimit: next.dailyFreeMatchLimit
        }
      },
      now
    )
    this.broadcastPresenceWithProfiles()
    return {
      ok: true,
      premiumSystem: this.getPremiumSettingsSummary(now)
    }
  }

  getDailyMatchesUsed(key, day = utcDayKey()) {
    if (!validPlayerKey(key)) return 0
    const row = this.sql
      .exec('SELECT matches_used FROM daily_match_usage WHERE player_key = ? AND day = ?', key, day)
      .toArray()[0]
    return Math.max(0, Number(row?.matches_used) || 0)
  }

  hasRecordedMatchRef(key, matchRef) {
    if (!validPlayerKey(key) || !matchRef) return false
    const cleanRef = String(matchRef).slice(0, 96)
    const row = this.sql
      .exec('SELECT 1 AS hit FROM daily_match_ledger WHERE match_ref = ? AND player_key = ?', cleanRef, key)
      .toArray()[0]
    return Boolean(row?.hit)
  }

  getDailyMatchAllowance(key, { row = null, now = Date.now(), matchRef = '' } = {}) {
    const settings = this.getPremiumSettings()
    const day = utcDayKey(now)
    if (!validPlayerKey(key)) {
      return computeDailyMatchAllowance({
        isPremium: false,
        isAdmin: false,
        premiumSystemEnabled: settings.enabled,
        dailyFreeMatchLimit: settings.dailyFreeMatchLimit,
        usedToday: 0,
        now
      })
    }
    const profileRow =
      row || this.sql.exec('SELECT key, is_premium, is_admin FROM profiles WHERE key = ?', key).toArray()[0] || null
    const isPremium = this.isPlayerPremium(key, profileRow)
    const isAdmin = Boolean(profileRow?.is_admin)
    const usedToday = this.getDailyMatchesUsed(key, day)
    const allowance = computeDailyMatchAllowance({
      isPremium,
      isAdmin,
      premiumSystemEnabled: settings.enabled,
      dailyFreeMatchLimit: settings.dailyFreeMatchLimit,
      usedToday,
      now
    })
    if (matchRef && this.hasRecordedMatchRef(key, matchRef)) {
      return { ...allowance, allowed: true, alreadyEntered: true }
    }
    return allowance
  }

  checkDailyMatchAllowance(key = '', { token = '', matchRef = '', now = Date.now() } = {}) {
    const session = validSessionToken(token) ? this.resolveSessionRow(token, now) : null
    const targetKey = session?.player_key || key
    const settings = this.getPremiumSettings()
    const allowance = this.getDailyMatchAllowance(targetKey, { now, matchRef })
    return {
      ok: allowance.allowed,
      status: allowance.allowed ? 200 : 403,
      ...(allowance.allowed ? {} : { code: 'daily-limit-reached', error: dailyLimitErrorMessage(allowance) }),
      dailyMatches: allowance,
      premiumSystem: settings
    }
  }

  consumeDailyMatch(key, { mode = 'friendly', matchRef = '', now = Date.now(), token = '' } = {}) {
    const session = validSessionToken(token) ? this.resolveSessionRow(token, now) : null
    const targetKey = session?.player_key || key
    if (!validPlayerKey(targetKey)) {
      return { ok: false, status: 400, error: 'Valid player key required.' }
    }
    const profileBefore = this.ensureProfile(targetKey, session?.username || '')
    const settings = this.getPremiumSettings()
    const cleanRef = String(matchRef || '').trim().slice(0, 96)
    const allowance = this.getDailyMatchAllowance(targetKey, { now, matchRef: cleanRef })
    if (allowance.alreadyEntered) {
      return {
        ok: true,
        status: 200,
        consumed: false,
        alreadyEntered: true,
        dailyMatches: allowance,
        premiumSystem: settings,
        profile: profileBefore
      }
    }
    if (!allowance.allowed) {
      this.analytics.recordServerEvent(
        'daily_limit_blocked',
        {
          playerKey: targetKey,
          playerName: profileBefore?.name || '',
          mode: String(mode || 'friendly').slice(0, 32),
          value: allowance.used,
          meta: { limit: allowance.limit, day: allowance.day, resetAt: allowance.resetAt }
        },
        now
      )
      return {
        ok: false,
        status: 403,
        code: 'daily-limit-reached',
        error: dailyLimitErrorMessage(allowance),
        dailyMatches: allowance,
        premiumSystem: settings,
        profile: profileBefore
      }
    }
    const day = utcDayKey(now)
    const refToStore = cleanRef || `m:${day}:${now}:${randomHex(6)}`
    const cleanMode = String(mode || 'friendly').slice(0, 32)
    this.sql.exec(
      'INSERT OR IGNORE INTO daily_match_ledger(match_ref, player_key, day, mode, at) VALUES(?, ?, ?, ?, ?)',
      refToStore,
      targetKey,
      day,
      cleanMode,
      now
    )
    this.sql.exec(
      `INSERT INTO daily_match_usage(player_key, day, matches_used, updated_at)
       VALUES(?, ?, 1, ?)
       ON CONFLICT(player_key, day) DO UPDATE SET
         matches_used = matches_used + 1,
         updated_at = excluded.updated_at`,
      targetKey,
      day,
      now
    )
    // Prune stale daily ledger entries older than 7 days to keep SQLite lean
    this.sql.exec('DELETE FROM daily_match_ledger WHERE at < ?', now - 7 * 86400 * 1000)
    const updatedProfile = this.ensureProfile(targetKey)
    this.pushProfileToPlayer(targetKey)
    return {
      ok: true,
      status: 200,
      consumed: true,
      dailyMatches: updatedProfile?.dailyMatches || this.getDailyMatchAllowance(targetKey, { now }),
      premiumSystem: settings,
      profile: updatedProfile
    }
  }

  resetDailyMatches(key, now = Date.now()) {
    if (!validPlayerKey(key)) return { ok: false, error: 'Valid player key required.' }
    const day = utcDayKey(now)
    this.sql.exec('DELETE FROM daily_match_usage WHERE player_key = ? AND day = ?', key, day)
    this.sql.exec('DELETE FROM daily_match_ledger WHERE player_key = ? AND day = ?', key, day)
    const updated = this.ensureProfile(key)
    this.pushProfileToPlayer(key)
    return { ok: true, profile: updated, dailyMatches: updated?.dailyMatches }
  }

  settleSeason(seasonId, now = Date.now()) {
    const info = seasonInfoById(seasonId)
    if (!info) return null
    const existing = this.sql.exec('SELECT * FROM seasons WHERE id = ?', info.id).toArray()[0]
    if (existing) return this.hydrateSeasonRow(existing)

    const rows = this.sql
      .exec(
        'SELECT key, name, rp, peak_rp, wins, losses, draws, frags, deaths, matches, title, updated_at FROM profiles ORDER BY rp DESC, wins DESC, updated_at DESC'
      )
      .toArray()
    const settlement = buildSeasonSettlement(info.id, rows, now)
    if (!settlement) return null
    const { season, playerRewards } = settlement

    this.sql.exec(
      `INSERT INTO seasons(id, season_number, label, month_label, start_at, end_at, settled_at, total_players, standings)
       VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      season.id,
      season.seasonNumber,
      season.label,
      season.monthLabel,
      season.startAt,
      season.endAt,
      season.settledAt,
      season.totalPlayers,
      JSON.stringify(season.standings)
    )

    for (const r of playerRewards) {
      this.sql.exec(
        `INSERT OR REPLACE INTO season_rewards(
           season_id, player_key, player_name, final_pos, final_rp, rank_label, rank_id,
           wins, losses, kd, prize_usd, reward_label, settled_at
         ) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        season.id,
        r.fullKey,
        r.name,
        r.pos,
        r.rp,
        r.rank.label,
        r.rank.id,
        r.wins,
        r.losses,
        r.kd,
        r.prizeUsd,
        r.rewardLabel,
        now
      )
      this.sql.exec('UPDATE profiles SET rp = ?, updated_at = ? WHERE key = ?', r.nextRp, now, r.fullKey)
      for (const [ws, client] of this.clients) {
        if (client.key === r.fullKey) {
          client.rp = r.nextRp
          ws.serializeAttachment(client)
        }
      }
    }

    return season
  }

  checkSeasonRollover(now = Date.now()) {
    const current = seasonInfo(now)
    if (current.phase !== 'active') return null
    const activeId = this.getSeasonMeta('active_season_id')
    if (!activeId) {
      this.setSeasonMeta('active_season_id', current.id)
      return null
    }
    if (activeId < current.id) {
      const settled = this.settleSeason(activeId, now)
      this.setSeasonMeta('active_season_id', current.id)
      return settled
    }
    return null
  }

  hydrateSeasonRow(row) {
    let standings = []
    try {
      standings = JSON.parse(row.standings || '[]')
    } catch {
      standings = []
    }
    return {
      id: row.id,
      seasonNumber: row.season_number,
      label: row.label,
      monthLabel: row.month_label,
      startAt: row.start_at,
      endAt: row.end_at,
      settledAt: row.settled_at,
      totalPlayers: row.total_players,
      standings
    }
  }

  getSettledSeasons(limit = 6) {
    return this.sql
      .exec('SELECT * FROM seasons ORDER BY id DESC LIMIT ?', limit)
      .toArray()
      .map((r) => this.hydrateSeasonRow(r))
  }

  getLastSeason() {
    const row = this.sql.exec('SELECT * FROM seasons ORDER BY id DESC LIMIT 1').toArray()[0]
    return row ? this.hydrateSeasonRow(row) : null
  }

  getPlayerSeasonResults(key, limit = 6) {
    if (!validPlayerKey(key)) return []
    return this.sql
      .exec(
        `SELECT sr.season_id AS seasonId, s.season_number AS seasonNumber, s.label AS seasonLabel,
                s.month_label AS monthLabel, sr.final_pos AS finalPos, sr.final_rp AS finalRp,
                sr.rank_label AS rankLabel, sr.rank_id AS rankId, sr.wins, sr.losses, sr.kd,
                sr.prize_usd AS prizeUsd, sr.reward_label AS rewardLabel, sr.settled_at AS settledAt
         FROM season_rewards sr
         LEFT JOIN seasons s ON s.id = sr.season_id
         WHERE sr.player_key = ?
         ORDER BY sr.season_id DESC
         LIMIT ?`,
        key,
        limit
      )
      .toArray()
  }

  isPlayerPremium(key, row = null) {
    if (row?.is_premium) return true
    if (!validPlayerKey(key)) return false
    try {
      const meta = this.sql
        .exec('SELECT tier_status FROM analytics_player_meta WHERE player_key = ?', key)
        .toArray()[0]
      if (meta?.tier_status === 'premium') return true
      const activeSub = this.sql
        .exec(
          "SELECT id FROM analytics_subscriptions WHERE player_key = ? AND status = 'active' LIMIT 1",
          key
        )
        .toArray()[0]
      return Boolean(activeSub)
    } catch {
      return false
    }
  }

  hydrateRow(row, now = Date.now()) {
    if (!row) return null
    const premiumSystem = this.getPremiumSettings()
    const isPremium = this.isPlayerPremium(row.key, row)
    const usedToday = this.getDailyMatchesUsed(row.key, utcDayKey(now))
    const dailyMatches = computeDailyMatchAllowance({
      isPremium,
      isAdmin: Boolean(row.is_admin),
      premiumSystemEnabled: premiumSystem.enabled,
      dailyFreeMatchLimit: premiumSystem.dailyFreeMatchLimit,
      usedToday,
      now
    })
    const profile = hydrateProfile(row, isPremium, { premiumSystem, dailyMatches, usedToday })
    const subRow = this.sql
      .exec(
        'SELECT polar_customer_id, polar_subscription_id, status, current_period_end, cancel_at_period_end, updated_at FROM polar_customers WHERE player_key = ?',
        row.key
      )
      .toArray()[0]
    if (subRow) {
      profile.subscription = {
        provider: 'polar',
        status: subRow.status || '',
        hasCustomer: Boolean(subRow.polar_customer_id),
        cancelAtPeriodEnd: Boolean(subRow.cancel_at_period_end),
        currentPeriodEnd: Number(subRow.current_period_end) || 0,
        updatedAt: Number(subRow.updated_at) || 0
      }
    }
    return profile
  }

  ensureProfile(key, preferredName = '') {
    if (!validPlayerKey(key)) return null
    const existing = this.sql
      .exec('SELECT * FROM profiles WHERE key = ?', key)
      .toArray()[0]
    if (existing) return this.hydrateRow(existing)
    const now = Date.now()
    const name = sanitizeCallsign(preferredName, defaultNameFor(key))
    this.sql.exec(
      `INSERT INTO profiles(key, name, rp, peak_rp, wins, losses, draws, frags, deaths, matches, finish, reticle, title, knife, granted_knives, is_premium, updated_at)
       VALUES(?, ?, ?, ?, 0, 0, 0, 0, 0, 0, 'steel', 'cross', 'contender', ?, '[]', 0, ?)`,
      key,
      name,
      DEFAULT_RP,
      DEFAULT_RP,
      DEFAULT_KNIFE_ID,
      now
    )
    return this.hydrateRow(this.sql.exec('SELECT * FROM profiles WHERE key = ?', key).one())
  }

  getProfile(key, preferredName = '') {
    return this.ensureProfile(key, preferredName)
  }

  getHistory(key, limit = 8) {
    if (!validPlayerKey(key)) return []
    return this.sql
      .exec(
        'SELECT mode, won, score, frags, deaths, opp_rp AS oppRp, rp_before AS rpBefore, rp_after AS rpAfter, delta, at FROM history WHERE player_key = ? ORDER BY id DESC LIMIT ?',
        key,
        limit
      )
      .toArray()
  }

  updateProfile(key, patch = {}, token = '', reqMeta = null) {
    if (!validPlayerKey(key)) return null
    const owner = this.sql.exec('SELECT * FROM accounts WHERE player_key = ?', key).toArray()[0]
    if (owner) {
      const session = this.resolveSessionRow(token)
      if (!session || session.player_key !== key) return null
    }
    const current = this.ensureProfile(key)
    if (!current) return null
    if (reqMeta && typeof reqMeta === 'object') {
      this.analytics?.upsertPlayerMeta(key, {
        country: reqMeta.country,
        region: reqMeta.region,
        userAgent: reqMeta.userAgent,
        asnOrg: reqMeta.asnOrg,
        cfBotScore: reqMeta.cfBotScore,
        cfVerifiedBot: reqMeta.cfVerifiedBot
      })
    }
    // Authenticated account usernames are managed by the account record, not free-form callsign edits
    const name = !owner && patch.name ? sanitizeCallsign(patch.name, current.name) : current.name
    const requestedKnife = patch.knife != null ? sanitizeKnife(patch.knife) : current.loadout.knife
    const nextKnife = isKnifeUnlocked(requestedKnife, current)
      ? requestedKnife
      : sanitizeUnlockedKnife(current.loadout.knife, current)
    const loadout = {
      ...sanitizeLoadout(
        {
          finish: patch.finish ?? current.loadout.finish,
          reticle: patch.reticle ?? current.loadout.reticle,
          title: patch.title ?? current.loadout.title
        },
        current.peakRp
      ),
      knife: nextKnife
    }
    const now = Date.now()
    this.sql.exec(
      'UPDATE profiles SET name = ?, finish = ?, reticle = ?, title = ?, knife = ?, updated_at = ? WHERE key = ?',
      name,
      loadout.finish,
      loadout.reticle,
      loadout.title,
      loadout.knife,
      now,
      key
    )
    for (const [ws, info] of this.clients) {
      if (info.key === key) {
        info.name = name
        ws.serializeAttachment(info)
      }
    }
    const updated = this.ensureProfile(key)
    this.broadcastPresence()
    return updated
  }

  resolveSessionRow(token, now = Date.now()) {
    if (!validSessionToken(token)) return null
    const row = this.sql
      .exec(
        `SELECT s.token, s.account_id, s.player_key, s.expires_at,
                a.id, a.username, a.email, a.email_verified, a.verified_at,
                a.clerk_user_id, a.created_at, a.last_login_at, a.password_hash
         FROM sessions s
         JOIN accounts a ON a.id = s.account_id
         WHERE s.token = ?`,
        token
      )
      .toArray()[0]
    if (!row) return null
    if (row.expires_at <= now) {
      this.sql.exec('DELETE FROM sessions WHERE token = ?', token)
      return null
    }
    return row
  }

  createSession(accountId, playerKey, now = Date.now()) {
    this.sql.exec('DELETE FROM sessions WHERE expires_at <= ?', now)
    const token = randomHex(32)
    this.sql.exec(
      'INSERT INTO sessions(token, account_id, player_key, created_at, expires_at) VALUES(?, ?, ?, ?, ?)',
      token,
      accountId,
      playerKey,
      now,
      now + SESSION_TTL_MS
    )
    return token
  }

  async issueEmailToken(accountRow, purpose, origin = '', now = Date.now()) {
    if (!accountRow?.email) {
      return { ok: false, status: 400, error: 'Add an email address to your account first.' }
    }
    this.sql.exec('DELETE FROM email_tokens WHERE expires_at <= ?', now)
    const recent = this.sql
      .exec(
        'SELECT created_at FROM email_tokens WHERE account_id = ? AND purpose = ? ORDER BY created_at DESC LIMIT 1',
        accountRow.id,
        purpose
      )
      .toArray()[0]
    if (recent && now - recent.created_at < EMAIL_RESEND_COOLDOWN_MS) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil((EMAIL_RESEND_COOLDOWN_MS - (now - recent.created_at)) / 1000)
      )
      return {
        ok: false,
        status: 429,
        retryAfterSec,
        error: `Please wait ${retryAfterSec}s before requesting another email.`
      }
    }

    const code = randomSixDigitCode()
    const linkToken = randomHex(32)
    const codeHash = await sha256Hex(`${purpose}:${code}`)
    const linkHash = await sha256Hex(`link:${linkToken}`)
    this.sql.exec('DELETE FROM email_tokens WHERE account_id = ? AND purpose = ?', accountRow.id, purpose)
    this.sql.exec(
      `INSERT INTO email_tokens(id, account_id, purpose, email, code_hash, link_hash, attempts, created_at, expires_at)
       VALUES(?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      randomHex(16),
      accountRow.id,
      purpose,
      accountRow.email,
      codeHash,
      linkHash,
      now,
      now + EMAIL_TOKEN_TTL_MS
    )

    const cleanOrigin = (origin || 'https://nightshift-after-hours.hotel-atlas-can.workers.dev').replace(/\/+$/, '')
    const verifyUrl = `${cleanOrigin}/?arena=1&verify=${linkToken}`
    const delivery =
      purpose === 'reset'
        ? await sendPasswordResetEmail(this.env, {
            to: accountRow.email,
            username: accountRow.username,
            code
          })
        : await sendVerificationEmail(this.env, {
            to: accountRow.email,
            username: accountRow.username,
            code,
            verifyUrl
          })

    return {
      ok: true,
      status: 200,
      emailSent: delivery.sent,
      emailConfigured: delivery.configured,
      emailError: delivery.error || ''
    }
  }

  async registerAccount(
    { username: rawUser, password: rawPass, email: rawEmail = '', guestKey = '' } = {},
    origin = ''
  ) {
    const uCheck = validateUsername(rawUser)
    if (!uCheck.ok) return { ok: false, status: 400, error: uCheck.error }
    const eCheck = validateEmail(rawEmail, { required: true })
    if (!eCheck.ok) return { ok: false, status: 400, error: eCheck.error }
    const pCheck = validatePassword(rawPass)
    if (!pCheck.ok) return { ok: false, status: 400, error: pCheck.error }

    const takenUser = this.sql
      .exec('SELECT id FROM accounts WHERE username_norm = ?', uCheck.normalized)
      .toArray()[0]
    if (takenUser) return { ok: false, status: 409, error: 'That username is already taken.' }

    const takenEmail = this.sql
      .exec('SELECT id FROM accounts WHERE email_norm = ?', eCheck.normalized)
      .toArray()[0]
    if (takenEmail) return { ok: false, status: 409, error: 'An account with that email already exists.' }

    const now = Date.now()
    let playerKey = ''
    if (validPlayerKey(guestKey)) {
      const existingProfile = this.sql.exec('SELECT key FROM profiles WHERE key = ?', guestKey).toArray()[0]
      const alreadyOwned = this.sql.exec('SELECT id FROM accounts WHERE player_key = ?', guestKey).toArray()[0]
      if (existingProfile && !alreadyOwned) {
        playerKey = guestKey
        this.sql.exec('UPDATE profiles SET name = ?, updated_at = ? WHERE key = ?', uCheck.username, now, playerKey)
      }
    }
    if (!playerKey) {
      playerKey = randomHex(16)
      this.ensureProfile(playerKey, uCheck.username)
    }

    const accountId = randomHex(16)
    const passwordHash = await hashPassword(rawPass)
    this.sql.exec(
      `INSERT INTO accounts(id, username, username_norm, email, email_norm, password_hash, player_key, email_verified, verified_at, created_at, last_login_at)
       VALUES(?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)`,
      accountId,
      uCheck.username,
      uCheck.normalized,
      eCheck.email,
      eCheck.normalized,
      passwordHash,
      playerKey,
      now,
      now
    )

    const accountRow = this.sql.exec('SELECT * FROM accounts WHERE id = ?', accountId).one()
    const verification = await this.issueEmailToken(accountRow, 'verify', origin, now)
    const token = this.createSession(accountId, playerKey, now)
    const account = publicAccount(accountRow)
    const profile = this.ensureProfile(playerKey, uCheck.username)
    const history = this.getHistory(playerKey, 8)
    const seasonResults = this.getPlayerSeasonResults(playerKey, 6)
    this.analytics.recordServerEvent('registration_completed', { playerKey, playerName: uCheck.username }, now)
    this.broadcastPresence()
    return {
      ok: true,
      status: 201,
      token,
      account,
      profile,
      history,
      seasonResults,
      verification: {
        sent: Boolean(verification.emailSent),
        configured: Boolean(verification.emailConfigured),
        error: verification.emailError || ''
      }
    }
  }

  async resendVerification(token = '', origin = '') {
    const row = this.resolveSessionRow(token)
    if (!row) return { ok: false, status: 401, error: 'Sign in to verify your email.' }
    if (row.email_verified) return { ok: true, status: 200, alreadyVerified: true, account: publicAccount(row) }
    const issued = await this.issueEmailToken(row, 'verify', origin)
    if (!issued.ok) return issued
    return {
      ok: true,
      status: 200,
      sent: Boolean(issued.emailSent),
      configured: Boolean(issued.emailConfigured),
      error: issued.emailError || ''
    }
  }

  async verifyEmailCode(token = '', rawCode = '') {
    const row = this.resolveSessionRow(token)
    if (!row) return { ok: false, status: 401, error: 'Sign in to verify your email.' }
    if (row.email_verified) {
      return {
        ok: true,
        status: 200,
        account: publicAccount(row),
        profile: this.ensureProfile(row.player_key, row.username),
        history: this.getHistory(row.player_key, 8),
        seasonResults: this.getPlayerSeasonResults(row.player_key, 6)
      }
    }
    const cCheck = validateVerificationCode(rawCode)
    if (!cCheck.ok) return { ok: false, status: 400, error: cCheck.error }
    const now = Date.now()
    const tok = this.sql
      .exec(
        'SELECT * FROM email_tokens WHERE account_id = ? AND purpose = ? ORDER BY created_at DESC LIMIT 1',
        row.id,
        'verify'
      )
      .toArray()[0]
    if (!tok || tok.expires_at <= now) {
      return { ok: false, status: 400, error: 'Verification code expired. Request a new code.' }
    }
    if (tok.attempts >= EMAIL_MAX_ATTEMPTS) {
      this.sql.exec('DELETE FROM email_tokens WHERE id = ?', tok.id)
      return { ok: false, status: 429, error: 'Too many incorrect attempts. Request a new code.' }
    }
    const candidate = await sha256Hex(`verify:${cCheck.code}`)
    if (!timingSafeEqualHex(candidate, tok.code_hash)) {
      this.sql.exec('UPDATE email_tokens SET attempts = attempts + 1 WHERE id = ?', tok.id)
      return { ok: false, status: 400, error: 'Incorrect verification code.' }
    }
    this.sql.exec('UPDATE accounts SET email_verified = 1, verified_at = ? WHERE id = ?', now, row.id)
    this.sql.exec('DELETE FROM email_tokens WHERE account_id = ? AND purpose = ?', row.id, 'verify')
    this.analytics.recordServerEvent(
      'email_verified',
      { playerKey: row.player_key, playerName: row.username, meta: { method: 'code' } },
      now
    )
    const updated = this.sql.exec('SELECT * FROM accounts WHERE id = ?', row.id).one()
    return {
      ok: true,
      status: 200,
      account: publicAccount(updated),
      profile: this.ensureProfile(updated.player_key, updated.username),
      history: this.getHistory(updated.player_key, 8),
      seasonResults: this.getPlayerSeasonResults(updated.player_key, 6)
    }
  }

  async verifyEmailLink(rawLinkToken = '') {
    const clean = String(rawLinkToken || '').trim()
    if (!/^[a-f0-9]{64}$/i.test(clean)) {
      return { ok: false, status: 400, error: 'Invalid verification link.' }
    }
    const now = Date.now()
    const linkHash = await sha256Hex(`link:${clean}`)
    const tok = this.sql
      .exec('SELECT * FROM email_tokens WHERE link_hash = ? AND purpose = ?', linkHash, 'verify')
      .toArray()[0]
    if (!tok || tok.expires_at <= now) {
      return { ok: false, status: 400, error: 'Verification link expired or already used.' }
    }
    const accountRow = this.sql.exec('SELECT * FROM accounts WHERE id = ?', tok.account_id).toArray()[0]
    if (!accountRow) return { ok: false, status: 404, error: 'Account not found.' }
    this.sql.exec(
      'UPDATE accounts SET email_verified = 1, verified_at = ?, last_login_at = ? WHERE id = ?',
      now,
      now,
      accountRow.id
    )
    this.sql.exec('DELETE FROM email_tokens WHERE account_id = ? AND purpose = ?', accountRow.id, 'verify')
    this.analytics.recordServerEvent(
      'email_verified',
      { playerKey: accountRow.player_key, playerName: accountRow.username, meta: { method: 'link' } },
      now
    )
    const updated = this.sql.exec('SELECT * FROM accounts WHERE id = ?', accountRow.id).one()
    const sessionToken = this.createSession(updated.id, updated.player_key, now)
    return {
      ok: true,
      status: 200,
      token: sessionToken,
      account: publicAccount(updated),
      profile: this.ensureProfile(updated.player_key, updated.username),
      history: this.getHistory(updated.player_key, 8),
      seasonResults: this.getPlayerSeasonResults(updated.player_key, 6)
    }
  }

  async requestPasswordReset({ email: rawEmail = '' } = {}, origin = '') {
    const eCheck = validateEmail(rawEmail, { required: true })
    if (!eCheck.ok) return { ok: false, status: 400, error: eCheck.error }
    const row = this.sql
      .exec('SELECT * FROM accounts WHERE email_norm = ?', eCheck.normalized)
      .toArray()[0]
    let delivery = { emailSent: false, emailConfigured: emailConfig(this.env).configured, emailError: '' }
    if (row) {
      const issued = await this.issueEmailToken(row, 'reset', origin)
      if (!issued.ok && issued.status === 429) return issued
      if (issued.ok) delivery = issued
    }
    return {
      ok: true,
      status: 200,
      sent: Boolean(delivery.emailSent),
      configured: Boolean(delivery.emailConfigured),
      message: delivery.emailConfigured
        ? 'If an account matches that email, a 6-digit reset code has been sent.'
        : 'Email delivery is not configured on this server yet.'
    }
  }

  async confirmPasswordReset({ email: rawEmail = '', code: rawCode = '', newPassword = '' } = {}) {
    const eCheck = validateEmail(rawEmail, { required: true })
    if (!eCheck.ok) return { ok: false, status: 400, error: eCheck.error }
    const cCheck = validateVerificationCode(rawCode)
    if (!cCheck.ok) return { ok: false, status: 400, error: cCheck.error }
    const pCheck = validatePassword(newPassword)
    if (!pCheck.ok) return { ok: false, status: 400, error: pCheck.error }

    const row = this.sql
      .exec('SELECT * FROM accounts WHERE email_norm = ?', eCheck.normalized)
      .toArray()[0]
    if (!row) return { ok: false, status: 400, error: 'Invalid or expired reset code.' }
    const now = Date.now()
    const tok = this.sql
      .exec(
        'SELECT * FROM email_tokens WHERE account_id = ? AND purpose = ? ORDER BY created_at DESC LIMIT 1',
        row.id,
        'reset'
      )
      .toArray()[0]
    if (!tok || tok.expires_at <= now) {
      return { ok: false, status: 400, error: 'Reset code expired. Request a new code.' }
    }
    if (tok.attempts >= EMAIL_MAX_ATTEMPTS) {
      this.sql.exec('DELETE FROM email_tokens WHERE id = ?', tok.id)
      return { ok: false, status: 429, error: 'Too many incorrect attempts. Request a new code.' }
    }
    const candidate = await sha256Hex(`reset:${cCheck.code}`)
    if (!timingSafeEqualHex(candidate, tok.code_hash)) {
      this.sql.exec('UPDATE email_tokens SET attempts = attempts + 1 WHERE id = ?', tok.id)
      return { ok: false, status: 400, error: 'Incorrect reset code.' }
    }

    const nextHash = await hashPassword(newPassword)
    this.sql.exec(
      'UPDATE accounts SET password_hash = ?, email_verified = 1, verified_at = CASE WHEN verified_at > 0 THEN verified_at ELSE ? END, last_login_at = ? WHERE id = ?',
      nextHash,
      now,
      now,
      row.id
    )
    this.sql.exec('DELETE FROM email_tokens WHERE account_id = ?', row.id)
    this.sql.exec('DELETE FROM sessions WHERE account_id = ?', row.id)
    const updated = this.sql.exec('SELECT * FROM accounts WHERE id = ?', row.id).one()
    const sessionToken = this.createSession(updated.id, updated.player_key, now)
    return {
      ok: true,
      status: 200,
      token: sessionToken,
      account: publicAccount(updated),
      profile: this.ensureProfile(updated.player_key, updated.username),
      history: this.getHistory(updated.player_key, 8),
      seasonResults: this.getPlayerSeasonResults(updated.player_key, 6)
    }
  }

  async loginAccount({ username: rawId, password: rawPass } = {}) {
    const identifier = String(rawId || '').trim().toLowerCase()
    if (!identifier || typeof rawPass !== 'string' || !rawPass) {
      return { ok: false, status: 400, error: 'Enter your username and password.' }
    }
    const row = this.sql
      .exec(
        'SELECT * FROM accounts WHERE username_norm = ? OR (email_norm != \'\' AND email_norm = ?)',
        identifier,
        identifier
      )
      .toArray()[0]
    if (!row || !(await verifyPassword(rawPass, row.password_hash))) {
      return { ok: false, status: 401, error: 'Invalid username or password.' }
    }
    const now = Date.now()
    this.sql.exec('UPDATE accounts SET last_login_at = ? WHERE id = ?', now, row.id)
    const token = this.createSession(row.id, row.player_key, now)
    const account = publicAccount({ ...row, last_login_at: now })
    const profile = this.ensureProfile(row.player_key, row.username)
    const history = this.getHistory(row.player_key, 8)
    const seasonResults = this.getPlayerSeasonResults(row.player_key, 6)
    this.analytics.recordServerEvent('login', { playerKey: row.player_key, playerName: row.username }, now)
    return { ok: true, status: 200, token, account, profile, history, seasonResults }
  }

  getSession(token = '') {
    const premiumSystem = this.getPremiumSettings()
    const billing = publicPolarConfig(this.env)
    const row = this.resolveSessionRow(token)
    if (!row) return { authenticated: false, account: null, premiumSystem, billing }
    const account = publicAccount(row)
    const profile = this.ensureProfile(row.player_key, row.username)
    const history = this.getHistory(row.player_key, 8)
    const seasonResults = this.getPlayerSeasonResults(row.player_key, 6)
    return { authenticated: true, account, profile, history, seasonResults, premiumSystem, billing }
  }

  logoutSession(token = '') {
    if (validSessionToken(token)) {
      const row = this.resolveSessionRow(token)
      if (row) this.analytics.recordServerEvent('logout', { playerKey: row.player_key, playerName: row.username })
      this.sql.exec('DELETE FROM sessions WHERE token = ?', token)
    }
    return { ok: true }
  }

  getAuthConfig() {
    const cfg = clerkConfig(this.env)
    return {
      provider: cfg.enabled ? 'clerk' : 'local',
      clerkEnabled: cfg.enabled,
      publishableKey: cfg.enabled ? cfg.publishableKey : '',
      frontendApi: cfg.enabled ? cfg.frontendApi : ''
    }
  }

  pickUniqueCallsign(candidates = []) {
    let base = ''
    for (const raw of candidates) {
      const cleaned = String(raw || '')
        .trim()
        .replace(/[^a-zA-Z0-9_-]/g, '')
        .slice(0, 16)
      if (cleaned.length >= 3) {
        base = cleaned
        break
      }
    }
    if (!base) base = 'Operator'
    const taken = (name) =>
      Boolean(
        this.sql
          .exec('SELECT id FROM accounts WHERE username_norm = ?', name.toLowerCase())
          .toArray()[0]
      )
    if (!taken(base)) return base
    const stem = base.slice(0, 12)
    for (let i = 0; i < 12; i++) {
      const suffix = String((crypto.getRandomValues(new Uint16Array(1))[0] % 9000) + 1000)
      const cand = `${stem}${suffix}`
      if (!taken(cand)) return cand
    }
    return `Op_${randomHex(4)}`
  }

  async syncClerkAccount(clerkToken = '', { guestKey = '', hint = {} } = {}) {
    const verified = await verifyClerkToken(this.env, clerkToken, hint)
    if (!verified.ok) {
      return { ok: false, status: verified.status || 401, error: verified.error }
    }
    const u = verified.user
    const now = Date.now()
    const emailNorm = String(u.email || '').trim().toLowerCase()
    const emailVerified = u.emailVerified ? 1 : 0

    let row = this.sql
      .exec('SELECT * FROM accounts WHERE clerk_user_id = ?', u.id)
      .toArray()[0]

    if (!row && u.emailAuthoritative && emailNorm && emailVerified) {
      const byEmail = this.sql
        .exec('SELECT * FROM accounts WHERE email_norm = ?', emailNorm)
        .toArray()[0]
      if (byEmail && !byEmail.clerk_user_id) {
        row = byEmail
      }
    }

    let isNew = false
    if (row) {
      let nextEmail = row.email
      let nextEmailNorm = row.email_norm
      if (emailNorm && emailNorm !== row.email_norm) {
        const conflict = this.sql
          .exec('SELECT id FROM accounts WHERE email_norm = ? AND id != ?', emailNorm, row.id)
          .toArray()[0]
        if (!conflict) {
          nextEmail = u.email
          nextEmailNorm = emailNorm
        }
      }
      const nextVerified = emailVerified || (row.email_verified ? 1 : 0)
      const nextVerifiedAt = nextVerified ? row.verified_at || now : 0
      this.sql.exec(
        `UPDATE accounts
         SET clerk_user_id = ?, email = ?, email_norm = ?, email_verified = ?, verified_at = ?, last_login_at = ?
         WHERE id = ?`,
        u.id,
        nextEmail,
        nextEmailNorm,
        nextVerified,
        nextVerifiedAt,
        now,
        row.id
      )
      row = this.sql.exec('SELECT * FROM accounts WHERE id = ?', row.id).one()
      this.analytics.recordServerEvent(
        'login',
        { playerKey: row.player_key, playerName: row.username, meta: { provider: 'clerk' } },
        now
      )
    } else {
      isNew = true
      let playerKey = ''
      let existingGuestName = ''
      if (validPlayerKey(guestKey)) {
        const existingProfile = this.sql
          .exec('SELECT key, name FROM profiles WHERE key = ?', guestKey)
          .toArray()[0]
        const alreadyOwned = this.sql
          .exec('SELECT id FROM accounts WHERE player_key = ?', guestKey)
          .toArray()[0]
        if (existingProfile && !alreadyOwned) {
          playerKey = guestKey
          existingGuestName = existingProfile.name || ''
        }
      }
      const emailPrefix = emailNorm ? emailNorm.split('@')[0] : ''
      const username = this.pickUniqueCallsign([existingGuestName, u.username, u.firstName, emailPrefix])
      if (playerKey) {
        if (username !== existingGuestName) {
          this.sql.exec('UPDATE profiles SET name = ?, updated_at = ? WHERE key = ?', username, now, playerKey)
        }
      } else {
        playerKey = randomHex(16)
        this.ensureProfile(playerKey, username)
      }
      const accountId = randomHex(16)
      let storeEmail = u.email || ''
      let storeEmailNorm = emailNorm
      if (storeEmailNorm) {
        const conflict = this.sql
          .exec('SELECT id FROM accounts WHERE email_norm = ?', storeEmailNorm)
          .toArray()[0]
        if (conflict) {
          storeEmail = ''
          storeEmailNorm = ''
        }
      }
      this.sql.exec(
        `INSERT INTO accounts(
           id, username, username_norm, email, email_norm, password_hash, player_key,
           email_verified, verified_at, clerk_user_id, created_at, last_login_at
         ) VALUES(?, ?, ?, ?, ?, 'clerk', ?, ?, ?, ?, ?, ?)`,
        accountId,
        username,
        username.toLowerCase(),
        storeEmail,
        storeEmailNorm,
        playerKey,
        emailVerified,
        emailVerified ? now : 0,
        u.id,
        now,
        now
      )
      row = this.sql.exec('SELECT * FROM accounts WHERE id = ?', accountId).one()
      this.analytics.recordServerEvent(
        'registration_completed',
        { playerKey, playerName: username, meta: { provider: 'clerk' } },
        now
      )
      if (emailVerified) {
        this.analytics.recordServerEvent(
          'email_verified',
          { playerKey, playerName: username, meta: { provider: 'clerk' } },
          now
        )
      }
    }

    const token = this.createSession(row.id, row.player_key, now)
    const account = publicAccount(row)
    const profile = this.ensureProfile(row.player_key, row.username)
    const history = this.getHistory(row.player_key, 8)
    const seasonResults = this.getPlayerSeasonResults(row.player_key, 6)
    this.broadcastPresence()
    return {
      ok: true,
      status: isNew ? 201 : 200,
      isNew,
      token,
      account,
      profile,
      history,
      seasonResults
    }
  }

  async updateAccount(
    token = '',
    { username: rawUsername, email: rawEmail, currentPassword, newPassword } = {},
    origin = ''
  ) {
    const row = this.resolveSessionRow(token)
    if (!row) return { ok: false, status: 401, error: 'Sign in to manage your account.' }

    if (rawUsername !== undefined) {
      const uCheck = validateUsername(rawUsername)
      if (!uCheck.ok) return { ok: false, status: 400, error: uCheck.error }
      if (uCheck.normalized !== row.username.toLowerCase() || uCheck.username !== row.username) {
        const other = this.sql
          .exec('SELECT id FROM accounts WHERE username_norm = ? AND id != ?', uCheck.normalized, row.id)
          .toArray()[0]
        if (other) return { ok: false, status: 409, error: 'That callsign is already taken.' }
        const now = Date.now()
        this.sql.exec(
          'UPDATE accounts SET username = ?, username_norm = ? WHERE id = ?',
          uCheck.username,
          uCheck.normalized,
          row.id
        )
        this.sql.exec('UPDATE profiles SET name = ?, updated_at = ? WHERE key = ?', uCheck.username, now, row.player_key)
        for (const [ws, info] of this.clients) {
          if (info.key === row.player_key) {
            info.name = uCheck.username
            ws.serializeAttachment(info)
          }
        }
        this.broadcastPresence()
      }
    }

    let verification = null
    if (rawEmail !== undefined && !row.clerk_user_id) {
      const eCheck = validateEmail(rawEmail, { required: true })
      if (!eCheck.ok) return { ok: false, status: 400, error: eCheck.error }
      const changed = eCheck.normalized !== String(row.email || '').trim().toLowerCase()
      if (changed) {
        const other = this.sql
          .exec('SELECT id FROM accounts WHERE email_norm = ? AND id != ?', eCheck.normalized, row.id)
          .toArray()[0]
        if (other) return { ok: false, status: 409, error: 'That email is already linked to another account.' }
        this.sql.exec(
          'UPDATE accounts SET email = ?, email_norm = ?, email_verified = 0, verified_at = 0 WHERE id = ?',
          eCheck.email,
          eCheck.normalized,
          row.id
        )
        const updatedRow = this.sql.exec('SELECT * FROM accounts WHERE id = ?', row.id).one()
        const issued = await this.issueEmailToken(updatedRow, 'verify', origin)
        verification = {
          sent: Boolean(issued.emailSent),
          configured: Boolean(issued.emailConfigured),
          error: issued.emailError || issued.error || ''
        }
      }
    }

    if (newPassword !== undefined && newPassword !== '' && !row.clerk_user_id) {
      if (!(await verifyPassword(String(currentPassword || ''), row.password_hash))) {
        return { ok: false, status: 401, error: 'Current password is incorrect.' }
      }
      const pCheck = validatePassword(newPassword)
      if (!pCheck.ok) return { ok: false, status: 400, error: pCheck.error }
      const nextHash = await hashPassword(newPassword)
      this.sql.exec('UPDATE accounts SET password_hash = ? WHERE id = ?', nextHash, row.id)
    }

    const updated = this.sql.exec('SELECT * FROM accounts WHERE id = ?', row.id).one()
    return {
      ok: true,
      status: 200,
      account: publicAccount(updated),
      profile: this.ensureProfile(updated.player_key, updated.username),
      verification
    }
  }

  listCreatorSubmissions(token = '') {
    const row = this.resolveSessionRow(token)
    if (!row) {
      return {
        ok: true,
        authenticated: false,
        submissions: [],
        summary: { count: 0, totalViews: 0, estimatedUsd: 0, eligible: false, viewsToMin: 10000 }
      }
    }
    const rows = this.sql
      .exec(
        `SELECT id, platform, format, url, views, estimated_usd AS estimatedUsd, payout_contact AS payoutContact, status, created_at AS createdAt
         FROM creator_submissions
         WHERE account_id = ?
         ORDER BY created_at DESC
         LIMIT 30`,
        row.id
      )
      .toArray()
    const totalViews = rows.reduce((sum, r) => sum + (Number(r.views) || 0), 0)
    const calc = calculateCreatorPayout(totalViews)
    return {
      ok: true,
      authenticated: true,
      submissions: rows,
      summary: {
        count: rows.length,
        totalViews: calc.views,
        estimatedUsd: calc.payoutUsd,
        formattedUsd: calc.formattedUsd,
        eligible: calc.eligible,
        viewsToMin: calc.viewsToMin
      }
    }
  }

  submitCreatorClip(token = '', payload = {}) {
    const row = this.resolveSessionRow(token)
    if (!row) {
      return { ok: false, status: 401, error: 'Sign in with an Arena account to submit clips or video posts.' }
    }
    const check = validateCreatorSubmission(payload)
    if (!check.ok) return { ok: false, status: 400, error: check.error }

    const urlNorm = check.url.toLowerCase().replace(/\/+$/, '')
    const dup = this.sql
      .exec('SELECT id FROM creator_submissions WHERE url_norm = ?', urlNorm)
      .toArray()[0]
    if (dup) {
      return { ok: false, status: 409, error: 'That clip or video link has already been submitted.' }
    }

    const now = Date.now()
    const id = randomHex(12)
    this.sql.exec(
      `INSERT INTO creator_submissions(
         id, account_id, player_key, username, platform, format, url, url_norm,
         views, estimated_usd, payout_contact, status, created_at
       ) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
      id,
      row.id,
      row.player_key,
      row.username,
      check.platform,
      check.format,
      check.url,
      urlNorm,
      check.views,
      check.estimatedUsd,
      check.payoutContact,
      now
    )
    this.analytics.recordServerEvent(
      'creator_clip_submitted',
      {
        playerKey: row.player_key,
        playerName: row.username,
        value: check.views,
        meta: { platform: check.platform, format: check.format, estimatedUsd: check.estimatedUsd }
      },
      now
    )
    const list = this.listCreatorSubmissions(token)
    return {
      ok: true,
      status: 201,
      submission: list.submissions[0],
      submissions: list.submissions,
      summary: list.summary
    }
  }

  leaderboard(limit = 25) {
    return this.sql
      .exec(
        'SELECT key, name, rp, peak_rp, wins, losses, draws, frags, deaths, matches, title FROM profiles ORDER BY rp DESC, wins DESC, updated_at DESC LIMIT ?',
        limit
      )
      .toArray()
      .map((r, i) => ({
        pos: i + 1,
        key: r.key.slice(0, 8),
        name: r.name,
        rp: r.rp,
        rank: rankForRp(r.rp),
        wins: r.wins,
        losses: r.losses,
        matches: r.matches,
        kd: Number((r.frags / Math.max(1, r.deaths)).toFixed(2)),
        title: r.title,
        prize: seasonPrizeForRank(i + 1)
      }))
  }

  pruneRooms(now = Date.now()) {
    for (const [code, r] of this.rooms) {
      if (!r.players || now - r.updatedAt > 20 * 60 * 1000) this.rooms.delete(code)
    }
  }

  presenceSummary(now = Date.now()) {
    this.checkSeasonRollover(now)
    this.pruneRooms(now)
    const seen = new Map()
    let compQueue = 0
    let friendlyQueue = 0
    for (const [ws, c] of this.clients) {
      if (ws.readyState !== 1) continue
      if (c.status === 'queue') {
        if (c.mode === 'competitive') compQueue++
        else if (c.mode === 'friendly') friendlyQueue++
      }
      const id = c.isAccount
        ? c.key || 'anon-' + seen.size
        : c.deviceId
          ? 'dev:' + c.deviceId
          : c.key || 'anon-' + seen.size
      const prev = seen.get(id)
      // Prefer in-match > queue > online if the same player has multiple tabs
      const weight = (s) => (s === 'in-match' ? 3 : s === 'queue' ? 2 : 1)
      if (!prev || weight(c.status) > weight(prev.status)) {
        seen.set(id, {
          name: c.name,
          rp: c.rp,
          rank: rankForRp(c.rp),
          status: c.status,
          mode: c.mode
        })
      }
    }
    let roomPlayers = 0
    let activeMatches = 0
    let openFriendlyRooms = 0
    const liveMatches = []
    for (const r of this.rooms.values()) {
      roomPlayers += r.players
      if (r.phase === 'live' || r.phase === 'countdown' || r.phase === 'result') activeMatches++
      if (r.mode === 'friendly' && r.publicMatch && r.phase === 'lobby' && r.players < 8)
        openFriendlyRooms++
      const watchable = !!(r.players > 0 && (r.publicMatch || r.mode === 'competitive'))
      if (watchable && r.phase !== 'finished') {
        liveMatches.push({
          code: r.code,
          map: r.map || 'drydock',
          mode: r.mode || 'friendly',
          state: r.phase === 'lobby' ? 'Lobby' : 'Running',
          players: r.players,
          humans: r.humans ?? r.players,
          capacity: 8
        })
      }
      // Ensure players in rooms without a hub socket are still counted
      for (const p of r.roster || []) {
        const id = p.key || 'room-' + r.code + '-' + p.name
        if (!seen.has(id)) {
          seen.set(id, {
            name: p.name,
            rp: p.rp ?? DEFAULT_RP,
            rank: rankForRp(p.rp ?? DEFAULT_RP),
            status: 'in-match',
            mode: r.mode,
            ...(watchable ? { roomCode: r.code, map: r.map || 'drydock' } : {})
          })
        } else {
          seen.get(id).status = 'in-match'
          seen.get(id).mode = r.mode
          if (watchable) {
            seen.get(id).roomCode = r.code
            seen.get(id).map = r.map || 'drydock'
          }
        }
      }
    }
    const onlineList = [...seen.values()].slice(0, 24)
    const activeUsers = seen.size
    const activePlayers = Math.max(
      roomPlayers,
      onlineList.filter((u) => u.status === 'in-match' || u.status === 'queue').length
    )
    return {
      activeUsers,
      activePlayers,
      inQueue: { competitive: compQueue, friendly: friendlyQueue },
      activeMatches,
      openFriendlyRooms,
      liveMatches: liveMatches.slice(0, 12),
      onlineList,
      leaderboard: this.leaderboard(25),
      season: seasonCountdown(now),
      lastSeason: this.getLastSeason(),
      premiumSystem: this.getPremiumSettings(),
      billing: publicPolarConfig(this.env)
    }
  }

  getStatus(key = '') {
    const summary = this.presenceSummary()
    const profile = validPlayerKey(key) ? this.ensureProfile(key) : null
    const history = validPlayerKey(key) ? this.getHistory(key, 8) : []
    const seasonResults = validPlayerKey(key) ? this.getPlayerSeasonResults(key, 6) : []
    return { ...summary, profile, history, seasonResults }
  }

  getSeasonsOverview(now = Date.now()) {
    this.checkSeasonRollover(now)
    return {
      current: seasonCountdown(now),
      settled: this.getSettledSeasons(6)
    }
  }

  send(ws, msg) {
    try {
      if (ws.readyState === 1) ws.send(JSON.stringify(msg))
    } catch {
      /* ignore broken socket */
    }
  }

  broadcastPresence() {
    const summary = this.presenceSummary()
    this.analytics.recordConcurrencySnapshot(summary)
    const payload = JSON.stringify({ t: 'presence', ...summary })
    for (const ws of this.clients.keys()) {
      if (ws.readyState === 1) {
        try {
          ws.send(payload)
        } catch {
          /* ignore */
        }
      }
    }
  }

  broadcastPresenceWithProfiles() {
    const summary = this.presenceSummary()
    this.analytics.recordConcurrencySnapshot(summary)
    for (const [ws, info] of this.clients) {
      if (ws.readyState !== 1) continue
      const hasKey = validPlayerKey(info.key)
      const profile = hasKey ? this.ensureProfile(info.key) : null
      this.send(ws, {
        t: 'presence',
        ...summary,
        ...(profile
          ? {
              profile,
              history: this.getHistory(profile.key, 8),
              seasonResults: this.getPlayerSeasonResults(profile.key, 6)
            }
          : {})
      })
    }
  }

  reportRoom(code, info) {
    if (!info || !info.players) {
      this.rooms.delete(code)
    } else {
      this.rooms.set(code, {
        code,
        mode: info.mode || 'friendly',
        map: normMap(info.map),
        phase: info.phase || 'lobby',
        players: info.players,
        humans: Number.isFinite(info.humans) ? info.humans : info.players,
        avgRp: Number.isFinite(info.avgRp) ? info.avgRp : DEFAULT_RP,
        publicMatch: !!info.publicMatch,
        roster: Array.isArray(info.roster) ? info.roster.slice(0, 8) : [],
        updatedAt: Date.now()
      })
    }
    this.broadcastPresence()
    return true
  }

  applyPlayerSettlement(key, fallbackName, ratingArgs, mode = 'competitive') {
    const profile = this.ensureProfile(key, fallbackName)
    if (!profile) return null
    const result = calculateMatchRating({
      ...ratingArgs,
      playerRp: profile.rp
    })
    const prevPeak = profile.peakRp
    const nextPeak = Math.max(prevPeak, result.afterRp)
    const now = Date.now()
    this.sql.exec(
      `UPDATE profiles
       SET rp = ?, peak_rp = ?,
           wins = wins + ?, losses = losses + ?, draws = draws + ?,
           frags = frags + ?, deaths = deaths + ?, matches = matches + 1,
           updated_at = ?
       WHERE key = ?`,
      result.afterRp,
      nextPeak,
      result.won ? 1 : 0,
      !result.won && !result.draw ? 1 : 0,
      result.draw ? 1 : 0,
      result.frags,
      result.deaths,
      now,
      key
    )
    this.sql.exec(
      `INSERT INTO history(player_key, mode, won, score, frags, deaths, opp_rp, rp_before, rp_after, delta, at)
       VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      key,
      mode,
      result.won ? 1 : result.draw ? 2 : 0,
      `${result.myScore}–${result.oppScore}`,
      result.frags,
      result.deaths,
      result.opponentAvgRp,
      result.beforeRp,
      result.afterRp,
      result.delta,
      now
    )
    for (const [ws, info] of this.clients) {
      if (info.key === key) {
        info.rp = result.afterRp
        ws.serializeAttachment(info)
      }
    }
    const updatedProfile = this.ensureProfile(key)
    const newUnlocks = [
      ...newlyUnlockedRewards(prevPeak, nextPeak),
      ...newlyUnlockedKnives(profile, updatedProfile)
    ]
    const prevRank = rankForRp(result.beforeRp)
    const nextRank = rankForRp(result.afterRp)
    this.analytics.recordServerEvent(
      'rating_changed',
      {
        playerKey: key,
        playerName: updatedProfile?.name || fallbackName,
        mode,
        value: result.delta,
        meta: { beforeRp: result.beforeRp, afterRp: result.afterRp, oppRp: result.opponentAvgRp }
      },
      now
    )
    if (nextRank.id !== prevRank.id) {
      this.analytics.recordServerEvent(
        result.afterRp > result.beforeRp ? 'rank_promoted' : 'rank_demoted',
        {
          playerKey: key,
          playerName: updatedProfile?.name || fallbackName,
          mode,
          value: result.afterRp,
          meta: { from: prevRank.label, to: nextRank.label }
        },
        now
      )
    }
    if (newUnlocks?.length) {
      for (const u of newUnlocks) {
        this.analytics.recordServerEvent(
          'cosmetic_unlocked',
          {
            playerKey: key,
            playerName: updatedProfile?.name || fallbackName,
            meta: { kind: u.kind || 'reward', id: u.id || u.name || '' }
          },
          now
        )
      }
    }
    return {
      ...result,
      peakRp: nextPeak,
      newUnlocks,
      profile: updatedProfile
    }
  }

  recordCompetitiveMatch({ score = [0, 0], winner = -1, players = [] }) {
    this.checkSeasonRollover()
    const teamRps = [[], []]
    for (const p of players) {
      let rp = Number.isFinite(p.rp) ? p.rp : DEFAULT_RP
      if (validPlayerKey(p.key) && !p.isBot) {
        const prof = this.ensureProfile(p.key, p.name)
        if (prof) rp = prof.rp
      }
      if (p.team === 0 || p.team === 1) teamRps[p.team].push(rp)
    }
    const avg = (arr) => (arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : DEFAULT_RP)
    const teamAvg = [avg(teamRps[0]), avg(teamRps[1])]
    const settlements = {}
    for (const p of players) {
      if (p.isBot) continue
      const oppAvg = teamAvg[1 - p.team]
      const elimAvg = p.elimCount > 0 ? Math.round(p.elimRpSum / p.elimCount) : oppAvg
      const ratingArgs = {
        opponentAvgRp: oppAvg,
        elimAvgRp: elimAvg,
        frags: p.frags || 0,
        deaths: p.deaths || 0,
        won: winner === p.team,
        draw: winner < 0,
        myScore: score[p.team] || 0,
        oppScore: score[1 - p.team] || 0
      }
      if (validPlayerKey(p.key)) {
        settlements[p.id] = this.applyPlayerSettlement(p.key, p.name, ratingArgs, 'competitive')
      } else {
        settlements[p.id] = {
          ...calculateMatchRating({ ...ratingArgs, playerRp: p.rp ?? DEFAULT_RP }),
          newUnlocks: []
        }
      }
    }
    this.broadcastPresence()
    return settlements
  }

  createSoloTicket(key, teamSize = 2) {
    if (!validPlayerKey(key)) return null
    const ticket = crypto.randomUUID().replaceAll('-', '')
    const now = Date.now()
    const entry = this.consumeDailyMatch(key, {
      mode: 'rivals',
      matchRef: `solo:${ticket}`,
      now
    })
    if (!entry.ok) {
      return entry
    }
    const profile = entry.profile || this.ensureProfile(key)
    const size = teamSize === 1 ? 1 : 2
    const rivals = rankedRivalsFor(profile.rp, size, profile.name)
    // Prune stale tickets older than 2 hours
    this.sql.exec('DELETE FROM solo_tickets WHERE created_at < ?', now - 2 * 60 * 60 * 1000)
    this.sql.exec(
      'INSERT INTO solo_tickets(ticket, player_key, rivals, created_at) VALUES(?, ?, ?, ?)',
      ticket,
      key,
      JSON.stringify(rivals),
      now
    )
    return { ok: true, ticket, rivals, profile, dailyMatches: entry.dailyMatches }
  }

  completeSoloTicket(key, payload = {}) {
    if (!validPlayerKey(key) || typeof payload.ticket !== 'string') return null
    const row = this.sql
      .exec('SELECT * FROM solo_tickets WHERE ticket = ? AND player_key = ?', payload.ticket, key)
      .toArray()[0]
    if (!row) return null
    this.sql.exec('DELETE FROM solo_tickets WHERE ticket = ?', payload.ticket)
    const rivals = JSON.parse(row.rivals)
    const enemies = rivals.filter((r) => r.team === 1)
    const oppAvg = enemies.length
      ? Math.round(enemies.reduce((a, r) => a + r.rp, 0) / enemies.length)
      : DEFAULT_RP
    const minEnemyRp = enemies.length ? Math.min(...enemies.map((r) => r.rp)) : oppAvg
    const maxEnemyRp = enemies.length ? Math.max(...enemies.map((r) => r.rp)) : oppAvg
    const frags = Math.max(0, Math.min(40, Math.round(Number(payload.frags) || 0)))
    const deaths = Math.max(0, Math.min(20, Math.round(Number(payload.deaths) || 0)))
    const myScore = Math.max(0, Math.min(5, Math.round(Number(payload.myScore) || 0)))
    const oppScore = Math.max(0, Math.min(5, Math.round(Number(payload.oppScore) || 0)))
    const won = myScore >= 5 && myScore > oppScore
    const draw = myScore === oppScore
    const elimAvg = Number.isFinite(payload.elimAvgRp)
      ? Math.max(minEnemyRp, Math.min(maxEnemyRp, Math.round(payload.elimAvgRp)))
      : oppAvg
    const settlement = this.applyPlayerSettlement(
      key,
      '',
      { opponentAvgRp: oppAvg, elimAvgRp: elimAvg, frags, deaths, won, draw, myScore, oppScore },
      'competitive-rivals'
    )
    this.broadcastPresence()
    return {
      settlement,
      profile: settlement.profile,
      history: this.getHistory(key, 8)
    }
  }

  async createArenaRoom(options) {
    for (let attempt = 0; attempt < 4; attempt++) {
      const code = roomCode()
      const publicCode = options.publicMatch ? code : null
      const map = options.map || 'drydock'
      if (await this.env.ARENAS.getByName(code).create(publicCode, map, { ...options, code }))
        return code
    }
    return null
  }

  async tryMatchmake() {
    const now = Date.now()
    this.pruneRooms(now)
    // 1. Competitive ranked matchmaking:
    // First route into any open compatible Competitive room (< 8 humans, within RP window).
    const compQueue = []
    for (const [ws, c] of this.clients) {
      if (ws.readyState === 1 && c.status === 'queue' && c.mode === 'competitive') {
        compQueue.push({ ws, c })
      }
    }
    compQueue.sort((a, b) => a.c.rp - b.c.rp)
    const remaining = []
    for (const entry of compQueue) {
      const waitMs = Math.max(0, now - (entry.c.queuedAt || now))
      const windowRp = 350 + Math.floor(waitMs / 2000) * 180
      const wantMap = normMap(entry.c.map)
      const openComp = [...this.rooms.values()]
        .filter(
          (r) =>
            r.mode === 'competitive' &&
            (r.map || 'drydock') === wantMap &&
            r.phase !== 'finished' &&
            (r.humans ?? r.players) < 8 &&
            Math.abs((r.avgRp ?? DEFAULT_RP) - entry.c.rp) <= windowRp
        )
        .sort(
          (a, b) =>
            Math.abs((a.avgRp ?? DEFAULT_RP) - entry.c.rp) -
            Math.abs((b.avgRp ?? DEFAULT_RP) - entry.c.rp)
        )[0]
      if (openComp) {
        openComp.humans = (openComp.humans ?? openComp.players) + 1
        openComp.players = Math.max(openComp.players, openComp.humans)
        openComp.updatedAt = now
        entry.c.status = 'in-match'
        entry.c.roomCode = openComp.code
        entry.ws.serializeAttachment(entry.c)
        this.send(entry.ws, {
          t: 'matched',
          code: openComp.code,
          mode: 'competitive'
        })
      } else {
        remaining.push(entry)
      }
    }

    // Group remaining queued players by closest RP and open a Competitive room with timed bot fill
    // (0–30s: no bots; after 30s every 50s: +1 bot/team; after 1m20s: directly fill remaining gaps).
    const used = new Set()
    for (let i = 0; i < remaining.length; i++) {
      if (used.has(i)) continue
      const anchor = remaining[i]
      const anchorMap = normMap(anchor.c.map)
      const group = [anchor]
      used.add(i)
      const anchorWait = Math.max(0, now - (anchor.c.queuedAt || now))
      const windowRp = 350 + Math.floor(anchorWait / 2000) * 180
      for (let j = i + 1; j < remaining.length && group.length < 8; j++) {
        if (used.has(j)) continue
        const cand = remaining[j]
        const candMap = normMap(cand.c.map)
        if (candMap !== anchorMap) continue
        const candWait = Math.max(0, now - (cand.c.queuedAt || now))
        const allowed = Math.max(windowRp, 350 + Math.floor(candWait / 2000) * 180)
        if (Math.abs(cand.c.rp - anchor.c.rp) <= allowed) {
          group.push(cand)
          used.add(j)
        }
      }
      const byRp = [...group].sort((a, b) => b.c.rp - a.c.rp)
      const teamMap = {}
      const snake = [0, 1, 1, 0, 0, 1, 1, 0]
      byRp.forEach((entry, idx) => {
        if (entry.c.key) teamMap[entry.c.key] = snake[idx]
      })
      const avgRp = Math.round(group.reduce((sum, e) => sum + e.c.rp, 0) / group.length)
      const code = await this.createArenaRoom({
        mode: 'competitive',
        map: anchorMap,
        compFill: true,
        autoStart: group.length >= 2,
        expectedCount: group.length,
        teamMap
      })
      if (code) {
        // Register immediately so any concurrent player queuing joins this same room.
        this.rooms.set(code, {
          code,
          mode: 'competitive',
          map: anchorMap,
          phase: 'lobby',
          players: group.length,
          humans: group.length,
          avgRp,
          publicMatch: false,
          roster: byRp.map((e) => ({ key: e.c.key, name: e.c.name, rp: e.c.rp })),
          updatedAt: now
        })
        const rosterPreview = byRp.map((e, idx) => ({
          name: e.c.name,
          rp: e.c.rp,
          rank: rankForRp(e.c.rp),
          team: snake[idx]
        }))
        for (const entry of group) {
          entry.c.status = 'in-match'
          entry.c.roomCode = code
          entry.ws.serializeAttachment(entry.c)
          this.send(entry.ws, {
            t: 'matched',
            code,
            mode: 'competitive',
            players: rosterPreview
          })
          this.analytics.recordServerEvent(
            'queue_matched',
            {
              playerKey: entry.c.key,
              playerName: entry.c.name,
              map: anchorMap,
              mode: 'competitive',
              value: entry.c.queuedAt ? Math.max(0, Math.round((now - entry.c.queuedAt) / 1000)) : 0,
              meta: { code }
            },
            now
          )
        }
      }
    }

    // 2. Friendly random matchmaking (fill open public friendly room, or pair 2+ waiting players)
    this.pruneRooms(now)
    const friendlyQueue = []
    for (const [ws, c] of this.clients) {
      if (ws.readyState === 1 && c.status === 'queue' && c.mode === 'friendly') {
        friendlyQueue.push({ ws, c })
      }
    }
    if (friendlyQueue.length) {
      const openRoom = [...this.rooms.values()].find(
        (r) => r.mode === 'friendly' && r.publicMatch && r.phase === 'lobby' && r.players < 8
      )
      if (openRoom) {
        const take = friendlyQueue.splice(0, 8 - openRoom.players)
        for (const entry of take) {
          entry.c.status = 'in-match'
          entry.c.roomCode = openRoom.code
          entry.ws.serializeAttachment(entry.c)
          this.send(entry.ws, { t: 'matched', code: openRoom.code, mode: 'friendly' })
        }
      } else if (friendlyQueue.length >= 2) {
        const group = friendlyQueue.splice(0, 8)
        const code = await this.createArenaRoom({
          mode: 'friendly',
          publicMatch: true
        })
        if (code) {
          for (const entry of group) {
            entry.c.status = 'in-match'
            entry.c.roomCode = code
            entry.ws.serializeAttachment(entry.c)
            this.send(entry.ws, { t: 'matched', code, mode: 'friendly' })
          }
        }
      }
    }

    // Schedule next widening tick if anyone remains queued
    const stillQueued = [...this.clients.values()].some((c) => c.status === 'queue')
    if (stillQueued) await this.ctx.storage.setAlarm(Date.now() + 2000)
    this.broadcastPresence()
  }

  async alarm() {
    this.checkSeasonRollover()
    await this.tryMatchmake()
  }

  fetch(req) {
    const url = new URL(req.url)
    const [client, ws] = Object.values(new WebSocketPair())
    this.ctx.acceptWebSocket(ws)
    const token = url.searchParams.get('token') || ''
    const session = this.resolveSessionRow(token)
    const key = session?.player_key || url.searchParams.get('key') || ''
    const rawName = session?.username || url.searchParams.get('name') || ''
    const rawDid = (url.searchParams.get('did') || '').trim()
    const deviceId = /^[a-zA-Z0-9_-]{8,48}$/.test(rawDid) ? rawDid : ''
    const profile = validPlayerKey(key) ? this.ensureProfile(key, rawName) : null
    const account = session ? publicAccount(session) : null
    const info = {
      key: profile?.key || '',
      deviceId,
      isAccount: !!account,
      name: profile?.name || sanitizeCallsign(rawName, 'Guest'),
      rp: profile?.rp ?? DEFAULT_RP,
      status: 'online',
      mode: null,
      queuedAt: 0,
      roomCode: ''
    }
    ws.serializeAttachment(info)
    this.clients.set(ws, info)
    const summary = this.presenceSummary()
    this.send(ws, {
      t: 'presence',
      ...summary,
      account,
      profile,
      history: profile ? this.getHistory(profile.key, 8) : [],
      seasonResults: profile ? this.getPlayerSeasonResults(profile.key, 6) : []
    })
    const reqBot = extractRequestBotSignals(req)
    this.analytics.recordServerEvent('hub_connect', {
      playerKey: info.key,
      playerName: info.name,
      deviceId: info.deviceId,
      country: req.cf?.country || req.headers.get('CF-IPCountry') || '',
      region: req.cf?.region || req.cf?.colo || '',
      ...reqBot
    })
    this.broadcastPresence()
    return new Response(null, { status: 101, webSocket: client })
  }

  async webSocketMessage(ws, raw) {
    const info = this.clients.get(ws)
    if (!info || typeof raw !== 'string' || raw.length > 1200) return
    let m
    try {
      m = JSON.parse(raw)
    } catch {
      return
    }
    if (m.t === 'hello' && (validSessionToken(m.token) || validPlayerKey(m.key))) {
      const session = validSessionToken(m.token) ? this.resolveSessionRow(m.token) : null
      const nextKey = session?.player_key || m.key
      const nextName = session?.username || m.name
      if (!validPlayerKey(nextKey)) return
      const profile = this.ensureProfile(nextKey, nextName)
      info.key = profile.key
      info.isAccount = !!session
      info.name = profile.name
      info.rp = profile.rp
      ws.serializeAttachment(info)
      this.send(ws, {
        t: 'presence',
        ...this.presenceSummary(),
        account: session ? publicAccount(session) : null,
        profile,
        history: this.getHistory(profile.key, 8),
        seasonResults: this.getPlayerSeasonResults(profile.key, 6)
      })
      this.broadcastPresence()
    } else if (m.t === 'queue' && (m.mode === 'competitive' || m.mode === 'friendly')) {
      if (m.mode === 'competitive' && validPlayerKey(info.key)) {
        const owner = this.sql
          .exec('SELECT email_verified FROM accounts WHERE player_key = ?', info.key)
          .toArray()[0]
        if (owner && !owner.email_verified) {
          this.send(ws, {
            t: 'queue-error',
            code: 'email-unverified',
            error: 'Verify your email address to enter Competitive Ranked matchmaking.'
          })
          return
        }
      }
      if (validPlayerKey(info.key)) {
        const allowance = this.getDailyMatchAllowance(info.key)
        if (!allowance.allowed) {
          const settings = this.getPremiumSettings()
          this.analytics.recordServerEvent('daily_limit_blocked', {
            playerKey: info.key,
            playerName: info.name,
            mode: m.mode,
            value: allowance.used,
            meta: { limit: allowance.limit, day: allowance.day, source: 'queue' }
          })
          this.send(ws, {
            t: 'queue-error',
            code: 'daily-limit-reached',
            error: dailyLimitErrorMessage(allowance),
            dailyMatches: allowance,
            premiumSystem: settings
          })
          return
        }
        const profile = this.ensureProfile(info.key)
        if (profile) {
          info.rp = profile.rp
          info.name = profile.name
        }
      }
      info.status = 'queue'
      info.mode = m.mode
      info.map = normMap(m.map)
      info.queuedAt = Date.now()
      ws.serializeAttachment(info)
      this.analytics.recordServerEvent('queue_join', {
        playerKey: info.key,
        playerName: info.name,
        map: info.map,
        mode: info.mode
      })
      this.send(ws, { t: 'queued', mode: m.mode, queuedAt: info.queuedAt })
      await this.tryMatchmake()
    } else if (m.t === 'cancel') {
      info.status = 'online'
      info.mode = null
      info.queuedAt = 0
      ws.serializeAttachment(info)
      this.send(ws, { t: 'cancelled' })
      this.broadcastPresence()
    } else if (m.t === 'status' && ['online', 'in-match'].includes(m.status)) {
      info.status = m.status
      info.mode = m.mode || null
      info.roomCode = typeof m.roomCode === 'string' ? m.roomCode : ''
      ws.serializeAttachment(info)
      this.broadcastPresence()
    } else if (m.t === 'ping') {
      this.send(ws, { t: 'pong', now: Date.now() })
    }
  }

  ingestTelemetry(payload, geo = {}) {
    return this.analytics.ingestBatch(payload, geo)
  }

  pushProfileToPlayer(key) {
    if (!validPlayerKey(key)) return
    const profile = this.ensureProfile(key)
    if (!profile) return
    const summary = this.presenceSummary()
    const history = this.getHistory(key, 8)
    const seasonResults = this.getPlayerSeasonResults(key, 6)
    for (const [ws, info] of this.clients) {
      if (info.key === key && ws.readyState === 1) {
        this.send(ws, { t: 'presence', ...summary, profile, history, seasonResults })
      }
    }
  }

  recordMatchTelemetry(info) {
    const out = this.analytics.recordServerMatch(info)
    if (info && info.mode !== 'competitive' && Array.isArray(info.players)) {
      const now = Date.now()
      for (const p of info.players) {
        if (p.isBot || !validPlayerKey(p.key)) continue
        const before = this.ensureProfile(p.key, p.name)
        if (!before) continue
        this.sql.exec(
          'UPDATE profiles SET matches = matches + 1, updated_at = ? WHERE key = ?',
          now,
          p.key
        )
        const after = this.ensureProfile(p.key, p.name)
        for (const u of newlyUnlockedKnives(before, after)) {
          this.analytics.recordServerEvent(
            'cosmetic_unlocked',
            {
              playerKey: p.key,
              playerName: after?.name || p.name || '',
              meta: { kind: u.kind, id: u.id }
            },
            now
          )
        }
        this.pushProfileToPlayer(p.key)
      }
    }
    return out
  }

  getAdminOverview(range = '7d') {
    this.pruneRooms()
    const now = Date.now()
    const presence = this.presenceSummary(now)
    if (!presence.liveMatches) {
      presence.liveMatches = [...this.rooms.values()]
        .filter((r) => r.players > 0 && r.phase !== 'finished')
        .map((r) => ({
          code: r.code,
          map: r.map || 'drydock',
          mode: r.mode || 'friendly',
          state: r.phase === 'lobby' ? 'Lobby' : 'Running',
          players: r.players,
          humans: r.humans ?? r.players,
          capacity: 8
        }))
    }
    const overview = this.analytics.getOverview({ range, presence })
    const premiumSummary = this.getPremiumSettingsSummary(now)
    const day = utcDayKey(now)
    const usageRows = this.sql
      .exec('SELECT player_key, matches_used FROM daily_match_usage WHERE day = ?', day)
      .toArray()
    const usageByKey = new Map(usageRows.map((r) => [r.player_key, Number(r.matches_used) || 0]))
    if (Array.isArray(overview.players)) {
      overview.players = overview.players.map((p) => {
        const usedToday = usageByKey.get(p.key) || 0
        const dailyMatches = computeDailyMatchAllowance({
          isPremium: Boolean(p.isPremium || p.tierStatus === 'premium'),
          isAdmin: Boolean(p.isAdmin),
          premiumSystemEnabled: premiumSummary.enabled,
          dailyFreeMatchLimit: premiumSummary.dailyFreeMatchLimit,
          usedToday,
          now
        })
        return {
          ...p,
          isPremium: Boolean(p.isPremium || p.tierStatus === 'premium'),
          isAdmin: Boolean(p.isAdmin),
          matchesToday: usedToday,
          dailyLimit: dailyMatches.unlimited ? null : dailyMatches.limit,
          atDailyCap: !dailyMatches.allowed,
          dailyMatches
        }
      })
    }
    overview.premiumSystem = premiumSummary
    const polarActive =
      this.sql
        .exec("SELECT COUNT(*) AS n FROM polar_customers WHERE status IN ('active', 'trialing')")
        .toArray()[0]?.n || 0
    const polarWebhookCount =
      this.sql.exec('SELECT COUNT(*) AS n FROM polar_webhook_events').toArray()[0]?.n || 0
    overview.billingProvider = {
      ...publicPolarConfig(this.env),
      activeSubscribers: Number(polarActive) || 0,
      webhookEventsProcessed: Number(polarWebhookCount) || 0
    }
    return overview
  }

  getAdminPlayer(key) {
    const now = Date.now()
    const settings = this.getPremiumSettings()
    const detail = this.analytics.getPlayerDetail(key, now, {
      premiumSystemEnabled: settings.enabled
    })
    if (!detail) return null
    const dailyMatches = this.getDailyMatchAllowance(detail.playerInfo?.playerId || key, { now })
    detail.premiumSystem = settings
    detail.dailyMatches = dailyMatches
    if (detail.profile) {
      detail.profile.premiumSystemEnabled = settings.enabled
      detail.profile.dailyMatches = dailyMatches
    }
    return detail
  }

  getAdminMatch(id) {
    return this.analytics.getMatchDetail(id)
  }

  exportAdminCsv(range = '30d', dataset = 'players') {
    const overview = this.getAdminOverview(range)
    return this.analytics.exportCsv(overview, dataset)
  }

  recordApiMetric(info) {
    return this.analytics.recordApiMetric(info)
  }

  recordBillingEvent(data) {
    const res = this.analytics.recordBillingEvent(data)
    const key = String(data?.playerKey || '').trim()
    if (validPlayerKey(key)) {
      const now = Date.now()
      this.ensureProfile(key)
      const isActive =
        data?.kind === 'subscription' || data?.kind === 'subscription_start' || data?.kind === 'subscription_update'
          ? (data?.subStatus || data?.status || 'active') === 'active'
          : (data?.status || 'succeeded') === 'succeeded' && data?.txType !== 'refund' && data?.kind !== 'refund'
      const stillPremium = isActive || this.isPlayerPremium(key, { is_premium: 0 })
      this.sql.exec(
        'UPDATE profiles SET is_premium = ?, updated_at = ? WHERE key = ?',
        stillPremium ? 1 : 0,
        now,
        key
      )
      this.pushProfileToPlayer(key)
    }
    return res
  }

  getBillingConfig() {
    return publicPolarConfig(this.env)
  }

  upsertPolarCustomer(
    playerKey,
    { customerId = '', subscriptionId = '', status = '', currentPeriodEnd = 0, cancelAtPeriodEnd = false } = {},
    now = Date.now()
  ) {
    if (!validPlayerKey(playerKey)) return
    const prev = this.sql
      .exec('SELECT * FROM polar_customers WHERE player_key = ?', playerKey)
      .toArray()[0]
    this.sql.exec(
      `INSERT INTO polar_customers(
         player_key, polar_customer_id, polar_subscription_id, status,
         current_period_end, cancel_at_period_end, updated_at
       ) VALUES(?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(player_key) DO UPDATE SET
         polar_customer_id = CASE WHEN excluded.polar_customer_id != '' THEN excluded.polar_customer_id ELSE polar_customers.polar_customer_id END,
         polar_subscription_id = CASE WHEN excluded.polar_subscription_id != '' THEN excluded.polar_subscription_id ELSE polar_customers.polar_subscription_id END,
         status = CASE WHEN excluded.status != '' THEN excluded.status ELSE polar_customers.status END,
         current_period_end = CASE WHEN excluded.current_period_end > 0 THEN excluded.current_period_end ELSE polar_customers.current_period_end END,
         cancel_at_period_end = excluded.cancel_at_period_end,
         updated_at = excluded.updated_at`,
      playerKey,
      String(customerId || prev?.polar_customer_id || ''),
      String(subscriptionId || prev?.polar_subscription_id || ''),
      String(status || prev?.status || ''),
      Math.max(0, Math.round(Number(currentPeriodEnd) || Number(prev?.current_period_end) || 0)),
      cancelAtPeriodEnd ? 1 : 0,
      now
    )
  }

  resolvePolarPlayerKey(data = {}) {
    const direct = extractPolarPlayerKey(data)
    if (direct) return direct
    const custId = String(data?.customer_id || data?.customer?.id || '').trim()
    if (custId) {
      const hit = this.sql
        .exec('SELECT player_key FROM polar_customers WHERE polar_customer_id = ? LIMIT 1', custId)
        .toArray()[0]
      if (hit?.player_key) return hit.player_key
    }
    const subId = String(data?.subscription_id || (data?.recurring_interval ? data?.id : '') || '').trim()
    if (subId) {
      const hit = this.sql
        .exec('SELECT player_key FROM polar_customers WHERE polar_subscription_id = ? LIMIT 1', subId)
        .toArray()[0]
      if (hit?.player_key) return hit.player_key
    }
    const emailNorm = String(data?.customer?.email || data?.customer_email || '').trim().toLowerCase()
    if (emailNorm) {
      const acct = this.sql
        .exec('SELECT player_key FROM accounts WHERE email_norm = ? ORDER BY email_verified DESC, last_login_at DESC LIMIT 1', emailNorm)
        .toArray()[0]
      if (acct?.player_key) return acct.player_key
    }
    return ''
  }

  parsePolarTimestamp(val) {
    if (!val) return 0
    if (typeof val === 'number' && Number.isFinite(val)) {
      return val > 1e12 ? Math.round(val) : Math.round(val * 1000)
    }
    const parsed = Date.parse(String(val))
    return Number.isFinite(parsed) ? parsed : 0
  }

  applyPolarPremiumStatus(
    playerKey,
    {
      active = true,
      customerId = '',
      subscriptionId = '',
      status = '',
      currentPeriodEnd = 0,
      cancelAtPeriodEnd = false,
      source = 'polar_webhook'
    } = {},
    now = Date.now()
  ) {
    if (!validPlayerKey(playerKey)) return null
    const current = this.ensureProfile(playerKey)
    if (!current) return null
    this.upsertPolarCustomer(
      playerKey,
      {
        customerId,
        subscriptionId,
        status: status || (active ? 'active' : 'revoked'),
        currentPeriodEnd,
        cancelAtPeriodEnd
      },
      now
    )
    const nextCtx = { ...current, isPremium: Boolean(active) }
    const nextKnife = sanitizeUnlockedKnife(current.loadout.knife, nextCtx)
    this.sql.exec(
      'UPDATE profiles SET is_premium = ?, knife = ?, updated_at = ? WHERE key = ?',
      active ? 1 : 0,
      nextKnife,
      now,
      playerKey
    )
    this.analytics.upsertPlayerMeta(
      playerKey,
      { tierStatus: active ? 'premium' : 'former_premium' },
      now
    )
    if (!active) {
      try {
        this.sql.exec(
          "UPDATE analytics_subscriptions SET status = 'cancelled', cancelled_at = ? WHERE player_key = ? AND status = 'active'",
          now,
          playerKey
        )
      } catch {}
    }
    this.analytics.recordServerEvent(
      active ? 'premium_granted' : 'premium_revoked',
      {
        playerKey,
        playerName: current.name,
        value: active ? 1 : 0,
        meta: { source, status: status || (active ? 'active' : 'revoked'), subscriptionId }
      },
      now
    )
    const updated = this.ensureProfile(playerKey)
    this.pushProfileToPlayer(playerKey)
    return updated
  }

  async createPolarCheckoutSession(token = '', { origin = '' } = {}) {
    const session = this.resolveSessionRow(token)
    if (!session) {
      return {
        ok: false,
        status: 401,
        code: 'auth-required',
        error: 'Sign in to your Arena account first so Premium stays linked to your profile across devices.'
      }
    }
    const cfg = polarConfig(this.env)
    if (!cfg.configured) {
      return {
        ok: false,
        status: 503,
        code: 'polar-not-configured',
        error: 'Polar.sh checkout is not configured yet on this server.'
      }
    }
    const cleanOrigin = String(origin || '').replace(/\/+$/, '') || 'https://nightshift-after-hours.hotel-atlas-can.workers.dev'
    const successUrl = `${cleanOrigin}/?arena=1&polar_checkout={CHECKOUT_ID}`
    const returnUrl = `${cleanOrigin}/?arena=1`
    const created = await createPolarCheckout(this.env, {
      playerKey: session.player_key,
      username: session.username,
      email: session.email || '',
      accountId: session.id,
      successUrl,
      returnUrl
    })
    if (!created.ok) return created
    this.analytics.recordServerEvent('checkout_started', {
      playerKey: session.player_key,
      playerName: session.username,
      value: cfg.priceCents,
      meta: { provider: 'polar', checkoutId: created.checkoutId, plan: cfg.planName }
    })
    return {
      ok: true,
      status: 200,
      provider: 'polar',
      checkoutId: created.checkoutId,
      url: created.url,
      priceLabel: cfg.priceLabel
    }
  }

  async confirmPolarCheckout(token = '', checkoutId = '') {
    const session = this.resolveSessionRow(token)
    if (!session) {
      return { ok: false, status: 401, error: 'Sign in to confirm your Premium checkout.' }
    }
    const res = await getPolarCheckout(this.env, checkoutId)
    if (!res.ok) return res
    const checkout = res.data || {}
    const checkoutKey = extractPolarPlayerKey(checkout)
    if (checkoutKey && checkoutKey !== session.player_key) {
      return { ok: false, status: 403, error: 'Checkout does not belong to this account.' }
    }
    const st = String(checkout.status || '').toLowerCase()
    const paid = st === 'succeeded' || st === 'confirmed'
    const now = Date.now()
    if (paid) {
      const cfg = polarConfig(this.env)
      const dedupeId = `checkout_confirm:${checkout.id || checkoutId}`
      const already = this.sql
        .exec('SELECT event_id FROM polar_webhook_events WHERE event_id = ?', dedupeId)
        .toArray()[0]
      const profile = this.applyPolarPremiumStatus(
        session.player_key,
        {
          active: true,
          customerId: checkout.customer_id || checkout.customer?.id || '',
          subscriptionId: checkout.subscription_id || '',
          status: 'active',
          source: 'polar_checkout_confirm'
        },
        now
      )
      if (!already) {
        this.sql.exec(
          'INSERT OR IGNORE INTO polar_webhook_events(event_id, event_type, player_key, at) VALUES(?, ?, ?, ?)',
          dedupeId,
          'checkout.confirmed',
          session.player_key,
          now
        )
        this.analytics.recordServerEvent(
          'checkout_completed',
          {
            playerKey: session.player_key,
            playerName: session.username,
            value: Number(checkout.total_amount ?? checkout.amount ?? cfg.priceCents) || cfg.priceCents,
            meta: { provider: 'polar', checkoutId: checkout.id || checkoutId }
          },
          now
        )
      }
      return { ok: true, status: 200, activated: true, checkoutStatus: st, profile }
    }
    return {
      ok: true,
      status: 200,
      activated: false,
      checkoutStatus: st,
      profile: this.ensureProfile(session.player_key, session.username)
    }
  }

  async createPolarPortalSession(token = '', { origin = '' } = {}) {
    const session = this.resolveSessionRow(token)
    if (!session) {
      return { ok: false, status: 401, error: 'Sign in to manage your subscription.' }
    }
    const cust = this.sql
      .exec('SELECT polar_customer_id FROM polar_customers WHERE player_key = ?', session.player_key)
      .toArray()[0]
    const cleanOrigin = String(origin || '').replace(/\/+$/, '') || 'https://nightshift-after-hours.hotel-atlas-can.workers.dev'
    return createPolarCustomerPortal(this.env, {
      externalCustomerId: session.player_key,
      customerId: cust?.polar_customer_id || '',
      returnUrl: `${cleanOrigin}/?arena=1`
    })
  }

  handlePolarWebhookEvent({ eventId = '', event = {} } = {}, now = Date.now()) {
    const type = String(event?.type || '').trim()
    const data = event?.data && typeof event.data === 'object' ? event.data : {}
    if (!type) return { ok: false, status: 400, error: 'Missing webhook event type.' }

    const cleanEventId = String(eventId || `${type}:${data.id || now}`).slice(0, 128)
    const seen = this.sql
      .exec('SELECT event_id FROM polar_webhook_events WHERE event_id = ?', cleanEventId)
      .toArray()[0]
    if (seen) {
      return { ok: true, status: 200, duplicate: true, type }
    }

    const playerKey = this.resolvePolarPlayerKey(data)
    this.sql.exec(
      'INSERT OR IGNORE INTO polar_webhook_events(event_id, event_type, player_key, at) VALUES(?, ?, ?, ?)',
      cleanEventId,
      type,
      playerKey,
      now
    )
    if (!validPlayerKey(playerKey)) {
      return { ok: true, status: 200, ignored: true, reason: 'no_matching_player', type }
    }

    const cfg = polarConfig(this.env)
    const customerId = String(data.customer_id || data.customer?.id || '').trim()
    const subscriptionId = String(
      type.startsWith('subscription.') ? data.id || '' : data.subscription_id || ''
    ).trim()
    const periodEnd = this.parsePolarTimestamp(data.current_period_end || data.ends_at)
    const amountCents = Math.max(
      0,
      Math.round(Number(data.net_amount ?? data.total_amount ?? data.amount ?? cfg.priceCents) || cfg.priceCents)
    )
    const grossCents = Math.max(
      amountCents,
      Math.round(Number(data.total_amount ?? data.subtotal_amount ?? data.amount ?? amountCents) || amountCents)
    )
    const currency = String(data.currency || 'USD').toUpperCase().slice(0, 8)

    if (
      type === 'subscription.active' ||
      type === 'subscription.created' ||
      type === 'subscription.uncanceled' ||
      type === 'subscription.updated'
    ) {
      const subStatus = String(data.status || 'active').toLowerCase()
      const isActive = subStatus === 'active' || subStatus === 'trialing'
      const isRevoked = subStatus === 'revoked' || subStatus === 'unpaid' || subStatus === 'incomplete_expired'
      if (isActive) {
        const profile = this.applyPolarPremiumStatus(
          playerKey,
          {
            active: true,
            customerId,
            subscriptionId,
            status: subStatus,
            currentPeriodEnd: periodEnd,
            cancelAtPeriodEnd: Boolean(data.cancel_at_period_end),
            source: `polar:${type}`
          },
          now
        )
        this.analytics.recordBillingEvent(
          {
            kind: type === 'subscription.created' || type === 'subscription.active' ? 'subscription_start' : 'subscription_update',
            playerKey,
            planId: String(data.product_id || cfg.productId || 'polar_premium_monthly'),
            planName: String(data.product?.name || cfg.planName),
            subStatus: 'active',
            grossCents: 0,
            netCents: 0,
            currency
          },
          now
        )
        return { ok: true, status: 200, type, playerKey, isPremium: true, profile }
      }
      if (isRevoked) {
        const profile = this.applyPolarPremiumStatus(
          playerKey,
          {
            active: false,
            customerId,
            subscriptionId,
            status: subStatus,
            currentPeriodEnd: periodEnd,
            cancelAtPeriodEnd: true,
            source: `polar:${type}`
          },
          now
        )
        return { ok: true, status: 200, type, playerKey, isPremium: false, profile }
      }
      return { ok: true, status: 200, type, playerKey, subscriptionStatus: subStatus }
    }

    if (type === 'subscription.canceled') {
      const endsAt = this.parsePolarTimestamp(data.ends_at || data.current_period_end)
      const endedNow = String(data.status || '').toLowerCase() === 'revoked' || (endsAt > 0 && endsAt <= now)
      if (endedNow) {
        const profile = this.applyPolarPremiumStatus(
          playerKey,
          {
            active: false,
            customerId,
            subscriptionId,
            status: 'revoked',
            currentPeriodEnd: endsAt,
            cancelAtPeriodEnd: true,
            source: 'polar:subscription.canceled'
          },
          now
        )
        return { ok: true, status: 200, type, playerKey, isPremium: false, profile }
      }
      // Polar keeps access active until current_period_end (when subscription.revoked fires)
      this.upsertPolarCustomer(
        playerKey,
        {
          customerId,
          subscriptionId,
          status: 'active',
          currentPeriodEnd: endsAt,
          cancelAtPeriodEnd: true
        },
        now
      )
      this.analytics.recordBillingEvent(
        {
          kind: 'subscription_update',
          playerKey,
          planId: String(data.product_id || cfg.productId || 'polar_premium_monthly'),
          planName: String(data.product?.name || cfg.planName),
          subStatus: 'cancelled',
          cancelReason: String(data.customer_cancellation_reason || 'user_canceled'),
          grossCents: 0,
          netCents: 0,
          currency
        },
        now
      )
      // Re-assert tier_status = 'premium' while still inside paid billing cycle
      this.analytics.upsertPlayerMeta(playerKey, { tierStatus: 'premium' }, now)
      this.pushProfileToPlayer(playerKey)
      return { ok: true, status: 200, type, playerKey, isPremium: true, cancelAtPeriodEnd: true }
    }

    if (type === 'subscription.revoked') {
      const profile = this.applyPolarPremiumStatus(
        playerKey,
        {
          active: false,
          customerId,
          subscriptionId,
          status: 'revoked',
          currentPeriodEnd: periodEnd,
          cancelAtPeriodEnd: true,
          source: 'polar:subscription.revoked'
        },
        now
      )
      return { ok: true, status: 200, type, playerKey, isPremium: false, profile }
    }

    if (type === 'order.paid') {
      const reason = String(data.billing_reason || '').toLowerCase()
      const txKind = reason === 'subscription_cycle' ? 'renewal' : 'purchase'
      const orderDedup = data.id ? `polar_order:${data.id}` : ''
      const dupOrder = orderDedup
        ? this.sql.exec('SELECT event_id FROM polar_webhook_events WHERE event_id = ?', orderDedup).toArray()[0]
        : null
      if (!dupOrder) {
        if (orderDedup) {
          this.sql.exec(
            'INSERT OR IGNORE INTO polar_webhook_events(event_id, event_type, player_key, at) VALUES(?, ?, ?, ?)',
            orderDedup,
            'order.paid.recorded',
            playerKey,
            now
          )
        }
        this.analytics.recordBillingEvent(
          {
            kind: txKind,
            playerKey,
            productId: String(data.product_id || cfg.productId || 'polar_premium'),
            productName: String(data.product?.name || cfg.planName),
            planId: String(data.product_id || cfg.productId || 'polar_premium_monthly'),
            category: 'subscription',
            grossCents,
            netCents: amountCents,
            currency,
            status: 'succeeded',
            renewed: txKind === 'renewal'
          },
          now
        )
      }
      const profile = this.applyPolarPremiumStatus(
        playerKey,
        {
          active: true,
          customerId,
          subscriptionId,
          status: 'active',
          source: 'polar:order.paid'
        },
        now
      )
      return { ok: true, status: 200, type, playerKey, isPremium: true, grossCents, profile }
    }

    if (type === 'order.refunded') {
      const refundedCents = Math.max(0, Math.round(Number(data.refunded_amount ?? grossCents) || grossCents))
      this.analytics.recordBillingEvent(
        {
          kind: 'refund',
          playerKey,
          productId: String(data.product_id || cfg.productId || 'polar_premium'),
          productName: String(data.product?.name || cfg.planName),
          grossCents: refundedCents,
          netCents: refundedCents,
          currency,
          status: 'refunded'
        },
        now
      )
      const fullRefund = refundedCents >= grossCents && grossCents > 0
      if (fullRefund) {
        this.applyPolarPremiumStatus(
          playerKey,
          {
            active: false,
            customerId,
            subscriptionId,
            status: 'refunded',
            cancelAtPeriodEnd: true,
            source: 'polar:order.refunded'
          },
          now
        )
      }
      return { ok: true, status: 200, type, playerKey, refundedCents, revoked: fullRefund }
    }

    return { ok: true, status: 200, ignored: true, type }
  }

  updatePlayerEntitlements(data = {}) {
    const key = String(data.playerKey || data.targetKey || data.key || '').trim()
    if (!validPlayerKey(key)) return { ok: false, error: 'Valid player key required.' }
    const action = String(data.action || '').trim()
    const current = this.ensureProfile(key)
    if (!current) return { ok: false, error: 'Player profile not found.' }
    const now = Date.now()
    let grants = normalizeKnifeGrants(current.grantedKnives)
    let isPremium = current.isPremium
    let isAdmin = Boolean(current.isAdmin)
    let detailNote = ''

    if (action === 'grant_knife') {
      const knifeId = sanitizeKnife(data.knifeId || ADMIN_SPECIAL_KNIFE_ID)
      if (!grants.includes(knifeId)) grants = [...grants, knifeId]
      detailNote = `Granted knife ${knifeById(knifeId).name}`
      this.sql.exec(
        'UPDATE profiles SET granted_knives = ?, updated_at = ? WHERE key = ?',
        JSON.stringify(grants),
        now,
        key
      )
      this.analytics.recordServerEvent(
        'cosmetic_unlocked',
        {
          playerKey: key,
          playerName: current.name,
          meta: { kind: 'knife', id: knifeId, source: 'admin_grant' }
        },
        now
      )
    } else if (action === 'revoke_knife') {
      const knifeId = sanitizeKnife(data.knifeId || ADMIN_SPECIAL_KNIFE_ID)
      grants = grants.filter((id) => id !== knifeId)
      detailNote = `Revoked knife ${knifeById(knifeId).name}`
      const nextCtx = { ...current, grantedKnives: grants }
      const nextKnife = sanitizeUnlockedKnife(current.loadout.knife, nextCtx)
      this.sql.exec(
        'UPDATE profiles SET granted_knives = ?, knife = ?, updated_at = ? WHERE key = ?',
        JSON.stringify(grants),
        nextKnife,
        now,
        key
      )
    } else if (action === 'set_premium') {
      isPremium = Boolean(data.active)
      detailNote = isPremium ? 'Granted Premium membership' : 'Revoked Premium membership'
      const nextCtx = { ...current, isPremium, grantedKnives: grants }
      const nextKnife = sanitizeUnlockedKnife(current.loadout.knife, nextCtx)
      this.sql.exec(
        'UPDATE profiles SET is_premium = ?, knife = ?, updated_at = ? WHERE key = ?',
        isPremium ? 1 : 0,
        nextKnife,
        now,
        key
      )
      this.analytics.upsertPlayerMeta(key, { tierStatus: isPremium ? 'premium' : 'free' }, now)
      if (!isPremium) {
        try {
          this.sql.exec(
            "UPDATE analytics_subscriptions SET status = 'cancelled', cancelled_at = ? WHERE player_key = ? AND status = 'active'",
            now,
            key
          )
        } catch {}
      }
      this.analytics.recordServerEvent(
        isPremium ? 'premium_granted' : 'premium_revoked',
        {
          playerKey: key,
          playerName: current.name,
          value: isPremium ? 1 : 0,
          meta: { source: 'admin_toggle' }
        },
        now
      )
      if (isPremium) {
        this.analytics.recordServerEvent(
          'cosmetic_unlocked',
          {
            playerKey: key,
            playerName: current.name,
            meta: { kind: 'premium', id: 'karambit_fade', source: 'admin_grant' }
          },
          now
        )
      }
    } else if (action === 'reset_daily_matches') {
      const day = utcDayKey(now)
      this.sql.exec('DELETE FROM daily_match_usage WHERE player_key = ? AND day = ?', key, day)
      this.sql.exec('DELETE FROM daily_match_ledger WHERE player_key = ? AND day = ?', key, day)
      detailNote = `Reset daily match counter (${day})`
    } else if (action === 'set_admin') {
      isAdmin = Boolean(data.active)
      detailNote = isAdmin ? 'Granted Admin access (Sovereign · Void Relic)' : 'Revoked Admin access'
      const nextCtx = { ...current, isAdmin, grantedKnives: grants }
      const nextKnife = sanitizeUnlockedKnife(current.loadout.knife, nextCtx)
      this.sql.exec(
        'UPDATE profiles SET is_admin = ?, knife = ?, updated_at = ? WHERE key = ?',
        isAdmin ? 1 : 0,
        nextKnife,
        now,
        key
      )
      if (isAdmin) {
        this.analytics.recordServerEvent(
          'cosmetic_unlocked',
          {
            playerKey: key,
            playerName: current.name,
            meta: { kind: 'admin', id: 'sovereign_void', source: 'admin_grant' }
          },
          now
        )
      }
    } else if (action === 'adjust_rp') {
      const delta = Math.round(Number(data.delta))
      if (!Number.isFinite(delta) || delta === 0 || Math.abs(delta) > 5000) {
        return { ok: false, error: 'Valid RP delta (-5000..5000, non-zero) required.' }
      }
      const beforeRp = current.rp ?? DEFAULT_RP
      const nextRp = Math.max(0, Math.min(9999, beforeRp + delta))
      const nextPeak = Math.max(current.peakRp ?? beforeRp, nextRp)
      detailNote = `Adjusted RP by ${delta > 0 ? '+' : ''}${delta} (${beforeRp} -> ${nextRp})`
      this.sql.exec(
        'UPDATE profiles SET rp = ?, peak_rp = ?, updated_at = ? WHERE key = ?',
        nextRp,
        nextPeak,
        now,
        key
      )
      for (const client of this.clients.values()) {
        if (client.key === key) client.rp = nextRp
      }
      this.analytics.recordServerEvent(
        'rp_adjusted',
        {
          playerKey: key,
          playerName: current.name,
          value: delta,
          meta: { before: beforeRp, after: nextRp, peakAfter: nextPeak, source: 'admin_grant' }
        },
        now
      )
    } else {
      return { ok: false, error: 'Unsupported entitlement action.' }
    }

    const updated = this.ensureProfile(key)
    this.pushProfileToPlayer(key)
    return {
      ok: true,
      message: detailNote,
      profile: updated,
      detail: this.getAdminPlayer(key)
    }
  }

  recordModerationAction(data) {
    return this.analytics.recordModerationAction(data)
  }

  webSocketClose(ws, code) {
    this.clients.delete(ws)
    this.broadcastPresence()
    try {
      ws.close(code === 1000 ? 1000 : 1001)
    } catch {
      /* already closed */
    }
  }

  webSocketError(ws) {
    this.webSocketClose(ws, 1001)
  }
}
