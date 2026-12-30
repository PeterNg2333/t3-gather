import { hashString, utcDayKey } from './growth.helper.ts'
import { pickRareSeedReward } from './mutation.helper.ts'
import {
  APIARY_LEVELS,
  COMPANION_POWER,
  DOG_COMPANION_IDS,
  EXPEDITION_BONUS_ITEM_IDS,
  EXPEDITION_SATCHEL_CATALOG,
  EXPEDITION_ZONE_CATALOG,
  FLOWER_CROP_IDS,
  RELIC_CATALOG,
  RELIC_IDS,
  RELIC_MAX_DUPLICATE_PINECONES,
  RELIC_RARITY_IDS,
  RELIC_RARITY_WEIGHTS,
  RELIC_STAR_THRESHOLDS,
  SANCTUARY_LIMITS,
  WISH_ITEM_CATALOG,
  type ApiaryLevelSpec,
} from './sanctuary.catalog.ts'
import { hasSeat } from './seat.helper.ts'
import type {
  ActiveExpedition,
  CropId,
  ExpeditionBonusItemId,
  ExpeditionCompanionId,
  FarmApiaryState,
  FarmExpeditionState,
  FarmGalleryState,
  FarmProduction,
  FarmSanctuaryState,
  FarmWishingTreeState,
  PlayerFarm,
  RelicId,
  RelicRarity,
  SoilTier,
  WishItemId,
} from './types.ts'

interface ReadySanctuary {
  expedition: FarmExpeditionState
  wishingTree: FarmWishingTreeState
  gallery: FarmGalleryState
  apiary: FarmApiaryState
}

interface ExpeditionLootResult {
  coins: number
  pinecones: number
  xp: number
  relicId?: RelicId
  seedId?: CropId
  bonusItem?: ExpeditionBonusItemId
}

interface CrystalResonanceSummary {
  score: number
  maxScore: number
  collectedCount: number
  totalCount: number
  showcaseCount: number
  xpBonus: number
  yieldBonus: number
  mutationBonus: number
}

interface ApiaryStatusSummary {
  level: number
  maxLevel: number
  honey: number
  royalJelly: number
  activeFlowers: number
  cycleMs: number
  readyAt: number
  remainingMs: number
  ready: boolean
  nextLevelSpec: ApiaryLevelSpec | null
  expectedHoney: number
  royalJellyChance: number
  speedBoostPercent: number
}

const FLOWER_CROP_SET: ReadonlySet<CropId> = new Set(FLOWER_CROP_IDS)

const createEmptyExpeditionState = (): FarmExpeditionState => ({
  active: null,
  completedCount: 0,
  postcards: [],
})

const createEmptyWishingTreeState = (): FarmWishingTreeState => ({
  dayKey: 0,
  wishId: null,
  wishSetAt: 0,
  blessCount: 0,
  blessedBySeats: 0,
  claimed: false,
  dailyBlessGivenDayKey: 0,
  dailyBlessGivenCount: 0,
})

const createEmptyGalleryState = (): FarmGalleryState => ({
  relics: {},
  showcase: [],
})

const createEmptyApiaryState = (): FarmApiaryState => ({
  level: 0,
  lastCollectedAt: 0,
  honey: 0,
  royalJelly: 0,
})

const readSanctuaryState = (farm: PlayerFarm | undefined): ReadySanctuary => {
  const raw = farm?.production?.sanctuary
  return {
    expedition: raw?.expedition ?? createEmptyExpeditionState(),
    wishingTree: raw?.wishingTree ?? createEmptyWishingTreeState(),
    gallery: raw?.gallery ?? createEmptyGalleryState(),
    apiary: raw?.apiary ?? createEmptyApiaryState(),
  }
}

const sanctuaryStateFor = (stock: FarmProduction): ReadySanctuary => {
  const current: FarmSanctuaryState = (stock.sanctuary ??= {})
  current.expedition ??= createEmptyExpeditionState()
  current.wishingTree ??= createEmptyWishingTreeState()
  current.gallery ??= createEmptyGalleryState()
  current.apiary ??= createEmptyApiaryState()
  return current as ReadySanctuary
}

const unlockedCompanions = (farm: PlayerFarm | undefined): ExpeditionCompanionId[] => {
  const unlocked: ExpeditionCompanionId[] = ['starter-pup']
  if (!farm) return unlocked
  if (farm.production?.cat) unlocked.push('pasture-cat')
  const ownedDogs = new Set(farm.dog.ownedBreeds ?? [])
  if (farm.dog.breed !== 'none') ownedDogs.add(farm.dog.breed)
  for (const breed of DOG_COMPANION_IDS) {
    if (ownedDogs.has(breed)) unlocked.push(breed)
  }
  return unlocked
}

const expeditionStatus = (expedition: FarmExpeditionState, now: number) => {
  const active = expedition.active
  if (!active) return { active: null, ready: false, remainingMs: 0 }
  const remainingMs = Math.max(0, active.returnsAt - now)
  return { active, ready: remainingMs === 0, remainingMs }
}

const pickRelicRarity = (seed: string, rarityBoost: number): RelicRarity => {
  const boost = Math.max(0, Math.round(rarityBoost))
  const weights = RELIC_RARITY_IDS.map((rarity) => {
    const base = RELIC_RARITY_WEIGHTS[rarity]
    if (rarity === 'treasure') return base + boost
    if (rarity === 'masterwork') return base + Math.ceil(boost / 2)
    return base
  })
  const total = weights.reduce((sum, value) => sum + value, 0)
  let cursor = hashString(`relic-rarity:${seed}`) % total
  for (let index = 0; index < RELIC_RARITY_IDS.length; index += 1) {
    if (cursor < weights[index]) return RELIC_RARITY_IDS[index]
    cursor -= weights[index]
  }
  return 'common'
}

const rollRelicDrop = (chance: number, seed: string, rarityBoost = 0): RelicId | null => {
  const clamped = Math.max(0, Math.min(1, chance))
  if (clamped <= 0) return null
  const hit = hashString(`relic-hit:${seed}`) % 10_000
  if (hit >= Math.round(clamped * 10_000)) return null
  const rarity = pickRelicRarity(seed, rarityBoost)
  const pool = RELIC_IDS.filter((id) => RELIC_CATALOG[id].rarity === rarity)
  return pool[hashString(`relic-pick:${seed}`) % pool.length] ?? 'dewdrop-pebble'
}

const relicStarsForDuplicates = (duplicates: number): number => {
  let stars = 1
  for (let index = 1; index < RELIC_STAR_THRESHOLDS.length; index += 1) {
    if (duplicates >= RELIC_STAR_THRESHOLDS[index]) stars = index + 1
  }
  return Math.min(SANCTUARY_LIMITS.maxRelicStars, stars)
}

const grantRelicToGallery = (
  gallery: FarmGalleryState,
  relicId: RelicId,
  now: number,
): { isNew: boolean; upgraded: boolean; stars: number; maxedPinecones: number } => {
  const existing = gallery.relics[relicId]
  if (!existing) {
    gallery.relics[relicId] = { stars: 1, duplicates: 0, foundAt: now }
    return { isNew: true, upgraded: false, stars: 1, maxedPinecones: 0 }
  }
  const previousStars = existing.stars
  existing.duplicates = Math.min(SANCTUARY_LIMITS.maxRelicDuplicates, existing.duplicates + 1)
  existing.stars = Math.max(previousStars, relicStarsForDuplicates(existing.duplicates))
  const maxedPinecones =
    previousStars >= SANCTUARY_LIMITS.maxRelicStars
      ? RELIC_MAX_DUPLICATE_PINECONES[RELIC_CATALOG[relicId].rarity]
      : 0
  return {
    isNew: false,
    upgraded: existing.stars > previousStars,
    stars: existing.stars,
    maxedPinecones,
  }
}

const resolveExpeditionLoot = (
  farm: PlayerFarm,
  active: ActiveExpedition,
  completedCount: number,
): ExpeditionLootResult => {
  const zone = EXPEDITION_ZONE_CATALOG[active.zoneId]
  const satchel = EXPEDITION_SATCHEL_CATALOG[active.satchelId]
  const power = COMPANION_POWER[active.companion]
  const seed = `${farm.uid}:${active.zoneId}:${active.companion}:${active.satchelId}:${active.startedAt}:${active.returnsAt}:${completedCount}`
  const variance = 0.9 + (hashString(`exp-var:${seed}`) % 21) / 100
  const scale = satchel.lootMultiplier * power * variance
  const coins = Math.max(20, Math.round(zone.baseCoins * scale))
  const pinecones = Math.max(1, Math.round(zone.basePinecones * satchel.lootMultiplier * power))
  const xp = Math.max(
    10,
    Math.round(SANCTUARY_LIMITS.expeditionXpBase * power * satchel.lootMultiplier),
  )
  const relicChance = Math.min(1, zone.relicChance + satchel.relicBonusChance + (power - 1) * 0.12)
  const rarityBoost = Math.round((power - 1) * 14 + satchel.relicBonusChance * 30)
  const relicId = rollRelicDrop(relicChance, `exp:${seed}`, rarityBoost) ?? undefined
  const bonusHit =
    hashString(`exp-bonus:${seed}`) % 10_000 < Math.round(zone.bonusItemChance * 10_000)
  const bonusItem = bonusHit
    ? EXPEDITION_BONUS_ITEM_IDS[hashString(`exp-item:${seed}`) % EXPEDITION_BONUS_ITEM_IDS.length]
    : undefined
  const seedHit = zone.guaranteedSeed || hashString(`exp-seed:${seed}`) % 100 < 35
  const seedId = seedHit ? pickRareSeedReward(farm, `exp:${seed}`) : undefined
  return { coins, pinecones, xp, relicId, seedId, bonusItem }
}

const effectiveWishingTree = (tree: FarmWishingTreeState, now: number): FarmWishingTreeState => {
  const today = utcDayKey(now)
  const sameWishDay = tree.dayKey === today
  const sameGivenDay = tree.dailyBlessGivenDayKey === today
  return {
    dayKey: today,
    wishId: sameWishDay ? tree.wishId : null,
    wishSetAt: sameWishDay ? tree.wishSetAt : 0,
    blessCount: sameWishDay ? tree.blessCount : 0,
    blessedBySeats: sameWishDay ? tree.blessedBySeats : 0,
    claimed: sameWishDay ? tree.claimed : false,
    dailyBlessGivenDayKey: today,
    dailyBlessGivenCount: sameGivenDay ? tree.dailyBlessGivenCount : 0,
  }
}

const wishReadyAt = (tree: FarmWishingTreeState, now: number): number => {
  const effective = effectiveWishingTree(tree, now)
  if (!effective.wishId) return 0
  const reduction = effective.blessCount * SANCTUARY_LIMITS.wishBlessReductionMs
  return Math.max(
    effective.wishSetAt,
    effective.wishSetAt + SANCTUARY_LIMITS.wishCooldownMs - reduction,
  )
}

const wishStatus = (tree: FarmWishingTreeState, now: number) => {
  const effective = effectiveWishingTree(tree, now)
  const readyAt = wishReadyAt(tree, now)
  const remainingMs = effective.wishId ? Math.max(0, readyAt - now) : 0
  const ready = effective.wishId !== null && !effective.claimed && remainingMs === 0
  return { ...effective, readyAt, remainingMs, ready }
}

const wishRewardQuantity = (wishId: WishItemId, blessCount: number): number => {
  const spec = WISH_ITEM_CATALOG[wishId]
  const clampedBless = Math.max(0, Math.min(SANCTUARY_LIMITS.maxWishBlessings, blessCount))
  return spec.baseQuantity + Math.floor(clampedBless / spec.blessStep) * spec.bonusPerThreshold
}

const canBlessWishingTree = (
  ownerFarm: PlayerFarm | undefined,
  visitorFarm: PlayerFarm | undefined,
  now: number,
): boolean => {
  if (!ownerFarm || !visitorFarm || ownerFarm.uid === visitorFarm.uid) return false
  const ownerTree = wishStatus(readSanctuaryState(ownerFarm).wishingTree, now)
  if (!ownerTree.wishId || ownerTree.claimed) return false
  if (ownerTree.blessCount >= SANCTUARY_LIMITS.maxWishBlessings) return false
  if (hasSeat(ownerTree.blessedBySeats, visitorFarm.seat)) return false
  const visitorTree = effectiveWishingTree(readSanctuaryState(visitorFarm).wishingTree, now)
  return visitorTree.dailyBlessGivenCount < SANCTUARY_LIMITS.maxDailyWishBlessGiven
}

const soilRelicDropChance = (soil: SoilTier): number => {
  if (soil === 'sapphire') return SANCTUARY_LIMITS.sapphireRelicChance
  if (soil === 'amethyst') return SANCTUARY_LIMITS.amethystRelicChance
  return 0
}

const crystalResonance = (farm: PlayerFarm | undefined): CrystalResonanceSummary => {
  const gallery = readSanctuaryState(farm).gallery
  const showcaseSet = new Set(gallery.showcase)
  let score = 0
  let collectedCount = 0
  for (const id of RELIC_IDS) {
    const record = gallery.relics[id]
    if (!record) continue
    collectedCount += 1
    const base = RELIC_CATALOG[id].basePoints * record.stars
    score += showcaseSet.has(id) ? base * 2 : base
  }
  const ratio = Math.min(1, score / SANCTUARY_LIMITS.resonanceScoreForMax)
  return {
    score,
    maxScore: SANCTUARY_LIMITS.resonanceScoreForMax,
    collectedCount,
    totalCount: RELIC_IDS.length,
    showcaseCount: gallery.showcase.length,
    xpBonus: Number((ratio * SANCTUARY_LIMITS.resonanceXpCap).toFixed(4)),
    yieldBonus: Number((ratio * SANCTUARY_LIMITS.resonanceYieldCap).toFixed(4)),
    mutationBonus: Number((ratio * SANCTUARY_LIMITS.resonanceMutationCap).toFixed(4)),
  }
}

const activeFlowerPlotCount = (farm: PlayerFarm | undefined): number => {
  if (!farm) return 0
  return farm.plots.filter(
    (plot) =>
      plot.unlocked && !plot.withered && plot.cropId !== null && FLOWER_CROP_SET.has(plot.cropId),
  ).length
}

const apiarySpec = (level: number): ApiaryLevelSpec | null =>
  level >= 1 && level <= APIARY_LEVELS.length ? APIARY_LEVELS[level - 1] : null

const apiaryStatus = (farm: PlayerFarm | undefined, now: number): ApiaryStatusSummary => {
  const apiary = readSanctuaryState(farm).apiary
  const activeFlowers = activeFlowerPlotCount(farm)
  const spec = apiarySpec(apiary.level)
  const nextLevelSpec = apiarySpec(apiary.level + 1)
  if (!spec) {
    return {
      level: 0,
      maxLevel: SANCTUARY_LIMITS.maxApiaryLevel,
      honey: apiary.honey,
      royalJelly: apiary.royalJelly,
      activeFlowers,
      cycleMs: 0,
      readyAt: 0,
      remainingMs: 0,
      ready: false,
      nextLevelSpec,
      expectedHoney: 0,
      royalJellyChance: 0,
      speedBoostPercent: 0,
    }
  }
  const speedBoost = Math.min(
    SANCTUARY_LIMITS.apiaryMaxFlowerSpeedBoost,
    activeFlowers * SANCTUARY_LIMITS.apiaryFlowerSpeedStep,
  )
  const cycleMs = Math.max(60_000, Math.round(spec.cycleMs * (1 - speedBoost)))
  const readyAt = apiary.lastCollectedAt + cycleMs
  const remainingMs = Math.max(0, readyAt - now)
  const bonusHoney = Math.min(
    SANCTUARY_LIMITS.apiaryMaxBonusHoney,
    Math.floor(activeFlowers / SANCTUARY_LIMITS.apiaryFlowersPerBonusHoney),
  )
  const jellyBoost = Math.min(
    SANCTUARY_LIMITS.apiaryMaxFlowerJellyBoost,
    activeFlowers * SANCTUARY_LIMITS.apiaryFlowerJellyStep,
  )
  return {
    level: apiary.level,
    maxLevel: SANCTUARY_LIMITS.maxApiaryLevel,
    honey: apiary.honey,
    royalJelly: apiary.royalJelly,
    activeFlowers,
    cycleMs,
    readyAt,
    remainingMs,
    ready: remainingMs === 0,
    nextLevelSpec,
    expectedHoney: spec.baseHoney + bonusHoney,
    royalJellyChance: Math.min(
      SANCTUARY_LIMITS.apiaryMaxJellyChance,
      spec.royalJellyChance + jellyBoost,
    ),
    speedBoostPercent: Math.round(speedBoost * 100),
  }
}

export {
  activeFlowerPlotCount,
  apiarySpec,
  apiaryStatus,
  canBlessWishingTree,
  createEmptyApiaryState,
  createEmptyExpeditionState,
  createEmptyGalleryState,
  createEmptyWishingTreeState,
  crystalResonance,
  effectiveWishingTree,
  expeditionStatus,
  grantRelicToGallery,
  readSanctuaryState,
  relicStarsForDuplicates,
  resolveExpeditionLoot,
  rollRelicDrop,
  sanctuaryStateFor,
  soilRelicDropChance,
  unlockedCompanions,
  wishReadyAt,
  wishRewardQuantity,
  wishStatus,
}
export type { ApiaryStatusSummary, CrystalResonanceSummary, ExpeditionLootResult, ReadySanctuary }
