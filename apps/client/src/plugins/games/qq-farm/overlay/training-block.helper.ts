import { CROP_IDS } from '../model/crops.catalog.ts'
import type { FarmDomain, PlayerFarm } from '../model/types.ts'
import type { trainingOffer } from '../model/progression-training.helper.ts'
import { getProgress } from '../model/progression.helper.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { useFarmLocale } from './locale.context.ts'
type Offer = ReturnType<typeof trainingOffer>
const useTrainingReason = (
  overlay: FarmOverlayModel,
  domain: FarmDomain,
  preview: Offer,
  review: Offer | null,
  available: number,
) => {
  const { t } = useFarmLocale()
  const farm = overlay.viewedFarm
  const offer = review ?? preview
  const progress = getProgress(farm, domain)
  const stale =
    review &&
    (review.xp !== preview.xp || review.credit !== preview.credit || review.level !== preview.level)
  return !overlay.own
    ? t('ownFarmOnly')
    : overlay.snapshot.busy || !farm
      ? t('actionBusy')
      : preview.capped
        ? t('raiseFarmForDomain', { n: progress.level + 1, name: t(domain) })
        : !farm.coins && !offer.earnedLevel
          ? t('notEnoughCoins')
          : stale || exceedsStock(offer, farm)
            ? t('trainingSelect')
            : !offer.xp && !offer.earnedLevel
              ? t(available ? 'trainingSelect' : 'trainingEmpty')
              : ''
}
const exceedsStock = (offer: Offer, farm: PlayerFarm) =>
  CROP_IDS.some((id) => (offer.used[id] ?? 0) > (farm.barn[id] ?? 0))

const trainingLocked = (overlay: FarmOverlayModel, offer: Offer) =>
  !overlay.own || overlay.snapshot.busy || offer.capped || !overlay.viewedFarm?.coins
export { trainingLocked, useTrainingReason }
