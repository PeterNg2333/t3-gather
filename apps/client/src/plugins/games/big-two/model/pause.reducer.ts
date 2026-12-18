import { cancelVoid } from './game.reducer.ts'
import { MAX_SEATS, TIMING } from './constants.ts'
import {
  StaleActionError,
  hasOpenGame,
  isActive,
  mergeUnclaimed,
  withLog,
  type Actor,
} from './table.reducer.ts'
import type { Pause, TableState } from './table.dto.ts'

const activePhase = (table: TableState) =>
  Boolean(table.game && ['shuffle', 'deal', 'play', 'scoring'].includes(table.game.phase))

const pauseGame = (
  table: TableState | null,
  actor: Actor,
  droppedUid: string,
  cause: Pause['cause'],
): TableState => {
  if (!isActive(table)) throw new Error('呢張枱已經散咗。')
  const seated = table.seats.some((seat) => seat?.uid === droppedUid)
  if (!seated) throw new Error('呢位玩家唔喺呢張枱。')
  const now = actor.now
  if (table.pause) {
    if (table.pause.dropped.includes(droppedUid)) return table
    const dropped = [...table.pause.dropped, droppedUid]
    const pause: Pause = {
      ...table.pause,
      dropped,
      resumeBy: Math.min(table.pause.resumeBy, now + TIMING.reconnectMs),
      cause: table.pause.cause === 'idle' || cause === 'idle' ? 'idle' : 'presence',
    }
    return { ...table, pause, updatedAt: now }
  }
  const game = table.game
  const turnLeftMs = game && activePhase(table) ? Math.max(0, game.deadline - now) : 0
  const pause: Pause = {
    since: now,
    resumeBy: now + TIMING.reconnectMs,
    dropped: [droppedUid],
    cause,
    turnLeftMs,
  }
  return { ...table, pause, updatedAt: now }
}

const resumeGame = (table: TableState | null, actor: Actor): TableState => {
  if (!isActive(table) || !table.pause) throw new StaleActionError()
  if (!table.pause.dropped.includes(actor.uid)) throw new StaleActionError()
  const dropped = table.pause.dropped.filter((uid) => uid !== actor.uid)
  const now = actor.now
  const game = table.game
  const resetGame = game
    ? {
        ...game,
        players: game.players.map((player) =>
          player.uid === actor.uid ? { ...player, autoMoves: 0 } : player,
        ),
      }
    : null
  if (dropped.length > 0) {
    return {
      ...table,
      game: resetGame,
      pause: { ...table.pause, dropped },
      updatedAt: now,
    }
  }
  const resumed =
    resetGame && game && activePhase(table)
      ? {
          ...table,
          game: { ...resetGame, deadline: now + table.pause.turnLeftMs },
          pause: null,
          updatedAt: now,
        }
      : { ...table, game: resetGame, pause: null, updatedAt: now }
  return resumed
}

const endRoomOnTimeout = (table: TableState | null, actor: Actor): TableState => {
  if (!isActive(table) || !table.pause) throw new StaleActionError()
  if (actor.now < table.pause.resumeBy) throw new StaleActionError()
  const cancelled =
    hasOpenGame(table) && table.game
      ? cancelVoid(table, table.game, actor.now, '呢局作廢：有玩家冇返嚟。')
      : table
  const additions = cancelled.seats.flatMap((seat) =>
    seat ? [{ uid: seat.uid, name: seat.name, amount: seat.stack }] : [],
  )
  const ended: TableState = {
    ...cancelled,
    hostUid: null,
    seats: Array.from({ length: MAX_SEATS }, () => null),
    unclaimed: mergeUnclaimed(cancelled.unclaimed, additions),
    game: null,
    pause: null,
    lastWinner: null,
    updatedAt: actor.now,
  }
  return withLog(ended, '散枱：有玩家冇返嚟。大家可以喺大堂收返啲錢。')
}

const pauseExpired = (table: TableState, now: number) =>
  Boolean(table.pause && now >= table.pause.resumeBy)

const idlePlayer = (table: TableState): string | null => {
  const game = table.game
  if (!game || game.phase !== 'play' || table.pause) return null
  return game.players.find((player) => player.autoMoves >= 3)?.uid ?? null
}

export { endRoomOnTimeout, idlePlayer, pauseExpired, pauseGame, resumeGame }
