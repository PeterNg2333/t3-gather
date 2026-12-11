import { CROP_CATALOG } from './crops.catalog.ts'
import { TRAINING_CONFIG, XP_EXCHANGE } from './constants.ts'
import { xpForNextLevel } from './growth.helper.ts'
import { getProgress, isDomainLevelCapped } from './progression.helper.ts'
import type { CropId, FarmDomain, PlayerFarm } from './types.ts'

type TrainingDomain = FarmDomain
const TRAINING_DOMAINS = ['farm', 'pasture', 'workshop'] as const satisfies readonly FarmDomain[]
const JST_OFFSET_MS = 9 * 3_600_000
const DAY_MS = 86_400_000

const trainingCropQuantity = (coinValue: number, cropId: CropId): number =>
  Math.max(1, Math.ceil(coinValue / CROP_CATALOG[cropId].sellPrice))

const trainingOffer = (
  farm: PlayerFarm | null | undefined,
  domain: TrainingDomain,
  now: number,
) => {
  const progress = getProgress(farm, domain)
  const level = progress.level
  const dayKey = Math.floor((Math.max(0, now) + JST_OFFSET_MS) / DAY_MS)
  const today = progress.training?.dayKey === dayKey ? progress.training : undefined
  const sessionXp = Math.max(1, Math.floor(xpForNextLevel(level) * TRAINING_CONFIG.xpRatio))
  const xp = Math.min(today?.sessionXp ?? sessionXp, sessionXp)
  return {
    level,
    capped: isDomainLevelCapped(farm, domain),
    dayKey,
    xp,
    cost: Math.ceil(xp * XP_EXCHANGE.coinsPerXp),
    remaining: Math.max(0, TRAINING_CONFIG.dailySessions - (today?.count ?? 0)),
    nextAt: progress.training ? progress.training.lastAt + TRAINING_CONFIG.cooldownMs : 0,
    resetAt: (dayKey + 1) * DAY_MS - JST_OFFSET_MS,
  }
}

export { TRAINING_CONFIG, TRAINING_DOMAINS, trainingCropQuantity, trainingOffer }
export type { TrainingDomain }
