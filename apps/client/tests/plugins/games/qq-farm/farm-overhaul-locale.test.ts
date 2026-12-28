import { describe, expect, test } from 'vitest'
import { CROP_IDS } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import {
  ANIMAL_CATALOG,
  ANIMAL_IDS,
  BYPRODUCT_IDS,
} from '@/plugins/games/qq-farm/model/pasture.catalog.ts'
import { FISH_IDS } from '@/plugins/games/qq-farm/model/pond.catalog.ts'
import { RECIPE_IDS, WORKSHOP_RECIPES } from '@/plugins/games/qq-farm/model/workshop.catalog.ts'
import { GUARD_DOG_IDS } from '@/plugins/games/qq-farm/model/constants.ts'
import { DECORATION_IDS } from '@/plugins/games/qq-farm/model/decorations.catalog.ts'
import { EN } from '@/plugins/games/qq-farm/model/locale-en.catalog.ts'
import { TC } from '@/plugins/games/qq-farm/model/locale-tc.catalog.ts'
import { OVERHAUL_TC } from '@/plugins/games/qq-farm/model/feedback-overhaul-tc.catalog.ts'
import { cropName, farmText } from '@/plugins/games/qq-farm/model/locale.helper.ts'
import { localizeFarmMessage } from '@/plugins/games/qq-farm/model/feedback.helper.ts'

describe('CP-4 complete English and Traditional Chinese catalogs', () => {
  test('all UI keys have matching placeholders and a nonempty translation', () => {
    expect(Object.keys(EN).sort()).toEqual(Object.keys(TC).sort())
    for (const key of Object.keys(EN) as (keyof typeof EN)[]) {
      expect(TC[key].trim().length, key).toBeGreaterThan(0)
      expect((TC[key].match(/\{\w+\}/g) ?? []).sort(), key).toEqual(
        (EN[key].match(/\{\w+\}/g) ?? []).sort(),
      )
    }
  })

  test.each(CROP_IDS)('%s has a real English and Chinese crop name', (id) => {
    expect(cropName('en', id)).toMatch(/[A-Za-z]/)
    expect(cropName('tc', id)).toMatch(/[\u3400-\u9fff]/)
    expect(cropName('tc', id)).not.toMatch(/[A-Za-z]{2,}/)
  })

  test.each([
    ...ANIMAL_IDS,
    'cat',
    ...BYPRODUCT_IDS,
    ...FISH_IDS,
    ...RECIPE_IDS,
    ...GUARD_DOG_IDS,
    ...DECORATION_IDS,
  ] as const)('%s has its own translated catalog name', (id) => {
    expect(farmText('en', id)).not.toBe('')
    expect(farmText('tc', id)).toMatch(/[\u3400-\u9fff]/)
    expect(farmText('tc', id)).not.toMatch(/[A-Za-z]{2,}/)
  })

  test.each(Object.entries(OVERHAUL_TC))(
    'translates the specific outcome: %s',
    (english, chinese) => {
      expect(localizeFarmMessage('en', english)).toBe(english)
      expect(localizeFarmMessage('tc', english)).toBe(chinese)
      expect(localizeFarmMessage('tc', english)).not.toBe(farmText('tc', 'actionFailed'))
    },
  )

  test.each(ANIMAL_IDS)('%s localizes actual adopt and whole-harvest feedback', (id) => {
    expect(localizeFarmMessage('tc', ANIMAL_CATALOG[id].name + ' joined your pasture.')).toBe(
      farmText('tc', 'animalJoined', { name: farmText('tc', id) }),
    )
    expect(localizeFarmMessage('tc', 'Harvested ' + ANIMAL_CATALOG[id].name + '.')).toBe(
      farmText('tc', 'animalHarvested', { name: farmText('tc', id) }),
    )
  })

  test.each(RECIPE_IDS)('%s localizes actual processing and output feedback', (id) => {
    expect(localizeFarmMessage('tc', WORKSHOP_RECIPES[id].name + ' is being prepared.')).toBe(
      farmText('tc', 'preparingProduct', { name: farmText('tc', id) }),
    )
    expect(localizeFarmMessage('tc', '+1 ' + WORKSHOP_RECIPES[id].name)).toBe(
      farmText('tc', 'receivedProduct', { name: farmText('tc', id) }),
    )
  })

  test('batch action feedback preserves the exact counts in Chinese', () => {
    expect(localizeFarmMessage('tc', 'Harvested 18 plots.')).toBe('已收成 18 塊田地。')
    expect(localizeFarmMessage('tc', 'Cleared 6 plots.')).toBe('已清理 6 塊田地。')
    expect(localizeFarmMessage('tc', 'Completed 14 care actions.')).toBe('已完成 14 次照料。')
    expect(localizeFarmMessage('tc', 'Collected 24 pasture items.')).toBe('已收集 24 份牧場產物。')
    expect(
      localizeFarmMessage('tc', 'Collected 24 pasture items. Storage is full for the rest.'),
    ).toBe('已收集 24 份牧場產物，其餘因倉庫已滿未能收集。')
  })
})
