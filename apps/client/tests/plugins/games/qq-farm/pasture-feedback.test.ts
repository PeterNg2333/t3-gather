import { expect, test } from 'vitest'
import { pastureHazardSlots } from '@/plugins/games/qq-farm/scene/pasture-feedback.helper.ts'

test('a clicked hazard disappears immediately and stays removed after confirmation', () => {
  const layout = { countBefore: 3, slotsBefore: [0, 1, 2], slot: 0 }
  expect(pastureHazardSlots(3, layout, true)).toEqual([1, 2])
  expect(pastureHazardSlots(2, layout)).toEqual([1, 2])
  const second = { countBefore: 2, slotsBefore: [1, 2], slot: 1 }
  expect(pastureHazardSlots(2, second, true)).toEqual([2])
  expect(pastureHazardSlots(1, second)).toEqual([2])
})

test('rejected cleaning restores the exact original hazard and a new spawn restores slots', () => {
  const layout = { countBefore: 3, slotsBefore: [0, 1, 2], slot: 1 }
  expect(pastureHazardSlots(3, layout, false, true)).toEqual([0, 1, 2])
  expect(pastureHazardSlots(3, layout)).toEqual([0, 1, 2])
})

test('hazard layout bounds empty, negative, non-finite, fractional and maximum inputs', () => {
  for (const count of [0, -1, Number.NaN, Number.POSITIVE_INFINITY])
    expect(pastureHazardSlots(count)).toEqual([])
  expect(pastureHazardSlots(1.9)).toEqual([0])
  expect(pastureHazardSlots(999)).toEqual([0, 1, 2])
})
