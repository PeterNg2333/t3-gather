import { useState } from 'react'
import { CROP_IDS } from '../model/crops.catalog.ts'
import { cropName, farmCountdown } from '../model/locale.helper.ts'
import { getProgress } from '../model/progression.helper.ts'
import {
  TRAINING_CONFIG,
  trainingOffer,
  type TrainingDomain,
} from '../model/progression-training.helper.ts'
import { xpForNextLevel } from '../model/growth.helper.ts'
import type { CropId } from '../model/types.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { useFarmLocale } from './locale.context.ts'
import { trainingBlock } from './training-block.helper.ts'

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
  const [cropId, setCropId] = useState<CropId>(
    () => CROP_IDS.find((id) => (farm?.barn[id] ?? 0) > 0) ?? 'radish',
  )
  const [reviewing, review] = useState(false)
  const offer = trainingOffer(farm, domain, overlay.now)
  const progress = getProgress(farm, domain)
  const held = farm?.barn[cropId] ?? 0
  const crop = cropName(locale, cropId)
  const blocked = trainingBlock({
    own: overlay.own,
    busy: overlay.snapshot.busy,
    farm,
    offer,
    held,
    now: overlay.now,
  })
  const reason = blocked
    ? t(blocked, {
        n: progress.level + 1,
        name: t(domain),
        time: farmCountdown(locale, offer.nextAt - overlay.now),
      })
    : ''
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
        {t('trainingCrop')}
        <select
          value={cropId}
          disabled={reviewing || !overlay.own || overlay.snapshot.busy || offer.capped}
          onChange={(event) => {
            const id = CROP_IDS.find((value) => value === event.target.value)
            if (id) setCropId(id)
          }}
        >
          {CROP_IDS.filter((id) => (farm?.barn[id] ?? 0) > 0 || id === cropId).map((id) => (
            <option key={id} value={id}>
              {cropName(locale, id)} ({farm?.barn[id] ?? 0})
            </option>
          ))}
        </select>
      </label>
      <dl>
        <div>
          <dt>{t('trainingCost')}</dt>
          <dd>
            {offer.cost.toLocaleString()} 🪙 + {offer.cropQuantity} × {crop}
          </dd>
        </div>
        <div>
          <dt>{t('trainingXp')}</dt>
          <dd>+{offer.xp.toLocaleString()} XP</dd>
        </div>
        <div>
          <dt>{t('trainingLeft')}</dt>
          <dd>
            {offer.remaining} / {TRAINING_CONFIG.dailySessions}
          </dd>
        </div>
      </dl>
      <small>{t('trainingRules', { n: TRAINING_CONFIG.dailySessions })}</small>
      {reason && <p role="status">{reason}</p>}
      {reviewing ? (
        <FarmTrainingReview
          prompt={t('trainingPrompt', {
            coins: offer.cost.toLocaleString(),
            n: offer.cropQuantity,
            crop,
          })}
          disabled={Boolean(reason)}
          onConfirm={() => {
            if (reason) return
            overlay.dispatch({ type: 'train-domain', domain, cropId })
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
