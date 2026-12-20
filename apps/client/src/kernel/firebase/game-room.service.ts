import { GAME_ROOMS } from '@/kernel/firebase/constants.ts'
import { SERVER_TIME, type DataPort, type DocRef } from '@/kernel/ports/data.port.ts'
import type { GameRoom } from '@/kernel/ports/data.port.ts'
import { SHARED_PATTERNS } from '@/shared/constants.ts'
import type { Dispose, User } from '@/shared/types.ts'
import { retryRoomTurn, type RoomBackoff, type RoomTurnAttempt } from './room-retry.helper.ts'

interface GameRoomOptions {
  gameId: string
  roomId: string
  player(): User
  now(): number
  backoff?: RoomBackoff
}

type GameRoomChange<TState> = (state: TState | null, turn: { player: User; now: number }) => TState

class GameRoomService<TState> implements GameRoom<TState> {
  private readonly data: DataPort
  private readonly options: GameRoomOptions
  private readonly ref: DocRef<'gameRooms'>

  constructor(data: DataPort, options: GameRoomOptions) {
    if (!SHARED_PATTERNS.pluginId.test(options.gameId)) {
      throw new Error(`Invalid game ID "${options.gameId}"`)
    }
    if (!SHARED_PATTERNS.roomId.test(options.roomId)) {
      throw new Error(`Invalid room ID "${options.roomId}"`)
    }
    this.data = data
    this.options = options
    this.ref = {
      collection: 'gameRooms',
      id: `${options.gameId}${GAME_ROOMS.idSeparator}${options.roomId}`,
    }
  }

  subscribe(receive: (state: TState | null) => void, fail: (error: Error) => void): Dispose {
    return this.data.watchDoc(
      this.ref,
      (room) => receive(room ? (room.state as TState) : null),
      fail,
    )
  }

  transact(change: GameRoomChange<TState>): Promise<void> {
    return retryRoomTurn(() => this.startTurn(change), this.options.backoff)
  }

  private startTurn(change: GameRoomChange<TState>): RoomTurnAttempt {
    const { gameId, roomId, player, now } = this.options
    let readRevision: number | null = null
    return {
      run: () =>
        this.data.transact(async (transaction) => {
          const current = await transaction.get(this.ref)
          const revision = current?.revision ?? 0
          readRevision = revision
          const turn = { player: player(), now: now() }
          const state = change(current ? (current.state as TState) : null, turn)
          transaction.set(this.ref, {
            gameId,
            roomId,
            schemaVersion: GAME_ROOMS.schemaVersion,
            revision: revision + 1,
            updatedAt: SERVER_TIME,
            updatedBy: turn.player.uid,
            state: state as Record<string, unknown>,
          })
        }),
      wasOvertaken: () => this.wasOvertaken(readRevision),
    }
  }

  private async wasOvertaken(readRevision: number | null): Promise<boolean> {
    if (readRevision === null) return false
    const latest = await this.data.transact((transaction) => transaction.get(this.ref))
    return (latest?.revision ?? 0) !== readRevision
  }
}

export { GameRoomService }
