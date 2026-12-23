import { createElement } from 'react'
import { describe, expect, test } from 'vitest'
import {
  fullBitmask,
  hasAllBits,
  hasBit,
  withBit,
} from '@/plugins/games/qq-farm/model/bitmask.helper.ts'
import {
  BOOK_CATEGORIES,
  BOOK_MILESTONES,
  bookComplete,
} from '@/plugins/games/qq-farm/model/book.catalog.ts'
import { CROP_IDS } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import { normalizeRoomState } from '@/plugins/games/qq-farm/model/save-migration.helper.ts'
import { FarmRoomStateSchema } from '@/plugins/games/qq-farm/model/state.dto.ts'
import { RECIPE_IDS } from '@/plugins/games/qq-farm/model/workshop.catalog.ts'
import { BASE_TIME } from './farm.fixture.ts'
import { FarmBookContents } from '@/plugins/games/qq-farm/overlay/FarmBookModal.tsx'
import { bookEntries } from '@/plugins/games/qq-farm/overlay/book.helper.ts'
import { act, stockOf } from './farm-overhaul.fixture.ts'
import { overlayFor, renderFarm, stockedRoom } from './farm-ui.fixture.ts'

describe('collection milestones are real one-time rewards', () => {
  test.each(BOOK_CATEGORIES)(
    '%s pays once, survives reload and leaves other players intact',
    (category) => {
      let room = stockedRoom()
      const stock = stockOf(room)
      const milestone = BOOK_MILESTONES[category]
      const beforeCoins = room.players.alice.coins
      const sibling = structuredClone(room.players.bob)
      const action = { type: 'claim-book-milestone' as const, category }
      expect(() => act(room, action)).toThrow('not complete')
      stock[milestone.field] = fullBitmask(milestone.count)
      expect(bookComplete(stock, category)).toBe(true)
      room = act(room, action)
      expect(room.players.alice.coins).toBe(beforeCoins + 1000)
      expect(room.players.alice.production?.bookRewards).toBe(milestone.bit)
      expect(room.players.bob).toEqual(sibling)
      const parsed = normalizeRoomState(
        FarmRoomStateSchema.parse(JSON.parse(JSON.stringify(room))),
        'alice',
        BASE_TIME,
      )
      expect(() => act(parsed, action)).toThrow('already claimed')
      const view = renderFarm(
        'tc',
        createElement(FarmBookContents, { overlay: overlayFor(parsed), category }),
      )
      expect(view.text).toContain('已領取圖鑑獎勵')
      expect(view.html).toMatch(/<button[^>]*disabled=""[^>]*>已領取圖鑑獎勵<\/button>/)
    },
  )

  test('all four milestones fit the persisted bitmask and reject a forged reward mask', () => {
    let room = stockedRoom()
    const before = room.players.alice.coins
    for (const category of BOOK_CATEGORIES) {
      const milestone = BOOK_MILESTONES[category]
      stockOf(room)[milestone.field] = fullBitmask(milestone.count)
      room = act(room, { type: 'claim-book-milestone', category })
    }
    expect(room.players.alice.coins).toBe(before + 4000)
    expect(room.players.alice.production?.bookRewards).toBe(15)
    room.players.alice.production!.bookRewards = 16
    expect(FarmRoomStateSchema.safeParse(room).success).toBe(false)
  })

  test('sets, reads, completes and persists high bit indices 31..35 without 32-bit overflow', () => {
    expect(CROP_IDS).toHaveLength(36)
    expect(RECIPE_IDS).toHaveLength(33)
    for (const index of [31, 32, 35]) {
      const mask = withBit(0, index)
      expect(mask).toBe(2 ** index)
      expect(mask).toBeGreaterThan(0)
      expect(Number.isSafeInteger(mask)).toBe(true)
      expect(hasBit(mask, index)).toBe(true)
      expect(hasBit(mask, index - 1)).toBe(false)
      expect(withBit(mask, index)).toBe(mask)
    }
    let cropMask = 0
    for (let index = 0; index < CROP_IDS.length; index++) cropMask = withBit(cropMask, index)
    let recipeMask = 0
    for (let index = 0; index < RECIPE_IDS.length; index++) recipeMask = withBit(recipeMask, index)
    expect(cropMask).toBe(2 ** 36 - 1)
    expect(recipeMask).toBe(2 ** 33 - 1)
    expect(hasAllBits(cropMask, CROP_IDS.length)).toBe(true)
    expect(hasAllBits(recipeMask, RECIPE_IDS.length)).toBe(true)
    expect(hasAllBits(withBit(0, 35), 36)).toBe(false)

    let room = stockedRoom()
    const stock = stockOf(room)
    stock.cropBook = cropMask
    stock.recipeBook = recipeMask
    expect(bookEntries('en', 'crops', stock).every((entry) => entry.discovered)).toBe(true)
    expect(bookEntries('en', 'recipes', stock).every((entry) => entry.discovered)).toBe(true)
    expect(bookComplete(stock, 'crops')).toBe(true)
    expect(bookComplete(stock, 'recipes')).toBe(true)
    room = act(room, { type: 'claim-book-milestone', category: 'crops' })
    room = act(room, { type: 'claim-book-milestone', category: 'recipes' })
    const parsed = FarmRoomStateSchema.parse(JSON.parse(JSON.stringify(room)))
    expect(parsed.players.alice.production?.cropBook).toBe(cropMask)
    expect(parsed.players.alice.production?.recipeBook).toBe(recipeMask)
  })
})
