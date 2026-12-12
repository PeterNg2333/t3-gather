import type { FarmAssetKey } from '../assets.manifest.ts'
import { cropName, farmText, type FarmLocale } from '../model/locale.helper.ts'
import { WORKSHOP_RECIPES, type WorkshopIngredient } from '../model/workshop.catalog.ts'
import type { WorkshopRecipeId } from '../model/types.ts'

import { RECIPE_ASSETS } from './recipe-assets.catalog.ts'
const ingredientName = (locale: FarmLocale, item: WorkshopIngredient): string =>
  item.kind === 'crop'
    ? cropName(locale, item.id)
    : farmText(locale, item.kind === 'poop' ? 'poop' : item.id)
const ingredientAsset = (item: WorkshopIngredient): FarmAssetKey => {
  if (item.kind === 'poop') return 'icon-poop'
  if (item.kind === 'crop') return `${item.id}-mature`
  if (item.kind === 'byproduct') return `byproduct-${item.id}`
  if (item.kind === 'fish') return `fish-${item.id}`
  return `product-${item.id}`
}
const recipeName = (locale: FarmLocale, id: WorkshopRecipeId): string => farmText(locale, id)
const recipeOutputName = (locale: FarmLocale, id: WorkshopRecipeId): string => {
  const output = WORKSHOP_RECIPES[id].output
  return output.kind === 'seed' ? cropName(locale, output.id) : recipeName(locale, id)
}
export { RECIPE_ASSETS, ingredientName, ingredientAsset, recipeName, recipeOutputName }
