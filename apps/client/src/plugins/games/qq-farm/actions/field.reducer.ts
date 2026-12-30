import { CARE_REWARDS, FERTILIZER_CONFIG } from '@/plugins/games/qq-farm/model/constants.ts'
import { CROP_CATALOG } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import { withBit } from '../model/bitmask.helper.ts'
import { CROP_IDS } from '../model/crops.catalog.ts'
import { decorationXpBonus } from '../model/decorations.catalog.ts'
import { MUTATION_LIMITS } from '../model/mutation.catalog.ts'
import {
  addPinecones,
  cropMutationPayout,
  mutationStateFor,
  rollCropMutation,
} from '../model/mutation.helper.ts'
import { productionFor } from '../model/production.helper.ts'
import { progressDaily } from '../model/daily.helper.ts'
import {
  crystalResonance,
  grantRelicToGallery,
  rollRelicDrop,
  sanctuaryStateFor,
  soilRelicDropChance,
} from '../model/sanctuary.helper.ts'
import { currentWeather } from '../model/weather.helper.ts'
import { formatDurationShort } from '@/plugins/games/qq-farm/model/format.helper.ts'
import {
  computeGrowthDurationMs,
  evaluatePlot,
} from '@/plugins/games/qq-farm/model/growth.helper.ts'
import { SOIL_CATALOG, soilTierRank } from '@/plugins/games/qq-farm/model/land.catalog.ts'
import type {
  CropId,
  CropMutationId,
  FertilizerKind,
  PlayerFarm,
  PlayerItems,
  PlotState,
} from '@/plugins/games/qq-farm/model/types.ts'
import type { ReadyProduction } from '../model/production.helper.ts'
import { appendLog, grantXp } from './ledger.helper.ts'
import { CLEARED_PLOT, WITHERED_PLOT, requirePlot, restartPlot } from './plot.helper.ts'
import type { FarmActionHandlers } from './types.ts'

interface FertilizerSpec {
  stock: keyof PlayerItems
  missingMessage: string
  exhaustedMessage: (plot: PlotState) => string | null
  apply: (plot: PlotState) => void
  message: string
  floatingText: string
}

const NORMAL_TRIM = formatDurationShort(FERTILIZER_CONFIG.normalReductionMs)
const FAST_TRIM = formatDurationShort(FERTILIZER_CONFIG.fastReductionMs)

const FERTILIZERS: Readonly<Record<FertilizerKind, FertilizerSpec>> = {
  normal: {
    stock: 'fertilizerNormal',
    missingMessage: 'Buy Normal Fertilizer in the Market first.',
    exhaustedMessage: (plot) =>
      plot.normalFertUsed
        ? 'Normal Fertilizer can only be used once per season. Use Fast Fertilizer for more!'
        : null,
    apply: (plot) => {
      plot.reducedMs += FERTILIZER_CONFIG.normalReductionMs
      plot.normalFertUsed = true
    },
    message: `Applied Normal Fertilizer! Trimmed ${NORMAL_TRIM} of growth time.`,
    floatingText: `-${NORMAL_TRIM}!`,
  },
  fast: {
    stock: 'fertilizerFast',
    missingMessage: 'Buy Fast Fertilizer in the Market first.',
    exhaustedMessage: () => null,
    apply: (plot) => {
      plot.reducedMs += FERTILIZER_CONFIG.fastReductionMs
    },
    message: `Applied Fast Fertilizer! Trimmed ${FAST_TRIM} of growth time.`,
    floatingText: `-${FAST_TRIM} Fast!`,
  },
  instant: {
    stock: 'fertilizerInstant',
    missingMessage: 'Buy Instant Fertilizer in the Market first.',
    exhaustedMessage: () => null,
    apply: (plot) => {
      plot.reducedMs = computeGrowthDurationMs(plot)
    },
    message: 'Instant Fertilizer bloomed! Your crop is ripe right now!',
    floatingText: 'Instant Ripe!',
  },
}

const applyHarvestMutation = (
  self: PlayerFarm,
  stock: ReadyProduction,
  plot: PlotState,
  cropId: CropId,
  season: number,
  harvested: number,
  now: number,
  resonanceBonus: number,
): { variant: CropMutationId; bonusCoins: number; pinecones: number } | null => {
  const weather = currentWeather(now).id
  const variant = rollCropMutation({ plot, cropId, season, weather, now, resonanceBonus })
  if (!variant) return null
  const payout = cropMutationPayout(cropId, harvested, variant, weather)
  const mutation = mutationStateFor(stock)
  self.coins += payout.bonusCoins
  const pinecones = addPinecones(mutation, payout.pinecones)
  mutation.cropMutatedTotal = Math.min(
    MUTATION_LIMITS.maxRecordedMutations,
    mutation.cropMutatedTotal + 1,
  )
  mutation.variantCounts[variant] = Math.min(
    MUTATION_LIMITS.maxRecordedMutations,
    (mutation.variantCounts[variant] ?? 0) + 1,
  )
  return { variant, bonusCoins: payout.bonusCoins, pinecones }
}

const applySoilRelicDiscovery = (
  self: PlayerFarm,
  stock: ReadyProduction,
  plot: PlotState,
  cropId: CropId,
  season: number,
  now: number,
) => {
  const chance = soilRelicDropChance(plot.soil)
  if (chance <= 0) return { relicId: undefined, bonusPinecones: 0 }
  const relicId =
    rollRelicDrop(
      chance,
      `soil:${self.uid}:${plot.id}:${cropId}:${season}:${now}`,
      plot.soil === 'sapphire' ? 12 : 4,
    ) ?? undefined
  if (!relicId) return { relicId: undefined, bonusPinecones: 0 }
  const grant = grantRelicToGallery(sanctuaryStateFor(stock).gallery, relicId, now)
  const bonusPinecones =
    grant.maxedPinecones > 0 ? addPinecones(mutationStateFor(stock), grant.maxedPinecones) : 0
  return { relicId, bonusPinecones }
}

const PLANT_BLOCKERS: readonly [(plot: PlotState) => boolean, string][] = [
  [(plot) => !plot.unlocked, 'Expand this locked plot first.'],
  [(plot) => plot.withered, 'Plow the withered stubble with the shovel first.'],
  [(plot) => plot.cropId !== null, 'This plot already has a growing crop.'],
]

const FIELD_HANDLERS: FarmActionHandlers<'plant' | 'harvest' | 'plow' | 'fertilize'> = {
  plant: ({ self, player, now }, action) => {
    const plot = requirePlot(self, action.plotIndex)
    const blocker = PLANT_BLOCKERS.find(([isBlocked]) => isBlocked(plot))
    if (blocker) {
      throw new Error(blocker[1])
    }
    const crop = CROP_CATALOG[action.cropId]
    if (self.level < crop.unlockLevel) {
      throw new Error(`${crop.name} unlocks at Farm Lv.${crop.unlockLevel}.`)
    }
    if (soilTierRank(plot.soil) < soilTierRank(crop.minSoil)) {
      throw new Error(`${crop.name} requires ${SOIL_CATALOG[crop.minSoil].name} or higher.`)
    }
    if (self.seeds[action.cropId] > 0) {
      self.seeds[action.cropId] -= 1
    } else if (crop.source === 'shop' && action.autoBuy !== false && self.coins >= crop.seedCost) {
      self.coins -= crop.seedCost
    } else {
      throw new Error(`Not enough ${crop.name} seeds or coins (${crop.seedCost} coins).`)
    }
    restartPlot(plot, { cropId: action.cropId, season: 1, plantedAt: now, withered: false })
    grantXp(self, CARE_REWARDS.plantXp, now, player)
    return {
      message: `Planted ${crop.name} (+${CARE_REWARDS.plantXp} XP)! Growth continues offline.`,
      tone: 'success',
      floatingText: `Planted +${CARE_REWARDS.plantXp} XP`,
      plotIndex: action.plotIndex,
    }
  },
  harvest: ({ self, player, now }, action) => {
    const plot = requirePlot(self, action.plotIndex)
    const cropId = plot.unlocked && !plot.withered ? plot.cropId : null
    if (!cropId) {
      throw new Error('No mature crop on this plot.')
    }
    const crop = CROP_CATALOG[cropId]
    const conditions = evaluatePlot(plot, now)
    if (conditions.stage !== 'mature') {
      throw new Error(`${crop.name} is still growing.`)
    }
    const resonance = crystalResonance(self)
    const harvested =
      conditions.remainingYield + Math.floor(conditions.remainingYield * resonance.yieldBonus)
    const stock = productionFor(self, now)
    const xpGain = Math.round(
      crop.harvestXp *
        SOIL_CATALOG[plot.soil].xpMultiplier *
        (1 + decorationXpBonus(stock.decorations) + resonance.xpBonus),
    )
    stock.cropBook = withBit(stock.cropBook, CROP_IDS.indexOf(cropId))
    progressDaily(self, now, 'harvested')
    const season = conditions.season
    const hasMoreSeasons = season < crop.seasons
    const mutated = applyHarvestMutation(
      self,
      stock,
      plot,
      cropId,
      season,
      harvested,
      now,
      resonance.mutationBonus,
    )
    const relicDrop = applySoilRelicDiscovery(self, stock, plot, cropId, season, now)
    self.barn[cropId] += harvested
    restartPlot(
      plot,
      hasMoreSeasons
        ? { cropId, season: season + 1, plantedAt: now, withered: false }
        : WITHERED_PLOT,
    )
    const levels = grantXp(self, xpGain, now, player)
    const harvestLabel = `Harvested ${harvested}× ${crop.name}${crop.seasons > 1 ? ` (Season ${season}/${crop.seasons})` : ''}`
    const mutationNote = mutated
      ? ` Mutated (${mutated.variant}): +${mutated.bonusCoins} coins, +${mutated.pinecones} pinecones!`
      : ''
    const totalPinecones = (mutated?.pinecones ?? 0) + relicDrop.bonusPinecones
    const summary = `${harvestLabel} (+${xpGain} XP).${mutationNote}`
    appendLog(self, now, mutated ? 'mutation' : 'harvest', player, summary)
    let message = summary
    if (levels > 0) {
      message = `${harvestLabel} and leveled up to Lv.${self.level}!${mutationNote}`
    } else if (hasMoreSeasons) {
      message = `${harvestLabel}! Season ${season + 1} is now regrowing.${mutationNote}`
    }
    return {
      message,
      tone: 'success',
      floatingText: mutated
        ? `+${harvested} ${crop.name} ✨ +${mutated.pinecones}🌲`
        : `+${harvested} ${crop.name}`,
      harvests: [{ plotIndex: action.plotIndex, cropId, quantity: harvested }],
      plotIndex: action.plotIndex,
      ...(mutated ? { mutation: mutated.variant } : {}),
      ...(totalPinecones > 0 ? { pinecones: totalPinecones } : {}),
      ...(relicDrop.relicId ? { relicId: relicDrop.relicId } : {}),
    }
  },
  plow: ({ self, player, now }, action) => {
    const plot = requirePlot(self, action.plotIndex)
    if (!plot.unlocked) {
      throw new Error('Expand this locked plot first.')
    }
    if (!plot.withered && !plot.cropId) {
      throw new Error('This plot is already clear and ready to plant.')
    }
    const wasWithered = plot.withered
    restartPlot(plot, CLEARED_PLOT)
    if (wasWithered) {
      grantXp(self, CARE_REWARDS.plowXp, now, player)
    }
    return {
      message: wasWithered
        ? `Plowed stubble (+${CARE_REWARDS.plowXp} XP). Ready to plant!`
        : 'Cleared plot. Ready to plant!',
      tone: 'info',
      floatingText: wasWithered ? `+${CARE_REWARDS.plowXp} XP` : 'Cleared',
      plotIndex: action.plotIndex,
    }
  },
  fertilize: ({ self, now }, action) => {
    const plot = requirePlot(self, action.plotIndex)
    if (!plot.unlocked || !plot.cropId || plot.withered) {
      throw new Error('Choose a growing crop to fertilize.')
    }
    if (evaluatePlot(plot, now).stage === 'mature') {
      throw new Error('This crop is already ripe and ready to harvest.')
    }
    const fertilizer = FERTILIZERS[action.kind]
    const exhausted = fertilizer.exhaustedMessage(plot)
    if (exhausted) {
      throw new Error(exhausted)
    }
    if (self.items[fertilizer.stock] <= 0) {
      throw new Error(fertilizer.missingMessage)
    }
    self.items[fertilizer.stock] -= 1
    fertilizer.apply(plot)
    return {
      message: fertilizer.message,
      tone: 'success',
      floatingText: fertilizer.floatingText,
      plotIndex: action.plotIndex,
    }
  },
}

export { FIELD_HANDLERS }
