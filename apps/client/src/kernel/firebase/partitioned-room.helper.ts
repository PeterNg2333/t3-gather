import type { RoomRef } from './partitioned-room.types.ts'
import type { TokenId } from '@/shared/data/token-id.dto.ts'
import type { Uid } from '@/shared/types.ts'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const sameValue = (left: unknown, right: unknown): boolean =>
  JSON.stringify(left) === JSON.stringify(right)
const asError = (error: unknown): Error =>
  error instanceof Error ? error : new Error(String(error))
const walletKey = (ownerUid: Uid, tokenId: TokenId): string => JSON.stringify([ownerUid, tokenId])
const scopeKey = (gameId: string, roomId: string): string => JSON.stringify([gameId, roomId])
const refKey = (ref: RoomRef): string => JSON.stringify(ref)
const validAmount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

export { isRecord, sameValue, asError, walletKey, scopeKey, refKey, validAmount }
