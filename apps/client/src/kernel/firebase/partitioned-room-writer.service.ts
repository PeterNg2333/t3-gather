import { GAME_ROOMS } from '@/kernel/firebase/constants.ts'
import type { DataTransaction } from '@/kernel/ports/data.port.ts'
import type { RoomPatch, Turn } from '@/kernel/ports/room.port.ts'
import type { PartKey } from '@/shared/data/part-key.dto.ts'
import type { PartitionedRoomCodec } from './partitioned-room-codec.service.ts'
import { sameValue } from './partitioned-room.helper.ts'
import type { PartRead, TurnRead } from './partitioned-room.types.ts'

class PartitionedRoomWriter<TBoard, TPart> {
  constructor(private readonly codec: PartitionedRoomCodec<TBoard, TPart>) {}
  write(
    transaction: DataTransaction,
    read: TurnRead<TBoard, TPart>,
    patch: RoomPatch<TBoard, TPart>,
    turn: Turn,
  ): void {
    const writes = this.partWrites(read, patch, turn)
    const previous = read.boardStored?.partKeys ?? []
    const keys = [...new Set([...previous, ...writes.map(([key]) => key)])]
    if (keys.length > this.codec.options.spec.maxParts)
      throw new Error('This room has reached its part limit')
    this.writeBoard(transaction, read, patch, turn, keys)
    for (const [key, value] of writes)
      this.writePart(transaction, key, value, read.parts.get(key)!, turn)
  }

  private writeBoard(
    transaction: DataTransaction,
    read: TurnRead<TBoard, TPart>,
    patch: RoomPatch<TBoard, TPart>,
    turn: Turn,
    keys: string[],
  ): void {
    const changed = patch.board !== undefined && !sameValue(patch.board, read.board)
    const reservesChanged = !sameValue(read.reserves, read.boardStored?.reserves ?? {})
    const keysChanged = keys.length !== (read.boardStored?.partKeys?.length ?? 0)
    if (read.boardStored && !changed && !reservesChanged && !keysChanged) return
    const state = this.codec.encode(
      this.codec.options.spec.board,
      patch.board ?? read.board,
      'board',
    )
    const includeReserves =
      Object.keys(read.reserves).length > 0 || this.codec.options.tokens?.manifest.uses?.length
    transaction.set(this.codec.boardRef, {
      ...this.codec.envelope(read.boardStored, state, turn),
      syncVersion: GAME_ROOMS.syncVersion,
      maxParts: this.codec.options.spec.maxParts,
      partKeys: keys,
      partWriters: this.codec.options.spec.partWriters,
      ...(includeReserves ? { reserves: read.reserves } : {}),
    })
  }

  private writePart(
    transaction: DataTransaction,
    key: PartKey,
    value: TPart,
    part: PartRead<TPart>,
    turn: Turn,
  ): void {
    const state = this.codec.encode(this.codec.options.spec.part, value, key)
    if (Object.keys(state).length > GAME_ROOMS.maxPartStateKeys)
      throw new Error(`Part "${key}" has more than ${GAME_ROOMS.maxPartStateKeys} fields`)
    if (JSON.stringify(state).length > GAME_ROOMS.maxPartChars)
      throw new Error(`Part "${key}" is larger than ${GAME_ROOMS.maxPartChars} characters`)
    const includeBalances = this.codec.issued().length > 0 || part.stored?.balances !== undefined
    transaction.set(this.codec.partRef(key), {
      ...this.codec.envelope(part.stored, state, turn),
      partKey: key,
      ...(includeBalances ? { balances: part.balances } : {}),
    })
  }

  private partWrites(
    read: TurnRead<TBoard, TPart>,
    patch: RoomPatch<TBoard, TPart>,
    turn: Turn,
  ): [PartKey, TPart][] {
    const patched = patch.parts ?? new Map<PartKey, TPart>()
    for (const key of patched.keys()) {
      if (!read.parts.has(key)) throw new Error(`Part "${key}" is not in this turn's keys`)
      if (!this.codec.canWrite(key, turn.player))
        throw new Error(`Only the owner can write part "${key}"`)
    }
    const writes: [PartKey, TPart][] = []
    for (const [key, part] of read.parts) {
      const hasPatch = patched.has(key)
      const next = hasPatch ? patched.get(key)! : part.value
      const balancesChanged = !sameValue(part.balances, part.stored?.balances ?? {})
      if (
        next !== null &&
        this.codec.canWrite(key, turn.player) &&
        ((hasPatch && (!part.stored || !sameValue(next, part.value))) ||
          part.migrated ||
          balancesChanged)
      )
        writes.push([key, next])
    }
    return writes
  }
}

export { PartitionedRoomWriter }
