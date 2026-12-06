import { CROP_CATALOG, CROP_IDS } from './crops.catalog.ts'
import { CROP_MESSAGE_RULES, ERROR_TC, FARM_MESSAGE_RULES } from './feedback-tc.catalog.ts'
import { cropName, farmText, type FarmLocale, type FarmTextKey } from './locale.helper.ts'
import type { FarmAction, FarmActionFeedback } from './types.ts'

const SUCCESS_KEYS: Partial<Record<FarmAction['type'], FarmTextKey>> = {
  plant: 'planted',
  harvest: 'harvested',
  water: 'watered',
  weed: 'weeded',
  spray: 'sprayed',
  plow: 'cleared',
  fertilize: 'fertilized',
  'expand-plot': 'expanded',
  'upgrade-soil': 'upgraded',
  'buy-seed': 'bought',
  'buy-item': 'bought',
  'sell-crop': 'sold',
  'sell-all': 'sold',
  'adopt-dog': 'adopted',
  'feed-dog': 'fed',
  steal: 'stolen',
  'sabotage-weed': 'pranked',
  'sabotage-pest': 'pranked',
}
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
  if (!key) return localizeFarmMessage(locale, result.message)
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

const localizeFarmMessage = (locale: FarmLocale, message: string): string => {
  if (locale === 'en') return message
  if (ERROR_TC[message]) return ERROR_TC[message]
  for (const id of CROP_IDS) {
    const crop = CROP_CATALOG[id]
    const rule = CROP_MESSAGE_RULES.find((candidate) => candidate.matches(message, crop.name))
    if (rule) return rule.format(cropName(locale, id), crop.unlockLevel)
  }
  for (const rule of FARM_MESSAGE_RULES) {
    const match = message.match(rule.pattern)
    if (match) return rule.format(match)
  }
  return farmText(locale, 'actionFailed')
}

export { feedbackText, localizeFarmMessage }
