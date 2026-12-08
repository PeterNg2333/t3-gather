import type { PlayerItems } from './types.ts'
interface DailyReward {
  coins?: number
  xp?: number
  fodder?: number
  items?: Partial<Record<keyof PlayerItems, number>>
}
const CHECK_IN_REWARDS: readonly DailyReward[] = [
  { coins: 150, fodder: 20 },
  { items: { fertilizerNormal: 2 } },
  { coins: 300, items: { dogFood: 1 } },
  { fodder: 50, items: { fertilizerFast: 1 } },
  { coins: 600, items: { fertilizerNormal: 2 } },
  { items: { fertilizerFast: 2, dogFood: 2 } },
  { coins: 1500, fodder: 100, items: { fertilizerInstant: 1 } },
]
type DailyCounter =
  'harvested' | 'pastureCollected' | 'hazardsCleared' | 'crafted' | 'ordersCompleted' | 'helped'
interface DailyQuest {
  id: 'harvest' | 'pasture' | 'workshop'
  goals: readonly { counter: DailyCounter; quantity: number }[]
  reward: DailyReward
}
const DAILY_QUESTS: readonly DailyQuest[] = [
  { id: 'harvest', goals: [{ counter: 'harvested', quantity: 6 }], reward: { coins: 250, xp: 60 } },
  {
    id: 'pasture',
    goals: [
      { counter: 'pastureCollected', quantity: 3 },
      { counter: 'hazardsCleared', quantity: 2 },
    ],
    reward: { coins: 300, xp: 80 },
  },
  {
    id: 'workshop',
    goals: [
      { counter: 'crafted', quantity: 1 },
      { counter: 'ordersCompleted', quantity: 1 },
      { counter: 'helped', quantity: 3 },
    ],
    reward: { coins: 400, xp: 100, items: { fertilizerNormal: 1 } },
  },
]
const DAILY_LIMITS = { streak: 7, quests: 3, claimedMask: 7 } as const
export { CHECK_IN_REWARDS, DAILY_QUESTS, DAILY_LIMITS }
export type { DailyReward, DailyQuest, DailyCounter }
