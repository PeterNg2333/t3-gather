import type { User } from '@/kernel/sdk.ts'
import {
  CARE_REWARDS,
  PROGRESSION_CONFIG,
  ROOM_LIMITS,
} from '@/plugins/games/qq-farm/model/constants.ts'
import { utcDayKey, xpForNextLevel } from '@/plugins/games/qq-farm/model/growth.helper.ts'
import { recordFriendHelp } from '../model/daily.helper.ts'
import type {
  ActivityKind,
  CurrencyKind,
  FarmDomain,
  PlayerFarm,
} from '@/plugins/games/qq-farm/model/types.ts'

interface LevelGatedPrice {
  coins: number
  vouchers: number
  unlockLevel: number
  locked: string
  coinShortfall: string
  voucherShortfall: string
}

const appendLog = (
  farm: PlayerFarm,
  now: number,
  kind: ActivityKind,
  actor: User,
  message: string,
): void => {
  farm.log = farm.log.filter((entry) => entry.at >= now - PROGRESSION_CONFIG.activityLogMaxAgeMs)
  const idPrefix = now.toString(36)
  let entrySequence = 0
  while (farm.log.some((entry) => entry.id === idPrefix + '-' + entrySequence.toString(36)))
    entrySequence += 1
  farm.log.unshift({
    id: idPrefix + '-' + entrySequence.toString(36),
    at: now,
    kind,
    actorUid: actor.uid,
    actorName: actor.displayName.slice(0, ROOM_LIMITS.maxNameLength),
    message: message.slice(0, ROOM_LIMITS.maxLogMessageLength),
  })
  farm.log.length = Math.min(farm.log.length, PROGRESSION_CONFIG.maxActivityLogEntries)
}

const grantXp = (
  farm: PlayerFarm,
  xpGain: number,
  now: number,
  actor: User,
  domain: FarmDomain = 'farm',
  source: 'activity' | 'training' = 'activity',
): number => {
  if (xpGain < 0 || (xpGain === 0 && source !== 'training')) {
    return 0
  }
  const progress =
    domain === 'farm'
      ? farm
      : (farm[domain === 'pasture' ? 'pastureProgress' : 'workshopProgress'] ??= {
          xp: 0,
          level: 1,
        })
  const levelCap = domain === 'farm' ? Infinity : farm.level
  if (progress.level > levelCap) return 0
  const previousXp = progress.xp
  progress.xp += xpGain
  let levelsGained = 0
  while (progress.level < levelCap && progress.xp >= xpForNextLevel(progress.level)) {
    progress.xp -= xpForNextLevel(progress.level)
    progress.level += 1
    levelsGained += 1
    const coinBonus =
      source === 'training' ? 0 : progress.level * PROGRESSION_CONFIG.levelUpCoinPerLevel
    farm.coins += coinBonus
    const domainLabel = ({ farm: 'Farm', pasture: 'Pasture', workshop: 'Workshop' } as const)[
      domain
    ]
    const bonusSuffix = coinBonus ? ` Earned +${coinBonus} bonus coins.` : ''
    appendLog(
      farm,
      now,
      'level-up',
      actor,
      `Reached ${domainLabel} Lv.${progress.level}!${bonusSuffix}`,
    )
  }
  if (progress.level === levelCap)
    progress.xp = Math.min(progress.xp, Math.max(previousXp, xpForNextLevel(progress.level)))
  return levelsGained
}

const grantVisitorHelpReward = (
  visitor: PlayerFarm,
  now: number,
  actor: User,
  reward = {
    xp: CARE_REWARDS.visitorHelpXp as number,
    coins: CARE_REWARDS.visitorHelpCoins as number,
  },
  ownerSeat?: number,
  domain: FarmDomain = 'farm',
): boolean => {
  const today = utcDayKey(now)
  if (visitor.dailyHelps.dayKey !== today) {
    visitor.dailyHelps = { dayKey: today, count: 0 }
  }
  if (visitor.dailyHelps.count >= CARE_REWARDS.dailyVisitorHelpCap) {
    return false
  }
  visitor.dailyHelps.count += 1
  visitor.coins += reward.coins
  grantXp(visitor, reward.xp, now, actor, domain)
  if (ownerSeat !== undefined) recordFriendHelp(visitor, now, ownerSeat)
  return true
}

const spend = (farm: PlayerFarm, currency: CurrencyKind, amount: number, shortfall: string) => {
  if (farm[currency] < amount) {
    throw new Error(shortfall)
  }
  farm[currency] -= amount
}

const spendLevelGated = (farm: PlayerFarm, currency: CurrencyKind, price: LevelGatedPrice) => {
  if (currency === 'vouchers') {
    spend(farm, 'vouchers', price.vouchers, price.voucherShortfall)
    return
  }
  if (farm.level < price.unlockLevel) {
    throw new Error(price.locked)
  }
  spend(farm, 'coins', price.coins, price.coinShortfall)
}

export { appendLog, grantVisitorHelpReward, grantXp, spend, spendLevelGated }
export type { LevelGatedPrice }
