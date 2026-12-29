import * as z from 'zod/mini'
import type { NoChannel, RoomSpec, SyncedGameRuntime } from '@/kernel/sdk.ts'
import { RadioBoardSchema, type RadioBoard } from './radio.dto.ts'
import { emptyRadioBoard } from './radio.reducer.ts'

type RadioPart = Record<string, never>

const OFFICE_RADIO_MAX_PARTS = 1

const officeRadioRoomSpec: RoomSpec<RadioBoard, RadioPart> = {
  schemaVersion: 1,
  board: RadioBoardSchema,
  part: z.strictObject({}),
  emptyBoard: emptyRadioBoard,
  maxParts: OFFICE_RADIO_MAX_PARTS,
  partWriters: 'any-member',
}

const officeRadioSync = {
  archetype: 'persistent-social',
  room: officeRadioRoomSpec,
} as const

type OfficeRadioRuntime = SyncedGameRuntime<NoChannel, typeof officeRadioSync>

export { officeRadioRoomSpec, officeRadioSync }
export type { OfficeRadioRuntime, RadioPart }
