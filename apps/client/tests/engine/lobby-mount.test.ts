import { describe, expect, test } from 'vitest'
import { mountSheetFrames, mountView } from '@/engine/scenes/lobby-horse.helper.ts'

describe('custom mount sheet', () => {
  test('a single side image has no sheet frames', () => {
    expect(mountSheetFrames(192, 160)).toBeNull()
    expect(mountSheetFrames(1, 1)).toBeNull()
  })

  test('a wide image splits into side, front and back frames', () => {
    expect(mountSheetFrames(144, 40)).toEqual([
      { view: 'side', x: 0, width: 48 },
      { view: 'front', x: 48, width: 48 },
      { view: 'back', x: 96, width: 48 },
    ])
    expect(mountSheetFrames(256, 71)?.map(({ x, width }) => [x, width])).toEqual([
      [0, 85],
      [85, 85],
      [170, 85],
    ])
  })

  test('facing picks the matching view', () => {
    expect((['down', 'up', 'left', 'right'] as const).map((facing) => mountView(facing))).toEqual([
      'front',
      'back',
      'side',
      'side',
    ])
  })
})
