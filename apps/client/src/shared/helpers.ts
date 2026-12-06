import type { HexColor } from './types.ts'

const HEX_COLOR = /^#[0-9a-f]{6}$/
const PLUGIN_ID = /^[a-z][a-z0-9-]{0,63}$/

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value))

const canonicalDmId = (a: string, b: string): string => {
  if (a === b) throw new Error('canonicalDmId: a user cannot DM themselves')
  return a < b ? `dm_${a}_${b}` : `dm_${b}_${a}`
}

interface Throttled<A extends unknown[]> {
  call(...args: A): void
  cancel(): void
}

const throttle = <A extends unknown[]>(fn: (...args: A) => void, ms: number): Throttled<A> => {
  let lastRun = -Infinity
  let timer: ReturnType<typeof setTimeout> | undefined
  let pending: A | undefined

  const run = (args: A) => {
    lastRun = Date.now()
    pending = undefined
    fn(...args)
  }

  return {
    call(...args) {
      const wait = lastRun + ms - Date.now()
      if (wait <= 0 && timer === undefined) {
        run(args)
        return
      }
      pending = args
      timer ??= setTimeout(
        () => {
          timer = undefined
          if (pending) run(pending)
        },
        Math.max(wait, 0),
      )
    },
    cancel() {
      clearTimeout(timer)
      timer = undefined
      pending = undefined
    },
  }
}

const formatShortTime = (ms: number, now = Date.now(), timeZone = 'Asia/Tokyo'): string => {
  const day = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  if (day.format(ms) === day.format(now)) {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(ms)
  }
  return new Intl.DateTimeFormat('en-US', { timeZone, month: 'short', day: 'numeric' }).format(ms)
}

const isHexColor = (value: unknown): value is HexColor =>
  typeof value === 'string' && HEX_COLOR.test(value)

const isPluginId = (value: unknown): value is string =>
  typeof value === 'string' && PLUGIN_ID.test(value)

export { canonicalDmId, clamp, formatShortTime, isHexColor, isPluginId, throttle }
export type { Throttled }
