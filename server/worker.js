import { DurableObject } from 'cloudflare:workers'
import { act, disconnect, join, move, newWorld, privatePlayer, roomView, snapshot, tick } from './world.js'
import { RoomUpdates } from './room-updates.js'
import { capacity, cloudOrigin, protocol, siteOrigin, validCode } from '../shared/network.js'
import { renderAdminHtml } from './admin-page.js'
import { clerkConfig } from './clerk.js'
import { polarConfig, publicPolarConfig, verifyPolarWebhookSignature } from './polar.js'
import { extractRequestBotSignals } from '../shared/bot-detect.js'
export { ArenaDirectory } from './arena-directory.js'
export { ArenaRoom } from './arena-room.js'
export { MatchHub } from './match-hub.js'

const quietLifetime = 7 * 86400000
// Older browser builds allocate exactly four avatar meshes.
const legacyCapacity = 4
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const roomCode = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => alphabet[n % 32]).join('')
function allowedOrigin(req) {
  const origin = req.headers.get('Origin')
  const url = new URL(req.url)
  if (!origin || origin === url.origin || origin === siteOrigin || origin === cloudOrigin)
    return true
  return (
    ['localhost', '127.0.0.1'].includes(url.hostname) &&
    /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
  )
}
function corsHeaders(req) {
  return {
    'Cache-Control': 'no-store',
    Vary: 'Origin',
    'Access-Control-Allow-Origin': req.headers.get('Origin') || new URL(req.url).origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Token'
  }
}
function adminAuthorized(req, env, url) {
  const required = env?.ADMIN_TOKEN
  if (!required) return true
  const provided = req.headers.get('X-Admin-Token') || url.searchParams.get('token') || ''
  return provided === required
}
function bearerToken(req) {
  const auth = req.headers.get('Authorization') || ''
  const m = /^Bearer\s+([a-f0-9]{64})$/i.exec(auth.trim())
  return m ? m[1] : ''
}
function rawBearerToken(req) {
  const auth = req.headers.get('Authorization') || ''
  const m = /^Bearer\s+(\S+)$/i.exec(auth.trim())
  return m ? m[1] : ''
}
function json(req, value, status = 200) {
  return Response.json(value, { status, headers: corsHeaders(req) })
}
async function readJson(req, maxBytes = 4096) {
  try {
    const text = await req.text()
    if (!text) return {}
    if (text.length > maxBytes) return null
    const data = JSON.parse(text)
    return data && typeof data === 'object' && !Array.isArray(data) ? data : null
  } catch {
    return null
  }
}
export default {
  async fetch(req, env, ctx) {
    const reqStart = Date.now()
    const url = new URL(req.url)
    const path = url.pathname
    if ((path === '/admin' || path === '/admin/') && req.method === 'GET') {
      return new Response(renderAdminHtml(), {
        status: 200,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Robots-Tag': 'noindex, nofollow'
        }
      })
    }
    if (!path.startsWith('/api/')) return env.ASSETS.fetch(req)
    if (!allowedOrigin(req)) return new Response('Origin unavailable', { status: 403 })
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(req) })
    const collection = path.split('/')[2]
    if (collection === 'webhooks' && env.HUB) {
      if (path === '/api/webhooks/polar' && req.method === 'POST') {
        const rawBody = await req.text()
        const cfg = polarConfig(env)
        const verified = await verifyPolarWebhookSignature({
          rawBody,
          headers: req.headers,
          secret: cfg.webhookSecret
        })
        if (!verified.ok) {
          return json(req, { ok: false, error: verified.error }, verified.status || 403)
        }
        let event
        try {
          event = JSON.parse(rawBody)
        } catch {
          return json(req, { ok: false, error: 'Malformed Polar webhook JSON.' }, 400)
        }
        const hub = env.HUB.getByName('global')
        const out = await hub.handlePolarWebhookEvent({ eventId: verified.id, event })
        return json(req, out, out.status || 200)
      }
      return json(req, { error: 'Unknown webhook endpoint.' }, 404)
    }
    if (collection === 'telemetry' && env.HUB) {
      if (path === '/api/telemetry/ingest' && req.method === 'POST') {
        const body = await readJson(req, 32768)
        if (!body || typeof body.sessionId !== 'string')
          return json(req, { error: 'Invalid telemetry payload.' }, 400)
        const hub = env.HUB.getByName('global')
        const rawIp =
          req.headers.get('CF-Connecting-IP') ||
          (req.headers.get('X-Forwarded-For') || '').split(',')[0].trim() ||
          ''
        let deviceFp = ''
        if (rawIp) {
          const hw = String(body.hwScreen || body.screen || '').slice(0, 32)
          const sigParts = [
            rawIp.slice(0, 64),
            String(body.device || 'desktop').slice(0, 16),
            String(body.os || '').slice(0, 32),
            hw || String(body.browser || '').slice(0, 32),
            String(body.timezone || '').slice(0, 48),
            String(body.language || '').slice(0, 16)
          ]
          try {
            const bytes = new TextEncoder().encode('ns-dev-v1|' + sigParts.join('|'))
            const digest = await crypto.subtle.digest('SHA-256', bytes)
            const hex = Array.from(new Uint8Array(digest))
              .map((b) => b.toString(16).padStart(2, '0'))
              .join('')
            deviceFp = 'fp_' + hex.slice(0, 20)
          } catch {}
        }
        const reqBot = extractRequestBotSignals(req)
        const geo = {
          country: req.cf?.country || req.headers.get('CF-IPCountry') || '',
          region: req.cf?.region || req.cf?.colo || '',
          deviceFp,
          ...reqBot
        }
        return json(req, await hub.ingestTelemetry(body, geo), 202)
      }
      return json(req, { error: 'Unknown telemetry endpoint.' }, 404)
    }
    if (collection === 'admin' && env.HUB) {
      if (!adminAuthorized(req, env, url))
        return json(req, { error: 'Admin token required.' }, 401)
      const hub = env.HUB.getByName('global')
      if (path === '/api/admin/overview' && req.method === 'GET') {
        const range = url.searchParams.get('range') || '7d'
        return json(req, await hub.getAdminOverview(range))
      }
      if (path === '/api/admin/player' && req.method === 'GET') {
        const key = url.searchParams.get('key') || ''
        const detail = await hub.getAdminPlayer(key)
        if (!detail) return json(req, { error: 'Player not found.' }, 404)
        return json(req, detail)
      }
      if (path === '/api/admin/player/entitlements' && req.method === 'POST') {
        const body = await readJson(req, 8192)
        if (!body) return json(req, { error: 'Invalid entitlements payload.' }, 400)
        const result = await hub.updatePlayerEntitlements(body)
        if (!result?.ok) return json(req, { error: result?.error || 'Could not update entitlements.' }, 400)
        return json(req, result, 200)
      }
      if (path === '/api/admin/premium-settings' && req.method === 'GET') {
        return json(req, { ok: true, premiumSystem: await hub.getPremiumSettingsSummary() })
      }
      if (path === '/api/admin/premium-settings' && req.method === 'POST') {
        const body = await readJson(req, 4096)
        if (!body) return json(req, { error: 'Invalid premium settings payload.' }, 400)
        return json(req, await hub.setPremiumSettings(body), 200)
      }
      if (path === '/api/admin/match' && req.method === 'GET') {
        const id = url.searchParams.get('id') || ''
        const detail = await hub.getAdminMatch(id)
        if (!detail) return json(req, { error: 'Match not found.' }, 404)
        return json(req, detail)
      }
      if (path === '/api/admin/billing' && req.method === 'POST') {
        const body = await readJson(req, 8192)
        if (!body) return json(req, { error: 'Invalid billing payload.' }, 400)
        return json(req, await hub.recordBillingEvent(body), 201)
      }
      if (path === '/api/admin/moderation' && req.method === 'POST') {
        const body = await readJson(req, 8192)
        if (!body) return json(req, { error: 'Invalid moderation payload.' }, 400)
        return json(req, await hub.recordModerationAction(body), 200)
      }
      if (path === '/api/admin/export' && req.method === 'GET') {
        const range = url.searchParams.get('range') || '30d'
        const format = url.searchParams.get('format') === 'csv' ? 'csv' : 'json'
        const dataset = ['players', 'matches', 'events'].includes(url.searchParams.get('dataset'))
          ? url.searchParams.get('dataset')
          : 'players'
        const stamp = new Date().toISOString().slice(0, 10)
        if (format === 'csv') {
          const csv = await hub.exportAdminCsv(range, dataset)
          return new Response(csv, {
            status: 200,
            headers: {
              ...corsHeaders(req),
              'Content-Type': 'text/csv; charset=utf-8',
              'Content-Disposition': `attachment; filename="nightshift-${dataset}-${stamp}.csv"`
            }
          })
        }
        const data = await hub.getAdminOverview(range)
        return new Response(JSON.stringify(data, null, 2), {
          status: 200,
          headers: {
            ...corsHeaders(req),
            'Content-Type': 'application/json; charset=utf-8',
            'Content-Disposition': `attachment; filename="nightshift-telemetry-${range}-${stamp}.json"`
          }
        })
      }
      return json(req, { error: 'Unknown admin endpoint.' }, 404)
    }
    if (env.HUB && req.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      const hub = env.HUB.getByName('global')
      ctx?.waitUntil?.(
        hub.recordApiMetric({ api: true, ms: Math.max(1, Date.now() - reqStart) }).catch(() => {})
      )
    }
    if (collection === 'hub' && env.HUB) {
      const hub = env.HUB.getByName('global')
      if (
        path === '/api/hub/socket' &&
        req.method === 'GET' &&
        req.headers.get('Upgrade')?.toLowerCase() === 'websocket'
      )
        return hub.fetch(req)
      if (path === '/api/hub/status' && req.method === 'GET') {
        const key = url.searchParams.get('key') || ''
        return json(req, await hub.getStatus(key))
      }
      if (path === '/api/hub/seasons' && req.method === 'GET') {
        return json(req, await hub.getSeasonsOverview())
      }
      if (path === '/api/hub/auth/config' && req.method === 'GET') {
        const cfg = clerkConfig(env)
        return json(req, {
          provider: cfg.enabled ? 'clerk' : 'local',
          clerkEnabled: cfg.enabled,
          publishableKey: cfg.enabled ? cfg.publishableKey : '',
          frontendApi: cfg.enabled ? cfg.frontendApi : '',
          hasPubKey: cfg.hasPubKey,
          hasSecretKey: cfg.hasSecretKey
        })
      }
      if (path === '/api/hub/auth/clerk-sync' && req.method === 'POST') {
        const body = await readJson(req, 16384)
        if (!body) return json(req, { error: 'Invalid Clerk sync payload.' }, 400)
        const clerkToken = rawBearerToken(req) || body.token || ''
        const res = await hub.syncClerkAccount(clerkToken, {
          guestKey: body.guestKey || '',
          hint: body.hint && typeof body.hint === 'object' ? body.hint : {}
        })
        return json(req, res, res.status || (res.ok ? 200 : 401))
      }
      if (path === '/api/hub/auth/register' && req.method === 'POST') {
        const body = await readJson(req)
        if (!body) return json(req, { error: 'Invalid registration payload.' }, 400)
        const res = await hub.registerAccount(body, url.origin)
        return json(req, res, res.status || (res.ok ? 201 : 400))
      }
      if (path === '/api/hub/auth/login' && req.method === 'POST') {
        const body = await readJson(req)
        if (!body) return json(req, { error: 'Invalid login payload.' }, 400)
        const res = await hub.loginAccount(body)
        return json(req, res, res.status || (res.ok ? 200 : 401))
      }
      if (path === '/api/hub/auth/verify-code' && req.method === 'POST') {
        const body = await readJson(req)
        if (!body) return json(req, { error: 'Invalid verification request.' }, 400)
        const token = bearerToken(req) || body?.token || ''
        const res = await hub.verifyEmailCode(token, body.code)
        return json(req, res, res.status || (res.ok ? 200 : 400))
      }
      if (path === '/api/hub/auth/verify-link' && req.method === 'POST') {
        const body = await readJson(req)
        if (!body?.token) return json(req, { error: 'Missing verification token.' }, 400)
        const res = await hub.verifyEmailLink(body.token)
        return json(req, res, res.status || (res.ok ? 200 : 400))
      }
      if (path === '/api/hub/auth/resend' && req.method === 'POST') {
        const body = await readJson(req)
        const token = bearerToken(req) || body?.token || ''
        const res = await hub.resendVerification(token, url.origin)
        return json(req, res, res.status || (res.ok ? 200 : 400))
      }
      if (path === '/api/hub/auth/reset-request' && req.method === 'POST') {
        const body = await readJson(req)
        if (!body) return json(req, { error: 'Invalid reset request.' }, 400)
        const res = await hub.requestPasswordReset(body, url.origin)
        return json(req, res, res.status || (res.ok ? 200 : 400))
      }
      if (path === '/api/hub/auth/reset-confirm' && req.method === 'POST') {
        const body = await readJson(req)
        if (!body) return json(req, { error: 'Invalid reset confirmation.' }, 400)
        const res = await hub.confirmPasswordReset(body)
        return json(req, res, res.status || (res.ok ? 200 : 400))
      }
      if (path === '/api/hub/auth/me' && req.method === 'GET') {
        const token = bearerToken(req) || url.searchParams.get('token') || ''
        return json(req, await hub.getSession(token))
      }
      if (path === '/api/hub/auth/logout' && req.method === 'POST') {
        const body = await readJson(req)
        const token = bearerToken(req) || body?.token || ''
        return json(req, await hub.logoutSession(token))
      }
      if (path === '/api/hub/auth/update' && req.method === 'POST') {
        const body = await readJson(req)
        if (!body) return json(req, { error: 'Invalid account update.' }, 400)
        const token = bearerToken(req) || body?.token || ''
        const res = await hub.updateAccount(token, body, url.origin)
        return json(req, res, res.status || (res.ok ? 200 : 400))
      }
      if (path === '/api/hub/creator/submissions' && req.method === 'GET') {
        const token = bearerToken(req) || url.searchParams.get('token') || ''
        return json(req, await hub.listCreatorSubmissions(token))
      }
      if (path === '/api/hub/creator/submit' && req.method === 'POST') {
        const body = await readJson(req, 8192)
        if (!body) return json(req, { error: 'Invalid creator submission payload.' }, 400)
        const token = bearerToken(req) || body?.token || ''
        const res = await hub.submitCreatorClip(token, body)
        return json(req, res, res.status || (res.ok ? 201 : 400))
      }
      if (path === '/api/hub/profile' && req.method === 'POST') {
        const body = await readJson(req)
        if (!body?.key) return json(req, { error: 'Invalid profile request.' }, 400)
        const reqBot = extractRequestBotSignals(req)
        const reqMeta = {
          country: req.cf?.country || req.headers.get('CF-IPCountry') || '',
          region: req.cf?.region || req.cf?.colo || '',
          ...reqBot
        }
        const profile = await hub.updateProfile(body.key, body, bearerToken(req), reqMeta)
        if (!profile) return json(req, { error: 'Unauthorized or invalid player key.' }, 401)
        return json(req, { profile })
      }
      if (path === '/api/hub/billing/config' && req.method === 'GET') {
        return json(req, publicPolarConfig(env))
      }
      if (path === '/api/hub/billing/checkout' && req.method === 'POST') {
        const body = await readJson(req, 4096)
        const token = bearerToken(req) || body?.token || ''
        const res = await hub.createPolarCheckoutSession(token, { origin: url.origin })
        return json(req, res, res.status || (res.ok ? 200 : 400))
      }
      if (path === '/api/hub/billing/confirm' && req.method === 'POST') {
        const body = await readJson(req, 4096)
        if (!body?.checkoutId) return json(req, { ok: false, error: 'Missing checkoutId.' }, 400)
        const token = bearerToken(req) || body?.token || ''
        const res = await hub.confirmPolarCheckout(token, body.checkoutId)
        return json(req, res, res.status || (res.ok ? 200 : 400))
      }
      if (path === '/api/hub/billing/portal' && req.method === 'POST') {
        const body = await readJson(req, 4096)
        const token = bearerToken(req) || body?.token || ''
        const res = await hub.createPolarPortalSession(token, { origin: url.origin })
        return json(req, res, res.status || (res.ok ? 200 : 400))
      }
      if (path === '/api/hub/match/enter' && req.method === 'POST') {
        const body = await readJson(req, 4096)
        if (!body) return json(req, { error: 'Invalid match entry payload.' }, 400)
        const res = await hub.consumeDailyMatch(body.key || '', {
          token: bearerToken(req),
          mode: body.mode || 'friendly',
          matchRef: body.matchRef || ''
        })
        return json(req, res, res.status || (res.ok ? 200 : 403))
      }
      return json(req, { error: 'Unknown hub endpoint.' }, 404)
    }
    const rooms = collection === 'arenas' ? env.ARENAS : env.ROOMS
    if (path === '/api/arenas' && req.method === 'GET') {
      return json(req, { rooms: await env.ARENA_DIRECTORY.getByName('drydock').list() })
    }
    if (['/api/rooms', '/api/arenas'].includes(path) && req.method === 'POST') {
      const body = collection === 'arenas' ? await readJson(req) : {}
      if (body === null) return json(req, { error: 'Invalid room options.' }, 400)
      if (collection === 'arenas' && env.HUB && (body.playerKey || bearerToken(req))) {
        const check = await env.HUB.getByName('global').checkDailyMatchAllowance(body.playerKey || '', {
          token: bearerToken(req)
        })
        if (!check?.ok) return json(req, check, 403)
      }
      for (let attempt = 0; attempt < 3; attempt++) {
        const code = roomCode()
        const room = rooms.getByName(code)
        const created =
          collection === 'arenas'
            ? await room.create(
                url.searchParams.get('listed') === '1' ? code : null,
                url.searchParams.get('map') || body.map,
                {
                  code,
                  mode: body.mode === 'competitive' ? 'competitive' : 'friendly',
                  rules: body.rules,
                  publicMatch: !!(body.publicMatch || url.searchParams.get('listed') === '1')
                }
              )
            : await room.create()
        if (created) return json(req, { code }, 201)
      }
      return json(req, { error: 'Try creating the room again.' }, 503)
    }
    const code = path.split('/')[3]
    if (
      validCode(code) &&
      ['rooms', 'arenas'].includes(collection) &&
      path === '/api/' + collection + '/' + code + '/socket' &&
      req.method === 'GET' &&
      req.headers.get('Upgrade')?.toLowerCase() === 'websocket'
    )
      return rooms.getByName(code).fetch(req)
    return json(req, { error: 'Unknown room endpoint.' }, 404)
  }
}

export class CityRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    this.sql = ctx.storage.sql
    const exists = this.sql
      .exec("SELECT name FROM sqlite_master WHERE type='table' AND name='room'")
      .toArray().length
    const row = exists && this.sql.exec('SELECT data FROM room WHERE id=1').toArray()[0]
    this.world = row ? JSON.parse(row.data) : null
    this.peers = new Map()
    this.rate = new WeakMap()
    this.updates = new RoomUpdates()
    this.legacyUpdates = new RoomUpdates()
    this.legacyPeers = new WeakMap()
    this.patchPeers = new WeakMap()
    for (const ws of ctx.getWebSockets()) {
      const attachment = ws.deserializeAttachment()
      if (attachment && this.world?.players[attachment.id]) {
        this.peers.set(attachment.id, ws)
        if (attachment.protocol !== protocol) this.legacyPeers.set(ws, false)
        // Hibernation discards in-memory baselines. Start with a full snapshot on wake.
        if (attachment.patches === 1) this.patchPeers.set(ws, { personal: null })
      }
    }
    this.lastSave = Date.now()
    this.lastFrame = 0
  }
  async create() {
    if (this.world) return false
    this.sql.exec('CREATE TABLE IF NOT EXISTS room (id INTEGER PRIMARY KEY, data TEXT NOT NULL)')
    this.world = newWorld(Date.now())
    this.save()
    await this.ctx.storage.setAlarm(Date.now() + quietLifetime)
    return true
  }
  save() {
    this.sql.exec('INSERT OR REPLACE INTO room(id,data) VALUES(1,?)', JSON.stringify(this.world))
    this.lastSave = Date.now()
  }
  async alarm() {
    if (this.peers.size || (this.world && Date.now() - this.world.lastTick < quietLifetime)) {
      await this.ctx.storage.setAlarm(
        (this.peers.size ? Date.now() : this.world.lastTick) + quietLifetime
      )
    } else {
      await this.ctx.storage.deleteAll()
      this.world = null
    }
  }
  fetch() {
    const pair = new WebSocketPair(),
      [client, server] = Object.values(pair)
    this.ctx.acceptWebSocket(server)
    if (!this.world) server.close(4004, 'Room not found.')
    else if (this.ctx.getWebSockets().length > capacity * 3)
      server.close(4008, 'Room busy. Try again.')
    return new Response(null, { status: 101, webSocket: client })
  }
  online() {
    return new Set(this.peers.keys())
  }
  send(ws, data) {
    try {
      ws.send(JSON.stringify(data))
      return true
    } catch {
      return false
    }
  }
  frame(now, events = []) {
    clearTimeout(this.driveTimer)
    this.driveTimer = null
    const online = this.online()
    const room = roomView(this.world, online)
    let sharedPatch, legacyRoom, legacyPatch
    for (const [id, ws] of this.peers) {
      const legacy = this.legacyPeers.has(ws)
      if (legacy) {
        legacyRoom ??= { ...room, players: room.players.filter((p) => p.slot < legacyCapacity) }
        if (legacyRoom.players.length < room.players.length && !this.legacyPeers.get(ws)) {
          this.send(ws, { t: 'error', text: 'Open the Cloudflare room invite to see all 8 players.' })
          this.legacyPeers.set(ws, true)
        }
      }
      const view = legacy ? legacyRoom : room
      const notices = events.filter((e) => !e.to || e.to === id)
      const peer = this.patchPeers.get(ws)
      if (!peer) {
        this.send(ws, { ...snapshot(this.world, online, id, now, view), events: notices })
        continue
      }
      const patch = legacy
        ? (legacyPatch ??= this.legacyUpdates.next(view))
        : (sharedPatch ??= this.updates.next(view))
      const personal = privatePlayer(this.world.players[id])
      const signature = JSON.stringify(personal)
      let message
      if (peer.personal === null) {
        message = { ...snapshot(this.world, online, id, now, view), events: notices }
      } else {
        message = { t: 'patch', now, ...patch }
        if (signature !== peer.personal) message.personal = personal
        if (notices.length) message.events = notices
      }
      peer.personal = this.send(ws, message) ? signature : null
    }
    this.lastFrame = now
  }
  webSocketMessage(ws, raw) {
    if (!this.world || typeof raw !== 'string' || raw.length > 1600) {
      ws.close(1008, 'Invalid message.')
      return
    }
    let m
    try {
      m = JSON.parse(raw)
    } catch {
      ws.close(1008, 'Invalid message.')
      return
    }
    if (!m || typeof m !== 'object' || Array.isArray(m)) {
      ws.close(1008, 'Invalid message.')
      return
    }
    const now = Date.now()
    let rate = this.rate.get(ws)
    if (!rate || now - rate.at >= 1000) {
      rate = { at: now, n: 0 }
      this.rate.set(ws, rate)
    }
    if (++rate.n > 55) {
      ws.close(1008, 'Too many updates.')
      return
    }
    const attachment = ws.deserializeAttachment()
    if (!attachment) {
      if (
        m.t !== 'hello' ||
        (m.protocol !== 1 && m.protocol !== protocol) ||
        typeof m.key !== 'string' ||
        !/^[a-f0-9]{32}$/.test(m.key)
      ) {
        ws.close(4002, 'Reload to update the game.')
        return
      }
      const old = this.peers.get(this.world.keys[m.key])
      if (old && m.recover === true) {
        this.peers.delete(this.world.keys[m.key])
        disconnect(this.world, this.world.players[this.world.keys[m.key]], now)
        old.close(4001, 'Your player reconnected elsewhere.')
      } else if (old) {
        ws.close(4009, 'This player is already connected.')
        return
      }
      if (this.peers.size >= capacity) {
        ws.close(4003, 'This room already has ' + capacity + ' players.')
        return
      }
      const events = []
      tick(this.world, this.online(), now, events)
      const legacy = m.protocol === 1
      const p = join(this.world, m.key, this.online(), now, legacy ? legacyCapacity : capacity)
      if (!p) {
        ws.close(4002, 'Open the Cloudflare room invite to join an eight-player crew.')
        return
      }
      // Expire only departed, inactive profiles when a long-lived room fills its save slots.
      if (Object.keys(this.world.players).length > 64) {
        const stale = Object.entries(this.world.keys)
          .filter(
            ([, id]) =>
              id !== p.id &&
              !this.peers.has(id) &&
              !this.world.job.team.includes(id) &&
              !this.world.table.seats[id]
          )
          .sort((a, b) => this.world.players[a[1]].lastPose - this.world.players[b[1]].lastPose)[0]
        if (stale) {
          delete this.world.keys[stale[0]]
          delete this.world.players[stale[1]]
        }
      }
      const patches = m.patches === 1
      ws.serializeAttachment({ id: p.id, patches: patches ? 1 : 0, protocol: m.protocol })
      if (legacy) this.legacyPeers.set(ws, false)
      if (patches) this.patchPeers.set(ws, { personal: null })
      this.peers.set(p.id, ws)
      this.save()
      this.send(ws, { t: 'welcome', id: p.id })
      this.frame(now, events)
      return
    }
    const p = this.world.players[attachment.id]
    if (!p || this.peers.get(p.id) !== ws) return
    const events = [],
      online = this.online()
    let dirty = tick(this.world, online, now, events)
    let drivingPose = false
    if (m.t === 'pose') {
      const accepted = move(this.world, p, m, now)
      drivingPose = accepted && this.world.car.driver === p.id
      if (!accepted && m.rev === p.rev) {
        p.rev++
        p.lastPose = now
        p.driveTime = null
        p.credit = 1
        dirty = true
      }
    } else if (m.t === 'act') {
      const error = act(this.world, p, m, online, now, events)
      if (error) this.send(ws, { t: 'error', text: error })
      dirty = true
    } else if (m.t !== 'ping') return
    if (dirty || now - this.lastSave >= 5000) this.save()
    if (dirty || events.length || now - this.lastFrame >= 80 || m.t === 'ping') {
      this.frame(now, events)
    } else if (drivingPose && this.driveTimer == null) {
      // A passenger heartbeat can just have used this broadcast slot. Flush
      // the latest car pose even if the driver stops sending after braking.
      this.driveTimer = setTimeout(() => this.frame(Date.now()), 80 - (now - this.lastFrame))
    }
  }
  webSocketClose(ws, code) {
    const id = ws.deserializeAttachment()?.id
    if (id && this.peers.get(id) === ws) {
      this.peers.delete(id)
      disconnect(this.world, this.world.players[id], Date.now())
      this.world.lastTick = Date.now()
      this.save()
      this.frame(Date.now())
    }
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
