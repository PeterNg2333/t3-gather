const FX_QUOTA = {
  cooldownMs: 60_000,
  dailyMax: 20,
  dayMs: 86_400_000,
} as const

interface EffectQuota {
  t: number
  d: number
  c: number
}

type CastCheck = { ok: true } | { ok: false; reason: 'cooldown' | 'daily'; retryAtMs: number }

const dayIndex = (nowMs: number): number => Math.floor(nowMs / FX_QUOTA.dayMs)

const nextDayStartMs = (nowMs: number): number => (dayIndex(nowMs) + 1) * FX_QUOTA.dayMs

const checkCast = (quota: EffectQuota | null, nowMs: number): CastCheck => {
  if (quota === null) {
    return { ok: true }
  }
  if (quota.d === dayIndex(nowMs) && quota.c >= FX_QUOTA.dailyMax) {
    return { ok: false, reason: 'daily', retryAtMs: nextDayStartMs(nowMs) }
  }
  const readyAt = quota.t + FX_QUOTA.cooldownMs
  return nowMs < readyAt ? { ok: false, reason: 'cooldown', retryAtMs: readyAt } : { ok: true }
}

const quotaAfterCast = (quota: EffectQuota | null, nowMs: number): EffectQuota => {
  const d = dayIndex(nowMs)
  return { t: nowMs, d, c: quota !== null && quota.d === d ? quota.c + 1 : 1 }
}

export { FX_QUOTA, checkCast, dayIndex, nextDayStartMs, quotaAfterCast }
export type { CastCheck, EffectQuota }
