import { createElement } from 'react'
import { describe, expect, test, vi } from 'vitest'
import { CROP_CATALOG } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import { feedbackText } from '@/plugins/games/qq-farm/model/feedback.helper.ts'
import type { FarmRoomState } from '@/plugins/games/qq-farm/model/types.ts'
import { clampSellQuantity } from '@/plugins/games/qq-farm/model/format.helper.ts'
import { FarmBarnModal } from '@/plugins/games/qq-farm/overlay/FarmBarnModal.tsx'
import { FarmPurchaseConfirm } from '@/plugins/games/qq-farm/overlay/FarmPurchaseConfirm.tsx'
import { alice, bob, seedRoomWithPlayers } from './farm.fixture.ts'
import { act } from './farm-overhaul.fixture.ts'
import { renderFarm } from './farm-ui.fixture.ts'

const roomWithCorn = (count: number): FarmRoomState => {
  const room = seedRoomWithPlayers(alice, bob)
  room.players.alice.barn.corn = count
  room.players.alice.barn.radish = 4
  return room
}
const price = CROP_CATALOG.corn.sellPrice

describe('Barn sell quantity', () => {
  test('sells only the chosen quantity and keeps the rest in the barn', () => {
    const before = roomWithCorn(20)
    const after = act(before, { type: 'sell-crop', cropId: 'corn', quantity: 7 })
    expect(after.players.alice.barn.corn).toBe(13)
    expect(after.players.alice.barn.radish).toBe(4)
    expect(after.players.alice.coins).toBe(before.players.alice.coins + 7 * price)
    expect(after.players.bob).toEqual(before.players.bob)
  })
  test('sells the full stack when the quantity equals the stock', () => {
    const before = roomWithCorn(20)
    const after = act(before, { type: 'sell-crop', cropId: 'corn', quantity: 20 })
    expect(after.players.alice.barn.corn).toBe(0)
    expect(after.players.alice.coins).toBe(before.players.alice.coins + 20 * price)
  })
  test('older clients without a quantity still sell the full stack', () => {
    const before = roomWithCorn(9)
    const after = act(before, { type: 'sell-crop', cropId: 'corn' })
    expect(after.players.alice.barn.corn).toBe(0)
    expect(after.players.alice.coins).toBe(before.players.alice.coins + 9 * price)
  })
  test('rounds fractional quantities down', () => {
    const after = act(roomWithCorn(10), { type: 'sell-crop', cropId: 'corn', quantity: 3.9 })
    expect(after.players.alice.barn.corn).toBe(7)
  })
  test.each([0, -1, 0.5, 21, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects quantity %s without changing the save',
    (quantity) => {
      const before = roomWithCorn(20)
      expect(() => act(before, { type: 'sell-crop', cropId: 'corn', quantity })).toThrow(
        /Choose 1 to 20/,
      )
      expect(before.players.alice.barn.corn).toBe(20)
    },
  )
  test('rejects selling a crop the barn does not hold', () => {
    expect(() => act(roomWithCorn(0), { type: 'sell-crop', cropId: 'corn', quantity: 1 })).toThrow(
      /No .* in your barn/,
    )
  })
  test('a partial sale still shows the localized coin feedback', () => {
    const room = act(roomWithCorn(20), { type: 'sell-crop', cropId: 'corn', quantity: 2 })
    expect(room.players.alice.barn.corn).toBe(18)
    const text = feedbackText(
      'en',
      { type: 'sell-crop', cropId: 'corn', quantity: 2 },
      { message: `Sold 2× Corn for +${2 * price} coins!`, tone: 'success' },
    )
    expect(text).toContain(`+${2 * price}`)
  })
  test.each([
    ['5', 20, 5],
    ['25', 20, 20],
    ['0', 20, 0],
    ['-3', 20, 0],
    ['', 20, 0],
    ['abc', 20, 0],
    ['2.7', 20, 2],
    ['999', 999, 999],
  ])('clamps typed value %s against stock %s to %s', (raw, held, expected) => {
    expect(clampSellQuantity(raw, held)).toBe(expected)
  })
  test('each barn row lists the full stack and its sale dialog starts at that stack', () => {
    const room = roomWithCorn(20)
    for (const locale of ['en', 'tc'] as const) {
      const listing = renderFarm(
        locale,
        createElement(FarmBarnModal, {
          myFarm: room.players.alice,
          busy: false,
          onDispatch: vi.fn(),
          onClose: vi.fn(),
        }),
      )
      expect(listing.html).toContain(`+${20 * price} 🪙`)
      const dialog = renderFarm(
        locale,
        createElement(FarmPurchaseConfirm, {
          kind: 'sell',
          name: 'Corn',
          offers: [{ currency: 'coins', unitPrice: price, balance: 0 }],
          quantityLimit: 20,
          onConfirm: vi.fn(),
          onCancel: vi.fn(),
        }),
      )
      expect(dialog.html.match(/type="number"/g)).toHaveLength(1)
      expect(dialog.html).toContain('value="20"')
      expect(dialog.html).toContain('max="20"')
      expect(dialog.text).toContain(locale === 'en' ? 'Quantity' : '數量')
      expect(dialog.text).toContain(`+${(20 * price).toLocaleString()}`)
    }
  })
  test('busy state disables every barn sell control', () => {
    const { html } = renderFarm(
      'en',
      createElement(FarmBarnModal, {
        myFarm: roomWithCorn(1).players.alice,
        busy: true,
        onDispatch: vi.fn(),
        onClose: vi.fn(),
      }),
    )
    expect(html).not.toMatch(/<button(?![^>]*disabled)[^>]*farm-(button|market)/)
  })
})
