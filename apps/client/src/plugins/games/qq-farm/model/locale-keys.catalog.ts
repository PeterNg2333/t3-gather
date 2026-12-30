import type { EN } from './locale-en.catalog.ts'
import type {
  ActivityKind,
  CropMutationId,
  ExpeditionBonusItemId,
  ExpeditionCompanionId,
  ExpeditionSatchelId,
  ExpeditionZoneId,
  FarmTool,
  RatShopOfferId,
  RelicId,
  RelicRarity,
  WeatherId,
  WishItemId,
} from './types.ts'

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
  expedition: 'logExpedition',
  'wish-bless': 'logWishBless',
  'wish-claim': 'logWishClaim',
  relic: 'logRelic',
  apiary: 'logApiary',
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

const EXPEDITION_ZONE_TEXT_KEYS: Readonly<Record<ExpeditionZoneId, FarmLocaleTextKey>> = {
  'meadow-trail': 'zoneMeadowTrail',
  'whispering-woods': 'zoneWhisperingWoods',
  'starlight-ridge': 'zoneStarlightRidge',
}

const EXPEDITION_SATCHEL_TEXT_KEYS: Readonly<
  Record<ExpeditionSatchelId, { title: FarmLocaleTextKey; desc: FarmLocaleTextKey }>
> = {
  'coin-pouch': { title: 'satchelCoinPouch', desc: 'satchelCoinPouchDesc' },
  'crop-bento': { title: 'satchelCropBento', desc: 'satchelCropBentoDesc' },
  'workshop-crate': { title: 'satchelWorkshopCrate', desc: 'satchelWorkshopCrateDesc' },
  'honey-pack': { title: 'satchelHoneyPack', desc: 'satchelHoneyPackDesc' },
}

const EXPEDITION_COMPANION_TEXT_KEYS: Readonly<Record<ExpeditionCompanionId, FarmLocaleTextKey>> = {
  'starter-pup': 'companionStarterPup',
  'pasture-cat': 'farmCat',
  shiba: 'shiba',
  spotted: 'spotted',
  dachshund: 'dachshund',
  husky: 'husky',
  shepherd: 'shepherd',
  bulldog: 'bulldog',
  mastiff: 'mastiff',
  'panda-guard': 'panda-guard',
}

const EXPEDITION_BONUS_TEXT_KEYS: Readonly<Record<ExpeditionBonusItemId, FarmLocaleTextKey>> = {
  'fast-fert': 'fast',
  catalyst: 'ratOfferCatalyst',
  'giant-charm': 'ratOfferGiantCharm',
}

const WISH_TEXT_KEYS: Readonly<
  Record<WishItemId, { title: FarmLocaleTextKey; desc: FarmLocaleTextKey }>
> = {
  'fast-fertilizer': { title: 'wishFastFert', desc: 'wishFastFertDesc' },
  'mutation-catalyst': { title: 'wishCatalyst', desc: 'wishCatalystDesc' },
  'giant-charm': { title: 'wishGiantCharm', desc: 'wishGiantCharmDesc' },
  'pinecone-bundle': { title: 'wishPinecones', desc: 'wishPineconesDesc' },
  'mystery-seed-bag': { title: 'wishMysterySeed', desc: 'wishMysterySeedDesc' },
}

const RELIC_RARITY_TEXT_KEYS: Readonly<Record<RelicRarity, FarmLocaleTextKey>> = {
  common: 'rarityCommon',
  rare: 'rarityRare',
  treasure: 'rarityTreasure',
  masterwork: 'rarityMasterwork',
}

const RELIC_TEXT_KEYS: Readonly<Record<RelicId, FarmLocaleTextKey>> = {
  'dewdrop-pebble': 'relicDewdropPebble',
  'clover-locket': 'relicCloverLocket',
  'acorn-bell': 'relicAcornBell',
  'amber-comb': 'relicAmberComb',
  'moonlit-compass': 'relicMoonlitCompass',
  'starlight-prism': 'relicStarlightPrism',
  'emerald-scarab': 'relicEmeraldScarab',
  'amethyst-geode': 'relicAmethystGeode',
  'golden-chime': 'relicGoldenChime',
  'sapphire-crown': 'relicSapphireCrown',
  'celestial-astrolabe': 'relicCelestialAstrolabe',
  'aurora-heart': 'relicAuroraHeart',
}

export {
  ACTIVITY_KEYS,
  EXPEDITION_BONUS_TEXT_KEYS,
  EXPEDITION_COMPANION_TEXT_KEYS,
  EXPEDITION_SATCHEL_TEXT_KEYS,
  EXPEDITION_ZONE_TEXT_KEYS,
  MUTATION_TEXT_KEYS,
  RAT_OFFER_TEXT_KEYS,
  RELIC_RARITY_TEXT_KEYS,
  RELIC_TEXT_KEYS,
  TOOL_KEYS,
  WEATHER_TEXT_KEYS,
  WISH_TEXT_KEYS,
}
