import { ANIMAL_BALANCE_V2 } from './pasture.catalog.ts'
import type { AnimalId } from './types.ts'

const HOUR_MS = 3_600_000

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isAnimalId = (value: unknown): value is AnimalId =>
  typeof value === 'string' && Object.hasOwn(ANIMAL_BALANCE_V2, value)

const clampAnimalFeeding = (animal: unknown): unknown => {
  if (!isObject(animal) || animal.timingVersion !== 2 || !isAnimalId(animal.species)) return animal
  const { fedMs } = animal
  const cycleMs = ANIMAL_BALANCE_V2[animal.species].cycleHours * HOUR_MS
  if (typeof fedMs !== 'number' || fedMs < cycleMs) return animal
  return { ...animal, fedMs: cycleMs - 1 }
}

const clampStoredFeeding = (input: unknown): unknown => {
  if (!isObject(input) || !isObject(input.production)) return input
  const { animals } = input.production
  if (!Array.isArray(animals)) return input
  const clamped = animals.map(clampAnimalFeeding)
  if (clamped.every((animal, index) => animal === animals[index])) return input
  return { ...input, production: { ...input.production, animals: clamped } }
}

export { clampStoredFeeding }
