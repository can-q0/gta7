import { RANK_TIERS, rankForRp, sanitizeLoadout, unlockedRewards } from '../shared/ranking.js'
import { guns } from '../shared/arena.js'

const ALLOWED_EVENTS = new Set([
  'page_load',
  'arena_enter',
  'city_enter',
  'profile_ready',
  'profile_update',
  'map_select',
  'mode_select',
  'queue_start',
  'queue_cancel',
  'match_found',
  'room_create',
  'room_join',
  'match_start',
  'round_complete',
  'match_complete',
  'market_open',
  'weapon_buy',
  'bomb_plant',
  'bomb_defuse',
  'bomb_detonate',
  'nade_throw',
  'fps_sample',
  'session_end',
  'hub_connect',
  'queue_join',
  'queue_matched',
  'room_created',
  'match_settled'
])

const KNOWN_MAPS = ['drydock', 'breakwater', 'blacktop', 'alpine', 'blackwater']
const MAX_EVENTS_STORED = 50000
const PRUNE_THRESHOLD = 55000

const str = (v, max = 64) =>
  typeof v === 'string' ? v.replace(/[\x00-\x1f]/g, '').trim().slice(0, max) : ''

const num = (v, min = -1e9, max = 1e9, fallback = 0) => {
  const n = Number(v)
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, n))
}

const dayKey = (ts) => new Date(ts).toISOString().slice(0, 10)
const hourKey = (ts) => new Date(ts).toISOString().slice(0, 13) + ':00'

function rangeSince(range, now) {
  if (range === '24h') return now - 24 * 3600 * 1000
  if (range === '7d') return now - 7 * 86400 * 1000
  if (range === '30d') return now - 30 * 86400 * 1000
  return 0
}

function safeMeta(meta) {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return '{}'
  try {
    const clean = {}
    let count = 0
    for (const [k, v] of Object.entries(meta)) {
      if (count >= 16) break
      const ck = str(k, 32)
      if (!ck) continue
      if (typeof v === 'string') clean[ck] = str(v, 96)
      else if (typeof v === 'number' && Number.isFinite(v)) clean[ck] = Math.round(v * 1000) / 1000
      else if (typeof v === 'boolean') clean[ck] = v
      count++
    }
    return JSON.stringify(clean)
  } catch {
    return '{}'
  }
}

function parseJson(raw, fallback) {
  try {
    return JSON.parse(raw || '')
  } catch {
    return fallback
  }
}

function csvCell(v) {
  const s = String(v ?? '')
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}

export class AnalyticsStore {
  constructor(sql) {
    this.sql = sql
    this.insertCounter = 0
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
      CREATE INDEX IF NOT EXISTS idx_ae_at ON analytics_events(at);
      CREATE INDEX IF NOT EXISTS idx_ae_event_at ON analytics_events(event, at);
      CREATE INDEX IF NOT EXISTS idx_ae_player_at ON analytics_events(player_key, at);
      CREATE INDEX IF NOT EXISTS idx_as_started ON analytics_sessions(started_at);
      CREATE INDEX IF NOT EXISTS idx_as_player ON analytics_sessions(player_key);
      CREATE INDEX IF NOT EXISTS idx_am_at ON analytics_matches(at);
    `)
  }

  bumpDaily(ts, deltas = {}) {
    const day = dayKey(ts)
    this.sql.exec(
      `INSERT INTO analytics_daily(day, sessions, matches, rounds, frags, plants, defuses, fps_sum, fps_count)
       VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(day) DO UPDATE SET
         sessions = sessions + excluded.sessions,
         matches = matches + excluded.matches,
         rounds = rounds + excluded.rounds,
         frags = frags + excluded.frags,
         plants = plants + excluded.plants,
         defuses = defuses + excluded.defuses,
         fps_sum = fps_sum + excluded.fps_sum,
         fps_count = fps_count + excluded.fps_count`,
      day,
      deltas.sessions || 0,
      deltas.matches || 0,
      deltas.rounds || 0,
      deltas.frags || 0,
      deltas.plants || 0,
      deltas.defuses || 0,
      deltas.fpsSum || 0,
      deltas.fpsCount || 0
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
  }

  ingestBatch(payload = {}, geo = {}, now = Date.now()) {
    const sessionId = str(payload.sessionId, 48)
    if (!sessionId) return { ok: false, accepted: 0 }
    const playerKey = str(payload.playerKey, 64)
    const playerName = str(payload.playerName, 32)
    const entryMode = payload.entryMode === 'city' ? 'city' : 'arena'
    const referrer = str(payload.referrer, 96)
    const device = ['mobile', 'tablet', 'desktop'].includes(payload.device) ? payload.device : 'desktop'
    const browser = str(payload.browser, 32)
    const os = str(payload.os, 32)
    const screen = str(payload.screen, 32)
    const country = str(geo.country || payload.country || '', 8).toUpperCase()
    const quality = ['low', 'medium', 'high'].includes(payload.quality) ? payload.quality : ''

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

    const rawEvents = Array.isArray(payload.events) ? payload.events.slice(0, 32) : []
    let accepted = 0
    let dailyRounds = 0
    let dailyMatches = 0
    let dailyFrags = 0
    let dailyPlants = 0
    let dailyDefuses = 0
    let dailyFpsSum = 0
    let dailyFpsCount = 0

    for (const raw of rawEvents) {
      if (!raw || typeof raw !== 'object') continue
      const ev = str(raw.event, 32)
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
      if (metaObj.quality && ['low', 'medium', 'high'].includes(metaObj.quality)) {
        curQuality = metaObj.quality
      }

      if (ev === 'arena_enter' || ev === 'profile_ready') reachedHome = 1
      if (ev === 'queue_start' || ev === 'room_create' || ev === 'room_join') {
        reachedHome = 1
        reachedQueueOrRoom = 1
      }
      if (ev === 'match_start') {
        reachedHome = 1
        reachedQueueOrRoom = 1
        reachedMatchStart = 1
      }
      if (ev === 'round_complete') {
        reachedHome = 1
        reachedQueueOrRoom = 1
        reachedMatchStart = 1
        reachedRoundDone = 1
        roundsPlayed++
        dailyRounds++
      }
      if (ev === 'match_complete') {
        reachedHome = 1
        reachedQueueOrRoom = 1
        reachedMatchStart = 1
        reachedRoundDone = 1
        reachedMatchDone = 1
        matchesPlayed++
        // Record offline/practice/rivals match summaries into analytics_matches (online rooms record authoritatively server-side)
        if (mode === 'practice' || mode === 'rivals') {
          dailyMatches++
          const frags = num(metaObj.frags, 0, 100, 0)
          const deaths = num(metaObj.deaths, 0, 100, 0)
          const plants = num(metaObj.plants, 0, 20, 0)
          const defuses = num(metaObj.defuses, 0, 20, 0)
          dailyFrags += frags
          this.sql.exec(
            `INSERT INTO analytics_matches(
               at, room_code, map, mode, source, score, winner, rounds, duration_sec,
               humans, bots, plants, defuses, detonations, total_frags, players_json
             ) VALUES(?, '', ?, ?, 'client', ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?)`,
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
                name: playerName || 'Guest',
                frags,
                deaths,
                won: !!metaObj.won
              }
            ])
          )
        }
      }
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

      this.sql.exec(
        `INSERT INTO analytics_events(at, session_id, player_key, player_name, event, source, map, mode, value, meta)
         VALUES(?, ?, ?, ?, ?, 'client', ?, ?, ?, ?)`,
        at,
        sessionId,
        playerKey,
        playerName,
        ev,
        map,
        mode,
        value,
        metaStr
      )
      accepted++
    }

    const startedAt = existing ? existing.started_at : now
    const durationSec = Math.max(
      existing?.duration_sec || 0,
      Math.min(86400, Math.round((now - startedAt) / 1000))
    )
    const avgFps = fpsSamples > 0 ? Math.round((fpsSum / fpsSamples) * 10) / 10 : 0

    if (isNewSession) {
      this.sql.exec(
        `INSERT INTO analytics_sessions(
           session_id, player_key, player_name, started_at, last_seen_at, duration_sec,
           entry_mode, referrer, device, browser, os, screen, country,
           reached_home, reached_queue_or_room, reached_match_start, reached_round_done, reached_match_done,
           rounds_played, matches_played, avg_fps, min_fps, fps_samples, quality, last_map, last_mode
         ) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
        lastMode
      )
      this.bumpDaily(now, { sessions: 1 })
    } else {
      this.sql.exec(
        `UPDATE analytics_sessions SET
           player_key = CASE WHEN ? != '' THEN ? ELSE player_key END,
           player_name = CASE WHEN ? != '' THEN ? ELSE player_name END,
           last_seen_at = ?,
           duration_sec = ?,
           country = CASE WHEN country = '' AND ? != '' THEN ? ELSE country END,
           reached_home = ?,
           reached_queue_or_room = ?,
           reached_match_start = ?,
           reached_round_done = ?,
           reached_match_done = ?,
           rounds_played = ?,
           matches_played = ?,
           avg_fps = ?,
           min_fps = ?,
           fps_samples = ?,
           quality = ?,
           last_map = ?,
           last_mode = ?
         WHERE session_id = ?`,
        playerKey,
        playerKey,
        playerName,
        playerName,
        now,
        durationSec,
        country,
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
        sessionId
      )
    }

    if (dailyRounds || dailyMatches || dailyFrags || dailyPlants || dailyDefuses || dailyFpsCount) {
      this.bumpDaily(now, {
        rounds: dailyRounds,
        matches: dailyMatches,
        frags: dailyFrags,
        plants: dailyPlants,
        defuses: dailyDefuses,
        fpsSum: dailyFpsSum,
        fpsCount: dailyFpsCount
      })
    }
    this.maybePrune()
    return { ok: true, accepted }
  }

  recordServerEvent(event, data = {}, now = Date.now()) {
    if (!ALLOWED_EVENTS.has(event)) return
    this.sql.exec(
      `INSERT INTO analytics_events(at, session_id, player_key, player_name, event, source, map, mode, value, meta)
       VALUES(?, ?, ?, ?, ?, 'server', ?, ?, ?, ?)`,
      now,
      str(data.sessionId || '', 48),
      str(data.playerKey || '', 64),
      str(data.playerName || '', 32),
      event,
      str(data.map || '', 24),
      str(data.mode || '', 24),
      num(data.value, -1e6, 1e6, 0),
      safeMeta(data.meta)
    )
    this.maybePrune()
  }

  recordServerMatch(info = {}, now = Date.now()) {
    const code = str(info.roomCode || info.code || '', 16)
    const map = str(info.map || 'drydock', 24)
    const mode = str(info.mode || 'friendly', 24)
    const score = Array.isArray(info.score)
      ? `${info.score[0] || 0}–${info.score[1] || 0}`
      : str(info.score || '0–0', 16)
    const winner = num(info.winner, -1, 1, -1)
    const rounds = num(info.rounds, 0, 30, 0)
    const durationSec = num(info.durationSec, 0, 7200, 0)
    const players = Array.isArray(info.players) ? info.players.slice(0, 12) : []
    const humans = num(info.humans, 0, 12, players.filter((p) => !p.isBot && !p.bot).length)
    const bots = num(info.bots, 0, 12, players.filter((p) => p.isBot || p.bot).length)
    const plants = num(info.plants, 0, 30, players.reduce((s, p) => s + (p.plants || 0), 0))
    const defuses = num(info.defuses, 0, 30, players.reduce((s, p) => s + (p.defuses || 0), 0))
    const detonations = num(info.detonations, 0, 30, 0)
    const totalFrags = num(
      info.totalFrags,
      0,
      500,
      players.reduce((s, p) => s + (p.frags || 0), 0)
    )

    // Deduplicate if room already reported same match within last 15s
    if (code) {
      const dup = this.sql
        .exec('SELECT id FROM analytics_matches WHERE room_code = ? AND at > ?', code, now - 15000)
        .toArray()[0]
      if (dup) return false
    }

    const compactPlayers = players.map((p) => ({
      key: str(p.key || '', 64).slice(0, 8),
      name: str(p.name || 'Player', 24),
      team: num(p.team, 0, 1, 0),
      isBot: !!(p.isBot || p.bot),
      frags: num(p.frags, 0, 100, 0),
      deaths: num(p.deaths, 0, 100, 0),
      plants: num(p.plants, 0, 20, 0),
      defuses: num(p.defuses, 0, 20, 0),
      rp: num(p.rp, 0, 5000, 0)
    }))

    this.sql.exec(
      `INSERT INTO analytics_matches(
         at, room_code, map, mode, source, score, winner, rounds, duration_sec,
         humans, bots, plants, defuses, detonations, total_frags, players_json
       ) VALUES(?, ?, ?, ?, 'server', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
      JSON.stringify(compactPlayers)
    )
    this.bumpDaily(now, { matches: 1, rounds, frags: totalFrags, plants, defuses })
    this.recordServerEvent(
      'match_settled',
      {
        map,
        mode,
        value: durationSec,
        meta: { code, score, rounds, humans, bots, totalFrags, plants, defuses }
      },
      now
    )
    return true
  }

  getOverview({ range = '7d', presence = null, now = Date.now() } = {}) {
    const validRange = ['24h', '7d', '30d', 'all'].includes(range) ? range : '7d'
    const since = rangeSince(validRange, now)

    // 1. Sessions & Funnel Metrics
    const sessRows = this.sql
      .exec('SELECT * FROM analytics_sessions WHERE started_at >= ? ORDER BY started_at DESC LIMIT 4000', since)
      .toArray()

    const totalSessions = sessRows.length
    let fHome = 0,
      fQueueOrRoom = 0,
      fMatchStart = 0,
      fRoundDone = 0,
      fMatchDone = 0
    let durSum = 0,
      fpsWeightedSum = 0,
      fpsWeightTotal = 0
    const fpsBuckets = { low: 0, mid: 0, high: 0, ultra: 0 }
    const deviceCounts = {}
    const osCounts = {}
    const browserCounts = {}
    const countryCounts = {}
    const qualityCounts = {}
    const referrerCounts = {}
    const activePlayerKeys = new Set()

    for (const s of sessRows) {
      if (s.reached_home) fHome++
      if (s.reached_queue_or_room) fQueueOrRoom++
      if (s.reached_match_start) fMatchStart++
      if (s.reached_round_done) fRoundDone++
      if (s.reached_match_done) fMatchDone++
      durSum += s.duration_sec || 0
      if (s.fps_samples > 0 && s.avg_fps > 0) {
        fpsWeightedSum += s.avg_fps * s.fps_samples
        fpsWeightTotal += s.fps_samples
        if (s.avg_fps < 30) fpsBuckets.low++
        else if (s.avg_fps < 60) fpsBuckets.mid++
        else if (s.avg_fps < 110) fpsBuckets.high++
        else fpsBuckets.ultra++
      }
      if (s.player_key) activePlayerKeys.add(s.player_key)
      const dev = s.device || 'desktop'
      deviceCounts[dev] = (deviceCounts[dev] || 0) + 1
      if (s.os) osCounts[s.os] = (osCounts[s.os] || 0) + 1
      if (s.browser) browserCounts[s.browser] = (browserCounts[s.browser] || 0) + 1
      const ctry = s.country || 'Unknown'
      countryCounts[ctry] = (countryCounts[ctry] || 0) + 1
      if (s.quality) qualityCounts[s.quality] = (qualityCounts[s.quality] || 0) + 1
      const ref = s.referrer || 'Direct'
      referrerCounts[ref] = (referrerCounts[ref] || 0) + 1
    }

    // DAU / WAU / MAU from sessions + history
    const uniqueSince = (cutoff) => {
      const sKeys = this.sql
        .exec(
          "SELECT DISTINCT CASE WHEN player_key != '' THEN player_key ELSE session_id END AS uid FROM analytics_sessions WHERE last_seen_at >= ?",
          cutoff
        )
        .toArray()
      const hKeys = this.sql
        .exec('SELECT DISTINCT player_key AS uid FROM history WHERE at >= ?', cutoff)
        .toArray()
      const set = new Set()
      for (const r of sKeys) if (r.uid) set.add(r.uid)
      for (const r of hKeys) if (r.uid) set.add(r.uid)
      return set.size
    }
    const dau = uniqueSince(now - 86400 * 1000)
    const wau = uniqueSince(now - 7 * 86400 * 1000)
    const mau = uniqueSince(now - 30 * 86400 * 1000)

    // 2. Events Breakdown (Queue funnel, Weapons, Grenades, Map FPS & Round Balance)
    const evRows = this.sql
      .exec('SELECT * FROM analytics_events WHERE at >= ? ORDER BY at DESC LIMIT 8000', since)
      .toArray()

    let queueStartedClient = 0,
      queueStartedServer = 0,
      queueCancelled = 0,
      queueMatchedClient = 0,
      queueMatchedServer = 0,
      queueWaitSum = 0,
      queueWaitCount = 0
    let marketOpens = 0
    const weaponBuys = {}
    const grenadeThrows = { smoke: 0, flash: 0, frag: 0 }
    const mapStats = {}
    for (const m of KNOWN_MAPS) {
      mapStats[m] = {
        map: m,
        matches: 0,
        rounds: 0,
        atkWins: 0,
        defWins: 0,
        roundSecSum: 0,
        plants: 0,
        defuses: 0,
        detonations: 0,
        fpsSum: 0,
        fpsCount: 0,
        frags: 0
      }
    }
    const modeCounts = {}
    let totalPlants = 0,
      totalDefuses = 0,
      totalDetonations = 0,
      roundsInEvents = 0

    for (const e of evRows) {
      const meta = parseJson(e.meta, {})
      if (e.event === 'queue_start') queueStartedClient++
      if (e.event === 'queue_join') queueStartedServer++
      if (e.event === 'queue_cancel') queueCancelled++
      if (e.event === 'match_found') {
        queueMatchedClient++
        if (e.value > 0 && e.value < 600) {
          queueWaitSum += e.value
          queueWaitCount++
        }
      }
      if (e.event === 'queue_matched') {
        queueMatchedServer++
        if (e.value > 0 && e.value < 600) {
          queueWaitSum += e.value
          queueWaitCount++
        }
      }
      if (e.event === 'market_open') marketOpens++
      if (e.event === 'weapon_buy') {
        const wName = meta.weapon || (Number.isInteger(e.value) && guns[e.value]?.name) || `Gun #${e.value}`
        weaponBuys[wName] = (weaponBuys[wName] || 0) + 1
      }
      if (e.event === 'nade_throw') {
        const nt = meta.type || 'frag'
        if (grenadeThrows[nt] != null) grenadeThrows[nt]++
      }
      if (e.event === 'bomb_plant') {
        totalPlants++
        if (mapStats[e.map]) mapStats[e.map].plants++
      }
      if (e.event === 'bomb_defuse') {
        totalDefuses++
        if (mapStats[e.map]) mapStats[e.map].defuses++
      }
      if (e.event === 'bomb_detonate') {
        totalDetonations++
        if (mapStats[e.map]) mapStats[e.map].detonations++
      }
      if (e.event === 'fps_sample' && e.value > 0 && e.value <= 360 && mapStats[e.map]) {
        mapStats[e.map].fpsSum += e.value
        mapStats[e.map].fpsCount++
      }
      if (e.event === 'round_complete') {
        roundsInEvents++
        const ms = mapStats[e.map]
        if (ms) {
          ms.rounds++
          if (meta.sideWon === 'atk') ms.atkWins++
          else if (meta.sideWon === 'def') ms.defWins++
          if (e.value > 0 && e.value < 300) ms.roundSecSum += e.value
        }
      }
      if (e.event === 'match_start' && e.mode) {
        modeCounts[e.mode] = (modeCounts[e.mode] || 0) + 1
      }
      if (e.event === 'city_enter') {
        modeCounts.city = (modeCounts.city || 0) + 1
      }
    }

    // 3. Matches Table + Authoritative History
    const matchRows = this.sql
      .exec('SELECT * FROM analytics_matches WHERE at >= ? ORDER BY at DESC LIMIT 1000', since)
      .toArray()

    let totalMatchFrags = 0
    let totalMatchRounds = 0
    for (const m of matchRows) {
      totalMatchFrags += m.total_frags || 0
      totalMatchRounds += m.rounds || 0
      modeCounts[m.mode] = (modeCounts[m.mode] || 0) + 1
      const ms = mapStats[m.map]
      if (ms) {
        ms.matches++
        ms.frags += m.total_frags || 0
        if (!roundsInEvents) ms.rounds += m.rounds || 0
        if (!totalPlants && m.plants) ms.plants += m.plants
        if (!totalDefuses && m.defuses) ms.defuses += m.defuses
        if (!totalDetonations && m.detonations) ms.detonations += m.detonations
      }
    }
    const historyCountRow = this.sql
      .exec('SELECT COUNT(*) AS n, COALESCE(SUM(frags), 0) AS frags FROM history WHERE at >= ?', since)
      .toArray()[0]

    // 4. All Profiles + Rank Distribution + Session Enrichment
    const profileRows = this.sql
      .exec(
        'SELECT * FROM profiles ORDER BY rp DESC, matches DESC, updated_at DESC LIMIT 250'
      )
      .toArray()
    const totalProfilesRow = this.sql.exec('SELECT COUNT(*) AS n FROM profiles').toArray()[0]
    const totalProfiles = totalProfilesRow?.n || profileRows.length

    // Index latest session metadata per player_key
    const latestSessByPlayer = new Map()
    const allPlayerSess = this.sql
      .exec(
        `SELECT player_key, COUNT(*) AS sess_count, SUM(duration_sec) AS total_sec,
                MAX(last_seen_at) AS last_seen, MIN(started_at) AS first_seen,
                AVG(CASE WHEN avg_fps > 0 THEN avg_fps END) AS avg_fps,
                MIN(CASE WHEN min_fps > 0 THEN min_fps END) AS min_fps,
                MAX(device) AS device, MAX(country) AS country, MAX(os) AS os, MAX(browser) AS browser
         FROM analytics_sessions
         WHERE player_key != ''
         GROUP BY player_key`
      )
      .toArray()
    for (const ps of allPlayerSess) latestSessByPlayer.set(ps.player_key, ps)

    const onlineNames = new Set((presence?.onlineList || []).map((u) => u.name.toLowerCase()))
    const rankCounts = {}
    for (const t of RANK_TIERS) rankCounts[t.id] = { id: t.id, name: t.name, color: t.color, count: 0 }
    let newPlayers = 0
    let returningPlayers = 0

    const players = profileRows.map((row) => {
      const rank = rankForRp(row.rp)
      const peakRank = rankForRp(row.peak_rp)
      if (rankCounts[rank.id]) rankCounts[rank.id].count++
      const sess = latestSessByPlayer.get(row.key)
      const firstSeen = sess?.first_seen || row.updated_at
      const lastSeen = Math.max(sess?.last_seen || 0, row.updated_at || 0)
      if (since > 0 && lastSeen >= since) {
        if (firstSeen >= since) newPlayers++
        else returningPlayers++
      } else if (since === 0) {
        if ((sess?.sess_count || 0) > 1 || row.matches > 1) returningPlayers++
        else newPlayers++
      }
      const winRate = row.matches > 0 ? Math.round((row.wins / row.matches) * 100) : 0
      const kd = Number((row.frags / Math.max(1, row.deaths)).toFixed(2))
      return {
        key: row.key,
        shortKey: row.key.slice(0, 8),
        name: row.name,
        rp: row.rp,
        peakRp: row.peak_rp,
        rankId: rank.id,
        rankLabel: rank.label,
        rankColor: rank.color,
        peakRankLabel: peakRank.label,
        wins: row.wins,
        losses: row.losses,
        draws: row.draws,
        winRate,
        frags: row.frags,
        deaths: row.deaths,
        kd,
        matches: row.matches,
        loadout: { finish: row.finish, reticle: row.reticle, title: row.title },
        sessions: sess?.sess_count || 0,
        playtimeSec: sess?.total_sec || 0,
        avgFps: sess?.avg_fps ? Math.round(sess.avg_fps) : 0,
        minFps: sess?.min_fps ? Math.round(sess.min_fps) : 0,
        device: sess?.device || '—',
        os: sess?.os || '—',
        browser: sess?.browser || '—',
        country: sess?.country || '—',
        firstSeen,
        lastSeen,
        online: onlineNames.has(row.name.toLowerCase())
      }
    })

    // 5. Time Series (Hourly for 24h, Daily for 7d/30d/all)
    const timeseries = []
    if (validRange === '24h') {
      const buckets = new Map()
      for (let i = 23; i >= 0; i--) {
        const ts = now - i * 3600 * 1000
        const k = hourKey(ts)
        buckets.set(k, { label: k.slice(11, 16), sessions: 0, players: new Set(), matches: 0, rounds: 0, fpsSum: 0, fpsN: 0 })
      }
      for (const s of sessRows) {
        const b = buckets.get(hourKey(s.started_at))
        if (b) {
          b.sessions++
          b.players.add(s.player_key || s.session_id)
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
      const days = validRange === '7d' ? 7 : 30
      const buckets = new Map()
      for (let i = days - 1; i >= 0; i--) {
        const k = dayKey(now - i * 86400 * 1000)
        buckets.set(k, { label: k.slice(5), day: k, sessions: 0, players: new Set(), matches: 0, rounds: 0, fpsSum: 0, fpsN: 0 })
      }
      const dailyRows = this.sql
        .exec('SELECT * FROM analytics_daily WHERE day >= ? ORDER BY day ASC', dayKey(now - days * 86400 * 1000))
        .toArray()
      for (const d of dailyRows) {
        const b = buckets.get(d.day)
        if (b) {
          b.sessions = Math.max(b.sessions, d.sessions || 0)
          b.matches = Math.max(b.matches, d.matches || 0)
          b.rounds = Math.max(b.rounds, d.rounds || 0)
          b.fpsSum += d.fps_sum || 0
          b.fpsN += d.fps_count || 0
        }
      }
      for (const s of sessRows) {
        const b = buckets.get(dayKey(s.started_at))
        if (b) b.players.add(s.player_key || s.session_id)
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

    // Build Core Conversion Funnel
    const buildFunnel = (steps) => {
      const top = Math.max(1, steps[0]?.count || 0)
      return steps.map((st, i) => {
        const prev = i === 0 ? st.count : steps[i - 1].count
        const stepRate = prev > 0 ? Math.round((st.count / prev) * 1000) / 10 : 0
        const overallRate = steps[0].count > 0 ? Math.round((st.count / top) * 1000) / 10 : 0
        return {
          ...st,
          stepRate: i === 0 ? (st.count > 0 ? 100 : 0) : stepRate,
          overallRate,
          dropoff: i === 0 ? 0 : Math.max(0, prev - st.count)
        }
      })
    }

    const coreFunnel = buildFunnel([
      { id: 'landed', label: 'Session Landed', count: totalSessions },
      { id: 'home', label: 'Arena Home Reached', count: fHome },
      { id: 'queue_room', label: 'Queued / Entered Room', count: fQueueOrRoom },
      { id: 'match_start', label: 'Match Started', count: fMatchStart },
      { id: 'round_done', label: 'Completed 1+ Round', count: fRoundDone },
      { id: 'match_done', label: 'Completed Full Match', count: fMatchDone }
    ])

    const avgFps = fpsWeightTotal > 0 ? Math.round((fpsWeightedSum / fpsWeightTotal) * 10) / 10 : 0
    const lowFpsCount = fpsBuckets.low
    const fpsBucketTotal = fpsBuckets.low + fpsBuckets.mid + fpsBuckets.high + fpsBuckets.ultra
    const lowFpsShare = fpsBucketTotal > 0 ? Math.round((lowFpsCount / fpsBucketTotal) * 1000) / 10 : 0

    const mapTotalMatches = Math.max(
      1,
      Object.values(mapStats).reduce((sum, m) => sum + m.matches, 0)
    )
    const maps = Object.values(mapStats).map((m) => {
      const decided = m.atkWins + m.defWins
      return {
        map: m.map,
        matches: m.matches,
        sharePct: Math.round((m.matches / mapTotalMatches) * 100),
        rounds: m.rounds,
        atkWinPct: decided > 0 ? Math.round((m.atkWins / decided) * 100) : 50,
        defWinPct: decided > 0 ? 100 - Math.round((m.atkWins / decided) * 100) : 50,
        avgRoundSec: m.rounds > 0 && m.roundSecSum > 0 ? Math.round(m.roundSecSum / m.rounds) : 0,
        plants: m.plants,
        defuses: m.defuses,
        detonations: m.detonations,
        avgFps: m.fpsCount > 0 ? Math.round(m.fpsSum / m.fpsCount) : 0,
        frags: m.frags
      }
    })

    const topEntries = (obj, limit = 8) =>
      Object.entries(obj)
        .sort((a, b) => b[1] - a[1])
        .slice(0, limit)
        .map(([label, count]) => ({ label, count }))

    const queueStarted = Math.max(queueStartedClient, queueStartedServer)
    const queueMatched = Math.max(queueMatchedClient, queueMatchedServer)
    const matchesTotal = Math.max(matchRows.length, historyCountRow?.n || 0)
    const roundsTotal = Math.max(totalMatchRounds, roundsInEvents)
    const fragsTotal = Math.max(totalMatchFrags, historyCountRow?.frags || 0)

    return {
      generatedAt: now,
      range: validRange,
      since,
      presence: presence || {
        activeUsers: 0,
        activePlayers: 0,
        inQueue: { competitive: 0, friendly: 0 },
        activeMatches: 0,
        liveMatches: [],
        onlineList: []
      },
      kpis: {
        totalProfiles,
        activeSessions: totalSessions,
        uniquePlayers: Math.max(activePlayerKeys.size, totalSessions),
        dau,
        wau,
        mau,
        newPlayers,
        returningPlayers,
        matchesPlayed: matchesTotal,
        roundsPlayed: roundsTotal,
        totalFrags: fragsTotal,
        avgSessionSec: totalSessions > 0 ? Math.round(durSum / totalSessions) : 0,
        avgQueueWaitSec: queueWaitCount > 0 ? Math.round((queueWaitSum / queueWaitCount) * 10) / 10 : 0,
        avgFps,
        lowFpsShare,
        totalPlants,
        totalDefuses,
        totalDetonations,
        marketOpens,
        eventsInRange: evRows.length
      },
      funnels: {
        core: coreFunnel,
        matchmaking: {
          started: queueStarted,
          matched: queueMatched,
          cancelled: queueCancelled,
          matchRate: queueStarted > 0 ? Math.round((queueMatched / queueStarted) * 1000) / 10 : 0,
          avgWaitSec: queueWaitCount > 0 ? Math.round((queueWaitSum / queueWaitCount) * 10) / 10 : 0
        },
        objectives: {
          plants: totalPlants,
          defuses: totalDefuses,
          detonations: totalDetonations,
          defuseRate:
            totalPlants > 0 ? Math.round((totalDefuses / Math.max(1, totalDefuses + totalDetonations)) * 100) : 0
        }
      },
      timeseries,
      maps,
      modes: topEntries(modeCounts, 8),
      weapons: topEntries(weaponBuys, 12),
      grenades: grenadeThrows,
      ranks: Object.values(rankCounts),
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
      recentMatches: matchRows.slice(0, 50).map((m) => ({
        id: m.id,
        at: m.at,
        roomCode: m.room_code,
        map: m.map,
        mode: m.mode,
        source: m.source,
        score: m.score,
        winner: m.winner,
        rounds: m.rounds,
        durationSec: m.duration_sec,
        humans: m.humans,
        bots: m.bots,
        plants: m.plants,
        defuses: m.defuses,
        detonations: m.detonations,
        totalFrags: m.total_frags,
        players: parseJson(m.players_json, [])
      })),
      recentEvents: evRows.slice(0, 120).map((e) => ({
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
        meta: parseJson(e.meta, {})
      }))
    }
  }

  getPlayerDetail(key) {
    const cleanKey = str(key, 64)
    if (!cleanKey) return null
    const row = this.sql.exec('SELECT * FROM profiles WHERE key = ?', cleanKey).toArray()[0]
    if (!row) return null
    const rank = rankForRp(row.rp)
    const peakRank = rankForRp(row.peak_rp)
    const loadout = sanitizeLoadout(
      { finish: row.finish, reticle: row.reticle, title: row.title },
      row.peak_rp
    )
    const history = this.sql
      .exec(
        'SELECT mode, won, score, frags, deaths, opp_rp AS oppRp, rp_before AS rpBefore, rp_after AS rpAfter, delta, at FROM history WHERE player_key = ? ORDER BY id DESC LIMIT 50',
        cleanKey
      )
      .toArray()
    const seasonResults = this.sql
      .exec(
        `SELECT sr.season_id AS seasonId, sr.final_pos AS finalPos, sr.final_rp AS finalRp,
                sr.rank_label AS rankLabel, sr.wins, sr.losses, sr.kd, sr.prize_usd AS prizeUsd,
                sr.reward_label AS rewardLabel, sr.settled_at AS settledAt
         FROM season_rewards sr WHERE sr.player_key = ? ORDER BY sr.season_id DESC LIMIT 12`,
        cleanKey
      )
      .toArray()
    const sessions = this.sql
      .exec(
        'SELECT * FROM analytics_sessions WHERE player_key = ? ORDER BY started_at DESC LIMIT 30',
        cleanKey
      )
      .toArray()
    const events = this.sql
      .exec(
        'SELECT id, at, event, source, map, mode, value, meta FROM analytics_events WHERE player_key = ? ORDER BY at DESC LIMIT 100',
        cleanKey
      )
      .toArray()
      .map((e) => ({ ...e, meta: parseJson(e.meta, {}) }))

    const mapTally = {}
    const weaponTally = {}
    let playtimeSec = 0,
      fpsSum = 0,
      fpsN = 0,
      minFps = 0
    for (const s of sessions) {
      playtimeSec += s.duration_sec || 0
      if (s.last_map) mapTally[s.last_map] = (mapTally[s.last_map] || 0) + 1
      if (s.avg_fps > 0) {
        fpsSum += s.avg_fps
        fpsN++
      }
      if (s.min_fps > 0) minFps = minFps ? Math.min(minFps, s.min_fps) : s.min_fps
    }
    for (const e of events) {
      if (e.map) mapTally[e.map] = (mapTally[e.map] || 0) + 1
      if (e.event === 'weapon_buy' && e.meta?.weapon) {
        weaponTally[e.meta.weapon] = (weaponTally[e.meta.weapon] || 0) + 1
      }
    }
    const favoriteMap = Object.entries(mapTally).sort((a, b) => b[1] - a[1])[0]?.[0] || '—'
    const favoriteWeapon = Object.entries(weaponTally).sort((a, b) => b[1] - a[1])[0]?.[0] || '—'

    return {
      profile: {
        key: row.key,
        name: row.name,
        rp: row.rp,
        peakRp: row.peak_rp,
        rank,
        peakRank,
        wins: row.wins,
        losses: row.losses,
        draws: row.draws,
        winRate: row.matches > 0 ? Math.round((row.wins / row.matches) * 100) : 0,
        frags: row.frags,
        deaths: row.deaths,
        kd: Number((row.frags / Math.max(1, row.deaths)).toFixed(2)),
        matches: row.matches,
        loadout,
        unlocked: unlockedRewards(row.peak_rp),
        updatedAt: row.updated_at
      },
      summary: {
        sessions: sessions.length,
        playtimeSec,
        avgFps: fpsN ? Math.round(fpsSum / fpsN) : 0,
        minFps: minFps ? Math.round(minFps) : 0,
        favoriteMap,
        favoriteWeapon,
        lastDevice: sessions[0]?.device || '—',
        lastOs: sessions[0]?.os || '—',
        lastBrowser: sessions[0]?.browser || '—',
        lastCountry: sessions[0]?.country || '—',
        lastScreen: sessions[0]?.screen || '—'
      },
      history,
      seasonResults,
      sessions,
      events
    }
  }

  exportCsv(overview) {
    const header = [
      'Callsign',
      'PlayerKey',
      'Rank',
      'RP',
      'PeakRP',
      'Matches',
      'Wins',
      'Losses',
      'Draws',
      'WinRatePct',
      'Frags',
      'Deaths',
      'KD',
      'Sessions',
      'PlaytimeSec',
      'AvgFPS',
      'MinFPS',
      'Device',
      'OS',
      'Browser',
      'Country',
      'Finish',
      'Reticle',
      'Title',
      'LastSeenISO'
    ]
    const lines = [header.join(',')]
    for (const p of overview.players || []) {
      lines.push(
        [
          p.name,
          p.key,
          p.rankLabel,
          p.rp,
          p.peakRp,
          p.matches,
          p.wins,
          p.losses,
          p.draws,
          p.winRate,
          p.frags,
          p.deaths,
          p.kd,
          p.sessions,
          p.playtimeSec,
          p.avgFps,
          p.minFps,
          p.device,
          p.os,
          p.browser,
          p.country,
          p.loadout?.finish || '',
          p.loadout?.reticle || '',
          p.loadout?.title || '',
          p.lastSeen ? new Date(p.lastSeen).toISOString() : ''
        ]
          .map(csvCell)
          .join(',')
      )
    }
    return lines.join('\n')
  }
}
