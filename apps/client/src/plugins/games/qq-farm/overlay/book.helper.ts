import { hasBit } from '../model/bitmask.helper.ts'
import { CROP_IDS } from '../model/crops.catalog.ts'
import { ANIMAL_IDS } from '../model/pasture.catalog.ts'
import { FISH_IDS } from '../model/pond.catalog.ts'
import { RECIPE_IDS } from '../model/workshop.catalog.ts'
import { cropName, farmText, type FarmLocale } from '../model/locale.helper.ts'
import type { ReadyProduction } from '../model/production.helper.ts'
import type { FarmAssetKey } from '../assets.manifest.ts'
import { RECIPE_ASSETS } from './recipe-display.helper.ts'

import type { BookCategory } from '../model/book.catalog.ts'
interface BookEntry {
  id: string
  name: string
  asset: FarmAssetKey
  discovered: boolean
}
const bookEntries = (
  locale: FarmLocale,
  category: BookCategory,
  stock: ReadyProduction,
): BookEntry[] => {
  if (category === 'crops')
    return CROP_IDS.map((id, index) => ({
      id,
      name: cropName(locale, id),
      asset: `${id}-mature`,
      discovered: hasBit(stock.cropBook, index),
    }))
  if (category === 'animals')
    return ANIMAL_IDS.map((id, index) => ({
      id,
      name: farmText(locale, id),
      asset: `actor-${id}`,
      discovered: hasBit(stock.animalBook, index),
    }))
  if (category === 'fish')
    return FISH_IDS.map((id, index) => ({
      id,
      name: farmText(locale, id),
      asset: `fish-${id}`,
      discovered: hasBit(stock.fishBook, index),
    }))
  return RECIPE_IDS.map((id, index) => ({
    id,
    name: farmText(locale, id),
    asset: RECIPE_ASSETS[id],
    discovered: hasBit(stock.recipeBook, index),
  }))
}
export { bookEntries }
export type { BookCategory }
