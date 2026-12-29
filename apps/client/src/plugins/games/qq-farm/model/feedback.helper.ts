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
  const pasture = /^Collected (\d+) pasture items\.( Storage is full for the rest\.)?$/.exec(
    message,
  )
  if (pasture)
    return farmText(locale, pasture[2] ? 'pastureCollectedPart' : 'pastureCollected', {
      n: pasture[1],
    })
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
const localizeBankSeedName = (locale: FarmLocale, name: string): string => {
  const id = CROP_IDS.find((candidate) => CROP_CATALOG[candidate].name === name)
  return id ? cropName(locale, id) : name
}
const localizeBankMessage = (locale: FarmLocale, message: string): string | undefined => {
  const deposit = /^Deposited (\d+) coins into the bank\.$/.exec(message)
  if (deposit) return `已將 ${deposit[1]} 金幣存入銀行。`
  const withdraw = /^Withdrew (\d+) coins from the bank\.$/.exec(message)
  if (withdraw) return `已從銀行提取 ${withdraw[1]} 金幣。`
  const interest = /^Claimed (\d+) coins in bank interest\.$/.exec(message)
  if (interest) return `已領取 ${interest[1]} 金幣銀行利息。`
  const bought = /^Bought (\d+)x (.+) seeds\.$/.exec(message)
  if (bought)
    return `已在交易所購買 ${bought[1]} 顆${localizeBankSeedName(locale, bought[2])}種子。`
  const sold = /^Sold (\d+)x (.+) seeds for (\d+) coins\.$/.exec(message)
  if (sold) {
    return `已賣出 ${sold[1]} 顆${localizeBankSeedName(locale, sold[2])}種子，獲得 ${sold[3]} 金幣。`
  }
  const sentCoins = /^Sent (\d+) coins\.$/.exec(message)
  if (sentCoins) return `已轉帳 ${sentCoins[1]} 金幣給隊友。`
  const sentSeeds = /^Sent (\d+)x (.+) seeds\.$/.exec(message)
  if (sentSeeds)
    return `已送出 ${sentSeeds[1]} 顆${localizeBankSeedName(locale, sentSeeds[2])}種子給隊友。`
  return undefined
}
const localizeFarmMessage = (
  locale: FarmLocale,
  message: string,
  fallback: FarmTextKey = 'actionFailed',
): string => {
  if (locale === 'en') return message
  if (ERROR_TC[message]) return ERROR_TC[message]
  const bank = localizeBankMessage(locale, message)
  if (bank !== undefined) return bank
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
