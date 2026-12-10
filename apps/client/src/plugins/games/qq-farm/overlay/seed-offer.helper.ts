import { CROP_CATALOG } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import type { CropId, PlayerFarm } from '@/plugins/games/qq-farm/model/types.ts'

const seedOffer = (farm: PlayerFarm | undefined, selected: CropId) => {
  const crop = CROP_CATALOG[selected]
  const level = farm?.level ?? 1
  const owned = farm?.seeds[selected] ?? 0
  const coins = farm?.coins ?? 0
  return {
    crop,
    owned,
    coins,
    locked: level < crop.unlockLevel,
    affordable: crop.source === 'shop' && coins >= crop.seedCost,
  }
}

export { seedOffer }
