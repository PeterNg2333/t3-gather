import type {
  ActiveDogBreed,
  CropId,
  ExpeditionBonusItemId,
  ExpeditionCompanionId,
  ExpeditionSatchelId,
  ExpeditionZoneId,
  RelicId,
  RelicRarity,
  WishItemId,
} from './types.ts'

interface ExpeditionZoneSpec {
  id: ExpeditionZoneId
  icon: string
  durationMs: number
  basePinecones: number
  baseCoins: number
  relicChance: number
  bonusItemChance: number
  guaranteedSeed: boolean
}

interface ExpeditionSatchelSpec {
  id: ExpeditionSatchelId
  icon: string
  lootMultiplier: number
  relicBonusChance: number
  coinCost: number
  cropQuantity: number
  productQuantity: number
  honeyQuantity: number
}

interface WishItemSpec {
  id: WishItemId
  icon: string
  baseQuantity: number
  bonusPerThreshold: number
  blessStep: number
}

interface RelicSpec {
  id: RelicId
  rarity: RelicRarity
  icon: string
  basePoints: number
}

interface ApiaryLevelSpec {
  level: number
  unlockLevel: number
  cost: number
  cycleMs: number
  baseHoney: number
  royalJellyChance: number
  xpReward: number
}

const EXPEDITION_ZONE_IDS = [
  'meadow-trail',
  'whispering-woods',
  'starlight-ridge',
] as const satisfies readonly ExpeditionZoneId[]

const EXPEDITION_SATCHEL_IDS = [
  'coin-pouch',
  'crop-bento',
  'workshop-crate',
  'honey-pack',
] as const satisfies readonly ExpeditionSatchelId[]

const EXPEDITION_COMPANION_IDS = [
  'starter-pup',
  'pasture-cat',
  'shiba',
  'spotted',
  'dachshund',
  'husky',
  'shepherd',
  'bulldog',
  'mastiff',
  'panda-guard',
] as const satisfies readonly ExpeditionCompanionId[]

const EXPEDITION_BONUS_ITEM_IDS = [
  'fast-fert',
  'catalyst',
  'giant-charm',
] as const satisfies readonly ExpeditionBonusItemId[]

const WISH_ITEM_IDS = [
  'fast-fertilizer',
  'mutation-catalyst',
  'giant-charm',
  'pinecone-bundle',
  'mystery-seed-bag',
] as const satisfies readonly WishItemId[]

const RELIC_RARITY_IDS = [
  'common',
  'rare',
  'treasure',
  'masterwork',
] as const satisfies readonly RelicRarity[]

const RELIC_IDS = [
  'dewdrop-pebble',
  'clover-locket',
  'acorn-bell',
  'amber-comb',
  'moonlit-compass',
  'starlight-prism',
  'emerald-scarab',
  'amethyst-geode',
  'golden-chime',
  'sapphire-crown',
  'celestial-astrolabe',
  'aurora-heart',
] as const satisfies readonly RelicId[]

const EXPEDITION_ZONE_CATALOG: Readonly<Record<ExpeditionZoneId, ExpeditionZoneSpec>> = {
  'meadow-trail': {
    id: 'meadow-trail',
    icon: '🌿',
    durationMs: 2 * 3_600_000,
    basePinecones: 3,
    baseCoins: 120,
    relicChance: 0.45,
    bonusItemChance: 0.25,
    guaranteedSeed: false,
  },
  'whispering-woods': {
    id: 'whispering-woods',
    icon: '🌲',
    durationMs: 6 * 3_600_000,
    basePinecones: 8,
    baseCoins: 360,
    relicChance: 0.75,
    bonusItemChance: 0.5,
    guaranteedSeed: false,
  },
  'starlight-ridge': {
    id: 'starlight-ridge',
    icon: '🏔️',
    durationMs: 12 * 3_600_000,
    basePinecones: 16,
    baseCoins: 820,
    relicChance: 1,
    bonusItemChance: 0.8,
    guaranteedSeed: true,
  },
}

const EXPEDITION_SATCHEL_CATALOG: Readonly<Record<ExpeditionSatchelId, ExpeditionSatchelSpec>> = {
  'coin-pouch': {
    id: 'coin-pouch',
    icon: '🪙',
    lootMultiplier: 1,
    relicBonusChance: 0,
    coinCost: 150,
    cropQuantity: 0,
    productQuantity: 0,
    honeyQuantity: 0,
  },
  'crop-bento': {
    id: 'crop-bento',
    icon: '🧺',
    lootMultiplier: 1.2,
    relicBonusChance: 0.1,
    coinCost: 0,
    cropQuantity: 5,
    productQuantity: 0,
    honeyQuantity: 0,
  },
  'workshop-crate': {
    id: 'workshop-crate',
    icon: '📦',
    lootMultiplier: 1.4,
    relicBonusChance: 0.2,
    coinCost: 0,
    cropQuantity: 0,
    productQuantity: 1,
    honeyQuantity: 0,
  },
  'honey-pack': {
    id: 'honey-pack',
    icon: '🍯',
    lootMultiplier: 1.5,
    relicBonusChance: 0.25,
    coinCost: 0,
    cropQuantity: 0,
    productQuantity: 0,
    honeyQuantity: 2,
  },
}

const COMPANION_POWER: Readonly<Record<ExpeditionCompanionId, number>> = {
  'starter-pup': 1,
  'pasture-cat': 1.25,
  shiba: 1.15,
  spotted: 1.25,
  dachshund: 1.35,
  husky: 1.45,
  shepherd: 1.55,
  bulldog: 1.65,
  mastiff: 1.8,
  'panda-guard': 2,
}

const DOG_COMPANION_IDS: readonly ActiveDogBreed[] = [
  'shiba',
  'spotted',
  'dachshund',
  'husky',
  'shepherd',
  'bulldog',
  'mastiff',
  'panda-guard',
]

const WISH_ITEM_CATALOG: Readonly<Record<WishItemId, WishItemSpec>> = {
  'fast-fertilizer': {
    id: 'fast-fertilizer',
    icon: '⚡',
    baseQuantity: 2,
    bonusPerThreshold: 1,
    blessStep: 2,
  },
  'mutation-catalyst': {
    id: 'mutation-catalyst',
    icon: '🧪',
    baseQuantity: 1,
    bonusPerThreshold: 1,
    blessStep: 3,
  },
  'giant-charm': {
    id: 'giant-charm',
    icon: '🔮',
    baseQuantity: 1,
    bonusPerThreshold: 1,
    blessStep: 4,
  },
  'pinecone-bundle': {
    id: 'pinecone-bundle',
    icon: '🌲',
    baseQuantity: 5,
    bonusPerThreshold: 2,
    blessStep: 1,
  },
  'mystery-seed-bag': {
    id: 'mystery-seed-bag',
    icon: '🎒',
    baseQuantity: 1,
    bonusPerThreshold: 1,
    blessStep: 3,
  },
}

const RELIC_CATALOG: Readonly<Record<RelicId, RelicSpec>> = {
  'dewdrop-pebble': { id: 'dewdrop-pebble', rarity: 'common', icon: '💧', basePoints: 2 },
  'clover-locket': { id: 'clover-locket', rarity: 'common', icon: '🍀', basePoints: 2 },
  'acorn-bell': { id: 'acorn-bell', rarity: 'common', icon: '🌰', basePoints: 2 },
  'amber-comb': { id: 'amber-comb', rarity: 'rare', icon: '🍯', basePoints: 4 },
  'moonlit-compass': { id: 'moonlit-compass', rarity: 'rare', icon: '🧭', basePoints: 4 },
  'starlight-prism': { id: 'starlight-prism', rarity: 'rare', icon: '🔷', basePoints: 4 },
  'emerald-scarab': { id: 'emerald-scarab', rarity: 'treasure', icon: '🪲', basePoints: 7 },
  'amethyst-geode': { id: 'amethyst-geode', rarity: 'treasure', icon: '🔮', basePoints: 7 },
  'golden-chime': { id: 'golden-chime', rarity: 'treasure', icon: '🎐', basePoints: 7 },
  'sapphire-crown': { id: 'sapphire-crown', rarity: 'masterwork', icon: '👑', basePoints: 12 },
  'celestial-astrolabe': {
    id: 'celestial-astrolabe',
    rarity: 'masterwork',
    icon: '🪐',
    basePoints: 12,
  },
  'aurora-heart': { id: 'aurora-heart', rarity: 'masterwork', icon: '💎', basePoints: 12 },
}

const RELIC_RARITY_WEIGHTS: Readonly<Record<RelicRarity, number>> = {
  common: 50,
  rare: 30,
  treasure: 15,
  masterwork: 5,
}

const RELIC_MAX_DUPLICATE_PINECONES: Readonly<Record<RelicRarity, number>> = {
  common: 1,
  rare: 2,
  treasure: 4,
  masterwork: 8,
}

const RELIC_STAR_THRESHOLDS = [0, 1, 3, 6, 10] as const

const APIARY_LEVELS: readonly ApiaryLevelSpec[] = [
  {
    level: 1,
    unlockLevel: 1,
    cost: 1_200,
    cycleMs: 4 * 3_600_000,
    baseHoney: 2,
    royalJellyChance: 0.15,
    xpReward: 18,
  },
  {
    level: 2,
    unlockLevel: 8,
    cost: 4_000,
    cycleMs: 3.5 * 3_600_000,
    baseHoney: 3,
    royalJellyChance: 0.22,
    xpReward: 24,
  },
  {
    level: 3,
    unlockLevel: 18,
    cost: 12_000,
    cycleMs: 3 * 3_600_000,
    baseHoney: 4,
    royalJellyChance: 0.3,
    xpReward: 30,
  },
  {
    level: 4,
    unlockLevel: 32,
    cost: 32_000,
    cycleMs: 2.5 * 3_600_000,
    baseHoney: 5,
    royalJellyChance: 0.4,
    xpReward: 36,
  },
  {
    level: 5,
    unlockLevel: 50,
    cost: 75_000,
    cycleMs: 2 * 3_600_000,
    baseHoney: 6,
    royalJellyChance: 0.5,
    xpReward: 42,
  },
]

const FLOWER_CROP_IDS: readonly CropId[] = [
  'daisy',
  'cosmos',
  'tulip',
  'marigold',
  'sunflower',
  'lavender',
  'rose',
  'jasmine',
  'golden-lotus',
  'snow-lotus',
  'peony',
]

const SANCTUARY_LIMITS = {
  maxPostcards: 12,
  maxCompletedExpeditions: 1_000_000,
  expeditionXpBase: 16,
  wishCooldownMs: 4 * 3_600_000,
  wishBlessReductionMs: 80 * 60_000,
  maxWishBlessings: 5,
  maxDailyWishBlessGiven: 10,
  wishBlessVisitorCoins: 25,
  wishBlessVisitorPinecones: 2,
  wishBlessVisitorXp: 8,
  wishBlessHostCoins: 15,
  wishBlessHostPinecones: 1,
  wishBlessRelicChance: 0.25,
  wishClaimBaseRelicChance: 0.3,
  wishClaimBlessRelicStep: 0.1,
  wishClaimMaxRelicChance: 0.8,
  wishClaimXp: 15,
  maxRelicStars: 5,
  maxRelicDuplicates: 999,
  maxShowcaseSlots: 5,
  amethystRelicChance: 0.12,
  sapphireRelicChance: 0.22,
  resonanceXpCap: 0.15,
  resonanceYieldCap: 0.1,
  resonanceMutationCap: 0.08,
  resonanceScoreForMax: 240,
  maxApiaryLevel: 5,
  maxApiaryStock: 999,
  apiaryFlowerSpeedStep: 0.05,
  apiaryMaxFlowerSpeedBoost: 0.4,
  apiaryFlowerJellyStep: 0.06,
  apiaryMaxFlowerJellyBoost: 0.36,
  apiaryMaxJellyChance: 0.95,
  apiaryFlowersPerBonusHoney: 3,
  apiaryMaxBonusHoney: 3,
  apiaryBaseRelicChance: 0.15,
  apiaryLevelRelicStep: 0.05,
  honeySellPrice: 65,
  royalJellySellPrice: 280,
  royalJellyTrimMs: 3_600_000,
  royalJellyXp: 15,
} as const

export {
  APIARY_LEVELS,
  COMPANION_POWER,
  DOG_COMPANION_IDS,
  EXPEDITION_BONUS_ITEM_IDS,
  EXPEDITION_COMPANION_IDS,
  EXPEDITION_SATCHEL_CATALOG,
  EXPEDITION_SATCHEL_IDS,
  EXPEDITION_ZONE_CATALOG,
  EXPEDITION_ZONE_IDS,
  FLOWER_CROP_IDS,
  RELIC_CATALOG,
  RELIC_IDS,
  RELIC_MAX_DUPLICATE_PINECONES,
  RELIC_RARITY_IDS,
  RELIC_RARITY_WEIGHTS,
  RELIC_STAR_THRESHOLDS,
  SANCTUARY_LIMITS,
  WISH_ITEM_CATALOG,
  WISH_ITEM_IDS,
}
export type { ApiaryLevelSpec, ExpeditionSatchelSpec, ExpeditionZoneSpec, RelicSpec, WishItemSpec }
