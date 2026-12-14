import * as z from 'zod/mini'
import { isPartKey, type Uid } from '@/kernel/sdk.ts'
import { ROOM_LIMITS } from './constants.ts'
import { migrateStoredFarmPart } from './save-migration.helper.ts'
import { PLAYER_FARM_PART_SHAPE } from './state.dto.ts'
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

const FarmPartRecordSchema: z.ZodMiniType<FarmPart> = z
  .looseObject(PLAYER_FARM_PART_SHAPE)
  .check(
    z.refine(
      (part) =>
        isPartKey(part.uid) && !Object.hasOwn(part, 'coins') && !Object.hasOwn(part, 'vouchers'),
    ),
  )

const FarmPartSchema: z.ZodMiniType<FarmPart> = z.pipe(
  z.transform(migrateStoredFarmPart),
  FarmPartRecordSchema,
)

export { FarmBoardSchema, FarmPartSchema }
export type { FarmBoard, FarmPart }
