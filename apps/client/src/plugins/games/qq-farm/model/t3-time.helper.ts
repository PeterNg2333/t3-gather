import { T3_TIME_CONFIG } from './constants.ts'
import { utcDateKey } from './state.dto.ts'
import type { PlayerFarm, T3TimeTracker } from './types.ts'

interface T3Settlement {
  credited: number
  dailyCapped: boolean
  remainingToNextMs: number
}

interface T3PendingProjection {
  pendingVouchers: number
  dailyRemaining: number
  nextVoucherInMs: number
  progressRatio: number
}

const settleT3TimeAccrual = (
  farm: PlayerFarm,
  now: number,
  observation?: { activeSince: number; observedAt: number },
): T3Settlement => {
  const tracker = farm.t3Time
  const todayKey = utcDateKey(now)
  if (tracker.dailyDayKey !== todayKey) {
    tracker.dailyDayKey = todayKey
    tracker.dailyEarned = 0
  }
  let elapsed = 0
  if (observation) {
    const { activeSince, observedAt } = observation
    if (!Number.isSafeInteger(activeSince) || !Number.isSafeInteger(observedAt)) {
      throw new Error('T3 activity must contain valid observed timestamps.')
    }
    const end = Math.min(now, observedAt)
    const start = Math.max(activeSince, tracker.lastHeartbeatAt)
    elapsed = Math.max(0, Math.min(end - start, T3_TIME_CONFIG.maxHeartbeatDeltaMs))
    tracker.lastHeartbeatAt = Math.max(tracker.lastHeartbeatAt, end)
  }
  const remainingCap = Math.max(0, T3_TIME_CONFIG.maxDailyVouchers - tracker.dailyEarned)
  if (remainingCap <= 0) {
    tracker.accruedMs = 0
    return { credited: 0, dailyCapped: true, remainingToNextMs: 0 }
  }
  tracker.accruedMs += elapsed
  const credited = Math.min(
    remainingCap,
    Math.floor(tracker.accruedMs / T3_TIME_CONFIG.msPerVoucher),
  )
  farm.vouchers += credited
  tracker.dailyEarned += credited
  const dailyCapped = tracker.dailyEarned >= T3_TIME_CONFIG.maxDailyVouchers
  tracker.accruedMs = dailyCapped ? 0 : tracker.accruedMs - credited * T3_TIME_CONFIG.msPerVoucher
  return {
    credited,
    dailyCapped,
    remainingToNextMs: dailyCapped
      ? 0
      : Math.max(0, T3_TIME_CONFIG.msPerVoucher - tracker.accruedMs),
  }
}

const projectT3VoucherProgress = (tracker: T3TimeTracker, now: number): T3PendingProjection => {
  const dailyEarned = tracker.dailyDayKey === utcDateKey(now) ? tracker.dailyEarned : 0
  const dailyRemaining = Math.max(0, T3_TIME_CONFIG.maxDailyVouchers - dailyEarned)
  const totalAccruedMs = tracker.accruedMs
  const potentialVouchers = Math.floor(totalAccruedMs / T3_TIME_CONFIG.msPerVoucher)
  const remainderMs = totalAccruedMs % T3_TIME_CONFIG.msPerVoucher
  const capped = dailyRemaining <= 0
  return {
    pendingVouchers: Math.min(dailyRemaining, potentialVouchers),
    dailyRemaining,
    nextVoucherInMs: capped ? 0 : Math.max(0, T3_TIME_CONFIG.msPerVoucher - remainderMs),
    progressRatio: capped ? 1 : Math.min(1, remainderMs / T3_TIME_CONFIG.msPerVoucher),
  }
}

export { projectT3VoucherProgress, settleT3TimeAccrual }
export type { T3PendingProjection, T3Settlement }
