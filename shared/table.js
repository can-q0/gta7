import { points, playHand, settle, shoe } from '../src/cards.js'

export const emptyTable = () => ({
  phase: 'open',
  version: 0,
  seats: {},
  dealer: [],
  deck: [],
  until: 0
})

function finish(table, players) {
  if (
    Object.values(table.seats).some((s) => s.hands.some((h) => points(h.cards) <= 21) && !s.natural)
  ) {
    while (points(table.dealer) < 17) table.dealer.push(table.deck.pop())
  }
  for (const [id, seat] of Object.entries(table.seats)) {
    const round = { dealer: table.dealer, hands: seat.hands }
    // A dealer's drawn 21 does not push an opening blackjack.
    if (seat.natural && !(table.dealer.length === 2 && points(table.dealer) === 21)) {
      seat.hands[0].result = 'Blackjack'
      seat.payout = seat.bet * 2.5
    } else {
      settle(round, table.dealer.length === 2 && points(table.dealer) === 21)
      seat.payout = round.payout
    }
    players[id].cash += seat.payout
  }
  table.phase = 'done'
  table.version++
}

function advance(table, players, now) {
  if (Object.values(table.seats).every((s) => s.active >= s.hands.length)) finish(table, players)
  else table.until = now + 60000
}

function dealTable(table, players, now) {
  table.deck = shoe()
  const seats = Object.values(table.seats)
  for (const s of seats) s.hands = [{ bet: s.bet, cards: [table.deck.pop()] }]
  table.dealer = [table.deck.pop()]
  for (const s of seats) s.hands[0].cards.push(table.deck.pop())
  table.dealer.push(table.deck.pop())
  for (const s of seats) {
    s.natural = points(s.hands[0].cards) === 21
    s.active = s.natural || points(table.dealer) === 21 ? 1 : 0
  }
  table.phase = 'playing'
  table.version++
  advance(table, players, now)
}

export function tableAction(table, players, id, action, now) {
  if (action.version !== table.version) return 'The table has changed. Choose again.'
  const p = players[id]
  if (action.move === 'bet') {
    if (
      table.phase === 'playing' ||
      ![10, 50, 100, 250].includes(action.bet) ||
      p.cash < action.bet
    )
      return 'That bet is unavailable.'
    if (table.phase === 'done') Object.assign(table, emptyTable(), { version: table.version + 1 })
    if (table.seats[id]) return 'Your seat is already reserved.'
    p.cash -= action.bet
    p.seen.blackjack = true
    table.seats[id] = { name: p.name, bet: action.bet, hands: [], active: 0, payout: 0 }
    if (table.phase === 'open') table.until = now + 10000
    table.phase = 'betting'
  } else if (action.move === 'deal' && table.phase === 'betting' && table.seats[id]) {
    dealTable(table, players, now)
  } else {
    const seat = table.seats[id]
    if (!seat || table.phase !== 'playing') return 'Wait for the next deal.'
    const round = { deck: table.deck, hands: seat.hands, active: seat.active }
    const result = playHand(round, p.cash, action.move)
    if (!result) return 'That move is unavailable.'
    p.cash = result.cash
    seat.active = round.active
    advance(table, players, now)
  }
  table.version++
  return ''
}

export function tableTick(table, players, now) {
  if (now < table.until) return false
  if (table.phase === 'betting') dealTable(table, players, now)
  else if (table.phase === 'playing') {
    for (const s of Object.values(table.seats)) s.active = s.hands.length
    finish(table, players)
  } else return false
  return true
}

export function viewTable(table) {
  return {
    phase: table.phase,
    version: table.version,
    seats: table.seats,
    until: table.until,
    dealer: table.phase === 'playing' ? [table.dealer[0], null] : table.dealer
  }
}
