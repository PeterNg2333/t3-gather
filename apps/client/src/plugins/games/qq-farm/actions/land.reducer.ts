import {
  SOIL_CATALOG,
  getExpansionSpec,
  nextSoilTier,
  soilTierRank,
} from '@/plugins/games/qq-farm/model/land.catalog.ts'
import { appendLog, spendLevelGated } from './ledger.helper.ts'
import { requirePlot } from './plot.helper.ts'
import type { FarmActionHandlers } from './types.ts'

const LAND_HANDLERS: FarmActionHandlers<'expand-plot' | 'upgrade-soil'> = {
  'expand-plot': ({ self, player, now }, action) => {
    const plot = requirePlot(self, action.plotIndex)
    if (plot.unlocked) {
      throw new Error('This plot is already unlocked.')
    }
    const unlockedCount = self.plots.filter((item) => item.unlocked).length
    if (action.plotIndex !== unlockedCount) {
      throw new Error(`Expand plot #${unlockedCount + 1} first.`)
    }
    const spec = getExpansionSpec(action.plotIndex)
    if (!spec) {
      throw new Error('No further land expansions available.')
    }
    const plotLabel = `Plot #${action.plotIndex + 1}`
    spendLevelGated(self, {
      coins: spec.cost,
      unlockLevel: spec.unlockLevel,
      locked: `${plotLabel} requires Farm Lv.${spec.unlockLevel}.`,
      coinShortfall: `Need ${spec.cost} coins to expand ${plotLabel}.`,
    })
    plot.unlocked = true
    appendLog(self, now, 'expand', player, `Expanded ${plotLabel} (${spec.cost} coins).`)
    return {
      message: `Expanded ${plotLabel}!`,
      tone: 'success',
      floatingText: 'New Plot!',
      plotIndex: action.plotIndex,
    }
  },
  'upgrade-soil': ({ self, player, now }, action) => {
    const plot = requirePlot(self, action.plotIndex)
    if (!plot.unlocked) {
      throw new Error('Expand this plot before upgrading its soil.')
    }
    if (plot.cropId || plot.withered) {
      throw new Error('Clear this plot before upgrading its soil.')
    }
    const targetTier = nextSoilTier(plot.soil)
    if (!targetTier) {
      throw new Error('This plot is already at maximum Sapphire Soil.')
    }
    const spec = SOIL_CATALOG[targetTier]
    if (self.level < spec.unlockLevel) throw new Error('This soil tier is not unlocked.')
    const minSoilRank = spec.requiredMinSoil ? soilTierRank(spec.requiredMinSoil) : -1
    if (
      self.plots.filter((entry) => entry.unlocked).length < spec.requiredUnlockedPlots ||
      (minSoilRank >= 0 &&
        self.plots.filter((entry) => soilTierRank(entry.soil) >= minSoilRank).length <
          spec.requiredMinSoilPlots)
    )
      throw new Error('Complete the required land and soil upgrades first.')
    spendLevelGated(self, {
      coins: spec.upgradeCost,
      unlockLevel: spec.unlockLevel,
      locked: `${spec.name} requires Farm Lv.${spec.unlockLevel}.`,
      coinShortfall: `Need ${spec.upgradeCost} coins to upgrade to ${spec.name}.`,
    })
    plot.soil = targetTier
    const upgraded = `Upgraded Plot #${action.plotIndex + 1} to ${spec.name}`
    appendLog(self, now, 'upgrade-soil', player, `${upgraded}.`)
    return {
      message: `${upgraded}!`,
      tone: 'success',
      floatingText: spec.name,
      plotIndex: action.plotIndex,
    }
  },
}

export { LAND_HANDLERS }
