import type { AssetManifest } from '@/kernel/sdk.ts'
import basketUrl from './assets/basket.webp?url'
import carrotGrowingUrl from './assets/carrot-growing.webp?url'
import carrotMatureUrl from './assets/carrot-mature.webp?url'
import carrotSeedlingUrl from './assets/carrot-seedling.webp?url'
import coinUrl from './assets/coin.webp?url'
import cornGrowingUrl from './assets/corn-growing.webp?url'
import cornMatureUrl from './assets/corn-mature.webp?url'
import cornSeedlingUrl from './assets/corn-seedling.webp?url'
import cropSeedUrl from './assets/crop-seed.webp?url'
import cropWitheredUrl from './assets/crop-withered.webp?url'
import dogAwakeUrl from './assets/dog-awake.webp?url'
import dogKennelUrl from './assets/dog-kennel.webp?url'
import dogSleepingUrl from './assets/dog-sleeping.webp?url'
import dogSpottedAwakeUrl from './assets/dog-spotted-awake.webp?url'
import dogSpottedSleepingUrl from './assets/dog-spotted-sleeping.webp?url'
import backgroundUrl from './assets/farm-background.webp?url'
import iconDogFoodUrl from './assets/icon-dog-food.webp?url'
import iconFertilizerFastUrl from './assets/icon-fertilizer-fast.webp?url'
import iconFertilizerInstantUrl from './assets/icon-fertilizer-instant.webp?url'
import iconFertilizerUrl from './assets/icon-fertilizer.webp?url'
import iconShopUrl from './assets/icon-shop.webp?url'
import iconShovelUrl from './assets/icon-shovel.webp?url'
import iconSprayUrl from './assets/icon-spray.webp?url'
import iconStealUrl from './assets/icon-steal.webp?url'
import iconT3ClockUrl from './assets/icon-t3-clock.webp?url'
import iconUpgradeUrl from './assets/icon-upgrade.webp?url'
import iconVoucherUrl from './assets/icon-voucher.webp?url'
import iconWaterUrl from './assets/icon-water.webp?url'
import iconWeedUrl from './assets/icon-weed.webp?url'
import pumpkinGrowingUrl from './assets/pumpkin-growing.webp?url'
import pumpkinMatureUrl from './assets/pumpkin-mature.webp?url'
import pumpkinSeedlingUrl from './assets/pumpkin-seedling.webp?url'
import radishGrowingUrl from './assets/radish-growing.webp?url'
import radishMatureUrl from './assets/radish-mature.webp?url'
import radishSeedlingUrl from './assets/radish-seedling.webp?url'
import roseGrowingUrl from './assets/rose-growing.webp?url'
import roseMatureUrl from './assets/rose-mature.webp?url'
import roseSeedlingUrl from './assets/rose-seedling.webp?url'
import soilBlackUrl from './assets/soil-black.webp?url'
import soilGoldUrl from './assets/soil-gold.webp?url'
import soilLockedUrl from './assets/soil-locked.webp?url'
import soilOrdinaryUrl from './assets/soil-ordinary.webp?url'
import soilRedUrl from './assets/soil-red.webp?url'
import stateDryUrl from './assets/state-dry.webp?url'
import stateFertilizerUrl from './assets/state-fertilizer.webp?url'
import statePestsUrl from './assets/state-pests.webp?url'
import stateWeedsUrl from './assets/state-weeds.webp?url'
import strawberryGrowingUrl from './assets/strawberry-growing.webp?url'
import strawberryMatureUrl from './assets/strawberry-mature.webp?url'
import strawberrySeedlingUrl from './assets/strawberry-seedling.webp?url'
import sunflowerGrowingUrl from './assets/sunflower-growing.webp?url'
import sunflowerMatureUrl from './assets/sunflower-mature.webp?url'
import sunflowerSeedlingUrl from './assets/sunflower-seedling.webp?url'
import watermelonGrowingUrl from './assets/watermelon-growing.webp?url'
import watermelonMatureUrl from './assets/watermelon-mature.webp?url'
import watermelonSeedlingUrl from './assets/watermelon-seedling.webp?url'
import type { CropId, GrowthStage, SoilTier } from './types.ts'

const FARM_ASSET_URLS = {
  background: backgroundUrl,
  'soil-ordinary': soilOrdinaryUrl,
  'soil-red': soilRedUrl,
  'soil-black': soilBlackUrl,
  'soil-gold': soilGoldUrl,
  'soil-locked': soilLockedUrl,
  'crop-seed': cropSeedUrl,
  'crop-withered': cropWitheredUrl,
  'state-dry': stateDryUrl,
  'state-weeds': stateWeedsUrl,
  'state-pests': statePestsUrl,
  'state-fertilizer': stateFertilizerUrl,
  'dog-kennel': dogKennelUrl,
  'dog-awake': dogAwakeUrl,
  'dog-sleeping': dogSleepingUrl,
  'dog-spotted-awake': dogSpottedAwakeUrl,
  'dog-spotted-sleeping': dogSpottedSleepingUrl,
  coin: coinUrl,
  basket: basketUrl,
  'icon-voucher': iconVoucherUrl,
  'icon-t3-clock': iconT3ClockUrl,
  'icon-water': iconWaterUrl,
  'icon-shovel': iconShovelUrl,
  'icon-weed': iconWeedUrl,
  'icon-spray': iconSprayUrl,
  'icon-fertilizer': iconFertilizerUrl,
  'icon-fertilizer-fast': iconFertilizerFastUrl,
  'icon-fertilizer-instant': iconFertilizerInstantUrl,
  'icon-steal': iconStealUrl,
  'icon-dog-food': iconDogFoodUrl,
  'icon-shop': iconShopUrl,
  'icon-upgrade': iconUpgradeUrl,
  'radish-seedling': radishSeedlingUrl,
  'radish-growing': radishGrowingUrl,
  'radish-mature': radishMatureUrl,
  'carrot-seedling': carrotSeedlingUrl,
  'carrot-growing': carrotGrowingUrl,
  'carrot-mature': carrotMatureUrl,
  'corn-seedling': cornSeedlingUrl,
  'corn-growing': cornGrowingUrl,
  'corn-mature': cornMatureUrl,
  'strawberry-seedling': strawberrySeedlingUrl,
  'strawberry-growing': strawberryGrowingUrl,
  'strawberry-mature': strawberryMatureUrl,
  'sunflower-seedling': sunflowerSeedlingUrl,
  'sunflower-growing': sunflowerGrowingUrl,
  'sunflower-mature': sunflowerMatureUrl,
  'watermelon-seedling': watermelonSeedlingUrl,
  'watermelon-growing': watermelonGrowingUrl,
  'watermelon-mature': watermelonMatureUrl,
  'pumpkin-seedling': pumpkinSeedlingUrl,
  'pumpkin-growing': pumpkinGrowingUrl,
  'pumpkin-mature': pumpkinMatureUrl,
  'rose-seedling': roseSeedlingUrl,
  'rose-growing': roseGrowingUrl,
  'rose-mature': roseMatureUrl,
} as const

type FarmAssetKey = keyof typeof FARM_ASSET_URLS

const FARM_ASSET_MANIFEST: AssetManifest = {
  assets: Object.fromEntries(
    Object.entries(FARM_ASSET_URLS).map(([key, url]) => [key, { kind: 'image', url }]),
  ),
}

const soilAssetKey = (tier: SoilTier, unlocked: boolean): FarmAssetKey =>
  unlocked ? (`soil-${tier}` as FarmAssetKey) : 'soil-locked'

const cropAssetKey = (cropId: CropId | null, stage: GrowthStage): FarmAssetKey | null => {
  if (stage === 'empty') {
    return null
  }
  if (stage === 'withered') {
    return 'crop-withered'
  }
  if (stage === 'seed') {
    return 'crop-seed'
  }
  if (!cropId) {
    return null
  }
  if (stage === 'sprout') {
    return `${cropId}-seedling` as FarmAssetKey
  }
  if (stage === 'growing') {
    return `${cropId}-growing` as FarmAssetKey
  }
  return `${cropId}-mature` as FarmAssetKey
}

const matureCropUrl = (cropId: CropId): string => FARM_ASSET_URLS[`${cropId}-mature`]

export { FARM_ASSET_MANIFEST, FARM_ASSET_URLS, cropAssetKey, matureCropUrl, soilAssetKey }
export type { FarmAssetKey }
