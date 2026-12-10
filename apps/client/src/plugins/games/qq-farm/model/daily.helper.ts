import { utcDayKey } from './growth.helper.ts'
import { productionFor } from './production.helper.ts'
import type { DailyCounter } from './daily.catalog.ts'
import type { FarmProduction, PlayerFarm } from './types.ts'
import { hasSeat, withSeat } from './seat.helper.ts'

const dailyFor = (farm: PlayerFarm, now: number): NonNullable<FarmProduction['dailyQuests']> => {
  const stock = productionFor(farm, now)
  const dayKey = utcDayKey(now)
  if (!stock.dailyQuests || stock.dailyQuests.dayKey !== dayKey)
    stock.dailyQuests = {
      dayKey,
      harvested: 0,
      cared: 0,
      crafted: 0,
      claimedMask: 0,
      pastureCollected: 0,
      hazardsCleared: 0,
      ordersCompleted: 0,
      helped: 0,
    }
  return stock.dailyQuests
}
const progressDaily = (
  farm: PlayerFarm,
  now: number,
  counter: DailyCounter,
  quantity = 1,
): void => {
  const progress = dailyFor(farm, now)
  progress[counter] = Math.min(999999, (progress[counter] ?? 0) + quantity)
  if (counter === 'pastureCollected' || counter === 'hazardsCleared')
    progress.cared = Math.min(999999, progress.cared + quantity)
}
const recordFriendHelp = (farm: PlayerFarm, now: number, seat: number): void => {
  const progress = dailyFor(farm, now)
  if (hasSeat(progress.helpedBySeats ?? 0, seat)) return
  progress.helpedBySeats = withSeat(progress.helpedBySeats ?? 0, seat)
  progressDaily(farm, now, 'helped')
}
export { dailyFor, progressDaily, recordFriendHelp }
