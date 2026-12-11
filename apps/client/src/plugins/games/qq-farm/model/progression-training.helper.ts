import { xpForNextLevel } from './growth.helper.ts'
import { getProgress, isDomainLevelCapped } from './progression.helper.ts'
import type { PlayerFarm } from './types.ts'

type TrainingDomain = 'pasture' | 'workshop'
const TRAINING_CONFIG = { dailySessions: 3, cooldownMs: 3_600_000, xpRatio: 0.05 } as const
const JST_OFFSET_MS = 9 * 3_600_000
const DAY_MS = 86_400_000
const trainingOffer = (
  farm: PlayerFarm | null | undefined,
  domain: TrainingDomain,
  now: number,
) => {
  const progress = getProgress(farm, domain)
  const level = progress.level
  const dayKey = Math.floor((Math.max(0, now) + JST_OFFSET_MS) / DAY_MS)
  const today = progress.training?.dayKey === dayKey ? progress.training : undefined
  const sessionXp = Math.floor(xpForNextLevel(level) * TRAINING_CONFIG.xpRatio)
  return {
    level,
    capped: isDomainLevelCapped(farm, domain),
    dayKey,
    xp: Math.min(today?.sessionXp ?? sessionXp, sessionXp),
    cost: 80 + 40 * level + 4 * level ** 2,
    cropQuantity: 4 + Math.floor((level - 1) / 5),
    remaining: Math.max(0, TRAINING_CONFIG.dailySessions - (today?.count ?? 0)),
    nextAt: progress.training ? progress.training.lastAt + TRAINING_CONFIG.cooldownMs : 0,
    resetAt: (dayKey + 1) * DAY_MS - JST_OFFSET_MS,
  }
}

export { TRAINING_CONFIG, trainingOffer }
export type { TrainingDomain }
