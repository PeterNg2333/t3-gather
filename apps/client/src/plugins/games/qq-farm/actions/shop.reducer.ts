import { GUARD_DOG_CONFIG } from '@/plugins/games/qq-farm/model/constants.ts'
import { CROP_CATALOG, CROP_IDS } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import { isDogOwned } from '@/plugins/games/qq-farm/model/guard-dog.helper.ts'
import { SHOP_ITEM_CATALOG, SHOP_ITEM_STOCK } from '@/plugins/games/qq-farm/model/shop.catalog.ts'
import type { CurrencyKind, DogBreed, GuardDogState } from '@/plugins/games/qq-farm/model/types.ts'
import { spend, spendLevelGated } from './ledger.helper.ts'
import type { FarmActionContext, FarmActionHandlers } from './types.ts'

interface DogAdoption {
  isBlocked: (breed: DogBreed) => boolean
  blockedMessage: string
  pay: (context: FarmActionContext, currency: CurrencyKind) => void
  fedUntil: (dog: GuardDogState, now: number) => number
  message: string
}

const CURRENCY_LABEL: Readonly<Record<CurrencyKind, string>> = {
  coins: 'coins',
  vouchers: 'T3 Vouchers',
}

const DOG_ADOPTIONS: Readonly<Record<Exclude<DogBreed, 'none'>, DogAdoption>> = {
  shiba: {
    isBlocked: (breed) => breed !== 'none',
    blockedMessage: 'You already have a Guard Dog.',
    pay: ({ self }, currency) =>
      spendLevelGated(self, currency, {
        coins: GUARD_DOG_CONFIG.shibaCoinCost,
        vouchers: GUARD_DOG_CONFIG.shibaVoucherCost,
        unlockLevel: GUARD_DOG_CONFIG.shibaUnlockLevel,
        locked: `Farm Shiba unlocks at Lv.${GUARD_DOG_CONFIG.shibaUnlockLevel} (or adopt immediately with T3 Vouchers).`,
        coinShortfall: `Need ${GUARD_DOG_CONFIG.shibaCoinCost} coins to adopt Farm Shiba.`,
        voucherShortfall: `Need ${GUARD_DOG_CONFIG.shibaVoucherCost} T3 Vouchers to adopt Farm Shiba.`,
      }),
    fedUntil: (_dog, now) => now + GUARD_DOG_CONFIG.foodDurationMs,
    message: 'Adopted a Farm Shiba (40% catch rate)! Guarding for 12h.',
  },
  spotted: {
    isBlocked: (breed) => breed === 'spotted',
    blockedMessage: 'You already own the Spotted Guard Dog.',
    pay: ({ self }) =>
      spend(
        self,
        'vouchers',
        GUARD_DOG_CONFIG.spottedVoucherCost,
        `Need ${GUARD_DOG_CONFIG.spottedVoucherCost} T3 Vouchers for Spotted Guard Dog.`,
      ),
    fedUntil: (dog, now) => Math.max(now, dog.fedUntil) + GUARD_DOG_CONFIG.foodDurationMs,
    message: 'Adopted the Spotted Guard Dog (50% max catch rate)! Guarding for 12h.',
  },
}

const DOG_FOOD_SHORTFALL: Readonly<Record<CurrencyKind, string>> = {
  coins: `Buy Dog Food (${GUARD_DOG_CONFIG.foodCoinCost} coins) first.`,
  vouchers: `Need ${GUARD_DOG_CONFIG.foodVoucherCost} T3 Vouchers for Guard Dog Food.`,
}

const DOG_FOOD_COST: Readonly<Record<CurrencyKind, number>> = {
  coins: GUARD_DOG_CONFIG.foodCoinCost,
  vouchers: GUARD_DOG_CONFIG.foodVoucherCost,
}

const wholeQuantity = (raw: number, noun: string): number => {
  const quantity = Math.floor(raw)
  if (!(quantity > 0 && quantity <= 99)) {
    throw new Error(`Choose a valid ${noun} quantity.`)
  }
  return quantity
}

const SHOP_HANDLERS: FarmActionHandlers<
  'buy-seed' | 'buy-item' | 'adopt-dog' | 'feed-dog' | 'sell-crop' | 'sell-all'
> = {
  'buy-seed': ({ self }, action) => {
    const quantity = wholeQuantity(action.quantity, 'seed')
    const crop = CROP_CATALOG[action.cropId]
    if (self.level < crop.unlockLevel) {
      throw new Error(`${crop.name} unlocks at Farm Lv.${crop.unlockLevel}.`)
    }
    const totalCost = crop.seedCost * quantity
    spend(
      self,
      'coins',
      totalCost,
      `Need ${totalCost} coins to buy ${quantity}× ${crop.name} seeds.`,
    )
    self.seeds[action.cropId] += quantity
    return {
      message: `Bought ${quantity}× ${crop.name} seed${quantity > 1 ? 's' : ''}.`,
      tone: 'success',
    }
  },
  'buy-item': ({ self }, action) => {
    const quantity = wholeQuantity(action.quantity, 'item')
    const item = SHOP_ITEM_CATALOG[action.itemId]
    const currency = action.currency ?? (item.coinCost !== null ? 'coins' : 'vouchers')
    const unitCost = currency === 'coins' ? item.coinCost : item.voucherCost
    if (unitCost === null) {
      throw new Error(
        currency === 'coins'
          ? `${item.name} can only be purchased with T3 Vouchers.`
          : `${item.name} is purchased with coins.`,
      )
    }
    const totalCost = unitCost * quantity
    spend(
      self,
      currency,
      totalCost,
      `Need ${totalCost} ${CURRENCY_LABEL[currency]} to buy ${quantity}× ${item.name}.`,
    )
    self.items[SHOP_ITEM_STOCK[action.itemId]] += quantity
    return { message: `Bought ${quantity}× ${item.name}.`, tone: 'success' }
  },
  'adopt-dog': (context, action) => {
    const { self, now } = context
    const adoption = DOG_ADOPTIONS[action.breed]
    if (adoption.isBlocked(self.dog.breed)) {
      throw new Error(adoption.blockedMessage)
    }
    adoption.pay(context, action.currency ?? 'coins')
    self.dog = {
      breed: action.breed,
      fedUntil: Math.min(
        now + GUARD_DOG_CONFIG.maxStackedDurationMs,
        adoption.fedUntil(self.dog, now),
      ),
    }
    return { message: adoption.message, tone: 'success' }
  },
  'feed-dog': ({ self, now }, action) => {
    if (!isDogOwned(self.dog)) {
      throw new Error('Adopt a Guard Dog in the Market first.')
    }
    const currency = action.currency ?? 'coins'
    if (self.items.dogFood > 0) {
      self.items.dogFood -= 1
    } else {
      spend(self, currency, DOG_FOOD_COST[currency], DOG_FOOD_SHORTFALL[currency])
    }
    const fedFrom = Math.max(now, self.dog.fedUntil)
    self.dog.fedUntil = Math.min(
      now + GUARD_DOG_CONFIG.maxStackedDurationMs,
      fedFrom + GUARD_DOG_CONFIG.foodDurationMs,
    )
    return { message: 'Fed your Guard Dog! Active protection extended by 12h.', tone: 'success' }
  },
  'sell-crop': ({ self }, action) => {
    const crop = CROP_CATALOG[action.cropId]
    const amount = self.barn[action.cropId]
    if (amount <= 0) {
      throw new Error(`No ${crop.name} in your barn to sell.`)
    }
    const earnings = amount * crop.sellPrice
    self.coins += earnings
    self.barn[action.cropId] = 0
    return { message: `Sold ${amount}× ${crop.name} for +${earnings} coins!`, tone: 'success' }
  },
  'sell-all': ({ self }) => {
    const totalCount = CROP_IDS.reduce((sum, cropId) => sum + self.barn[cropId], 0)
    if (totalCount === 0) {
      throw new Error('Your barn is empty. Harvest crops before selling.')
    }
    const totalEarnings = CROP_IDS.reduce(
      (sum, cropId) => sum + self.barn[cropId] * CROP_CATALOG[cropId].sellPrice,
      0,
    )
    CROP_IDS.forEach((cropId) => {
      self.barn[cropId] = 0
    })
    self.coins += totalEarnings
    return { message: `Sold ${totalCount} crops for +${totalEarnings} coins!`, tone: 'success' }
  },
}

export { SHOP_HANDLERS }
