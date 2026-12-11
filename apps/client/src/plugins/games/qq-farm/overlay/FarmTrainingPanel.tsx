import { useState } from 'react'
import { XP_EXCHANGE } from '@/plugins/games/qq-farm/model/constants.ts'
import { CROP_CATALOG, CROP_IDS } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import { cropName, farmCountdown } from '@/plugins/games/qq-farm/model/locale.helper.ts'
import { getProgress } from '@/plugins/games/qq-farm/model/progression.helper.ts'
import {
  TRAINING_CONFIG,
  trainingCropQuantity,
  trainingOffer,
  type TrainingDomain,
} from '@/plugins/games/qq-farm/model/progression-training.helper.ts'
import { xpForNextLevel } from '@/plugins/games/qq-farm/model/growth.helper.ts'
import type { CropId } from '@/plugins/games/qq-farm/model/types.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { useFarmLocale } from './locale.context.ts'
import { trainingBlock } from './training-block.helper.ts'

type TrainingPayment = 'coins' | CropId

interface TrainingReviewProps {
  prompt: string
  disabled: boolean
  onConfirm(): void
  onCancel(): void
}

const FarmTrainingReview = ({ prompt, disabled, onConfirm, onCancel }: TrainingReviewProps) => {
  const { t } = useFarmLocale()
  return (
    <div className="farm-training-review" role="group" aria-label={t('trainingReview')}>
      <p>{prompt}</p>
      <button type="button" className="farm-button" disabled={disabled} onClick={onConfirm}>
        {t('trainingConfirm')}
      </button>
      <button type="button" className="farm-button secondary" onClick={onCancel}>
        {t('marketCancel')}
      </button>
    </div>
  )
}

const FarmTrainingPanel = ({
  overlay,
  domain,
}: {
  overlay: FarmOverlayModel
  domain: TrainingDomain
}) => {
  const { locale, t } = useFarmLocale()
  const farm = overlay.viewedFarm
  const [payment, setPayment] = useState<TrainingPayment>('coins')
  const [reviewing, review] = useState(false)
  const offer = trainingOffer(farm, domain, overlay.now)
  const progress = getProgress(farm, domain)
  const cropId = payment === 'coins' ? null : payment
  const need = cropId ? trainingCropQuantity(offer.cost, cropId) : offer.cost
  const held = cropId ? (farm?.barn[cropId] ?? 0) : (farm?.coins ?? 0)
  const blocked = trainingBlock({
    own: overlay.own,
    busy: overlay.snapshot.busy,
    farm,
    offer,
    payWithCrop: cropId !== null,
    held,
    need,
    now: overlay.now,
  })
  const reason = blocked
    ? t(blocked, {
        n: progress.level + 1,
        name: t(domain),
        time: farmCountdown(locale, offer.nextAt - overlay.now),
      })
    : ''
  const costText = cropId
    ? t('trainingCropCost', {
        need,
        name: cropName(locale, cropId),
        coins: (need * CROP_CATALOG[cropId].sellPrice).toLocaleString(),
      })
    : `${offer.cost.toLocaleString()} 🪙`
  return (
    <section className="farm-training" aria-label={t('training')}>
      <p>{t('trainingIntro')}</p>
      <strong>{t('domainLevel', { name: t(domain), level: progress.level })}</strong>
      <progress
        value={progress.xp}
        max={xpForNextLevel(progress.level)}
        aria-label={t('domainProgress', { name: t(domain) })}
      />
      <label>
        {t('trainingPayWith')}
        <select
          value={payment}
          disabled={reviewing || !overlay.own || overlay.snapshot.busy || offer.capped}
          onChange={(event) => {
            const id = CROP_IDS.find((value) => value === event.target.value)
            setPayment(id ?? 'coins')
          }}
        >
          <option value="coins">
            {t('trainingCoinsOption', { n: (farm?.coins ?? 0).toLocaleString() })}
          </option>
          {CROP_IDS.filter((id) => (farm?.barn[id] ?? 0) > 0 || id === cropId).map((id) => (
            <option key={id} value={id}>
              {t('trainingCropOption', {
                name: cropName(locale, id),
                need: trainingCropQuantity(offer.cost, id),
                held: farm?.barn[id] ?? 0,
              })}
            </option>
          ))}
        </select>
      </label>
      <dl>
        <div>
          <dt>{t('trainingCost')}</dt>
          <dd>{costText}</dd>
        </div>
        <div>
          <dt>{t('trainingXp')}</dt>
          <dd>+{offer.xp.toLocaleString()} XP</dd>
        </div>
        <div>
          <dt>{t('trainingRate')}</dt>
          <dd>{t('trainingRateValue', { coins: XP_EXCHANGE.coinsPerXp })}</dd>
        </div>
        <div>
          <dt>{t('trainingLeft')}</dt>
          <dd>
            {offer.remaining} / {TRAINING_CONFIG.dailySessions}
          </dd>
        </div>
      </dl>
      <small>
        {t('trainingRules', {
          minutes: TRAINING_CONFIG.cooldownMs / 60_000,
          n: TRAINING_CONFIG.dailySessions,
        })}
      </small>
      {reason && <p role="status">{reason}</p>}
      {reviewing ? (
        <FarmTrainingReview
          prompt={
            cropId
              ? t('trainingSpendCrop', { need, name: cropName(locale, cropId), xp: offer.xp })
              : t('trainingSpendCoins', { coins: offer.cost.toLocaleString(), xp: offer.xp })
          }
          disabled={Boolean(reason)}
          onConfirm={() => {
            if (reason) return
            overlay.dispatch(
              cropId ? { type: 'train-domain', domain, cropId } : { type: 'train-domain', domain },
            )
            review(false)
          }}
          onCancel={() => review(false)}
        />
      ) : (
        <button
          className="farm-button"
          type="button"
          disabled={Boolean(reason)}
          onClick={() => review(true)}
        >
          {t('training')}
        </button>
      )}
    </section>
  )
}

export { FarmTrainingPanel }
