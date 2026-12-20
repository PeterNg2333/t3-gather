import { FORTUNES } from './fortune.catalog.ts'
import type { FortuneLevel, FortuneStick, FortuneTone } from './fortune.catalog.ts'

interface FortunePart {
  utcDay: string
  drawsToday: number
  stickIndex: number
}

interface DrawInput {
  uid: string
  now: number
  coins: number | null
}

interface DrawOutcome {
  part: FortunePart
  cost: number
  stickIndex: number
}

const FORTUNE_DRAW_STEP_COINS = 100
const HONG_KONG_UTC_OFFSET_MS = 8 * 60 * 60 * 1000

const hashString = (seed: string): number => {
  let hash = 2166136261
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

const fortuneDayText = (now: number): string =>
  new Date(Math.max(0, now) + HONG_KONG_UTC_OFFSET_MS).toISOString().slice(0, 10)

const fortuneIndex = (uid: string, day: string): number =>
  hashString(`${uid}:${day}`) % FORTUNES.length

const fortuneOf = (uid: string, day: string): FortuneStick => FORTUNES[fortuneIndex(uid, day)]

const stickOfIndex = (index: number): FortuneStick => {
  const count = FORTUNES.length
  const normalized = Number.isInteger(index) ? ((index % count) + count) % count : 0
  return FORTUNES[normalized]
}

const pickFortuneIndex = (random: number, excludeIndex?: number | null): number => {
  const count = FORTUNES.length
  const normalized = Number.isFinite(random) ? Math.min(Math.max(random, 0), 0.999999999) : 0
  if (
    excludeIndex !== null &&
    excludeIndex !== undefined &&
    Number.isInteger(excludeIndex) &&
    excludeIndex >= 0 &&
    excludeIndex < count &&
    count > 1
  ) {
    const offset = Math.floor(normalized * (count - 1))
    return offset >= excludeIndex ? offset + 1 : offset
  }
  return Math.floor(normalized * count)
}

const drawsOnDay = (part: FortunePart | null, day: string): number =>
  part && part.utcDay === day ? part.drawsToday : 0

const drawCostForCount = (drawsToday: number): number =>
  drawsToday <= 0 ? 0 : drawsToday * FORTUNE_DRAW_STEP_COINS

const drawNeedsCoins = (current: FortunePart | null, now: number): boolean =>
  drawCostForCount(drawsOnDay(current, fortuneDayText(now))) > 0

const applyFortuneDraw = (current: FortunePart | null, input: DrawInput): DrawOutcome => {
  const day = fortuneDayText(input.now)
  const drawsToday = drawsOnDay(current, day)
  const cost = drawCostForCount(drawsToday)
  if (cost > 0) {
    if (input.coins === null) {
      throw new Error('請先進入一次「QQ 農場」領取起始金幣後，即可使用金幣加抽。')
    }
    if (input.coins < cost) {
      throw new Error(
        `金幣不足！第 ${drawsToday + 1} 次求籤需要 ${cost} 金幣，目前餘額 ${input.coins} 金幣。`,
      )
    }
  }
  const seed = `${input.uid}:${day}:${drawsToday}:${input.now}:${current?.stickIndex ?? -1}`
  const fraction = hashString(seed) / 4294967296
  const stickIndex = pickFortuneIndex(fraction, current?.stickIndex ?? null)
  return {
    part: { utcDay: day, drawsToday: drawsToday + 1, stickIndex },
    cost,
    stickIndex,
  }
}

const fortuneTone = (level: FortuneLevel): FortuneTone => {
  if (level === '提醒') return 'reminder'
  if (level === '中吉' || level === '中平') return 'steady'
  return 'auspicious'
}

const fortuneSeal = (tone: FortuneTone): string => {
  if (tone === 'reminder') return '醒'
  if (tone === 'steady') return '平'
  return '吉'
}

export {
  FORTUNE_DRAW_STEP_COINS,
  applyFortuneDraw,
  drawCostForCount,
  drawNeedsCoins,
  drawsOnDay,
  fortuneDayText,
  fortuneIndex,
  fortuneOf,
  fortuneSeal,
  fortuneTone,
  pickFortuneIndex,
  stickOfIndex,
}
export type { DrawInput, DrawOutcome, FortuneLevel, FortunePart, FortuneStick, FortuneTone }
