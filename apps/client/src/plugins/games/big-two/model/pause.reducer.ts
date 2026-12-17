import { cancelVoid } from './game.reducer.ts'
import { TIMING } from './constants.ts'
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
  if (!isActive(table)) throw new Error('This room has ended.')
  const seated = table.seats.some((seat) => seat?.uid === droppedUid)
  if (!seated) throw new Error('That player is not seated at this table.')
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
      ? cancelVoid(table, table.game, actor.now, 'Game cancelled: a player did not reconnect.')
      : table
  const additions = cancelled.seats.flatMap((seat) =>
    seat ? [{ uid: seat.uid, name: seat.name, amount: seat.stack }] : [],
  )
  const ended: TableState = {
    ...cancelled,
    hostUid: null,
    seats: Array.from({ length: 4 }, () => null),
    unclaimed: mergeUnclaimed(cancelled.unclaimed, additions),
    game: null,
    pause: null,
    lastWinner: null,
    updatedAt: actor.now,
  }
  return withLog(
    ended,
    'The room ended: a player did not reconnect. Everyone can collect their coins.',
  )
}

const pauseExpired = (table: TableState, now: number) =>
  Boolean(table.pause && now >= table.pause.resumeBy)

const idlePlayer = (table: TableState): string | null => {
  const game = table.game
  if (!game || game.phase !== 'play' || table.pause) return null
  return game.players.find((player) => player.autoMoves >= 3)?.uid ?? null
}

export { endRoomOnTimeout, idlePlayer, pauseExpired, pauseGame, resumeGame }
