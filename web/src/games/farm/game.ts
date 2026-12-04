import type { GameTurn } from '../../core/games.ts'

export const crops = {
  radish: { name: 'Radish', icon: '🌱', ripeIcon: '🌷', seconds: 30, cost: 3, yield: 4, price: 2 },
  carrot: { name: 'Carrot', icon: '🌿', ripeIcon: '🥕', seconds: 60, cost: 5, yield: 5, price: 3 },
  sunflower: { name: 'Sunflower', icon: '🌿', ripeIcon: '🌻', seconds: 120, cost: 9, yield: 6, price: 4 },
} as const
export type CropId = keyof typeof crops
export type Plot = { cropId: CropId | ''; plantedAt: number; remaining: number; visitors?: Record<string, boolean> }
export type Farm = { coins: number; inventory: Record<CropId, number>; plots: Record<string, Plot> }
export type FarmState = { version: 1; players?: Record<string, Farm> }
export type FarmAction =
  | { type: 'join' }
  | { type: 'plant'; plotId: string; cropId: CropId }
  | { type: 'harvest'; plotId: string }
  | { type: 'steal'; ownerId: string; plotId: string }
  | { type: 'sell'; cropId: CropId }

export function newFarm(): Farm {
  return {
    coins: 30,
    inventory: { radish: 0, carrot: 0, sunflower: 0 },
    plots: Object.fromEntries(Array.from({ length: 6 }, (_, index) => ['plot-' + index, emptyPlot()])),
  }
}

function emptyPlot(): Plot { return { cropId: '', plantedAt: 0, remaining: 0 } }

export function readyAt(plot: Plot) {
  return plot.cropId ? plot.plantedAt + crops[plot.cropId].seconds * 1000 : 0
}

export function growthStage(plot: Plot, now: number): 'seedling' | 'growing' | 'mature' {
  if (!plot.cropId) return 'seedling'
  const plantedAt = plot.plantedAt
  const ready = readyAt(plot)
  if (now >= ready) return 'mature'
  const progress = (now - plantedAt) / Math.max(1, ready - plantedAt)
  return progress < 0.5 ? 'seedling' : 'growing'
}

export function canSteal(plot: Plot, visitor: string, now: number) {
  return Boolean(plot.cropId && now >= readyAt(plot) && plot.remaining > 1 && !plot.visitors?.[visitor])
}

export function changeFarm(current: FarmState | null, action: FarmAction, turn: GameTurn): FarmState {
  if (current && current.version !== 1) throw new Error('This farm needs a newer game version.')
  const state: FarmState = structuredClone(current ?? { version: 1 })
  state.players ??= {}
  const uid = turn.player.uid
  if (action.type === 'join') {
    state.players[uid] ??= newFarm()
    return state
  }
  const self = state.players[uid]
  if (!self) throw new Error('Open your farm before taking an action.')
  if (action.type === 'sell') {
    const amount = self.inventory[action.cropId]
    if (!amount) throw new Error('Harvest a crop before selling it.')
    self.coins += amount * crops[action.cropId].price
    self.inventory[action.cropId] = 0
    return state
  }
  if (action.type === 'steal') {
    if (action.ownerId === uid) throw new Error('Harvest your own crops.')
    const plot = state.players[action.ownerId]?.plots[action.plotId]
    if (!plot || !canSteal(plot, uid, turn.now)) throw new Error('This crop is growing or has already been visited.')
    self.inventory[plot.cropId as CropId] += 1
    plot.remaining -= 1
    plot.visitors = { ...plot.visitors, [uid]: true }
    return state
  }
  const plot = self.plots[action.plotId]
  if (!plot) throw new Error('Choose an existing plot.')
  if (action.type === 'plant') {
    const crop = crops[action.cropId]
    if (!crop || plot.cropId || self.coins < crop.cost) throw new Error('Choose an empty plot and an affordable seed.')
    self.coins -= crop.cost
    self.plots[action.plotId] = { cropId: action.cropId, plantedAt: turn.now, remaining: crop.yield }
    return state
  }
  if (!plot.cropId || turn.now < readyAt(plot)) throw new Error('This crop is still growing.')
  self.inventory[plot.cropId] += plot.remaining
  self.plots[action.plotId] = emptyPlot()
  return state
}
