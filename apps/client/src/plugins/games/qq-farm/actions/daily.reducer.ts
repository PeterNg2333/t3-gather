import { CHECK_IN_REWARDS, DAILY_QUESTS } from '../model/daily.catalog.ts'
import { BOOK_MILESTONES, bookComplete } from '../model/book.catalog.ts'
import type { DailyReward } from '../model/daily.catalog.ts'
import { dailyFor } from '../model/daily.helper.ts'
import { productionFor, addStock } from '../model/production.helper.ts'
import { settlePasture } from '../model/pasture.helper.ts'
import { utcDayKey } from '../model/growth.helper.ts'
import { grantXp } from './ledger.helper.ts'
import type { FarmActionContext, FarmActionHandlers } from './types.ts'
import type { FarmDomain } from '../model/types.ts'
const grantDailyReward = (
  context: FarmActionContext,
  reward: DailyReward,
  domain: FarmDomain = 'farm',
): void => {
  const stock = productionFor(context.self, context.now)
  settlePasture(stock, context.now)
  if (stock.fodder + (reward.fodder ?? 0) > 1000)
    throw new Error('Use some fodder before claiming this reward.')
  for (const [id, quantity] of Object.entries(reward.items ?? {})) {
    const item = id as keyof typeof context.self.items
    context.self.items[item] = addStock(context.self.items[item], quantity)
  }
  stock.fodder += reward.fodder ?? 0
  context.self.coins += reward.coins ?? 0
  grantXp(context.self, reward.xp ?? 0, context.now, context.player, domain)
}
const DAILY_HANDLERS: FarmActionHandlers<
  'check-in' | 'claim-daily-quest' | 'claim-book-milestone'
> = {
  'claim-book-milestone': (context, { category }) => {
    const stock = productionFor(context.self, context.now)
    const milestone = BOOK_MILESTONES[category]
    if (!milestone || !bookComplete(stock, category))
      throw new Error('This collection is not complete.')
    if (((stock.bookRewards ?? 0) & milestone.bit) !== 0)
      throw new Error('This collection reward was already claimed.')
    grantDailyReward(context, { coins: milestone.coins })
    stock.bookRewards = (stock.bookRewards ?? 0) | milestone.bit
    return { message: 'Collection milestone claimed.', tone: 'success' }
  },
  'check-in': (context) => {
    const stock = productionFor(context.self, context.now)
    const day = utcDayKey(context.now)
    if (stock.checkIn && stock.checkIn.lastDayKey >= day)
      throw new Error('Already checked in today.')
    const streak = stock.checkIn?.lastDayKey === day - 1 ? (stock.checkIn.streak % 7) + 1 : 1
    grantDailyReward(context, CHECK_IN_REWARDS[streak - 1])
    stock.checkIn = { lastDayKey: day, streak }
    return { message: 'Daily check-in claimed.', tone: 'success' }
  },
  'claim-daily-quest': (context, { questId }) => {
    const progress = dailyFor(context.self, context.now)
    const index = DAILY_QUESTS.findIndex((quest) => quest.id === questId)
    const quest = DAILY_QUESTS[index]
    if (!quest || (progress.claimedMask & (2 ** index)) !== 0)
      throw new Error('This quest was already claimed or is invalid.')
    if (!quest.goals.some((goal) => (progress[goal.counter] ?? 0) >= goal.quantity))
      throw new Error('This daily quest is not complete.')
    grantDailyReward(context, quest.reward, quest.id === 'harvest' ? 'farm' : quest.id)
    progress.claimedMask |= 2 ** index
    return { message: 'Daily quest claimed.', tone: 'success' }
  },
}
export { DAILY_HANDLERS }
