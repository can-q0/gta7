import { DurableObject } from 'cloudflare:workers'
import {
  DEFAULT_KNIFE_ID,
  DEFAULT_PRIMARY,
  STEP,
  addFighter,
  canWalk,
  configureSquads,
  advanceMatch,
  applyInput,
  forceStart,
  guns,
  newMatch,
  nextCompetitiveFillAt,
  replaceBotForHuman,
  sanitizeKnife,
  startMatch,
  selectPrimary,
  selectKnife,
  removeFighter,
  validGrenadeType
} from '../shared/arena.js'
import { rankForRp } from '../shared/ranking.js'
import { dailyLimitErrorMessage } from '../shared/premium.js'
import { ArenaBots } from '../shared/arena-bots.js'
import { validPlayerKey } from './match-hub.js'

const legacyModel = { 4: 2, 5: 0, 6: 3, 7: 3, 8: 3, 9: 1 }
const tickMs = STEP * 1000
function validInput(c) {
  return (
    c &&
    Number.isSafeInteger(c.seq) &&
    c.seq > 0 &&
    Number.isSafeInteger(c.round) &&
    Number.isFinite(c.yaw) &&
    Math.abs(c.yaw) <= Math.PI + 0.01 &&
    Number.isFinite(c.pitch) &&
    Math.abs(c.pitch) <= 1.4 &&
    [c.forward, c.side].every((n) => Number.isFinite(n) && Math.abs(n) <= 1) &&
    [c.fire, c.reload, c.focus, c.jump].every((v) => typeof v === 'boolean') &&
    (c.crouch === undefined || typeof c.crouch === 'boolean') &&
    (c.drive === undefined || typeof c.drive === 'boolean') &&
    (c.up === undefined || typeof c.up === 'boolean') &&
    (c.down === undefined || typeof c.down === 'boolean') &&
    (c.interact === undefined || typeof c.interact === 'boolean') &&
    (c.throwNade === undefined || c.throwNade === null || validGrenadeType(c.throwNade)) &&
    (c.lob === undefined || typeof c.lob === 'boolean') &&
    (c.gun === 0 || c.gun === 1 || c.gun === 2)
  )
}

export class ArenaRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    this.sql = ctx.storage.sql
    const exists = this.sql
      .exec("SELECT name FROM sqlite_master WHERE name='match'")
      .toArray().length
    this.match = exists
      ? JSON.parse(this.sql.exec('SELECT data FROM match WHERE id=1').one().data)
      : null
    const metaExists = this.sql
      .exec("SELECT name FROM sqlite_master WHERE name='meta'")
      .toArray().length
    this.meta = metaExists
      ? JSON.parse(this.sql.exec('SELECT data FROM meta WHERE id=1').one().data)
      : {}
    this.peers = new Map()
    this.spectators = new Map()
    this.spectatorsPeak = 0
    this.bots = new ArenaBots()
    const now = Date.now()
    for (const ws of ctx.getWebSockets()) {
      const att = ws.deserializeAttachment()
      if (att?.id && ws.readyState === 1) {
        if (att.spectate) this.attachSpectator(att.id, ws)
        else this.attach(att.id, ws, now)
      }
    }
    if (this.match) {
      for (const p of [...this.match.players]) {
        if (!p.bot && !this.peers.has(p.id)) removeFighter(this.match, p.id, now)
        else p.ready = true
      }
      this.match.hostId ??= this.match.players.find((p) => !p.bot)?.id
      this.scheduleBots()
    }
    this.lastSave = this.lastFrame = 0
    this.settling = false
  }
  hub() {
    return this.env?.HUB ? this.env.HUB.getByName('global') : null
  }
  matchRef() {
    const code = this.meta?.code || this.match?.publicCode || 'arena'
    const seq = Number(this.meta?.matchSeq) || 1
    return `room:${code}:${seq}`
  }
  recordDailyMatchesForActiveHumans(now = Date.now()) {
    const hub = this.hub()
    if (!hub || !this.match) return
    const ref = this.matchRef()
    const mode = this.match.mode || 'friendly'
    const humans = this.match.players.filter((p) => !p.bot && validPlayerKey(p.key))
    if (!humans.length) return
    this.ctx.waitUntil(
      Promise.all(
        humans.map((p) =>
          hub.consumeDailyMatch(p.key, { mode, matchRef: ref, now }).catch(() => {})
        )
      )
    )
  }
  reportToHub() {
    const hub = this.hub()
    const code = this.meta?.code || this.match?.publicCode
    if (!hub || !code) return
    const humans = this.match ? this.match.players.filter((p) => !p.bot) : []
    const avgRp = humans.length
      ? Math.round(humans.reduce((sum, p) => sum + (p.rp ?? 1000), 0) / humans.length)
      : 1000
    const info =
      this.match && humans.length
        ? {
            mode: this.match.mode || 'friendly',
            map: this.match.map || 'drydock',
            phase: this.match.phase,
            players: this.match.players.length,
            humans: humans.length,
            avgRp,
            publicMatch: !!(this.meta?.publicMatch || this.match.publicCode),
            roster: humans.map((p) => ({ key: p.key, name: p.name, rp: p.rp }))
          }
        : null
    this.ctx.waitUntil(
      hub.reportRoom(code, info).catch(() => {
        /* ignore transient hub reporting error */
      })
    )
  }
  async settleIfNeeded(now) {
    if (!this.match || this.match.phase !== 'finished' || this.settling) return false
    const hub = this.hub()
    if (!hub) return false
    const needRanked = this.match.mode === 'competitive' && !this.match.settlement
    const needTelemetry = !this.match.telemetryLogged
    if (!needRanked && !needTelemetry) return false
    this.settling = true
    try {
      const rpBeforeMap = new Map(this.match.players.map((p) => [p.id, p.rp || 1000]))
      if (needRanked) {
        const settlements = await hub.recordCompetitiveMatch({
          code: this.meta?.code || '',
          score: this.match.score,
          winner: this.match.winner,
          players: this.match.players.map((p) => ({
            id: p.id,
            key: p.key,
            name: p.name,
            team: p.team,
            rp: p.rp,
            frags: p.frags,
            deaths: p.deaths,
            elimRpSum: p.elimRpSum || 0,
            elimCount: p.elimCount || 0,
            isBot: !!p.bot
          }))
        })
        this.match.settlement = settlements
        for (const p of this.match.players) {
          const s = settlements?.[p.id]
          if (s && Number.isFinite(s.afterRp)) {
            p.rp = s.afterRp
            const r = rankForRp(p.rp)
            p.rank = r.label
            p.tier = r.id
          }
        }
      }
      if (needTelemetry) {
        this.match.telemetryLogged = true
        const createdAt = this.meta?.createdAt || this.match.roundStarted || now
        const durationSec = Math.max(0, Math.round((now - createdAt) / 1000))
        await hub
          .recordMatchTelemetry({
            code: this.meta?.code || '',
            map: this.match.map || 'drydock',
            mode: this.match.mode || 'friendly',
            score: this.match.score,
            winner: this.match.winner,
            rounds: this.match.round || 0,
            createdAt,
            startedAt: this.match.matchStartedAt || createdAt,
            durationSec,
            terminationReason: 'completed',
            spectatorsPeak: Math.max(this.spectatorsPeak || 0, this.spectators?.size || 0),
            players: this.match.players.map((p) => {
              const s = this.match.settlement?.[p.id]
              const rpBefore = rpBeforeMap.get(p.id) ?? p.rp ?? 1000
              const rpAfter = s?.afterRp ?? p.rp ?? rpBefore
              return {
                key: p.key || '',
                name: p.name || '',
                team: p.team,
                rp: rpAfter,
                rpBefore,
                rpAfter,
                delta: s?.delta ?? rpAfter - rpBefore,
                frags: p.frags || 0,
                deaths: p.deaths || 0,
                isBot: !!p.bot
              }
            })
          })
          .catch(() => {})
      }
      this.save(now)
      return true
    } finally {
      this.settling = false
    }
  }
  attach(id, ws, now) {
    const att = ws.deserializeAttachment()
    this.peers.set(id, {
      ws,
      arsenal: !!att?.arsenal,
      playerKey: att?.playerKey || '',
      unlockedKnives: new Set(
        Array.isArray(att?.unlockedKnives) && att.unlockedKnives.length
          ? att.unlockedKnives
          : [DEFAULT_KNIFE_ID]
      ),
      isAdmin: Boolean(att?.isAdmin),
      isPremium: Boolean(att?.isPremium),
      premiumSystemEnabled: att?.premiumSystemEnabled !== false,
      at: now,
      budget: 3 * tickMs,
      rateAt: now,
      count: 0
    })
  }
  attachSpectator(id, ws) {
    this.spectators.set(id, {
      ws,
      arsenal: !!ws.deserializeAttachment()?.arsenal
    })
    this.spectatorsPeak = Math.max(this.spectatorsPeak || 0, this.spectators.size)
  }
  arenaPayload(now, events = []) {
    const competitive = this.match.mode === 'competitive'
    // In competitive matches, strip bot flags with a shallow clone so V8 uses native fast JSON.stringify.
    const matchOut = competitive
      ? {
          ...this.match,
          compWaves: undefined,
          players: this.match.players.map((p) => {
            if (p.bot === undefined) return p
            const { bot: _b, ...rest } = p
            return rest
          })
        }
      : this.match
    return { t: 'arena', now, match: matchOut, events, spectators: this.spectators.size }
  }
  async create(publicCode = null, map, options = {}) {
    if (this.match) return false
    this.sql.exec('CREATE TABLE IF NOT EXISTS match(id INTEGER PRIMARY KEY, data TEXT NOT NULL)')
    this.sql.exec('CREATE TABLE IF NOT EXISTS meta(id INTEGER PRIMARY KEY, data TEXT NOT NULL)')
    this.match = newMatch(map, options)
    this.match.publicCode = publicCode
    this.meta = {
      code: options?.code || publicCode || '',
      createdAt: Date.now(),
      matchSeq: 1,
      autoStart: !!options?.autoStart,
      expectedCount: Number(options?.expectedCount) || 0,
      teamMap: options?.teamMap || {},
      publicMatch: !!(options?.publicMatch || publicCode)
    }
    this.sql.exec('INSERT OR REPLACE INTO meta(id,data) VALUES(1,?)', JSON.stringify(this.meta))
    this.save(Date.now())
    await this.schedule()
    return true
  }
  save(now) {
    clearTimeout(this.pendingSave)
    this.pendingSave = null
    this.sql.exec('INSERT OR REPLACE INTO match(id,data) VALUES(1,?)', JSON.stringify(this.match))
    this.lastSave = now
  }
  schedule() {
    // Round clocks and competitive bot-fill timers also run when every tab is in the background.
    // Batched input can end a round between milliseconds. Wake on or after the earliest deadline.
    const roundAt = Math.ceil(this.match.until) || 0
    const fillAt = Math.ceil(nextCompetitiveFillAt(this.match)) || 0
    const deadline = roundAt && fillAt ? Math.min(roundAt, fillAt) : roundAt || fillAt
    return deadline ? this.ctx.storage.setAlarm(deadline) : this.ctx.storage.deleteAlarm()
  }
  scheduleBots() {
    const boatMoving =
      this.match.boat &&
      (this.match.boat.sinking ||
        (this.match.boat.manual && !this.match.boat.driver && Math.abs(this.match.boat.speed) > 0.05))
    const bombActive = this.match.bomb?.state === 'planted'
    const heliActive =
      this.match.heli &&
      (this.match.heli.destroyed ||
        this.match.heli.extracted ||
        (!this.match.heli.pilot && this.match.heli.y > 0.05) ||
        bombActive)
    const nadesActive = !!(this.match.grenades?.length || this.match.smokes?.length)
    const active =
      this.peers.size &&
      canWalk(this.match) &&
      (this.match.players.some((p) => p.bot && p.hp) ||
        boatMoving ||
        heliActive ||
        bombActive ||
        nadesActive)
    if (!active) {
      clearTimeout(this.botTimer)
      this.botTimer = null
      this.botTime = null
      return
    }
    if (this.botTimer) return
    this.botTime ??= Date.now()
    this.botTimer = setTimeout(
      async () => {
        this.botTimer = null
        const now = Date.now(),
          before = this.match.phase,
          events = []
        // Two simulation steps per broadcast. Limit catch-up after a delayed callback.
        this.botTime = Math.max(this.botTime, now - 4 * tickMs)
        while (this.botTime + tickMs <= now) {
          this.botTime += tickMs
          advanceMatch(this.match, this.botTime, events)
          this.bots.step(this.match, this.botTime, events)
        }
        if (before !== this.match.phase) {
          if ((before === 'lobby' || before === 'finished') && this.match.phase !== 'finished') {
            this.recordDailyMatchesForActiveHumans(now)
          }
          if (this.match.phase === 'finished') await this.settleIfNeeded(now)
          this.save(now)
          this.reportToHub()
          this.ctx.waitUntil(this.schedule())
        } else if (
          now - this.lastSave >= 2000 ||
          events.some((e) => e.out || e.hits?.some((h) => h.out))
        )
          this.save(now)
        this.frame(now, events)
      },
      Math.max(1, Math.ceil(this.botTime + 2 * tickMs - Date.now()))
    )
  }
  async alarm() {
    if (!this.match) return
    const now = Date.now()
    if (!this.peers.size) {
      // A previously scheduled idle alarm may wake an older room. Keep its invite usable.
      this.save(now)
      this.reportToHub()
      await this.publishListing(now)
      return
    }
    const before = this.match.phase,
      beforeCount = this.match.players.length,
      events = []
    advanceMatch(this.match, now, events)
    if ((before === 'lobby' || before === 'finished') && this.match.phase !== before && this.match.phase !== 'finished') {
      this.recordDailyMatchesForActiveHumans(now)
    }
    if (before !== 'finished' && this.match.phase === 'finished') await this.settleIfNeeded(now)
    this.save(now)
    this.frame(now, events)
    if (before !== this.match.phase || beforeCount !== this.match.players.length) this.reportToHub()
    await this.schedule()
  }
  async fetch(request) {
    const [client, ws] = Object.values(new WebSocketPair())
    this.ctx.acceptWebSocket(ws)
    const now = Date.now()
    const url = new URL(request.url)
    const pathCode = url.pathname.split('/')[3] || ''
    if (pathCode && this.meta && !this.meta.code) {
      this.meta.code = pathCode
      if (this.match)
        this.sql.exec('INSERT OR REPLACE INTO meta(id,data) VALUES(1,?)', JSON.stringify(this.meta))
    }
    if (this.match) advanceMatch(this.match, now)
    if (this.match?.map === 'breakwater' && url.searchParams.get('maps') !== '4') {
      ws.close(4004, 'Refresh the game to join Breakwater.')
      return new Response(null, { status: 101, webSocket: client })
    }
    if (url.searchParams.get('spectate') === '1') {
      if (!this.match) {
        ws.close(4004, 'Room not found.')
      } else if (this.spectators.size >= 16) {
        ws.close(4003, 'Spectator slots are full.')
      } else {
        const specId = 'spec-' + crypto.randomUUID()
        const arsenal = url.searchParams.get('arsenal') === '2'
        ws.serializeAttachment({ id: specId, spectate: true, arsenal })
        this.attachSpectator(specId, ws)
        ws.send(JSON.stringify({ t: 'welcome', id: specId, spectating: true }))
        const payload = this.arenaPayload(now)
        ws.send(
          arsenal
            ? JSON.stringify(payload)
            : JSON.stringify(payload, (k, v) =>
                k === 'primary' || k === 'weapon' ? (legacyModel[v] ?? v) : v
              )
        )
      }
      return new Response(null, { status: 101, webSocket: client })
    }
    const key = url.searchParams.get('key') || ''
    const rawName = url.searchParams.get('name') || ''
    let fighterMeta = {}
    let requestedName = rawName
    let requestedTeam
    let playerUnlockedKnives = [DEFAULT_KNIFE_ID]
    let playerIsAdmin = false
    let playerIsPremium = false
    let playerPremiumSystemEnabled = true
    if (this.match && validPlayerKey(key)) {
      const hub = this.hub()
      if (hub) {
        try {
          const allowance = await hub.getDailyMatchAllowance(key, { matchRef: this.matchRef(), now })
          if (allowance && !allowance.allowed) {
            ws.close(4029, dailyLimitErrorMessage(allowance))
            return new Response(null, { status: 101, webSocket: client })
          }
          const profile = await hub.getProfile(key, rawName)
          if (profile) {
            requestedName = rawName || profile.name
            requestedTeam = this.meta?.teamMap?.[profile.key]
            if (Array.isArray(profile.unlockedKnives) && profile.unlockedKnives.length) {
              playerUnlockedKnives = profile.unlockedKnives
            }
            playerIsAdmin = Boolean(profile.isAdmin)
            playerIsPremium = Boolean(profile.isPremium)
            playerPremiumSystemEnabled = profile.premiumSystemEnabled !== false
            fighterMeta = {
              key: profile.key,
              rp: profile.rp,
              finish: profile.loadout.finish,
              knife: profile.loadout.knife,
              primary: DEFAULT_PRIMARY,
              title: profile.loadout.title
            }
          }
        } catch {
          fighterMeta = { key }
        }
      } else {
        fighterMeta = { key }
      }
    }
    if (this.match?.mode === 'competitive') {
      // Balance incoming humans onto the team with fewer humans and replace a bot if needed.
      if (requestedTeam == null) {
        const h0 = this.match.players.filter((q) => !q.bot && q.team === 0).length
        const h1 = this.match.players.filter((q) => !q.bot && q.team === 1).length
        requestedTeam = h0 <= h1 ? 0 : 1
      }
      const teamCount = this.match.players.filter((q) => q.team === requestedTeam).length
      if (teamCount >= 4 || this.match.players.length >= 8) {
        replaceBotForHuman(this.match, requestedTeam, now)
      }
    }
    const p =
      this.match &&
      addFighter(this.match, crypto.randomUUID(), now, requestedName, requestedTeam, fighterMeta)
    if (!p) ws.close(this.match ? 4003 : 4004, this.match ? 'Room is full.' : 'Room not found.')
    else {
      ws.serializeAttachment({
        id: p.id,
        arsenal: url.searchParams.get('arsenal') === '2',
        playerKey: validPlayerKey(key) ? key : '',
        unlockedKnives: playerUnlockedKnives,
        isAdmin: playerIsAdmin,
        isPremium: playerIsPremium,
        premiumSystemEnabled: playerPremiumSystemEnabled
      })
      this.attach(p.id, ws, now)
      if (this.match.mode === 'competitive' && this.match.compFill && this.match.compStartedAt == null) {
        this.match.compStartedAt = now
      }
      const humans0 = this.match.players.some((q) => !q.bot && q.team === 0)
      const humans1 = this.match.players.some((q) => !q.bot && q.team === 1)
      let startedNow = false
      if (
        this.match.phase === 'lobby' &&
        ((this.meta?.autoStart &&
          this.match.players.length >= Math.max(2, this.meta.expectedCount || 2) &&
          this.match.players.some((q) => q.team === 0) &&
          this.match.players.some((q) => q.team === 1)) ||
          (this.match.mode === 'competitive' && humans0 && humans1))
      ) {
        forceStart(this.match, now)
        this.meta.autoStart = false
        startedNow = true
      }
      if (startedNow || (this.match.phase !== 'lobby' && this.match.phase !== 'finished')) {
        this.recordDailyMatchesForActiveHumans(now)
      }
      this.save(now)
      ws.send(JSON.stringify({ t: 'welcome', id: p.id }))
      this.frame(now)
      this.reportToHub()
      this.ctx.waitUntil(this.schedule())
    }
    return new Response(null, { status: 101, webSocket: client })
  }
  async publishListing(now) {
    if (!this.match?.publicCode) return
    const count = this.peers.size ? this.match.players.length : 0
    const bots = this.match.players.filter((p) => p.bot).length
    const phase = this.match.phase
    const state = phase === 'lobby' ? 'Lobby' : phase === 'finished' ? 'Finished' : 'Running'
    const signature = [state, count, bots].join('/')
    if (this.listed === signature) return
    this.listed = signature
    const revision = Math.max(now, (this.match.listRevision || 0) + 1)
    this.match.listRevision = revision
    this.save(now)
    try {
      await this.env.ARENA_DIRECTORY.getByName('drydock').report(
        this.match.publicCode,
        state,
        count,
        revision,
        this.match.map,
        bots
      )
    } catch (error) {
      if (this.listed === signature) this.listed = null
      throw error
    }
  }
  frame(now, events = []) {
    this.scheduleBots()
    if (this.match.publicCode) this.ctx.waitUntil(this.publishListing(now))
    const payload = this.arenaPayload(now, events)
    const message = JSON.stringify(payload)
    let legacy
    const deliver = (group) => {
      for (const { ws, arsenal } of group) {
        if (ws.readyState !== 1) continue
        if (arsenal) ws.send(message)
        else {
          // Older tabs only have models for the original four weapon IDs.
          legacy ??= JSON.stringify(payload, (key, value) =>
            key === 'primary' || key === 'weapon' ? (legacyModel[value] ?? value) : value
          )
          ws.send(legacy)
        }
      }
    }
    deliver(this.peers.values())
    deliver(this.spectators.values())
    this.lastFrame = now
  }
  async webSocketMessage(ws, raw) {
    const att = ws.deserializeAttachment()
    if (att?.spectate) return
    const id = att?.id,
      peer = this.peers.get(id)
    if (!peer || !this.match || peer.ws !== ws) return
    const now = Date.now(),
      p = this.match.players.find((q) => q.id === id)
    if (!p) return
    if (now - peer.rateAt >= 1000) {
      peer.rateAt = now
      peer.count = 0
    }
    if (typeof raw !== 'string' || raw.length > 1800 || ++peer.count > 90) {
      ws.close(1008, 'Invalid input.')
      return
    }
    let m
    try {
      m = JSON.parse(raw)
    } catch {
      ws.close(1008, 'Invalid input.')
      return
    }
    const before = this.match.phase,
      beforeCount = this.match.players.length,
      events = []
    advanceMatch(this.match, now, events)
    if (m?.t === 'loadout') {
      let changed = false
      if (m.round === this.match.round && Number.isInteger(m.primary)) {
        const access = guns[m.primary]?.access
        if (access && peer.playerKey) {
          const hub = this.hub()
          if (hub) {
            try {
              const fresh = await hub.getProfile(peer.playerKey)
              if (fresh) {
                peer.isAdmin = Boolean(fresh.isAdmin)
                peer.isPremium = Boolean(fresh.isPremium)
                peer.premiumSystemEnabled = fresh.premiumSystemEnabled !== false
                if (Array.isArray(fresh.unlockedKnives) && fresh.unlockedKnives.length) {
                  peer.unlockedKnives = new Set(fresh.unlockedKnives)
                }
                ws.serializeAttachment({
                  id: p.id,
                  arsenal: peer.arsenal,
                  playerKey: peer.playerKey,
                  unlockedKnives: [...peer.unlockedKnives],
                  isAdmin: peer.isAdmin,
                  isPremium: peer.isPremium,
                  premiumSystemEnabled: peer.premiumSystemEnabled
                })
              }
            } catch {
              /* keep cached entitlements */
            }
          }
        }
        if (
          selectPrimary(this.match, p, m.primary, {
            isAdmin: peer.isAdmin,
            isPremium: peer.isPremium,
            premiumSystemEnabled: peer.premiumSystemEnabled
          })
        ) {
          changed = true
        }
      }
      if (typeof m.knife === 'string') {
        const wantKnife = sanitizeKnife(m.knife)
        let allowed = peer.unlockedKnives?.has(wantKnife) || wantKnife === DEFAULT_KNIFE_ID
        if (!allowed && peer.playerKey) {
          const hub = this.hub()
          if (hub) {
            try {
              const fresh = await hub.getProfile(peer.playerKey)
              if (fresh?.unlockedKnives) {
                peer.unlockedKnives = new Set(fresh.unlockedKnives)
                peer.isAdmin = Boolean(fresh.isAdmin)
                peer.isPremium = Boolean(fresh.isPremium)
                peer.premiumSystemEnabled = fresh.premiumSystemEnabled !== false
                ws.serializeAttachment({
                  id: p.id,
                  arsenal: peer.arsenal,
                  playerKey: peer.playerKey,
                  unlockedKnives: fresh.unlockedKnives,
                  isAdmin: peer.isAdmin,
                  isPremium: peer.isPremium,
                  premiumSystemEnabled: peer.premiumSystemEnabled
                })
                allowed = peer.unlockedKnives.has(wantKnife)
              }
            } catch {
              /* keep cached entitlements */
            }
          }
        }
        if (allowed && selectKnife(this.match, p, wantKnife)) {
          changed = true
        }
      }
      if (changed) {
        this.save(now)
        this.frame(now)
        if (before !== this.match.phase) this.ctx.waitUntil(this.schedule())
      }
      return
    }
    const squadsChanged = configureSquads(this.match, p, m, now)
    if (squadsChanged) {
      this.save(now)
      this.frame(now)
      if (before !== this.match.phase) this.ctx.waitUntil(this.schedule())
      return
    }
    if (m?.t === 'start' || (m?.t === 'ready' && typeof m.ready === 'boolean')) {
      const startingRematch = this.match.phase === 'finished'
      const nextSeq = startingRematch ? (Number(this.meta?.matchSeq) || 1) + 1 : Number(this.meta?.matchSeq) || 1
      const nextRef = `room:${this.meta?.code || this.match?.publicCode || 'arena'}:${nextSeq}`
      if ((this.match.phase === 'lobby' || startingRematch) && peer.playerKey) {
        const hub = this.hub()
        if (hub) {
          try {
            const allowance = await hub.getDailyMatchAllowance(peer.playerKey, { matchRef: nextRef, now })
            if (allowance && !allowance.allowed) {
              ws.close(4029, dailyLimitErrorMessage(allowance))
              return
            }
          } catch {
            /* allow start if hub check fails transiently */
          }
        }
      }
      // Older Drydock clients send a ready toggle for the same lobby action.
      const prevPhase = this.match.phase
      startMatch(this.match, p, now)
      if ((prevPhase === 'lobby' || prevPhase === 'finished') && this.match.phase !== prevPhase) {
        if (startingRematch) {
          this.meta.matchSeq = nextSeq
          this.sql.exec('INSERT OR REPLACE INTO meta(id,data) VALUES(1,?)', JSON.stringify(this.meta))
        }
        this.recordDailyMatchesForActiveHumans(now)
      }
    } else if (
      m?.t === 'input' &&
      Array.isArray(m.steps) &&
      m.steps.length > 0 &&
      m.steps.length <= 4 &&
      m.steps.every(validInput)
    ) {
      // Only time earned on the room clock can move a player. Packet arrival can be bursty.
      peer.budget = Math.min(8 * tickMs, peer.budget + Math.max(0, now - peer.at) * 1.03)
      peer.at = now
      let drove = false
      for (const [i, c] of m.steps.entries()) {
        if (c.seq <= p.ack) continue
        p.ack = c.seq
        if (c.drive) drove = true
        if (peer.budget + 0.001 < tickMs) continue
        peer.budget -= tickMs
        applyInput(this.match, p, c, now - (m.steps.length - i - 1) * tickMs, events)
      }
      if (drove) peer.lastDriveAt = now
    } else return
    this.bots.listen(this.match, events, now)
    const transition = before !== this.match.phase
    const rosterChanged = beforeCount !== this.match.players.length
    if (transition && this.match.phase === 'finished') {
      await this.settleIfNeeded(now)
    }
    if (
      transition ||
      rosterChanged ||
      events.some((e) => e.out || e.hits?.some((h) => h.out)) ||
      now - this.lastSave > 4000
    )
      this.save(now)
    else if (!this.pendingSave) {
      // Flush the last batch even if every player stops sending input before hibernation.
      this.pendingSave = setTimeout(() => this.save(Date.now()), Math.max(500, 4000 - (now - this.lastSave)))
    }
    if (transition || rosterChanged) {
      this.reportToHub()
      this.ctx.waitUntil(this.schedule())
    }
    const frameGap = p.driving || p.piloting ? 45 : 60
    const justDrove = peer.lastDriveAt === now
    if (transition || rosterChanged || justDrove || events.length || now - this.lastFrame >= frameGap)
      this.frame(now, events)
  }
  webSocketClose(ws, code) {
    const att = ws.deserializeAttachment()
    const id = att?.id
    if (att?.spectate) {
      if (this.spectators.get(id)?.ws === ws) this.spectators.delete(id)
      ws.close(code === 1000 ? 1000 : 1001)
      return
    }
    if (this.peers.get(id)?.ws === ws) {
      const now = Date.now()
      this.peers.delete(id)
      removeFighter(this.match, id, now)
      this.save(now)
      this.frame(now)
      this.reportToHub()
      this.ctx.waitUntil(this.schedule())
    }
    ws.close(code === 1000 ? 1000 : 1001)
  }
  webSocketError(ws) {
    this.webSocketClose(ws, 1001)
  }
}
