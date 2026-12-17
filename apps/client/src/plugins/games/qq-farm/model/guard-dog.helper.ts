import { GUARD_DOG_CATALOG } from './constants.ts'
import { hashString } from './growth.helper.ts'
import type { ActiveDogBreed, GuardDogState, PlotState } from './types.ts'

const isDogOwned = (dog: GuardDogState): boolean => dog.breed !== 'none'

const ownedDogBreeds = (dog: GuardDogState): ActiveDogBreed[] => {
  const breeds = dog.ownedBreeds ? [...dog.ownedBreeds] : []
  if (dog.breed !== 'none' && !breeds.includes(dog.breed)) {
    breeds.push(dog.breed)
  }
  return breeds
}

const isDogActive = (dog: GuardDogState, now: number): boolean =>
  dog.breed !== 'none' && dog.fedUntil > now

const guardDogAsset = (dog: GuardDogState | undefined, now: number) => {
  if (!dog || dog.breed === 'none') return 'dog-kennel'
  const phase = isDogActive(dog, now) ? 'awake' : 'sleeping'
  return dog.breed === 'shiba' ? (`dog-${phase}` as const) : (`dog-${dog.breed}-${phase}` as const)
}

const dogCatchChancePercent = (dog: GuardDogState): number =>
  dog.breed === 'none' ? 0 : GUARD_DOG_CATALOG[dog.breed].catchChancePercent

const rollsDogCatch = (
  ownerUid: string,
  visitorUid: string,
  plot: PlotState,
  dog: GuardDogState,
  now: number,
): boolean => {
  const chance = dogCatchChancePercent(dog)
  const seed = `dog:${ownerUid}:${visitorUid}:${plot.id}:${plot.season}:${plot.plantedAt}:${now}`
  return chance > 0 && (hashString(seed) >>> 8) % 100 < chance
}

export {
  dogCatchChancePercent,
  guardDogAsset,
  isDogActive,
  isDogOwned,
  ownedDogBreeds,
  rollsDogCatch,
}
