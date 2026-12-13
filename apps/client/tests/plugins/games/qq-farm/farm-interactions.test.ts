import { createElement } from 'react'
import { expect, test } from 'vitest'
import { applyFarmTransition } from '@/plugins/games/qq-farm/actions/farm.service.ts'
import { ANIMAL_CATALOG } from '@/plugins/games/qq-farm/model/pasture.catalog.ts'
import { nextEnclosureUpgrade } from '@/plugins/games/qq-farm/model/pasture.helper.ts'
import { byproductCount } from '@/plugins/games/qq-farm/model/production.helper.ts'
import { FarmPastureShopModal } from '@/plugins/games/qq-farm/overlay/FarmPastureShopModal.tsx'
import { cursorArt } from '@/plugins/games/qq-farm/overlay/tool-cursor.helper.ts'
import { CLASSIC_TOOL_ART } from '@/plugins/games/qq-farm/scene/classic-tool-art.catalog.ts'
import { act, establishedRoom, stockOf } from './farm-overhaul.fixture.ts'
import { overlayFor, renderFarm } from './farm-ui.fixture.ts'
import { alice, bob, BASE_TIME } from './farm.fixture.ts'

test('the active tool uses the artwork on its own toolbar button', () => {
  expect(cursorArt('smart')).toBeNull()
  expect(cursorArt('plant')).toBe(CLASSIC_TOOL_ART.backpack)
  for (const tool of ['water', 'weed', 'spray', 'harvest', 'shovel'] as const)
    expect(cursorArt(tool)).toBe(CLASSIC_TOOL_ART[tool])
})

test('the ordinary animal market exposes paid expansions only for the owner', () => {
  const room = establishedRoom()
  const farm = room.players.alice
  farm.pastureProgress = { level: 14, xp: 0 }
  const stock = stockOf(room)
  const market = (actorId = alice.uid) =>
    renderFarm(
      'en',
      createElement(FarmPastureShopModal, {
        overlay: overlayFor(room, { actorId, ownerId: alice.uid }),
        stock,
      }),
    ).text
  expect(market()).toContain('Upgrade Nest')
  expect(market()).toContain('2 → 4 slots')
  expect(market(bob.uid)).not.toContain('Upgrade Nest')
  expect(nextEnclosureUpgrade(farm, stock, 'nest')).toMatchObject({
    cost: 1200,
    locked: false,
    affordable: true,
  })
  expect(nextEnclosureUpgrade(farm, stock, 'pen')).toMatchObject({
    cost: 1500,
    locked: false,
    affordable: true,
  })
  stock.nestLevel = 2
  expect(market()).toContain('4 → 6 slots')
  farm.pastureProgress.level = 5
  expect(market()).toContain('Already paid · opens at Pasture level 6')
  expect(market()).not.toContain('Upgrade Nest')
})

test('batch crop feedback matches the barn after the plots have been cleared', () => {
  let room = act(establishedRoom(), { type: 'plant', plotIndex: 0, cropId: 'radish' })
  room = act(room, { type: 'plant', plotIndex: 1, cropId: 'carrot' })
  const { state, feedback } = applyFarmTransition(
    room,
    { type: 'harvest-all' },
    { player: alice, now: BASE_TIME + 86_400_000 },
  )
  const { barn } = state.players.alice
  expect(feedback.harvests).toEqual([
    { plotIndex: 0, cropId: 'radish', quantity: barn.radish - room.players.alice.barn.radish },
    { plotIndex: 1, cropId: 'carrot', quantity: barn.carrot - room.players.alice.barn.carrot },
  ])
  expect(state.lastAction).not.toHaveProperty('harvests')
})

test('collecting displays the remaining produce for each animal without removing it', () => {
  let room = act(establishedRoom(), { type: 'buy-animal', species: 'pig' })
  room = act(room, { type: 'buy-animal', species: 'goose' })
  const { animals } = stockOf(room)
  for (const animal of animals) {
    animal.placedAt = BASE_TIME - 86_400_000
    animal.cyclesDone = 1
    animal.readyBatches = 1
  }
  animals[0].stolenCount = 1
  const { state, feedback } = applyFarmTransition(
    room,
    { type: 'collect-all-pasture' },
    { player: alice, now: BASE_TIME },
  )
  const stock = stockOf(state)
  expect(feedback.pastureRewards).toEqual(
    animals.map(({ id, species, stolenCount }) => {
      const spec = ANIMAL_CATALOG[species]
      const quantity = spec.batchQty - (stolenCount ?? 0)
      expect(byproductCount(stock, spec.byproductId)).toBe(quantity)
      return { animalId: id, product: spec.byproductId, quantity }
    }),
  )
  expect(stock.animals.map((animal) => animal.readyBatches)).toEqual([0, 0])
  expect(state.lastAction).not.toHaveProperty('pastureRewards')
})
