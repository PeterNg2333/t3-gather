import { createElement } from 'react'
import { describe, expect, test } from 'vitest'
import { ANIMAL_CATALOG } from '@/plugins/games/qq-farm/model/pasture.catalog.ts'
import { enclosureCapacity } from '@/plugins/games/qq-farm/model/pasture.helper.ts'
import { normalizeRoomState } from '@/plugins/games/qq-farm/model/save-migration.helper.ts'
import { FarmRoomStateSchema } from '@/plugins/games/qq-farm/model/state.dto.ts'
import { FarmPastureView } from '@/plugins/games/qq-farm/overlay/FarmPastureView.tsx'
import { FarmPastureShopModal } from '@/plugins/games/qq-farm/overlay/FarmPastureShopModal.tsx'
import { establishedRoom, act, stockOf } from './farm-overhaul.fixture.ts'
import { overlayFor, renderFarm } from './farm-ui.fixture.ts'
import { alice, bob, BASE_TIME } from './farm.fixture.ts'

describe('pasture capacity follows its own level while preserving legacy animals', () => {
  test.each(['nest', 'pen'] as const)(
    '%s capacity requires both the paid tier and pasture level',
    (enclosure) => {
      const room = establishedRoom()
      const farm = room.players.alice
      const stock = stockOf(room)
      for (const [tier, level, capacity] of [
        [1, 30, 2],
        [2, 1, 2],
        [2, 5, 2],
        [2, 6, 4],
        [2, 30, 4],
        [3, 13, 4],
        [3, 14, 6],
        [3, 30, 6],
        [4, 17, 6],
        [4, 18, 7],
        [5, 23, 7],
        [5, 24, 8],
        [6, 31, 8],
        [6, 32, 9],
        [7, 41, 9],
        [7, 42, 10],
        [7, 55, 10],
        [8, 63, 10],
        [8, 64, 11],
        [9, 85, 11],
        [9, 86, 12],
        [9, 100, 12],
      ]) {
        stock[enclosure === 'nest' ? 'nestLevel' : 'penLevel'] = tier
        farm.pastureProgress = { xp: 0, level }
        expect(enclosureCapacity(farm, stock, enclosure)).toBe(capacity)
      }
      delete farm.pastureProgress
      expect(enclosureCapacity(farm, stock, enclosure)).toBe(2)
      expect(enclosureCapacity(undefined, stock, enclosure)).toBe(2)
      delete farm.production![enclosure === 'nest' ? 'nestLevel' : 'penLevel']
      expect(enclosureCapacity(farm, stock, enclosure)).toBe(2)
    },
  )

  test.each(['nest', 'pen'] as const)(
    '%s keeps four animals, blocks refills, and returns to two slots after harvests',
    (enclosure) => {
      const species = enclosure === 'nest' ? 'chicken' : 'cow'
      let room = act(establishedRoom(), { type: 'upgrade-enclosure', enclosure })
      for (let count = 0; count < 4; count++) room = act(room, { type: 'buy-animal', species })
      delete room.players.alice.pastureProgress
      const stock = stockOf(room)
      for (const animal of stock.animals) {
        animal.placedAt = BASE_TIME - ANIMAL_CATALOG[species].growMs
        animal.cyclesDone = ANIMAL_CATALOG[species].maxCycles
      }
      const original = structuredClone(room)
      expect(FarmRoomStateSchema.safeParse(room).success).toBe(true)
      expect(normalizeRoomState(room)).toEqual(original)

      const assertCapacity = (used: number) => {
        const overlay = overlayFor(room)
        const stock = stockOf(room)
        const name = enclosure === 'nest' ? 'Nest' : 'Pen'
        const shop = renderFarm(
          'en',
          createElement(FarmPastureShopModal, {
            overlay,
            stock,
            initialTab: enclosure,
          }),
        )
        expect(shop.text).toContain(`${name} · ${used}/2`)
        const starter = shop.html.split(`data-species="${species}"`)[1].split('</article>')[0]
        expect(starter.includes('aria-disabled="true"')).toBe(used >= 2)
        for (const actorId of [alice.uid, bob.uid]) {
          const world = renderFarm(
            'en',
            createElement(FarmPastureView, {
              overlay: overlayFor(room, { actorId, ownerId: alice.uid }),
            }),
          )
          expect(world.text).toContain(`${name} · ${used}/2`)
        }
        expect(enclosureCapacity(room.players.alice, stock, enclosure)).toBe(2)
      }

      assertCapacity(4)
      for (const used of [4, 3, 2]) {
        expect(() => act(room, { type: 'buy-animal', species })).toThrow(/full/)
        const before = room
        room = act(room, { type: 'harvest-animal', animalId: stockOf(room).animals[0].id })
        expect(stockOf(before).animals).toHaveLength(used)
        room = normalizeRoomState(room, alice.uid, BASE_TIME)
        expect(FarmRoomStateSchema.safeParse(room).success).toBe(true)
        assertCapacity(used - 1)
      }
      const purchase = { type: 'buy-animal', species } as const
      expect(act(room, purchase)).toEqual(act(room, purchase))
      room = act(room, purchase)
      assertCapacity(2)
      expect(() => act(room, purchase)).toThrow(/full/)
      expect(room.players.bob).toEqual(original.players.bob)
      expect(stockOf(original).animals).toHaveLength(4)
      expect(stockOf(room)[enclosure === 'nest' ? 'nestLevel' : 'penLevel']).toBe(2)
    },
  )

  test.each(['nest', 'pen'] as const)(
    '%s upgrades all nine tiers up to twelve slots and rejects a thirteenth animal or tenth upgrade',
    (enclosure) => {
      const species = enclosure === 'nest' ? 'chicken' : 'cow'
      let room = establishedRoom()
      room.players.alice.pastureProgress = { xp: 0, level: 100 }
      room.players.alice.coins = 1_000_000
      for (let tier = 2; tier <= 9; tier++) {
        room = act(room, { type: 'upgrade-enclosure', enclosure })
        expect(stockOf(room)[enclosure === 'nest' ? 'nestLevel' : 'penLevel']).toBe(tier)
      }
      expect(() => act(room, { type: 'upgrade-enclosure', enclosure })).toThrow(/fully upgraded/)
      expect(enclosureCapacity(room.players.alice, stockOf(room), enclosure)).toBe(12)
      for (let count = 0; count < 12; count++) room = act(room, { type: 'buy-animal', species })
      expect(stockOf(room).animals).toHaveLength(12)
      expect(() => act(room, { type: 'buy-animal', species })).toThrow(/full/)
      expect(FarmRoomStateSchema.safeParse(room).success).toBe(true)
    },
  )
})
