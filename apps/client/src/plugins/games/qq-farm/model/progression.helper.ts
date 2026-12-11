import type { FarmDomain, FarmProgress, PlayerFarm } from './types.ts'

const getProgress = (
  farm: PlayerFarm | null | undefined,
  domain: FarmDomain,
): Readonly<FarmProgress> => {
  if (!farm) return { xp: 0, level: 1 }
  if (domain === 'farm') return { xp: farm.xp, level: farm.level, training: farm.farmTraining }
  return farm[domain === 'pasture' ? 'pastureProgress' : 'workshopProgress'] ?? { xp: 0, level: 1 }
}

const isDomainLevelCapped = (farm: PlayerFarm | null | undefined, domain: FarmDomain): boolean =>
  domain !== 'farm' && getProgress(farm, domain).level >= (farm?.level ?? 1)

export { getProgress, isDomainLevelCapped }
