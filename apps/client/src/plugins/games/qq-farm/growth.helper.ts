import { CROP_CATALOG, SOIL_CATALOG } from './catalog.ts'
import {
  CARE_REWARDS,
  CLASSIC_XP_PER_LEVEL,
  FARM_TUNING,
  GROWTH_THRESHOLDS,
  HAZARD_LIMITS,
  STEAL_CONFIG,
  T3_TIME_CONFIG,
} from './constants.ts'
import { utcDateKey } from './state.dto.ts'
import type {
  EffectivePlotConditions,
  GrowthStage,
  GuardDogState,
  PlotState,
  T3TimeTracker,
} from './types.ts'

const hashString = (seed: string): number => {
  let hash = 2166136261
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

const xpForNextLevel = (level: number, ratio: number = FARM_TUNING.difficultyRatio): number =>
  Math.max(10, Math.round(Math.max(1, level) * CLASSIC_XP_PER_LEVEL * ratio))

const utcDayKey = (now: number): number => Math.floor(Math.max(0, now) / CARE_REWARDS.dayMs)

const isDogOwned = (dog: GuardDogState): boolean => dog.breed !== 'none'

const isDogActive = (dog: GuardDogState, now: number): boolean =>
  dog.breed !== 'none' && dog.fedUntil > now

const dogCatchChancePercent = (dog: GuardDogState): number => {
  if (dog.breed === 'spotted') {
    return STEAL_CONFIG.spottedCatchChancePercent
  }
  if (dog.breed === 'shiba') {
    return STEAL_CONFIG.shibaCatchChancePercent
  }
  return 0
}

const computeGrowthDurationMs = (plot: PlotState): number => {
  if (!plot.cropId) {
    return 0
  }
  const crop = CROP_CATALOG[plot.cropId]
  const soil = SOIL_CATALOG[plot.soil]
  const baseSeconds =
    plot.season > 1 && crop.reMatureSeconds > 0 ? crop.reMatureSeconds : crop.growthSeconds
  return Math.max(5_000, Math.round(baseSeconds * 1000 * soil.growthTimeMultiplier))
}

const computeReadyAt = (plot: PlotState): number => {
  if (!plot.cropId || plot.withered) {
    return 0
  }
  const durationMs = computeGrowthDurationMs(plot)
  const effectiveDuration = Math.max(0, durationMs - plot.reducedMs)
  return plot.plantedAt + effectiveDuration
}

const evaluatePlot = (plot: PlotState, now: number): EffectivePlotConditions => {
  if (!plot.unlocked || (!plot.cropId && !plot.withered)) {
    return {
      stage: 'empty',
      season: 0,
      totalSeasons: 0,
      progress: 0,
      readyAt: 0,
      remainingMs: 0,
      dry: false,
      weeds: 0,
      pests: 0,
      hasNaturalWeed: false,
      hasNaturalPest: false,
      maxYield: 0,
      remainingYield: 0,
      ownerReserve: 0,
      stealableAmount: 0,
    }
  }

  if (plot.withered || !plot.cropId) {
    return {
      stage: 'withered',
      season: 0,
      totalSeasons: 0,
      progress: 1,
      readyAt: 0,
      remainingMs: 0,
      dry: false,
      weeds: 0,
      pests: 0,
      hasNaturalWeed: false,
      hasNaturalPest: false,
      maxYield: 0,
      remainingYield: 0,
      ownerReserve: 0,
      stealableAmount: 0,
    }
  }

  const crop = CROP_CATALOG[plot.cropId]
  const activeSeason = Math.max(1, plot.season)
  const durationMs = computeGrowthDurationMs(plot)
  const readyAt = computeReadyAt(plot)
  const remainingMs = Math.max(0, readyAt - now)
  const elapsedEffective = Math.max(0, now - plot.plantedAt + plot.reducedMs)
  const progress = Math.min(1, elapsedEffective / Math.max(1, durationMs))

  let stage: GrowthStage = 'mature'
  if (remainingMs > 0) {
    if (activeSeason > 1) {
      stage = progress < GROWTH_THRESHOLDS.regrowSproutMaxProgress ? 'sprout' : 'growing'
    } else if (progress < GROWTH_THRESHOLDS.seedMaxProgress) {
      stage = 'seed'
    } else if (progress < GROWTH_THRESHOLDS.sproutMaxProgress) {
      stage = 'sprout'
    } else {
      stage = 'growing'
    }
  }

  const seedHash = hashString(`${plot.id}:${plot.cropId}:${activeSeason}:${plot.plantedAt}`)
  const naturalDryRoll = seedHash % 100 < 65
  const naturalWeedRoll = (seedHash >>> 8) % 100 < 55
  const naturalPestRoll = (seedHash >>> 16) % 100 < 45

  const dry =
    stage !== 'mature' &&
    progress >= GROWTH_THRESHOLDS.dryTriggerProgress &&
    plot.wateredAt === 0 &&
    naturalDryRoll

  const hasNaturalWeed =
    !plot.naturalWeedCleared && progress >= GROWTH_THRESHOLDS.weedTriggerProgress && naturalWeedRoll

  const hasNaturalPest =
    !plot.naturalPestCleared && progress >= GROWTH_THRESHOLDS.pestTriggerProgress && naturalPestRoll

  const weeds = Math.min(
    HAZARD_LIMITS.maxWeedsPerPlot,
    plot.sabotageWeeds + (hasNaturalWeed ? 1 : 0),
  )
  const pests = Math.min(
    HAZARD_LIMITS.maxPestsPerPlot,
    plot.sabotagePests + (hasNaturalPest ? 1 : 0),
  )

  const soil = SOIL_CATALOG[plot.soil]
  const penalty = Math.min(
    HAZARD_LIMITS.maxTotalYieldPenalty,
    (dry ? HAZARD_LIMITS.dryYieldPenalty : 0) +
      weeds * HAZARD_LIMITS.weedYieldPenalty +
      pests * HAZARD_LIMITS.pestYieldPenalty,
  )

  const scaledBase = crop.baseYield * soil.yieldMultiplier
  const maxYield = Math.max(2, Math.round(scaledBase * (1 - penalty)))
  const remainingYield = Math.max(0, maxYield - plot.stolenCount)
  const ownerReserve = Math.min(
    maxYield,
    Math.max(STEAL_CONFIG.minOwnerReserve, Math.ceil(maxYield * STEAL_CONFIG.reserveRatio)),
  )
  const stealableAmount = stage === 'mature' ? Math.max(0, remainingYield - ownerReserve) : 0

  return {
    stage,
    season: activeSeason,
    totalSeasons: crop.seasons,
    progress,
    readyAt,
    remainingMs,
    dry,
    weeds,
    pests,
    hasNaturalWeed,
    hasNaturalPest,
    maxYield,
    remainingYield,
    ownerReserve,
    stealableAmount,
  }
}

const canVisitorStealPlot = (plot: PlotState, visitorUid: string, now: number): boolean => {
  if (!plot.cropId || plot.withered || plot.stolenBy[visitorUid]) {
    return false
  }
  const conditions = evaluatePlot(plot, now)
  return conditions.stage === 'mature' && conditions.stealableAmount >= STEAL_CONFIG.stealAmount
}

const rollsDogCatch = (
  ownerUid: string,
  visitorUid: string,
  plot: PlotState,
  dog: GuardDogState,
  now: number,
): boolean => {
  const chance = dogCatchChancePercent(dog)
  if (chance <= 0) {
    return false
  }
  const roll =
    hashString(`dog:${ownerUid}:${visitorUid}:${plot.id}:${plot.season}:${plot.plantedAt}:${now}`) %
    100
  return roll < chance
}

interface T3PendingProjection {
  pendingVouchers: number
  dailyRemaining: number
  nextVoucherInMs: number
  progressRatio: number
}

const projectT3VoucherProgress = (tracker: T3TimeTracker, now: number): T3PendingProjection => {
  const todayKey = utcDateKey(now)
  const dailyEarned = tracker.dailyDayKey === todayKey ? tracker.dailyEarned : 0
  const dailyRemaining = Math.max(0, T3_TIME_CONFIG.maxDailyVouchers - dailyEarned)
  const rawElapsed =
    tracker.lastHeartbeatAt > 0
      ? Math.max(0, Math.min(now - tracker.lastHeartbeatAt, T3_TIME_CONFIG.maxHeartbeatDeltaMs))
      : 0
  const totalAccruedMs = tracker.accruedMs + rawElapsed
  const potentialVouchers = Math.floor(totalAccruedMs / T3_TIME_CONFIG.msPerVoucher)
  const pendingVouchers = Math.min(dailyRemaining, potentialVouchers)
  const remainderMs = totalAccruedMs % T3_TIME_CONFIG.msPerVoucher
  const nextVoucherInMs =
    dailyRemaining <= 0 ? 0 : Math.max(0, T3_TIME_CONFIG.msPerVoucher - remainderMs)
  const progressRatio =
    dailyRemaining <= 0 ? 1 : Math.min(1, remainderMs / T3_TIME_CONFIG.msPerVoucher)

  return {
    pendingVouchers,
    dailyRemaining,
    nextVoucherInMs,
    progressRatio,
  }
}

const formatDurationShort = (ms: number): string => {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000))
  if (totalSeconds < 60) {
    return `${totalSeconds}s`
  }
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  if (minutes < 60) {
    return seconds > 0 ? `${minutes}m ${seconds}s` : `${minutes}m`
  }
  const hours = Math.floor(minutes / 60)
  const remMinutes = minutes % 60
  return remMinutes > 0 ? `${hours}h ${remMinutes}m` : `${hours}h`
}

export {
  canVisitorStealPlot,
  computeGrowthDurationMs,
  computeReadyAt,
  dogCatchChancePercent,
  evaluatePlot,
  formatDurationShort,
  hashString,
  isDogActive,
  isDogOwned,
  projectT3VoucherProgress,
  rollsDogCatch,
  utcDayKey,
  xpForNextLevel,
}
export type { T3PendingProjection }
