import * as z from 'zod/mini'
import {
  CELL_COUNT,
  DIRECTIONS,
  MATCH_MS,
  MAX_POWER,
  POWER_UPS,
  STARTING_POWER,
} from './constants.ts'

const timestamp = z.int().check(z.gte(0))
const elapsed = z.int().check(z.gte(0), z.lte(MATCH_MS + 5000))
const cell = z.int().check(z.gte(0), z.lt(CELL_COUNT))
const uid = z.string().check(z.minLength(1), z.maxLength(128))
const team = z.literal([0, 1])
const move = z.enum(DIRECTIONS)
const level = (kind: (typeof POWER_UPS)[number]) =>
  z.int().check(z.gte(STARTING_POWER[kind]), z.lte(MAX_POWER[kind]))

const seat = z.object({ uid, name: z.string().check(z.minLength(1), z.maxLength(80)) })
const player = z.extend(seat, {
  team,
  cell,
  status: z.enum(['ready', 'trapped', 'out']),
  facing: z._default(move, 'down'),
  nextMoveAt: elapsed,
  trappedUntil: elapsed,
  power: z._default(
    z.object({ capacity: level('capacity'), range: level('range'), speed: level('speed') }),
    STARTING_POWER,
  ),
})
const frame = z.object({
  elapsed,
  players: z.array(player).check(z.minLength(2), z.maxLength(4)),
  crates: z.array(cell).check(z.maxLength(CELL_COUNT)),
  balloons: z
    .array(
      z.object({
        uid,
        cell,
        burstsAt: elapsed,
        range: z._default(level('range'), STARTING_POWER.range),
      }),
    )
    .check(z.maxLength(4 * MAX_POWER.capacity)),
  pickups: z._default(
    z.array(z.object({ cell, kind: z.enum(POWER_UPS) })).check(z.maxLength(CELL_COUNT)),
    [],
  ),
  drops: z._default(
    z.array(z.object({ cell, kind: z.enum(POWER_UPS) })).check(z.maxLength(CELL_COUNT)),
    [],
  ),
  splashes: z.array(cell).check(z.maxLength(CELL_COUNT)),
  splashUntil: elapsed,
  result: z.nullable(z.object({ winner: z.nullable(team) })),
})
const publicKey = z.string().check(z.length(88))
const sealed = z.string().check(z.minLength(40), z.maxLength(12_000))
const signal = z.object({ uid, publicKey, offer: sealed, answer: z.nullable(sealed) })
const room = z.object({
  version: z.literal(2),
  round: timestamp,
  phase: z.enum(['waiting', 'connecting', 'playing', 'finished']),
  updatedAt: timestamp,
  players: z.array(seat).check(z.maxLength(4)),
  hostUid: z.nullable(uid),
  publicKey: z.nullable(publicKey),
  signals: z.array(signal).check(z.maxLength(3)),
  result: z.nullable(z.object({ winner: z.nullable(team), aborted: z.boolean() })),
})
const input = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('move'), direction: z.nullable(move) }),
  z.object({ kind: z.literal('place') }),
])

type ArenaFrame = z.infer<typeof frame>
type Player = ArenaFrame['players'][number]
type Balloon = ArenaFrame['balloons'][number]
type RoomState = z.infer<typeof room>
type Seat = z.infer<typeof seat>
type Signal = z.infer<typeof signal>
type Move = z.infer<typeof move>
type Input = z.infer<typeof input>
type Team = z.infer<typeof team>
type Controls = { direction: Move | null; place: boolean }

const legacyRoom = z.object({ version: z.literal(1) })
const readRoom = (value: unknown): RoomState | null => {
  if (value === null || z.safeParse(legacyRoom, value).success) return null
  const result = z.safeParse(room, value)
  if (!result.success) throw new Error('This arena could not be loaded. Please update Gather.')
  return result.data
}

const readPacket = (data: unknown): unknown => {
  if (typeof data !== 'string' || data.length > 10_000) return null
  try {
    return JSON.parse(data) as unknown
  } catch {
    return null
  }
}

const readFrame = (data: unknown): ArenaFrame | null => {
  const result = z.safeParse(frame, readPacket(data))
  return result.success ? result.data : null
}

const readInput = (data: unknown): Input | null => {
  const result = z.safeParse(input, readPacket(data))
  return result.success ? result.data : null
}

export { readFrame, readInput, readRoom }
export type { ArenaFrame, Balloon, Controls, Input, Move, Player, RoomState, Seat, Signal, Team }
