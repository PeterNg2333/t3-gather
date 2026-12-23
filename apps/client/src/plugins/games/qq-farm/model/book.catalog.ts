import { hasAllBits } from './bitmask.helper.ts'
import { CROP_IDS } from './crops.catalog.ts'
import { ANIMAL_IDS } from './pasture.catalog.ts'
import { FISH_IDS } from './pond.catalog.ts'
import { RECIPE_IDS } from './workshop.catalog.ts'
import type { FarmProduction } from './types.ts'

const BOOK_CATEGORIES = ['crops', 'animals', 'fish', 'recipes'] as const
type BookCategory = (typeof BOOK_CATEGORIES)[number]
const BOOK_MILESTONES = {
  crops: { field: 'cropBook', count: CROP_IDS.length, bit: 1, coins: 1000 },
  animals: { field: 'animalBook', count: ANIMAL_IDS.length, bit: 2, coins: 1000 },
  fish: { field: 'fishBook', count: FISH_IDS.length, bit: 4, coins: 1000 },
  recipes: { field: 'recipeBook', count: RECIPE_IDS.length, bit: 8, coins: 1000 },
} as const
const bookComplete = (stock: FarmProduction, category: BookCategory): boolean => {
  const milestone = BOOK_MILESTONES[category]
  return hasAllBits(stock[milestone.field] ?? 0, milestone.count)
}
export { BOOK_CATEGORIES, BOOK_MILESTONES, bookComplete }
export type { BookCategory }
