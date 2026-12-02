import test from 'node:test'
import assert from 'node:assert/strict'
import { applyRoomUpdate } from '../shared/network.js'
import { RoomUpdates } from '../server/room-updates.js'
import { join, newWorld, privatePlayer, roomView, snapshot } from '../server/world.js'

const wire = (value) => JSON.parse(JSON.stringify(value))

test('incremental room frames reproduce full snapshots across nested mutations and roster changes', () => {
  let now = 1730000000000
  const w = newWorld(now), online = new Set()
  const self = join(w, 'a', online, now)
  online.add(self.id)
  const friend = join(w, 'b', online, now)
  online.add(friend.id)

  const updates = new RoomUpdates()
  updates.next(roomView(w, online))
  let received = wire({ ...snapshot(w, online, self.id, now), events: [] })
  function check(extra = {}) {
    const patch = { t: 'patch', now: ++now, ...updates.next(roomView(w, online)), ...extra }
    received = applyRoomUpdate(received, wire(patch))
    assert.deepEqual(received, wire({ ...snapshot(w, online, self.id, now), events: extra.events || [] }))
    return patch
  }

  assert.equal(applyRoomUpdate(null, { t: 'patch', now }), null)
  assert.deepEqual(Object.keys(check()).sort(), ['now', 't'])
  friend.x += 0.25
  assert.deepEqual(check().changes, [[1, { x: friend.x }]])
  self.rev++
  self.seen.blackjack = true
  self.cash -= 50
  w.table.seats[self.id] = { name: self.name, hands: [{ bet: 50, cards: [] }] }
  w.table.phase = 'playing'
  w.table.dealer = ['visible', 'concealed']
  w.table.deck = ['a private card']
  const dealt = check({ personal: privatePlayer(self), events: [{ kind: 'notice', text: 'Dealt' }] })
  assert.deepEqual(dealt.table.dealer, ['visible', null])
  assert.equal(dealt.table.deck, undefined)
  assert.equal(check().events, undefined)
  w.table.seats[self.id].hands[0].cards.push('another card')
  w.targets[2] = now + 400
  w.walkers.a = { z: 3, dir: 1 }
  assert.ok(check().table)
  delete w.walkers.a
  w.police.target = self.id
  w.car.passenger = self.id
  w.music.show = 'rush'
  w.job.stage = 'pickup'
  check()
  online.delete(self.id)
  online.add(self.id)
  assert.equal(check().players[0].id, friend.id)
  online.delete(friend.id)
  assert.equal(check().players.length, 1)
})
