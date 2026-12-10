import * as z from 'zod/mini'
import { DATA_VALUES, SHARED_PATTERNS } from '@/shared/constants.ts'
import { EpochMsSchema, GameIdSchema, RoomIdSchema, UidSchema } from '@/shared/data/common.dto.ts'

const PositiveIntSchema = z.int().check(z.gte(1))

const GameRoomDocSchema = z.object({
  gameId: GameIdSchema,
  roomId: RoomIdSchema,
  schemaVersion: PositiveIntSchema,
  revision: PositiveIntSchema,
  updatedAt: EpochMsSchema,
  updatedBy: UidSchema,
  state: z.record(z.string(), z.unknown()),
  partWriters: z.optional(z.enum(DATA_VALUES.partWriters)),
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
