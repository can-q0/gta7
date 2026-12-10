import { guns, unlockedPrimaries } from '../shared/arena.js'
import { RANK_TIERS, rankForRp, sanitizeLoadout, unlockedRewards } from '../shared/ranking.js'
import { normalizeKnifeGrants, sanitizeUnlockedKnife, unlockedKnives } from '../shared/knives.js'
import {
  ALLOWED_EVENTS,
  CHURN_SIGNALS_CATALOG,
  GAME_VERSION,
  TELEMETRY_DOMAINS,
  average,
  csvCell,
  dayKey,
  hourKey,
  median,
  num,
  parseJson,
  pct,
  rangeSince,
  round1,
  round2,
  safeMeta,
  str,
  topEntries
} from '../shared/telemetry-schema.js'
import {
  buildGuestIdentityResolver,
  buildPlayerRollups,
  computeChurnAndSegments,
  computeGlobalMetrics,
  computePlaytimeAnalytics,
  computeRetentionAnalytics
} from './telemetry/retention-churn.js'
import {
  computeMapsAndBalance,
  computeMatchmakingAnalytics,
  computeOnboardingFunnel,
  computeRankedAnalytics,
  computeRealtimeActivity
} from './telemetry/gameplay-analytics.js'
import {
  computeAutomatedAlerts,
  computeFeaturesProgressionSocialTournaments,
  computeMonetization,
  computeTechnicalSecurityVersions
} from './telemetry/platform-intel.js'

const MAX_EVENTS_STORED = 75000
const PRUNE_THRESHOLD = 82000

export class AnalyticsStore {
  constructor(sql) {
    this.sql = sql
    this.bootedAt = Date.now()
    this.insertCounter = 0
    this.lastConcurrencyAt = 0
    this.initSchema()
  }

  ensureColumn(table, column, definition) {
    try {
      this.sql.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)
    } catch {
      /* column already exists */
    }
  }

  initSchema() {
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS analytics_sessions (
        session_id TEXT PRIMARY KEY,
        player_key TEXT NOT NULL DEFAULT '',
        player_name TEXT NOT NULL DEFAULT '',
        started_at INTEGER NOT NULL,
        last_seen_at INTEGER NOT NULL,
        duration_sec INTEGER NOT NULL DEFAULT 0,
        entry_mode TEXT NOT NULL DEFAULT 'arena',
        referrer TEXT NOT NULL DEFAULT '',
        device TEXT NOT NULL DEFAULT 'desktop',
        browser TEXT NOT NULL DEFAULT '',
        os TEXT NOT NULL DEFAULT '',
        screen TEXT NOT NULL DEFAULT '',
        country TEXT NOT NULL DEFAULT '',
        reached_home INTEGER NOT NULL DEFAULT 0,
        reached_queue_or_room INTEGER NOT NULL DEFAULT 0,
        reached_match_start INTEGER NOT NULL DEFAULT 0,
        reached_round_done INTEGER NOT NULL DEFAULT 0,
        reached_match_done INTEGER NOT NULL DEFAULT 0,
        rounds_played INTEGER NOT NULL DEFAULT 0,
        matches_played INTEGER NOT NULL DEFAULT 0,
        avg_fps REAL NOT NULL DEFAULT 0,
        min_fps REAL NOT NULL DEFAULT 0,
        fps_samples INTEGER NOT NULL DEFAULT 0,
        quality TEXT NOT NULL DEFAULT '',
        last_map TEXT NOT NULL DEFAULT '',
        last_mode TEXT NOT NULL DEFAULT ''
      );
      CREATE TABLE IF NOT EXISTS analytics_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        at INTEGER NOT NULL,
        session_id TEXT NOT NULL DEFAULT '',
        player_key TEXT NOT NULL DEFAULT '',
        player_name TEXT NOT NULL DEFAULT '',
        event TEXT NOT NULL,
        source TEXT NOT NULL DEFAULT 'client',
        map TEXT NOT NULL DEFAULT '',
        mode TEXT NOT NULL DEFAULT '',
        value REAL NOT NULL DEFAULT 0,
        meta TEXT NOT NULL DEFAULT '{}'
      );
      CREATE TABLE IF NOT EXISTS analytics_matches (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        at INTEGER NOT NULL,
        room_code TEXT NOT NULL DEFAULT '',
        map TEXT NOT NULL DEFAULT 'drydock',
        mode TEXT NOT NULL DEFAULT 'friendly',
        source TEXT NOT NULL DEFAULT 'server',
        score TEXT NOT NULL DEFAULT '',
        winner INTEGER NOT NULL DEFAULT -1,
        rounds INTEGER NOT NULL DEFAULT 0,
        duration_sec INTEGER NOT NULL DEFAULT 0,
        humans INTEGER NOT NULL DEFAULT 0,
        bots INTEGER NOT NULL DEFAULT 0,
        plants INTEGER NOT NULL DEFAULT 0,
        defuses INTEGER NOT NULL DEFAULT 0,
        detonations INTEGER NOT NULL DEFAULT 0,
        total_frags INTEGER NOT NULL DEFAULT 0,
        players_json TEXT NOT NULL DEFAULT '[]'
      );
      CREATE TABLE IF NOT EXISTS analytics_daily (
        day TEXT PRIMARY KEY,
        sessions INTEGER NOT NULL DEFAULT 0,
        matches INTEGER NOT NULL DEFAULT 0,
        rounds INTEGER NOT NULL DEFAULT 0,
        frags INTEGER NOT NULL DEFAULT 0,
        plants INTEGER NOT NULL DEFAULT 0,
        defuses INTEGER NOT NULL DEFAULT 0,
        fps_sum REAL NOT NULL DEFAULT 0,
        fps_count INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS analytics_player_meta (
        player_key TEXT PRIMARY KEY,
        first_seen_at INTEGER NOT NULL DEFAULT 0,
        first_login_at INTEGER NOT NULL DEFAULT 0,
        first_played_at INTEGER NOT NULL DEFAULT 0,
        first_completed_match_at INTEGER NOT NULL DEFAULT 0,
        last_login_at INTEGER NOT NULL DEFAULT 0,
        last_played_at INTEGER NOT NULL DEFAULT 0,
        country TEXT NOT NULL DEFAULT '',
        region TEXT NOT NULL DEFAULT '',
        timezone TEXT NOT NULL DEFAULT '',
        language TEXT NOT NULL DEFAULT '',
        device TEXT NOT NULL DEFAULT 'desktop',
        os TEXT NOT NULL DEFAULT '',
        browser TEXT NOT NULL DEFAULT '',
        game_version TEXT NOT NULL DEFAULT '${GAME_VERSION}',
        account_status TEXT NOT NULL DEFAULT 'active',
        tier_status TEXT NOT NULL DEFAULT 'free',
        invited_by TEXT NOT NULL DEFAULT '',
        tutorial_status TEXT NOT NULL DEFAULT 'none',
        tutorial_ms INTEGER NOT NULL DEFAULT 0,
        currency_earned INTEGER NOT NULL DEFAULT 0,
        currency_spent INTEGER NOT NULL DEFAULT 0,
        currency_balance INTEGER NOT NULL DEFAULT 0,
        warnings_count INTEGER NOT NULL DEFAULT 0,
        suspensions_count INTEGER NOT NULL DEFAULT 0,
        suspicious_flags INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS analytics_concurrency (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        at INTEGER NOT NULL,
        online INTEGER NOT NULL DEFAULT 0,
        playing INTEGER NOT NULL DEFAULT 0,
        matchmaking INTEGER NOT NULL DEFAULT 0,
        spectating INTEGER NOT NULL DEFAULT 0,
        menus INTEGER NOT NULL DEFAULT 0,
        private_lobbies INTEGER NOT NULL DEFAULT 0,
        tutorials INTEGER NOT NULL DEFAULT 0,
        afk INTEGER NOT NULL DEFAULT 0,
        active_matches INTEGER NOT NULL DEFAULT 0,
        comp_queue INTEGER NOT NULL DEFAULT 0,
        friendly_queue INTEGER NOT NULL DEFAULT 0,
        by_country_json TEXT NOT NULL DEFAULT '{}',
        by_rank_json TEXT NOT NULL DEFAULT '{}',
        by_mode_json TEXT NOT NULL DEFAULT '{}'
      );
      CREATE TABLE IF NOT EXISTS analytics_transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        at INTEGER NOT NULL,
        player_key TEXT NOT NULL DEFAULT '',
        tx_type TEXT NOT NULL DEFAULT 'purchase',
        product_id TEXT NOT NULL DEFAULT '',
        product_name TEXT NOT NULL DEFAULT '',
        plan_id TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL DEFAULT '',
        gross_cents INTEGER NOT NULL DEFAULT 0,
        net_cents INTEGER NOT NULL DEFAULT 0,
        currency TEXT NOT NULL DEFAULT 'USD',
        discount_code TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'succeeded',
        failure_reason TEXT NOT NULL DEFAULT '',
        country TEXT NOT NULL DEFAULT '',
        rank_id TEXT NOT NULL DEFAULT ''
      );
      CREATE TABLE IF NOT EXISTS analytics_subscriptions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        player_key TEXT NOT NULL,
        plan_id TEXT NOT NULL DEFAULT 'pro_monthly',
        plan_name TEXT NOT NULL DEFAULT 'Nightshift Pro',
        status TEXT NOT NULL DEFAULT 'active',
        price_cents INTEGER NOT NULL DEFAULT 0,
        started_at INTEGER NOT NULL,
        renewed_at INTEGER NOT NULL DEFAULT 0,
        expires_at INTEGER NOT NULL DEFAULT 0,
        cancelled_at INTEGER NOT NULL DEFAULT 0,
        cancel_reason TEXT NOT NULL DEFAULT '',
        renewals_count INTEGER NOT NULL DEFAULT 0,
        failed_renewals INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS analytics_social (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        at INTEGER NOT NULL,
        actor_key TEXT NOT NULL DEFAULT '',
        target_key TEXT NOT NULL DEFAULT '',
        kind TEXT NOT NULL DEFAULT 'invite_sent',
        meta TEXT NOT NULL DEFAULT '{}'
      );
      CREATE TABLE IF NOT EXISTS analytics_reports (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        at INTEGER NOT NULL,
        reporter_key TEXT NOT NULL DEFAULT '',
        target_key TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL DEFAULT 'other',
        status TEXT NOT NULL DEFAULT 'open',
        action_taken TEXT NOT NULL DEFAULT '',
        match_id TEXT NOT NULL DEFAULT '',
        details TEXT NOT NULL DEFAULT ''
      );
      CREATE TABLE IF NOT EXISTS analytics_tournaments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        at INTEGER NOT NULL,
        tournament_id TEXT NOT NULL DEFAULT '',
        name TEXT NOT NULL DEFAULT '',
        player_key TEXT NOT NULL DEFAULT '',
        rank_id TEXT NOT NULL DEFAULT '',
        region TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'registered',
        matches_played INTEGER NOT NULL DEFAULT 0,
        duration_sec INTEGER NOT NULL DEFAULT 0,
        reward_cents INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS analytics_api_metrics (
        hour_key TEXT PRIMARY KEY,
        api_requests INTEGER NOT NULL DEFAULT 0,
        api_errors INTEGER NOT NULL DEFAULT 0,
        api_ms_sum REAL NOT NULL DEFAULT 0,
        api_ms_max REAL NOT NULL DEFAULT 0,
        db_queries INTEGER NOT NULL DEFAULT 0,
        db_ms_sum REAL NOT NULL DEFAULT 0,
        db_slow_queries INTEGER NOT NULL DEFAULT 0,
        db_errors INTEGER NOT NULL DEFAULT 0,
        match_create_failures INTEGER NOT NULL DEFAULT 0,
        match_settle_failures INTEGER NOT NULL DEFAULT 0,
        rating_failures INTEGER NOT NULL DEFAULT 0,
        job_failures INTEGER NOT NULL DEFAULT 0,
        job_ms_sum REAL NOT NULL DEFAULT 0,
        job_count INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_ae_at ON analytics_events(at);
      CREATE INDEX IF NOT EXISTS idx_ae_event_at ON analytics_events(event, at);
      CREATE INDEX IF NOT EXISTS idx_ae_player_at ON analytics_events(player_key, at);
      CREATE INDEX IF NOT EXISTS idx_as_started ON analytics_sessions(started_at);
      CREATE INDEX IF NOT EXISTS idx_as_player ON analytics_sessions(player_key);
      CREATE INDEX IF NOT EXISTS idx_am_at ON analytics_matches(at);
      CREATE INDEX IF NOT EXISTS idx_ac_at ON analytics_concurrency(at);
      CREATE INDEX IF NOT EXISTS idx_atx_at ON analytics_transactions(at);
      CREATE INDEX IF NOT EXISTS idx_atx_player ON analytics_transactions(player_key);
      CREATE INDEX IF NOT EXISTS idx_ar_target ON analytics_reports(target_key);
    `)

    // Backward-compatible additive migrations for existing DO SQLite databases
    const sessionCols = [
      ['region', "TEXT NOT NULL DEFAULT ''"],
      ['timezone', "TEXT NOT NULL DEFAULT ''"],
      ['language', "TEXT NOT NULL DEFAULT ''"],
      ['game_version', `TEXT NOT NULL DEFAULT '${GAME_VERSION}'`],
      ['gameplay_sec', 'INTEGER NOT NULL DEFAULT 0'],
      ['queue_sec', 'INTEGER NOT NULL DEFAULT 0'],
      ['menu_sec', 'INTEGER NOT NULL DEFAULT 0'],
      ['inactive_sec', 'INTEGER NOT NULL DEFAULT 0'],
      ['end_reason', "TEXT NOT NULL DEFAULT ''"],
      ['load_ms', 'INTEGER NOT NULL DEFAULT 0'],
      ['tti_ms', 'INTEGER NOT NULL DEFAULT 0'],
      ['avg_latency_ms', 'REAL NOT NULL DEFAULT 0'],
      ['max_latency_ms', 'REAL NOT NULL DEFAULT 0'],
      ['jitter_ms', 'REAL NOT NULL DEFAULT 0'],
      ['latency_samples', 'INTEGER NOT NULL DEFAULT 0'],
      ['fps_drops', 'INTEGER NOT NULL DEFAULT 0'],
      ['memory_mb', 'INTEGER NOT NULL DEFAULT 0'],
      ['js_errors', 'INTEGER NOT NULL DEFAULT 0'],
      ['crashes', 'INTEGER NOT NULL DEFAULT 0'],
      ['disconnects', 'INTEGER NOT NULL DEFAULT 0'],
      ['reconnects', 'INTEGER NOT NULL DEFAULT 0'],
      ['pages_json', "TEXT NOT NULL DEFAULT '{}'"],
      ['invited_by', "TEXT NOT NULL DEFAULT ''"],
      ['device_id', "TEXT NOT NULL DEFAULT ''"],
      ['device_fp', "TEXT NOT NULL DEFAULT ''"],
      ['user_agent', "TEXT NOT NULL DEFAULT ''"],
      ['asn_org', "TEXT NOT NULL DEFAULT ''"],
      ['cf_bot_score', 'INTEGER NOT NULL DEFAULT 0'],
      ['cf_verified_bot', 'INTEGER NOT NULL DEFAULT 0'],
      ['bot_webdriver', 'INTEGER NOT NULL DEFAULT 0'],
      ['bot_headless', 'INTEGER NOT NULL DEFAULT 0'],
      ['bot_no_langs', 'INTEGER NOT NULL DEFAULT 0'],
      ['human_input', 'INTEGER NOT NULL DEFAULT 0'],
      ['bot_checked', 'INTEGER NOT NULL DEFAULT 0']
    ]
    for (const [col, def] of sessionCols) this.ensureColumn('analytics_sessions', col, def)

    const eventCols = [
      ['game_version', `TEXT NOT NULL DEFAULT '${GAME_VERSION}'`],
      ['region', "TEXT NOT NULL DEFAULT ''"],
      ['country', "TEXT NOT NULL DEFAULT ''"],
      ['device_id', "TEXT NOT NULL DEFAULT ''"],
      ['device_fp', "TEXT NOT NULL DEFAULT ''"]
    ]
    for (const [col, def] of eventCols) this.ensureColumn('analytics_events', col, def)

    const metaCols = [
      ['device_id', "TEXT NOT NULL DEFAULT ''"],
      ['device_fp', "TEXT NOT NULL DEFAULT ''"],
      ['user_agent', "TEXT NOT NULL DEFAULT ''"],
      ['asn_org', "TEXT NOT NULL DEFAULT ''"],
      ['cf_bot_score', 'INTEGER NOT NULL DEFAULT 0'],
      ['cf_verified_bot', 'INTEGER NOT NULL DEFAULT 0'],
      ['bot_webdriver', 'INTEGER NOT NULL DEFAULT 0'],
      ['bot_headless', 'INTEGER NOT NULL DEFAULT 0'],
      ['bot_no_langs', 'INTEGER NOT NULL DEFAULT 0'],
      ['human_input', 'INTEGER NOT NULL DEFAULT 0'],
      ['bot_checked', 'INTEGER NOT NULL DEFAULT 0']
    ]
    for (const [col, def] of metaCols) this.ensureColumn('analytics_player_meta', col, def)
    try {
      this.sql.exec(`
        CREATE INDEX IF NOT EXISTS idx_as_device ON analytics_sessions(device_id);
        CREATE INDEX IF NOT EXISTS idx_as_device_fp ON analytics_sessions(device_fp);
        CREATE INDEX IF NOT EXISTS idx_apm_device ON analytics_player_meta(device_id);
        CREATE INDEX IF NOT EXISTS idx_apm_device_fp ON analytics_player_meta(device_fp);
      `)
    } catch {}

    const matchCols = [
      ['match_id', "TEXT NOT NULL DEFAULT ''"],
      ['created_at', 'INTEGER NOT NULL DEFAULT 0'],
      ['started_at', 'INTEGER NOT NULL DEFAULT 0'],
      ['ended_at', 'INTEGER NOT NULL DEFAULT 0'],
      ['game_version', `TEXT NOT NULL DEFAULT '${GAME_VERSION}'`],
      ['server_region', "TEXT NOT NULL DEFAULT ''"],
      ['queue_wait_sec', 'INTEGER NOT NULL DEFAULT 0'],
      ['termination_reason', "TEXT NOT NULL DEFAULT 'completed'"],
      ['total_actions', 'INTEGER NOT NULL DEFAULT 0'],
      ['disconnects', 'INTEGER NOT NULL DEFAULT 0'],
      ['reconnects', 'INTEGER NOT NULL DEFAULT 0'],
      ['surrenders', 'INTEGER NOT NULL DEFAULT 0'],
      ['abandons', 'INTEGER NOT NULL DEFAULT 0'],
      ['comeback', 'INTEGER NOT NULL DEFAULT 0'],
      ['lead_changes', 'INTEGER NOT NULL DEFAULT 0'],
      ['spectators_peak', 'INTEGER NOT NULL DEFAULT 0'],
      ['avg_latency_ms', 'INTEGER NOT NULL DEFAULT 0'],
      ['rating_diff', 'INTEGER NOT NULL DEFAULT 0'],
      ['expected_win_prob', 'REAL NOT NULL DEFAULT 0.5'],
      ['suspicious_flags', 'INTEGER NOT NULL DEFAULT 0'],
      ['tech_errors', 'INTEGER NOT NULL DEFAULT 0'],
      ['events_json', "TEXT NOT NULL DEFAULT '[]'"]
    ]
    for (const [col, def] of matchCols) this.ensureColumn('analytics_matches', col, def)

    const dailyCols = [
      ['registrations', 'INTEGER NOT NULL DEFAULT 0'],
      ['activations', 'INTEGER NOT NULL DEFAULT 0'],
      ['errors', 'INTEGER NOT NULL DEFAULT 0'],
      ['crashes', 'INTEGER NOT NULL DEFAULT 0'],
      ['disconnects', 'INTEGER NOT NULL DEFAULT 0'],
      ['revenue_cents', 'INTEGER NOT NULL DEFAULT 0'],
      ['peak_ccu', 'INTEGER NOT NULL DEFAULT 0']
    ]
    for (const [col, def] of dailyCols) this.ensureColumn('analytics_daily', col, def)
  }

  bumpDaily(ts, deltas = {}) {
    const day = dayKey(ts)
    this.sql.exec(
      `INSERT INTO analytics_daily(day, sessions, matches, rounds, frags, plants, defuses, fps_sum, fps_count, registrations, activations, errors, crashes, disconnects, revenue_cents, peak_ccu)
       VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(day) DO UPDATE SET
         sessions = sessions + excluded.sessions,
         matches = matches + excluded.matches,
         rounds = rounds + excluded.rounds,
         frags = frags + excluded.frags,
         plants = plants + excluded.plants,
         defuses = defuses + excluded.defuses,
         fps_sum = fps_sum + excluded.fps_sum,
         fps_count = fps_count + excluded.fps_count,
         registrations = registrations + excluded.registrations,
         activations = activations + excluded.activations,
         errors = errors + excluded.errors,
         crashes = crashes + excluded.crashes,
         disconnects = disconnects + excluded.disconnects,
         revenue_cents = revenue_cents + excluded.revenue_cents,
         peak_ccu = MAX(peak_ccu, excluded.peak_ccu)`,
      day,
      deltas.sessions || 0,
      deltas.matches || 0,
      deltas.rounds || 0,
      deltas.frags || 0,
      deltas.plants || 0,
      deltas.defuses || 0,
      deltas.fpsSum || 0,
      deltas.fpsCount || 0,
      deltas.registrations || 0,
      deltas.activations || 0,
      deltas.errors || 0,
      deltas.crashes || 0,
      deltas.disconnects || 0,
      deltas.revenueCents || 0,
      deltas.peakCcu || 0
    )
  }

  upsertPlayerMeta(playerKey, patch = {}, now = Date.now()) {
    if (!playerKey) return
    const existing = this.sql
      .exec('SELECT * FROM analytics_player_meta WHERE player_key = ?', playerKey)
      .toArray()[0]
    const ua = str(patch.userAgent, 180)
    const asnOrg = str(patch.asnOrg, 72)
    const cfBotScore = num(patch.cfBotScore, 0, 99, 0)
    const cfVerifiedBot = patch.cfVerifiedBot ? 1 : 0
    const botWebdriver = patch.webdriver ? 1 : 0
    const botHeadless = patch.headless ? 1 : 0
    const botNoLangs = patch.noLanguages ? 1 : 0
    const humanInput = patch.humanInput ? 1 : 0
    const botChecked = patch.botChecked ? 1 : 0
    if (!existing) {
      this.sql.exec(
        `INSERT INTO analytics_player_meta(
           player_key, first_seen_at, first_login_at, first_played_at, first_completed_match_at,
           last_login_at, last_played_at, country, region, timezone, language,
           device, os, browser, game_version, account_status, tier_status, invited_by,
           tutorial_status, tutorial_ms, currency_earned, currency_spent, currency_balance,
           device_id, device_fp, user_agent, asn_org, cf_bot_score, cf_verified_bot,
           bot_webdriver, bot_headless, bot_no_langs, human_input, bot_checked
         ) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        playerKey,
        patch.firstSeenAt || now,
        patch.firstLoginAt || 0,
        patch.firstPlayedAt || 0,
        patch.firstCompletedAt || 0,
        patch.lastLoginAt || 0,
        patch.lastPlayedAt || 0,
        str(patch.country, 8).toUpperCase(),
        str(patch.region, 48),
        str(patch.timezone, 48),
        str(patch.language, 16),
        ['mobile', 'tablet', 'desktop'].includes(patch.device) ? patch.device : 'desktop',
        str(patch.os, 32),
        str(patch.browser, 32),
        str(patch.gameVersion, 24) || GAME_VERSION,
        str(patch.accountStatus, 24) || 'active',
        str(patch.tierStatus, 24) || 'free',
        str(patch.invitedBy, 64),
        str(patch.tutorialStatus, 24) || 'none',
        num(patch.tutorialMs, 0, 3600000, 0),
        num(patch.currencyEarnedDelta, 0, 1e9, 0),
        num(patch.currencySpentDelta, 0, 1e9, 0),
        Math.max(0, num(patch.currencyEarnedDelta, 0, 1e9, 0) - num(patch.currencySpentDelta, 0, 1e9, 0)),
        str(patch.deviceId, 64),
        str(patch.deviceFp, 64),
        ua,
        asnOrg,
        cfBotScore,
        cfVerifiedBot,
        botWebdriver,
        botHeadless,
        botNoLangs,
        humanInput,
        botChecked
      )
      return
    }
    const earned = (existing.currency_earned || 0) + num(patch.currencyEarnedDelta, 0, 1e9, 0)
    const spent = (existing.currency_spent || 0) + num(patch.currencySpentDelta, 0, 1e9, 0)
    this.sql.exec(
      `UPDATE analytics_player_meta SET
         first_login_at = CASE WHEN first_login_at = 0 AND ? > 0 THEN ? ELSE first_login_at END,
         first_played_at = CASE WHEN first_played_at = 0 AND ? > 0 THEN ? ELSE first_played_at END,
         first_completed_match_at = CASE WHEN first_completed_match_at = 0 AND ? > 0 THEN ? ELSE first_completed_match_at END,
         last_login_at = CASE WHEN ? > last_login_at THEN ? ELSE last_login_at END,
         last_played_at = CASE WHEN ? > last_played_at THEN ? ELSE last_played_at END,
         country = COALESCE(NULLIF(?, ''), country),
         region = COALESCE(NULLIF(?, ''), region),
         timezone = COALESCE(NULLIF(?, ''), timezone),
         language = COALESCE(NULLIF(?, ''), language),
         device = COALESCE(NULLIF(?, ''), device),
         os = COALESCE(NULLIF(?, ''), os),
         browser = COALESCE(NULLIF(?, ''), browser),
         game_version = COALESCE(NULLIF(?, ''), game_version),
         account_status = COALESCE(NULLIF(?, ''), account_status),
         tier_status = COALESCE(NULLIF(?, ''), tier_status),
         invited_by = CASE WHEN invited_by = '' AND ? != '' THEN ? ELSE invited_by END,
         tutorial_status = COALESCE(NULLIF(?, ''), tutorial_status),
         tutorial_ms = CASE WHEN ? > 0 THEN ? ELSE tutorial_ms END,
         currency_earned = ?,
         currency_spent = ?,
         currency_balance = ?,
         device_id = COALESCE(NULLIF(?, ''), device_id),
         device_fp = COALESCE(NULLIF(?, ''), device_fp),
         user_agent = COALESCE(NULLIF(?, ''), user_agent),
         asn_org = COALESCE(NULLIF(?, ''), asn_org),
         cf_bot_score = CASE WHEN ? > 0 AND (cf_bot_score = 0 OR ? < cf_bot_score) THEN ? ELSE cf_bot_score END,
         cf_verified_bot = MAX(cf_verified_bot, ?),
         bot_webdriver = MAX(bot_webdriver, ?),
         bot_headless = MAX(bot_headless, ?),
         bot_no_langs = MAX(bot_no_langs, ?),
         human_input = MAX(human_input, ?),
         bot_checked = MAX(bot_checked, ?)
       WHERE player_key = ?`,
      patch.firstLoginAt || 0,
      patch.firstLoginAt || 0,
      patch.firstPlayedAt || 0,
      patch.firstPlayedAt || 0,
      patch.firstCompletedAt || 0,
      patch.firstCompletedAt || 0,
      patch.lastLoginAt || 0,
      patch.lastLoginAt || 0,
      patch.lastPlayedAt || 0,
      patch.lastPlayedAt || 0,
      str(patch.country, 8).toUpperCase(),
      str(patch.region, 48),
      str(patch.timezone, 48),
      str(patch.language, 16),
      patch.device && ['mobile', 'tablet', 'desktop'].includes(patch.device) ? patch.device : '',
      str(patch.os, 32),
      str(patch.browser, 32),
      str(patch.gameVersion, 24),
      str(patch.accountStatus, 24),
      str(patch.tierStatus, 24),
      str(patch.invitedBy, 64),
      str(patch.invitedBy, 64),
      str(patch.tutorialStatus, 24),
      num(patch.tutorialMs, 0, 3600000, 0),
      num(patch.tutorialMs, 0, 3600000, 0),
      earned,
      spent,
      Math.max(0, earned - spent),
      str(patch.deviceId, 64),
      str(patch.deviceFp, 64),
      ua,
      asnOrg,
      cfBotScore,
      cfBotScore,
      cfBotScore,
      cfVerifiedBot,
      botWebdriver,
      botHeadless,
      botNoLangs,
      humanInput,
      botChecked,
      playerKey
    )
  }

  maybePrune() {
    this.insertCounter++
    if (this.insertCounter % 200 !== 0) return
    const row = this.sql.exec('SELECT COUNT(*) AS n FROM analytics_events').toArray()[0]
    const n = row?.n || 0
    if (n > PRUNE_THRESHOLD) {
      const drop = n - MAX_EVENTS_STORED
      this.sql.exec(
        'DELETE FROM analytics_events WHERE id IN (SELECT id FROM analytics_events ORDER BY id ASC LIMIT ?)',
        drop
      )
    }
    const cRow = this.sql.exec('SELECT COUNT(*) AS n FROM analytics_concurrency').toArray()[0]
    if ((cRow?.n || 0) > 12000) {
      this.sql.exec(
        'DELETE FROM analytics_concurrency WHERE id IN (SELECT id FROM analytics_concurrency ORDER BY id ASC LIMIT 2000)'
      )
    }
  }

  ingestBatch(payload = {}, geo = {}, now = Date.now()) {
    const sessionId = str(payload.sessionId, 48)
    if (!sessionId) return { ok: false, accepted: 0 }
    const playerKey = str(payload.playerKey, 64)
    const playerName = str(payload.playerName, 32)
    const deviceId = str(payload.deviceId, 64)
    const deviceFp = str(geo.deviceFp || payload.deviceFp || '', 64)
    const entryMode = payload.entryMode === 'city' ? 'city' : 'arena'
    const referrer = str(payload.referrer, 96)
    const device = ['mobile', 'tablet', 'desktop'].includes(payload.device) ? payload.device : 'desktop'
    const browser = str(payload.browser, 32)
    const os = str(payload.os, 32)
    const screen = str(payload.screen, 32)
    const country = str(geo.country || payload.country || '', 8).toUpperCase()
    const region = str(geo.region || geo.colo || payload.region || '', 48)
    const timezone = str(payload.timezone || '', 48)
    const language = str(payload.language || '', 16)
    const gameVersion = str(payload.gameVersion || GAME_VERSION, 24) || GAME_VERSION
    const invitedBy = str(payload.invitedBy || '', 64)
    const quality = ['low', 'medium', 'high'].includes(payload.quality) ? payload.quality : ''
    const userAgent = str(geo.userAgent || payload.userAgent || '', 180)
    const asnOrg = str(geo.asnOrg || payload.asnOrg || '', 72)
    const cfBotScore = num(geo.cfBotScore ?? payload.cfBotScore, 0, 99, 0)
    const cfVerifiedBot = geo.cfVerifiedBot || payload.cfVerifiedBot ? 1 : 0
    const bs = payload.botSignals && typeof payload.botSignals === 'object' ? payload.botSignals : null
    const botChecked = bs ? 1 : 0
    const botWebdriver = bs?.webdriver ? 1 : 0
    const botHeadless = bs?.headless ? 1 : 0
    const botNoLangs = bs?.noLanguages ? 1 : 0
    const humanInput = bs?.humanInput ? 1 : 0

    const existing = this.sql
      .exec('SELECT * FROM analytics_sessions WHERE session_id = ?', sessionId)
      .toArray()[0]
    const isNewSession = !existing

    let reachedHome = existing?.reached_home || 0
    let reachedQueueOrRoom = existing?.reached_queue_or_room || 0
    let reachedMatchStart = existing?.reached_match_start || 0
    let reachedRoundDone = existing?.reached_round_done || 0
    let reachedMatchDone = existing?.reached_match_done || 0
    let roundsPlayed = existing?.rounds_played || 0
    let matchesPlayed = existing?.matches_played || 0
    let fpsSum = (existing?.avg_fps || 0) * (existing?.fps_samples || 0)
    let fpsSamples = existing?.fps_samples || 0
    let minFps = existing?.min_fps || 0
    let lastMap = existing?.last_map || ''
    let lastMode = existing?.last_mode || ''
    let curQuality = quality || existing?.quality || ''
    let gameplaySec = existing?.gameplay_sec || 0
    let queueSec = existing?.queue_sec || 0
    let menuSec = existing?.menu_sec || 0
    let inactiveSec = existing?.inactive_sec || 0
    let endReason = existing?.end_reason || ''
    let loadMs = existing?.load_ms || 0
    let ttiMs = existing?.tti_ms || 0
    let latSum = (existing?.avg_latency_ms || 0) * (existing?.latency_samples || 0)
    let latSamples = existing?.latency_samples || 0
    let maxLat = existing?.max_latency_ms || 0
    let jitterMs = existing?.jitter_ms || 0
    let fpsDrops = existing?.fps_drops || 0
    let memoryMb = existing?.memory_mb || 0
    let jsErrors = existing?.js_errors || 0
    let crashes = existing?.crashes || 0
    let disconnects = existing?.disconnects || 0
    let reconnects = existing?.reconnects || 0
    const pagesMap = parseJson(existing?.pages_json, {})

    const rawEvents = Array.isArray(payload.events) ? payload.events.slice(0, 48) : []
    let accepted = 0
    let dailyRounds = 0,
      dailyMatches = 0,
      dailyFrags = 0,
      dailyPlants = 0,
      dailyDefuses = 0,
      dailyFpsSum = 0,
      dailyFpsCount = 0,
      dailyRegs = 0,
      dailyErrors = 0,
      dailyCrashes = 0,
      dailyDisconnects = 0

    let firstLoginAt = 0,
      firstPlayedAt = 0,
      firstCompletedAt = 0,
      lastLoginAt = 0,
      lastPlayedAt = 0,
      tutorialStatus = '',
      tutorialMs = 0,
      currencyEarnedDelta = 0,
      currencySpentDelta = 0

    for (const raw of rawEvents) {
      if (!raw || typeof raw !== 'object') continue
      const ev = str(raw.event, 36)
      if (!ALLOWED_EVENTS.has(ev)) continue
      const at =
        Number.isFinite(raw.at) && Math.abs(now - raw.at) < 24 * 3600 * 1000 ? Math.round(raw.at) : now
      const map = str(raw.map, 24)
      const mode = str(raw.mode, 24)
      const value = num(raw.value, -1e6, 1e6, 0)
      const metaObj = raw.meta && typeof raw.meta === 'object' && !Array.isArray(raw.meta) ? raw.meta : {}
      const metaStr = safeMeta(metaObj)

      if (map) lastMap = map
      if (mode) lastMode = mode
      if (metaObj.quality && ['low', 'medium', 'high'].includes(metaObj.quality)) curQuality = metaObj.quality

      if (ev === 'arena_enter' || ev === 'profile_ready') reachedHome = 1
      if (ev === 'queue_start' || ev === 'room_create' || ev === 'room_join') {
        reachedHome = 1
        reachedQueueOrRoom = 1
      }
      if (ev === 'match_start') {
        reachedHome = 1
        reachedQueueOrRoom = 1
        reachedMatchStart = 1
        firstPlayedAt = firstPlayedAt || at
        lastPlayedAt = Math.max(lastPlayedAt, at)
      }
      if (ev === 'round_complete') {
        reachedHome = 1
        reachedQueueOrRoom = 1
        reachedMatchStart = 1
        reachedRoundDone = 1
        roundsPlayed++
        dailyRounds++
        lastPlayedAt = Math.max(lastPlayedAt, at)
      }
      if (ev === 'match_complete') {
        reachedHome = 1
        reachedQueueOrRoom = 1
        reachedMatchStart = 1
        reachedRoundDone = 1
        reachedMatchDone = 1
        matchesPlayed++
        firstCompletedAt = firstCompletedAt || at
        lastPlayedAt = Math.max(lastPlayedAt, at)
        if (mode === 'practice' || mode === 'rivals') {
          dailyMatches++
          const frags = num(metaObj.frags, 0, 100, 0)
          const deaths = num(metaObj.deaths, 0, 100, 0)
          const plants = num(metaObj.plants, 0, 20, 0)
          const defuses = num(metaObj.defuses, 0, 20, 0)
          dailyFrags += frags
          const mId = `loc_${at.toString(36)}_${sessionId.slice(0, 6)}`
          this.sql.exec(
            `INSERT INTO analytics_matches(
               at, room_code, map, mode, source, score, winner, rounds, duration_sec,
               humans, bots, plants, defuses, detonations, total_frags, players_json,
               match_id, created_at, started_at, ended_at, game_version, server_region,
               termination_reason, comeback, lead_changes
             ) VALUES(?, '', ?, ?, 'client', ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?, ?)`,
            at,
            map || 'drydock',
            mode,
            str(metaObj.score, 16),
            num(metaObj.winner, -1, 1, -1),
            num(metaObj.rounds, 0, 20, 0),
            num(value, 0, 3600, 0),
            num(metaObj.bots, 0, 10, 0),
            plants,
            defuses,
            num(metaObj.detonations, 0, 20, 0),
            frags,
            JSON.stringify([
              {
                key: playerKey.slice(0, 8),
                fullKey: playerKey,
                name: playerName || 'Guest',
                frags,
                deaths,
                won: !!metaObj.won,
                isBot: false
              }
            ]),
            mId,
            at - num(value, 0, 3600, 0) * 1000,
            at - num(value, 0, 3600, 0) * 1000,
            at,
            gameVersion,
            region || country || 'local',
            metaObj.comeback ? 1 : 0,
            num(metaObj.leadChanges, 0, 20, 0)
          )
        }
      }

      if (ev === 'registration_completed') dailyRegs++
      if (ev === 'login' || ev === 'registration_completed') {
        firstLoginAt = firstLoginAt || at
        lastLoginAt = Math.max(lastLoginAt, at)
      }
      if (ev === 'tutorial_started') tutorialStatus = 'started'
      if (ev === 'tutorial_completed') {
        tutorialStatus = 'completed'
        tutorialMs = Math.max(tutorialMs, Math.round(value * 1000))
      }
      if (ev === 'tutorial_skipped') tutorialStatus = 'skipped'
      if (ev === 'tutorial_abandoned') tutorialStatus = 'abandoned'
      if (ev === 'currency_earned') currencyEarnedDelta += num(value, 0, 1e7, 0)
      if (ev === 'currency_spent') currencySpentDelta += num(value, 0, 1e7, 0)

      if (ev === 'bomb_plant') dailyPlants++
      if (ev === 'bomb_defuse') dailyDefuses++
      if (ev === 'fps_sample' && value > 0 && value <= 360) {
        fpsSum += value
        fpsSamples++
        dailyFpsSum += value
        dailyFpsCount++
        const sampleMin = num(metaObj.minFps, 1, 360, value)
        minFps = minFps > 0 ? Math.min(minFps, sampleMin) : sampleMin
      }
      if (ev === 'fps_drop') fpsDrops++
      if (ev === 'perf_load') {
        if (value > 0 && value < 60000) loadMs = Math.round(value)
        if (num(metaObj.ttiMs, 0, 60000, 0) > 0) ttiMs = Math.round(metaObj.ttiMs)
      }
      if (ev === 'memory_sample' && value > 0 && value < 32768) memoryMb = Math.round(value)
      if (ev === 'net_latency' && value > 0 && value < 5000) {
        latSum += value
        latSamples++
        maxLat = Math.max(maxLat, value)
        if (num(metaObj.jitter, 0, 5000, 0) > 0) jitterMs = round1(metaObj.jitter)
      }
      if (ev === 'js_exception' || ev === 'client_error') {
        jsErrors++
        dailyErrors++
      }
      if (ev === 'game_crash') {
        crashes++
        dailyCrashes++
      }
      if (ev === 'ws_disconnect') {
        disconnects++
        dailyDisconnects++
      }
      if (ev === 'ws_reconnect') reconnects++
      if (ev === 'heartbeat' || ev === 'session_end') {
        gameplaySec = Math.max(gameplaySec, num(metaObj.gameplaySec, 0, 86400, gameplaySec))
        queueSec = Math.max(queueSec, num(metaObj.queueSec, 0, 86400, queueSec))
        menuSec = Math.max(menuSec, num(metaObj.menuSec, 0, 86400, menuSec))
        inactiveSec = Math.max(inactiveSec, num(metaObj.inactiveSec, 0, 86400, inactiveSec))
        if (ev === 'session_end' && metaObj.reason) endReason = str(metaObj.reason, 24)
      }
      if (ev === 'page_exit' && metaObj.page && value > 0 && value < 86400) {
        const pg = str(metaObj.page, 32)
        pagesMap[pg] = Math.round((pagesMap[pg] || 0) + value)
      }
      if (ev === 'player_reported') {
        this.sql.exec(
          `INSERT INTO analytics_reports(at, reporter_key, target_key, category, status, match_id, details)
           VALUES(?, ?, ?, ?, 'open', ?, ?)`,
          at,
          playerKey,
          str(metaObj.targetKey, 64),
          str(metaObj.category, 32) || 'other',
          str(metaObj.matchId, 32),
          str(metaObj.details, 160)
        )
      }

      this.sql.exec(
        `INSERT INTO analytics_events(at, session_id, player_key, player_name, event, source, map, mode, value, meta, game_version, region, country, device_id, device_fp)
         VALUES(?, ?, ?, ?, ?, 'client', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        at,
        sessionId,
        playerKey,
        playerName,
        ev,
        map,
        mode,
        value,
        metaStr,
        gameVersion,
        region,
        country,
        deviceId,
        deviceFp
      )
      accepted++
    }

    const startedAt = existing?.started_at || now
    const durationSec = Math.max(existing?.duration_sec || 0, Math.min(86400, Math.round((now - startedAt) / 1000)))
    const avgFps = fpsSamples > 0 ? round1(fpsSum / fpsSamples) : existing?.avg_fps || 0
    const avgLat = latSamples > 0 ? round1(latSum / latSamples) : existing?.avg_latency_ms || 0

    this.sql.exec(
      `INSERT INTO analytics_sessions(
         session_id, player_key, player_name, started_at, last_seen_at, duration_sec,
         entry_mode, referrer, device, browser, os, screen, country,
         reached_home, reached_queue_or_room, reached_match_start, reached_round_done, reached_match_done,
         rounds_played, matches_played, avg_fps, min_fps, fps_samples, quality, last_map, last_mode,
         region, timezone, language, game_version, gameplay_sec, queue_sec, menu_sec, inactive_sec,
         end_reason, load_ms, tti_ms, avg_latency_ms, max_latency_ms, jitter_ms, latency_samples,
         fps_drops, memory_mb, js_errors, crashes, disconnects, reconnects, pages_json, invited_by,
         device_id, device_fp, user_agent, asn_org, cf_bot_score, cf_verified_bot,
         bot_webdriver, bot_headless, bot_no_langs, human_input, bot_checked
       ) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(session_id) DO UPDATE SET
         player_key = CASE WHEN excluded.player_key != '' THEN excluded.player_key ELSE player_key END,
         player_name = CASE WHEN excluded.player_name != '' THEN excluded.player_name ELSE player_name END,
         last_seen_at = excluded.last_seen_at,
         duration_sec = excluded.duration_sec,
         country = CASE WHEN excluded.country != '' THEN excluded.country ELSE country END,
         region = CASE WHEN excluded.region != '' THEN excluded.region ELSE region END,
         timezone = CASE WHEN excluded.timezone != '' THEN excluded.timezone ELSE timezone END,
         language = CASE WHEN excluded.language != '' THEN excluded.language ELSE language END,
         game_version = CASE WHEN excluded.game_version != '' THEN excluded.game_version ELSE game_version END,
         reached_home = MAX(reached_home, excluded.reached_home),
         reached_queue_or_room = MAX(reached_queue_or_room, excluded.reached_queue_or_room),
         reached_match_start = MAX(reached_match_start, excluded.reached_match_start),
         reached_round_done = MAX(reached_round_done, excluded.reached_round_done),
         reached_match_done = MAX(reached_match_done, excluded.reached_match_done),
         rounds_played = excluded.rounds_played,
         matches_played = excluded.matches_played,
         avg_fps = excluded.avg_fps,
         min_fps = excluded.min_fps,
         fps_samples = excluded.fps_samples,
         quality = CASE WHEN excluded.quality != '' THEN excluded.quality ELSE quality END,
         last_map = CASE WHEN excluded.last_map != '' THEN excluded.last_map ELSE last_map END,
         last_mode = CASE WHEN excluded.last_mode != '' THEN excluded.last_mode ELSE last_mode END,
         gameplay_sec = excluded.gameplay_sec,
         queue_sec = excluded.queue_sec,
         menu_sec = excluded.menu_sec,
         inactive_sec = excluded.inactive_sec,
         end_reason = CASE WHEN excluded.end_reason != '' THEN excluded.end_reason ELSE end_reason END,
         load_ms = CASE WHEN excluded.load_ms > 0 THEN excluded.load_ms ELSE load_ms END,
         tti_ms = CASE WHEN excluded.tti_ms > 0 THEN excluded.tti_ms ELSE tti_ms END,
         avg_latency_ms = excluded.avg_latency_ms,
         max_latency_ms = excluded.max_latency_ms,
         jitter_ms = excluded.jitter_ms,
         latency_samples = excluded.latency_samples,
         fps_drops = excluded.fps_drops,
         memory_mb = CASE WHEN excluded.memory_mb > 0 THEN excluded.memory_mb ELSE memory_mb END,
         js_errors = excluded.js_errors,
         crashes = excluded.crashes,
         disconnects = excluded.disconnects,
         reconnects = excluded.reconnects,
         pages_json = excluded.pages_json,
         invited_by = CASE WHEN excluded.invited_by != '' THEN excluded.invited_by ELSE invited_by END,
         device_id = CASE WHEN excluded.device_id != '' THEN excluded.device_id ELSE device_id END,
         device_fp = CASE WHEN excluded.device_fp != '' THEN excluded.device_fp ELSE device_fp END,
         user_agent = CASE WHEN excluded.user_agent != '' THEN excluded.user_agent ELSE user_agent END,
         asn_org = CASE WHEN excluded.asn_org != '' THEN excluded.asn_org ELSE asn_org END,
         cf_bot_score = CASE WHEN excluded.cf_bot_score > 0 AND (cf_bot_score = 0 OR excluded.cf_bot_score < cf_bot_score) THEN excluded.cf_bot_score ELSE cf_bot_score END,
         cf_verified_bot = MAX(cf_verified_bot, excluded.cf_verified_bot),
         bot_webdriver = MAX(bot_webdriver, excluded.bot_webdriver),
         bot_headless = MAX(bot_headless, excluded.bot_headless),
         bot_no_langs = MAX(bot_no_langs, excluded.bot_no_langs),
         human_input = MAX(human_input, excluded.human_input),
         bot_checked = MAX(bot_checked, excluded.bot_checked)`,
      sessionId,
      playerKey,
      playerName,
      startedAt,
      now,
      durationSec,
      entryMode,
      referrer,
      device,
      browser,
      os,
      screen,
      country,
      reachedHome,
      reachedQueueOrRoom,
      reachedMatchStart,
      reachedRoundDone,
      reachedMatchDone,
      roundsPlayed,
      matchesPlayed,
      avgFps,
      minFps,
      fpsSamples,
      curQuality,
      lastMap,
      lastMode,
      region,
      timezone,
      language,
      gameVersion,
      gameplaySec,
      queueSec,
      menuSec,
      inactiveSec,
      endReason,
      loadMs,
      ttiMs,
      avgLat,
      maxLat,
      jitterMs,
      latSamples,
      fpsDrops,
      memoryMb,
      jsErrors,
      crashes,
      disconnects,
      reconnects,
      JSON.stringify(pagesMap),
      invitedBy,
      deviceId,
      deviceFp,
      userAgent,
      asnOrg,
      cfBotScore,
      cfVerifiedBot,
      botWebdriver,
      botHeadless,
      botNoLangs,
      humanInput,
      botChecked
    )

    if (playerKey) {
      this.upsertPlayerMeta(
        playerKey,
        {
          firstSeenAt: startedAt,
          firstLoginAt,
          firstPlayedAt,
          firstCompletedAt,
          lastLoginAt,
          lastPlayedAt,
          country,
          region,
          timezone,
          language,
          device,
          os,
          browser,
          gameVersion,
          invitedBy,
          tutorialStatus,
          tutorialMs,
          currencyEarnedDelta,
          currencySpentDelta,
          deviceId,
          deviceFp,
          userAgent,
          asnOrg,
          cfBotScore,
          cfVerifiedBot,
          webdriver: Boolean(botWebdriver),
          headless: Boolean(botHeadless),
          noLanguages: Boolean(botNoLangs),
          humanInput: Boolean(humanInput),
          botChecked: Boolean(botChecked)
        },
        now
      )
    }

    if (
      isNewSession ||
      dailyRounds ||
      dailyMatches ||
      dailyFrags ||
      dailyPlants ||
      dailyDefuses ||
      dailyFpsCount ||
      dailyRegs ||
      dailyErrors ||
      dailyCrashes ||
      dailyDisconnects
    ) {
      this.bumpDaily(now, {
        sessions: isNewSession ? 1 : 0,
        rounds: dailyRounds,
        matches: dailyMatches,
        frags: dailyFrags,
        plants: dailyPlants,
        defuses: dailyDefuses,
        fpsSum: dailyFpsSum,
        fpsCount: dailyFpsCount,
        registrations: dailyRegs,
        errors: dailyErrors,
        crashes: dailyCrashes,
        disconnects: dailyDisconnects
      })
    }

    this.maybePrune()
    return { ok: true, accepted }
  }

  recordServerEvent(event, data = {}, now = Date.now()) {
    if (!ALLOWED_EVENTS.has(event)) return false
    const playerKey = str(data.playerKey, 64)
    const country = str(data.country, 8).toUpperCase()
    const region = str(data.region, 48)
    const deviceId = str(data.deviceId, 64)
    const deviceFp = str(data.deviceFp, 64)
    this.sql.exec(
      `INSERT INTO analytics_events(at, session_id, player_key, player_name, event, source, map, mode, value, meta, game_version, region, country, device_id, device_fp)
       VALUES(?, ?, ?, ?, ?, 'server', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      now,
      str(data.sessionId, 48),
      playerKey,
      str(data.playerName, 32),
      event,
      str(data.map, 24),
      str(data.mode, 24),
      num(data.value, -1e6, 1e6, 0),
      safeMeta(data.meta),
      str(data.gameVersion, 24) || GAME_VERSION,
      region,
      country,
      deviceId,
      deviceFp
    )
    if (playerKey) {
      const patch = {
        country,
        region,
        deviceId,
        deviceFp,
        userAgent: data.userAgent,
        asnOrg: data.asnOrg,
        cfBotScore: data.cfBotScore,
        cfVerifiedBot: data.cfVerifiedBot
      }
      if (event === 'login' || event === 'registration_completed') {
        patch.firstLoginAt = now
        patch.lastLoginAt = now
      }
      if (event === 'registration_completed') this.bumpDaily(now, { registrations: 1 })
      this.upsertPlayerMeta(playerKey, patch, now)
    }
    this.maybePrune()
    return true
  }

  recordConcurrencySnapshot(presence, now = Date.now()) {
    if (!presence || now - this.lastConcurrencyAt < 45000) return false
    this.lastConcurrencyAt = now
    const onlineList = presence.onlineList || []
    const liveMatches = presence.liveMatches || []
    const online = presence.activeUsers ?? onlineList.length
    const playing = presence.activePlayers ?? onlineList.filter((u) => u.status === 'in-match').length
    const compQ = presence.inQueue?.competitive || 0
    const friendQ = presence.inQueue?.friendly || 0
    const spectating = onlineList.filter((u) => u.status === 'spectating').length
    const tutorials = onlineList.filter((u) => u.status === 'tutorial').length
    const afk = onlineList.filter((u) => u.status === 'afk').length
    const menus = Math.max(0, online - playing - compQ - friendQ - spectating - tutorials - afk)
    const privateLobbies = liveMatches.filter((m) => m.mode === 'friendly' && !m.publicMatch && m.state === 'Lobby').length
    const activeMatches = presence.activeMatches ?? liveMatches.filter((m) => m.state === 'Running').length

    const byRank = {}
    const byMode = {}
    for (const u of onlineList) {
      const rk = u.rank?.id || rankForRp(u.rp ?? 1000).id
      byRank[rk] = (byRank[rk] || 0) + 1
      const md = u.mode || 'menu'
      byMode[md] = (byMode[md] || 0) + 1
    }

    this.sql.exec(
      `INSERT INTO analytics_concurrency(
         at, online, playing, matchmaking, spectating, menus, private_lobbies, tutorials, afk,
         active_matches, comp_queue, friendly_queue, by_country_json, by_rank_json, by_mode_json
       ) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '{}', ?, ?)`,
      now,
      online,
      playing,
      compQ + friendQ,
      spectating,
      menus,
      privateLobbies,
      tutorials,
      afk,
      activeMatches,
      compQ,
      friendQ,
      JSON.stringify(byRank),
      JSON.stringify(byMode)
    )
    if (online > 0) this.bumpDaily(now, { peakCcu: online })
    return true
  }

  recordApiMetric(info = {}, now = Date.now()) {
    const hk = hourKey(now)
    const ms = num(info.ms, 0, 60000, 0)
    const isErr = info.error ? 1 : 0
    const dbQueries = num(info.dbQueries, 0, 1000, 0)
    const dbMs = num(info.dbMs, 0, 60000, 0)
    const dbSlow = dbMs >= 50 ? 1 : 0
    this.sql.exec(
      `INSERT INTO analytics_api_metrics(
         hour_key, api_requests, api_errors, api_ms_sum, api_ms_max,
         db_queries, db_ms_sum, db_slow_queries, db_errors,
         match_create_failures, match_settle_failures, rating_failures, job_failures, job_ms_sum, job_count
       ) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(hour_key) DO UPDATE SET
         api_requests = api_requests + excluded.api_requests,
         api_errors = api_errors + excluded.api_errors,
         api_ms_sum = api_ms_sum + excluded.api_ms_sum,
         api_ms_max = MAX(api_ms_max, excluded.api_ms_max),
         db_queries = db_queries + excluded.db_queries,
         db_ms_sum = db_ms_sum + excluded.db_ms_sum,
         db_slow_queries = db_slow_queries + excluded.db_slow_queries,
         db_errors = db_errors + excluded.db_errors,
         match_create_failures = match_create_failures + excluded.match_create_failures,
         match_settle_failures = match_settle_failures + excluded.match_settle_failures,
         rating_failures = rating_failures + excluded.rating_failures,
         job_failures = job_failures + excluded.job_failures,
         job_ms_sum = job_ms_sum + excluded.job_ms_sum,
         job_count = job_count + excluded.job_count`,
      hk,
      info.api ? 1 : 0,
      isErr,
      ms,
      ms,
      dbQueries,
      dbMs,
      dbSlow,
      info.dbError ? 1 : 0,
      info.matchCreateFailure ? 1 : 0,
      info.matchSettleFailure ? 1 : 0,
      info.ratingFailure ? 1 : 0,
      info.jobFailure ? 1 : 0,
      num(info.jobMs, 0, 60000, 0),
      info.jobCount ? 1 : 0
    )
    return true
  }

  recordBillingEvent(data = {}, now = Date.now()) {
    const kind = str(data.kind || data.txType || 'purchase', 24)
    const playerKey = str(data.playerKey, 64)
    const grossCents = num(data.grossCents, 0, 1e8, 0)
    const netCents = num(data.netCents ?? grossCents, 0, 1e8, 0)
    const status = str(data.status || 'succeeded', 24)
    const country = str(data.country, 8).toUpperCase()
    const rankId = str(data.rankId, 24)

    if (kind === 'subscription_start' || kind === 'subscription_update') {
      const planId = str(data.planId || 'pro_monthly', 32)
      const planName = str(data.planName || 'Nightshift Pro', 48)
      const subStatus = str(data.subStatus || 'active', 24)
      const existing = this.sql
        .exec('SELECT * FROM analytics_subscriptions WHERE player_key = ? ORDER BY id DESC LIMIT 1', playerKey)
        .toArray()[0]
      if (!existing || kind === 'subscription_start') {
        this.sql.exec(
          `INSERT INTO analytics_subscriptions(
             player_key, plan_id, plan_name, status, price_cents, started_at, renewed_at, expires_at, cancelled_at, cancel_reason, renewals_count, failed_renewals
           ) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          playerKey,
          planId,
          planName,
          subStatus,
          grossCents,
          now,
          now,
          now + 30 * 86400 * 1000,
          subStatus === 'cancelled' ? now : 0,
          str(data.cancelReason, 64),
          num(data.renewalsCount, 0, 500, 0),
          num(data.failedRenewals, 0, 50, 0)
        )
      } else {
        this.sql.exec(
          `UPDATE analytics_subscriptions SET
             status = ?, renewed_at = ?, cancelled_at = ?, cancel_reason = COALESCE(NULLIF(?, ''), cancel_reason),
             renewals_count = renewals_count + ?, failed_renewals = failed_renewals + ?
           WHERE id = ?`,
          subStatus,
          subStatus === 'active' ? now : existing.renewed_at,
          subStatus === 'cancelled' ? now : existing.cancelled_at,
          str(data.cancelReason, 64),
          data.renewed ? 1 : 0,
          data.failedRenewal ? 1 : 0,
          existing.id
        )
      }
      if (playerKey) {
        this.upsertPlayerMeta(
          playerKey,
          { tierStatus: subStatus === 'active' ? 'premium' : 'former_premium' },
          now
        )
      }
    }

    if (grossCents > 0 || ['purchase', 'renewal', 'refund', 'chargeback'].includes(kind)) {
      this.sql.exec(
        `INSERT INTO analytics_transactions(
           at, player_key, tx_type, product_id, product_name, plan_id, category,
           gross_cents, net_cents, currency, discount_code, status, failure_reason, country, rank_id
         ) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        now,
        playerKey,
        kind,
        str(data.productId, 48),
        str(data.productName, 64),
        str(data.planId, 32),
        str(data.category, 32),
        grossCents,
        netCents,
        str(data.currency || 'USD', 8),
        str(data.discountCode, 32),
        status,
        str(data.failureReason, 64),
        country,
        rankId
      )
      if (status === 'succeeded' && netCents > 0) {
        this.bumpDaily(now, { revenueCents: netCents })
        if (playerKey) this.upsertPlayerMeta(playerKey, { tierStatus: 'premium' }, now)
      }
    }
    return { ok: true }
  }

  recordModerationAction(data = {}, now = Date.now()) {
    const action = str(data.action, 24)
    const targetKey = str(data.targetKey, 64)
    const reportId = num(data.reportId, 0, 1e9, 0)
    const details = str(data.details, 160)

    if (reportId > 0) {
      const nextStatus = action === 'false_positive' ? 'false_positive' : action === 'dismiss' ? 'dismissed' : 'resolved'
      this.sql.exec(
        'UPDATE analytics_reports SET status = ?, action_taken = ? WHERE id = ?',
        nextStatus,
        action || 'reviewed',
        reportId
      )
    } else if (action === 'report' && targetKey) {
      this.sql.exec(
        `INSERT INTO analytics_reports(at, reporter_key, target_key, category, status, details)
         VALUES(?, ?, ?, ?, 'open', ?)`,
        now,
        str(data.reporterKey, 64),
        targetKey,
        str(data.category, 32) || 'other',
        details
      )
    }

    if (targetKey && ['warn', 'suspend', 'ban', 'reactivate'].includes(action)) {
      const statusMap = { warn: 'warned', suspend: 'suspended', ban: 'banned', reactivate: 'active' }
      const evMap = {
        warn: 'account_warning',
        suspend: 'account_suspended',
        ban: 'account_banned',
        reactivate: 'account_reactivated'
      }
      this.upsertPlayerMeta(targetKey, { accountStatus: statusMap[action] }, now)
      if (action === 'warn') {
        this.sql.exec('UPDATE analytics_player_meta SET warnings_count = warnings_count + 1 WHERE player_key = ?', targetKey)
      }
      if (action === 'suspend') {
        this.sql.exec('UPDATE analytics_player_meta SET suspensions_count = suspensions_count + 1 WHERE player_key = ?', targetKey)
      }
      this.recordServerEvent(evMap[action], { playerKey: targetKey, meta: { details } }, now)
    }
    return { ok: true }
  }

  recordServerMatch(info = {}, now = Date.now()) {
    const code = str(info.code, 16)
    const map = str(info.map, 24) || 'drydock'
    const mode = str(info.mode, 24) || 'friendly'
    const score = Array.isArray(info.score) ? `${info.score[0] ?? 0}-${info.score[1] ?? 0}` : str(info.score, 16)
    const winner = num(info.winner, -1, 1, -1)
    const rounds = num(info.rounds, 0, 20, 0)
    const durationSec = num(info.durationSec, 0, 7200, 0)
    const players = Array.isArray(info.players) ? info.players : []
    const humans = players.filter((p) => !p.isBot).length
    const bots = players.filter((p) => p.isBot).length
    const totalFrags = players.reduce((s, p) => s + num(p.frags, 0, 200, 0), 0)
    const plants = num(info.plants, 0, 20, 0)
    const defuses = num(info.defuses, 0, 20, 0)
    const detonations = num(info.detonations, 0, 20, 0)
    const createdAt = num(info.createdAt, 0, now, now - durationSec * 1000)
    const startedAt = num(info.startedAt, 0, now, createdAt)
    const matchId = str(info.matchId, 32) || `m_${now.toString(36)}_${code || 'room'}`

    const t0Rps = players.filter((p) => p.team === 0 && !p.isBot).map((p) => p.rp || 1000)
    const t1Rps = players.filter((p) => p.team === 1 && !p.isBot).map((p) => p.rp || 1000)
    const avg0 = t0Rps.length ? average(t0Rps) : 1000
    const avg1 = t1Rps.length ? average(t1Rps) : 1000
    const ratingDiff = Math.round(Math.abs(avg0 - avg1))
    const expectedWinProb = round2(1 / (1 + Math.pow(10, (avg1 - avg0) / 400)))

    const compactPlayers = players.slice(0, 10).map((p) => ({
      key: str(p.key, 64).slice(0, 8),
      fullKey: str(p.key, 64),
      name: str(p.name, 24),
      team: num(p.team, 0, 1, 0),
      rp: num(p.rp, 0, 9999, 1000),
      rpBefore: num(p.rpBefore ?? p.rp, 0, 9999, 1000),
      rpAfter: num(p.rpAfter ?? p.rp, 0, 9999, 1000),
      delta: num(p.delta, -500, 500, 0),
      frags: num(p.frags, 0, 200, 0),
      deaths: num(p.deaths, 0, 200, 0),
      isBot: !!p.isBot,
      won: winner === p.team,
      actions: num(p.actions, 0, 100000, 0),
      disconnects: num(p.disconnects, 0, 50, 0)
    }))

    this.sql.exec(
      `INSERT INTO analytics_matches(
         at, room_code, map, mode, source, score, winner, rounds, duration_sec,
         humans, bots, plants, defuses, detonations, total_frags, players_json,
         match_id, created_at, started_at, ended_at, game_version, server_region,
         queue_wait_sec, termination_reason, total_actions, disconnects, reconnects,
         surrenders, abandons, comeback, lead_changes, spectators_peak, avg_latency_ms,
         rating_diff, expected_win_prob, suspicious_flags, tech_errors, events_json
       ) VALUES(?, ?, ?, ?, 'server', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      now,
      code,
      map,
      mode,
      score,
      winner,
      rounds,
      durationSec,
      humans,
      bots,
      plants,
      defuses,
      detonations,
      totalFrags,
      JSON.stringify(compactPlayers),
      matchId,
      createdAt,
      startedAt,
      now,
      str(info.gameVersion, 24) || GAME_VERSION,
      str(info.serverRegion, 32) || 'edge',
      num(info.queueWaitSec, 0, 1200, 0),
      str(info.terminationReason, 24) || 'completed',
      num(info.totalActions, 0, 1000000, 0),
      num(info.disconnects, 0, 100, 0),
      num(info.reconnects, 0, 100, 0),
      num(info.surrenders, 0, 10, 0),
      num(info.abandons, 0, 10, 0),
      info.comeback ? 1 : 0,
      num(info.leadChanges, 0, 20, 0),
      num(info.spectatorsPeak, 0, 1000, 0),
      num(info.avgLatencyMs, 0, 5000, 0),
      ratingDiff,
      expectedWinProb,
      num(info.suspiciousFlags, 0, 100, 0),
      num(info.techErrors, 0, 100, 0),
      JSON.stringify(Array.isArray(info.events) ? info.events.slice(-60) : [])
    )

    for (const p of compactPlayers) {
      if (p.fullKey && !p.isBot) {
        this.upsertPlayerMeta(
          p.fullKey,
          { firstPlayedAt: startedAt, firstCompletedAt: now, lastPlayedAt: now },
          now
        )
      }
    }

    this.bumpDaily(now, { matches: 1, rounds, frags: totalFrags, plants, defuses })
    this.recordServerEvent(
      'match_settled',
      {
        map,
        mode,
        value: durationSec,
        meta: { matchId, code, score, rounds, humans, bots, totalFrags, plants, defuses, ratingDiff }
      },
      now
    )
    return true
  }

  safeQuery(sql, ...params) {
    try {
      return this.sql.exec(sql, ...params).toArray()
    } catch {
      return []
    }
  }

  getOverview({ range = '7d', presence = null, now = Date.now() } = {}) {
    const validRange = ['24h', '7d', '30d', 'all'].includes(range) ? range : '7d'
    const since = rangeSince(validRange, now)

    // Load core datasets cleanly from MatchHub DO SQLite
    const sessRows = this.safeQuery(
      'SELECT * FROM analytics_sessions WHERE started_at >= ? ORDER BY started_at DESC LIMIT 4000',
      since
    )
    const allSessions = this.safeQuery('SELECT * FROM analytics_sessions ORDER BY started_at DESC LIMIT 8000')
    const evRows = this.safeQuery(
      'SELECT * FROM analytics_events WHERE at >= ? ORDER BY at DESC LIMIT 12000',
      since
    )
    const allEvents = this.safeQuery('SELECT * FROM analytics_events ORDER BY at DESC LIMIT 20000')
    const matchRows = this.safeQuery(
      'SELECT * FROM analytics_matches WHERE at >= ? ORDER BY at DESC LIMIT 1000',
      since
    )
    const profiles = this.safeQuery('SELECT * FROM profiles ORDER BY rp DESC, matches DESC, updated_at DESC LIMIT 500')
    let accounts = this.safeQuery(
      'SELECT id, username, email, player_key, email_verified, verified_at, clerk_user_id, created_at, last_login_at FROM accounts LIMIT 500'
    )
    if (!accounts.length) {
      accounts = this.safeQuery('SELECT id, username, email, player_key, created_at, last_login_at FROM accounts LIMIT 500')
    }
    const playerMeta = this.safeQuery('SELECT * FROM analytics_player_meta LIMIT 1000')
    const allHistory = this.safeQuery('SELECT * FROM history ORDER BY id DESC LIMIT 5000')
    const seasonRewards = this.safeQuery('SELECT * FROM season_rewards ORDER BY settled_at DESC LIMIT 500')
    const concurrencyRows = this.safeQuery(
      'SELECT * FROM analytics_concurrency WHERE at >= ? ORDER BY at ASC LIMIT 2000',
      since || now - 30 * 86400 * 1000
    )
    const transactions = this.safeQuery('SELECT * FROM analytics_transactions ORDER BY at DESC LIMIT 2000')
    const subscriptions = this.safeQuery('SELECT * FROM analytics_subscriptions ORDER BY started_at DESC LIMIT 1000')
    const socialRows = this.safeQuery('SELECT * FROM analytics_social WHERE at >= ? ORDER BY at DESC LIMIT 2000', since)
    const reportRows = this.safeQuery('SELECT * FROM analytics_reports ORDER BY at DESC LIMIT 200')
    const tournamentRows = this.safeQuery('SELECT * FROM analytics_tournaments ORDER BY at DESC LIMIT 500')
    const apiRows = this.safeQuery('SELECT * FROM analytics_api_metrics ORDER BY hour_key DESC LIMIT 720')

    // Deduplicate same-device guests into a single canonical guest identity across all telemetry metrics
    const resolver = buildGuestIdentityResolver({
      profiles,
      accounts,
      playerMeta,
      allSessions,
      allEvents
    })

    // Build unified player rollups for Domains 1, 2, 5, 6, 8, 11
    const rollups = buildPlayerRollups({
      profiles,
      accounts,
      playerMeta,
      allSessions,
      allHistory,
      allEvents,
      transactions,
      subscriptions,
      resolver,
      now
    })

    // Compute all 25 domains
    const globalMetrics = computeGlobalMetrics({ rollups, allSessions, allEvents, resolver, since, now })
    const realtime = computeRealtimeActivity({ presence, concurrencyRows, rollups, now })
    const playtime = computePlaytimeAnalytics({ sessRows, allSessions, rollups, allHistory, resolver, now })
    const retention = computeRetentionAnalytics({ rollups, now })
    const { churn, segments } = computeChurnAndSegments({ rollups })
    const onboarding = computeOnboardingFunnel({ sessRows, evRows, rollups, allHistory, resolver })
    const ranked = computeRankedAnalytics({ rollups, allHistory, seasonRewards, since, now })
    const matchmaking = computeMatchmakingAnalytics({ evRows, matchRows, concurrencyRows, rollups })
    const { maps, balance } = computeMapsAndBalance({ evRows, matchRows, rollups })
    const monetization = computeMonetization({ transactions, subscriptions, evRows, rollups, globalMetrics, now })
    const { featureAnalytics, progression, social, tournaments } = computeFeaturesProgressionSocialTournaments({
      evRows,
      rollups,
      profiles,
      socialRows,
      tournamentRows,
      seasonRewards,
      now
    })
    const { technical, security, versions } = computeTechnicalSecurityVersions({
      sessRows,
      evRows,
      apiRows,
      reportRows,
      matchRows,
      rollups,
      bootedAt: this.bootedAt,
      now
    })
    const alerts = computeAutomatedAlerts({
      globalMetrics,
      realtime,
      retention,
      churn,
      ranked,
      matchmaking,
      maps,
      balance,
      monetization,
      featureAnalytics,
      technical,
      security,
      versions,
      now
    })

    // Legacy / overview timeseries & FPS buckets (preserving 100% compatibility with existing tests & cards)
    const fpsBuckets = { low: 0, mid: 0, high: 0, ultra: 0 }
    const deviceCounts = {}
    const osCounts = {}
    const browserCounts = {}
    const countryCounts = {}
    const qualityCounts = {}
    const referrerCounts = {}
    const modeCounts = {}
    let fpsWeightedSum = 0,
      fpsWeightTotal = 0

    for (const s of sessRows) {
      if (s.fps_samples > 0 && s.avg_fps > 0) {
        fpsWeightedSum += s.avg_fps * s.fps_samples
        fpsWeightTotal += s.fps_samples
        if (s.avg_fps < 30) fpsBuckets.low++
        else if (s.avg_fps < 60) fpsBuckets.mid++
        else if (s.avg_fps < 110) fpsBuckets.high++
        else fpsBuckets.ultra++
      }
      deviceCounts[s.device || 'desktop'] = (deviceCounts[s.device || 'desktop'] || 0) + 1
      if (s.os) osCounts[s.os] = (osCounts[s.os] || 0) + 1
      if (s.browser) browserCounts[s.browser] = (browserCounts[s.browser] || 0) + 1
      countryCounts[s.country || 'Unknown'] = (countryCounts[s.country || 'Unknown'] || 0) + 1
      if (s.quality) qualityCounts[s.quality] = (qualityCounts[s.quality] || 0) + 1
      referrerCounts[s.referrer || 'Direct'] = (referrerCounts[s.referrer || 'Direct'] || 0) + 1
    }
    for (const e of evRows) {
      if (e.event === 'match_start' && e.mode) modeCounts[e.mode] = (modeCounts[e.mode] || 0) + 1
      if (e.event === 'city_enter') modeCounts.city = (modeCounts.city || 0) + 1
    }
    for (const m of matchRows) modeCounts[m.mode] = (modeCounts[m.mode] || 0) + 1

    const avgFps = fpsWeightTotal > 0 ? round1(fpsWeightedSum / fpsWeightTotal) : technical.client.avgFps
    const fpsBucketTotal = fpsBuckets.low + fpsBuckets.mid + fpsBuckets.high + fpsBuckets.ultra
    const lowFpsShare = pct(fpsBuckets.low, fpsBucketTotal)

    // Timeseries
    const timeseries = []
    if (validRange === '24h') {
      const buckets = new Map()
      for (let i = 23; i >= 0; i--) {
        const hk = hourKey(now - i * 3600 * 1000)
        buckets.set(hk, { label: hk.slice(11), sessions: 0, players: new Set(), matches: 0, rounds: 0, fpsSum: 0, fpsN: 0 })
      }
      for (const s of sessRows) {
        const b = buckets.get(hourKey(s.started_at))
        if (b) {
          b.sessions++
          b.players.add(resolver.canonicalForRow(s))
          if (s.avg_fps > 0) {
            b.fpsSum += s.avg_fps
            b.fpsN++
          }
        }
      }
      for (const m of matchRows) {
        const b = buckets.get(hourKey(m.at))
        if (b) {
          b.matches++
          b.rounds += m.rounds || 0
        }
      }
      for (const b of buckets.values()) {
        timeseries.push({
          label: b.label,
          sessions: b.sessions,
          players: b.players.size,
          matches: b.matches,
          rounds: b.rounds,
          avgFps: b.fpsN ? Math.round(b.fpsSum / b.fpsN) : 0
        })
      }
    } else {
      const spanDays = validRange === '7d' ? 7 : validRange === '30d' ? 30 : 30
      const dailyRows = this.safeQuery('SELECT * FROM analytics_daily ORDER BY day DESC LIMIT ?', spanDays)
      const buckets = new Map()
      for (let i = spanDays - 1; i >= 0; i--) {
        const dk = dayKey(now - i * 86400 * 1000)
        buckets.set(dk, { label: dk.slice(5), sessions: 0, players: new Set(), matches: 0, rounds: 0, fpsSum: 0, fpsN: 0 })
      }
      for (const d of dailyRows) {
        const b = buckets.get(d.day)
        if (b) {
          b.sessions += d.sessions || 0
          b.matches += d.matches || 0
          b.rounds += d.rounds || 0
          b.fpsSum += d.fps_sum || 0
          b.fpsN += d.fps_count || 0
        }
      }
      for (const s of sessRows) {
        const b = buckets.get(dayKey(s.started_at))
        if (b) b.players.add(resolver.canonicalForRow(s))
      }
      for (const b of buckets.values()) {
        timeseries.push({
          label: b.label,
          sessions: b.sessions,
          players: b.players.size || b.sessions,
          matches: b.matches,
          rounds: b.rounds,
          avgFps: b.fpsN ? Math.round(b.fpsSum / b.fpsN) : 0
        })
      }
    }

    // Directory player rows enriched with Domain 1, 6, 8, 9, 16 fields
    const onlineNames = new Set((presence?.onlineList || []).map((u) => (u.name || '').toLowerCase()))
    const players = rollups
      .sort((a, b) => b.rp - a.rp || b.matches - a.matches || b.lastSeenAt - a.lastSeenAt)
      .slice(0, 300)
      .map((r, idx) => {
        const profile = profiles.find((p) => p.key === r.key)
        const winRate = pct(r.wins, r.wins + r.losses)
        const kd = round2(r.frags / Math.max(1, r.deaths))
        return {
          pos: idx + 1,
          key: r.key,
          shortKey: r.key.slice(0, 8),
          name: r.name,
          hasAccount: r.hasAccount,
          accountType: r.accountType,
          emailVerified: r.emailVerified,
          accountState: r.accountState,
          accountCreatedAt: r.accountCreatedAt,
          accountAgeDays: r.accountAgeDays,
          rp: r.rp,
          peakRp: r.peakRp,
          rankId: r.rankId,
          rankLabel: r.rankLabel,
          rankColor: r.rankColor,
          wins: r.wins,
          losses: r.losses,
          draws: r.draws,
          winRate,
          frags: r.frags,
          deaths: r.deaths,
          kd,
          matches: r.matches,
          sessions: r.sessionsCount,
          playtimeSec: r.playtimeSec,
          avgFps: r.avgFps,
          minFps: r.minFps,
          avgLatencyMs: r.avgLatencyMs,
          device: r.device,
          os: r.os,
          browser: r.browser,
          country: r.country,
          region: r.region,
          timezone: r.timezone,
          language: r.language,
          gameVersion: r.gameVersion,
          accountStatus: r.accountStatus,
          tierStatus: r.tierStatus,
          isPremium: Boolean(profile?.is_premium || r.isPremium),
          isAdmin: Boolean(profile?.is_admin),
          segment: r.volumeSegment,
          riskScore: r.riskScore,
          signalCount: r.signals.length,
          lifetimeSpendUsd: round2(r.lifetimeSpendCents / 100),
          finish: profile?.finish || 'steel',
          reticle: profile?.reticle || 'cross',
          title: profile?.title || 'contender',
          online: onlineNames.has(r.name.toLowerCase()),
          isBot: Boolean(r.isBot),
          botStatus: r.botStatus || 'human',
          botLabel: r.botLabel || '',
          botScore: r.botScore || 0,
          botReasons: r.botReasons || [],
          botSummary: r.botSummary || '',
          asnOrg: r.asnOrg || '',
          firstSeen: r.createdAt,
          lastSeen: r.lastSeenAt,
          daysSinceLast: r.daysSinceLast
        }
      })

    const marketOpens = evRows.filter((e) => e.event === 'market_open').length
    const totalMatchFrags = matchRows.reduce((s, m) => s + (m.total_frags || 0), 0)
    const totalMatchRounds = matchRows.reduce((s, m) => s + (m.rounds || 0), 0)
    const historyInRange = allHistory.filter((h) => h.at >= since)
    const historyFrags = historyInRange.reduce((s, h) => s + (h.frags || 0), 0)

    const activeCanonicalUsers = new Set(sessRows.map((s) => resolver.canonicalForRow(s)).filter(Boolean))
    const newPlayers = rollups.filter((r) => since > 0 ? r.createdAt >= since : r.matches <= 1).length
    const returningPlayers = Math.max(0, rollups.filter((r) => since === 0 || r.lastSeenAt >= since).length - newPlayers)

    return {
      generatedAt: now,
      gameVersion: GAME_VERSION,
      range: validRange,
      since,
      domainsCatalog: TELEMETRY_DOMAINS,
      presence: presence || {
        activeUsers: 0,
        activePlayers: 0,
        inQueue: { competitive: 0, friendly: 0 },
        activeMatches: 0,
        liveMatches: [],
        onlineList: []
      },
      kpis: {
        totalProfiles: rollups.length,
        activeSessions: sessRows.length,
        uniquePlayers: activeCanonicalUsers.size,
        dau: globalMetrics.dau,
        wau: globalMetrics.wau,
        mau: globalMetrics.mau,
        newPlayers,
        returningPlayers,
        matchesPlayed: Math.max(matchRows.length, historyInRange.length),
        roundsPlayed: Math.max(totalMatchRounds, evRows.filter((e) => e.event === 'round_complete').length),
        totalFrags: Math.max(totalMatchFrags, historyFrags),
        avgSessionSec: Math.round(playtime.avgSessionDurationSec),
        avgQueueWaitSec: matchmaking.avgWaitSec,
        avgFps,
        lowFpsShare,
        totalPlants: balance.objectives.plants,
        totalDefuses: balance.objectives.defuses,
        totalDetonations: balance.objectives.detonations,
        marketOpens,
        eventsInRange: evRows.length
      },
      funnels: {
        core: onboarding.core6,
        accounts: onboarding.accountFunnel,
        matchmaking: {
          started: matchmaking.totalRequests,
          matched: matchmaking.successfulRequests,
          cancelled: Math.round((matchmaking.cancellationRate / 100) * matchmaking.totalRequests),
          matchRate: matchmaking.matchRate,
          avgWaitSec: matchmaking.avgWaitSec
        },
        objectives: balance.objectives
      },
      // Full 25-domain enterprise telemetry payloads
      globalMetrics,
      realtime,
      playtime,
      retention,
      churn,
      onboarding,
      accountFunnel: onboarding.accountFunnel,
      segments,
      ranked,
      matchmaking,
      maps,
      balance,
      monetization,
      featureAnalytics,
      progression,
      social,
      tournaments,
      technical,
      security,
      versions,
      alerts,
      timeseries,
      modes: topEntries(modeCounts, 8),
      weapons: balance.weapons.filter((w) => w.buys > 0).map((w) => ({ label: w.name, count: w.buys })),
      grenades: balance.grenades,
      ranks: ranked.rankDistribution,
      performance: {
        fpsBuckets,
        quality: topEntries(qualityCounts, 5),
        devices: topEntries(deviceCounts, 5),
        os: topEntries(osCounts, 8),
        browsers: topEntries(browserCounts, 8),
        countries: topEntries(countryCounts, 12),
        referrers: topEntries(referrerCounts, 8)
      },
      players,
      recentMatches: matchRows.slice(0, 60).map((m) => ({
        id: m.id,
        matchId: m.match_id || `m_${m.id}`,
        at: m.at,
        roomCode: m.room_code,
        map: m.map,
        mode: m.mode,
        source: m.source,
        gameVersion: m.game_version || GAME_VERSION,
        serverRegion: m.server_region || 'edge',
        score: m.score,
        winner: m.winner,
        rounds: m.rounds,
        durationSec: m.duration_sec,
        queueWaitSec: m.queue_wait_sec || 0,
        terminationReason: m.termination_reason || 'completed',
        humans: m.humans,
        bots: m.bots,
        plants: m.plants,
        defuses: m.defuses,
        detonations: m.detonations,
        totalFrags: m.total_frags,
        ratingDiff: m.rating_diff || 0,
        comeback: !!m.comeback,
        disconnects: m.disconnects || 0,
        suspiciousFlags: m.suspicious_flags || 0,
        players: parseJson(m.players_json, [])
      })),
      recentEvents: evRows.slice(0, 150).map((e) => ({
        id: e.id,
        at: e.at,
        sessionId: e.session_id.slice(0, 10),
        playerKey: e.player_key ? e.player_key.slice(0, 8) : '',
        playerName: e.player_name || 'Anonymous',
        event: e.event,
        source: e.source,
        map: e.map,
        mode: e.mode,
        value: e.value,
        gameVersion: e.game_version || GAME_VERSION,
        country: e.country || '',
        meta: parseJson(e.meta, {})
      }))
    }
  }

  getPlayerDetail(key, now = Date.now(), opts = {}) {
    const cleanKey = str(key, 64)
    if (!cleanKey) return null
    let targetKeys = [cleanKey]
    let targetDeviceIds = []
    let targetDeviceFps = []
    let canonicalKey = cleanKey

    const directAccount =
      this.safeQuery(
        'SELECT id, username, email, player_key, email_verified, verified_at, clerk_user_id, created_at, last_login_at FROM accounts WHERE player_key = ?',
        cleanKey
      )[0] ||
      this.safeQuery(
        'SELECT id, username, email, player_key, created_at, last_login_at FROM accounts WHERE player_key = ?',
        cleanKey
      )[0]

    // For guests, resolve all same-device alias keys & anonymous sessions so Player Inspector matches rollups
    if (!directAccount) {
      const allAccounts = this.safeQuery('SELECT player_key FROM accounts LIMIT 500')
      const allProfilesSlim = this.safeQuery('SELECT key, matches, updated_at FROM profiles LIMIT 500')
      const allMetaSlim = this.safeQuery(
        'SELECT player_key, device_id, device_fp, first_seen_at, last_played_at FROM analytics_player_meta LIMIT 1000'
      )
      const allSessSlim = this.safeQuery(
        'SELECT session_id, player_key, device_id, device_fp, started_at, last_seen_at FROM analytics_sessions ORDER BY started_at DESC LIMIT 4000'
      )
      const resolver = buildGuestIdentityResolver({
        profiles: allProfilesSlim,
        accounts: allAccounts,
        playerMeta: allMetaSlim,
        allSessions: allSessSlim
      })
      const aliasInfo = resolver.aliasesFor(cleanKey)
      if (aliasInfo.canonical) canonicalKey = aliasInfo.canonical
      if (aliasInfo.keys.length) targetKeys = aliasInfo.keys
      targetDeviceIds = aliasInfo.deviceIds || []
      targetDeviceFps = aliasInfo.deviceFps || []
    }

    const inPlaceholders = (arr) => arr.map(() => '?').join(', ')
    const profileRows = targetKeys.length
      ? this.safeQuery(`SELECT * FROM profiles WHERE key IN (${inPlaceholders(targetKeys)})`, ...targetKeys)
      : []
    const row =
      profileRows.find((p) => p.key === canonicalKey) ||
      profileRows.find((p) => p.key === cleanKey) ||
      profileRows[0] ||
      null
    const account = directAccount || null
    const metaRows = targetKeys.length
      ? this.safeQuery(
          `SELECT * FROM analytics_player_meta WHERE player_key IN (${inPlaceholders(targetKeys)})`,
          ...targetKeys
        )
      : []
    const meta =
      metaRows.find((m) => m.player_key === canonicalKey) ||
      metaRows.find((m) => m.player_key === cleanKey) ||
      metaRows[0] ||
      null
    if (!row && !account && !meta) return null

    const rp = row?.rp ?? 1000
    const peakRp = Math.max(rp, ...profileRows.map((p) => p.peak_rp ?? p.rp ?? rp))
    const rank = rankForRp(rp)
    const peakRank = rankForRp(peakRp)
    const loadout = sanitizeLoadout(
      { finish: row?.finish, reticle: row?.reticle, title: row?.title },
      peakRp
    )

    const history = this.safeQuery(
      `SELECT player_key, mode, won, score, frags, deaths, opp_rp AS oppRp, rp_before AS rpBefore, rp_after AS rpAfter, delta, at
       FROM history WHERE player_key IN (${inPlaceholders(targetKeys)}) ORDER BY id DESC LIMIT 80`,
      ...targetKeys
    )
    const seasonResults = this.safeQuery(
      `SELECT sr.season_id AS seasonId, sr.final_pos AS finalPos, sr.final_rp AS finalRp,
              sr.rank_label AS rankLabel, sr.wins, sr.losses, sr.kd, sr.prize_usd AS prizeUsd,
              sr.reward_label AS rewardLabel, sr.settled_at AS settledAt
       FROM season_rewards sr WHERE sr.player_key IN (${inPlaceholders(targetKeys)}) ORDER BY sr.season_id DESC LIMIT 12`,
      ...targetKeys
    )

    const sessConds = [`player_key IN (${inPlaceholders(targetKeys)})`]
    const sessParams = [...targetKeys]
    if (!account && targetDeviceIds.length) {
      sessConds.push(`(player_key = '' AND device_id IN (${inPlaceholders(targetDeviceIds)}))`)
      sessParams.push(...targetDeviceIds)
    }
    if (!account && targetDeviceFps.length) {
      sessConds.push(`(player_key = '' AND device_fp IN (${inPlaceholders(targetDeviceFps)}))`)
      sessParams.push(...targetDeviceFps)
    }
    const sessions = this.safeQuery(
      `SELECT * FROM analytics_sessions WHERE ${sessConds.join(' OR ')} ORDER BY started_at DESC LIMIT 50`,
      ...sessParams
    )
    const events = this.safeQuery(
      `SELECT id, at, event, source, map, mode, value, meta, game_version, country, player_key, device_id, device_fp
       FROM analytics_events WHERE ${sessConds.join(' OR ')} ORDER BY at DESC LIMIT 200`,
      ...sessParams
    ).map((e) => ({ ...e, meta: parseJson(e.meta, {}) }))
    const transactions = this.safeQuery(
      `SELECT * FROM analytics_transactions WHERE player_key IN (${inPlaceholders(targetKeys)}) ORDER BY at DESC LIMIT 50`,
      ...targetKeys
    )
    const subscriptions = this.safeQuery(
      `SELECT * FROM analytics_subscriptions WHERE player_key IN (${inPlaceholders(targetKeys)}) ORDER BY started_at DESC LIMIT 10`,
      ...targetKeys
    )
    const reports = this.safeQuery(
      `SELECT * FROM analytics_reports WHERE target_key IN (${inPlaceholders(targetKeys)}) OR reporter_key IN (${inPlaceholders(targetKeys)}) ORDER BY at DESC LIMIT 25`,
      ...targetKeys,
      ...targetKeys
    )

    // Compute rollup for churn risk & streaks
    const allProfiles = this.safeQuery('SELECT key, rp FROM profiles ORDER BY rp DESC')
    const globalPos = Math.max(1, allProfiles.findIndex((p) => p.key === canonicalKey) + 1)
    const percentileRank = allProfiles.length ? round1(((allProfiles.length - globalPos + 1) / allProfiles.length) * 100) : 100

    const [rollup] = buildPlayerRollups({
      profiles: profileRows,
      accounts: account ? [account] : [],
      playerMeta: metaRows,
      allSessions: sessions.map((s) => ({ ...s, player_key: canonicalKey })),
      allHistory: history.map((h) => ({
        player_key: canonicalKey,
        mode: h.mode,
        won: h.won,
        score: h.score,
        frags: h.frags,
        deaths: h.deaths,
        opp_rp: h.oppRp,
        rp_before: h.rpBefore,
        rp_after: h.rpAfter,
        delta: h.delta,
        at: h.at
      })),
      allEvents: events.map((e) => ({ ...e, player_key: canonicalKey, meta: JSON.stringify(e.meta) })),
      transactions,
      subscriptions,
      now
    })

    // Map & weapon stats for Domain 9 (Individual Gameplay Stats - 45 metrics)
    const mapStats = {}
    const weaponTally = {}
    const modeTally = {}
    const apmVals = []
    const decVals = []
    let abandons = 0,
      surrenders = 0,
      disconnects = 0,
      comebacks = 0,
      leadsLost = 0,
      matchDurSum = 0,
      matchDurN = 0,
      minDur = 0,
      maxDur = 0

    for (const s of sessions) {
      if (s.last_map) mapStats[s.last_map] = mapStats[s.last_map] || { plays: 0, wins: 0, losses: 0 }
      disconnects += s.disconnects || 0
    }
    for (const e of events) {
      if (e.map) {
        if (!mapStats[e.map]) mapStats[e.map] = { plays: 0, wins: 0, losses: 0 }
        mapStats[e.map].plays++
        if (e.event === 'match_complete') {
          if (e.meta?.won) mapStats[e.map].wins++
          else mapStats[e.map].losses++
          if (e.value > 0) {
            matchDurSum += e.value
            matchDurN++
            minDur = minDur ? Math.min(minDur, e.value) : e.value
            maxDur = Math.max(maxDur, e.value)
          }
        }
      }
      if (e.mode) modeTally[e.mode] = (modeTally[e.mode] || 0) + 1
      if (e.event === 'weapon_buy' && e.meta?.weapon) weaponTally[e.meta.weapon] = (weaponTally[e.meta.weapon] || 0) + 1
      if (e.event === 'match_abandoned') abandons++
      if (e.event === 'match_surrendered') surrenders++
      if (e.event === 'comeback_win') comebacks++
      if (e.event === 'lead_lost') leadsLost++
      if (e.event === 'apm_sample' && e.value > 0) apmVals.push(e.value)
      if (e.event === 'decision_time' && e.value > 0) decVals.push(e.value)
    }

    const sortedMaps = Object.entries(mapStats).sort((a, b) => b[1].plays - a[1].plays)
    const mapsByWr = Object.entries(mapStats)
      .filter(([, v]) => v.wins + v.losses > 0)
      .map(([m, v]) => ({ map: m, wr: pct(v.wins, v.wins + v.losses) }))
      .sort((a, b) => b.wr - a.wr)

    const favoriteMap = sortedMaps[0]?.[0] || '—'
    const favoriteWeapon = Object.entries(weaponTally).sort((a, b) => b[1] - a[1])[0]?.[0] || '—'
    const favoriteMode = Object.entries(modeTally).sort((a, b) => b[1] - a[1])[0]?.[0] || 'competitive'

    const histChron = [...history].reverse()
    const winRateOf = (arr) => pct(arr.filter((h) => h.won === 1).length, arr.length)
    const oppRps = history.map((h) => h.oppRp).filter((v) => v > 0)
    const defeatedOpps = history.filter((h) => h.won === 1 && h.oppRp > 0).map((h) => h.oppRp)
    const lostOpps = history.filter((h) => h.won === 0 && h.oppRp > 0).map((h) => h.oppRp)
    const totalMatches = Math.max(row?.matches || 0, history.length)
    const rankedMatches = history.filter((h) => h.mode === 'competitive').length
    const casualMatches = Math.max(0, totalMatches - rankedMatches)

    // Domain 16: Individual Financial History (21 metrics)
    const succeededTxs = transactions.filter((t) => t.status === 'succeeded' && t.tx_type !== 'refund')
    const refundTxs = transactions.filter((t) => t.status === 'refunded' || t.tx_type === 'refund')
    const spendVals = succeededTxs.map((t) => (t.net_cents ?? t.gross_cents ?? 0) / 100)
    const lifetimeSpend = round2(spendVals.reduce((s, v) => s + v, 0))
    const activeSub = subscriptions.find((s) => s.status === 'active') || null
    const isPremium = Boolean(row?.is_premium) || rollup?.tierStatus === 'premium' || Boolean(activeSub)
    const isAdmin = Boolean(row?.is_admin)
    const grantedKnives = normalizeKnifeGrants(row?.granted_knives)
    const premiumSystemEnabled = opts?.premiumSystemEnabled !== false
    const knifeCtx = {
      matches: totalMatches,
      wins: row?.wins || 0,
      losses: row?.losses || 0,
      draws: row?.draws || 0,
      frags: row?.frags || 0,
      peakRp,
      rp,
      isPremium,
      isAdmin,
      premiumSystemEnabled,
      grantedKnives
    }
    const fullLoadout = {
      ...loadout,
      knife: sanitizeUnlockedKnife(row?.knife, knifeCtx)
    }

    return {
      // Domain 1: All 20 Player Information fields
      playerInfo: {
        playerId: cleanKey,
        username: account?.username || row?.name || 'Guest',
        email: account?.email || '',
        hasAccount: !!account,
        accountType: rollup?.accountType || (!account ? 'guest' : account.clerk_user_id ? 'clerk' : 'local'),
        emailVerified: rollup?.emailVerified ?? Boolean(account?.email_verified),
        accountState: rollup?.accountState || (account ? 'verified_idle' : 'guest_browsing'),
        accountCreatedAt: rollup?.accountCreatedAt || now,
        accountAgeDays: rollup?.accountAgeDays || 0,
        firstLoginAt: rollup?.firstLoginAt || 0,
        firstPlayedAt: rollup?.firstPlayedAt || 0,
        firstCompletedMatchAt: rollup?.firstCompletedAt || 0,
        lastLoginAt: rollup?.lastLoginAt || 0,
        lastPlayedAt: rollup?.lastPlayedAt || 0,
        country: rollup?.country || 'Unknown',
        region: rollup?.region || 'Unknown',
        timezone: rollup?.timezone || 'UTC',
        language: rollup?.language || 'en',
        device: rollup?.device || 'desktop',
        os: rollup?.os || 'Unknown',
        browser: rollup?.browser || 'Unknown',
        gameVersion: rollup?.gameVersion || GAME_VERSION,
        accountStatus: rollup?.accountStatus || 'active',
        tierStatus: isPremium ? 'premium' : rollup?.tierStatus || 'free',
        online: false,
        isBot: Boolean(rollup?.isBot),
        botStatus: rollup?.botStatus || 'human',
        botLabel: rollup?.botLabel || '',
        botScore: rollup?.botScore || 0,
        botReasons: rollup?.botReasons || [],
        botSummary: rollup?.botSummary || '',
        userAgent: rollup?.userAgent || meta?.user_agent || sessions[0]?.user_agent || '',
        asnOrg: rollup?.asnOrg || meta?.asn_org || sessions[0]?.asn_org || ''
      },
      // Backward-compatible profile & summary
      profile: {
        key: cleanKey,
        name: account?.username || row?.name || 'Guest',
        rp,
        peakRp,
        lowestRp: histChron.length ? Math.min(rp, ...histChron.map((h) => Math.min(h.rpBefore, h.rpAfter))) : rp,
        rank,
        peakRank,
        globalPos,
        percentile: percentileRank,
        wins: row?.wins || 0,
        losses: row?.losses || 0,
        draws: row?.draws || 0,
        winRate: pct(row?.wins || 0, (row?.wins || 0) + (row?.losses || 0)),
        frags: row?.frags || 0,
        deaths: row?.deaths || 0,
        kd: round2((row?.frags || 0) / Math.max(1, row?.deaths || 0)),
        matches: totalMatches,
        isAdmin,
        isPremium,
        grantedKnives,
        unlockedKnives: unlockedKnives(knifeCtx),
        unlockedPrimaries: unlockedPrimaries({ isAdmin, isPremium, premiumSystemEnabled }),
        loadout: fullLoadout,
        unlocked: unlockedRewards(peakRp),
        updatedAt: row?.updated_at || now
      },
      summary: {
        sessions: sessions.length,
        playtimeSec: rollup?.playtimeSec || 0,
        gameplaySec: rollup?.gameplaySec || 0,
        queueSec: rollup?.queueSec || 0,
        menuSec: rollup?.menuSec || 0,
        inactiveSec: rollup?.inactiveSec || 0,
        activeDays: rollup?.activeDaysCount || 0,
        currentStreakDays: rollup?.streaks.current || 0,
        longestStreakDays: rollup?.streaks.longest || 0,
        avgFps: rollup?.avgFps || 0,
        minFps: rollup?.minFps || 0,
        avgLatencyMs: rollup?.avgLatencyMs || 0,
        favoriteMap,
        favoriteWeapon,
        favoriteMode,
        lastDevice: sessions[0]?.device || meta?.device || '—',
        lastOs: sessions[0]?.os || meta?.os || '—',
        lastBrowser: sessions[0]?.browser || meta?.browser || '—',
        lastCountry: sessions[0]?.country || meta?.country || '—',
        lastScreen: sessions[0]?.screen || '—'
      },
      // Domain 9: Individual Gameplay Statistics (45 metrics)
      gameplayStats: {
        lifetimeMatches: totalMatches,
        rankedMatches,
        casualMatches,
        privateMatches: events.filter((e) => e.event === 'room_create' && e.mode === 'friendly').length,
        botMatches: events.filter((e) => e.event === 'match_complete' && (e.mode === 'rivals' || e.mode === 'practice')).length,
        humanMatches: rankedMatches,
        wins: row?.wins || 0,
        losses: row?.losses || 0,
        draws: row?.draws || 0,
        overallWinRate: pct(row?.wins || 0, (row?.wins || 0) + (row?.losses || 0)),
        rankedWinRate: winRateOf(history.filter((h) => h.mode === 'competitive')),
        casualWinRate: winRateOf(history.filter((h) => h.mode !== 'competitive')),
        recentWinRate: winRateOf(history.slice(0, 5)),
        last10WinRate: winRateOf(history.slice(0, 10)),
        last20WinRate: winRateOf(history.slice(0, 20)),
        last50WinRate: winRateOf(history.slice(0, 50)),
        currentWinStreak: rollup?.curWinStreak || 0,
        longestWinStreak: rollup?.maxWinStreak || 0,
        currentLossStreak: rollup?.curLossStreak || 0,
        longestLossStreak: rollup?.maxLossStreak || 0,
        avgMatchDurationSec: matchDurN ? Math.round(matchDurSum / matchDurN) : 0,
        shortestMatchSec: Math.round(minDur),
        longestMatchSec: Math.round(maxDur),
        surrenderedMatches: surrenders,
        surrenderRatePct: pct(surrenders, totalMatches),
        abandonedMatches: abandons,
        abandonmentRatePct: pct(abandons, totalMatches),
        completionRatePct: Math.max(0, round1(100 - pct(abandons + surrenders, Math.max(1, totalMatches)))),
        disconnectedMatches: disconnects,
        disconnectRatePct: pct(disconnects, Math.max(1, totalMatches)),
        comebackVictories: comebacks,
        comebackRatePct: pct(comebacks, Math.max(1, row?.wins || 0)),
        lossesAfterLead: leadsLost,
        avgOpponentRp: Math.round(average(oppRps)),
        highestDefeatedRp: defeatedOpps.length ? Math.max(...defeatedOpps) : 0,
        lowestLostToRp: lostOpps.length ? Math.min(...lostOpps) : 0,
        favoriteMap,
        favoriteMode,
        mostSuccessfulMap: mapsByWr[0]?.map || favoriteMap,
        leastSuccessfulMap: mapsByWr.at(-1)?.map || '—',
        favoriteWeapon,
        avgDecisionTimeMs: Math.round(average(decVals)),
        avgApm: average(apmVals),
        promotions: rollup?.promotions || 0,
        demotions: rollup?.demotions || 0
      },
      // Domain 6: Per-player Churn Risk & Signals
      risk: {
        score: rollup?.riskScore || 0,
        segment: rollup?.volumeSegment || 'registered_never_played',
        daysSinceLast: rollup?.daysSinceLast || 0,
        signals: (rollup?.signals || []).map((id) => ({
          id,
          ...(CHURN_SIGNALS_CATALOG.find((c) => c.id === id) || { label: id, severity: 'warn' })
        }))
      },
      // Domain 16: Individual Player Financial History (21 metrics)
      financial: {
        lifetimeSpendingUsd: lifetimeSpend,
        totalPurchases: succeededTxs.length,
        firstPurchaseAt: succeededTxs.at(-1)?.at || 0,
        lastPurchaseAt: succeededTxs[0]?.at || 0,
        daysSinceLastPurchase: succeededTxs[0] ? Math.floor((now - succeededTxs[0].at) / 86400000) : null,
        avgPurchaseUsd: succeededTxs.length ? round2(lifetimeSpend / succeededTxs.length) : 0,
        highestPurchaseUsd: spendVals.length ? Math.max(...spendVals) : 0,
        purchasedProducts: [...new Set(succeededTxs.map((t) => t.product_name || t.product_id).filter(Boolean))],
        currentSubscription: activeSub,
        previousSubscriptions: subscriptions.filter((s) => s.status !== 'active'),
        totalRefunds: refundTxs.length,
        paymentStatus: activeSub ? 'active_subscriber' : succeededTxs.length ? 'paid' : 'free',
        lifetimeNetRevenueUsd: round2(Math.max(0, lifetimeSpend - refundTxs.reduce((s, r) => s + (r.gross_cents || 0) / 100, 0))),
        transactions
      },
      history,
      seasonResults,
      sessions,
      reports,
      // Domain 24: Full Activity Timeline (all 47 event types)
      events
    }
  }

  getMatchDetail(idOrCode) {
    const raw = str(String(idOrCode || ''), 48)
    if (!raw) return null
    const row = /^\d+$/.test(raw)
      ? this.safeQuery('SELECT * FROM analytics_matches WHERE id = ?', Number(raw))[0]
      : this.safeQuery('SELECT * FROM analytics_matches WHERE match_id = ? OR room_code = ? ORDER BY id DESC LIMIT 1', raw, raw)[0]
    if (!row) return null
    const players = parseJson(row.players_json, [])
    const events = parseJson(row.events_json, [])
    const team0 = players.filter((p) => p.team === 0)
    const team1 = players.filter((p) => p.team === 1)
    return {
      id: row.id,
      matchId: row.match_id || `m_${row.id}`,
      roomCode: row.room_code,
      createdAt: row.created_at || row.at - (row.duration_sec || 0) * 1000,
      startedAt: row.started_at || row.at - (row.duration_sec || 0) * 1000,
      endedAt: row.ended_at || row.at,
      durationSec: row.duration_sec,
      map: row.map,
      mode: row.mode,
      source: row.source,
      gameVersion: row.game_version || GAME_VERSION,
      serverRegion: row.server_region || 'edge',
      queueWaitSec: row.queue_wait_sec || 0,
      score: row.score,
      winner: row.winner,
      isDraw: row.winner === -1,
      rounds: row.rounds,
      terminationReason: row.termination_reason || 'completed',
      humans: row.humans,
      bots: row.bots,
      botParticipation: (row.bots || 0) > 0,
      totalFrags: row.total_frags,
      totalActions: row.total_actions || 0,
      plants: row.plants,
      defuses: row.defuses,
      detonations: row.detonations,
      disconnects: row.disconnects || 0,
      reconnects: row.reconnects || 0,
      surrenders: row.surrenders || 0,
      abandons: row.abandons || 0,
      comeback: !!row.comeback,
      leadChanges: row.lead_changes || 0,
      spectatorsPeak: row.spectators_peak || 0,
      avgLatencyMs: row.avg_latency_ms || 0,
      ratingDiff: row.rating_diff || 0,
      expectedWinProb: row.expected_win_prob ?? 0.5,
      suspiciousFlags: row.suspicious_flags || 0,
      techErrors: row.tech_errors || 0,
      replayAvailable: events.length > 0,
      teams: { team0, team1 },
      players,
      events
    }
  }

  exportCsv(overview, dataset = 'players') {
    if (dataset === 'matches') {
      const header = [
        'MatchID', 'TimestampISO', 'RoomCode', 'Map', 'Mode', 'Version', 'Region',
        'Score', 'Winner', 'Rounds', 'DurationSec', 'QueueWaitSec', 'Termination',
        'Humans', 'Bots', 'Frags', 'Plants', 'Defuses', 'Detonations', 'RatingDiff', 'Comeback', 'Disconnects'
      ]
      const lines = [header.join(',')]
      for (const m of overview.recentMatches || []) {
        lines.push([
          m.matchId, new Date(m.at).toISOString(), m.roomCode, m.map, m.mode, m.gameVersion, m.serverRegion,
          m.score, m.winner, m.rounds, m.durationSec, m.queueWaitSec, m.terminationReason,
          m.humans, m.bots, m.totalFrags, m.plants, m.defuses, m.detonations, m.ratingDiff, m.comeback, m.disconnects
        ].map(csvCell).join(','))
      }
      return lines.join('\n')
    }
    if (dataset === 'events') {
      const header = ['EventID', 'TimestampISO', 'Event', 'Source', 'Player', 'Session', 'Map', 'Mode', 'Value', 'Version', 'Country', 'Meta']
      const lines = [header.join(',')]
      for (const e of overview.recentEvents || []) {
        lines.push([
          e.id, new Date(e.at).toISOString(), e.event, e.source, e.playerName, e.sessionId,
          e.map, e.mode, e.value, e.gameVersion, e.country, JSON.stringify(e.meta || {})
        ].map(csvCell).join(','))
      }
      return lines.join('\n')
    }
    const header = [
      'Callsign', 'PlayerKey', 'TrafficType', 'BotSignals', 'Rank', 'RP', 'PeakRP', 'Matches', 'Wins', 'Losses', 'Draws', 'WinRatePct',
      'Frags', 'Deaths', 'KD', 'Segment', 'RiskScore', 'TierStatus', 'AccountStatus', 'LifetimeSpendUSD',
      'Sessions', 'PlaytimeSec', 'AvgFPS', 'MinFPS', 'AvgLatencyMs', 'Device', 'OS', 'Browser',
      'Country', 'Region', 'Timezone', 'Language', 'Version', 'Finish', 'Reticle', 'Title', 'LastSeenISO'
    ]
    const lines = [header.join(',')]
    for (const p of overview.players || []) {
      lines.push(
        [
          p.name, p.key, p.botStatus || 'human', p.botSummary || '', p.rankLabel, p.rp, p.peakRp, p.matches, p.wins, p.losses, p.draws, p.winRate,
          p.frags, p.deaths, p.kd, p.segment, p.riskScore, p.tierStatus, p.accountStatus, p.lifetimeSpendUsd,
          p.sessions, p.playtimeSec, p.avgFps, p.minFps, p.avgLatencyMs, p.device, p.os, p.browser,
          p.country, p.region, p.timezone, p.language, p.gameVersion, p.finish, p.reticle, p.title,
          p.lastSeen ? new Date(p.lastSeen).toISOString() : ''
        ].map(csvCell).join(',')
      )
    }
    return lines.join('\n')
  }
}
