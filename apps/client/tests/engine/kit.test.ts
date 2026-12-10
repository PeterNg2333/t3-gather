import { describe, expect, test } from 'vitest'
import * as engineKit from '@/engine/kit.ts'

describe('engine/kit', () => {
  test('exposes the generic game toolkit without leaking lobby internals', () => {
    expect(Object.keys(engineKit).toSorted()).toEqual([
      'AssetLoader',
      'AvatarService',
      'DirectionInput',
      'InterestTracker',
      'PhaserHost',
      'mountPhaser',
      'normalizeAvatarSpec',
    ])
  })
})
