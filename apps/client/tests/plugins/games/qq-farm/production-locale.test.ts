import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, test } from 'vitest'
import { farmText, type FarmLocale } from '@/plugins/games/qq-farm/model/locale.helper.ts'
import { EN } from '@/plugins/games/qq-farm/model/locale-en.catalog.ts'
import { TC } from '@/plugins/games/qq-farm/model/locale-tc.catalog.ts'
import { createProduction } from '@/plugins/games/qq-farm/model/production.catalog.ts'
import { localizeFarmMessage } from '@/plugins/games/qq-farm/model/feedback.helper.ts'
import type { ActivityKind, FarmProduction } from '@/plugins/games/qq-farm/model/types.ts'
import { FarmLocaleContext } from '@/plugins/games/qq-farm/overlay/locale.context.ts'
import { FarmProductionScene } from '@/plugins/games/qq-farm/overlay/FarmProductionScene.tsx'
import { FarmProductionPanels } from '@/plugins/games/qq-farm/overlay/FarmProductionPanels.tsx'
import { FarmAnimalCare, FarmCatCare } from '@/plugins/games/qq-farm/overlay/FarmPastureContext.tsx'
import { FarmMachineContext } from '@/plugins/games/qq-farm/overlay/FarmWorkshopRecipe.tsx'
import { projectProduction } from '@/plugins/games/qq-farm/model/production-view.helper.ts'
import { ANIMAL_CATALOG } from '@/plugins/games/qq-farm/model/pasture.catalog.ts'
import { farmNoticeText } from '@/plugins/games/qq-farm/overlay/farm-notice.helper.ts'
import type { FarmOverlayModel } from '@/plugins/games/qq-farm/overlay/farm-overlay.hooks.ts'
import { alice, BASE_TIME, seedRoomWithPlayers } from './farm.fixture.ts'

const renderFarm = (locale: FarmLocale, element: ReactElement) => {
  const html = renderToStaticMarkup(
    createElement(FarmLocaleContext.Provider, { value: locale }, element),
  )
  return { html, text: html.replace(/<[^>]+>/g, ' ') }
}

const overlayFor = (
  panel: 'pasture' | 'workshop' | 'pond' | 'decorations' | 'entry-summary',
  production: FarmProduction = createProduction(),
): FarmOverlayModel => {
  const farm = seedRoomWithPlayers(alice).players.alice
  farm.level = 8
  farm.production = production
  return {
    panel: { name: panel },
    viewedFarm: farm,
    own: true,
    now: BASE_TIME,
    snapshot: {
      busy: false,
      entrySummary: {
        visitors: 3,
        entries: (
          ['visit', 'steal', 'animal', 'process', 'fish', 'decoration'] as ActivityKind[]
        ).map((kind) => ({
          id: kind,
          actorName: '小林',
          kind,
          message: 'Untranslated raw server text',
        })),
      },
    },
    dispatch: () => {},
    close: () => {},
    open: () => {},
  } as unknown as FarmOverlayModel
}

describe('farm production language coverage', () => {
  test('keeps the visitor name and action in one complete translated sentence', () => {
    const rendered = renderFarm(
      'en',
      createElement(FarmProductionPanels, { overlay: overlayFor('entry-summary') }),
    )
    expect(rendered.text).toContain('小林 visited your farm.')
  })
  test('keeps English and Traditional Chinese keys and placeholders in sync', () => {
    expect(Object.keys(TC).sort()).toEqual(Object.keys(EN).sort())
    for (const key of Object.keys(EN) as (keyof typeof EN)[]) {
      const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort()
      expect(placeholders(TC[key]), key).toEqual(placeholders(EN[key]))
      expect(farmText('tc', key), key).not.toBe('')
    }
  })

  test.each(['pasture', 'workshop'] as const)(
    'renders the complete %s scene in Traditional Chinese',
    (panel) => {
      const overlay = overlayFor(panel)
      const rendered = renderFarm('tc', createElement(FarmProductionScene, { overlay }))
      expect(rendered.html).toContain(`aria-label="${panel === 'pasture' ? '牧場' : '加工坊'}"`)
      expect(rendered.text).toContain('返回農場')
      expect(rendered.html).toContain(
        panel === 'pasture' ? 'aria-label="棚"' : 'aria-label="機台 1 · 未解鎖"',
      )
      expect(rendered.text).not.toMatch(/[A-Za-z]{2,}/)
    },
  )

  test('localizes owned-animal countdowns, working batches and ready collections', () => {
    const stock = {
      ...createProduction(),
      cow: true,
      cat: true,
      fedUntil: BASE_TIME + 3_600_000,
      milkReadyAt: BASE_TIME + 60_000,
      catPettedAt: BASE_TIME,
      workshop: 2,
      job: { recipeId: 'cream' as const, readyAt: BASE_TIME + 60_000 },
    }
    const pastureOverlay = overlayFor('pasture', stock)
    const projected = projectProduction(pastureOverlay.viewedFarm, BASE_TIME)
    const cow = projected.animals[0]
    cow.timingVersion = 2
    cow.fedMs = ANIMAL_CATALOG.cow.cycleMs - 60_000
    const pasture = renderFarm(
      'tc',
      createElement(
        'div',
        null,
        createElement(FarmAnimalCare, { overlay: pastureOverlay, stock: projected, animal: cow }),
        createElement(FarmCatCare, { overlay: pastureOverlay, stock: projected }),
      ),
    )
    expect(pasture.text).toContain('下次產出：1 分')
    expect(pasture.text).toContain('下次互動：5 分')
    expect(pasture.text).not.toMatch(/[A-Za-z]{2,}/)
    const workshop = renderFarm(
      'tc',
      createElement(FarmMachineContext, {
        overlay: overlayFor('workshop', stock),
        stock: projectProduction(overlayFor('workshop', stock).viewedFarm, BASE_TIME),
        slot: 0,
      }),
    )
    expect(workshop.text).toContain('加工中 · 1 分')
    expect(workshop.text).not.toMatch(/[A-Za-z]{2,}/)
    stock.job.readyAt = BASE_TIME
    const ready = renderFarm(
      'tc',
      createElement(FarmMachineContext, {
        overlay: overlayFor('workshop', stock),
        stock: projectProduction(overlayFor('workshop', stock).viewedFarm, BASE_TIME),
        slot: 0,
      }),
    )
    expect(ready.text).toContain('加工完成，可以領取了')
  })

  test.each(['pond', 'decorations', 'entry-summary'] as const)(
    'localizes the %s panel and stored activity',
    (panel) => {
      const rendered = renderFarm(
        'tc',
        createElement(FarmProductionPanels, { overlay: overlayFor(panel) }),
      )
      expect(rendered.html).toContain('aria-label="關閉"')
      expect(rendered.text).not.toMatch(/[A-Za-z]{2,}/)
      if (panel === 'entry-summary') {
        expect(rendered.text).toContain('上次離開後共有 3 次探訪。')
        expect(rendered.text).toContain('偷了作物')
        expect(rendered.text).toContain('小林')
      }
    },
  )

  test('preserves English as the default scene language', () => {
    const rendered = renderToStaticMarkup(
      createElement(FarmProductionScene, { overlay: overlayFor('workshop') }),
    )
    expect(rendered).toContain('Back to Farm')
    expect(rendered).toContain('aria-label="Machine 1 · Locked"')
    expect(rendered).not.toContain('加工坊')
  })

  test.each([
    ['A cow joined your pasture!', '乳牛加入了你的牧場！'],
    ['Cow fed. Milk will be ready in 15 minutes.', '乳牛吃飽了，15 分鐘後可收集牛奶。'],
    ['+1 fresh milk', '+1 份新鮮牛奶'],
    ['Fresh Cream is being prepared.', '正在製作鮮奶油。'],
    ['+1 Strawberry Jam', '+1 份草莓果醬'],
    ['Workshop level 2 unlocked.', '加工坊已解鎖第 2 級。'],
    ['✨ Caught a Golden Koi!', '✨ 釣到了黃金錦鯉！'],
    ['Golden Gazebo added to your farm.', '已在農場擺放黃金涼亭。'],
    ['Sold produce for 240 coins.', '產品已出售，獲得 240 金幣。'],
    ['Not enough crops in your barn.', '倉庫裡的作物不足。'],
    ['The pond needs a rest. Try again in a few minutes.', '池塘需要休息，請過幾分鐘再來。'],
    ['Unlocks at Farm Lv.5.', '需要農場等級 5。'],
  ])('localizes production feedback: %s', (message, expected) => {
    expect(localizeFarmMessage('tc', message)).toBe(expected)
    expect(localizeFarmMessage('en', message)).toBe(message)
  })

  test('localizes invitations containing Chinese player names before preserving localized notices', () => {
    expect(farmNoticeText('tc', { message: 'Invited 小林!', tone: 'success' })).toBe(
      '已邀請 小林！',
    )
    expect(farmNoticeText('tc', { message: '已邀請 小林！', tone: 'success' })).toBe(
      '已邀請 小林！',
    )
    expect(farmNoticeText('tc', { message: 'Visiting a teammate’s farm.', tone: 'info' })).toBe(
      '正在探訪隊友的農場。',
    )
  })
})
