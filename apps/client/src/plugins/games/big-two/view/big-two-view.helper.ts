import {
  BUY_IN_MULTIPLIER,
  MAX_SEATS,
  MIN_SEATS,
  TIMING,
  WEAK_HAND,
} from '@/plugins/games/big-two/model/constants.ts'
import { hasOpenGame, isActive, startIssue } from '@/plugins/games/big-two/model/table.reducer.ts'
import { buyInRange } from '@/plugins/games/big-two/model/scoring.helper.ts'
import type { TableState } from '@/plugins/games/big-two/model/table.dto.ts'

const tableStateLabel = (table: TableState | null): string => {
  if (!isActive(table))
    return table && (table.log.length > 0 || table.unclaimed.length > 0) ? '已散枱' : '空枱'
  if (table.pause) return '暫停'
  if (table.game && ['shuffle', 'deal', 'play', 'scoring'].includes(table.game.phase)) {
    return '開緊局'
  }
  return '等緊人'
}

const unclaimedFor = (table: TableState | null, uid: string): number =>
  table
    ? table.unclaimed
        .filter((entry) => entry.uid === uid)
        .reduce((sum, entry) => sum + entry.amount, 0)
    : 0

const initialOf = (name: string) => Array.from(name.trim())[0]?.toUpperCase() ?? '?'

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
  if (!uid) return '有位玩家'
  return table.seats.find((seat) => seat?.uid === uid)?.name ?? '有位玩家'
}

const statusLine = (table: TableState): string => {
  if (!isActive(table)) return '呢張枱已經散咗。'
  if (table.pause)
    return `暫停 — 等緊 ${table.pause.dropped.map((uid) => nameFor(table, uid)).join('、')} 返嚟`
  const game = table.game
  if (!game) {
    const count = table.seats.filter((seat) => seat !== null).length
    return count < MIN_SEATS
      ? `等緊玩家（${count}/${MAX_SEATS}，最少 ${MIN_SEATS} 人）。`
      : `${count} 人，可以開局。`
  }
  switch (game.phase) {
    case 'shuffle':
      return `洗牌中：${nameFor(table, game.players[game.shuffleTurn]?.uid)} 鎖緊副牌…`
    case 'deal':
      return game.mustIncludeDiamond3 ? '派牌中，搵緊階磚3…' : `派牌中，睇緊有冇${WEAK_HAND.name}…`
    case 'play': {
      const actor = game.toAct === null ? null : game.players[game.toAct]?.uid
      const leader = game.topPlay
        ? `枱面係 ${nameFor(table, game.topPlay.uid)} 嘅牌。`
        : `${nameFor(table, actor)} 話事。`
      return `輪到 ${nameFor(table, actor)}。${leader}`
    }
    case 'scoring':
      return '用各家牌匙核緊每手牌…'
    default:
      return game.summary || '呢局完咗。'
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
  initialOf,
  mySeat,
  nameFor,
  secondsLeft,
  startIssueText,
  statusLine,
  tableStateLabel,
  unclaimedFor,
}
