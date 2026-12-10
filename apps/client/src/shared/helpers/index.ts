import { SHARED_PATTERNS } from '@/shared/constants.ts'
import type { HexColor, Readable } from '@/shared/types.ts'

const DEFAULT_TIME_ZONE = 'Asia/Tokyo'

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value))

const canonicalDmId = (firstUserId: string, secondUserId: string): string => {
  if (firstUserId === secondUserId) {
    throw new Error('canonicalDmId: a user cannot DM themselves')
  }

  const [lowerUserId, higherUserId] =
    firstUserId < secondUserId ? [firstUserId, secondUserId] : [secondUserId, firstUserId]

  return `dm_${lowerUserId}_${higherUserId}`
}

const formatShortTime = (
  timestampMs: number,
  referenceMs = Date.now(),
  timeZone = DEFAULT_TIME_ZONE,
): string => {
  const dayFormatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })

  if (dayFormatter.format(timestampMs) === dayFormatter.format(referenceMs)) {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(timestampMs)
  }

  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    month: 'short',
    day: 'numeric',
  }).format(timestampMs)
}

const formatCountdown = (ms: number): string => {
  const total = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

const isHexColor = (value: unknown): value is HexColor =>
  typeof value === 'string' && SHARED_PATTERNS.hexColor.test(value)

const isPluginId = (value: unknown): value is string =>
  typeof value === 'string' && SHARED_PATTERNS.pluginId.test(value)

const readableOf = <TValue>(value: TValue): Readable<TValue> => ({
  get: () => value,
  subscribe: () => () => {},
})

export {
  canonicalDmId,
  clamp,
  formatCountdown,
  formatShortTime,
  isHexColor,
  isPluginId,
  readableOf,
}
export { Throttler } from './throttler.ts'
export type { Throttled } from './throttler.ts'
export { describeZodIssue, formatSchemaProblems } from './zod.helper.ts'
