import { FIRESTORE_ERRORS, GAME_ROOMS } from '@/kernel/firebase/constants.ts'
import { SERVER_TIME, type DataPort, type DocRef } from '@/kernel/ports/data.port.ts'
import type { GameRoom } from '@/kernel/ports/data.port.ts'
import { SHARED_PATTERNS } from '@/shared/constants.ts'
import type { Dispose, User } from '@/shared/types.ts'

interface GameRoomOptions {
  gameId: string
  roomId: string
  player(): User
  now(): number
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
    return this.attemptTurn(change, 1)
  }

  private async attemptTurn(change: GameRoomChange<TState>, attempt: number): Promise<void> {
    const { gameId, roomId, player, now } = this.options
    let readRevision = 0
    try {
      await this.data.transact(async (transaction) => {
        const current = await transaction.get(this.ref)
        readRevision = current?.revision ?? 0
        const turn = { player: player(), now: now() }
        const state = change(current ? (current.state as TState) : null, turn)
        transaction.set(this.ref, {
          gameId,
          roomId,
          schemaVersion: GAME_ROOMS.schemaVersion,
          revision: readRevision + 1,
          updatedAt: SERVER_TIME,
          updatedBy: turn.player.uid,
          state: state as Record<string, unknown>,
        })
      })
    } catch (error) {
      if (attempt < GAME_ROOMS.maxAttempts && (await this.wasOvertaken(error, readRevision))) {
        return this.attemptTurn(change, attempt + 1)
      }
      throw error
    }
  }

  private async wasOvertaken(error: unknown, readRevision: number): Promise<boolean> {
    const code = (error as { code?: unknown } | null)?.code
    if (code !== FIRESTORE_ERRORS.permissionDenied) {
      return false
    }
    const latest = await this.data.transact((transaction) => transaction.get(this.ref))
    return (latest?.revision ?? 0) !== readRevision
  }
}

export { GameRoomService }
