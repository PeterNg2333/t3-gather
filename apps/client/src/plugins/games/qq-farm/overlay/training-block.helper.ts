import type { FarmTextKey } from '../model/locale.helper.ts'
import type { trainingOffer } from '../model/progression-training.helper.ts'
import type { PlayerFarm } from '../model/types.ts'

interface TrainingBlockInput {
  own: boolean
  busy: boolean
  farm: PlayerFarm | null | undefined
  offer: ReturnType<typeof trainingOffer>
  held: number
  now: number
}

const trainingBlock = ({
  own,
  busy,
  farm,
  offer,
  held,
  now,
}: TrainingBlockInput): FarmTextKey | null => {
  if (!own) return 'ownFarmOnly'
  if (busy || !farm) return 'actionBusy'
  if (offer.capped) return 'raiseFarmForDomain'
  if (offer.remaining === 0) return 'trainingDone'
  if (now < offer.nextAt) return 'trainingNext'
  if (farm.coins < offer.cost) return 'notEnoughCoins'
  if (held < offer.cropQuantity) return 'trainingCropShort'
  return null
}

export { trainingBlock }
