import { DurableObject } from 'cloudflare:workers'
import { capacity } from '../shared/network.js'

// One shared index for discovery. Individual room objects still decide admission and play.
export class ArenaDirectory extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    this.sql = ctx.storage.sql
    this.sql.exec(
      'CREATE TABLE IF NOT EXISTS rooms (code TEXT PRIMARY KEY, state TEXT, players INTEGER, revision INTEGER)'
    )
    if (
      !this.sql
        .exec('PRAGMA table_info(rooms)')
        .toArray()
        .some((c) => c.name === 'map')
    )
      this.sql.exec("ALTER TABLE rooms ADD COLUMN map TEXT NOT NULL DEFAULT 'drydock'")
  }
  report(code, state, players, revision, map = 'drydock') {
    this.sql.exec(
      `INSERT INTO rooms(code,state,players,revision,map) VALUES(?,?,?,?,?) ON CONFLICT(code) DO UPDATE SET
      state=excluded.state,players=excluded.players,revision=excluded.revision,map=excluded.map
      WHERE excluded.revision > rooms.revision`,
      code,
      state,
      players,
      revision,
      map
    )
    // Briefly retain empty entries to discard any older, in-flight update.
    this.sql.exec('DELETE FROM rooms WHERE players=0 AND revision<?', Date.now() - 3600000)
  }
  list() {
    return this.sql
      .exec(
        "SELECT code,state,players,map FROM rooms WHERE players>0 ORDER BY players>=?, state='Lobby' DESC, revision DESC",
        capacity
      )
      .toArray()
      .map((room) => ({ ...room, capacity }))
  }
}
