import test from 'node:test'
import assert from 'node:assert/strict'
import { ClubFloor, fiveLift } from '../src/club-floor.js'
import { clubCast, clubReach, dropEnergy, fiveDuration, socialDistance } from '../shared/club.js'
import { clubPlaces } from '../shared/places.js'
import { act, join, move, newWorld, roomView, tick, disconnect } from '../server/world.js'

function actor(id, role, x, z) {
  return {
    id, role, phase: 0, anim: 'idle', style: 0,
    root: { position: { x, z }, rotation: { y: 0 } }
  }
}
const fixtures = { boxes: [], circles: [] }, limits = [-8, 8, -8, 8]
const input = { time: 0, beat: 0, driveX: 0, driveZ: 0, sessions: [], peers: [] }

test('shoulder contact transfers momentum through guests, braces the body and settles after release', () => {
  const hero = actor(99, 'player', -1.45, 0)
  const first = actor(1, 'guest', 0, 0), second = actor(2, 'guest', 0.73, 0)
  const floor = new ClubFloor([hero, first, second], fixtures, limits)
  let peak = 0
  for (let i = 0; i < 38; i++) {
    floor.advance(1 / 60, { ...input, driveX: 5.1 })
    peak = Math.max(peak, first.recoilX)
    assert.ok(first.root.position.x - hero.root.position.x > 0.60)
    assert.ok(second.root.position.x - first.root.position.x > 0.57)
  }
  assert.ok(peak > 0.16)
  assert.ok(first.root.position.x > 0.45 && second.root.position.x > 1.05)
  // The player walks away. Each guest regains their spot without snapping.
  for (let i = 0; i < 240; i++) floor.advance(1 / 60, { ...input, driveX: i < 60 ? -3 : 0 })
  assert.ok(Math.abs(first.root.position.x) < 0.02)
  assert.ok(Math.abs(second.root.position.x - 0.73) < 0.02)
  assert.ok(first.recoilX < 0.001)
})

test('a sprint slides along the bar, stops at a stool and gives the same result at 20 and 120 fps', () => {
  function run(hz) {
    const hero = actor(99, 'player', -1, -1), staff = actor(36, 'bar', 1.5, -1)
    const floor = new ClubFloor([hero, staff], {
      boxes: [{ x: 0.8, z: 0, hw: 0.3, hd: 5 }],
      circles: [{ x: 0.18, z: 1.7, r: 0.3 }]
    }, limits)
    for (let i = 0; i < hz; i++) floor.advance(1 / hz, { ...input, driveX: 4, driveZ: 2 })
    const { x, z } = hero.root.position
    assert.ok(Math.abs(x - 0.18) < 0.001 && z > 0.7)
    for (let i = 0; i < hz; i++) floor.advance(1 / hz, { ...input, driveZ: 5 })
    assert.ok(Math.abs(hero.root.position.z - 1.08) < 0.001)
    assert.deepEqual(staff.root.position, { x: 1.5, z: -1 })
    return z
  }
  assert.ok(Math.abs(run(20) - run(120)) < 0.015)
})

test('a partner steps into reach, follows the lead and the rest of the floor recovers', () => {
  const hero = actor(99, 'player', 0, 0), guest = actor(4, 'guest', 0, 2.2)
  const friend = actor(2, 'guest', 1, 0)
  const floor = new ClubFloor([hero, guest, friend], fixtures, limits)
  const session = { npc: 4, kind: 'five', x: 0, z: 0, yaw: 0, style: 2 }
  for (let i = 0; i <= 82; i++)
    floor.advance(1 / 60, { ...input, sessions: [{ ...session, age: i / 60 }] })
  assert.equal(guest.anim, 'five')
  assert.equal(guest.five, 1)
  assert.ok(Math.abs(guest.root.position.z - 0.76) < 0.02)
  assert.equal(fiveLift(fiveDuration), 0)
  for (let i = 0; i < 90; i++)
    floor.advance(1 / 60, { ...input, sessions: [{ ...session, kind: 'dance' }] })
  assert.equal(guest.style, 2)
  assert.equal(guest.inStep, true)
  assert.equal(friend.anim, 'clap')
  assert.ok(friend.root.position.x > 2)
  floor.advance(1 / 60, input)
  assert.equal(guest.inStep, false)
  assert.equal(guest.style, 0)
  assert.notEqual(friend.anim, 'clap')
})

test('every cast member has a reachable interaction, including the staff across their counters', () => {
  assert.equal(clubCast.length, 27)
  assert.equal(new Set(clubCast.map((a) => a.id)).size, clubCast.length)
  for (const a of clubCast) {
    const place = clubPlaces.find((p) => p.id === (a.role === 'dealer' ? 'table' : a.role))
    const [x, z] = place?.arrival || [a.x, a.z + 1]
    assert.ok(socialDistance(a, { x, z }) < clubReach, a.name)
  }
})

test('crew interactions reserve the NPC, survive a snapshot and release on cancellation, timeout or travel', () => {
  const now = 1700000000000, w = newWorld(now), online = new Set(), events = []
  const a = join(w, 'a', online, now)
  online.add(a.id)
  const b = join(w, 'b', online, now)
  online.add(b.id)
  const action = (p, action, fields, t = now) => act(w, p, { rev: p.rev, action, ...fields }, online, t, events)
  const guest = clubCast.find((n) => n.name === 'Indigo')
  assert.ok(action(a, 'clubSocial', { kind: 'dance', npc: guest.id }))
  assert.ok(action(a, 'talk', { npc: 51 }))
  assert.ok(action(a, 'talk', { npc: 98 }))
  assert.equal(action(a, 'talk', { npc: guest.id }), undefined)
  assert.ok(action(b, 'talk', { npc: guest.id }))
  assert.equal(action(a, 'clubSocial', { kind: 'dance', npc: guest.id }), undefined)
  assert.equal(roomView(w, online).players[0].social.npc, guest.id)
  assert.ok(action(b, 'talk', { npc: guest.id }))
  assert.equal(action(a, 'clubSocial', { kind: 'end' }), undefined)
  assert.equal(action(b, 'talk', { npc: guest.id }), undefined)
  assert.equal(action(b, 'clubSocial', { kind: 'five', npc: guest.id }), undefined)
  tick(w, online, now + fiveDuration * 1000 + 1, events)
  assert.equal(b.social, null)
  action(a, 'talk', { npc: guest.id })
  action(a, 'clubSocial', { kind: 'dance', npc: guest.id })
  action(a, 'travel', { area: 'street', place: 'club' })
  assert.equal(a.social, null)
  action(b, 'talk', { npc: guest.id })
  action(b, 'clubSocial', { kind: 'dance', npc: guest.id })
  disconnect(w, b, now)
  assert.equal(b.social, null)
})

test('the DJ drop follows a shared downbeat and resets on a track change; lounge duets earn no floor tips', () => {
  const now = 1700000000000, w = newWorld(now), online = new Set(), events = []
  const p = join(w, 'a', online, now)
  online.add(p.id)
  const action = (action, fields) => act(w, p, { action, rev: p.rev, ...fields }, online, now, events)
  action('travel', { area: 'club', place: 'dj' })
  action('talk', { npc: 51 })
  action('clubSocial', { kind: 'drop', npc: 51 })
  const start = roomView(w, online).music.dropBeat
  assert.equal(start, 8)
  assert.ok(dropEnergy(start - 1, start) > 0)
  assert.equal(dropEnergy(start, start), 1)
  assert.equal(dropEnergy(start + 8, start), 0)
  action('talk', { npc: 51 })
  assert.ok(action('clubSocial', { kind: 'drop', npc: 51 }))
  action('mix', { track: 1 })
  assert.equal(w.music.dropBeat, null)
  const guest = clubCast.find((n) => n.name === 'Cleo')
  Object.assign(p, { x: guest.x, z: guest.z + 1 })
  action('talk', { npc: guest.id })
  action('clubSocial', { kind: 'dance', npc: guest.id })
  assert.ok(move(w, p, { ...p, anim: 'dance' }, now))
  assert.equal(p.anim, 'dance')
  assert.equal(p.nextTip, 0)
})
