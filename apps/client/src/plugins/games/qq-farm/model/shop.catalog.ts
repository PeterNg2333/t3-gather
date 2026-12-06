import { FERTILIZER_CONFIG, GUARD_DOG_CONFIG } from './constants.ts'
import type { PlayerItems, ShopItemId, ShopItemSpec } from './types.ts'

const SHOP_ITEM_IDS: readonly ShopItemId[] = [
  'fertilizer-normal',
  'fertilizer-fast',
  'fertilizer-instant',
  'dog-food',
]

const SHOP_ITEM_STOCK: Readonly<Record<ShopItemId, keyof PlayerItems>> = {
  'fertilizer-normal': 'fertilizerNormal',
  'fertilizer-fast': 'fertilizerFast',
  'fertilizer-instant': 'fertilizerInstant',
  'dog-food': 'dogFood',
}

const formatTrimLabel = (ms: number): string => {
  const totalMinutes = Math.round(ms / 60_000)
  if (totalMinutes < 60) {
    return `${totalMinutes}m`
  }
  const hours = Math.floor(totalMinutes / 60)
  const mins = totalMinutes % 60
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`
}

const SHOP_ITEM_CATALOG: Readonly<Record<ShopItemId, ShopItemSpec>> = {
  'fertilizer-normal': {
    id: 'fertilizer-normal',
    name: 'Normal Fertilizer',
    coinCost: FERTILIZER_CONFIG.normalCoinCost,
    voucherCost: null,
    description: `Trims ${formatTrimLabel(FERTILIZER_CONFIG.normalReductionMs)} off growth time (1 use per crop season).`,
  },
  'fertilizer-fast': {
    id: 'fertilizer-fast',
    name: 'Fast Fertilizer',
    coinCost: null,
    voucherCost: FERTILIZER_CONFIG.fastVoucherCost,
    description: `Trims ${formatTrimLabel(FERTILIZER_CONFIG.fastReductionMs)} off growth time with unlimited uses per season.`,
  },
  'fertilizer-instant': {
    id: 'fertilizer-instant',
    name: 'Instant Fertilizer',
    coinCost: null,
    voucherCost: FERTILIZER_CONFIG.instantVoucherCost,
    description: 'Instantly matures the current crop season on any growing plot.',
  },
  'dog-food': {
    id: 'dog-food',
    name: 'Guard Dog Food',
    coinCost: GUARD_DOG_CONFIG.foodCoinCost,
    voucherCost: GUARD_DOG_CONFIG.foodVoucherCost,
    description: 'Keeps your Guard Dog awake and alert for 12 hours.',
  },
}

export { SHOP_ITEM_CATALOG, SHOP_ITEM_IDS, SHOP_ITEM_STOCK }
