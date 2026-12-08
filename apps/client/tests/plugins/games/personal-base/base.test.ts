import { describe, expect, test } from 'vitest'
import { changeBase, createBase } from '@/plugins/games/personal-base/base.reducer.ts'
import { BaseStateSchema } from '@/plugins/games/personal-base/base.dto.ts'
import { BASE_LIMITS } from '@/plugins/games/personal-base/base.catalog.ts'

describe('personal base ownership and decorating budget', () => {
  test('buy, move, rotate, sell and background changes preserve other items and bound currency', () => {
    const initial = createBase('alice')
    const bought = changeBase(initial, { type: 'buy', kind: 'chair' }, 'alice')
    expect(bought.coins).toBe(460)
    expect(initial.items).toEqual({})
    const moved = changeBase(
      bought,
      { type: 'move', itemId: '0', x: 11, y: 7, rotation: 90 },
      'alice',
    )
    expect(moved.items['0']).toMatchObject({ x: 11, y: 7, rotation: 90 })
    const decorated = changeBase(
      moved,
      { type: 'background', background: 'night', assetId: 'my-background' },
      'alice',
    )
    expect(decorated.backgroundAssetId).toBe('my-background')
    const sold = changeBase(decorated, { type: 'sell', itemId: '0' }, 'alice')
    expect(sold.coins).toBe(480)
    expect(sold.items).toEqual({})
    expect(() => changeBase(sold, { type: 'sell', itemId: '0' }, 'alice')).toThrow('no longer')
  })
  test('rejects visitors, invalid placements, missing custom assets and overspending', () => {
    const initial = createBase('alice')
    expect(() => changeBase(initial, { type: 'buy', kind: 'chair' }, 'bob')).toThrow(
      'Only the owner',
    )
    expect(() => changeBase(initial, { type: 'buy', kind: 'custom' }, 'alice')).toThrow('uploaded')
    let base = initial
    for (let index = 0; index < 5; index++)
      base = changeBase(base, { type: 'buy', kind: 'bookshelf' }, 'alice')
    expect(() => changeBase(base, { type: 'buy', kind: 'chair' }, 'alice')).toThrow('Not enough')
    expect(() =>
      changeBase(base, { type: 'move', itemId: '0', x: 12, y: 0, rotation: 0 }, 'alice'),
    ).toThrow()
    expect(BaseStateSchema.safeParse({ ...base, coins: BASE_LIMITS.maxCoins + 1 }).success).toBe(
      false,
    )
  })
  test('daily decorating allowance survives spending and cannot be claimed twice within 24 hours', () => {
    const now = 1_800_000_000_000
    const first = changeBase(createBase('alice'), { type: 'claim-allowance' }, 'alice', now)
    expect(first).toMatchObject({ coins: 600, allowanceClaimedAt: now })
    const spent = changeBase(first, { type: 'buy', kind: 'bookshelf' }, 'alice', now)
    expect(spent.coins).toBe(500)
    expect(() => changeBase(spent, { type: 'claim-allowance' }, 'alice', now)).toThrow('24 hours')
    expect(() => changeBase(spent, { type: 'claim-allowance' }, 'alice', now + 86_399_999)).toThrow(
      '24 hours',
    )
    const next = changeBase(spent, { type: 'claim-allowance' }, 'alice', now + 86_400_000)
    expect(next.coins).toBe(600)
    expect(next.items).toEqual(spent.items)
  })
  test('allowance caps income, does not bank missed days and keeps resale intact', () => {
    const now = 1_800_000_000_000
    const initial = { ...createBase('alice'), coins: 975 }
    const toppedUp = changeBase(initial, { type: 'claim-allowance' }, 'alice', now)
    expect(toppedUp.coins).toBe(1_000)
    expect(() =>
      changeBase(toppedUp, { type: 'claim-allowance' }, 'alice', now + 86_400_000),
    ).toThrow('1,000')
    const bought = changeBase(toppedUp, { type: 'buy', kind: 'bookshelf' }, 'alice', now)
    const later = changeBase(bought, { type: 'claim-allowance' }, 'alice', now + 864_000_000)
    expect(later.coins).toBe(1_000)
    const sold = changeBase(later, { type: 'sell', itemId: '0' }, 'alice', now + 864_000_000)
    expect(sold.coins).toBe(1_050)
  })
  test('legacy bases can claim once and visitor or invalid-time claims fail', () => {
    const legacy = createBase('alice')
    delete legacy.allowanceClaimedAt
    const claimed = changeBase(legacy, { type: 'claim-allowance' }, 'alice', 1_800_000_000_000)
    expect(claimed.coins).toBe(600)
    expect(legacy.allowanceClaimedAt).toBeUndefined()
    expect(() => changeBase(legacy, { type: 'claim-allowance' }, 'bob', 1_800_000_000_000)).toThrow(
      'Only the owner',
    )
    expect(() => changeBase(legacy, { type: 'claim-allowance' }, 'alice', 0)).toThrow('clock')
    expect(() => changeBase(legacy, { type: 'claim-allowance' }, 'alice', NaN)).toThrow('clock')
    expect(() =>
      changeBase(claimed, { type: 'claim-allowance' }, 'alice', 1_799_999_000_000),
    ).toThrow('24 hours')
  })
})
