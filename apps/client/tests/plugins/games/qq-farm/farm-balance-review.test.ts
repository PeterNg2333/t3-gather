import { createElement } from 'react'
import { describe, expect, test } from 'vitest'
import { CROP_CATALOG } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import { XP_EXCHANGE } from '@/plugins/games/qq-farm/model/constants.ts'
import { DECORATION_CATALOG } from '@/plugins/games/qq-farm/model/decorations.catalog.ts'
import { SOIL_CATALOG, SOIL_TIER_ORDER } from '@/plugins/games/qq-farm/model/land.catalog.ts'
import { ANIMAL_CATALOG } from '@/plugins/games/qq-farm/model/pasture.catalog.ts'
import { POND_CATALOG } from '@/plugins/games/qq-farm/model/pond.catalog.ts'
import { WORKSHOP_UPGRADES } from '@/plugins/games/qq-farm/model/workshop.catalog.ts'
import { animalPresentation } from '@/plugins/games/qq-farm/scene/farm-world.helper.ts'
import {
  animalAnimation,
  reducedMotionPose,
  restingAnimalPose,
} from '@/plugins/games/qq-farm/scene/animal-animation.helper.ts'
import { FarmPastureView } from '@/plugins/games/qq-farm/overlay/FarmPastureView.tsx'
import { FarmUtilityPanels } from '@/plugins/games/qq-farm/overlay/FarmUtilityPanels.tsx'
import type { FarmRuntime } from '@/plugins/games/qq-farm/farm.sync.ts'
import { act, stockOf } from './farm-overhaul.fixture.ts'
import { overlayFor, renderFarm, stockedRoom } from './farm-ui.fixture.ts'
import { BASE_TIME } from './farm.fixture.ts'

describe('reviewed Farm prices', () => {
  test('every crop pays the same coins-per-XP rate, so XP follows the coin curve', () => {
    for (const crop of Object.values(CROP_CATALOG)) {
      if (crop.id === 'fodder') continue
      const gross = crop.sellPrice * crop.baseYield
      expect(crop.harvestXp, crop.id).toBe(Math.round(gross / XP_EXCHANGE.coinsPerXp))
    }
    expect(CROP_CATALOG.radish.harvestXp).toBe(16)
    expect(CROP_CATALOG.ginseng.harvestXp).toBeGreaterThan(CROP_CATALOG.pumpkin.harvestXp)
  })

  test('fish fry costs 30% of one catch and always leaves a profit', () => {
    for (const fish of Object.values(POND_CATALOG)) {
      const gross = fish.sellPrice * fish.harvestQty
      expect(fish.fryCost, fish.id).toBe(Math.floor(gross * 0.3))
      expect(gross - fish.fryCost, fish.id).toBeGreaterThan(fish.fryCost)
    }
    expect(POND_CATALOG.carp.fryCost).toBe(26)
    expect(POND_CATALOG.arowana.fryCost).toBeLessThan(7000)
  })

  test('upgrades stay ordered and inside the reduced budget', () => {
    expect(WORKSHOP_UPGRADES.map((entry) => entry.cost)).toEqual([
      500, 1500, 4000, 10000, 20000, 40000,
    ])
    expect(SOIL_TIER_ORDER.map((tier) => SOIL_CATALOG[tier].upgradeCost)).toEqual([
      0, 4000, 15000, 40000,
    ])
    const decorations = Object.values(DECORATION_CATALOG)
    for (const entry of decorations) expect(entry.buyXp, entry.id).toBe(entry.cost / 5)
    for (let index = 1; index < decorations.length; index++)
      expect(decorations[index].cost).toBeGreaterThan(decorations[index - 1].cost)
    expect(DECORATION_CATALOG['golden-fountain'].cost).toBe(50000)
  })
})

describe('hungry animals rest instead of freezing', () => {
  test('a resting pose lies down in place and breathes gently', () => {
    const motion = animalPresentation('cow', 'animal-cow', { x: 500, y: 480 })
    const walking = animalAnimation(motion, motion.duration * 300)
    for (const restMs of [0, 600, 1200, 2400, Number.NaN, -50]) {
      const rest = restingAnimalPose(walking, restMs)
      expect(rest).toMatchObject({
        x: walking.x,
        y: walking.y,
        facing: walking.facing,
        frame: 0,
        state: 'sleep',
        sheet: 'action',
        actionPose: 1,
        tilt: 0,
      })
      expect(rest.lift).toBeLessThanOrEqual(0)
      expect(rest.lift).toBeGreaterThanOrEqual(-1.5)
    }
    expect(restingAnimalPose(walking, 1200).lift).toBeLessThan(-1)
  })

  test('reduced motion keeps animals still, lying down only while hungry', () => {
    const motion = animalPresentation('cow', 'cow-1', { x: 300, y: 300 })
    const still = animalAnimation(motion, 0)
    expect(reducedMotionPose(motion, false)).toMatchObject({
      x: still.x,
      y: still.y,
      frame: 0,
      sheet: 'walk',
      tilt: 0,
      lift: 0,
    })
    expect(reducedMotionPose(motion, true)).toMatchObject({
      x: still.x,
      y: still.y,
      state: 'sleep',
      sheet: 'action',
      actionPose: 1,
      tilt: 0,
      lift: 0,
    })
  })

  test('a hungry animal shows the sad-face badge and a resting label', () => {
    let room = stockedRoom()
    stockOf(room).fodder = 0
    stockOf(room).animals = []
    room = act(room, { type: 'buy-animal', species: 'cow' })
    const spec = ANIMAL_CATALOG.cow
    const now = BASE_TIME + spec.growMs + spec.cycleMs
    for (const [locale, label] of [
      ['en', 'Hungry · resting until you add fodder'],
      ['tc', '肚子餓了，正在休息，請補充飼料'],
    ] as const) {
      const { html } = renderFarm(
        locale,
        createElement(FarmPastureView, {
          overlay: overlayFor(room, { panel: 'pasture', now, locale }),
        }),
      )
      expect(html).toContain('data-paused="true"')
      expect(html).toContain('class="farm-hungry-icon"')
      expect(html).toContain(`aria-label="${label}"`)
    }
    room = act(room, { type: 'add-fodder', quantity: 10, source: 'coins' }, now)
    const fed = renderFarm(
      'en',
      createElement(FarmPastureView, { overlay: overlayFor(room, { panel: 'pasture', now }) }),
    ).html
    expect(fed).not.toContain('farm-hungry-icon')
    expect(fed).toContain('data-paused="false"')
  })
})

describe('Farm XP training entry point', () => {
  const runtime = { me: { uid: 'alice' } } as unknown as FarmRuntime

  test('the menu offers Farm training on your own farm only', () => {
    const own = renderFarm(
      'en',
      createElement(FarmUtilityPanels, {
        runtime,
        overlay: overlayFor(stockedRoom(), { panel: 'menu' }),
      }),
    )
    expect(own.text).toContain('Training')
    const visiting = renderFarm(
      'en',
      createElement(FarmUtilityPanels, {
        runtime,
        overlay: overlayFor(stockedRoom(), { panel: 'menu', ownerId: 'bob' }),
      }),
    )
    expect(visiting.text).not.toContain('Training')
  })

  test('the training panel exchanges coins for Farm XP', () => {
    const { text } = renderFarm(
      'tc',
      createElement(FarmUtilityPanels, {
        runtime,
        overlay: overlayFor(stockedRoom(), { panel: 'training', locale: 'tc' }),
      }),
    )
    expect(text).toContain('訓練')
    expect(text).toContain('1 經驗 = 2.5 🪙')
    expect(text).toContain('每 30 分鐘可訓練一次，每日最多 6 次')
  })
})
