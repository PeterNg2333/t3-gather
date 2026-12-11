import { createElement } from 'react'
import { describe, expect, test, vi } from 'vitest'
import {
  marketPurchaseLimit,
  validTradeQuantity,
} from '@/plugins/games/qq-farm/overlay/market-offer.helper.ts'
import { FarmPurchaseConfirm } from '@/plugins/games/qq-farm/overlay/FarmPurchaseConfirm.tsx'
import { FarmMarketItem } from '@/plugins/games/qq-farm/overlay/FarmMarketItem.tsx'
import { FarmToolDock } from '@/plugins/games/qq-farm/overlay/FarmToolDock.tsx'
import { FarmShopModal } from '@/plugins/games/qq-farm/overlay/FarmShopModal.tsx'
import { overlayFor, renderFarm, stockedRoom } from './farm-ui.fixture.ts'

describe('Farm market transaction confirmation', () => {
  test('limits purchases by the current wallet, inventory capacity, and batch ceiling', () => {
    const offer = { currency: 'coins', unitPrice: 40, balance: 150 } as const
    expect(marketPurchaseLimit(offer, 999)).toBe(3)
    expect(marketPurchaseLimit({ ...offer, balance: 5000 }, 2)).toBe(2)
    expect(marketPurchaseLimit({ ...offer, balance: 50_000 }, 999)).toBe(99)
    expect(marketPurchaseLimit({ ...offer, balance: 39 }, 999)).toBe(0)
    expect(marketPurchaseLimit(offer, 0)).toBe(0)
    expect(marketPurchaseLimit(offer, -5)).toBe(0)
  })

  test('rejects missing and nonfinite offer values instead of allowing free purchases', () => {
    expect(marketPurchaseLimit(undefined, 999)).toBe(0)
    for (const invalid of [0, -1, Number.NaN, Number.POSITIVE_INFINITY])
      expect(
        marketPurchaseLimit({ currency: 'vouchers', unitPrice: invalid, balance: 50 }, 999),
      ).toBe(0)
    expect(
      marketPurchaseLimit({ currency: 'coins', unitPrice: 10, balance: Number.NaN }, 999),
    ).toBe(0)
    expect(marketPurchaseLimit({ currency: 'coins', unitPrice: 10, balance: 50 }, Number.NaN)).toBe(
      0,
    )
    for (const invalid of [0, -1, 1.5, Number.NaN, 100])
      expect(validTradeQuantity(invalid, 99)).toBe(false)
    expect(validTradeQuantity(99, 99)).toBe(true)
  })

  test('an offer that becomes unaffordable while open disables the confirm action', () => {
    const props = {
      name: 'White Radish',
      offers: [{ currency: 'coins' as const, unitPrice: 40, balance: 50 }],
      quantityLimit: 999,
      onConfirm: vi.fn(),
      onCancel: vi.fn(),
    }
    const affordable = renderFarm('en', createElement(FarmPurchaseConfirm, props))
    expect(affordable.html).toContain('role="alertdialog"')
    expect(affordable.text).toContain('Total')
    expect(affordable.text).toContain('Cancel')
    expect(affordable.text).not.toContain('Keep crop')
    expect(affordable.html).not.toMatch(/disabled=""[^>]*>Buy</)
    const depleted = renderFarm(
      'en',
      createElement(FarmPurchaseConfirm, {
        ...props,
        offers: [{ ...props.offers[0], balance: 0 }],
      }),
    )
    expect(depleted.html).toMatch(/disabled=""[^>]*>Buy</)
    expect(depleted.text).toContain('Not enough coins')
  })

  test('a sale shows its full live stock quantity and remains separate from purchases', () => {
    const sale = renderFarm(
      'en',
      createElement(FarmPurchaseConfirm, {
        name: 'White Radish',
        kind: 'sell',
        fixedQuantity: 999,
        quantityLimit: 999,
        offers: [{ currency: 'coins', unitPrice: 18, balance: 500 }],
        onConfirm: vi.fn(),
        onCancel: vi.fn(),
      }),
    )
    expect(sale.text).toContain('Confirm sale')
    expect(sale.text).toContain('×999')
    expect(sale.text).toContain('17,982')
    expect(sale.html).not.toContain('type="number"')
  })

  test('unavailable catalog items remain keyboard focusable for their explanation', () => {
    const item = renderFarm(
      'en',
      createElement(FarmMarketItem, {
        name: 'Royal Ginseng',
        imageUrl: '/ginseng.webp',
        price: 'Lv.55',
        details: '48h',
        disabled: true,
        reason: 'Requires Farm level 55',
        onSelect: vi.fn(),
      }),
    )
    expect(item.html).toContain('aria-disabled="true"')
    expect(item.html).not.toContain(' disabled=""')
    expect(item.html).toContain('aria-describedby=')
    expect(item.text).toContain('Requires Farm level 55')
  })

  test('the market has a distinct selling destination and shows the seed held for planting', () => {
    const overlay = overlayFor(stockedRoom())
    const market = renderFarm(
      'en',
      createElement(FarmShopModal, {
        myFarm: overlay.myFarm,
        busy: false,
        onDispatch: overlay.dispatch,
        onSelectSeed: overlay.plant,
        onClose: overlay.close,
        onOpenDog: vi.fn(),
      }),
    )
    expect(market.html).toMatch(/<button[^>]*>Sell<\/button>/)
    overlay.snapshot.selectedTool = 'plant'
    overlay.snapshot.selectedSeed = 'radish'
    overlay.myFarm!.seeds.radish = 2
    const held = renderFarm('en', createElement(FarmToolDock, { overlay }))
    expect(held.text).toContain('White Radish ×2')
    overlay.myFarm!.seeds.radish = 0
    const empty = renderFarm('en', createElement(FarmToolDock, { overlay }))
    expect(empty.text).toContain('Open the backpack to restock')
  })
})
