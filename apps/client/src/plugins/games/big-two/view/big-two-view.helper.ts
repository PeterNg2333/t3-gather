import { BUY_IN_MULTIPLIER, MAX_SEATS, TIMING } from '@/plugins/games/big-two/model/constants.ts'
import { hasOpenGame, isActive, startIssue } from '@/plugins/games/big-two/model/table.reducer.ts'
import { buyInRange } from '@/plugins/games/big-two/model/scoring.helper.ts'
import type { TableState } from '@/plugins/games/big-two/model/table.dto.ts'

const tableStateLabel = (table: TableState | null): string => {
  if (!isActive(table))
    return table && (table.log.length > 0 || table.unclaimed.length > 0) ? 'Ended' : 'Free'
  if (table.pause) return 'Paused'
  if (table.game && ['shuffle', 'deal', 'play', 'scoring'].includes(table.game.phase)) {
    return 'Playing'
  }
  return 'Waiting'
}

const unclaimedFor = (table: TableState | null, uid: string): number =>
  table
    ? table.unclaimed
        .filter((entry) => entry.uid === uid)
        .reduce((sum, entry) => sum + entry.amount, 0)
    : 0

const mySeat = (table: TableState | null, uid: string) =>
  table ? table.seats.findIndex((seat) => seat?.uid === uid) : -1

const canLeave = (table: TableState) => !hasOpenGame(table) && !table.pause

const canEndRoom = (table: TableState) => !hasOpenGame(table) && !table.pause

const canStart = (table: TableState, now: number) => startIssue(table, now) === null

const startIssueText = (table: TableState, now: number) => startIssue(table, now)

const secondsLeft = (deadline: number, clock: number) =>
  Math.max(0, Math.ceil((deadline - clock) / 1000))

const formatClock = (ms: number) => {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${minutes}:${seconds.toString().padStart(2, '0')}`
}

const nameFor = (table: TableState, uid: string | null | undefined) => {
  if (!uid) return 'A player'
  return table.seats.find((seat) => seat?.uid === uid)?.name ?? 'A player'
}

const statusLine = (table: TableState): string => {
  if (!isActive(table)) return 'This room has ended.'
  if (table.pause)
    return `Paused — waiting for ${table.pause.dropped.map((uid) => nameFor(table, uid)).join(', ')}`
  const game = table.game
  if (!game) {
    const count = table.seats.filter((seat) => seat !== null).length
    return count < MAX_SEATS
      ? `Waiting for players (${count}/${MAX_SEATS}).`
      : 'Ready to start a game.'
  }
  switch (game.phase) {
    case 'shuffle':
      return `Shuffling: ${nameFor(table, game.players[game.shuffleTurn]?.uid)} is locking the deck…`
    case 'deal':
      return game.diamond3Holder ? 'Starting the first turn…' : 'Dealing and finding ♦3…'
    case 'play': {
      const actor = game.toAct === null ? null : game.players[game.toAct]?.uid
      const leader = game.topPlay
        ? `${nameFor(table, game.topPlay.uid)} has the top play.`
        : `${nameFor(table, actor)} leads.`
      return `${nameFor(table, actor)} to act. ${leader}`
    }
    case 'scoring':
      return 'Checking every play with each player’s card key…'
    default:
      return game.summary || 'Game finished.'
  }
}

const buyInLabels = (table: TableState) => buyInRange(table.pointValue, table.options)

export {
  BUY_IN_MULTIPLIER,
  TIMING,
  buyInLabels,
  canEndRoom,
  canLeave,
  canStart,
  formatClock,
  mySeat,
  nameFor,
  secondsLeft,
  startIssueText,
  statusLine,
  tableStateLabel,
  unclaimedFor,
}
