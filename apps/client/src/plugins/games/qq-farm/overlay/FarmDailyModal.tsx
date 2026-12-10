import {
  CHECK_IN_REWARDS,
  DAILY_QUESTS,
  type DailyCounter,
  type DailyReward,
} from '../model/daily.catalog.ts'
import { checkInView, rewardFits } from '../model/daily-view.helper.ts'
import { projectProduction } from '../model/production-view.helper.ts'
import { farmCountdown, type FarmTextKey } from '../model/locale.helper.ts'
import { FarmModal } from './FarmModal.tsx'
import { useFarmLocale } from './locale.context.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'

const GOAL_KEYS: Record<DailyCounter, FarmTextKey> = {
  harvested: 'goalHarvested',
  pastureCollected: 'goalPastureCollected',
  hazardsCleared: 'goalHazardsCleared',
  crafted: 'goalCrafted',
  ordersCompleted: 'goalOrdersCompleted',
  helped: 'goalHelped',
}
const FarmReward = ({ reward }: { reward: DailyReward }) => {
  const { t } = useFarmLocale()
  const itemNames = {
    fertilizerNormal: 'normal',
    fertilizerFast: 'fast',
    fertilizerInstant: 'instant',
    dogFood: 'food',
  } as const
  const parts = [
    reward.coins ? t('rewardCoins', { n: reward.coins }) : '',
    reward.xp ? t('rewardXp', { n: reward.xp }) : '',
    reward.fodder ? t('rewardFodder', { n: reward.fodder }) : '',
    ...Object.entries(reward.items ?? {}).map(([id, quantity]) =>
      t('rewardItem', { name: t(itemNames[id as keyof typeof itemNames]), n: quantity }),
    ),
  ].filter(Boolean)
  return <span>{parts.join(' · ')}</span>
}
const FarmDailyContents = ({ overlay }: { overlay: FarmOverlayModel }) => {
  const { locale, t } = useFarmLocale()
  const farm = overlay.myFarm
  const stock = projectProduction(farm, overlay.now)
  const checkIn = checkInView(stock, overlay.now)
  const progress = stock.dailyQuests?.dayKey === checkIn.day ? stock.dailyQuests : undefined
  const fits = rewardFits(farm, stock, checkIn.reward)
  return (
    <>
      <ol className="farm-check-in-days">
        {CHECK_IN_REWARDS.map((reward, index) => (
          <li
            key={index}
            data-current={index === checkIn.streak - 1}
            data-claimed={index < checkIn.streak - (checkIn.claimed ? 0 : 1)}
          >
            <strong>{t('checkInDay', { n: index + 1 })}</strong>
            <FarmReward reward={reward} />
          </li>
        ))}
      </ol>
      <button
        className="farm-button full"
        type="button"
        disabled={overlay.snapshot.busy || !farm || checkIn.claimed || !fits}
        onClick={() => overlay.dispatch({ type: 'check-in' })}
      >
        {t(checkIn.claimed ? 'checkInClaimed' : 'checkIn')}
      </button>
      {!fits && !checkIn.claimed && <p>{t('makeStorageRoom')}</p>}
      <h3>{t('dailyQuests')}</h3>
      {DAILY_QUESTS.map((quest, index) => {
        const claimed = Boolean((progress?.claimedMask ?? 0) & (2 ** index))
        const complete = quest.goals.some(
          (goal) => (progress?.[goal.counter] ?? 0) >= goal.quantity,
        )
        const room = rewardFits(farm, stock, quest.reward)
        return (
          <article key={quest.id} className="farm-daily-quest" data-quest={quest.id}>
            <h4>
              {t(
                quest.id === 'harvest'
                  ? 'questHarvest'
                  : quest.id === 'pasture'
                    ? 'questPasture'
                    : 'questWorkshop',
              )}
            </h4>
            <p>
              {quest.goals
                .map((goal) =>
                  t(GOAL_KEYS[goal.counter], {
                    n: progress?.[goal.counter] ?? 0,
                    total: goal.quantity,
                  }),
                )
                .join(` ${t('or')} `)}
            </p>
            <FarmReward reward={quest.reward} />
            <button
              className="farm-button"
              type="button"
              disabled={overlay.snapshot.busy || !farm || claimed || !complete || !room}
              onClick={() => overlay.dispatch({ type: 'claim-daily-quest', questId: quest.id })}
            >
              {t(claimed ? 'rewardClaimed' : 'claimReward')}
            </button>
            {!room && complete && !claimed && <small>{t('makeStorageRoom')}</small>}
          </article>
        )
      })}
      <p>{t('resetsIn', { time: farmCountdown(locale, checkIn.remaining) })}</p>
    </>
  )
}
const FarmDailyModal = ({ overlay }: { overlay: FarmOverlayModel }) => {
  const { t } = useFarmLocale()
  return (
    <FarmModal title={t('daily')} onClose={overlay.close}>
      <FarmDailyContents overlay={overlay} />
    </FarmModal>
  )
}
export { FarmDailyModal, FarmDailyContents }
