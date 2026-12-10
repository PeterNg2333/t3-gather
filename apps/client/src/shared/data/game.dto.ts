import * as z from 'zod/mini'
import { DATA_VALUES, SHARED_PATTERNS } from '@/shared/constants.ts'
import { EpochMsSchema, GameIdSchema, RoomIdSchema, UidSchema } from '@/shared/data/common.dto.ts'

const PositiveIntSchema = z.int().check(z.gte(1))
const TokenBalancesSchema = z.record(
  z.string().check(z.regex(SHARED_PATTERNS.tokenId)),
  z.int().check(z.gte(0), z.lte(Number.MAX_SAFE_INTEGER)),
)

const GameRoomDocSchema = z.object({
  gameId: GameIdSchema,
  roomId: RoomIdSchema,
  schemaVersion: PositiveIntSchema,
  revision: PositiveIntSchema,
  updatedAt: EpochMsSchema,
  updatedBy: UidSchema,
  state: z.record(z.string(), z.unknown()),
  partWriters: z.optional(z.enum(DATA_VALUES.partWriters)),
  syncVersion: z.optional(z.literal(1)),
  maxParts: z.optional(z.int().check(z.gte(1), z.lte(50))),
  partKeys: z.optional(
    z.array(z.string().check(z.regex(SHARED_PATTERNS.partKey))).check(z.maxLength(50)),
  ),
  reserves: z.optional(TokenBalancesSchema),
})

const GameRoomPartDocSchema = z.object({
  gameId: GameIdSchema,
  roomId: RoomIdSchema,
  partKey: z.string().check(z.regex(SHARED_PATTERNS.partKey)),
  schemaVersion: PositiveIntSchema,
  revision: PositiveIntSchema,
  updatedAt: EpochMsSchema,
  updatedBy: UidSchema,
  state: z.record(z.string(), z.unknown()),
  balances: z.optional(TokenBalancesSchema),
})

const InvitationDocSchema = z.object({
  fromUid: UidSchema,
  toUid: UidSchema,
  gameId: GameIdSchema,
  roomId: RoomIdSchema,
  status: z.enum(DATA_VALUES.invitationStatuses),
  createdAt: EpochMsSchema,
})

type GameRoomDoc = z.infer<typeof GameRoomDocSchema>
type GameRoomPartDoc = z.infer<typeof GameRoomPartDocSchema>
type InvitationDoc = z.infer<typeof InvitationDocSchema>
type InvitationStatus = InvitationDoc['status']

export { GameRoomDocSchema, GameRoomPartDocSchema, InvitationDocSchema }
export type { GameRoomDoc, GameRoomPartDoc, InvitationDoc, InvitationStatus }
