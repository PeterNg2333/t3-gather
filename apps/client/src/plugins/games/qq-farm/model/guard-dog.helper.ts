import { STEAL_CONFIG } from './constants.ts'
import { hashString } from './growth.helper.ts'
import type { DogBreed, GuardDogState, PlotState } from './types.ts'

const CATCH_CHANCE_PERCENT: Readonly<Record<DogBreed, number>> = {
  none: 0,
  shiba: STEAL_CONFIG.shibaCatchChancePercent,
  spotted: STEAL_CONFIG.spottedCatchChancePercent,
  husky: 65,
}

const isDogOwned = (dog: GuardDogState): boolean => dog.breed !== 'none'

const isDogActive = (dog: GuardDogState, now: number): boolean =>
  dog.breed !== 'none' && dog.fedUntil > now

const guardDogAsset = (dog: GuardDogState | undefined, now: number) => {
  if (!dog || dog.breed === 'none') return 'dog-kennel'
  const phase = isDogActive(dog, now) ? 'awake' : 'sleeping'
  return dog.breed === 'shiba' ? (`dog-${phase}` as const) : (`dog-${dog.breed}-${phase}` as const)
}

const dogCatchChancePercent = (dog: GuardDogState): number => CATCH_CHANCE_PERCENT[dog.breed]

const rollsDogCatch = (
  ownerUid: string,
  visitorUid: string,
  plot: PlotState,
  dog: GuardDogState,
  now: number,
): boolean => {
  const chance = dogCatchChancePercent(dog)
  const seed = `dog:${ownerUid}:${visitorUid}:${plot.id}:${plot.season}:${plot.plantedAt}:${now}`
  return chance > 0 && hashString(seed) % 100 < chance
}

export { dogCatchChancePercent, isDogActive, isDogOwned, rollsDogCatch, guardDogAsset }
