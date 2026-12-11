import * as z from 'zod/mini'
import { DATA_VALUES, PROJECTILE_KINDS } from '@/shared/constants.ts'
import { EpochMsSchema, GameIdSchema, RoomIdSchema } from '@/shared/data/common.dto.ts'
import type { PositionSample } from '@/shared/types.ts'

const GameActivityActionSchema = z.enum([
  'plant',
  'water',
  'harvest',
  'care',
  'fish',
  'process',
  'decorate',
  'visit',
])

const PresenceLocationSchema = z.discriminatedUnion('area', [
  z.object({ area: z.literal('lobby') }),
  z.object({
    area: z.literal('game'),
    gameId: GameIdSchema,
    roomId: RoomIdSchema,
    activity: z.optional(
      z.object({ action: GameActivityActionSchema, until: z.int().check(z.gte(0)) }),
    ),
  }),
])

const RosterLocationSchema = z.discriminatedUnion('area', [
  z.strictObject({ area: z.literal('lobby') }),
  z.strictObject({ area: z.literal('game'), gameId: GameIdSchema, roomId: RoomIdSchema }),
])

const RosterSessionSchema = z.strictObject({
  location: RosterLocationSchema,
  lastSeen: EpochMsSchema,
  t3Active: z.optional(z.boolean()),
})

const UserRosterSchema = z.strictObject({
  sessions: z.optional(z.record(z.string(), RosterSessionSchema)),
  lastSeen: z.optional(EpochMsSchema),
})

const StatusSessionSchema = z.object({
  location: PresenceLocationSchema,
  lastSeen: EpochMsSchema,
  t3Active: z.optional(z.boolean()),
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
  action: z.optional(z.string().check(z.regex(/^[a-z][a-z0-9-]{0,31}$/))),
  mount: z.optional(z.literal('horse')),
  arena: z.optional(
    z.object({
      hp: z.int().check(z.gte(0), z.lte(500)),
      maxHp: z.int().check(z.gte(10), z.lte(500)),
    }),
  ),
})

const ProjectileShotSchema = z.object({
  k: z.enum(PROJECTILE_KINDS),
  x: z.number(),
  y: z.number(),
  a: z.int().check(z.gte(0), z.lt(360)),
  t: EpochMsSchema,
  n: z.int().check(z.gte(0)),
})

const SkillCastSchema = z.object({
  k: z.literal('skill'),
  x: z.number(),
  y: z.number(),
  a: z.int().check(z.gte(0), z.lt(360)),
  t: EpochMsSchema,
  n: z.int().check(z.gte(0)),
  s: z.int().check(z.gte(1)),
})

const EffectPointerSchema = z.object({
  t: EpochMsSchema,
  x: z.number(),
  y: z.number(),
})

const EffectBodySchema = z.object({
  t: EpochMsSchema,
  spec: z.unknown(),
})

const EffectQuotaSchema = z.object({
  t: EpochMsSchema,
  d: z.int().check(z.gte(0)),
  c: z.int().check(z.gte(0)),
})

type PresenceLocation = z.infer<typeof PresenceLocationSchema>
type RosterLocation = z.infer<typeof RosterLocationSchema>
type GameActivityAction = z.infer<typeof GameActivityActionSchema>
type StatusSession = z.infer<typeof StatusSessionSchema>
type UserStatus = z.infer<typeof UserStatusSchema>
type ProjectileShot = z.infer<typeof ProjectileShotSchema>
type SkillCast = z.infer<typeof SkillCastSchema>
type EffectPointer = z.infer<typeof EffectPointerSchema>

export {
  EffectBodySchema,
  EffectPointerSchema,
  EffectQuotaSchema,
  PositionSampleSchema,
  GameActivityActionSchema,
  PresenceLocationSchema,
  RosterLocationSchema,
  UserRosterSchema,
  ProjectileShotSchema,
  SkillCastSchema,
  StatusSessionSchema,
  UserStatusSchema,
}
export type {
  EffectPointer,
  GameActivityAction,
  PresenceLocation,
  RosterLocation,
  ProjectileShot,
  SkillCast,
  StatusSession,
  UserStatus,
}
