import { createElement } from 'react'
import { describe, expect, test } from 'vitest'
import { FarmPondWater } from '@/plugins/games/qq-farm/overlay/FarmPondWater.tsx'
import { FarmTrainingPanel } from '@/plugins/games/qq-farm/overlay/FarmTrainingPanel.tsx'
import { FarmHomeButton } from '@/plugins/games/qq-farm/overlay/FarmHomeButton.tsx'
import { FarmHudBar } from '@/plugins/games/qq-farm/overlay/FarmHudBar.tsx'
import { fishGrowMs } from '@/plugins/games/qq-farm/model/pond.catalog.ts'
import { act, stockOf } from './farm-overhaul.fixture.ts'
import { overlayFor, renderFarm, stockedRoom } from './farm-ui.fixture.ts'
import { BASE_TIME } from './farm.fixture.ts'

describe('Farm pond, home, and training controls', () => {
  test.each(['pasture', 'workshop'] as const)(
    '%s training explains the Farm cap and disables paid XP',
    (domain) => {
      const overlay = overlayFor(stockedRoom())
      const farm = overlay.viewedFarm!
      farm.level = 3
      farm[domain === 'pasture' ? 'pastureProgress' : 'workshopProgress'] = { level: 3, xp: 20 }
      const training = renderFarm('en', createElement(FarmTrainingPanel, { overlay, domain }))
      expect(training.text).toContain(
        `Raise Farm to level 4 before advancing ${domain === 'pasture' ? 'Pasture' : 'Workshop'}.`,
      )
      expect(training.html).toMatch(/<button[^>]*disabled=""/)
      const hud = renderFarm(
        'en',
        createElement(FarmHudBar, {
          myFarm: farm,
          viewedFarm: farm,
          ownerName: 'Alice',
          isOwnFarm: true,
          domain,
          onOpenMenu: () => {},
        }),
      )
      expect(hud.text).toContain('Farm Lv.3 cap')
      const chinese = renderFarm('tc', createElement(FarmTrainingPanel, { overlay, domain }))
      expect(chinese.text).toContain('請先把農場升至等級 4')
    },
  )
  test('shows only real stocked fish and keeps old timers ready', () => {
    const room = stockedRoom()
    stockOf(room).pondSlots = [
      { slot: 0, fishId: 'carp', placedAt: BASE_TIME - 600_000, stolenCount: 0, stolenBySeats: 0 },
    ]
    const { html } = renderFarm(
      'en',
      createElement(FarmPondWater, { overlay: overlayFor(room), onStock: () => {} }),
    )
    expect(html).toContain('data-fish="carp"')
    expect(html).toContain('data-state="ready"')
    expect(html).not.toContain('data-fish="koi"')
    expect(html).toContain('4 fish ready')
    expect(html).toContain('--fish-row:0%')
  })

  test('renders sheet fish with denominator 9 and new fish as standalone swimming images', () => {
    const room = stockedRoom()
    stockOf(room).pondSlots = [
      { slot: 0, fishId: 'clownfish', placedAt: BASE_TIME, stolenCount: 0, stolenBySeats: 0 },
      { slot: 1, fishId: 'seahorse', placedAt: BASE_TIME, stolenCount: 0, stolenBySeats: 0 },
      { slot: 2, fishId: 'whale-shark', placedAt: BASE_TIME, stolenCount: 0, stolenBySeats: 0 },
    ]
    const { html } = renderFarm(
      'en',
      createElement(FarmPondWater, { overlay: overlayFor(room), onStock: () => {} }),
    )
    expect(html).toContain('--fish-row:100%')
    expect(html).toContain('class="farm-pond-swimmer-img"')
    expect(html).toContain('fish-seahorse.webp')
    expect(html).toContain('fish-whale-shark.webp')
  })

  test('keeps a new fish growing for its saved duration and blocks full storage', () => {
    let room = act(stockedRoom(), { type: 'plant-fry', slot: 0, fishId: 'carp' })
    const stock = stockOf(room)
    const fish = stock.pondSlots[0]
    const growMs = fishGrowMs(fish)
    expect(growMs).toBeGreaterThanOrEqual(1_800_000)
    const growing = renderFarm(
      'en',
      createElement(FarmPondWater, {
        overlay: overlayFor(room, { now: BASE_TIME + 600_000 }),
        onStock: () => {},
      }),
    ).html
    expect(growing).toContain('data-state="growing"')
    expect(growing).toContain('aria-disabled="true"')
    room = structuredClone(room)
    room.players.alice.production!.fish.carp = 999
    const full = renderFarm(
      'en',
      createElement(FarmPondWater, {
        overlay: overlayFor(room, { now: BASE_TIME + growMs }),
        onStock: () => {},
      }),
    ).html
    expect(full).toContain('data-state="ready"')
    expect(full).toContain('aria-disabled="true"')
  })

  test('training shows matching costs and owner permission', () => {
    const room = stockedRoom()
    const farm = room.players.alice
    farm.pastureProgress = { level: 1, xp: 0 }
    const first = renderFarm(
      'en',
      createElement(FarmTrainingPanel, { overlay: overlayFor(room), domain: 'pasture' }),
    )
    expect(first.text).toContain('1 XP = 1 coin + 1 coin of crops')
    expect(first.text).not.toContain('sessions')
    const farmPanel = renderFarm(
      'tc',
      createElement(FarmTrainingPanel, { overlay: overlayFor(room), domain: 'farm' }),
    )
    expect(farmPanel.text).toContain('農場等級')
    expect(farmPanel.text).toContain('1 經驗 = 1 金幣')
    expect(farmPanel.html).toContain('type="number"')
    const visiting = renderFarm(
      'en',
      createElement(FarmTrainingPanel, {
        overlay: overlayFor(room, { ownerId: 'bob' }),
        domain: 'pasture',
      }),
    )
    expect(visiting.text).toContain('Use this tool on your own farm.')
  })

  test.each([
    { width: 1440, height: 900 },
    { width: 900, height: 500 },
    { width: 640, height: 480 },
    { width: 390, height: 320 },
  ])('places the external home control inside $width x $height', (size) => {
    const overlay = overlayFor(stockedRoom(), { ownerId: 'bob', panel: 'pasture' })
    overlay.size = size
    const html = renderFarm('en', createElement(FarmHomeButton, { overlay, me: 'alice' })).html
    expect(html).toContain('aria-label="Back to my farm"')
    const left = Number(html.match(/left:([\d.]+)px/)?.[1])
    const top = Number(html.match(/top:([\d.]+)px/)?.[1])
    expect(left).toBeGreaterThanOrEqual(0)
    expect(left + (size.width < 640 ? 48 : 64)).toBeLessThanOrEqual(size.width)
    expect(top).toBeGreaterThanOrEqual(0)
    expect(top + 64).toBeLessThanOrEqual(size.height)
    expect(html).not.toContain('inert=""')
  })
})
