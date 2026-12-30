import type { Uid } from '@/kernel/sdk.ts'

type CropId =
  | 'radish'
  | 'carrot'
  | 'corn'
  | 'strawberry'
  | 'sunflower'
  | 'watermelon'
  | 'pumpkin'
  | 'rose'
  | 'tomato'
  | 'eggplant'
  | 'cosmos'
  | 'marigold'
  | 'daisy'
  | 'tulip'
  | 'lavender'
  | 'fodder'
  | 'grape'
  | 'crystal-berry'
  | 'blueberry'
  | 'peach'
  | 'starfruit'
  | 'dragonfruit'
  | 'ginseng'
  | 'golden-lotus'
  | 'jasmine'
  | 'coconut'
  | 'kiwi'
  | 'cherry'
  | 'mango'
  | 'snow-lotus'
  | 'loquat'
  | 'pomegranate'
  | 'baobab'
  | 'peony'
  | 'jade-melon'
  | 'treasure-bowl'

type SoilTier = 'ordinary' | 'red' | 'black' | 'gold' | 'amethyst' | 'sapphire'

type WeatherId = 'sunny' | 'rainy' | 'breezy' | 'golden-hour' | 'starlight' | 'rainbow'

type CropMutationId = 'dewy' | 'giant' | 'golden' | 'rainbow'

type RatShopOfferId =
  'catalyst' | 'giant-charm' | 'fast-fert-pack' | 'instant-fert' | 'rare-seed-pouch'

type ExpeditionZoneId = 'meadow-trail' | 'whispering-woods' | 'starlight-ridge'

type ExpeditionSatchelId = 'coin-pouch' | 'crop-bento' | 'workshop-crate' | 'honey-pack'

type ExpeditionCompanionId = 'starter-pup' | 'pasture-cat' | ActiveDogBreed

type ExpeditionBonusItemId = 'fast-fert' | 'catalyst' | 'giant-charm'

type WishItemId =
  'fast-fertilizer' | 'mutation-catalyst' | 'giant-charm' | 'pinecone-bundle' | 'mystery-seed-bag'

type RelicRarity = 'common' | 'rare' | 'treasure' | 'masterwork'

type RelicId =
  | 'dewdrop-pebble'
  | 'clover-locket'
  | 'acorn-bell'
  | 'amber-comb'
  | 'moonlit-compass'
  | 'starlight-prism'
  | 'emerald-scarab'
  | 'amethyst-geode'
  | 'golden-chime'
  | 'sapphire-crown'
  | 'celestial-astrolabe'
  | 'aurora-heart'

type ApiaryGoodId = 'honey' | 'royal-jelly'

type GrowthStage = 'empty' | 'seed' | 'sprout' | 'growing' | 'mature' | 'withered'

type FertilizerKind = 'normal' | 'fast' | 'instant'

type CurrencyKind = 'coins'

type ActiveDogBreed =
  'shiba' | 'spotted' | 'dachshund' | 'husky' | 'shepherd' | 'bulldog' | 'mastiff' | 'panda-guard'
type DogBreed = 'none' | ActiveDogBreed
type LegacyDogBreed = 'shiba' | 'spotted'

type FarmTone = 'info' | 'success' | 'warning' | 'error'

type ShopItemId = 'fertilizer-normal' | 'fertilizer-fast' | 'fertilizer-instant' | 'dog-food'

type FarmTool =
  | 'smart'
  | 'plant'
  | 'harvest'
  | 'shovel'
  | 'water'
  | 'weed'
  | 'spray'
  | 'fertilize-normal'
  | 'fertilize-fast'
  | 'fertilize-instant'
  | 'upgrade-soil'
  | 'steal'
  | 'sabotage-weed'
  | 'sabotage-pest'

type ActivityKind =
  | 'visit'
  | 'animal'
  | 'process'
  | 'fish'
  | 'decoration'
  | 'harvest'
  | 'steal'
  | 'dog-bite'
  | 'help-water'
  | 'help-weed'
  | 'help-spray'
  | 'sabotage-weed'
  | 'sabotage-pest'
  | 'expand'
  | 'upgrade-soil'
  | 'level-up'
  | 't3-voucher'
  | 'bank-transfer'
  | 'bank-trade'
  | 'mutation'
  | 'giant-bless'
  | 'expedition'
  | 'wish-bless'
  | 'wish-claim'
  | 'relic'
  | 'apiary'

interface CropSpec {
  id: CropId
  name: string
  unlockLevel: number
  minSoil: SoilTier
  seasons: number
  growthSeconds: number
  reMatureSeconds: number
  seedCost: number
  baseYield: number
  sellPrice: number
  harvestXp: number
  description: string
  harvestColor?: number
  source: 'shop' | 'workshop'
}

interface SoilTierSpec {
  tier: SoilTier
  name: string
  unlockLevel: number
  upgradeCost: number
  yieldMultiplier: number
  growthTimeMultiplier: number
  xpMultiplier: number
  badgeColor: string
  requiredUnlockedPlots: number
  requiredMinSoil: SoilTier | null
  requiredMinSoilPlots: number
}

interface LandExpansionSpec {
  plotIndex: number
  unlockLevel: number
  cost: number
}

interface ShopItemSpec {
  id: ShopItemId
  name: string
  coinCost: number
  description: string
}

interface PlotState {
  id: string
  index: number
  unlocked: boolean
  soil: SoilTier
  cropId: CropId | null
  season: number
  plantedAt: number
  timingVersion?: 2
  withered: boolean
  reducedMs: number
  normalFertUsed: boolean
  catalystUsed?: boolean
  wateredAt: number
  naturalWeedCleared: boolean
  naturalPestCleared: boolean
  sabotageWeeds: number
  sabotagePests: number
  sabotagedBySeats: number
  stolenCount: number
  stolenBySeats: number
}

interface EffectivePlotConditions {
  stage: GrowthStage
  season: number
  totalSeasons: number
  progress: number
  readyAt: number
  remainingMs: number
  dry: boolean
  weeds: number
  pests: number
  hasNaturalWeed: boolean
  hasNaturalPest: boolean
  maxYield: number
  remainingYield: number
  ownerReserve: number
  stealableAmount: number
}

interface GuardDogState {
  breed: DogBreed
  fedUntil: number
  ownedBreeds?: ActiveDogBreed[]
}

interface DailyHelpTracker {
  dayKey: number
  count: number
}

interface T3TimeTracker {
  lastHeartbeatAt: number
  accruedMs: number
  dailyEarned: number
  dailyDayKey: string
}

interface ActivityEntry {
  id: string
  at: number
  kind: ActivityKind
  actorUid: Uid
  actorName: string
  message: string
}

interface PlayerItems {
  fertilizerNormal: number
  fertilizerFast: number
  fertilizerInstant: number
  dogFood: number
}

interface TrainingState {
  dayKey: number
  count: number
  lastAt: number
  sessionXp: number
}

interface FarmProgress {
  xp: number
  level: number
  training?: TrainingState
}

type FarmDomain = 'farm' | 'pasture' | 'workshop'

type BankAsset =
  { kind: 'coins'; amount: number } | { kind: 'seed'; cropId: CropId; amount: number }

interface BankTradeOffer {
  id: string
  createdAt: number
  give: BankAsset
  want: BankAsset
}

interface FarmBankState {
  vaultCoins: number
  accruedInterest: number
  lastAccruedAt: number
  exchangeDayKey: number
  exchangeBought: number
  transferDayKey: number
  transferredCoins: number
  offerSeq: number
  offers: BankTradeOffer[]
}

interface PlayerFarm {
  uid: Uid
  seat: number
  displayName: string
  coins: number
  vouchers: number
  xp: number
  level: number
  farmTraining?: TrainingState
  trainingCredit?: number
  pastureProgress?: FarmProgress
  workshopProgress?: FarmProgress
  seeds: Record<CropId, number>
  barn: Record<CropId, number>
  items: PlayerItems
  dog: GuardDogState
  dailyHelps: DailyHelpTracker
  t3Time: T3TimeTracker
  plots: PlotState[]
  log: ActivityEntry[]
  production?: FarmProduction
  social?: FarmSocial
  bank?: FarmBankState
}

type LegacyProductId = 'cream' | 'jam' | 'bouquet'
type ProductId =
  | LegacyProductId
  | 'cheese-cake'
  | 'knit-scarf'
  | 'truffle-pasta'
  | 'royal-feast'
  | 'carp-soup'
  | 'koi-bowl'
  | 'grilled-trout'
  | 'smoked-catfish'
  | 'reef-tank'
  | 'seafood-rice'
  | 'dragon-tank'
  | 'jasmine-tea'
  | 'bamboo-feast'
  | 'amber-elixir'
  | 'celestial-banquet'
  | 'seahorse-lantern'
  | 'manta-platter'
  | 'king-crab-hotpot'
  | 'jelly-lamp'
  | 'sailfish-steak'
  | 'ocean-sanctuary'
type LegacyFishId = 'carp' | 'trout' | 'koi'
type FishId =
  | LegacyFishId
  | 'crab'
  | 'salmon'
  | 'arowana'
  | 'goldfish'
  | 'discus'
  | 'catfish'
  | 'clownfish'
  | 'seahorse'
  | 'manta'
  | 'king-crab'
  | 'crystal-jelly'
  | 'sailfish'
  | 'whale-shark'
type LegacyDecorationId = 'windmill' | 'gazebo'
type DecorationId =
  | LegacyDecorationId
  | 'stone-fence'
  | 'flower-arch'
  | 'wooden-cottage'
  | 'golden-fountain'
  | 'sakura-pavilion'
  | 'amethyst-greenhouse'
  | 'sky-observatory'
  | 'celestial-arch'
type AnimalId =
  | 'chicken'
  | 'rabbit'
  | 'duck'
  | 'goose'
  | 'peacock'
  | 'swan'
  | 'cow'
  | 'sheep'
  | 'pig'
  | 'goat'
  | 'alpaca'
  | 'deer'
  | 'penguin'
  | 'turkey'
  | 'squirrel'
  | 'flamingo'
  | 'horse'
  | 'elephant'
  | 'fox'
  | 'raccoon'
  | 'crane'
  | 'panda'
  | 'giraffe'
  | 'unicorn'
type ByproductId =
  | 'egg'
  | 'rabbit-fur'
  | 'duck-egg'
  | 'down-feather'
  | 'peacock-plume'
  | 'golden-egg'
  | 'milk'
  | 'wool'
  | 'truffle'
  | 'goat-milk'
  | 'alpaca-fleece'
  | 'antler-velvet'
  | 'pine-cone'
  | 'flamingo-feather'
  | 'horsehair'
  | 'forage-basket'
  | 'fox-fur'
  | 'berry-stash'
  | 'crane-feather'
  | 'bamboo-shoot'
  | 'acacia-leaf'
  | 'star-horn'
type WorkshopRecipeId =
  | ProductId
  | 'craft-fert-normal'
  | 'craft-dog-food'
  | 'craft-fert-fast'
  | 'craft-fert-instant'
  | 'seed-crystal-berry'
  | 'seed-starfruit'
  | 'seed-golden-lotus'
  | 'seed-snow-lotus'
  | 'seed-treasure-bowl'
type Enclosure = 'nest' | 'pen'

interface PastureAnimalSlot {
  id: string
  species: AnimalId
  enclosure: Enclosure
  placedAt: number
  timingVersion?: 2
  lastProducedAt: number
  cyclesDone: number
  readyBatches: number
  stolenBySeats: number
  fedMs?: number
  stolenCount?: number
  giant?: boolean
  weightTenths?: number
  blessedBySeats?: number
}

interface WorkshopMachineSlot {
  slot: number
  recipeId: WorkshopRecipeId
  readyAt: number
}

interface PondFishSlot {
  slot: number
  fishId: FishId
  placedAt: number
  timingVersion?: 2
  stolenCount: number
  stolenBySeats: number
}

type OrderIngredient =
  | { kind: 'crop'; id: CropId; quantity: number }
  | { kind: 'byproduct'; id: ByproductId; quantity: number }
  | { kind: 'product'; id: ProductId; quantity: number }
  | { kind: 'fish'; id: FishId; quantity: number }

interface HotOrder {
  slot: number
  ingredients: OrderIngredient[]
}

interface GiantRecord {
  species: AnimalId
  weightTenths: number
  at: number
}

interface FarmMutationState {
  pinecones: number
  catalysts: number
  giantCharms: number
  cropMutatedTotal: number
  variantCounts: Partial<Record<CropMutationId, number>>
  giantRecord?: GiantRecord
  dailyBlessDayKey?: number
  dailyBlessCount?: number
}

interface ActiveExpedition {
  zoneId: ExpeditionZoneId
  companion: ExpeditionCompanionId
  satchelId: ExpeditionSatchelId
  startedAt: number
  returnsAt: number
  cropId?: CropId
  productId?: ProductId
}

interface ExpeditionPostcard {
  id: string
  at: number
  zoneId: ExpeditionZoneId
  companion: ExpeditionCompanionId
  satchelId: ExpeditionSatchelId
  pinecones: number
  coins: number
  relicId?: RelicId
  seedId?: CropId
  bonusItem?: ExpeditionBonusItemId
}

interface FarmExpeditionState {
  active: ActiveExpedition | null
  completedCount: number
  postcards: ExpeditionPostcard[]
}

interface FarmWishingTreeState {
  dayKey: number
  wishId: WishItemId | null
  wishSetAt: number
  blessCount: number
  blessedBySeats: number
  claimed: boolean
  dailyBlessGivenDayKey: number
  dailyBlessGivenCount: number
}

interface RelicRecord {
  stars: number
  duplicates: number
  foundAt: number
}

interface FarmGalleryState {
  relics: Partial<Record<RelicId, RelicRecord>>
  showcase: RelicId[]
}

interface FarmApiaryState {
  level: number
  lastCollectedAt: number
  honey: number
  royalJelly: number
}

interface FarmSanctuaryState {
  expedition?: FarmExpeditionState
  wishingTree?: FarmWishingTreeState
  gallery?: FarmGalleryState
  apiary?: FarmApiaryState
}

interface FarmProduction {
  cow: boolean
  cat: boolean
  fedUntil: number
  milkReadyAt: number
  milk: number
  catPettedAt: number
  workshop: number
  job: { recipeId: LegacyProductId; readyAt: number } | null
  products: Record<LegacyProductId, number> & Partial<Record<ProductId, number>>
  fish: Record<LegacyFishId, number> & Partial<Record<FishId, number>>
  fishBook: number
  casts: number
  nextFishingAt: number
  decorations: DecorationId[]
  nestLevel?: number
  penLevel?: number
  fodder?: number
  fodderUsed?: number
  fodderScale?: 144
  troughUpdatedAt?: number
  poop?: number
  poopClearedAt?: number
  mosquitoClearedAt?: number
  animals?: PastureAnimalSlot[]
  animalSeq?: number
  byproducts?: Partial<Record<ByproductId, number>>
  machines?: WorkshopMachineSlot[]
  orderGenerations?: number[]
  ordersDayKey?: number
  ordersCompletedToday?: number
  orderRefreshAt?: number
  pondLevel?: number
  pondSlots?: PondFishSlot[]
  cropBook?: number
  animalBook?: number
  recipeBook?: number
  bookRewards?: number
  checkIn?: { lastDayKey: number; streak: number }
  dailyQuests?: {
    dayKey: number
    harvested: number
    cared: number
    crafted: number
    claimedMask: number
    pastureCollected?: number
    hazardsCleared?: number
    ordersCompleted?: number
    helped?: number
    helpedBySeats?: number
  }
  mutation?: FarmMutationState
  sanctuary?: FarmSanctuaryState
}

interface FarmSocial {
  visits: number
  seenVisits: number
  lastSeenAt: number
}

interface FarmEntrySummary {
  visitors: number
  entries: ActivityEntry[]
}

interface FarmRoomState {
  schemaVersion: 1
  players: Record<Uid, PlayerFarm>
  lastAction?: {
    type: FarmAction['type']
    ownerId: Uid
    plotIndex: number
    cropId?: CropId | null
    productId?: ProductId | 'milk'
  }
}

type FarmAction =
  | { type: 'train-domain'; domain: FarmDomain; crops: Partial<Record<CropId, number>>; xp: number }
  | { type: 'claim-book-milestone'; category: 'crops' | 'animals' | 'fish' | 'recipes' }
  | { type: 'harvest-all' }
  | { type: 'plow-all' }
  | { type: 'care-all'; ownerId: Uid }
  | { type: 'buy-animal'; species: AnimalId }
  | { type: 'upgrade-enclosure'; enclosure: Enclosure }
  | { type: 'add-fodder'; quantity: number; source: 'barn' | 'coins' }
  | { type: 'collect-pasture'; animalId: string }
  | { type: 'collect-all-pasture' }
  | { type: 'harvest-animal'; animalId: string }
  | { type: 'steal-pasture'; ownerId: Uid; animalId: string }
  | { type: 'swat-mosquito'; ownerId: Uid }
  | { type: 'sweep-poop'; ownerId: Uid }
  | { type: 'help-fodder'; ownerId: Uid; source?: 'barn' | 'coins' }
  | { type: 'sell-byproduct'; byproductId: ByproductId | 'poop'; quantity?: number }
  | { type: 'start-machine'; slot: number; recipeId: WorkshopRecipeId }
  | { type: 'collect-machine'; slot: number }
  | { type: 'complete-order'; slot: number; dayKey: number; generation: number }
  | { type: 'refresh-order'; slot: number; dayKey: number; generation: number }
  | { type: 'upgrade-pond' }
  | { type: 'plant-fry'; slot?: number; quantity?: number; fishId: FishId }
  | { type: 'harvest-fish'; slot: number }
  | { type: 'harvest-fish'; fishId: FishId }
  | { type: 'steal-fish'; ownerId: Uid; slot: number }
  | { type: 'check-in' }
  | { type: 'claim-daily-quest'; questId: 'harvest' | 'pasture' | 'workshop' }
  | { type: 'join' }
  | { type: 'enter-farm' }
  | { type: 'leave-farm'; leftAt: number; seenVisits: number }
  | { type: 'visit-farm'; ownerId: Uid }
  | { type: 'adopt-animal'; animal: 'cow' | 'cat' }
  | { type: 'feed-cow' }
  | { type: 'collect-milk' }
  | { type: 'pet-cat' }
  | { type: 'upgrade-workshop' }
  | { type: 'start-processing'; recipeId: LegacyProductId }
  | { type: 'collect-product' }
  | { type: 'sell-product'; productId: ProductId | 'milk'; quantity?: number }
  | { type: 'fish' }
  | { type: 'sell-fish'; fishId: FishId; quantity?: number }
  | { type: 'buy-decoration'; decorationId: DecorationId }
  | { type: 'buy-seed'; cropId: CropId; quantity: number }
  | { type: 'buy-item'; itemId: ShopItemId; quantity: number; currency?: CurrencyKind }
  | { type: 'adopt-dog'; breed: ActiveDogBreed; currency?: CurrencyKind }
  | { type: 'switch-dog'; breed: ActiveDogBreed }
  | { type: 'feed-dog'; currency?: CurrencyKind }
  | { type: 'plant'; plotIndex: number; cropId: CropId; autoBuy?: boolean }
  | { type: 'harvest'; plotIndex: number }
  | { type: 'plow'; plotIndex: number }
  | { type: 'expand-plot'; plotIndex: number; currency?: CurrencyKind }
  | { type: 'upgrade-soil'; plotIndex: number; currency?: CurrencyKind }
  | { type: 'fertilize'; plotIndex: number; kind: FertilizerKind }
  | { type: 'water'; ownerId: Uid; plotIndex: number }
  | { type: 'weed'; ownerId: Uid; plotIndex: number }
  | { type: 'spray'; ownerId: Uid; plotIndex: number }
  | { type: 'sabotage-weed'; ownerId: Uid; plotIndex: number }
  | { type: 'sabotage-pest'; ownerId: Uid; plotIndex: number }
  | { type: 'steal'; ownerId: Uid; plotIndex: number }
  | { type: 'sell-crop'; cropId: CropId; quantity?: number }
  | { type: 'sell-all' }
  | { type: 'bank-deposit'; amount: number }
  | { type: 'bank-withdraw'; amount: number }
  | { type: 'bank-claim-interest' }
  | { type: 'bank-buy-seed'; cropId: CropId; quantity: number }
  | { type: 'bank-sell-seed'; cropId: CropId; quantity: number }
  | { type: 'bank-transfer'; ownerId: Uid; asset: BankAsset }
  | { type: 'bank-create-offer'; give: BankAsset; want: BankAsset }
  | { type: 'bank-cancel-offer'; offerId: string }
  | { type: 'bank-accept-offer'; ownerId: Uid; offerId: string }
  | { type: 'apply-catalyst'; plotIndex: number }
  | { type: 'pet-friend-animal'; ownerId: Uid; animalId: string }
  | { type: 'use-giant-charm'; animalId: string }
  | { type: 'buy-rat-offer'; offerId: RatShopOfferId }
  | {
      type: 'start-expedition'
      zoneId: ExpeditionZoneId
      companion: ExpeditionCompanionId
      satchelId: ExpeditionSatchelId
      cropId?: CropId
      productId?: ProductId
    }
  | { type: 'claim-expedition' }
  | { type: 'set-wish'; wishId: WishItemId }
  | { type: 'bless-wishing-tree'; ownerId: Uid }
  | { type: 'claim-wish' }
  | { type: 'set-relic-showcase'; slot: number; relicId: RelicId | null }
  | { type: 'upgrade-apiary' }
  | { type: 'collect-apiary' }
  | { type: 'sell-apiary-goods'; item: ApiaryGoodId; quantity?: number }
  | { type: 'use-royal-jelly' }

interface FarmActionFeedback {
  message: string
  tone: FarmTone
  harvests?: readonly { plotIndex: number; cropId: CropId; quantity: number }[]
  pastureRewards?: readonly { animalId: string; product: ByproductId | 'coin'; quantity: number }[]
  floatingText?: string
  plotIndex?: number
  bittenByDog?: boolean
  silent?: boolean
  entrySummary?: FarmEntrySummary
  mutation?: CropMutationId
  pinecones?: number
  giantTriggered?: boolean
  relicId?: RelicId
}

export type {
  FarmProgress,
  FarmDomain,
  TrainingState,
  AnimalId,
  ByproductId,
  Enclosure,
  PastureAnimalSlot,
  WorkshopMachineSlot,
  WorkshopRecipeId,
  PondFishSlot,
  HotOrder,
  OrderIngredient,
  LegacyProductId,
  LegacyFishId,
  LegacyDecorationId,
  LegacyDogBreed,
  ActivityEntry,
  ActivityKind,
  ActiveDogBreed,
  CropId,
  CropSpec,
  CurrencyKind,
  DailyHelpTracker,
  DogBreed,
  EffectivePlotConditions,
  FarmAction,
  FarmActionFeedback,
  FarmRoomState,
  FarmTone,
  FarmTool,
  FertilizerKind,
  GrowthStage,
  GuardDogState,
  LandExpansionSpec,
  PlayerFarm,
  PlayerItems,
  PlotState,
  ShopItemId,
  ShopItemSpec,
  SoilTier,
  SoilTierSpec,
  T3TimeTracker,
  FarmProduction,
  FarmSocial,
  FarmEntrySummary,
  ProductId,
  FishId,
  DecorationId,
  BankAsset,
  BankTradeOffer,
  FarmBankState,
  WeatherId,
  CropMutationId,
  RatShopOfferId,
  GiantRecord,
  FarmMutationState,
  ExpeditionZoneId,
  ExpeditionSatchelId,
  ExpeditionCompanionId,
  ExpeditionBonusItemId,
  WishItemId,
  RelicRarity,
  RelicId,
  ApiaryGoodId,
  ActiveExpedition,
  ExpeditionPostcard,
  FarmExpeditionState,
  FarmWishingTreeState,
  RelicRecord,
  FarmGalleryState,
  FarmApiaryState,
  FarmSanctuaryState,
}
