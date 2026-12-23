import { withBit } from '../model/bitmask.helper.ts'
import { WORKSHOP_RECIPES, RECIPE_IDS, WORKSHOP_UPGRADES } from '../model/workshop.catalog.ts'
import type { WorkshopIngredient } from '../model/workshop.catalog.ts'
import {
  productionFor,
  addStock,
  byproductCount,
  setByproduct,
} from '../model/production.helper.ts'
import { progressDaily } from '../model/daily.helper.ts'
import { getProgress } from '../model/progression.helper.ts'
import type { FarmActionContext, FarmActionHandlers } from './types.ts'
import { grantXp, spend, appendLog } from './ledger.helper.ts'

const ingredientCount = (context: FarmActionContext, ingredient: WorkshopIngredient): number => {
  const stock = productionFor(context.self, context.now)
  if (ingredient.kind === 'poop') return stock.poop
  if (ingredient.kind === 'crop') return context.self.barn[ingredient.id]
  if (ingredient.kind === 'byproduct') return byproductCount(stock, ingredient.id)
  if (ingredient.kind === 'fish') return stock.fish[ingredient.id] ?? 0
  return stock.products[ingredient.id] ?? 0
}
const consumeIngredient = (context: FarmActionContext, ingredient: WorkshopIngredient): void => {
  const stock = productionFor(context.self, context.now)
  const remaining = ingredientCount(context, ingredient) - ingredient.quantity
  if (remaining < 0) throw new Error('Not enough ingredients.')
  if (ingredient.kind === 'poop') stock.poop = remaining
  else if (ingredient.kind === 'crop') context.self.barn[ingredient.id] = remaining
  else if (ingredient.kind === 'byproduct') setByproduct(stock, ingredient.id, remaining)
  else if (ingredient.kind === 'fish') stock.fish[ingredient.id] = remaining
  else stock.products[ingredient.id] = remaining
}
const WORKSHOP_HANDLERS: FarmActionHandlers<
  'start-machine' | 'collect-machine' | 'upgrade-workshop'
> = {
  'upgrade-workshop': ({ self, now }) => {
    const stock = productionFor(self, now)
    const offer = WORKSHOP_UPGRADES[stock.workshop]
    if (!offer) throw new Error('Your workshop is fully upgraded.')
    if (getProgress(self, 'workshop').level < offer.level)
      throw new Error('Unlocks at Workshop Lv.' + offer.level + '.')
    spend(self, 'coins', offer.cost, 'Not enough coins for this workshop.')
    stock.workshop += 1
    return { message: 'Workshop level ' + stock.workshop + ' unlocked.', tone: 'success' }
  },
  'start-machine': (context, { slot, recipeId }) => {
    const stock = productionFor(context.self, context.now)
    const recipe = WORKSHOP_RECIPES[recipeId]
    if (!recipe || getProgress(context.self, 'workshop').level < recipe.level)
      throw new Error('Unlocks at Workshop Lv.' + (recipe?.level ?? 1) + '.')
    if (stock.workshop < recipe.workshop) throw new Error('Upgrade your workshop first.')
    if (!Number.isInteger(slot) || slot < 0 || slot >= stock.workshop)
      throw new Error('This machine slot is locked.')
    if (stock.machines.some((machine) => machine.slot === slot))
      throw new Error('Collect your current product first.')
    if (
      recipe.ingredients.some(
        (ingredient) => ingredientCount(context, ingredient) < ingredient.quantity,
      )
    )
      throw new Error('Not enough ingredients.')
    for (const ingredient of recipe.ingredients) consumeIngredient(context, ingredient)
    stock.machines.push({ slot, recipeId, readyAt: context.now + recipe.durationMs })
    return { message: recipe.name + ' is being prepared.', tone: 'success' }
  },
  'collect-machine': (context, { slot }) => {
    const stock = productionFor(context.self, context.now)
    const machine = stock.machines.find((entry) => entry.slot === slot)
    if (!machine || machine.readyAt > context.now) throw new Error('Your product is not ready yet.')
    const recipe = WORKSHOP_RECIPES[machine.recipeId]
    const output = recipe.output
    if (output.kind === 'item')
      context.self.items[output.id] = addStock(context.self.items[output.id], output.quantity)
    else if (output.kind === 'seed')
      context.self.seeds[output.id] = addStock(context.self.seeds[output.id], output.quantity)
    else stock.products[output.id] = addStock(stock.products[output.id] ?? 0, output.quantity)
    stock.machines = stock.machines.filter((entry) => entry.slot !== slot)
    stock.recipeBook = withBit(stock.recipeBook, RECIPE_IDS.indexOf(machine.recipeId))
    progressDaily(context.self, context.now, 'crafted')
    grantXp(context.self, recipe.craftXp, context.now, context.player, 'workshop')
    appendLog(context.self, context.now, 'process', context.player, 'Prepared ' + recipe.name + '.')
    return { message: '+1 ' + recipe.name, tone: 'success' }
  },
}
export { WORKSHOP_HANDLERS, ingredientCount, consumeIngredient }
