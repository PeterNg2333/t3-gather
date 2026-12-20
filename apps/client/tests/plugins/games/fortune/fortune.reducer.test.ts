import { describe, expect, test } from 'vitest'
import { FORTUNES } from '@/plugins/games/fortune/fortune.catalog.ts'
import {
  applyFortuneDraw,
  drawCostForCount,
  drawNeedsCoins,
  drawsOnDay,
  fortuneDayText,
  fortuneIndex,
  fortuneOf,
  fortuneTone,
  pickFortuneIndex,
  stickOfIndex,
} from '@/plugins/games/fortune/fortune.reducer.ts'

describe('fortune catalog', () => {
  test('holds sixty sticks, each with a four-line poem and a plain-language meaning', () => {
    expect(FORTUNES).toHaveLength(60)
    for (const stick of FORTUNES) {
      expect(stick.poem).toHaveLength(4)
      for (const line of stick.poem) expect(line.length).toBeGreaterThan(0)
      expect(stick.meaning.length).toBeGreaterThan(0)
    }
  })

  test('gives every reminder stick constructive advice', () => {
    for (const stick of FORTUNES)
      if (stick.level === '提醒') expect(stick.advice?.length ?? 0).toBeGreaterThan(0)
  })

  test('uses only documented fortune levels', () => {
    const levels = new Set(['上上大吉', '上上', '上吉', '中吉', '中平', '提醒'])
    for (const stick of FORTUNES) expect(levels.has(stick.level)).toBe(true)
  })
})

describe('fortune reducer', () => {
  test('returns the same stick for the same uid and day', () => {
    const a = fortuneOf('alice', '2026-01-01')
    const b = fortuneOf('alice', '2026-01-01')
    expect(a).toEqual(b)
  })

  test('keeps the index within the catalog bounds', () => {
    for (let day = 1; day <= 60; day += 1) {
      const index = fortuneIndex('alice', `2026-01-${String(day).padStart(2, '0')}`)
      expect(index).toBeGreaterThanOrEqual(0)
      expect(index).toBeLessThan(FORTUNES.length)
    }
  })

  test('formats an epoch as a Hong Kong day string that starts at Hong Kong midnight', () => {
    expect(fortuneDayText(-1)).toBe('1970-01-01')
    expect(fortuneDayText(Date.UTC(2026, 0, 1, 15, 59, 59, 999))).toBe('2026-01-01')
    expect(fortuneDayText(Date.UTC(2026, 0, 1, 16))).toBe('2026-01-02')
  })

  test('drawNeedsCoins is false for the first draw of a Hong Kong day and true after it', () => {
    const hongKongNoon = Date.UTC(2026, 11, 18, 4)
    const afterFree = { utcDay: '2026-12-18', drawsToday: 1, stickIndex: 5 }
    expect(drawNeedsCoins(null, hongKongNoon)).toBe(false)
    expect(drawNeedsCoins(afterFree, hongKongNoon)).toBe(true)
    expect(drawNeedsCoins(afterFree, Date.UTC(2026, 11, 18, 16))).toBe(false)
  })

  test('applyFortuneDraw grants a new free draw at Hong Kong midnight, not at UTC midnight', () => {
    const lateHongKongNight = Date.UTC(2026, 11, 18, 15, 30)
    const first = applyFortuneDraw(null, { uid: 'alice', now: lateHongKongNight, coins: null })
    expect(first.part.utcDay).toBe('2026-12-18')

    const afterMidnight = applyFortuneDraw(first.part, {
      uid: 'alice',
      now: Date.UTC(2026, 11, 18, 16, 30),
      coins: null,
    })
    expect(afterMidnight.cost).toBe(0)
    expect(afterMidnight.part).toMatchObject({ utcDay: '2026-12-19', drawsToday: 1 })
  })

  test('maps the reminder level to a reminder tone and top levels to auspicious', () => {
    expect(fortuneTone('提醒')).toBe('reminder')
    expect(fortuneTone('上上大吉')).toBe('auspicious')
    expect(fortuneTone('中吉')).toBe('steady')
  })

  test('pickFortuneIndex avoids repeating the excluded stick and stays in bounds', () => {
    for (let excluded = 0; excluded < FORTUNES.length; excluded += 1) {
      for (const sample of [0, 0.25, 0.5, 0.75, 0.999999]) {
        const picked = pickFortuneIndex(sample, excluded)
        expect(picked).toBeGreaterThanOrEqual(0)
        expect(picked).toBeLessThan(FORTUNES.length)
        expect(picked).not.toBe(excluded)
      }
    }
  })

  test('stickOfIndex normalizes out-of-range indices safely', () => {
    expect(stickOfIndex(0)).toEqual(FORTUNES[0])
    expect(stickOfIndex(FORTUNES.length)).toEqual(FORTUNES[0])
    expect(stickOfIndex(-1)).toEqual(FORTUNES[FORTUNES.length - 1])
  })

  test('computes free first draw and escalating 100-coin steps afterward', () => {
    expect(drawCostForCount(-1)).toBe(0)
    expect(drawCostForCount(0)).toBe(0)
    expect(drawCostForCount(1)).toBe(100)
    expect(drawCostForCount(2)).toBe(200)
    expect(drawCostForCount(3)).toBe(300)
  })

  test('drawsOnDay resets counts across day boundaries', () => {
    expect(drawsOnDay(null, '2026-12-18')).toBe(0)
    expect(drawsOnDay({ utcDay: '2026-12-17', drawsToday: 3, stickIndex: 4 }, '2026-12-18')).toBe(0)
    expect(drawsOnDay({ utcDay: '2026-12-18', drawsToday: 2, stickIndex: 4 }, '2026-12-18')).toBe(2)
  })

  test('applyFortuneDraw grants a free first draw even without a farm wallet, then charges 100, 200, 300', () => {
    const day1 = Date.UTC(2026, 11, 18, 1, 0, 0)
    const first = applyFortuneDraw(null, { uid: 'alice', now: day1, coins: null })
    expect(first.cost).toBe(0)
    expect(first.part.drawsToday).toBe(1)
    expect(first.part.utcDay).toBe('2026-12-18')

    const second = applyFortuneDraw(first.part, { uid: 'alice', now: day1 + 1000, coins: 500 })
    expect(second.cost).toBe(100)
    expect(second.part.drawsToday).toBe(2)
    expect(second.stickIndex).not.toBe(first.stickIndex)

    const third = applyFortuneDraw(second.part, { uid: 'alice', now: day1 + 2000, coins: 400 })
    expect(third.cost).toBe(200)
    expect(third.part.drawsToday).toBe(3)
    expect(third.stickIndex).not.toBe(second.stickIndex)

    const nextDay = applyFortuneDraw(third.part, {
      uid: 'alice',
      now: day1 + 86_400_000,
      coins: null,
    })
    expect(nextDay.cost).toBe(0)
    expect(nextDay.part.drawsToday).toBe(1)
    expect(nextDay.part.utcDay).toBe('2026-12-19')
  })

  test('applyFortuneDraw rejects paid draws when farm wallet is missing or coins are insufficient', () => {
    const day1 = Date.UTC(2026, 11, 18, 1, 0, 0)
    const afterFree = { utcDay: '2026-12-18', drawsToday: 1, stickIndex: 5 }
    expect(() => applyFortuneDraw(afterFree, { uid: 'alice', now: day1, coins: null })).toThrow()
    expect(() => applyFortuneDraw(afterFree, { uid: 'alice', now: day1, coins: 99 })).toThrow()

    const afterSecond = { utcDay: '2026-12-18', drawsToday: 2, stickIndex: 8 }
    expect(() => applyFortuneDraw(afterSecond, { uid: 'alice', now: day1, coins: 199 })).toThrow()
  })
})
