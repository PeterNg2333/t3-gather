import { useState } from 'react'
import { CROP_IDS } from '../model/crops.catalog.ts'
import { cropName, farmCountdown } from '../model/locale.helper.ts'
import { getProgress } from '../model/progression.helper.ts'
import { trainingOffer, type TrainingDomain } from '../model/progression-training.helper.ts'
import { xpForNextLevel } from '../model/growth.helper.ts'
import type { CropId } from '../model/types.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { useFarmLocale } from './locale.context.ts'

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
  const tc = locale === 'tc'
  const reason = !overlay.own
    ? t('ownFarmOnly')
    : overlay.snapshot.busy || !farm
      ? t('actionBusy')
      : offer.capped
        ? t('raiseFarmForDomain', { n: progress.level + 1, name: t(domain) })
        : offer.remaining === 0
          ? tc
            ? '今天的訓練已完成。'
            : 'All training sessions are used today.'
          : overlay.now < offer.nextAt
            ? `${tc ? '下次訓練：' : 'Next session: '}${farmCountdown(locale, offer.nextAt - overlay.now)}`
            : farm.coins < offer.cost
              ? t('notEnoughCoins')
              : held < offer.cropQuantity
                ? tc
                  ? '所選作物數量不足。'
                  : 'Not enough of the selected crop.'
                : ''
  return (
    <section className="farm-training" aria-label={t('training')}>
      <p>
        {tc
          ? '用金幣和任意已收成作物練習，逐步增加經驗。'
          : 'Practice with coins and any harvested crop to gain experience gradually.'}
      </p>
      <strong>{t('domainLevel', { name: t(domain), level: progress.level })}</strong>
      <progress
        value={progress.xp}
        max={xpForNextLevel(progress.level)}
        aria-label={t('domainProgress', { name: t(domain) })}
      />
      <label>
        {tc ? '使用作物' : 'Use crop'}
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
          <dt>{tc ? '每次費用' : 'Session cost'}</dt>
          <dd>
            {offer.cost.toLocaleString()} 🪙 + {offer.cropQuantity} × {cropName(locale, cropId)}
          </dd>
        </div>
        <div>
          <dt>{tc ? '獲得經驗' : 'Experience'}</dt>
          <dd>+{offer.xp.toLocaleString()} XP</dd>
        </div>
        <div>
          <dt>{tc ? '今日剩餘' : 'Sessions left today'}</dt>
          <dd>{offer.remaining} / 3</dd>
        </div>
      </dl>
      <small>
        {tc
          ? '每次相隔 1 小時，每日最多 3 次。每日 00:00 JST 重設。'
          : 'One hour between sessions. Up to three sessions per day. Resets at 00:00 JST.'}
      </small>
      {reason && <p role="status">{reason}</p>}
      {reviewing ? (
        <div
          className="farm-training-review"
          role="group"
          aria-label={tc ? '確認訓練' : 'Review training'}
        >
          <p>
            {tc
              ? `消耗 ${offer.cost.toLocaleString()} 金幣及 ${offer.cropQuantity} 份${cropName(locale, cropId)}？`
              : `Spend ${offer.cost.toLocaleString()} coins and ${offer.cropQuantity} ${cropName(locale, cropId)}?`}
          </p>
          <button
            type="button"
            className="farm-button"
            disabled={Boolean(reason)}
            onClick={() => {
              if (reason) return
              overlay.dispatch({ type: 'train-domain', domain, cropId })
              review(false)
            }}
          >
            {tc ? '確認訓練' : 'Confirm training'}
          </button>
          <button type="button" className="farm-button secondary" onClick={() => review(false)}>
            {tc ? '取消' : 'Cancel'}
          </button>
        </div>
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
