import { FARM_TUNING, scaleLevel, scaleTime } from './constants.ts'
import type { CropId, CropSpec } from './types.ts'

const HOUR = 3600

const CROP_IDS: readonly CropId[] = [
  'radish',
  'carrot',
  'corn',
  'strawberry',
  'sunflower',
  'watermelon',
  'pumpkin',
  'rose',
]

const CLASSIC_CROP_SPECS: Readonly<Record<CropId, CropSpec>> = {
  radish: {
    id: 'radish',
    name: 'White Radish',
    unlockLevel: 1,
    minSoil: 'ordinary',
    seasons: 1,
    growthSeconds: 10 * HOUR,
    reMatureSeconds: 0,
    seedCost: 125,
    baseYield: 15,
    sellPrice: 17,
    harvestXp: 15,
    description: 'Classic fast starter crop with dependable coin turnover.',
  },
  carrot: {
    id: 'carrot',
    name: 'Carrot',
    unlockLevel: 1,
    minSoil: 'ordinary',
    seasons: 1,
    growthSeconds: 13 * HOUR,
    reMatureSeconds: 0,
    seedCost: 163,
    baseYield: 18,
    sellPrice: 21,
    harvestXp: 18,
    description: 'Crisp orange roots beloved by every farm neighbor.',
  },
  corn: {
    id: 'corn',
    name: 'Sweet Corn',
    unlockLevel: 3,
    minSoil: 'ordinary',
    seasons: 1,
    growthSeconds: 14 * HOUR,
    reMatureSeconds: 0,
    seedCost: 175,
    baseYield: 19,
    sellPrice: 23,
    harvestXp: 19,
    description: 'Golden stalks delivering steady XP and coin value.',
  },
  strawberry: {
    id: 'strawberry',
    name: 'Strawberry',
    unlockLevel: 10,
    minSoil: 'ordinary',
    seasons: 2,
    growthSeconds: 24 * HOUR,
    reMatureSeconds: 11 * HOUR,
    seedCost: 605,
    baseYield: 12,
    sellPrice: 27,
    harvestXp: 20,
    description: 'Classic 2-season berry bush that regrows automatically after Season 1.',
  },
  sunflower: {
    id: 'sunflower',
    name: 'Sunflower',
    unlockLevel: 12,
    minSoil: 'ordinary',
    seasons: 1,
    growthSeconds: 16 * HOUR,
    reMatureSeconds: 0,
    seedCost: 240,
    baseYield: 20,
    sellPrice: 26,
    harvestXp: 22,
    description: 'Bright sunny blooms with brisk maturity and strong returns.',
  },
  watermelon: {
    id: 'watermelon',
    name: 'Watermelon',
    unlockLevel: 12,
    minSoil: 'red',
    seasons: 2,
    growthSeconds: 28 * HOUR,
    reMatureSeconds: 13 * HOUR,
    seedCost: 708,
    baseYield: 14,
    sellPrice: 29,
    harvestXp: 23,
    description: '2-season striped summer melons thriving in fertile Red Soil.',
  },
  pumpkin: {
    id: 'pumpkin',
    name: 'Golden Pumpkin',
    unlockLevel: 16,
    minSoil: 'red',
    seasons: 1,
    growthSeconds: 22 * HOUR,
    reMatureSeconds: 0,
    seedCost: 325,
    baseYield: 25,
    sellPrice: 30,
    harvestXp: 27,
    description: 'Heavy high-yield harvest grown on upgraded Red Soil.',
  },
  rose: {
    id: 'rose',
    name: 'Golden Rose',
    unlockLevel: 20,
    minSoil: 'black',
    seasons: 1,
    growthSeconds: 27 * HOUR,
    reMatureSeconds: 0,
    seedCost: 480,
    baseYield: 23,
    sellPrice: 36,
    harvestXp: 32,
    description: 'Prestigious high-value blooms cultivated in rich Black Soil.',
  },
}

const buildCropCatalog = (
  ratio: number = FARM_TUNING.difficultyRatio,
): Readonly<Record<CropId, CropSpec>> =>
  Object.fromEntries(
    CROP_IDS.map((cropId) => {
      const base = CLASSIC_CROP_SPECS[cropId]
      return [
        cropId,
        {
          ...base,
          unlockLevel: scaleLevel(base.unlockLevel, ratio),
          growthSeconds: scaleTime(base.growthSeconds, ratio),
          reMatureSeconds: scaleTime(base.reMatureSeconds, ratio),
        },
      ]
    }),
  ) as Readonly<Record<CropId, CropSpec>>

const CROP_CATALOG = buildCropCatalog(FARM_TUNING.difficultyRatio)

export { CLASSIC_CROP_SPECS, CROP_CATALOG, CROP_IDS, buildCropCatalog }
