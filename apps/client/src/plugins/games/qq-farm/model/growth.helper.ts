import {
  CARE_REWARDS,
  BASE_XP_PER_LEVEL,
  FARM_TUNING,
  GROWTH_THRESHOLDS,
  HAZARD_LIMITS,
  PROGRESSION_CONFIG,
  STEAL_CONFIG,
} from './constants.ts'
import { CROP_BALANCE_V2, CROP_CATALOG, LEGACY_CROP_TIMES } from './crops.catalog.ts'
import { SOIL_CATALOG } from './land.catalog.ts'
import { hasSeat } from './seat.helper.ts'
import type { CropId, EffectivePlotConditions, GrowthStage, PlotState } from './types.ts'

interface GrowthProgress {
  stage: GrowthStage
  season: number
  progress: number
  readyAt: number
  remainingMs: number
}

interface PlotHazards {
  dry: boolean
  weeds: number
  pests: number
  hasNaturalWeed: boolean
  hasNaturalPest: boolean
}

interface PlotYield {
  maxYield: number
  remainingYield: number
  ownerReserve: number
  stealableAmount: number
}

interface HazardOdds {
  shift: number
  percent: number
}

const FIRST_SEASON_STAGES: readonly { below: number; stage: GrowthStage }[] = [
  { below: GROWTH_THRESHOLDS.seedMaxProgress, stage: 'seed' },
  { below: GROWTH_THRESHOLDS.sproutMaxProgress, stage: 'sprout' },
]

const REGROWTH_STAGES: readonly { below: number; stage: GrowthStage }[] = [
  { below: GROWTH_THRESHOLDS.regrowSproutMaxProgress, stage: 'sprout' },
]

const NATURAL_HAZARD_ODDS = {
  dry: { shift: 0, percent: 65 },
  weed: { shift: 8, percent: 55 },
  pest: { shift: 16, percent: 45 },
} as const

const IDLE_PLOT: EffectivePlotConditions = {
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

const hashString = (seed: string): number => {
  let hash = 2166136261
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

const rollsHazard = (seedHash: number, odds: HazardOdds): boolean =>
  (seedHash >>> odds.shift) % 100 < odds.percent

const xpForNextLevel = (level: number, ratio: number = FARM_TUNING.difficultyRatio): number => {
  const clamped = Number.isFinite(level) ? Math.max(1, Math.floor(level)) : 1
  const { xpTierStep, xpTierSlopes, xpOverflowTierMultiplier, minXpPerLevel } = PROGRESSION_CONFIG
  let remaining = clamped - 1
  let raw = BASE_XP_PER_LEVEL
  let tier = 0
  while (remaining > 0) {
    const steps = Math.min(remaining, xpTierStep)
    const slope =
      tier < xpTierSlopes.length
        ? xpTierSlopes[tier]
        : xpTierSlopes[xpTierSlopes.length - 1] *
          xpOverflowTierMultiplier ** (tier - xpTierSlopes.length + 1)
    raw += steps * slope
    remaining -= steps
    tier += 1
  }
  return Math.max(minXpPerLevel, Math.round(raw * ratio))
}

const utcDayKey = (now: number): number => Math.floor(Math.max(0, now) / CARE_REWARDS.dayMs)

const baseGrowthSeconds = (plot: PlotState, cropId: NonNullable<PlotState['cropId']>): number => {
  if (plot.timingVersion === 2) {
    return CROP_BALANCE_V2[cropId].hours * 3600
  }
  const legacy = LEGACY_CROP_TIMES[cropId]
  return plot.season > 1 ? legacy.regrow || legacy.grow : legacy.grow
}

const computeGrowthDurationMs = (plot: PlotState): number => {
  if (!plot.cropId) {
    return 0
  }
  const soil = SOIL_CATALOG[plot.soil]
  const baseSeconds = baseGrowthSeconds(plot, plot.cropId)
  return Math.max(5_000, Math.round(baseSeconds * 1000 * soil.growthTimeMultiplier))
}

const computeReadyAt = (plot: PlotState): number => {
  if (!plot.cropId || plot.withered) {
    return 0
  }
  return plot.plantedAt + Math.max(0, computeGrowthDurationMs(plot) - plot.reducedMs)
}

const growthProgress = (plot: PlotState, now: number): GrowthProgress => {
  const season = Math.max(1, plot.season)
  const readyAt = computeReadyAt(plot)
  const remainingMs = Math.max(0, readyAt - now)
  const elapsedEffective = Math.max(0, now - plot.plantedAt + plot.reducedMs)
  const progress = Math.min(1, elapsedEffective / Math.max(1, computeGrowthDurationMs(plot)))
  const steps = season > 1 ? REGROWTH_STAGES : FIRST_SEASON_STAGES
  const growingStage = steps.find((step) => progress < step.below)?.stage ?? 'growing'
  return {
    stage: remainingMs > 0 ? growingStage : 'mature',
    season,
    progress,
    readyAt,
    remainingMs,
  }
}

const plotHazards = (plot: PlotState, growth: GrowthProgress): PlotHazards => {
  const seedHash = hashString(`${plot.id}:${plot.cropId}:${growth.season}:${plot.plantedAt}`)
  const { progress } = growth
  const hasNaturalWeed =
    !plot.naturalWeedCleared &&
    progress >= GROWTH_THRESHOLDS.weedTriggerProgress &&
    rollsHazard(seedHash, NATURAL_HAZARD_ODDS.weed)
  const hasNaturalPest =
    !plot.naturalPestCleared &&
    progress >= GROWTH_THRESHOLDS.pestTriggerProgress &&
    rollsHazard(seedHash, NATURAL_HAZARD_ODDS.pest)
  return {
    dry:
      growth.stage !== 'mature' &&
      progress >= GROWTH_THRESHOLDS.dryTriggerProgress &&
      plot.wateredAt === 0 &&
      rollsHazard(seedHash, NATURAL_HAZARD_ODDS.dry),
    weeds: Math.min(HAZARD_LIMITS.maxWeedsPerPlot, plot.sabotageWeeds + Number(hasNaturalWeed)),
    pests: Math.min(HAZARD_LIMITS.maxPestsPerPlot, plot.sabotagePests + Number(hasNaturalPest)),
    hasNaturalWeed,
    hasNaturalPest,
  }
}

const plotYield = (
  plot: PlotState,
  cropId: CropId,
  stage: GrowthStage,
  hazards: PlotHazards,
): PlotYield => {
  const penalty = Math.min(
    HAZARD_LIMITS.maxTotalYieldPenalty,
    Number(hazards.dry) * HAZARD_LIMITS.dryYieldPenalty +
      hazards.weeds * HAZARD_LIMITS.weedYieldPenalty +
      hazards.pests * HAZARD_LIMITS.pestYieldPenalty,
  )
  const scaledBase = CROP_CATALOG[cropId].baseYield * SOIL_CATALOG[plot.soil].yieldMultiplier
  const maxYield = Math.max(2, Math.round(scaledBase * (1 - penalty)))
  const remainingYield = Math.max(0, maxYield - plot.stolenCount)
  const ownerReserve = Math.min(
    maxYield,
    Math.max(STEAL_CONFIG.minOwnerReserve, Math.ceil(maxYield * STEAL_CONFIG.reserveRatio)),
  )
  const stealableAmount = stage === 'mature' ? Math.max(0, remainingYield - ownerReserve) : 0
  return { maxYield, remainingYield, ownerReserve, stealableAmount }
}

const evaluatePlot = (plot: PlotState, now: number): EffectivePlotConditions => {
  if (!plot.unlocked || (!plot.cropId && !plot.withered)) {
    return { ...IDLE_PLOT }
  }
  if (plot.withered || !plot.cropId) {
    return { ...IDLE_PLOT, stage: 'withered', progress: 1 }
  }
  const growth = growthProgress(plot, now)
  const hazards = plotHazards(plot, growth)
  return {
    ...growth,
    totalSeasons: CROP_CATALOG[plot.cropId].seasons,
    ...hazards,
    ...plotYield(plot, plot.cropId, growth.stage, hazards),
  }
}

const canVisitorStealPlot = (
  plot: PlotState,
  visitorSeat: number | undefined,
  now: number,
): boolean => {
  if (visitorSeat === undefined || hasSeat(plot.stolenBySeats, visitorSeat)) {
    return false
  }
  const conditions = evaluatePlot(plot, now)
  return conditions.stage === 'mature' && conditions.stealableAmount >= STEAL_CONFIG.stealAmount
}

export {
  canVisitorStealPlot,
  computeGrowthDurationMs,
  computeReadyAt,
  evaluatePlot,
  growthProgress,
  hashString,
  plotHazards,
  plotYield,
  utcDayKey,
  xpForNextLevel,
}
export type { GrowthProgress, PlotHazards, PlotYield }
