import { DurableObject } from 'cloudflare:workers'
import {
  STEP,
  addFighter,
  advanceMatch,
  applyInput,
  newMatch,
  readyUp,
  removeFighter
} from '../shared/arena.js'

const idleLife = 6 * 60 * 60 * 1000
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
    (c.gun === 0 || c.gun === 1)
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
    this.peers = new Map()
    const now = Date.now()
    for (const ws of ctx.getWebSockets()) {
      const id = ws.deserializeAttachment()?.id
      if (id && ws.readyState === 1) this.attach(id, ws, now)
    }
    if (this.match) {
      for (const p of [...this.match.players])
        if (!this.peers.has(p.id)) removeFighter(this.match, p.id, now)
    }
    this.lastSave = this.lastFrame = 0
  }
  attach(id, ws, now) {
    this.peers.set(id, { ws, at: now, budget: 3 * tickMs, rateAt: now, count: 0 })
  }
  async create() {
    if (this.match) return false
    this.sql.exec('CREATE TABLE IF NOT EXISTS match(id INTEGER PRIMARY KEY, data TEXT NOT NULL)')
    this.match = newMatch()
    this.save(Date.now())
    await this.schedule()
    return true
  }
  save(now) {
    this.sql.exec('INSERT OR REPLACE INTO match(id,data) VALUES(1,?)', JSON.stringify(this.match))
    this.lastSave = now
  }
  schedule() {
    // Round clocks also run when every tab is in the background.
    // Batched input can end a round between milliseconds. Wake on or after its deadline.
    return this.ctx.storage.setAlarm(Math.ceil(this.match.until) || Date.now() + idleLife)
  }
  async alarm() {
    if (!this.peers.size || !this.match) {
      await this.ctx.storage.deleteAll()
      this.match = null
      return
    }
    const now = Date.now()
    advanceMatch(this.match, now)
    this.save(now)
    this.frame(now)
    await this.schedule()
  }
  fetch() {
    const [client, ws] = Object.values(new WebSocketPair())
    this.ctx.acceptWebSocket(ws)
    const now = Date.now()
    if (this.match) advanceMatch(this.match, now)
    const p = this.match && addFighter(this.match, crypto.randomUUID())
    if (!p) ws.close(this.match ? 4003 : 4004, this.match ? 'Room is full.' : 'Room not found.')
    else {
      ws.serializeAttachment({ id: p.id })
      this.attach(p.id, ws, now)
      this.save(now)
      ws.send(JSON.stringify({ t: 'welcome', id: p.id }))
      this.frame(now)
      this.ctx.waitUntil(this.schedule())
    }
    return new Response(null, { status: 101, webSocket: client })
  }
  frame(now, events = []) {
    const message = JSON.stringify({ t: 'arena', now, match: this.match, events })
    for (const { ws } of this.peers.values()) if (ws.readyState === 1) ws.send(message)
    this.lastFrame = now
  }
  webSocketMessage(ws, raw) {
    const id = ws.deserializeAttachment()?.id,
      peer = this.peers.get(id)
    if (!peer || !this.match || peer.ws !== ws) return
    const now = Date.now(),
      p = this.match.players.find((q) => q.id === id)
    if (now - peer.rateAt >= 1000) {
      peer.rateAt = now
      peer.count = 0
    }
    if (typeof raw !== 'string' || raw.length > 1800 || ++peer.count > 50) {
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
      events = []
    advanceMatch(this.match, now)
    if (m?.t === 'ready' && typeof m.ready === 'boolean') {
      readyUp(this.match, p, m.ready, now)
    } else if (
      m?.t === 'input' &&
      Array.isArray(m.steps) &&
      m.steps.length > 0 &&
      m.steps.length <= 4 &&
      m.steps.every(validInput)
    ) {
      // Only time earned on the room clock can move a player. Packet arrival can be bursty.
      peer.budget = Math.min(8 * tickMs, peer.budget + Math.max(0, now - peer.at))
      peer.at = now
      for (const [i, c] of m.steps.entries()) {
        if (c.seq <= p.ack) continue
        p.ack = c.seq
        if (peer.budget + 0.001 < tickMs) continue
        peer.budget -= tickMs
        applyInput(this.match, p, c, now - (m.steps.length - i - 1) * tickMs, events)
      }
    } else return
    const transition = before !== this.match.phase
    if (transition || m.t === 'ready' || events.some((e) => e.out) || now - this.lastSave > 2000)
      this.save(now)
    if (transition) this.ctx.waitUntil(this.schedule())
    if (transition || m.t === 'ready' || events.length || now - this.lastFrame >= 60)
      this.frame(now, events)
  }
  webSocketClose(ws, code) {
    const id = ws.deserializeAttachment()?.id
    if (this.peers.get(id)?.ws === ws) {
      const now = Date.now()
      this.peers.delete(id)
      removeFighter(this.match, id, now)
      this.save(now)
      this.frame(now)
      this.ctx.waitUntil(this.schedule())
    }
    ws.close(code === 1000 ? 1000 : 1001)
  }
  webSocketError(ws) {
    this.webSocketClose(ws, 1001)
  }
}
