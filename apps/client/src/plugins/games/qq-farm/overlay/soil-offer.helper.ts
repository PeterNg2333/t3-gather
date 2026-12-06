import {
  getExpansionSpec,
  nextSoilTier,
  SOIL_CATALOG,
} from '@/plugins/games/qq-farm/model/land.catalog.ts'
import type {
  LandExpansionSpec,
  PlotState,
  SoilTier,
  SoilTierSpec,
} from '@/plugins/games/qq-farm/model/types.ts'

interface SoilOffer {
  expansion: LandExpansionSpec | null
  tier: SoilTier | null
  upgrade: SoilTierSpec | null
  cost?: number
  voucherCost?: number
  level: number
}
const soilOffer = (plot: PlotState): SoilOffer => {
  const base = { expansion: null, tier: null, upgrade: null, level: 1 }
  if (!plot.unlocked) {
    const expansion = getExpansionSpec(plot.index)
    if (!expansion) return base
    return {
      ...base,
      expansion,
      cost: expansion.cost,
      voucherCost: expansion.voucherCost,
      level: expansion.unlockLevel,
    }
  }
  const tier = nextSoilTier(plot.soil)
  if (!tier) return base
  const upgrade = SOIL_CATALOG[tier]
  return {
    expansion: null,
    tier,
    upgrade,
    cost: upgrade.upgradeCost,
    voucherCost: upgrade.voucherCost,
    level: upgrade.unlockLevel,
  }
}
export { soilOffer }
