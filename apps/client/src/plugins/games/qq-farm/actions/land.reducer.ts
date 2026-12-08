import {
  SOIL_CATALOG,
  getExpansionSpec,
  nextSoilTier,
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
    const currency = action.currency ?? 'coins'
    const plotLabel = `Plot #${action.plotIndex + 1}`
    spendLevelGated(self, currency, {
      coins: spec.cost,
      vouchers: spec.voucherCost,
      unlockLevel: spec.unlockLevel,
      locked: `${plotLabel} requires Farm Lv.${spec.unlockLevel} (or ${spec.voucherCost} T3 Vouchers).`,
      coinShortfall: `Need ${spec.cost} coins to expand ${plotLabel}.`,
      voucherShortfall: `Need ${spec.voucherCost} T3 Vouchers to unlock ${plotLabel}.`,
    })
    plot.unlocked = true
    const paid = currency === 'vouchers' ? `${spec.voucherCost} vouchers` : `${spec.cost} coins`
    appendLog(self, now, 'expand', player, `Expanded ${plotLabel} (${paid}).`)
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
      throw new Error('This plot is already at maximum Gold Soil.')
    }
    const spec = SOIL_CATALOG[targetTier]
    if (self.level < spec.unlockLevel) throw new Error('This soil tier is not unlocked.')
    if (
      self.plots.filter((entry) => entry.unlocked).length < spec.requiredUnlockedPlots ||
      self.plots.filter((entry) => entry.soil === 'black' || entry.soil === 'gold').length <
        spec.requiredBlackPlots
    )
      throw new Error('Complete the required land and soil upgrades first.')
    spendLevelGated(self, action.currency ?? 'coins', {
      coins: spec.upgradeCost,
      vouchers: spec.voucherCost,
      unlockLevel: spec.unlockLevel,
      locked: `${spec.name} requires Farm Lv.${spec.unlockLevel} (or ${spec.voucherCost} T3 Vouchers).`,
      coinShortfall: `Need ${spec.upgradeCost} coins to upgrade to ${spec.name}.`,
      voucherShortfall: `Need ${spec.voucherCost} T3 Vouchers to upgrade to ${spec.name}.`,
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
