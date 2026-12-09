import { CHECK_IN_REWARDS, type DailyReward } from './daily.catalog.ts'
import { utcDayKey } from './growth.helper.ts'
import type { ReadyProduction } from './production.helper.ts'
import type { PlayerFarm } from './types.ts'

const checkInView = (stock: ReadyProduction, now: number) => {
  const day = utcDayKey(now)
  const claimed = Boolean(stock.checkIn && stock.checkIn.lastDayKey >= day)
  const streak = claimed
    ? stock.checkIn!.streak
    : stock.checkIn?.lastDayKey === day - 1
      ? (stock.checkIn.streak % 7) + 1
      : 1
  return {
    day,
    claimed,
    streak,
    reward: CHECK_IN_REWARDS[streak - 1],
    remaining: (day + 1) * 86_400_000 - now,
  }
}
const rewardFits = (
  farm: PlayerFarm | undefined,
  stock: ReadyProduction,
  reward: DailyReward,
): boolean =>
  Boolean(farm) &&
  stock.fodder + (reward.fodder ?? 0) <= 1000 &&
  Object.entries(reward.items ?? {}).every(
    ([id, quantity]) => (farm?.items[id as keyof PlayerFarm['items']] ?? 0) + quantity <= 999,
  )
export { checkInView, rewardFits }
