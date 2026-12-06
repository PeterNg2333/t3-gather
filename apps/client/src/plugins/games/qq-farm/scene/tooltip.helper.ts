import { CROP_CATALOG } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import { formatDurationShort } from '@/plugins/games/qq-farm/model/format.helper.ts'
import { canVisitorStealPlot, evaluatePlot } from '@/plugins/games/qq-farm/model/growth.helper.ts'
import {
  getExpansionSpec,
  SOIL_CATALOG,
  nextSoilTier,
} from '@/plugins/games/qq-farm/model/land.catalog.ts'
import type {
  CropId,
  EffectivePlotConditions,
  PlotState,
} from '@/plugins/games/qq-farm/model/types.ts'

const growingLines = (conditions: EffectivePlotConditions): string[] => {
  const issues: string[] = []
  if (conditions.dry) issues.push('Dry')
  if (conditions.weeds > 0) issues.push(`Weeds ×${conditions.weeds}`)
  if (conditions.pests > 0) issues.push(`Pests ×${conditions.pests}`)
  const lines = [
    `Stage: ${conditions.stage} · Ready in ${formatDurationShort(conditions.remainingMs)}`,
  ]
  if (issues.length) lines.push(`Needs care: ${issues.join(' · ')}`)
  return lines
}

const ripeLines = (
  plot: PlotState,
  own: boolean,
  seat: number | undefined,
  now: number,
): string[] => {
  const conditions = evaluatePlot(plot, now)
  let hint = 'Already visited or owner reserve protected'
  if (own)
    hint =
      conditions.season < conditions.totalSeasons
        ? 'Click to harvest (regrows next season!)'
        : 'Click to harvest'
  else if (canVisitorStealPlot(plot, seat, now)) hint = 'Click to steal'
  return [`Ripe! Remaining: ${conditions.remainingYield}/${conditions.maxYield}`, hint]
}

const plotTooltip = (
  plot: PlotState,
  own: boolean,
  seed: CropId,
  seat: number | undefined,
  now: number,
): string => {
  const heading = `Plot #${plot.index + 1} · ${SOIL_CATALOG[plot.soil].name}`
  if (!plot.unlocked) {
    const spec = getExpansionSpec(plot.index)!
    return `Locked Plot #${plot.index + 1}\nLv.${spec.unlockLevel} · ${spec.cost} coins OR ${spec.voucherCost} Vouchers`
  }
  if (plot.withered) return `${heading}\nWithered stubble · Click to plow (+3 XP)`
  if (!plot.cropId) {
    const lines = [`Empty ${heading}`]
    if (own) lines.push(`Click to plant ${CROP_CATALOG[seed].name} (+2 XP)`)
    const next = nextSoilTier(plot.soil)
    if (own && next) lines.push(`Upgrade → ${SOIL_CATALOG[next].name}`)
    return lines.join('\n')
  }
  const conditions = evaluatePlot(plot, now)
  const title = `${CROP_CATALOG[plot.cropId].name} · Season ${conditions.season}/${conditions.totalSeasons}`
  const details =
    conditions.stage === 'mature' ? ripeLines(plot, own, seat, now) : growingLines(conditions)
  return [title, ...details].join('\n')
}

export { growingLines, ripeLines, plotTooltip }
