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
    if (
      !this.sql
        .exec('PRAGMA table_info(rooms)')
        .toArray()
        .some((c) => c.name === 'bots')
    )
      this.sql.exec('ALTER TABLE rooms ADD COLUMN bots INTEGER NOT NULL DEFAULT 0')
  }
  report(code, state, players, revision, map = 'drydock', bots = 0) {
    this.sql.exec(
      `INSERT INTO rooms(code,state,players,revision,map,bots) VALUES(?,?,?,?,?,?) ON CONFLICT(code) DO UPDATE SET
      state=excluded.state,players=excluded.players,revision=excluded.revision,map=excluded.map,bots=excluded.bots
      WHERE excluded.revision > rooms.revision`,
      code,
      state,
      players,
      revision,
      map,
      bots
    )
    // Briefly retain empty entries to discard any older, in-flight update.
    this.sql.exec('DELETE FROM rooms WHERE players=0 AND revision<?', Date.now() - 3600000)
  }
  list() {
    return this.sql
      .exec(
        "SELECT code,state,players,map,bots FROM rooms WHERE players>0 ORDER BY players>=?, state='Lobby' DESC, revision DESC",
        capacity
      )
      .toArray()
      .map(({ bots, ...room }) => (bots ? { ...room, capacity, bots } : { ...room, capacity }))
  }
}
