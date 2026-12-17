import type { GameActivityAction } from '@/kernel/sdk.ts'
import type { FarmAction } from '../model/types.ts'

const FARM_ACTIVITIES: Partial<Record<FarmAction['type'], GameActivityAction>> = {
  plant: 'plant',
  water: 'water',
  harvest: 'harvest',
  plow: 'care',
  weed: 'care',
  spray: 'care',
  fertilize: 'care',
  'adopt-animal': 'care',
  'feed-cow': 'care',
  'collect-milk': 'harvest',
  'pet-cat': 'care',
  'adopt-dog': 'care',
  'switch-dog': 'care',
  'feed-dog': 'care',
  'start-processing': 'process',
  'collect-product': 'harvest',
  fish: 'fish',
  'buy-decoration': 'decorate',
  'visit-farm': 'visit',
  steal: 'harvest',
}

export { FARM_ACTIVITIES }
