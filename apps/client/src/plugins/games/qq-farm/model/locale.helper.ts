import { CROP_CATALOG } from './crops.catalog.ts'
import { EN } from './locale-en.catalog.ts'
import { CROP_TC, TC } from './locale-tc.catalog.ts'
import { formatDurationShort } from './format.helper.ts'
import type {
  ActivityKind,
  CropId,
  DecorationId,
  FarmTool,
  FishId,
  ProductId,
  SoilTier,
} from './types.ts'

type FarmLocale = 'en' | 'tc'

type FarmTextKey = keyof typeof EN
const farmText = (
  locale: FarmLocale,
  key: FarmTextKey,
  values: Record<string, string | number> = {},
): string =>
  (locale === 'tc' ? TC[key] : EN[key]).replace(/\{(\w+)\}/g, (_, name: string) =>
    String(values[name] ?? `{${name}}`),
  )

const cropName = (locale: FarmLocale, id: CropId): string =>
  locale === 'tc' ? CROP_TC[id] : CROP_CATALOG[id].name
const soilName = (locale: FarmLocale, tier: SoilTier): string => farmText(locale, tier)
const farmItemName = (locale: FarmLocale, id: ProductId | FishId | DecorationId | 'milk'): string =>
  farmText(locale, id)
const ACTIVITY_KEYS: Record<ActivityKind, FarmTextKey> = {
  visit: 'logVisit',
  animal: 'logAnimal',
  process: 'logProcess',
  fish: 'logFish',
  decoration: 'logDecoration',
  harvest: 'logHarvest',
  steal: 'logSteal',
  'dog-bite': 'logBite',
  'help-water': 'logWater',
  'help-weed': 'logWeed',
  'help-spray': 'logSpray',
  'sabotage-weed': 'logPrankWeed',
  'sabotage-pest': 'logPrankPest',
  expand: 'logExpand',
  'upgrade-soil': 'logUpgrade',
  'level-up': 'logLevel',
  't3-voucher': 'logVoucher',
}
const farmActivityText = (locale: FarmLocale, kind: ActivityKind, name: string): string =>
  farmText(locale, ACTIVITY_KEYS[kind], { name }).trim()
const farmCountdown = (locale: FarmLocale, ms: number): string => {
  const formatted = formatDurationShort(ms)
  return locale === 'en'
    ? formatted
    : formatted.replace(/h/g, ' 小時').replace(/m/g, ' 分').replace(/s/g, ' 秒')
}
const farmBalance = (locale: FarmLocale, amount: number): string =>
  new Intl.NumberFormat(locale === 'tc' ? 'zh-Hant' : 'en', {
    notation: amount >= 1_000_000 ? 'compact' : 'standard',
    maximumFractionDigits: 2,
  }).format(amount)
const TOOL_KEYS: Record<FarmTool, FarmTextKey> = {
  smart: 'smart',
  plant: 'plant',
  harvest: 'harvest',
  shovel: 'plow',
  water: 'water',
  weed: 'weed',
  spray: 'spray',
  'fertilize-normal': 'normal',
  'fertilize-fast': 'fast',
  'fertilize-instant': 'instant',
  'upgrade-soil': 'upgrade',
  steal: 'steal',
  'sabotage-weed': 'prankWeed',
  'sabotage-pest': 'prankPest',
}
const toolName = (locale: FarmLocale, tool: FarmTool): string => farmText(locale, TOOL_KEYS[tool])
const farmDuration = (locale: FarmLocale, ms: number): string => {
  const minutes = Math.max(1, Math.ceil(ms / 60_000))
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (locale === 'tc') return hours ? `${hours} 小時${rest ? ` ${rest} 分` : ''}` : `${minutes} 分`
  return hours ? `${hours}h${rest ? ` ${rest}m` : ''}` : `${minutes}m`
}

const readFarmLocale = (): FarmLocale => {
  try {
    return globalThis.localStorage?.getItem('qq-farm.language') === 'tc' ? 'tc' : 'en'
  } catch {
    return 'en'
  }
}
const saveFarmLocale = (locale: FarmLocale): void => {
  try {
    globalThis.localStorage?.setItem('qq-farm.language', locale)
  } catch {
    return
  }
}

export {
  farmText,
  cropName,
  soilName,
  farmItemName,
  farmActivityText,
  farmCountdown,
  farmBalance,
  toolName,
  farmDuration,
  readFarmLocale,
  saveFarmLocale,
}
export type { FarmLocale, FarmTextKey }
