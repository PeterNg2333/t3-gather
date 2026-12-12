import { CROP_CATALOG, CROP_IDS } from './crops.catalog.ts'
import { xpForNextLevel } from './growth.helper.ts'
import { getProgress, isDomainLevelCapped } from './progression.helper.ts'
import type { CropId, FarmDomain, PlayerFarm } from './types.ts'

const TRAINING_DOMAINS = ['farm', 'pasture', 'workshop'] as const satisfies readonly FarmDomain[]
type TrainingCrops = Partial<Record<CropId, number>>

const trainingOffer = (farm: PlayerFarm | undefined, domain: FarmDomain, crops: TrainingCrops) => {
  const progress = getProgress(farm, domain)
  const capped = isDomainLevelCapped(farm, domain)
  const credit = farm?.trainingCredit ?? 0
  const coins = farm?.coins ?? 0
  const cap = domain === 'farm' ? Infinity : (farm?.level ?? 1)
  let limit = domain === 'farm' ? coins : -progress.xp
  for (let level = progress.level; level < cap && limit < coins; level++) {
    limit += xpForNextLevel(level)
  }
  const budget = Math.max(0, Math.min(coins, limit))
  const used: TrainingCrops = {}
  let value = credit
  for (const id of CROP_IDS) {
    const count = crops[id] ?? 0
    const price = CROP_CATALOG[id].sellPrice
    const quantity = Math.min(count, Math.ceil((budget - value) / price))
    if (quantity > 0) {
      used[id] = quantity
      value += quantity * price
    }
  }
  const xp = Math.min(budget, value)
  let level = progress.level
  let remaining = progress.xp + xp
  while (level < cap && remaining >= xpForNextLevel(level)) {
    remaining -= xpForNextLevel(level)
    level++
  }
  const earnedLevel = domain !== 'farm' && xp === 0 && level > progress.level
  return { capped, xp, used, level, remaining, credit: value - xp, budget, earnedLevel }
}

export { TRAINING_DOMAINS, trainingOffer }
export type { TrainingCrops }
