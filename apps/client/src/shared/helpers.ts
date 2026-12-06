import type { HexColor } from './types.ts'

const HEX_COLOR = /^#[0-9a-f]{6}$/
const PLUGIN_ID = /^[a-z][a-z0-9-]{0,63}$/

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value))

/** The DM channel ID for two users: `dm_{smaller}_{larger}`, so both sides compute the same ID. */
const canonicalDmId = (a: string, b: string): string => {
  if (a === b) throw new Error('canonicalDmId: a user cannot DM themselves')
  return a < b ? `dm_${a}_${b}` : `dm_${b}_${a}`
}

interface Throttled<A extends unknown[]> {
  call(...args: A): void
  cancel(): void
}

/**
 * Calls `fn` at most once per `ms`: the first call runs immediately, and the
 * last call inside the window runs when the window ends.
 */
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

/**
 * Short message time: `14:05` on the same calendar day as `now`, `Dec 6`
 * otherwise. Days are counted in `timeZone` (JST by default).
 */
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

/** `#rrggbb` in lower case: the same pattern the security rules use. */
const isHexColor = (value: unknown): value is HexColor =>
  typeof value === 'string' && HEX_COLOR.test(value)

/** Lower-case letters, digits, and dashes, starting with a letter, at most 64 characters. */
const isPluginId = (value: unknown): value is string =>
  typeof value === 'string' && PLUGIN_ID.test(value)

export { canonicalDmId, clamp, formatShortTime, isHexColor, isPluginId, throttle }
export type { Throttled }
