import type * as z from 'zod/mini'
import type { PartKey } from '@/shared/data/part-key.dto.ts'
import type { Dispose, User } from '@/shared/types.ts'

type Interest = 'focus' | 'detect' | 'view'

type PartWriters = 'owner-only' | 'any-member'

type RoomFailHandler = (error: Error) => void

interface Turn {
  player: User
  now: number
}

interface LegacySource<TPart> {
  roomId: string
  readPart(legacyState: unknown, key: PartKey): TPart | null
}

interface RoomSpec<TBoard, TPart> {
  schemaVersion: number
  board: z.ZodMiniType<TBoard>
  part: z.ZodMiniType<TPart>
  emptyBoard(): TBoard
  maxParts: number
  partWriters: PartWriters
  legacy?: LegacySource<TPart>
}

interface RoomView<TBoard, TPart> {
  board: TBoard
  part(key: PartKey): TPart | null
}

interface RoomPatch<TBoard, TPart> {
  board?: TBoard
  parts?: ReadonlyMap<PartKey, TPart>
}

type RoomChange<TBoard, TPart> = (
  view: RoomView<TBoard, TPart>,
  turn: Turn,
) => RoomPatch<TBoard, TPart>

interface PartitionedRoom<TBoard, TPart> {
  watchBoard(receive: (board: TBoard) => void, fail: RoomFailHandler, interest?: Interest): Dispose
  watchPart(
    key: PartKey,
    receive: (part: TPart | null) => void,
    fail: RoomFailHandler,
    interest?: Interest,
  ): Dispose
  transact(keys: readonly PartKey[], change: RoomChange<TBoard, TPart>): Promise<void>
}

export type {
  Interest,
  LegacySource,
  PartWriters,
  PartitionedRoom,
  RoomChange,
  RoomFailHandler,
  RoomPatch,
  RoomSpec,
  RoomView,
  Turn,
}
