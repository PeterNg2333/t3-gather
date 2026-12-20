import type { DocRef } from '@/kernel/ports/data.port.ts'
import type { RoomSpec, RoomTokenContext } from '@/kernel/ports/room.port.ts'
import type { PartKey } from '@/shared/data/part-key.dto.ts'
import type { User } from '@/shared/types.ts'
import type { RoomBackoff } from './room-retry.helper.ts'

interface PartitionedRoomOptions<TBoard, TPart> {
  gameId: string
  roomId: string
  spec: RoomSpec<TBoard, TPart>
  tokens?: RoomTokenContext
  player(): User
  now(): number
  backoff?: RoomBackoff
}
interface StoredEnvelope {
  revision: number
  schemaVersion: number
  state: Record<string, unknown>
  syncVersion?: number
  maxParts?: number
  partKeys?: string[]
  partWriters?: string
  balances?: Record<string, number>
  reserves?: Record<string, number>
}
interface PartRead<TPart> {
  stored: StoredEnvelope | null
  value: TPart | null
  migrated: boolean
  balances: Record<string, number>
}
interface TurnRead<TBoard, TPart> {
  boardStored: StoredEnvelope | null
  board: TBoard
  parts: Map<PartKey, PartRead<TPart>>
  reserves: Record<string, number>
}
type RoomRef = DocRef<'gameRooms'> | DocRef<'parts'>
type ReadRevisions = Map<string, { ref: RoomRef; revision: number }>

export type { PartitionedRoomOptions, StoredEnvelope, PartRead, TurnRead, RoomRef, ReadRevisions }
