import { createElement } from 'react'
import { describe, expect, test } from 'vitest'
import { FarmToolDock } from '@/plugins/games/qq-farm/overlay/FarmToolDock.tsx'
import { FarmPondContents } from '@/plugins/games/qq-farm/overlay/FarmPondModal.tsx'
import { FarmHudBar } from '@/plugins/games/qq-farm/overlay/FarmHudBar.tsx'
import { FarmToolsModal } from '@/plugins/games/qq-farm/overlay/FarmToolsModal.tsx'
import { FarmPastureShopModal } from '@/plugins/games/qq-farm/overlay/FarmPastureShopModal.tsx'
import { FarmAnimalCare } from '@/plugins/games/qq-farm/overlay/FarmPastureContext.tsx'
import { FarmWorkshopRecipe } from '@/plugins/games/qq-farm/overlay/FarmWorkshopRecipe.tsx'
import { projectProduction } from '@/plugins/games/qq-farm/model/production-view.helper.ts'
import { overlayFor, renderFarm, stockedRoom, populatedRoom } from './farm-ui.fixture.ts'
import { alice, bob } from './farm.fixture.ts'

describe('Farm controls stay understandable without opening the shop', () => {
  test('pasture visitors collect produce and see why the owner reserve cannot be taken', () => {
    const overlay = overlayFor(populatedRoom(), { actorId: bob.uid, ownerId: alice.uid })
    const stock = projectProduction(overlay.viewedFarm, overlay.now)
    const animal = stock.animals[0]
    animal.readyBatches = 1
    animal.cyclesDone = 1
    const available = renderFarm('tc', createElement(FarmAnimalCare, { overlay, stock, animal }))
    expect(available.text).toContain('收取產物')
    expect(available.text).not.toContain('偷菜')
    expect(available.html).not.toContain('disabled=""')
    animal.stolenCount = 1
    animal.stolenBySeats = 1
    const reserved = renderFarm('tc', createElement(FarmAnimalCare, { overlay, stock, animal }))
    expect(reserved.html).toContain('disabled=""')
    expect(reserved.text).toContain('餘下產物留給主人')
    animal.readyBatches = 0
    const empty = renderFarm('en', createElement(FarmAnimalCare, { overlay, stock, animal }))
    expect(empty.text).not.toContain('already been shared')
  })
  test('keeps the nine original tools in order without Auto or More substitutes', () => {
    const { html, text } = renderFarm(
      'en',
      createElement(FarmToolDock, { overlay: overlayFor(stockedRoom()) }),
    )
    expect(
      [...html.matchAll(/<button[^>]*aria-label="([^"]+)"/g)].map((match) => match[1]),
    ).toEqual([
      'Shovel',
      'Backpack',
      'Water',
      'Spray',
      'Weed',
      'Harvest',
      'Harvest all',
      'Warehouse',
      'Toolbox',
    ])
    expect(text).not.toContain('Auto')
    expect(text).not.toContain('Care for all')
    expect(html).not.toContain('<summary')
    expect(html).not.toContain('More')
    expect(html).not.toContain('aria-label="Friends"')
    expect(html).not.toContain('aria-label="Market"')
    expect(html).toContain('farm-classic-tools-track')
  })

  test('keeps the original nine Traditional Chinese labels while visiting or using a narrow frame', () => {
    const overlay = overlayFor(stockedRoom(), { ownerId: 'bob' })
    overlay.size = { width: 390, height: 219 }
    const { html } = renderFarm('tc', createElement(FarmToolDock, { overlay }))
    expect(
      [...html.matchAll(/<button[^>]*aria-label="([^"]+)"/g)].map((match) => match[1]),
    ).toEqual(['鏟地', '背包', '澆水', '除蟲', '除草', '收穫', '全收', '倉庫', '工具箱'])
    expect(html).not.toContain('<summary')
  })

  test('keeps care and clearing batches available in the toolbox instead of adding toolbar items', () => {
    const overlay = overlayFor(stockedRoom())
    const { text, html } = renderFarm(
      'en',
      createElement(FarmToolsModal, {
        farm: overlay.myFarm,
        own: true,
        onSelect: overlay.selectTool,
        onMarket: () => overlay.open('shop'),
        onClose: overlay.close,
        batchActions: {
          busy: false,
          careCount: 0,
          clearCount: 0,
          onCare: () => {},
          onClear: () => {},
        },
      }),
    )
    expect(text).toContain('Care for all')
    expect(text).toContain('Clear withered plots')
    expect(html).toMatch(/data-batch="care"[^>]*disabled=""/)
    expect(html).toMatch(/data-batch="clear"[^>]*disabled=""/)
  })

  test('separates the live pond, nursery, storage, and upgrades', () => {
    const { html, text } = renderFarm(
      'en',
      createElement(FarmPondContents, { overlay: overlayFor(stockedRoom()) }),
    )
    expect(text).toContain('Fish nursery')
    expect(text).toContain('Fish storage')
    expect(text).toContain('farm level')
    expect(html).toContain('farm-pond-water')
    expect(html).not.toContain('farm-fish-catalog')
    expect(html).not.toContain('farm-fish-stock')
    const nursery = renderFarm(
      'en',
      createElement(FarmPondContents, {
        overlay: overlayFor(stockedRoom()),
        initialTab: 'nursery',
      }),
    ).html
    expect(nursery).toContain('farm-fish-catalog')
    expect(nursery).not.toContain('farm-pond-water')
    expect(nursery).not.toContain('farm-fish-stock')
  })

  test('a high farm level cannot bypass the displayed pasture or workshop gates', () => {
    const overlay = overlayFor(stockedRoom())
    const farm = overlay.viewedFarm!
    farm.level = 30
    farm.pastureProgress = { level: 1, xp: 7 }
    farm.workshopProgress = { level: 1, xp: 11 }
    const stock = projectProduction(farm, overlay.now)
    stock.workshop = 6
    const shop = renderFarm('en', createElement(FarmPastureShopModal, { overlay, stock })).html
    const hen = shop.match(/data-species="chicken"([\s\S]*?)<\/article>/)?.[1] ?? ''
    const swan = shop.match(/data-species="swan"([\s\S]*?)<\/article>/)?.[1] ?? ''
    expect(hen).not.toContain('aria-disabled="true"')
    expect(swan).toContain('aria-disabled="true"')
    expect(swan).toContain('Requires Pasture level')
    const recipe = renderFarm(
      'en',
      createElement(FarmWorkshopRecipe, {
        overlay,
        stock,
        id: 'royal-feast',
        slot: 0,
      }),
    )
    expect(recipe.html).toContain('disabled=""')
    expect(recipe.text).toContain('Workshop level')
    const hud = renderFarm(
      'en',
      createElement(FarmHudBar, {
        myFarm: farm,
        viewedFarm: farm,
        ownerName: 'Alice',
        isOwnFarm: true,
        domain: 'pasture',
        onOpenMenu: () => {},
        onOpenRewards: () => {},
      }),
    )
    expect(hud.text).toContain('Pasture level 1')
    expect(hud.text).toContain('7 /')
    expect(hud.text).not.toContain('Farm level 30')
  })
})
