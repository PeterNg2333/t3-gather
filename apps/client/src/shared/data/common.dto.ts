import * as z from 'zod/mini'
import { SHARED_PATTERNS } from '@/shared/constants.ts'

const EpochMsSchema = z.number().check(z.gte(0))
const UidSchema = z.string().check(z.minLength(1))
const GameIdSchema = z.string().check(z.regex(SHARED_PATTERNS.pluginId))
const RoomIdSchema = z.string().check(z.regex(SHARED_PATTERNS.roomId))

export { EpochMsSchema, GameIdSchema, RoomIdSchema, UidSchema }
