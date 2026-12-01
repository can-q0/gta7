import test from 'node:test'
import assert from 'node:assert/strict'
import { shoe, points, legalMoves, deal, play } from '../src/cards.js'
import { seeded } from '../src/random.js'

const card = (rank) => ({ rank: String(rank), suit: '♠' })
const rig = (...drawOrder) => drawOrder.reverse().map(card)

test('a shuffled four-deck shoe contains four of every card', () => {
  const deck = shoe(seeded(12)),
    counts = new Map()
  assert.equal(deck.length, 208)
  for (const c of deck) {
    const code = c.rank + c.suit
    counts.set(code, (counts.get(code) || 0) + 1)
  }
  assert.equal(counts.size, 52)
  assert.ok([...counts.values()].every((n) => n === 4))
})
test('aces switch between 11 and 1 as a hand grows', () => {
  assert.equal(points(['A', 'A', '9'].map(card)), 21)
  assert.equal(points(['A', 'A', '9', 'K'].map(card)), 21)
  assert.equal(points(['A', '6'].map(card)), 17)
})
test('a natural pays three to two and cannot pay a second time', () => {
  const { round, cash } = deal(100, 20, rig('A', 8, 'K', 9))
  assert.equal(cash, 130)
  assert.equal(round.payout, 50)
  assert.equal(round.done, true)
  assert.deepEqual(legalMoves(round, cash), [])
  assert.equal(play(round, cash, 'stand'), null)
})
test('matching naturals push and dealer blackjack beats an ordinary hand', () => {
  assert.equal(deal(100, 20, rig('A', 'A', 'K', 'Q')).cash, 100)
  assert.equal(deal(100, 20, rig(9, 'A', 'K', 'Q')).cash, 80)
})
test('dealer stands on soft 17', () => {
  const opening = deal(100, 20, rig(10, 'A', 8, 6, 4))
  const { round, cash } = play(opening.round, opening.cash, 'stand')
  assert.equal(round.dealer.length, 2)
  assert.equal(cash, 120)
})
test('double takes a matching stake, draws once, and settles', () => {
  const opening = deal(100, 20, rig(5, 10, 6, 6, 'K', 9))
  const { round, cash } = play(opening.round, opening.cash, 'double')
  assert.equal(round.hands[0].bet, 40)
  assert.equal(round.hands[0].cards.length, 3)
  assert.equal(round.payout, 80)
  assert.equal(cash, 140)
})
test('illegal bets and unaffordable double or split leave the game intact', () => {
  for (const n of [-2, 0, 3, 52, Infinity]) assert.equal(deal(50, n, rig(8, 6, 8, 10)), null)
  const { round, cash } = deal(20, 20, rig(8, 6, 8, 10, 9)),
    snapshot = JSON.stringify(round)
  assert.deepEqual(legalMoves(round, cash), ['hit', 'stand'])
  assert.equal(play(round, cash, 'split'), null)
  assert.equal(play(round, cash, 'double'), null)
  assert.equal(JSON.stringify(round), snapshot)
})
test('split hands keep separate bets and settle independently after save and restore', () => {
  const opening = deal(100, 20, rig(8, 10, 8, 7, 9, 10))
  let state = play(opening.round, opening.cash, 'split')
  assert.equal(state.cash, 60)
  assert.equal(state.round.hands.length, 2)
  assert.ok(!legalMoves(state.round, state.cash).includes('split'))
  state = JSON.parse(JSON.stringify(play(state.round, state.cash, 'stand')))
  assert.equal(state.round.active, 1)
  state = play(state.round, state.cash, 'stand')
  assert.deepEqual(
    state.round.hands.map((h) => h.result),
    ['You win', 'Push']
  )
  assert.equal(state.cash, 120)
})
test('split aces get one card each and a split 21 pays even money', () => {
  const opening = deal(100, 20, rig('A', 10, 'A', 8, 'K', 9))
  const { round, cash } = play(opening.round, opening.cash, 'split')
  assert.equal(round.done, true)
  assert.deepEqual(
    round.hands.map((h) => h.cards.length),
    [2, 2]
  )
  assert.equal(cash, 140)
})
test('a bust ends the hand without drawing unnecessary dealer cards', () => {
  const opening = deal(100, 20, rig(10, 4, 9, 6, 5, 10))
  const { round, cash } = play(opening.round, opening.cash, 'hit')
  assert.equal(round.hands[0].result, 'Bust')
  assert.equal(round.dealer.length, 2)
  assert.equal(cash, 80)
})
test('random play conserves cards and settles each stake once', () => {
  const rng = seeded(91)
  for (let i = 0; i < 750; i++) {
    let { round, cash } = deal(1000, 50, shoe(rng))
    while (!round.done) {
      const options = legalMoves(round, cash)
      ;({ round, cash } = play(round, cash, options[Math.floor(rng() * options.length)]))
    }
    assert.equal(
      round.deck.length + round.dealer.length + round.hands.reduce((n, h) => n + h.cards.length, 0),
      208
    )
    assert.equal(cash, 1000 - round.hands.reduce((n, h) => n + h.bet, 0) + round.payout)
    assert.ok(round.hands.every((h) => h.result))
    assert.ok(cash >= 0)
  }
})
