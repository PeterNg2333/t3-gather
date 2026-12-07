import {
  ANIMALS,
  DECORATIONS,
  FISH,
  PRODUCTION_LIMITS,
  RECIPES,
  WORKSHOPS,
  createProduction,
  fishForCast,
} from '@/plugins/games/qq-farm/model/production.catalog.ts'
import type { CropId, FarmProduction, PlayerFarm } from '@/plugins/games/qq-farm/model/types.ts'
import { appendLog, spend } from './ledger.helper.ts'
import type { FarmActionHandlers } from './types.ts'

type ProductionAction =
  | 'adopt-animal'
  | 'feed-cow'
  | 'collect-milk'
  | 'pet-cat'
  | 'upgrade-workshop'
  | 'start-processing'
  | 'collect-product'
  | 'sell-product'
  | 'fish'
  | 'sell-fish'
  | 'buy-decoration'
const production = (farm: PlayerFarm): FarmProduction => (farm.production ??= createProduction())
const requireLevel = (farm: PlayerFarm, level: number): void => {
  if (farm.level < level) throw new Error(`Unlocks at Farm Lv.${level}.`)
}
const addStock = (amount: number, extra = 1): number => {
  if (amount + extra > PRODUCTION_LIMITS.stock)
    throw new Error('Storage is full. Sell some stock first.')
  return amount + extra
}
const PRODUCTION_HANDLERS: FarmActionHandlers<ProductionAction> = {
  'adopt-animal': ({ self }, { animal }) => {
    const stock = production(self)
    if (stock[animal]) throw new Error(`You already have a ${animal}.`)
    const offer = ANIMALS[animal]
    requireLevel(self, offer.level)
    spend(self, 'coins', offer.cost, 'Not enough coins to adopt this animal.')
    stock[animal] = true
    return { message: `A ${animal} joined your pasture!`, tone: 'success' }
  },
  'feed-cow': ({ self, now }) => {
    const stock = production(self)
    if (!stock.cow) throw new Error('Adopt a cow first.')
    if (stock.fedUntil > now) throw new Error('Your cow already has feed.')
    spend(self, 'coins', PRODUCTION_LIMITS.feedCost, 'Not enough coins for feed.')
    stock.fedUntil = now + PRODUCTION_LIMITS.feedDurationMs
    stock.milkReadyAt = now + PRODUCTION_LIMITS.milkCycleMs
    return { message: 'Cow fed. Milk will be ready in 15 minutes.', tone: 'success' }
  },
  'collect-milk': ({ self, now, player }) => {
    const stock = production(self)
    if (
      !stock.cow ||
      stock.milkReadyAt === 0 ||
      now < stock.milkReadyAt ||
      stock.milkReadyAt > stock.fedUntil
    )
      throw new Error('No milk is ready yet.')
    stock.milk = addStock(stock.milk)
    stock.milkReadyAt = Math.max(now, stock.milkReadyAt) + PRODUCTION_LIMITS.milkCycleMs
    appendLog(self, now, 'animal', player, 'Collected fresh milk.')
    return { message: '+1 fresh milk', tone: 'success' }
  },
  'pet-cat': ({ self, now, player }) => {
    const stock = production(self)
    if (!stock.cat) throw new Error('Adopt a cat first.')
    if (stock.catPettedAt && now - stock.catPettedAt < PRODUCTION_LIMITS.petCooldownMs)
      throw new Error('Your cat is still purring. Come back in a moment.')
    stock.catPettedAt = now
    appendLog(self, now, 'animal', player, 'The farm cat purred happily. ♥')
    return { message: '♥ Purr! Your cat loves the attention.', tone: 'success' }
  },
  'upgrade-workshop': ({ self }) => {
    const stock = production(self)
    const offer = WORKSHOPS[stock.workshop]
    if (!offer) throw new Error('Your workshop is fully upgraded.')
    requireLevel(self, offer.level)
    spend(self, 'coins', offer.cost, 'Not enough coins for this workshop.')
    stock.workshop += 1
    return { message: `Workshop level ${stock.workshop} unlocked.`, tone: 'success' }
  },
  'start-processing': ({ self, now }, { recipeId }) => {
    const stock = production(self)
    const recipe = RECIPES[recipeId]
    requireLevel(self, recipe.level)
    if (stock.workshop < recipe.workshop) throw new Error('Upgrade your workshop first.')
    if (stock.job) throw new Error('Collect your current product first.')
    if (stock.products[recipeId] >= PRODUCTION_LIMITS.stock)
      throw new Error('Product storage is full.')
    if (stock.milk < recipe.milk) throw new Error('Not enough milk.')
    for (const [id, count] of Object.entries(recipe.crops))
      if (self.barn[id as CropId] < count) throw new Error('Not enough crops in your barn.')
    stock.milk -= recipe.milk
    for (const [id, count] of Object.entries(recipe.crops)) self.barn[id as CropId] -= count
    stock.job = { recipeId, readyAt: now + recipe.durationMs }
    return { message: `${recipe.name} is being prepared.`, tone: 'success' }
  },
  'collect-product': ({ self, now, player }) => {
    const stock = production(self)
    if (!stock.job || stock.job.readyAt > now) throw new Error('Your product is not ready yet.')
    const id = stock.job.recipeId
    stock.products[id] = addStock(stock.products[id])
    stock.job = null
    appendLog(self, now, 'process', player, `Prepared ${RECIPES[id].name}.`)
    return { message: `+1 ${RECIPES[id].name}`, tone: 'success' }
  },
  'sell-product': ({ self }, { productId }) => {
    const stock = production(self)
    const count = productId === 'milk' ? stock.milk : stock.products[productId]
    if (count === 0) throw new Error('Nothing to sell.')
    const coins =
      count * (productId === 'milk' ? PRODUCTION_LIMITS.milkPrice : RECIPES[productId].sellPrice)
    if (productId === 'milk') stock.milk = 0
    else stock.products[productId] = 0
    self.coins += coins
    return { message: `Sold produce for ${coins} coins.`, tone: 'success' }
  },
  fish: ({ self, now, player }) => {
    const stock = production(self)
    if (stock.nextFishingAt > now)
      throw new Error('The pond needs a rest. Try again in a few minutes.')
    if (stock.casts >= PRODUCTION_LIMITS.casts)
      throw new Error('Your fishing collection is complete.')
    const id = fishForCast(self.uid, stock.casts, self.level)
    stock.fish[id] = addStock(stock.fish[id])
    spend(self, 'coins', PRODUCTION_LIMITS.baitCost, 'Not enough coins for bait.')
    stock.casts += 1
    stock.fishBook |= { carp: 1, trout: 2, koi: 4 }[id]
    stock.nextFishingAt = now + PRODUCTION_LIMITS.fishingCooldownMs
    appendLog(self, now, 'fish', player, `Caught a ${FISH[id].name}.`)
    return { message: `${FISH[id].icon} Caught a ${FISH[id].name}!`, tone: 'success' }
  },
  'sell-fish': ({ self }, { fishId }) => {
    const stock = production(self)
    const count = stock.fish[fishId]
    if (count === 0) throw new Error('No fish of this kind to sell.')
    const coins = count * FISH[fishId].price
    stock.fish[fishId] = 0
    self.coins += coins
    return { message: `Sold fish for ${coins} coins.`, tone: 'success' }
  },
  'buy-decoration': ({ self, now, player }, { decorationId }) => {
    const stock = production(self)
    const offer = DECORATIONS[decorationId]
    if (stock.decorations.includes(decorationId))
      throw new Error('This decoration is already on your farm.')
    requireLevel(self, offer.level)
    spend(self, 'coins', offer.cost, 'Not enough coins for this decoration.')
    stock.decorations.push(decorationId)
    appendLog(self, now, 'decoration', player, `Added ${offer.name} to the farm.`)
    return { message: `${offer.name} added to your farm.`, tone: 'success' }
  },
}
export { PRODUCTION_HANDLERS }
