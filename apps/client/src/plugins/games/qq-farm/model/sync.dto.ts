import * as z from 'zod/mini'
import { isPartKey, type Uid } from '@/kernel/sdk.ts'
import { ROOM_LIMITS } from './constants.ts'
import { clampStoredFeeding } from './feeding-migration.helper.ts'
import { PlayerFarmSchema } from './state.dto.ts'
import type { PlayerFarm } from './types.ts'

interface FarmBoard {
  seats: Record<Uid, number>
  nextSeat: number
}

type FarmPart = Omit<PlayerFarm, 'coins' | 'vouchers'>

const FarmBoardSchema = z
  .strictObject({
    seats: z.record(
      z.string().check(z.refine(isPartKey)),
      z.int().check(z.gte(0), z.lt(ROOM_LIMITS.maxPlayers)),
    ),
    nextSeat: z.int().check(z.gte(0), z.lte(ROOM_LIMITS.maxPlayers)),
  })
  .check(
    z.refine((board) => {
      const seats = Object.values(board.seats)
      return new Set(seats).size === seats.length && board.nextSeat === Math.max(-1, ...seats) + 1
    }),
  )

const FarmPartSchema = z.pipe(
  z.transform(clampStoredFeeding),
  z.custom<FarmPart>((input) => {
    if (typeof input !== 'object' || input === null || Array.isArray(input)) return false
    if ('coins' in input || 'vouchers' in input) return false
    const candidate = { ...input, coins: 0, vouchers: 0 }
    const parsed = PlayerFarmSchema.safeParse(candidate)
    return parsed.success && isPartKey(parsed.data.uid)
  }),
)

export { FarmBoardSchema, FarmPartSchema }
export type { FarmBoard, FarmPart }
