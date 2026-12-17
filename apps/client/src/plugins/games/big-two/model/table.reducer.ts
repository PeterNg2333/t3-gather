import { DEFAULT_OPTIONS, MAX_SEATS, POINT_LIMITS, TEXT_LIMITS, TIMING } from './constants.ts'
import { buyInRange, coverCoins } from './scoring.helper.ts'
import type { GamePhase, Seat, TableState, UnclaimedEntry } from './table.dto.ts'

interface Actor {
  uid: string
  name: string
  now: number
}

class StaleActionError extends Error {}

const OPEN_PHASES: readonly GamePhase[] = ['shuffle', 'deal', 'play', 'scoring']

const cleanText = (text: string, limit: number, fallback: string) =>
  text.replace(/\s+/g, ' ').trim().slice(0, limit) || fallback

const withLog = (table: TableState, line: string): TableState => ({
  ...table,
  log: [...table.log, line.slice(0, 240)].slice(-TEXT_LIMITS.log),
})

const isActive = (table: TableState | null): table is TableState & { hostUid: string } =>
  Boolean(table && table.hostUid)

const hasOpenGame = (table: TableState) =>
  Boolean(table.game && OPEN_PHASES.includes(table.game.phase))

const hasPlayedGame = (table: TableState) => Boolean(table.game && table.game.phase === 'done')

const seatedCount = (table: TableState | null) =>
  table ? table.seats.filter((seat) => seat !== null).length : 0

const isFree = (table: TableState | null) => !table || !table.hostUid

const validPointValue = (value: number) =>
  Number.isInteger(value) && value >= POINT_LIMITS.min && value <= POINT_LIMITS.max

const tableReserves = (table: TableState | null) =>
  table
    ? table.seats.reduce((sum, seat) => sum + (seat?.stack ?? 0), 0) +
      table.unclaimed.reduce((sum, entry) => sum + entry.amount, 0)
    : 0

const mergeUnclaimed = (
  current: readonly UnclaimedEntry[],
  additions: readonly UnclaimedEntry[],
): UnclaimedEntry[] => {
  const merged = new Map<string, UnclaimedEntry>()
  for (const entry of [...current, ...additions]) {
    const existing = merged.get(entry.uid)
    merged.set(entry.uid, {
      uid: entry.uid,
      name: existing?.name ?? entry.name,
      amount: (existing?.amount ?? 0) + entry.amount,
    })
  }
  return [...merged.values()]
}

const openTable = (
  previous: TableState | null,
  options: { name: string; pointValue: number },
  actor: Actor,
): TableState => {
  if (previous && previous.hostUid) {
    throw new Error('Someone opened this table first. Pick another table.')
  }
  if (!validPointValue(options.pointValue)) {
    throw new Error(`Choose a point value from ${POINT_LIMITS.min} to ${POINT_LIMITS.max}.`)
  }
  return {
    version: 1,
    name: cleanText(options.name, TEXT_LIMITS.tableName, `${actor.name}'s table`),
    hostUid: actor.uid,
    pointValue: options.pointValue,
    options: { ...DEFAULT_OPTIONS },
    seats: Array.from({ length: MAX_SEATS }, () => null),
    unclaimed: previous?.unclaimed ?? [],
    gameNo: 0,
    lastWinner: null,
    game: null,
    pause: null,
    history: [],
    log: [],
    updatedAt: actor.now,
  }
}

const sitDown = (
  table: TableState | null,
  options: { seat: number; buyIn: number },
  actor: Actor,
): TableState => {
  if (!isActive(table)) throw new Error('Open this room before you sit down.')
  if (table.pause) throw new Error('The game is paused. Wait before you sit down.')
  const { min, max } = buyInRange(table.pointValue, table.options)
  if (!Number.isInteger(options.buyIn) || options.buyIn < min || options.buyIn > max) {
    throw new Error(`Buy in for ${min} to ${max} coins.`)
  }
  if (table.seats.some((seat) => seat?.uid === actor.uid)) {
    throw new Error('You already have a seat at this table.')
  }
  if (options.seat < 0 || options.seat >= MAX_SEATS || table.seats[options.seat] !== null) {
    throw new Error('That seat is taken. Pick another seat.')
  }
  const seat = {
    uid: actor.uid,
    name: cleanText(actor.name, TEXT_LIMITS.playerName, 'Player'),
    stack: options.buyIn,
  }
  const seats = table.seats.map((current, index) => (index === options.seat ? seat : current))
  return withLog(
    { ...table, seats, lastWinner: null, updatedAt: actor.now },
    `${seat.name} sat down with ${seat.stack} coins.`,
  )
}

const topUp = (table: TableState | null, options: { amount: number }, actor: Actor): TableState => {
  if (!isActive(table)) throw new Error('This room has ended.')
  if (hasOpenGame(table) || table.pause) {
    throw new Error('Wait for this game to finish before you top up.')
  }
  const index = table.seats.findIndex((seat) => seat?.uid === actor.uid)
  const seat = table.seats[index]
  if (!seat) throw new Error('You do not have a seat at this table.')
  const { max } = buyInRange(table.pointValue, table.options)
  if (!Number.isInteger(options.amount) || options.amount <= 0) {
    throw new Error('Top up with a positive whole number of coins.')
  }
  if (seat.stack + options.amount > max) {
    throw new Error(`Your table stack cannot be more than ${max} coins.`)
  }
  const nextSeat = { ...seat, stack: seat.stack + options.amount }
  const seats = table.seats.map((current, at) => (at === index ? nextSeat : current))
  return withLog(
    { ...table, seats, updatedAt: actor.now },
    `${seat.name} topped up ${options.amount} coins.`,
  )
}

const nextHostUid = (
  currentHostUid: string,
  leavingUid: string,
  remaining: readonly Seat[],
): string | null => {
  if (remaining.length === 0) return null
  if (currentHostUid === leavingUid) return remaining[0]?.uid ?? null
  return currentHostUid
}

const leaveTable = (table: TableState | null, actor: Actor) => {
  if (!isActive(table)) throw new Error('This room has ended.')
  if (hasOpenGame(table) || table.pause) {
    throw new Error('Wait for this game to finish before you leave.')
  }
  const index = table.seats.findIndex((seat) => seat?.uid === actor.uid)
  const seat = table.seats[index]
  if (!seat) throw new Error('You do not have a seat at this table.')
  const seats = table.seats.map((current, at) => (at === index ? null : current))
  const remaining = seats.filter((current) => current !== null)
  const empty = remaining.length === 0
  const hostUid = nextHostUid(table.hostUid, actor.uid, remaining)
  const next: TableState = {
    ...table,
    seats,
    hostUid,
    lastWinner: null,
    game: empty ? null : table.game,
    pause: empty ? null : table.pause,
    updatedAt: actor.now,
  }
  return {
    table: withLog(
      empty ? { ...next, log: [], history: [] } : next,
      `${seat.name} left with ${seat.stack} coins.`,
    ),
    cashOut: seat.stack,
  }
}

const endRoom = (table: TableState | null, actor: Actor): TableState => {
  if (!isActive(table)) throw new Error('This room has already ended.')
  if (table.hostUid !== actor.uid) throw new Error('Only the room host can end this room.')
  if (hasOpenGame(table) || table.pause) {
    throw new Error('Wait for this game to finish before you end the room.')
  }
  const additions = table.seats.flatMap((seat) =>
    seat ? [{ uid: seat.uid, name: seat.name, amount: seat.stack }] : [],
  )
  const ended: TableState = {
    ...table,
    hostUid: null,
    seats: Array.from({ length: MAX_SEATS }, () => null),
    unclaimed: mergeUnclaimed(table.unclaimed, additions),
    game: null,
    pause: null,
    lastWinner: null,
    updatedAt: actor.now,
  }
  return withLog(ended, 'The room ended. Players can collect their coins in the lobby.')
}

const collectUnclaimed = (table: TableState | null, actor: Actor) => {
  if (!table) throw new Error('This table is empty.')
  const mine = table.unclaimed.filter((entry) => entry.uid === actor.uid)
  if (mine.length === 0) throw new Error('You have no coins to collect from this table.')
  const amount = mine.reduce((sum, entry) => sum + entry.amount, 0)
  const next: TableState = {
    ...table,
    unclaimed: table.unclaimed.filter((entry) => entry.uid !== actor.uid),
    updatedAt: actor.now,
  }
  return { table: next, amount }
}

const startIssue = (table: TableState, now: number): string | null => {
  if (!isActive(table)) return 'This room has ended.'
  if (table.pause) return 'The game is paused.'
  if (seatedCount(table) < MAX_SEATS) {
    return `Waiting for players (${seatedCount(table)}/${MAX_SEATS}).`
  }
  const min = coverCoins(table.pointValue, table.options)
  const short = table.seats.find((seat) => seat && seat.stack < min)
  if (short) return `${short.name} needs at least ${min} coins. Top up or leave.`
  if (hasOpenGame(table)) return 'A game is already running.'
  const game = table.game
  if (game?.phase === 'done' && now < (game.endedAt ?? 0) + TIMING.resultsMs) {
    return 'Results are showing.'
  }
  return null
}

export {
  StaleActionError,
  cleanText,
  collectUnclaimed,
  endRoom,
  hasOpenGame,
  hasPlayedGame,
  isActive,
  isFree,
  leaveTable,
  mergeUnclaimed,
  openTable,
  seatedCount,
  sitDown,
  startIssue,
  tableReserves,
  topUp,
  validPointValue,
  withLog,
}
export type { Actor }
