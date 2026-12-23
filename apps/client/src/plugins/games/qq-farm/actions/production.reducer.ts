import { withBit } from '../model/bitmask.helper.ts'
import { ANIMAL_CATALOG, CAT_SPEC } from '../model/pasture.catalog.ts'
import { animalTimings } from '../model/pasture.helper.ts'
import { WORKSHOP_RECIPES, RECIPE_IDS } from '../model/workshop.catalog.ts'
import { DECORATION_CATALOG } from '../model/decorations.catalog.ts'
import { fishGrowMs } from '../model/pond.catalog.ts'
import { productionFor, addStock, wholeQuantity } from '../model/production.helper.ts'
import { progressDaily } from '../model/daily.helper.ts'
import { PASTURE_HANDLERS, pastureFor } from './pasture.reducer.ts'
import { WORKSHOP_HANDLERS } from './workshop.reducer.ts'
import { POND_HANDLERS } from './pond.reducer.ts'
import { grantXp, spend, appendLog } from './ledger.helper.ts'
import { getProgress } from '../model/progression.helper.ts'
import type { FarmActionHandlers } from './types.ts'

type ProductionAction =
  | 'adopt-animal'
  | 'feed-cow'
  | 'collect-milk'
  | 'pet-cat'
  | 'start-processing'
  | 'collect-product'
  | 'sell-product'
  | 'fish'
  | 'buy-decoration'
const PRODUCTION_HANDLERS: FarmActionHandlers<ProductionAction> = {
  'adopt-animal': (context, { animal }) => {
    const stock = productionFor(context.self, context.now)
    if (animal === 'cow') {
      if (stock.cow) throw new Error('You already have a cow.')
      const result = PASTURE_HANDLERS['buy-animal'](context, { type: 'buy-animal', species: 'cow' })
      stock.milkReadyAt = context.now + ANIMAL_CATALOG.cow.growMs + ANIMAL_CATALOG.cow.cycleMs
      return result
    }
    if (stock.cat) throw new Error('You already have a cat.')
    if (getProgress(context.self, 'pasture').level < CAT_SPEC.level)
      throw new Error('Unlocks at Pasture Lv.' + CAT_SPEC.level + '.')
    spend(context.self, 'coins', CAT_SPEC.cost, 'Not enough coins to adopt this animal.')
    stock.cat = true
    return { message: 'A cat joined your pasture!', tone: 'success' }
  },
  'feed-cow': (context) => {
    const stock = productionFor(context.self, context.now)
    if (!stock.cow) throw new Error('Adopt a cow first.')
    if (stock.fedUntil > context.now) throw new Error('Your cow already has feed.')
    const result = PASTURE_HANDLERS['add-fodder'](context, {
      type: 'add-fodder',
      quantity: 10,
      source: 'coins',
    })
    stock.fedUntil = context.now + 60 * 60_000
    return result
  },
  'collect-milk': (context) => {
    const { stock } = pastureFor(context)
    const cow = stock.animals.find((animal) => animal.species === 'cow' && animal.readyBatches > 0)
    if (!cow) throw new Error('No milk is ready yet.')
    const result = PASTURE_HANDLERS['collect-pasture'](context, {
      type: 'collect-pasture',
      animalId: cow.id,
    })
    stock.milkReadyAt = context.now + animalTimings(cow).cycleMs
    return result
  },
  'pet-cat': (context) => {
    const stock = productionFor(context.self, context.now)
    if (!stock.cat) throw new Error('Adopt a cat first.')
    if (stock.catPettedAt && context.now - stock.catPettedAt < CAT_SPEC.petCooldownMs)
      throw new Error('Your cat is still purring. Come back in a moment.')
    stock.catPettedAt = context.now
    grantXp(context.self, CAT_SPEC.petXp, context.now, context.player, 'pasture')
    return { message: '♥ Purr! Your cat loves the attention.', tone: 'success' }
  },
  'start-processing': (context, { recipeId }) => {
    const stock = productionFor(context.self, context.now)
    const recipe = WORKSHOP_RECIPES[recipeId]
    if (getProgress(context.self, 'workshop').level < recipe.level)
      throw new Error('Unlocks at Workshop Lv.' + recipe.level + '.')
    if (stock.workshop < recipe.workshop) throw new Error('Upgrade your workshop first.')
    const slot = Array.from({ length: stock.workshop }, (_, index) => index).find(
      (index) => !stock.machines.some((machine) => machine.slot === index),
    )
    if (slot === undefined || stock.job) throw new Error('Collect your current product first.')
    return WORKSHOP_HANDLERS['start-machine'](context, { type: 'start-machine', slot, recipeId })
  },
  'collect-product': (context) => {
    const stock = productionFor(context.self, context.now)
    if (stock.job) {
      const job = stock.job
      if (job.readyAt > context.now) throw new Error('Your product is not ready yet.')
      stock.products[job.recipeId] = addStock(stock.products[job.recipeId], 1)
      stock.recipeBook = withBit(stock.recipeBook, RECIPE_IDS.indexOf(job.recipeId))
      stock.job = null
      progressDaily(context.self, context.now, 'crafted')
      grantXp(
        context.self,
        WORKSHOP_RECIPES[job.recipeId].craftXp,
        context.now,
        context.player,
        'workshop',
      )
      return { message: '+1 ' + WORKSHOP_RECIPES[job.recipeId].name, tone: 'success' }
    }
    const machine = stock.machines.find((entry) => entry.readyAt <= context.now)
    if (!machine) throw new Error('Your product is not ready yet.')
    return WORKSHOP_HANDLERS['collect-machine'](context, {
      type: 'collect-machine',
      slot: machine.slot,
    })
  },
  'sell-product': (context, { productId, quantity: requested }) => {
    const stock = productionFor(context.self, context.now)
    const count = productId === 'milk' ? stock.milk : (stock.products[productId] ?? 0)
    if (!count) throw new Error('Nothing to sell.')
    if (productId === 'milk')
      return PASTURE_HANDLERS['sell-byproduct'](context, {
        type: 'sell-byproduct',
        byproductId: 'milk',
        quantity: requested,
      })
    const quantity = wholeQuantity(requested === undefined ? count : requested, count)
    const coins = quantity * WORKSHOP_RECIPES[productId].value
    stock.products[productId] = count - quantity
    context.self.coins += coins
    return { message: 'Sold produce for ' + coins + ' coins.', tone: 'success' }
  },
  fish: (context) => {
    const stock = productionFor(context.self, context.now)
    const ready = stock.pondSlots.find((fish) => fish.placedAt + fishGrowMs(fish) <= context.now)
    if (ready)
      return POND_HANDLERS['harvest-fish'](context, { type: 'harvest-fish', slot: ready.slot })
    const slot = Array.from({ length: stock.pondLevel * 2 }, (_, index) => index).find(
      (index) => !stock.pondSlots.some((fish) => fish.slot === index),
    )
    if (slot === undefined) throw new Error('The pond needs a rest. Try again in a few minutes.')
    return POND_HANDLERS['plant-fry'](context, { type: 'plant-fry', slot, fishId: 'carp' })
  },
  'buy-decoration': (context, { decorationId }) => {
    const stock = productionFor(context.self, context.now)
    const offer = DECORATION_CATALOG[decorationId]
    if (stock.decorations.includes(decorationId))
      throw new Error('This decoration is already on your farm.')
    if (context.self.level < offer.level) throw new Error('Unlocks at Farm Lv.' + offer.level + '.')
    spend(context.self, 'coins', offer.cost, 'Not enough coins for this decoration.')
    stock.decorations.push(decorationId)
    grantXp(context.self, offer.buyXp, context.now, context.player)
    appendLog(
      context.self,
      context.now,
      'decoration',
      context.player,
      'Added ' + offer.name + ' to the farm.',
    )
    return { message: offer.name + ' added to your farm.', tone: 'success' }
  },
}
export { PRODUCTION_HANDLERS }
