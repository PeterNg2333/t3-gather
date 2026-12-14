import {
  ANIMAL_BALANCE_V2,
  ANIMAL_CATALOG,
  ENCLOSURE_UPGRADES,
  FODDER_UNIT,
  LEGACY_ANIMAL_TIMES,
  PASTURE_LIMITS,
} from './pasture.catalog.ts'
import { getProgress } from './progression.helper.ts'
import type { PastureAnimalSlot, FarmProduction, PlayerFarm, Enclosure } from './types.ts'
import type { ReadyProduction } from './production.helper.ts'

const animalTimings = (animal: PastureAnimalSlot) => ({
  growMs:
    animal.timingVersion === 2
      ? ANIMAL_BALANCE_V2[animal.species].growHours * 3_600_000
      : LEGACY_ANIMAL_TIMES[animal.species].growMs,
  cycleMs:
    animal.timingVersion === 2
      ? ANIMAL_BALANCE_V2[animal.species].cycleHours * 3_600_000
      : LEGACY_ANIMAL_TIMES[animal.species].cycleMs,
})
const enclosureCapacity = (
  farm: PlayerFarm | null | undefined,
  stock: FarmProduction,
  enclosure: Enclosure,
): number => {
  const tier = (enclosure === 'nest' ? stock.nestLevel : stock.penLevel) ?? 1
  const level = getProgress(farm, 'pasture').level
  return ENCLOSURE_UPGRADES[enclosure]
    .slice(0, tier)
    .reduce((capacity, upgrade) => (level >= upgrade.level ? upgrade.slots : capacity), 2)
}
const nextEnclosureUpgrade = (
  farm: PlayerFarm | undefined,
  stock: ReadyProduction,
  enclosure: Enclosure,
) => {
  const tier = enclosure === 'nest' ? stock.nestLevel : stock.penLevel
  const capacity = enclosureCapacity(farm, stock, enclosure)
  const upgrades = ENCLOSURE_UPGRADES[enclosure]
  const next = upgrades.find((step) => step.slots > capacity)
  if (!next) return null
  const paid = upgrades[tier - 1].slots >= next.slots
  const locked = getProgress(farm, 'pasture').level < next.level
  return { ...next, capacity, paid, locked, affordable: (farm?.coins ?? 0) >= next.cost }
}
const pastureStage = (
  animal: PastureAnimalSlot,
  now: number,
): 'cub' | 'growing' | 'producing' | 'harvestable' => {
  const spec = ANIMAL_CATALOG[animal.species]
  const { growMs } = animalTimings(animal)
  if (now < animal.placedAt + growMs * 0.4) return 'cub'
  if (now < animal.placedAt + growMs) return 'growing'
  return animal.cyclesDone >= spec.maxCycles && animal.readyBatches === 0
    ? 'harvestable'
    : 'producing'
}
const settlePasture = (stock: ReadyProduction, now: number): void => {
  let cursor = stock.troughUpdatedAt
  if (now <= cursor) return
  if (stock.animals.length === 0) {
    stock.poopClearedAt += now - cursor
    stock.mosquitoClearedAt += now - cursor
  }
  let credit = stock.fodder * FODDER_UNIT - stock.fodderUsed
  while (cursor < now) {
    const unfinished = stock.animals.filter(
      (animal) => animal.cyclesDone < ANIMAL_CATALOG[animal.species].maxCycles,
    )
    const active = unfinished.filter(
      (animal) => animal.placedAt + animalTimings(animal).growMs <= cursor,
    )
    const nextMaturity = Math.min(
      now,
      ...unfinished
        .filter((animal) => !active.includes(animal))
        .map((animal) => animal.placedAt + animalTimings(animal).growMs),
    )
    if (!active.length || credit <= 0) {
      cursor = nextMaturity
      continue
    }
    const rate = active.reduce((sum, animal) => {
      const spec = ANIMAL_CATALOG[animal.species]
      return sum + (FODDER_UNIT * spec.fodderPerCycle) / animalTimings(animal).cycleMs
    }, 0)
    const fedTime = Math.floor(credit / rate)
    if (fedTime === 0) {
      credit = 0
      cursor = nextMaturity
      continue
    }
    const nextCycle = Math.min(
      ...active.map((animal) => cursor + animalTimings(animal).cycleMs - (animal.fedMs ?? 0)),
    )
    const end = Math.min(now, nextMaturity, nextCycle, cursor + fedTime)
    const elapsed = end - cursor
    credit -= elapsed * rate
    for (const animal of active) {
      animal.fedMs = (animal.fedMs ?? 0) + elapsed
      if (animal.fedMs === animalTimings(animal).cycleMs) {
        animal.fedMs = 0
        animal.cyclesDone += 1
        animal.readyBatches += 1
        animal.stolenBySeats = 0
        animal.lastProducedAt = end
      }
    }
    cursor = end
  }
  stock.fodder = Math.ceil(credit / FODDER_UNIT)
  stock.fodderUsed = stock.fodder * FODDER_UNIT - credit
  stock.troughUpdatedAt = now
}
const pastureHazards = (stock: FarmProduction, now: number) => {
  const time = stock.animals?.length ? now : (stock.troughUpdatedAt ?? now)
  return {
    mosquitoes: Math.min(
      3,
      Math.max(
        0,
        Math.floor((time - (stock.mosquitoClearedAt ?? time)) / PASTURE_LIMITS.mosquitoSpawnMs),
      ),
    ),
    poop: Math.min(
      3,
      Math.max(0, Math.floor((time - (stock.poopClearedAt ?? time)) / PASTURE_LIMITS.poopSpawnMs)),
    ),
  }
}
const clearPastureHazard = (
  stock: ReadyProduction,
  now: number,
  kind: 'poop' | 'mosquitoes',
): void => {
  const interval = kind === 'poop' ? PASTURE_LIMITS.poopSpawnMs : PASTURE_LIMITS.mosquitoSpawnMs
  const key = kind === 'poop' ? 'poopClearedAt' : 'mosquitoClearedAt'
  const raw = Math.max(0, Math.floor((now - stock[key]) / interval))
  const count = Math.min(3, raw)
  if (!count) throw new Error('No pasture hazard is ready.')
  stock[key] += (raw - count + 1) * interval
}
export {
  FODDER_UNIT,
  animalTimings,
  enclosureCapacity,
  nextEnclosureUpgrade,
  pastureStage,
  settlePasture,
  pastureHazards,
  clearPastureHazard,
}
