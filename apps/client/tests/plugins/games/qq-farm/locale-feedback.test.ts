import { afterEach, describe, expect, test, vi } from 'vitest'
import { CROP_CATALOG } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import { feedbackText, localizeFarmMessage } from '@/plugins/games/qq-farm/model/feedback.helper.ts'
import {
  cropName,
  farmDuration,
  farmBalance,
  farmText,
  readFarmLocale,
  saveFarmLocale,
  soilName,
  toolName,
} from '@/plugins/games/qq-farm/model/locale.helper.ts'

afterEach(() => vi.unstubAllGlobals())

describe('farm language resources', () => {
  test('shows ordinary spending exactly and keeps very large balances compact', () => {
    for (const locale of ['en', 'tc'] as const) {
      expect(farmBalance(locale, 30_000)).toBe('30,000')
      expect(farmBalance(locale, 29_500)).toBe('29,500')
      expect(farmBalance(locale, 0)).toBe('0')
      expect(farmBalance(locale, 1_000_000_000).length).toBeLessThanOrEqual(7)
    }
  })
  test('defaults to English and preserves template placeholders', () => {
    vi.stubGlobal('localStorage', undefined)
    expect(readFarmLocale()).toBe('en')
    expect(farmText('en', 'visiting', { name: 'Alice' })).toBe('Visiting Alice')
    expect(farmText('tc', 'visiting', { name: 'Alice' })).toBe('正在探訪 Alice')
    expect(farmText('tc', 'season', { n: 2 })).toBe('第 2/{total} 次收成')
    expect(cropName('en', 'radish')).toBe('White Radish')
    expect(cropName('tc', 'radish')).toBe('白蘿蔔')
    expect(soilName('tc', 'red')).toBe('紅土地')
    expect(toolName('en', 'fertilize-fast')).toBe('Fast fertilizer')
    expect(toolName('tc', 'shovel')).toBe('翻土')
  })

  test('persists the chosen locale and tolerates unavailable storage', () => {
    let value: string | null = null
    vi.stubGlobal('localStorage', {
      getItem: () => value,
      setItem: (_key: string, locale: string) => {
        value = locale
      },
    })
    saveFarmLocale('tc')
    expect(readFarmLocale()).toBe('tc')
    saveFarmLocale('en')
    expect(readFarmLocale()).toBe('en')
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
    })
    expect(readFarmLocale()).toBe('en')
    expect(() => saveFarmLocale('tc')).not.toThrow()
  })

  test('formats durations with the same rounding in both languages', () => {
    expect(farmDuration('en', 0)).toBe('1m')
    expect(farmDuration('tc', 0)).toBe('1 分')
    expect(farmDuration('en', 3_600_000)).toBe('1h')
    expect(farmDuration('tc', 3_600_000)).toBe('1 小時')
    expect(farmDuration('en', 3_600_001)).toBe('1h 1m')
    expect(farmDuration('tc', 3_600_001)).toBe('1 小時 1 分')
  })
})

describe('localized farm feedback', () => {
  test('preserves harvest, sale, dog-bite, and ordinary success details', () => {
    expect(
      feedbackText(
        'tc',
        { type: 'harvest', plotIndex: 0 },
        { message: 'Harvested', tone: 'success', floatingText: '+2 White Radish!' },
      ),
    ).toBe('收成已放入倉庫！ +2 白蘿蔔')
    expect(
      feedbackText(
        'en',
        { type: 'steal', ownerId: 'bob', plotIndex: 0 },
        { message: 'Stolen', tone: 'success', floatingText: 'Stole 2 Carrot!' },
      ),
    ).toBe('Crop collected! 2 Carrot')
    expect(
      feedbackText('tc', { type: 'sell-all' }, { message: 'Sold +123 coins', tone: 'success' }),
    ).toBe('收成已出售！ +123 金幣')
    expect(
      feedbackText(
        'en',
        { type: 'sell-crop', cropId: 'radish' },
        { message: 'Sold', tone: 'success' },
      ),
    ).toBe('Harvest sold! +0 coins')
    expect(
      feedbackText(
        'tc',
        { type: 'steal', ownerId: 'bob', plotIndex: 0 },
        { message: 'Caught', tone: 'warning', bittenByDog: true, floatingText: 'Bitten! -12c' },
      ),
    ).toBe('被守衛犬抓到了！  -12 金幣')
    expect(
      feedbackText(
        'en',
        { type: 'plant', plotIndex: 0, cropId: 'radish' },
        { message: 'Planted', tone: 'success' },
      ),
    ).toBe('Planted! +2 XP')
    expect(feedbackText('tc', { type: 'join' }, { message: 'Farm ready.', tone: 'info' })).toBe(
      '農場準備好了。',
    )
  })

  test('keeps exact errors before more general pattern matches', () => {
    expect(localizeFarmMessage('tc', 'This plot does not need water right now.')).toBe(
      '這塊田地暫時不需要澆水。',
    )
    expect(localizeFarmMessage('tc', 'You already played a prank on this plot.')).toBe(
      '你已經在這塊田地惡作劇過。',
    )
    expect(localizeFarmMessage('en', 'Unknown English detail')).toBe('Unknown English detail')
    expect(localizeFarmMessage('tc', 'Unknown English detail')).toBe('未能完成操作，請再試一次。')
  })

  test('localizes the five crop-specific message shapes', () => {
    expect(localizeFarmMessage('tc', 'White Radish is still growing.')).toBe('白蘿蔔仍在成長中。')
    expect(localizeFarmMessage('tc', 'Sweet Corn unlocks at Lv.3')).toBe(
      `甜玉米需要農場等級 ${CROP_CATALOG.corn.unlockLevel}。`,
    )
    expect(localizeFarmMessage('tc', 'Watermelon requires Red Soil')).toBe('西瓜需要更高級的土壤。')
    expect(localizeFarmMessage('tc', 'Not enough Carrot seeds')).toBe('紅蘿蔔種子或金幣不足。')
    expect(localizeFarmMessage('tc', 'No Golden Rose in barn')).toBe('倉庫沒有金玫瑰。')
  })

  test.each([
    ['Need 12 coins before planting', '需要 12 金幣。'],
    ['Need 3 T3 Vouchers', '需要 3 張 T3 禮券。'],
    ['Soil requires Farm Lv.9', '需要農場等級 9，或使用 T3 禮券提早解鎖。'],
    ['Expand plot #7 first before planting', '請先解鎖田地 7。'],
    ['Next T3 Voucher ready soon', '繼續使用已連結的 T3，即可累積下一張禮券。'],
    ['Daily T3 Voucher cap reached', '今天的 T3 禮券已達上限。'],
    ['Claimed +3 T3 Vouchers', '已獲得 3 張 T3 禮券！'],
    ['Claimed +voucher', '已獲得  張 T3 禮券！'],
    ['Buy Dog Food first', '狗糧不足，請到市集購買。'],
    ['Too many weeds here', '這塊田地目前不能再進行此惡作劇。'],
  ])('localizes patterned status: %s', (message, expected) => {
    expect(localizeFarmMessage('tc', message)).toBe(expected)
  })
})
