import { expect, test } from 'vitest'
import { resolveReaction } from '@/engine/elemental-reaction.helper.ts'

test('fire and water produce steam in either order only while the previous effect is active', () => {
  expect(resolveReaction({ kind: 'fire', until: 2000 }, 'water', 1000)).toBe('steam')
  expect(resolveReaction({ kind: 'water', until: 2000 }, 'fire', 1000)).toBe('steam')
  expect(resolveReaction({ kind: 'fire', until: 1000 }, 'water', 1000)).toBe('water')
  expect(resolveReaction({ kind: 'steam', until: 2000 }, 'fire', 1000)).toBe('fire')
  expect(resolveReaction({ kind: 'fire', until: 2000 }, 'snow', 1000)).toBe('snow')
})
