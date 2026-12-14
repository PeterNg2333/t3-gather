import { CROP_IDS } from '../model/crops.catalog.ts'
import type { FarmDomain, PlayerFarm } from '../model/types.ts'
import type { trainingOffer } from '../model/progression-training.helper.ts'
import { getProgress } from '../model/progression.helper.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { useFarmLocale } from './locale.context.ts'

type Offer = ReturnType<typeof trainingOffer>

const exceedsStock = (offer: Offer, farm: PlayerFarm): boolean =>
  CROP_IDS.some((id) => (offer.used[id] ?? 0) > (farm.barn[id] ?? 0))

const useTrainingReason = (
  overlay: FarmOverlayModel,
  domain: FarmDomain,
  preview: Offer,
  review: Offer | null,
  available: number,
): string => {
  const { t } = useFarmLocale()
  const farm = overlay.viewedFarm
  const offer = review ?? preview
  const progress = getProgress(farm, domain)
  const stale =
    review !== null &&
    (review.xp !== preview.xp || review.credit !== preview.credit || review.level !== preview.level)
  if (!overlay.own) return t('ownFarmOnly')
  if (overlay.snapshot.busy || !farm) return t('actionBusy')
  if (preview.capped) return t('raiseFarmForDomain', { n: progress.level + 1, name: t(domain) })
  if (!farm.coins && !offer.earnedLevel) return t('notEnoughCoins')
  if (stale || exceedsStock(offer, farm)) return t('trainingSelect')
  if (!offer.xp && !offer.earnedLevel) {
    return t(available ? 'trainingSelect' : 'trainingEmpty')
  }
  return ''
}

const trainingLocked = (overlay: FarmOverlayModel, offer: Offer): boolean =>
  !overlay.own || overlay.snapshot.busy || offer.capped || !overlay.viewedFarm?.coins

export { trainingLocked, useTrainingReason }
