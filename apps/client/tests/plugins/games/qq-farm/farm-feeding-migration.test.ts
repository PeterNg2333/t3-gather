import { describe, expect, test } from 'vitest'
import {
  ANIMAL_BALANCE_V2,
  LEGACY_ANIMAL_TIMES,
} from '@/plugins/games/qq-farm/model/pasture.catalog.ts'
import { FarmPartSchema, type FarmPart } from '@/plugins/games/qq-farm/model/sync.dto.ts'
import { hydrateFarmPart, splitFarmPart } from '@/plugins/games/qq-farm/model/sync.helper.ts'
import type { PastureAnimalSlot } from '@/plugins/games/qq-farm/model/types.ts'
import { maxedPlayer } from './farm-capacity.fixture.ts'

const DUCK_CYCLE_MS = ANIMAL_BALANCE_V2.duck.cycleHours * 3_600_000
const SAVED_DUCK_FED_MS = 13_145_457

const partWithDuck = (fedMs: number, timingVersion?: 2) => {
  const { state, balances } = splitFarmPart(maxedPlayer(0))
  const animals = state.production!.animals!
  const index = animals.findIndex((animal) => animal.species === 'duck')
  const duck: PastureAnimalSlot = { ...animals[index], fedMs, timingVersion }
  if (timingVersion === undefined) delete duck.timingVersion
  animals[index] = duck
  return { state, balances, index }
}

const parsedFedMs = (state: FarmPart, index: number): number | undefined => {
  const parsed = FarmPartSchema.safeParse(state)
  expect(parsed.success).toBe(true)
  return parsed.data!.production!.animals![index].fedMs
}

describe('Farm feeding progress after shorter animal cycles', () => {
  test('opens a saved farm whose duck was fed longer than the new 3 hour cycle', () => {
    expect(SAVED_DUCK_FED_MS).toBeGreaterThan(DUCK_CYCLE_MS)
    const { state, balances, index } = partWithDuck(SAVED_DUCK_FED_MS, 2)
    const before = structuredClone(state)
    const parsed = FarmPartSchema.safeParse(state)
    expect(parsed.success).toBe(true)
    expect(parsed.data!.production!.animals![index].fedMs).toBe(DUCK_CYCLE_MS - 1)
    expect(state).toEqual(before)
    expect(() => hydrateFarmPart(parsed.data!, balances)).not.toThrow()
  })

  test.each([
    [DUCK_CYCLE_MS, DUCK_CYCLE_MS - 1],
    [DUCK_CYCLE_MS - 1, DUCK_CYCLE_MS - 1],
    [0, 0],
  ])('maps stored fedMs %i to %i at the cycle boundary', (stored, expected) => {
    const { state, index } = partWithDuck(stored, 2)
    expect(parsedFedMs(state, index)).toBe(expected)
  })

  test('keeps valid parts unchanged and leaves other animals untouched', () => {
    const { state } = splitFarmPart(maxedPlayer(0))
    const parsed = FarmPartSchema.safeParse(state)
    expect(parsed.success).toBe(true)
    expect(parsed.data).toBe(state)
    const { state: clampedState, index } = partWithDuck(SAVED_DUCK_FED_MS, 2)
    const animals = FarmPartSchema.safeParse(clampedState).data!.production!.animals!
    animals.forEach((animal, position) => {
      if (position !== index) expect(animal).toEqual(clampedState.production!.animals![position])
    })
  })

  test('still rejects legacy timing animals that overflow their original cycle', () => {
    const overflow = LEGACY_ANIMAL_TIMES.duck.cycleMs
    const { state } = partWithDuck(overflow)
    expect(FarmPartSchema.safeParse(state).success).toBe(false)
  })

  test('still rejects non-numeric feeding progress', () => {
    const { state, index } = partWithDuck(0, 2)
    const animals: unknown[] = state.production!.animals!
    animals[index] = { ...state.production!.animals![index], fedMs: '13145457' }
    expect(FarmPartSchema.safeParse(state).success).toBe(false)
  })
})
