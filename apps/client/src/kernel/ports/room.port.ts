import type * as z from 'zod/mini'
import type { Interest } from '@/kernel/ports/feed.port.ts'
import type {
  TokenBalanceRequest,
  TokenChange,
  TokenManifest,
  TokenSpec,
} from '@/kernel/ports/tokens.port.ts'
import type { PartKey } from '@/shared/data/part-key.dto.ts'
import type { TokenId } from '@/shared/data/token-id.dto.ts'
import type { Dispose, Uid, User } from '@/shared/types.ts'

type PartWriters = 'owner-only' | 'any-member'

type RoomFailHandler = (error: Error) => void

interface Turn {
  player: User
  now: number
}

interface LegacySource<TPart, TBoard = unknown> {
  roomId?: string
  readPart(legacyState: unknown, key: PartKey): TPart | null
  readBoard?(legacyState: unknown): TBoard
  readBalances?(legacyState: unknown, key: PartKey): Readonly<Record<string, number>> | null
  readReserves?(legacyState: unknown): Readonly<Record<string, number>>
}

interface RoomSpec<TBoard, TPart> {
  schemaVersion: number
  board: z.ZodMiniType<TBoard>
  part: z.ZodMiniType<TPart>
  emptyBoard(): TBoard
  maxParts: number
  partWriters: PartWriters
  legacy?: LegacySource<TPart, TBoard>
}

interface TokenIssuer {
  gameId: string
  spec: TokenSpec
  room: RoomSpec<unknown, unknown>
}

interface RoomTokenContext {
  manifest: TokenManifest
  issuers: ReadonlyMap<TokenId, TokenIssuer>
}

interface RoomTurnOptions {
  tokens?: readonly TokenBalanceRequest[]
}

interface RoomView<TBoard, TPart> {
  board: TBoard
  part(key: PartKey): TPart | null
  balance(ownerUid: Uid, tokenId: TokenId): number | null
}

interface RoomPatch<TBoard, TPart> {
  board?: TBoard
  parts?: ReadonlyMap<PartKey, TPart>
  tokens?: readonly TokenChange[]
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
  watchBalance(
    ownerUid: Uid,
    tokenId: TokenId,
    receive: (balance: number | null) => void,
    fail: RoomFailHandler,
    interest?: Interest,
  ): Dispose
  transact(
    keys: readonly PartKey[],
    change: RoomChange<TBoard, TPart>,
    options?: RoomTurnOptions,
  ): Promise<void>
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
  RoomTokenContext,
  RoomTurnOptions,
  RoomView,
  TokenIssuer,
  Turn,
}
