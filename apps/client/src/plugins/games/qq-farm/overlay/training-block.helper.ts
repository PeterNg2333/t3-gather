import type { FarmTextKey } from '@/plugins/games/qq-farm/model/locale.helper.ts'
import type { trainingOffer } from '@/plugins/games/qq-farm/model/progression-training.helper.ts'
import type { PlayerFarm } from '@/plugins/games/qq-farm/model/types.ts'

interface TrainingBlockInput {
  own: boolean
  busy: boolean
  farm: PlayerFarm | null | undefined
  offer: ReturnType<typeof trainingOffer>
  payWithCrop: boolean
  held: number
  need: number
  now: number
}

const trainingBlock = ({
  own,
  busy,
  farm,
  offer,
  payWithCrop,
  held,
  need,
  now,
}: TrainingBlockInput): FarmTextKey | null => {
  if (!own) return 'ownFarmOnly'
  if (busy || !farm) return 'actionBusy'
  if (offer.capped) return 'raiseFarmForDomain'
  if (offer.remaining === 0) return 'trainingDone'
  if (now < offer.nextAt) return 'trainingNext'
  if (held >= need) return null
  return payWithCrop ? 'trainingCropShort' : 'notEnoughCoins'
}

export { trainingBlock }
