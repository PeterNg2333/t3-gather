import { GUARD_DOG_CONFIG, GUARD_DOG_CATALOG } from '@/plugins/games/qq-farm/model/constants.ts'
import { CROP_CATALOG, CROP_IDS } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import { isDogOwned, ownedDogBreeds } from '@/plugins/games/qq-farm/model/guard-dog.helper.ts'
import { SHOP_ITEM_CATALOG, SHOP_ITEM_STOCK } from '@/plugins/games/qq-farm/model/shop.catalog.ts'
import { spend } from './ledger.helper.ts'
import type { FarmActionHandlers } from './types.ts'

const DOG_FOOD_SHORTFALL = `Buy Dog Food (${GUARD_DOG_CONFIG.foodCoinCost} coins) first.`

const wholeQuantity = (raw: number, noun: string): number => {
  const quantity = raw
  if (!(Number.isInteger(quantity) && quantity > 0 && quantity <= 99)) {
    throw new Error(`Choose a valid ${noun} quantity.`)
  }
  return quantity
}

const SHOP_HANDLERS: FarmActionHandlers<
  'buy-seed' | 'buy-item' | 'adopt-dog' | 'switch-dog' | 'feed-dog' | 'sell-crop' | 'sell-all'
> = {
  'buy-seed': ({ self }, action) => {
    const quantity = wholeQuantity(action.quantity, 'seed')
    const crop = CROP_CATALOG[action.cropId]
    if (!crop) throw new Error('Choose a valid seed.')
    if (crop.source !== 'shop') throw new Error('Craft this seed in the workshop.')
    if (self.level < crop.unlockLevel) {
      throw new Error(`${crop.name} unlocks at Farm Lv.${crop.unlockLevel}.`)
    }
    const totalCost = crop.seedCost * quantity
    if (self.seeds[action.cropId] + quantity > 999) throw new Error('Seed storage is full.')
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
    if (!item) throw new Error('Choose a valid shop item.')
    if (self.items[SHOP_ITEM_STOCK[action.itemId]] + quantity > 999)
      throw new Error('Item storage is full.')
    const totalCost = item.coinCost * quantity
    spend(self, 'coins', totalCost, `Need ${totalCost} coins to buy ${quantity}× ${item.name}.`)
    self.items[SHOP_ITEM_STOCK[action.itemId]] += quantity
    return { message: `Bought ${quantity}× ${item.name}.`, tone: 'success' }
  },
  'adopt-dog': ({ self, now }, { breed }) => {
    const offer = GUARD_DOG_CATALOG[breed]
    if (!offer || self.level < offer.level) throw new Error('This guard dog is not unlocked.')
    const owned = ownedDogBreeds(self.dog)
    if (owned.includes(breed)) throw new Error('You already own this guard dog.')
    spend(self, 'coins', offer.cost, 'Not enough coins for this guard dog.')
    self.dog = {
      breed,
      ownedBreeds: [...owned, breed],
      fedUntil: Math.min(
        now + GUARD_DOG_CONFIG.maxStackedDurationMs,
        Math.max(now, self.dog.fedUntil) + GUARD_DOG_CONFIG.foodDurationMs,
      ),
    }
    return {
      message: 'Adopted guard dog (' + offer.catchChancePercent + '% catch rate).',
      tone: 'success',
    }
  },
  'switch-dog': ({ self }, { breed }) => {
    const owned = ownedDogBreeds(self.dog)
    if (!owned.includes(breed)) throw new Error('Adopt this guard dog first.')
    if (self.dog.breed === breed) throw new Error('This guard dog is already on duty.')
    self.dog = {
      ...self.dog,
      breed,
      ownedBreeds: owned,
    }
    return { message: 'Switched guard dog.', tone: 'success' }
  },
  'feed-dog': ({ self, now }) => {
    if (!isDogOwned(self.dog)) {
      throw new Error('Adopt a Guard Dog in the Market first.')
    }
    if (self.items.dogFood > 0) {
      self.items.dogFood -= 1
    } else {
      spend(self, 'coins', GUARD_DOG_CONFIG.foodCoinCost, DOG_FOOD_SHORTFALL)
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
    const held = self.barn[action.cropId]
    if (held <= 0) {
      throw new Error(`No ${crop.name} in your barn to sell.`)
    }
    const amount = action.quantity === undefined ? held : Math.floor(action.quantity)
    if (!(amount > 0 && amount <= held)) {
      throw new Error(`Choose 1 to ${held} ${crop.name} to sell.`)
    }
    const earnings = amount * crop.sellPrice
    self.coins += earnings
    self.barn[action.cropId] = held - amount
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
