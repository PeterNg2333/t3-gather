import { expect, test } from 'vitest'
import { createPlotState } from '@/plugins/games/qq-farm/model/state.helper.ts'
import { CROP_CATALOG } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import {
  careAction,
  ownerToolAction,
  resolvePlotAction,
  smartAction,
} from '@/plugins/games/qq-farm/scene/plot-action.resolver.ts'
import {
  growingLines,
  ripeLines,
  plotTooltip,
} from '@/plugins/games/qq-farm/scene/tooltip.helper.ts'

const selection = { ownerId: 'alice', own: true, tool: 'smart', seed: 'radish' } as const
const now = 1_700_000_000_000

test('automatic plot interaction plants empty land and harvests ripe owner crops', () => {
  const empty = createPlotState(0, true)
  expect(resolvePlotAction(empty, selection, now)).toEqual({
    type: 'plant',
    plotIndex: 0,
    cropId: 'radish',
    autoBuy: true,
  })
  expect(ownerToolAction(0, { ...selection, tool: 'fertilize-instant' })).toEqual({
    type: 'fertilize',
    plotIndex: 0,
    kind: 'instant',
  })
  const ripe = {
    ...empty,
    cropId: 'radish' as const,
    season: 1,
    plantedAt: now - CROP_CATALOG.radish.growthSeconds * 1000,
  }
  expect(smartAction(ripe, selection, now)).toEqual({ type: 'harvest', plotIndex: 0 })
  expect(smartAction(ripe, { ...selection, own: false }, now)).toEqual({
    type: 'steal',
    ownerId: 'alice',
    plotIndex: 0,
  })
  expect(ripeLines(ripe, true, 0, now)).toContain('Click to harvest')
})

test('healthy growing fields have no automatic care action and explain their growth', () => {
  const empty = createPlotState(0, true)
  const plot = { ...empty, cropId: 'radish' as const, season: 1, plantedAt: now }
  expect(careAction(plot, 'alice', now)).toBeNull()
  expect(plotTooltip(plot, true, 'radish', 0, now)).toContain('White Radish')
  expect(
    growingLines({ stage: 'seed', remainingMs: 1000, dry: true, weeds: 0, pests: 0 } as Parameters<
      typeof growingLines
    >[0]),
  ).toContain('Needs care: Dry')
})
