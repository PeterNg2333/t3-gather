import { evaluatePlot } from '../model/growth.helper.ts'
import { requireFarm } from './plot.helper.ts'
import { FIELD_HANDLERS } from './field.reducer.ts'
import { CARE_HANDLERS } from './care.reducer.ts'
import type { FarmActionHandlers } from './types.ts'
const BATCH_HANDLERS: FarmActionHandlers<'harvest-all' | 'plow-all' | 'care-all'> = {
  'harvest-all': (context) => {
    const plots = context.self.plots.filter(
      (plot) => plot.unlocked && evaluatePlot(plot, context.now).stage === 'mature',
    )
    if (!plots.length) throw new Error('No mature crops are ready.')
    const results = plots.map((plot) =>
      FIELD_HANDLERS.harvest(context, { type: 'harvest', plotIndex: plot.index }),
    )
    const harvests = results.flatMap((result) => result.harvests ?? [])
    const pinecones = results.reduce((sum, result) => sum + (result.pinecones ?? 0), 0)
    return {
      message: 'Harvested ' + plots.length + ' plots.',
      tone: 'success',
      harvests,
      ...(pinecones > 0 ? { pinecones } : {}),
    }
  },
  'plow-all': (context) => {
    const plots = context.self.plots.filter((plot) => plot.unlocked && plot.withered)
    if (!plots.length) throw new Error('No withered plots need clearing.')
    for (const plot of plots) FIELD_HANDLERS.plow(context, { type: 'plow', plotIndex: plot.index })
    return { message: 'Cleared ' + plots.length + ' plots.', tone: 'success' }
  },
  'care-all': (context, { ownerId }) => {
    const owner = requireFarm(context.state, ownerId)
    let count = 0
    for (const plot of owner.plots.filter(
      (entry) => entry.unlocked && entry.cropId && !entry.withered,
    )) {
      if (evaluatePlot(plot, context.now).dry) {
        CARE_HANDLERS.water(context, { type: 'water', ownerId, plotIndex: plot.index })
        count++
      }
      while (evaluatePlot(plot, context.now).weeds > 0) {
        CARE_HANDLERS.weed(context, { type: 'weed', ownerId, plotIndex: plot.index })
        count++
      }
      while (evaluatePlot(plot, context.now).pests > 0) {
        CARE_HANDLERS.spray(context, { type: 'spray', ownerId, plotIndex: plot.index })
        count++
      }
    }
    if (!count) throw new Error('No farm care is needed.')
    return { message: 'Completed ' + count + ' care actions.', tone: 'success' }
  },
}
export { BATCH_HANDLERS }
