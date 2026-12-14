import { trainingLocked, useTrainingReason } from './training-block.helper.ts'
import { useState } from 'react'
import { matureCropUrl } from '../assets.manifest.ts'
import { CROP_CATALOG, CROP_IDS } from '../model/crops.catalog.ts'
import { cropName } from '../model/locale.helper.ts'
import { getProgress } from '../model/progression.helper.ts'
import { trainingOffer, type TrainingCrops } from '../model/progression-training.helper.ts'
import { xpForNextLevel } from '../model/growth.helper.ts'
import type { PlayerFarm, CropId, FarmDomain } from '../model/types.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { useFarmLocale } from './locale.context.ts'

type Offer = ReturnType<typeof trainingOffer>
const TrainingGrid = ({
  farm,
  available,
  review,
  offer,
  locked,
  selection,
  choose,
}: {
  farm?: PlayerFarm
  available: CropId[]
  review: boolean
  offer: Offer
  locked: boolean
  selection: TrainingCrops
  choose(next: TrainingCrops): void
}) => {
  const { locale, t } = useFarmLocale()
  return (
    <div className="farm-training-crops">
      {(review ? CROP_IDS.filter((id) => offer.used[id]) : available).map((id) => {
        const name = cropName(locale, id)
        const held = farm?.barn[id] ?? 0
        const count = offer.used[id] ?? 0
        const price = CROP_CATALOG[id].sellPrice
        const change = (n: number) =>
          choose({ ...selection, [id]: Math.max(0, Math.min(held, Math.floor(n))) })
        return (
          <div key={id} className="farm-training-crop" data-chosen={count > 0}>
            <img src={matureCropUrl(id)} alt="" />
            <div>
              <strong>
                {name} ×{held}
              </strong>
              <span>{t('trainingUnit', { n: price })}</span>
            </div>
            {review ? (
              <b>
                −{count} · {t('trainingCost', { n: count * price })}
              </b>
            ) : (
              <div className="farm-training-step">
                <button
                  type="button"
                  disabled={locked || !count}
                  aria-label={'− ' + name}
                  onClick={() => change(count - 1)}
                >
                  −
                </button>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={held}
                  value={count || ''}
                  placeholder="0"
                  aria-label={name}
                  disabled={locked}
                  onChange={(event) => change(Number(event.target.value))}
                />
                <button
                  type="button"
                  disabled={locked || count >= held || offer.xp >= offer.budget}
                  aria-label={'+ ' + name}
                  onClick={() => change(count + 1)}
                >
                  +
                </button>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
const trainingStatusKey = (earnedLevel: boolean, hasReview: boolean) => {
  if (earnedLevel) return 'trainingBanked' as const
  if (hasReview) return 'trainingReview' as const
  return 'trainingIntro' as const
}

const FarmTrainingPanel = ({
  overlay,
  domain,
}: {
  overlay: FarmOverlayModel
  domain: FarmDomain
}) => {
  const { t } = useFarmLocale()
  const farm = overlay.viewedFarm
  const [selection, select] = useState<TrainingCrops>({})
  const [review, setReview] = useState<ReturnType<typeof trainingOffer> | null>(null)
  const progress = getProgress(farm, domain)
  const available = CROP_IDS.filter((id) => (farm?.barn[id] ?? 0) > 0)
  const preview = trainingOffer(farm, domain, selection)
  const offer = review ?? preview
  const reason = useTrainingReason(overlay, domain, preview, review, available.length)
  const locked = trainingLocked(overlay, preview)
  const choose = (next: TrainingCrops) => select(trainingOffer(farm, domain, next).used)
  return (
    <section
      className="farm-training"
      aria-label={t('training')}
      data-farm-confirm={review ? true : undefined}
    >
      <div className="farm-training-progress">
        <strong>
          {t('domainLevel', { name: t(domain), level: progress.level })}
          {offer.level > progress.level && ' → ' + offer.level}
        </strong>
        <b>+{offer.xp.toLocaleString()} XP</b>
        <progress
          value={offer.remaining}
          max={xpForNextLevel(offer.level)}
          aria-label={t('domainProgress', { name: t(domain) })}
        />
        <span>
          {offer.remaining.toLocaleString()} / {xpForNextLevel(offer.level).toLocaleString()} XP
        </span>
        <span>{t('trainingCoinsOption', { n: (farm?.coins ?? 0).toLocaleString() })}</span>
      </div>
      <p>{t(trainingStatusKey(Boolean(offer.earnedLevel), Boolean(review)))}</p>
      {Boolean(farm?.trainingCredit) && (
        <span>{t('trainingSaved', { n: farm?.trainingCredit ?? 0 })}</span>
      )}
      {!review && available.length > 0 && (
        <div className="farm-training-actions">
          <button type="button" disabled={locked} onClick={() => choose(farm?.barn ?? {})}>
            {t('trainingFill')}
          </button>
          <button type="button" onClick={() => select({})}>
            {t('trainingReset')}
          </button>
        </div>
      )}
      <TrainingGrid
        farm={farm}
        available={available}
        review={!!review}
        offer={offer}
        locked={locked}
        selection={selection}
        choose={choose}
      />
      <div className="farm-training-total">
        {offer.credit > 0 && <span>{t('trainingCredit', { n: offer.credit })}</span>}
        {reason && <span role="status">{reason}</span>}
        <div>
          <strong>
            {offer.xp > 0 ? '−' : ''}
            {t('trainingCost', { n: offer.xp.toLocaleString() })}
          </strong>
          {review && (
            <button
              type="button"
              data-farm-confirm-cancel
              className="farm-button secondary"
              onClick={() => setReview(null)}
            >
              {t('back')}
            </button>
          )}
          <button
            type="button"
            className="farm-button"
            disabled={Boolean(reason)}
            onClick={() => {
              if (reason) return
              if (!review) {
                setReview(offer)
                return
              }
              overlay.dispatch({ type: 'train-domain', domain, crops: offer.used, xp: offer.xp })
              setReview(null)
              select({})
            }}
          >
            {t(review ? 'trainingConfirm' : 'training')}
          </button>
        </div>
      </div>
    </section>
  )
}
export { FarmTrainingPanel }
