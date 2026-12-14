import { createElement } from 'react'
import { describe, expect, test } from 'vitest'
import {
  BOOK_CATEGORIES,
  BOOK_MILESTONES,
  bookComplete,
} from '@/plugins/games/qq-farm/model/book.catalog.ts'
import { normalizeRoomState } from '@/plugins/games/qq-farm/model/save-migration.helper.ts'
import { FarmRoomStateSchema } from '@/plugins/games/qq-farm/model/state.dto.ts'
import { BASE_TIME } from './farm.fixture.ts'
import { FarmBookContents } from '@/plugins/games/qq-farm/overlay/FarmBookModal.tsx'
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
      stock[milestone.field] = 2 ** milestone.count - 1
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
      stockOf(room)[milestone.field] = 2 ** milestone.count - 1
      room = act(room, { type: 'claim-book-milestone', category })
    }
    expect(room.players.alice.coins).toBe(before + 4000)
    expect(room.players.alice.production?.bookRewards).toBe(15)
    room.players.alice.production!.bookRewards = 16
    expect(FarmRoomStateSchema.safeParse(room).success).toBe(false)
  })
})
