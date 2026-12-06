import * as z from 'zod/mini'
import { DATA_VALUES } from '@/shared/constants.ts'
import { EpochMsSchema, GameIdSchema, RoomIdSchema } from '@/shared/data/common.dto.ts'
import type { PositionSample } from '@/shared/types.ts'

const PresenceLocationSchema = z.discriminatedUnion('area', [
  z.object({ area: z.literal('lobby') }),
  z.object({ area: z.literal('game'), gameId: GameIdSchema, roomId: RoomIdSchema }),
])

const StatusSessionSchema = z.object({
  location: PresenceLocationSchema,
  lastSeen: EpochMsSchema,
})

const UserStatusSchema = z.object({
  sessions: z.optional(z.record(z.string(), StatusSessionSchema)),
  lastSeen: z.optional(EpochMsSchema),
})

const PositionSampleSchema: z.ZodMiniType<PositionSample> = z.object({
  x: z.number(),
  y: z.number(),
  f: z.enum(DATA_VALUES.facings),
  m: z.boolean(),
  t: EpochMsSchema,
})

type PresenceLocation = z.infer<typeof PresenceLocationSchema>
type StatusSession = z.infer<typeof StatusSessionSchema>
type UserStatus = z.infer<typeof UserStatusSchema>

export { PositionSampleSchema, PresenceLocationSchema, StatusSessionSchema, UserStatusSchema }
export type { PresenceLocation, StatusSession, UserStatus }
