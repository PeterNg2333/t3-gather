import { formatCoins } from './coins.helper.ts'
import {
  DEFAULT_OPTIONS,
  MAX_SEATS,
  MIN_SEATS,
  POINT_LIMITS,
  TEXT_LIMITS,
  TIMING,
} from './constants.ts'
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
    throw new Error('有人搶先開咗呢張枱，揀過第二張啦。')
  }
  if (!validPointValue(options.pointValue)) {
    throw new Error(
      `每分金幣要喺 ${formatCoins(POINT_LIMITS.min)} 至 ${formatCoins(POINT_LIMITS.max)} 之間。`,
    )
  }
  return {
    version: 1,
    name: cleanText(options.name, TEXT_LIMITS.tableName, `${actor.name} 嘅枱`),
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
  if (!isActive(table)) throw new Error('開咗枱先可以坐低。')
  if (table.pause) throw new Error('牌局暫停緊，等陣先坐低。')
  if (hasOpenGame(table)) throw new Error('呢局玩緊，等完咗先坐低。')
  const { min, max } = buyInRange(table.pointValue, table.options)
  if (!Number.isInteger(options.buyIn) || options.buyIn < min || options.buyIn > max) {
    throw new Error(`買入要 ${formatCoins(min)} 至 ${formatCoins(max)} 金幣。`)
  }
  if (table.seats.some((seat) => seat?.uid === actor.uid)) {
    throw new Error('你已經坐咗喺呢張枱。')
  }
  if (options.seat < 0 || options.seat >= MAX_SEATS || table.seats[options.seat] !== null) {
    throw new Error('呢個位有人坐咗，揀過第二個位啦。')
  }
  const seat = {
    uid: actor.uid,
    name: cleanText(actor.name, TEXT_LIMITS.playerName, '玩家'),
    stack: options.buyIn,
  }
  const seats = table.seats.map((current, index) => (index === options.seat ? seat : current))
  return withLog(
    { ...table, seats, lastWinner: null, updatedAt: actor.now },
    `${seat.name} 帶咗 ${formatCoins(seat.stack)} 金幣坐低。`,
  )
}

const topUp = (table: TableState | null, options: { amount: number }, actor: Actor): TableState => {
  if (!isActive(table)) throw new Error('呢張枱已經散咗。')
  if (hasOpenGame(table) || table.pause) {
    throw new Error('等呢局完咗先可以加錢。')
  }
  const index = table.seats.findIndex((seat) => seat?.uid === actor.uid)
  const seat = table.seats[index]
  if (!seat) throw new Error('你未坐喺呢張枱。')
  const { max } = buyInRange(table.pointValue, table.options)
  if (!Number.isInteger(options.amount) || options.amount <= 0) {
    throw new Error('加錢要係正整數。')
  }
  if (seat.stack + options.amount > max) {
    throw new Error(`枱面錢唔可以多過 ${formatCoins(max)} 金幣。`)
  }
  const nextSeat = { ...seat, stack: seat.stack + options.amount }
  const seats = table.seats.map((current, at) => (at === index ? nextSeat : current))
  return withLog(
    { ...table, seats, updatedAt: actor.now },
    `${seat.name} 加咗 ${formatCoins(options.amount)} 金幣。`,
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
  if (!isActive(table)) throw new Error('呢張枱已經散咗。')
  if (hasOpenGame(table) || table.pause) {
    throw new Error('等呢局完咗先可以落枱。')
  }
  const index = table.seats.findIndex((seat) => seat?.uid === actor.uid)
  const seat = table.seats[index]
  if (!seat) throw new Error('你未坐喺呢張枱。')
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
      `${seat.name} 帶住 ${formatCoins(seat.stack)} 金幣落枱。`,
    ),
    cashOut: seat.stack,
  }
}

const endRoom = (table: TableState | null, actor: Actor): TableState => {
  if (!isActive(table)) throw new Error('呢張枱已經散咗。')
  if (table.hostUid !== actor.uid) throw new Error('只有枱主先可以散枱。')
  if (hasOpenGame(table) || table.pause) {
    throw new Error('等呢局完咗先可以散枱。')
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
  return withLog(ended, '散枱。大家可以喺大堂收返啲錢。')
}

const collectUnclaimed = (table: TableState | null, actor: Actor) => {
  if (!table) throw new Error('呢張枱冇人。')
  const mine = table.unclaimed.filter((entry) => entry.uid === actor.uid)
  if (mine.length === 0) throw new Error('呢張枱冇你可以收嘅錢。')
  const amount = mine.reduce((sum, entry) => sum + entry.amount, 0)
  const next: TableState = {
    ...table,
    unclaimed: table.unclaimed.filter((entry) => entry.uid !== actor.uid),
    updatedAt: actor.now,
  }
  return { table: next, amount }
}

const startIssue = (table: TableState, now: number): string | null => {
  if (!isActive(table)) return '呢張枱已經散咗。'
  if (table.pause) return '牌局暫停緊。'
  if (seatedCount(table) < MIN_SEATS) {
    return `等緊玩家（${seatedCount(table)}/${MAX_SEATS}，最少 ${MIN_SEATS} 人）。`
  }
  const min = coverCoins(table.pointValue, table.options)
  const short = table.seats.find((seat) => seat && seat.stack < min)
  if (short) return `${short.name} 最少要有 ${formatCoins(min)} 金幣，請加錢或者落枱。`
  if (hasOpenGame(table)) return '已經開緊局。'
  const game = table.game
  if (game?.phase === 'done' && now < (game.endedAt ?? 0) + TIMING.resultsMs) {
    return '睇緊結算。'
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
