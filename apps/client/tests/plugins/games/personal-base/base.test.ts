import { describe, expect, test } from 'vitest'
import { changeBase, createBase } from '@/plugins/games/personal-base/base.reducer.ts'
import { BaseStateSchema } from '@/plugins/games/personal-base/base.dto.ts'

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
    expect(BaseStateSchema.safeParse({ ...base, coins: 501 }).success).toBe(false)
  })
})
