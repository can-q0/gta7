const ranks = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']
const suits = ['♠', '♥', '♦', '♣']

export function shoe(random = Math.random) {
  const cards = Array.from({ length: 4 }, () =>
    suits.flatMap((suit) => ranks.map((rank) => ({ rank, suit })))
  ).flat()
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[cards[i], cards[j]] = [cards[j], cards[i]]
  }
  return cards
}
const value = (card) => (card.rank === 'A' ? 11 : Math.min(10, Number(card.rank) || 10))
export function points(cards) {
  let aces = cards.filter((c) => c.rank === 'A').length
  let total = cards.reduce((n, c) => n + value(c), 0)
  while (total > 21 && aces > 0) {
    total -= 10
    aces--
  }
  return total
}
export function legalMoves(round, cash) {
  if (!round || round.done || !round.hands[round.active]) return []
  const h = round.hands[round.active]
  const moves = ['hit', 'stand']
  if (h.cards.length === 2 && cash >= h.bet) {
    moves.push('double')
    if (round.hands.length === 1 && h.cards[0].rank === h.cards[1].rank) moves.push('split')
  }
  return moves
}
export function settle(round, natural = false) {
  const dealer = points(round.dealer)
  round.payout = 0
  for (const hand of round.hands) {
    const total = points(hand.cards)
    let multiplier = 0
    if (natural && total === 21 && dealer !== 21) {
      hand.result = 'Blackjack'
      multiplier = 2.5
    } else if (total > 21) {
      hand.result = 'Bust'
    } else if (natural && dealer === 21 && total !== 21) {
      hand.result = 'Dealer blackjack'
    } else if (dealer > 21 || total > dealer) {
      hand.result = 'You win'
      multiplier = 2
    } else if (total === dealer) {
      hand.result = 'Push'
      multiplier = 1
    } else {
      hand.result = 'Dealer wins'
    }
    round.payout += hand.bet * multiplier
  }
  round.done = true
}
export function deal(cash, bet, deck = shoe()) {
  if (!Number.isInteger(bet) || bet < 2 || bet % 2 || cash < bet || deck.length < 4) return null
  const round = {
    deck,
    hands: [{ cards: [deck.pop()], bet }],
    dealer: [deck.pop()],
    active: 0,
    done: false,
    payout: 0,
  }
  round.hands[0].cards.push(deck.pop())
  round.dealer.push(deck.pop())
  if (points(round.dealer) === 21 || points(round.hands[0].cards) === 21) settle(round, true)
  return { round, cash: cash - bet + round.payout }
}
export function playHand(round, cash, move) {
  if (!legalMoves(round, cash).includes(move)) return null
  const hand = round.hands[round.active]
  if (move === 'split') {
    cash -= hand.bet
    const second = { cards: [hand.cards.pop(), round.deck.pop()], bet: hand.bet }
    hand.cards.push(round.deck.pop())
    round.hands.push(second)
    if (hand.cards[0].rank === 'A') round.active = 2
    else if (points(hand.cards) === 21) round.active++
  } else {
    if (move === 'double') {
      cash -= hand.bet
      hand.bet *= 2
    }
    if (move !== 'stand') hand.cards.push(round.deck.pop())
    if (move !== 'hit' || points(hand.cards) >= 21) round.active++
  }
  while (round.active < round.hands.length && points(round.hands[round.active].cards) >= 21)
    round.active++
  return { round, cash }
}
export function play(round, cash, move) {
  const result = playHand(round, cash, move)
  if (!result) return null
  cash = result.cash
  if (round.active >= round.hands.length) {
    if (round.hands.some((h) => points(h.cards) <= 21)) {
      while (points(round.dealer) < 17) round.dealer.push(round.deck.pop())
    }
    settle(round)
    cash += round.payout
  }
  return { round, cash }
}
