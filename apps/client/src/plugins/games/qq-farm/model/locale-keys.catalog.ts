import type { EN } from './locale-en.catalog.ts'
import type { ActivityKind, CropMutationId, FarmTool, RatShopOfferId, WeatherId } from './types.ts'

type FarmLocaleTextKey = keyof typeof EN

const ACTIVITY_KEYS: Record<ActivityKind, FarmLocaleTextKey> = {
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
  'bank-transfer': 'logBankTransfer',
  'bank-trade': 'logBankTrade',
  mutation: 'logMutation',
  'giant-bless': 'logGiantBless',
}

const TOOL_KEYS: Record<FarmTool, FarmLocaleTextKey> = {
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

const WEATHER_TEXT_KEYS: Readonly<Record<WeatherId, FarmLocaleTextKey>> = {
  sunny: 'weatherSunny',
  rainy: 'weatherRainy',
  breezy: 'weatherBreezy',
  'golden-hour': 'weatherGoldenHour',
  starlight: 'weatherStarlight',
  rainbow: 'weatherRainbow',
}

const MUTATION_TEXT_KEYS: Readonly<Record<CropMutationId, FarmLocaleTextKey>> = {
  dewy: 'mutationDewy',
  giant: 'mutationGiant',
  golden: 'mutationGolden',
  rainbow: 'mutationRainbow',
}

const RAT_OFFER_TEXT_KEYS: Readonly<
  Record<RatShopOfferId, { title: FarmLocaleTextKey; desc: FarmLocaleTextKey }>
> = {
  catalyst: { title: 'ratOfferCatalyst', desc: 'ratOfferCatalystDesc' },
  'giant-charm': { title: 'ratOfferGiantCharm', desc: 'ratOfferGiantCharmDesc' },
  'fast-fert-pack': { title: 'ratOfferFastFert', desc: 'ratOfferFastFertDesc' },
  'instant-fert': { title: 'ratOfferInstantFert', desc: 'ratOfferInstantFertDesc' },
  'rare-seed-pouch': { title: 'ratOfferRareSeed', desc: 'ratOfferRareSeedDesc' },
}

export { ACTIVITY_KEYS, MUTATION_TEXT_KEYS, RAT_OFFER_TEXT_KEYS, TOOL_KEYS, WEATHER_TEXT_KEYS }
