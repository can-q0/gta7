// World objects are mutated in place. Keep the wire values from the last
// broadcast, so changes to nested table hands, walkers and targets are visible.
function changedFields(previous, current) {
  let changed
  for (const [key, value] of Object.entries(current)) {
    const encoded = JSON.stringify(value)
    if (encoded === previous.get(key)) continue
    previous.set(key, encoded)
    changed ??= {}
    changed[key] = value
  }
  return changed
}

export class RoomUpdates {
  constructor() {
    this.sections = new Map()
    this.roster = []
  }
  next(room) {
    const { players, ...sections } = room
    const patch = changedFields(this.sections, sections) || {}
    // Socket frames arrive in order. Send a fresh roster whenever its indices change.
    const newRoster = this.roster.length !== players.length ||
      players.some((p, i) => p.id !== this.roster[i].id)
    if (newRoster) {
      this.roster = players.map((p) => ({ id: p.id, fields: new Map() }))
      patch.players = players
    }
    for (const [i, p] of players.entries()) {
      const fields = changedFields(this.roster[i].fields, p)
      if (!newRoster && fields) {
        patch.changes ??= []
        patch.changes.push([i, fields])
      }
    }
    return patch
  }
}
