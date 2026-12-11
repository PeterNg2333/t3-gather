import { CROP_CATALOG, CROP_IDS } from './crops.catalog.ts'
import {
  CROP_MESSAGE_RULES,
  ERROR_TC,
  FARM_MESSAGE_RULES,
  SUCCESS_KEYS,
} from './feedback-tc.catalog.ts'
import {
  cropName,
  farmItemName,
  farmText,
  type FarmLocale,
  type FarmTextKey,
} from './locale.helper.ts'
import { DECORATIONS, FISH, RECIPES } from './production.catalog.ts'
import { ANIMAL_CATALOG, ANIMAL_IDS } from './pasture.catalog.ts'
import { RECIPE_IDS, WORKSHOP_RECIPES } from './workshop.catalog.ts'
import { DECORATION_IDS, DECORATION_CATALOG } from './decorations.catalog.ts'
import type {
  LegacyDecorationId as DecorationId,
  FarmAction,
  FarmActionFeedback,
  LegacyFishId as FishId,
  LegacyProductId as ProductId,
} from './types.ts'

const coinSuffix = (locale: FarmLocale): string => (locale === 'tc' ? ' 金幣' : ' coins')

const feedbackText = (
  locale: FarmLocale,
  action: FarmAction,
  result: FarmActionFeedback,
): string => {
  if (result.bittenByDog)
    return (
      farmText(locale, 'bitten') +
      ' ' +
      (result.floatingText?.replace('Bitten!', '').replace('c', coinSuffix(locale)) ?? '')
    )
  const key = SUCCESS_KEYS[action.type]
  if (!key) return localizeFarmMessage(locale, result.message, 'actionDone')
  const detail = CROP_IDS.reduce(
    (text, id) => text.replace(CROP_CATALOG[id].name, cropName(locale, id)),
    result.floatingText ?? '',
  )
  if (['harvest', 'steal'].includes(action.type))
    return farmText(locale, key) + ' ' + detail.replace('Stole ', '').replace('!', '')
  if (['sell-all', 'sell-crop'].includes(action.type))
    return (
      farmText(locale, key) +
      ' +' +
      (result.message.match(/\+(\d+) coins/)?.[1] ?? '0') +
      coinSuffix(locale)
    )
  return farmText(locale, key)
}

const localizeProductionMessage = (locale: FarmLocale, message: string): string | undefined => {
  for (const id of RECIPE_IDS) {
    if (message === WORKSHOP_RECIPES[id].name + ' is being prepared.')
      return farmText(locale, 'preparingProduct', { name: farmText(locale, id) })
    if (message === '+1 ' + WORKSHOP_RECIPES[id].name)
      return farmText(locale, 'receivedProduct', { name: farmText(locale, id) })
  }
  for (const id of ANIMAL_IDS) {
    if (message === ANIMAL_CATALOG[id].name + ' joined your pasture.')
      return farmText(locale, 'animalJoined', { name: farmText(locale, id) })
    if (message === 'Harvested ' + ANIMAL_CATALOG[id].name + '.')
      return farmText(locale, 'animalHarvested', { name: farmText(locale, id) })
  }
  for (const id of DECORATION_IDS)
    if (message === DECORATION_CATALOG[id].name + ' added to your farm.')
      return farmText(locale, 'decorationAdded', { name: farmText(locale, id) })
  return undefined
}
const localizeBatchMessage = (locale: FarmLocale, message: string): string | undefined => {
  const batch = /^(Harvested|Cleared) (\d+) plots\.$/.exec(message)
  if (batch)
    return farmText(locale, batch[1] === 'Harvested' ? 'batchHarvested' : 'batchCleared', {
      n: batch[2],
    })
  const care = /^Completed (\d+) care actions\.$/.exec(message)
  if (care) return farmText(locale, 'batchCared', { n: care[1] })
  const pasture = /^Collected (\d+) pasture items\.$/.exec(message)
  if (pasture) return farmText(locale, 'pastureCollected', { n: pasture[1] })
  return undefined
}
const localizeLegacyProductionMessage = (
  locale: FarmLocale,
  message: string,
): string | undefined => {
  for (const id of Object.keys(RECIPES) as ProductId[]) {
    const name = farmItemName(locale, id)
    if (message === `${RECIPES[id].name} is being prepared.`)
      return farmText(locale, 'preparingProduct', { name })
    if (message === `+1 ${RECIPES[id].name}`) return farmText(locale, 'receivedProduct', { name })
  }
  for (const id of Object.keys(FISH) as FishId[])
    if (message === `${FISH[id].icon} Caught a ${FISH[id].name}!`)
      return `${FISH[id].icon} ${farmText(locale, 'caughtFish', { name: farmItemName(locale, id) })}`
  for (const id of Object.keys(DECORATIONS) as DecorationId[])
    if (message === `${DECORATIONS[id].name} added to your farm.`)
      return farmText(locale, 'decorationAdded', { name: farmItemName(locale, id) })
  return undefined
}
const localizeFarmMessage = (
  locale: FarmLocale,
  message: string,
  fallback: FarmTextKey = 'actionFailed',
): string => {
  if (locale === 'en') return message
  if (ERROR_TC[message]) return ERROR_TC[message]
  const production = localizeProductionMessage(locale, message)
  if (production !== undefined) return production
  const batch = localizeBatchMessage(locale, message)
  if (batch !== undefined) return batch
  const legacyProduction = localizeLegacyProductionMessage(locale, message)
  if (legacyProduction !== undefined) return legacyProduction
  for (const id of CROP_IDS) {
    const crop = CROP_CATALOG[id]
    const rule = CROP_MESSAGE_RULES.find((candidate) => candidate.matches(message, crop.name))
    if (rule) return rule.format(cropName(locale, id), crop.unlockLevel)
  }
  for (const rule of FARM_MESSAGE_RULES) {
    const match = message.match(rule.pattern)
    if (match) return rule.format(match)
  }
  return /[\u3400-\u9fff]/.test(message) ? message : farmText(locale, fallback)
}

export { feedbackText, localizeFarmMessage }
