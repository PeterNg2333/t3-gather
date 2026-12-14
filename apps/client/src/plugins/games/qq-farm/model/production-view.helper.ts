import { createProduction } from './production.catalog.ts'
import { migrateProduction } from './save-migration.helper.ts'
import { byproductCount, type ReadyProduction } from './production.helper.ts'
import { ANIMAL_CATALOG } from './pasture.catalog.ts'
import { animalTimings, pastureHazards, pastureStage, settlePasture } from './pasture.helper.ts'
import { fishGrowMs } from './pond.catalog.ts'
import { canVisitorStealPlot, evaluatePlot } from './growth.helper.ts'
import { hasSeat } from './seat.helper.ts'
import type { WorkshopIngredient, WorkshopRecipe } from './workshop.catalog.ts'
import type { ByproductId, PastureAnimalSlot, PlayerFarm, PondFishSlot } from './types.ts'

const projectProduction = (farm: PlayerFarm | undefined, now: number): ReadyProduction => {
  const stock = migrateProduction(farm?.production ?? createProduction(), now) as ReadyProduction
  settlePasture(stock, now)
  return stock
}
const animalRemainingMs = (
  animal: PastureAnimalSlot,
  stage: ReturnType<typeof pastureStage>,
  timing: ReturnType<typeof animalTimings>,
  maxCycles: number,
  now: number,
): number => {
  if (stage === 'cub' || stage === 'growing') {
    return Math.max(0, animal.placedAt + timing.growMs - now)
  }
  if (animal.cyclesDone < maxCycles) {
    return timing.cycleMs - (animal.fedMs ?? 0)
  }
  return 0
}

const animalStatus = (animal: PastureAnimalSlot, stock: ReadyProduction, now: number) => {
  const spec = ANIMAL_CATALOG[animal.species]
  const timing = animalTimings(animal)
  const stage = pastureStage(animal, now)
  return {
    stage,
    remaining: animalRemainingMs(animal, stage, timing, spec.maxCycles, now),
    paused: stage === 'producing' && animal.cyclesDone < spec.maxCycles && stock.fodder === 0,
  }
}
const canStealPasture = (animal: PastureAnimalSlot): boolean =>
  animal.readyBatches > 0 &&
  animal.stolenBySeats === 0 &&
  (animal.stolenCount ?? 0) < animal.readyBatches
const pastureCollectionFits = (stock: ReadyProduction): boolean => {
  const totals = new Map<ByproductId, number>()
  for (const animal of stock.animals) {
    const spec = ANIMAL_CATALOG[animal.species]
    if (animal.readyBatches > 0)
      totals.set(
        spec.byproductId,
        (totals.get(spec.byproductId) ?? 0) +
          animal.readyBatches * spec.batchQty -
          (animal.stolenCount ?? 0),
      )
  }
  return [...totals].every(([id, quantity]) => byproductCount(stock, id) + quantity <= 999)
}
const canScoopFish = (fish: PondFishSlot, seat: number | undefined, now: number): boolean =>
  seat !== undefined &&
  now >= fish.placedAt + fishGrowMs(fish) &&
  fish.stolenCount < 2 &&
  !hasSeat(fish.stolenBySeats, seat)
const heldIngredient = (
  farm: PlayerFarm | undefined,
  stock: ReadyProduction,
  item: WorkshopIngredient,
): number => {
  if (item.kind === 'poop') return stock.poop
  if (item.kind === 'crop') return farm?.barn[item.id] ?? 0
  if (item.kind === 'byproduct') return byproductCount(stock, item.id)
  if (item.kind === 'fish') return stock.fish[item.id] ?? 0
  return stock.products[item.id] ?? 0
}
const outputHeld = (
  farm: PlayerFarm | undefined,
  stock: ReadyProduction,
  recipe: WorkshopRecipe,
): number => {
  const output = recipe.output
  if (output.kind === 'item') return farm?.items[output.id] ?? 0
  if (output.kind === 'seed') return farm?.seeds[output.id] ?? 0
  return stock.products[output.id] ?? 0
}
const farmBatchCounts = (farm: PlayerFarm | undefined, now: number) => {
  const plots = farm?.plots.filter((plot) => plot.unlocked) ?? []
  return {
    harvest: plots.filter((plot) => evaluatePlot(plot, now).stage === 'mature').length,
    plow: plots.filter((plot) => plot.withered).length,
    care: plots.filter((plot) => {
      const state = evaluatePlot(plot, now)
      return plot.cropId && !plot.withered && (state.dry || state.weeds > 0 || state.pests > 0)
    }).length,
  }
}
const friendActionCounts = (
  farm: PlayerFarm | undefined,
  seat: number | undefined,
  now: number,
) => {
  if (!farm || seat === undefined) return { crops: 0, pasture: 0, fish: 0, care: 0, total: 0 }
  const stock = projectProduction(farm, now)
  const hazards = pastureHazards(stock, now)
  const crops = farm.plots.filter((plot) => canVisitorStealPlot(plot, seat, now)).length
  const pasture = stock.animals.filter(canStealPasture).length
  const fish = stock.pondSlots.filter((slot) => canScoopFish(slot, seat, now)).length
  const care =
    farmBatchCounts(farm, now).care +
    hazards.mosquitoes +
    hazards.poop +
    Number(stock.animals.length > 0 && stock.fodder <= 990)
  return { crops, pasture, fish, care, total: crops + pasture + fish + care }
}
export {
  projectProduction,
  animalStatus,
  canStealPasture,
  canScoopFish,
  heldIngredient,
  outputHeld,
  farmBatchCounts,
  friendActionCounts,
  pastureCollectionFits,
}
