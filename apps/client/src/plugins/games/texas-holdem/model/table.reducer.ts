import { blindIndexes } from './betting.helper.ts'
import {
  BLIND_LIMITS,
  BUY_IN_BIG_BLINDS,
  MAX_SEATS,
  MIN_PLAYERS,
  TEXT_LIMITS,
  TIMING,
} from './constants.ts'
import { PLAIN_DECK } from './deck-lock.helper.ts'
import { StaleActionError, advance, blockers, cancelHand, withLog } from './hand-flow.helper.ts'
import type { Blinds, Hand, HandAction, HandPlayer, Seat, TableState } from './table.dto.ts'

interface Actor {
  uid: string
  name: string
  now: number
}

const cleanText = (text: string, limit: number, fallback: string) =>
  text.replace(/\s+/g, ' ').trim().slice(0, limit) || fallback

const seatedCount = (table: TableState | null) =>
  table ? table.seats.filter((seat) => seat !== null).length : 0

const isFree = (table: TableState | null) => seatedCount(table) === 0

const buyInRange = (blinds: Blinds) => ({
  min: blinds.big * BUY_IN_BIG_BLINDS.min,
  max: blinds.big * BUY_IN_BIG_BLINDS.max,
})

const validBlinds = ({ small, big }: Blinds) =>
  Number.isInteger(small) &&
  Number.isInteger(big) &&
  small >= 1 &&
  small <= big &&
  big >= BLIND_LIMITS.minBig &&
  big <= BLIND_LIMITS.maxBig

const handOpen = (table: TableState) => Boolean(table.hand && table.hand.phase !== 'done')

const inHand = (table: TableState, uid: string) =>
  handOpen(table) && Boolean(table.hand?.players.some((player) => player.uid === uid))

const openTable = (
  previous: TableState | null,
  options: { name: string; blinds: Blinds },
  actor: Actor,
): TableState => {
  if (!isFree(previous)) throw new Error('Someone opened this table first. Pick another table.')
  if (!validBlinds(options.blinds)) throw new Error('Choose a valid blind level.')
  return {
    version: 1,
    name: cleanText(options.name, TEXT_LIMITS.tableName, `${actor.name}'s table`),
    hostUid: actor.uid,
    blinds: { ...options.blinds },
    seats: Array.from({ length: MAX_SEATS }, () => null),
    dealerSeat: -1,
    handNo: previous?.handNo ?? 0,
    running: false,
    hand: null,
    updatedAt: actor.now,
    log: [],
    openedAt: actor.now,
    history: [],
  }
}

const sitDown = (
  table: TableState | null,
  options: { seat: number; buyIn: number },
  actor: Actor,
): TableState => {
  if (!table || !table.hostUid) throw new Error('Open this table before you sit down.')
  const { min, max } = buyInRange(table.blinds)
  if (!Number.isInteger(options.buyIn) || options.buyIn < min || options.buyIn > max) {
    throw new Error(`Buy in for ${min} to ${max} coins.`)
  }
  if (table.seats.some((seat) => seat?.uid === actor.uid)) {
    throw new Error('You already have a seat at this table.')
  }
  if (table.seats[options.seat] !== null || options.seat < 0 || options.seat >= MAX_SEATS) {
    throw new Error('That seat is taken. Pick another seat.')
  }
  const seat: Seat = {
    uid: actor.uid,
    name: cleanText(actor.name, TEXT_LIMITS.playerName, 'Player'),
    stack: options.buyIn,
    sittingOut: false,
  }
  const seats = table.seats.map((current, index) => (index === options.seat ? seat : current))
  return withLog({ ...table, seats, updatedAt: actor.now }, `${seat.name} sat down.`)
}

const leaveTable = (table: TableState | null, actor: Actor) => {
  const index = table ? table.seats.findIndex((seat) => seat?.uid === actor.uid) : -1
  const seat = table?.seats[index]
  if (!table || !seat) throw new Error('You do not have a seat at this table.')
  if (inHand(table, actor.uid)) throw new Error('Wait for this hand to finish before you leave.')
  const seats = table.seats.map((current, at) => (at === index ? null : current))
  const nextHost = seats.find((current) => current !== null)?.uid ?? null
  const hostUid = table.hostUid === actor.uid || !nextHost ? nextHost : table.hostUid
  const empty = nextHost === null
  const next: TableState = {
    ...table,
    seats,
    hostUid,
    running: empty ? false : table.running,
    hand: empty ? null : table.hand,
    updatedAt: actor.now,
    ...(empty ? { log: [], history: [] } : {}),
  }
  return {
    table: empty ? next : withLog(next, `${seat.name} left with ${seat.stack} coins.`),
    cashOut: seat.stack,
  }
}

const setSittingOut = (table: TableState, sittingOut: boolean, actor: Actor): TableState => {
  if (!table.seats.some((seat) => seat?.uid === actor.uid)) throw new StaleActionError()
  const seats = table.seats.map((seat) =>
    seat?.uid === actor.uid ? { ...seat, sittingOut } : seat,
  )
  return { ...table, seats, updatedAt: actor.now }
}

const eligibleSeats = (table: TableState) =>
  table.seats.flatMap((seat, index) => (seat && !seat.sittingOut && seat.stack > 0 ? [index] : []))

const canStartHand = (table: TableState, now: number) => {
  if (eligibleSeats(table).length < MIN_PLAYERS) return false
  const hand = table.hand
  if (!hand) return true
  return hand.phase === 'done' && now >= (hand.endedAt ?? 0) + TIMING.nextHandMs
}

const postBlind = (player: HandPlayer, seat: Seat, amount: number) => {
  const paid = Math.min(seat.stack, amount)
  return {
    player: { ...player, bet: paid, committed: paid, allIn: paid === seat.stack },
    stack: seat.stack - paid,
  }
}

const blindActions = (small: HandPlayer, big: HandPlayer): HandAction[] => [
  { street: 'preflop', uid: small.uid, kind: 'sb', to: small.bet, pot: small.bet },
  { street: 'preflop', uid: big.uid, kind: 'bb', to: big.bet, pot: small.bet + big.bet },
]

const dealPlayers = (table: TableState) => {
  const eligible = eligibleSeats(table)
  const dealerSeat = eligible.find((seat) => seat > table.dealerSeat) ?? eligible[0]
  const start = eligible.indexOf(dealerSeat)
  const order = [...eligible.slice(start), ...eligible.slice(0, start)]
  return { dealerSeat, order }
}

const startHand = (table: TableState, actor: Actor, manual: boolean): TableState => {
  if (!canStartHand(table, actor.now)) throw new StaleActionError()
  if (!manual && !table.running) throw new StaleActionError()
  const { dealerSeat, order } = dealPlayers(table)
  const seats = [...table.seats]
  const blinds = blindIndexes(order.length)
  const players = order.map((index): HandPlayer => ({
    uid: (seats[index] as Seat).uid,
    seat: index,
    bet: 0,
    committed: 0,
    folded: false,
    allIn: false,
    acted: false,
    hole: null,
  }))
  for (const [at, amount] of [
    [blinds.small, table.blinds.small],
    [blinds.big, table.blinds.big],
  ] as const) {
    const seat = seats[order[at]] as Seat
    const posted = postBlind(players[at], seat, amount)
    players[at] = posted.player
    seats[order[at]] = { ...seat, stack: posted.stack }
  }
  const hand: Hand = {
    no: table.handNo + 1,
    phase: 'shuffle',
    street: 'preflop',
    players,
    deck: PLAIN_DECK.map((c) => ({ c, locks: [] })),
    shuffleTurn: 0,
    board: [],
    toAct: null,
    currentBet: table.blinds.big,
    minRaise: table.blinds.big,
    deadline: actor.now + TIMING.cryptoMs,
    endedAt: null,
    results: [],
    summary: '',
    actions: blindActions(players[blinds.small], players[blinds.big]),
  }
  return {
    ...table,
    seats,
    dealerSeat,
    handNo: hand.no,
    running: true,
    hand,
    updatedAt: actor.now,
  }
}

const setRunning = (table: TableState, running: boolean, actor: Actor): TableState => {
  if (table.hostUid !== actor.uid) throw new Error('Only the table host can do that.')
  return { ...table, running, updatedAt: actor.now }
}

const timeoutHand = (table: TableState, actor: Actor): TableState => {
  const hand = table.hand
  if (!hand || hand.phase === 'done' || actor.now < hand.deadline) throw new StaleActionError()
  const stalled = blockers(hand)
  const revealed = hand.players.some((player) => !player.folded && player.hole)
  if (hand.phase !== 'showdown' || !revealed) return cancelHand(table, hand, stalled, actor.now)
  const players = hand.players.map((player) =>
    stalled.includes(player.uid) ? { ...player, folded: true } : player,
  )
  return advance({ ...table, updatedAt: actor.now }, { ...hand, players }, actor.now)
}

export {
  buyInRange,
  canStartHand,
  cleanText,
  eligibleSeats,
  inHand,
  isFree,
  leaveTable,
  openTable,
  seatedCount,
  setRunning,
  setSittingOut,
  sitDown,
  startHand,
  timeoutHand,
  validBlinds,
}
export type { Actor }
