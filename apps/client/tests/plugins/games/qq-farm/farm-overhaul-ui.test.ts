import { createElement } from 'react'
import { describe, expect, test } from 'vitest'
import { ANIMAL_CATALOG, ANIMAL_IDS } from '@/plugins/games/qq-farm/model/pasture.catalog.ts'
import { DECORATION_IDS } from '@/plugins/games/qq-farm/model/decorations.catalog.ts'
import { FISH_IDS, POND_CATALOG } from '@/plugins/games/qq-farm/model/pond.catalog.ts'
import { RECIPE_IDS, WORKSHOP_RECIPES } from '@/plugins/games/qq-farm/model/workshop.catalog.ts'
import { farmText } from '@/plugins/games/qq-farm/model/locale.helper.ts'
import {
  projectProduction,
  outputHeld,
} from '@/plugins/games/qq-farm/model/production-view.helper.ts'
import { FarmProductionScene } from '@/plugins/games/qq-farm/overlay/FarmProductionScene.tsx'
import {
  FarmWorkshopRecipe,
  FarmMachineContext,
  FarmRecipePicker,
} from '@/plugins/games/qq-farm/overlay/FarmWorkshopRecipe.tsx'
import {
  FarmAnimalCare,
  FarmCatCare,
  FarmPastureStock,
} from '@/plugins/games/qq-farm/overlay/FarmPastureContext.tsx'
import { FarmPastureShopModal } from '@/plugins/games/qq-farm/overlay/FarmPastureShopModal.tsx'
import { FarmFodderControls } from '@/plugins/games/qq-farm/overlay/FarmFodderControls.tsx'
import { FarmPondContents } from '@/plugins/games/qq-farm/overlay/FarmPondModal.tsx'
import { FarmOrdersPanel } from '@/plugins/games/qq-farm/overlay/FarmOrdersPanel.tsx'
import { FarmToolDock } from '@/plugins/games/qq-farm/overlay/FarmToolDock.tsx'
import { FarmDailyContents } from '@/plugins/games/qq-farm/overlay/FarmDailyModal.tsx'
import { FarmBookContents } from '@/plugins/games/qq-farm/overlay/FarmBookModal.tsx'
import { FarmDogModal } from '@/plugins/games/qq-farm/overlay/FarmDogModal.tsx'
import { FarmDecorations } from '@/plugins/games/qq-farm/overlay/FarmDecorations.tsx'
import { FarmWorkshopStock } from '@/plugins/games/qq-farm/overlay/FarmWorkshopStock.tsx'
import { FarmProductionContext } from '@/plugins/games/qq-farm/overlay/FarmProductionContext.tsx'
import { FarmFriendRail } from '@/plugins/games/qq-farm/overlay/FarmFriendRail.tsx'
import { FarmSeedsPanel } from '@/plugins/games/qq-farm/overlay/FarmSeedsPanel.tsx'
import { FarmHudBar } from '@/plugins/games/qq-farm/overlay/FarmHudBar.tsx'
import { FarmBuildings } from '@/plugins/games/qq-farm/overlay/FarmBuildings.tsx'
import { ordersFor } from '@/plugins/games/qq-farm/model/orders.helper.ts'
import { BASE_TIME, alice, bob } from './farm.fixture.ts'
import { act, readyPasture, stockOf } from './farm-overhaul.fixture.ts'
import {
  overlayFor,
  populatedRoom,
  renderFarm,
  provisionRecipe,
  stockedRoom,
} from './farm-ui.fixture.ts'

const disabledButtons = (html: string): number =>
  (html.match(/<button[^>]* disabled=""/g) ?? []).length

describe('CP-4 production scenes use the real catalogs and game actions', () => {
  test.each(['en', 'tc'] as const)(
    'renders twelve separate animals plus cat and six physical machines in %s',
    (locale) => {
      const room = populatedRoom()
      const pasture = renderFarm(
        locale,
        createElement(FarmProductionScene, {
          overlay: overlayFor(room, { panel: 'pasture', locale }),
        }),
      )
      for (const id of ANIMAL_IDS.slice(0, 12))
        expect(pasture.html).toContain(`data-species="${id}"`)
      expect(pasture.html.match(/data-species=/g) ?? []).toHaveLength(12)
      expect(pasture.html).toContain('actor-cat.webp')
      const cat = pasture.html.match(/<button[^>]*farm-pasture-cat[^>]*>([\s\S]*?)<\/button>/)?.[1]
      expect(cat).toBeDefined()
      expect(cat).not.toContain('farm-small-bubble')
      expect(pasture.text).toContain(
        farmText(locale, 'enclosureCapacity', {
          name: farmText(locale, 'pen'),
          used: 6,
          capacity: 6,
        }),
      )
      expect(pasture.text).toContain(
        farmText(locale, 'enclosureCapacity', {
          name: farmText(locale, 'nest'),
          used: 6,
          capacity: 6,
        }),
      )
      const workshop = renderFarm(
        locale,
        createElement(FarmProductionScene, {
          overlay: overlayFor(room, { panel: 'workshop', locale }),
        }),
      )
      expect(workshop.html.match(/data-machine=/g) ?? []).toHaveLength(8)
      expect(workshop.html.match(/data-state="idle"/g) ?? []).toHaveLength(6)
      expect(workshop.html).toContain('workshop-scene-v2.webp')
      expect(workshop.html).toContain(farmText(locale, 'hotOrders'))
      if (locale === 'tc') {
        expect(pasture.text).not.toMatch(/[A-Za-z]{2,}/)
        expect(workshop.text).not.toMatch(/[A-Za-z]{2,}/)
      }
    },
  )

  test.each(ANIMAL_IDS)(
    '%s exposes collection and whole harvest only at the right lifecycle stage',
    (species) => {
      let room = stockedRoom()
      room = act(room, { type: 'buy-animal', species })
      const spec = ANIMAL_CATALOG[species]
      const renderCare = (now: number) => {
        const overlay = overlayFor(room, { now })
        const stock = projectProduction(overlay.viewedFarm, now)
        return renderFarm(
          'tc',
          createElement(FarmAnimalCare, { overlay, stock, animal: stock.animals[0] }),
        )
      }
      expect(renderCare(BASE_TIME).text).toContain('幼崽')
      expect(disabledButtons(renderCare(BASE_TIME).html)).toBe(1)
      const growingAt = BASE_TIME + spec.growMs * 0.5
      expect(renderCare(growingAt).text).toContain('成長中')
      const readyAt = BASE_TIME + spec.growMs + spec.cycleMs
      expect(disabledButtons(renderCare(readyAt).html)).toBe(0)
      room = act(room, { type: 'collect-pasture', animalId: stockOf(room).animals[0].id }, readyAt)
      const finishedAt = BASE_TIME + spec.growMs + spec.cycleMs * spec.maxCycles
      room = act(
        room,
        { type: 'collect-pasture', animalId: stockOf(room).animals[0].id },
        finishedAt,
      )
      expect(renderCare(finishedAt).text).toContain('整隻收成')
      room = act(
        room,
        { type: 'harvest-animal', animalId: stockOf(room).animals[0].id },
        finishedAt,
      )
      expect(stockOf(room).animals).toHaveLength(0)
    },
  )

  test.each(RECIPE_IDS)(
    '%s renders translated ingredients and collects the actual recipe output',
    (id) => {
      let room = populatedRoom()
      const recipe = WORKSHOP_RECIPES[id]
      stockOf(room).workshop = Math.max(stockOf(room).workshop, recipe.workshop)
      provisionRecipe(room, id)
      const overlay = overlayFor(room)
      const stock = projectProduction(overlay.myFarm, BASE_TIME)
      const before = outputHeld(overlay.myFarm, stock, recipe)
      for (const locale of ['en', 'tc'] as const) {
        const rendered = renderFarm(
          locale,
          createElement(FarmWorkshopRecipe, { overlay, stock, id, slot: 0 }),
        )
        expect(rendered.text).toContain(farmText(locale, id))
        expect(disabledButtons(rendered.html)).toBe(0)
        if (locale === 'tc') expect(rendered.text).not.toMatch(/[A-Za-z]{2,}/)
      }
      room = act(room, { type: 'start-machine', slot: 0, recipeId: id })
      const now = BASE_TIME + recipe.durationMs
      const ready = overlayFor(room, { now })
      const rendered = renderFarm(
        'tc',
        createElement(FarmMachineContext, {
          overlay: ready,
          stock: projectProduction(ready.myFarm, now),
          slot: 0,
        }),
      )
      expect(rendered.text).toContain('加工完成，可以領取了')
      expect(disabledButtons(rendered.html)).toBe(0)
      room = act(room, { type: 'collect-machine', slot: 0 }, now)
      expect(outputHeld(room.players.alice, stockOf(room), recipe)).toBe(
        before + recipe.output.quantity,
      )
    },
  )

  test('six busy machines show independent ready and running states and all three recipe tabs', () => {
    let room = populatedRoom()
    for (let slot = 0; slot < 6; slot++) {
      provisionRecipe(room, RECIPE_IDS[slot])
      room = act(room, { type: 'start-machine', slot, recipeId: RECIPE_IDS[slot] })
    }
    const now = BASE_TIME + WORKSHOP_RECIPES[RECIPE_IDS[0]].durationMs
    const overlay = overlayFor(room, { panel: 'workshop', now })
    const html = renderFarm('tc', createElement(FarmProductionScene, { overlay })).html
    expect(html).toContain('data-state="ready"')
    expect(html).toContain('data-state="running"')
    const tabs = renderFarm(
      'tc',
      createElement(FarmRecipePicker, {
        overlay,
        stock: projectProduction(overlay.myFarm, now),
        slot: 0,
      }),
    )
    for (const name of ['合成種子', '加工道具', '加工成品']) expect(tabs.text).toContain(name)
  })

  test.each(FISH_IDS)(
    '%s appears in the pond and a reserved scoop is disabled after a visitor takes it',
    (fishId) => {
      let room = populatedRoom()
      const slot = 0
      stockOf(room).pondSlots[slot].fishId = fishId
      stockOf(room).pondSlots = stockOf(room).pondSlots.slice(0, 1)
      const now = BASE_TIME + POND_CATALOG[fishId].growMs
      const owner = overlayFor(room, { now })
      const pond = renderFarm('tc', createElement(FarmPondContents, { overlay: owner }))
      expect(pond.html).toContain(`data-fish="${fishId}"`)
      expect(pond.html).toContain(`fish-${fishId}.webp`)
      room = act(room, { type: 'steal-fish', ownerId: alice.uid, slot }, now, bob)
      expect(room.players.bob.production?.fish[fishId]).toBe(1)
      const visitor = renderFarm(
        'tc',
        createElement(FarmPondContents, {
          overlay: overlayFor(room, { actorId: bob.uid, ownerId: alice.uid, now }),
        }),
      )
      expect(visitor.html).toMatch(/<button[^>]*class="farm-pond-fish"[^>]*aria-disabled="true"/)
      expect(() => act(room, { type: 'steal-fish', ownerId: alice.uid, slot }, now, bob)).toThrow()
    },
  )

  test('the orders panel uses the same deterministic board identity and rejects a replay', () => {
    let room = populatedRoom()
    const order = ordersFor(room.players.alice, BASE_TIME)[0]
    for (const item of order.ingredients) {
      const stock = stockOf(room)
      if (item.kind === 'fish') stock.fish[item.id] = 100
      if (item.kind === 'product') stock.products[item.id] = 100
    }
    const overlay = overlayFor(room)
    const rendered = renderFarm(
      'tc',
      createElement(FarmOrdersPanel, {
        overlay,
        stock: projectProduction(overlay.myFarm, BASE_TIME),
      }),
    )
    expect(rendered.html.match(/class="farm-order"/g) ?? []).toHaveLength(3)
    expect(rendered.text).toContain(`${order.coins} 金幣`)
    const action = {
      type: 'complete-order' as const,
      slot: order.slot,
      dayKey: order.dayKey,
      generation: order.generation,
    }
    room = act(room, action)
    expect(() => act(room, action)).toThrow('This order has changed')
  })
})

describe('CP-4 translated utilities and ownership boundaries', () => {
  test('missing friend data cannot charge for fodder before the farm loads', () => {
    const overlay = overlayFor(populatedRoom(), { ownerId: 'unknown-farm' })
    const stock = projectProduction(undefined, BASE_TIME)
    const html = renderFarm('en', createElement(FarmFodderControls, { overlay, stock })).html
    expect(disabledButtons(html)).toBe(2)
  })
  test('all utility catalogs render in Traditional Chinese with no English fallback text', () => {
    const overlay = overlayFor(populatedRoom())
    const stock = projectProduction(overlay.myFarm, BASE_TIME)
    const views = [
      createElement(FarmPastureShopModal, { overlay, stock, initialTab: 'nest' }),
      createElement(FarmPastureShopModal, { overlay, stock, initialTab: 'pen' }),
      createElement(FarmCatCare, { overlay, stock }),
      createElement(FarmFodderControls, { overlay, stock }),
      createElement(FarmPastureStock, { overlay, stock }),
      createElement(FarmWorkshopStock, { overlay, stock }),
      createElement(FarmOrdersPanel, { overlay, stock }),
      createElement(FarmDailyContents, { overlay }),
      createElement(FarmPondContents, { overlay }),
      createElement(FarmDecorations, { overlay }),
      createElement(FarmDogModal, {
        farm: overlay.myFarm,
        own: true,
        busy: false,
        now: BASE_TIME,
        onDispatch: overlay.dispatch,
        onClose: overlay.close,
      }),
      ...(['crops', 'animals', 'fish', 'recipes'] as const).map((category) =>
        createElement(FarmBookContents, { overlay, category }),
      ),
    ]
    for (const view of views) expect(renderFarm('tc', view).text).not.toMatch(/[A-Za-z]{2,}/)
  })

  test('visitors see care and collecting controls without owner-only purchases or upgrades', () => {
    const overlay = overlayFor(populatedRoom(), { ownerId: bob.uid, panel: 'pasture' })
    const rendered = renderFarm('en', createElement(FarmProductionScene, { overlay }))
    expect(rendered.text).toContain('Swat mosquito')
    expect(rendered.text).toContain('Sweep poop')
    expect(rendered.text).not.toContain('Animal market')
    expect(rendered.text).not.toContain('Collect all produce')
    const pond = renderFarm('en', createElement(FarmPondContents, { overlay }))
    expect(pond.text).not.toContain('Upgrade pond')
    expect(pond.text).not.toContain('Stock Pond carp fry')
  })

  test('the Farm toolbar keeps the nine original controls and disables owner harvest while visiting', () => {
    const owner = overlayFor(populatedRoom())
    const html = renderFarm('tc', createElement(FarmToolDock, { overlay: owner })).html
    for (const name of ['鏟地', '背包', '澆水', '除蟲', '除草', '收穫', '全收', '倉庫', '工具箱'])
      expect(html).toContain(name)
    const visitor = overlayFor(populatedRoom(), { ownerId: bob.uid })
    const { html: visitHtml, text: visit } = renderFarm(
      'tc',
      createElement(FarmToolDock, { overlay: visitor }),
    )
    expect(visitHtml).toMatch(/<button[^>]*aria-label="全收"[^>]*disabled=""/)
    expect(visit).not.toContain('清理全部枯苗')
    expect(visit).not.toContain('全部照料')
  })

  test('busy and storage-full production cannot start or collect through the displayed controls', () => {
    const room = populatedRoom()
    const overlay = overlayFor(room, { busy: true })
    const stock = projectProduction(overlay.myFarm, BASE_TIME)
    const recipe = renderFarm(
      'tc',
      createElement(FarmWorkshopRecipe, { overlay, stock, id: 'cream', slot: 0 }),
    )
    expect(disabledButtons(recipe.html)).toBe(1)
    stock.products.cream = 999
    stock.machines = [{ slot: 0, recipeId: 'cream', readyAt: BASE_TIME }]
    overlay.snapshot.busy = false
    const ready = renderFarm('tc', createElement(FarmMachineContext, { overlay, stock, slot: 0 }))
    expect(ready.text).toContain('倉庫已滿')
    expect(disabledButtons(ready.html)).toBe(1)
  })

  test.each([
    { name: 'one full product', egg: 999, milk: 0, disabled: false },
    { name: 'every ready product full', egg: 999, milk: 999, disabled: true },
  ])('collect-all with $name has disabled=$disabled', ({ egg, milk, disabled }) => {
    const room = readyPasture(['chicken', 'cow'], { egg, milk })
    const { html } = renderFarm(
      'en',
      createElement(FarmProductionScene, { overlay: overlayFor(room, { panel: 'pasture' }) }),
    )
    const button = html.match(/<button[^>]*aria-label="Collect all produce"[^>]*>/)?.[0]
    expect(button).toBeDefined()
    expect(button?.includes('disabled=""')).toBe(disabled)
  })

  test('daily rewards show seven days, three quests and prevent duplicate claims', () => {
    let room = populatedRoom()
    const before = renderFarm('tc', createElement(FarmDailyContents, { overlay: overlayFor(room) }))
    expect(before.html.match(/data-current=/g) ?? []).toHaveLength(7)
    expect(before.html.match(/data-quest=/g) ?? []).toHaveLength(3)
    room = act(room, { type: 'check-in' })
    const after = renderFarm('tc', createElement(FarmDailyContents, { overlay: overlayFor(room) }))
    expect(after.text).toContain('今天已簽到')
    expect(disabledButtons(after.html)).toBeGreaterThan(0)
    expect(() => act(room, { type: 'check-in' })).toThrow('Already checked in today')
  })

  test('ten decorations and eight guard-dog breeds use their own generated illustrations', () => {
    const room = populatedRoom()
    room.players.alice.production!.decorations = [...DECORATION_IDS]
    const overlay = overlayFor(room)
    const decorations = renderFarm('tc', createElement(FarmDecorations, { overlay })).html
    expect(decorations.match(/data-decoration=/g) ?? []).toHaveLength(10)
    expect(decorations).toContain('收成經驗增加 7%')
    expect(decorations).not.toMatch(/\.\d+%/)
    const buildings = renderFarm(
      'en',
      createElement(FarmBuildings, {
        farm: overlay.myFarm,
        own: true,
        now: BASE_TIME,
        onMarket: overlay.close,
        onBarn: overlay.close,
        onDog: overlay.close,
        onPasture: overlay.close,
        onWorkshop: overlay.close,
        onPond: overlay.close,
        onDecorations: overlay.close,
        onDispatch: overlay.dispatch,
      }),
    ).html
    expect(buildings).toContain('+7% harvest experience')
    expect(buildings).not.toMatch(/\+\d+\.\d+%/)
    const dogs = renderFarm(
      'tc',
      createElement(FarmDogModal, {
        farm: overlay.myFarm,
        own: true,
        busy: false,
        now: BASE_TIME,
        onDispatch: overlay.dispatch,
        onClose: overlay.close,
      }),
    ).html
    expect(dogs.match(/data-breed=/g) ?? []).toHaveLength(8)
    expect(dogs).toContain('dog-dachshund-awake.webp')
    expect(dogs).toContain('dog-husky-awake.webp')
    expect(dogs).toContain('dog-panda-guard-awake.webp')
  })

  test('context text is counter-scaled and long names retain their complete accessible label', () => {
    const overlay = overlayFor(populatedRoom())
    overlay.size = { width: 644, height: 362 }
    const name = '朋友'.repeat(40)
    const context = renderFarm(
      'tc',
      createElement(FarmProductionContext, {
        overlay,
        title: name,
        point: { x: 1260, y: 700 },
        onClose: overlay.close,
        children: createElement('p', null, '內容'),
      }),
    )
    expect(context.html).toContain(`aria-label="${name}"`)
    expect(context.html).toContain('width:260px')
    expect(context.html).toContain('max-height:208px')
    const friend = renderFarm('tc', createElement(FarmFriendRail, { overlay, me: alice.uid }))
    expect(friend.html).toContain('aria-expanded="false"')
    const hud = renderFarm(
      'tc',
      createElement(FarmHudBar, {
        myFarm: overlay.myFarm,
        viewedFarm: overlay.viewedFarm,
        ownerName: name,
        isOwnFarm: false,
        onOpenMenu: overlay.close,
      }),
    )
    expect(hud.html).toContain(name)
  })

  test('every crop including workshop-only seeds appears in the real seed selector', () => {
    const overlay = overlayFor(populatedRoom())
    const rendered = renderFarm(
      'tc',
      createElement(FarmSeedsPanel, {
        farm: overlay.myFarm,
        busy: false,
        mode: 'plant',
        onPlant: overlay.plant,
        onDispatch: overlay.dispatch,
      }),
    )
    expect(rendered.html).toContain('水晶莓')
    expect(rendered.html).toContain('golden-lotus-mature.webp')
    expect(rendered.text).toContain('請到加工坊合成這些種子')
  })

  test('the Farm building layer renders the real Husky and preserves the clickable pond', () => {
    const overlay = overlayFor(populatedRoom())
    overlay.viewedFarm!.dog = { breed: 'husky', fedUntil: BASE_TIME + 1000 }
    const html = renderFarm(
      'tc',
      createElement(FarmBuildings, {
        farm: overlay.viewedFarm,
        own: true,
        now: BASE_TIME,
        onMarket: overlay.close,
        onBarn: overlay.close,
        onDog: overlay.close,
        onPasture: overlay.close,
        onWorkshop: overlay.close,
        onPond: overlay.close,
        onDecorations: overlay.close,
        onBank: overlay.close,
        onDispatch: overlay.dispatch,
      }),
    ).html
    expect(html).toContain('dog-husky-awake.webp')
    expect(html).toContain('aria-label="釣魚池塘"')
  })
})
