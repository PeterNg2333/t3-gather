import type { FarmTextKey } from '../model/locale.helper.ts'
import { POND_CATALOG } from '../model/pond.catalog.ts'
import type { ReadyProduction } from '../model/production.helper.ts'
import type { FishId } from '../model/types.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'

type PondTrade = { kind: 'buy' | 'sell'; id: FishId }

const fryStockBlock = (
  overlay: FarmOverlayModel,
  stock: ReadyProduction,
  id: FishId,
): FarmTextKey | null => {
  const farm = overlay.viewedFarm
  const spec = POND_CATALOG[id]
  if (overlay.snapshot.busy || !farm || !overlay.myFarm) return 'actionBusy'
  if (farm.level < spec.level) return 'requiresFarmLevel'
  if (stock.pondSlots.length >= stock.pondLevel * 2) return 'pondFull'
  if (farm.coins < spec.fryCost) return 'notEnoughCoins'
  return null
}

const pondTradeBlock = (
  overlay: FarmOverlayModel,
  stock: ReadyProduction,
  trade: PondTrade,
): FarmTextKey | null => {
  if (trade.kind === 'buy') return fryStockBlock(overlay, stock, trade.id)
  if (overlay.snapshot.busy || !overlay.viewedFarm || !overlay.myFarm) return 'actionBusy'
  return (stock.fish[trade.id] ?? 0) === 0 ? 'noFishStock' : null
}

const fishHarvestBlock = (
  busy: boolean,
  ready: boolean,
  full: boolean,
  reserved: boolean,
): FarmTextKey | null => {
  if (busy) return 'actionBusy'
  if (!ready) return 'fishGrowing'
  if (full) return 'inventoryFull'
  if (reserved) return 'reserved'
  return null
}

export { fryStockBlock, pondTradeBlock, fishHarvestBlock }
export type { PondTrade }
