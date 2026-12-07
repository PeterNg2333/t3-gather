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

type SoilTier = 'ordinary' | 'red' | 'black' | 'gold'

type GrowthStage = 'empty' | 'seed' | 'sprout' | 'growing' | 'mature' | 'withered'

type FertilizerKind = 'normal' | 'fast' | 'instant'

type CurrencyKind = 'coins' | 'vouchers'

type DogBreed = 'none' | 'shiba' | 'spotted'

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
}

interface SoilTierSpec {
  tier: SoilTier
  name: string
  unlockLevel: number
  upgradeCost: number
  voucherCost: number
  yieldMultiplier: number
  growthTimeMultiplier: number
  xpMultiplier: number
  badgeColor: string
}

interface LandExpansionSpec {
  plotIndex: number
  unlockLevel: number
  cost: number
  voucherCost: number
}

interface ShopItemSpec {
  id: ShopItemId
  name: string
  coinCost: number | null
  voucherCost: number | null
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
  withered: boolean
  reducedMs: number
  normalFertUsed: boolean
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

interface T3ActivityInterval {
  activeSince: number
  observedAt: number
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

interface PlayerFarm {
  uid: Uid
  seat: number
  displayName: string
  coins: number
  vouchers: number
  xp: number
  level: number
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
}

type ProductId = 'cream' | 'jam' | 'bouquet'
type FishId = 'carp' | 'trout' | 'koi'
type DecorationId = 'windmill' | 'gazebo'

interface FarmProduction {
  cow: boolean
  cat: boolean
  fedUntil: number
  milkReadyAt: number
  milk: number
  catPettedAt: number
  workshop: number
  job: { recipeId: ProductId; readyAt: number } | null
  products: Record<ProductId, number>
  fish: Record<FishId, number>
  fishBook: number
  casts: number
  nextFishingAt: number
  decorations: DecorationId[]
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
  | { type: 'join' }
  | { type: 'enter-farm' }
  | { type: 'leave-farm'; leftAt: number; seenVisits: number }
  | { type: 'visit-farm'; ownerId: Uid }
  | { type: 'adopt-animal'; animal: 'cow' | 'cat' }
  | { type: 'feed-cow' }
  | { type: 'collect-milk' }
  | { type: 'pet-cat' }
  | { type: 'upgrade-workshop' }
  | { type: 'start-processing'; recipeId: ProductId }
  | { type: 'collect-product' }
  | { type: 'sell-product'; productId: ProductId | 'milk' }
  | { type: 'fish' }
  | { type: 'sell-fish'; fishId: FishId }
  | { type: 'buy-decoration'; decorationId: DecorationId }
  | { type: 't3-heartbeat'; intervals: readonly T3ActivityInterval[] }
  | { type: 'claim-t3-vouchers'; intervals?: readonly T3ActivityInterval[] }
  | { type: 'buy-seed'; cropId: CropId; quantity: number }
  | { type: 'buy-item'; itemId: ShopItemId; quantity: number; currency?: CurrencyKind }
  | { type: 'adopt-dog'; breed: Exclude<DogBreed, 'none'>; currency?: CurrencyKind }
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
  | { type: 'sell-crop'; cropId: CropId }
  | { type: 'sell-all' }

interface FarmActionFeedback {
  message: string
  tone: FarmTone
  floatingText?: string
  plotIndex?: number
  bittenByDog?: boolean
  silent?: boolean
  entrySummary?: FarmEntrySummary
}

export type {
  ActivityEntry,
  ActivityKind,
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
  T3ActivityInterval,
  FarmProduction,
  FarmSocial,
  FarmEntrySummary,
  ProductId,
  FishId,
  DecorationId,
}
