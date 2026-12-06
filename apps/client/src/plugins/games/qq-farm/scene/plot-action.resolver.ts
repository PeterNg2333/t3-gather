import type { Uid } from '@/kernel/sdk.ts'
import { evaluatePlot } from '@/plugins/games/qq-farm/model/growth.helper.ts'
import type {
  CropId,
  FarmAction,
  FarmTool,
  PlotState,
} from '@/plugins/games/qq-farm/model/types.ts'

interface PlotSelection {
  ownerId: Uid
  own: boolean
  tool: FarmTool
  seed: CropId
}

const careAction = (plot: PlotState, ownerId: Uid, now: number): FarmAction | null => {
  const conditions = evaluatePlot(plot, now)
  const plotIndex = plot.index
  if (conditions.pests > 0) return { type: 'spray', ownerId, plotIndex }
  if (conditions.weeds > 0) return { type: 'weed', ownerId, plotIndex }
  if (conditions.dry) return { type: 'water', ownerId, plotIndex }
  return null
}

const smartAction = (plot: PlotState, selection: PlotSelection, now: number): FarmAction | null => {
  const conditions = evaluatePlot(plot, now)
  const plotIndex = plot.index
  if (conditions.stage === 'mature') {
    return selection.own
      ? { type: 'harvest', plotIndex }
      : { type: 'steal', plotIndex, ownerId: selection.ownerId }
  }
  if (selection.own && conditions.stage === 'withered') return { type: 'plow', plotIndex }
  if (selection.own && conditions.stage === 'empty') {
    return { type: 'plant', plotIndex, cropId: selection.seed, autoBuy: true }
  }
  return careAction(plot, selection.ownerId, now)
}

const ownerToolAction = (plotIndex: number, selection: PlotSelection): FarmAction | null => {
  const { tool, seed } = selection
  if (tool === 'plant') return { type: 'plant', plotIndex, cropId: seed, autoBuy: true }
  if (tool === 'harvest') return { type: 'harvest', plotIndex }
  if (tool === 'shovel') return { type: 'plow', plotIndex }
  if (tool === 'upgrade-soil') return { type: 'upgrade-soil', plotIndex }
  if (tool === 'fertilize-normal') return { type: 'fertilize', plotIndex, kind: 'normal' }
  if (tool === 'fertilize-fast') return { type: 'fertilize', plotIndex, kind: 'fast' }
  if (tool === 'fertilize-instant') return { type: 'fertilize', plotIndex, kind: 'instant' }
  return null
}

const resolvePlotAction = (
  plot: PlotState,
  selection: PlotSelection,
  now: number,
): FarmAction | null => {
  const { tool, ownerId, own } = selection
  const plotIndex = plot.index
  if (!plot.unlocked) return own ? { type: 'expand-plot', plotIndex } : null
  const careTools: readonly FarmTool[] = ['water', 'weed', 'spray']
  if (careTools.includes(tool))
    return { type: tool as 'water' | 'weed' | 'spray', ownerId, plotIndex }
  if (!own && tool === 'sabotage-weed') return { type: tool, ownerId, plotIndex }
  if (!own && tool === 'sabotage-pest') return { type: tool, ownerId, plotIndex }
  if (own) {
    const explicit = ownerToolAction(plotIndex, selection)
    if (explicit) return explicit
  }
  return smartAction(plot, selection, now)
}

export { careAction, smartAction, ownerToolAction, resolvePlotAction }
export type { PlotSelection }
