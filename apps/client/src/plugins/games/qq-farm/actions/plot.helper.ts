import type { Uid } from '@/kernel/sdk.ts'
import type { FarmRoomState, PlayerFarm, PlotState } from '@/plugins/games/qq-farm/model/types.ts'

type PlotSeasonStart = Pick<PlotState, 'cropId' | 'season' | 'plantedAt' | 'withered'>

const CLEARED_PLOT: PlotSeasonStart = { cropId: null, season: 0, plantedAt: 0, withered: false }

const WITHERED_PLOT: PlotSeasonStart = { ...CLEARED_PLOT, withered: true }

const requireFarm = (state: FarmRoomState, uid: Uid): PlayerFarm => {
  const farm = state.players[uid]
  if (!farm) {
    throw new Error('Teammate farm not found.')
  }
  return farm
}

const requirePlot = (farm: PlayerFarm, plotIndex: number): PlotState => {
  const plot = farm.plots[plotIndex]
  if (!plot) {
    throw new Error('Choose a valid farm plot.')
  }
  return plot
}

const restartPlot = (plot: PlotState, start: PlotSeasonStart): void => {
  Object.assign(plot, {
    ...start,
    reducedMs: 0,
    normalFertUsed: false,
    wateredAt: 0,
    naturalWeedCleared: false,
    naturalPestCleared: false,
    sabotageWeeds: 0,
    sabotagePests: 0,
    sabotagedBySeats: 0,
    stolenCount: 0,
    stolenBySeats: 0,
  })
  if (start.cropId) plot.timingVersion = 2
  else delete plot.timingVersion
  delete plot.catalystUsed
}

export { CLEARED_PLOT, WITHERED_PLOT, requireFarm, requirePlot, restartPlot }
export type { PlotSeasonStart }
