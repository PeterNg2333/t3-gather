import type { FarmTextKey } from '../model/locale.helper.ts'
import { POND_CATALOG } from '../model/pond.catalog.ts'
import type { ReadyProduction } from '../model/production.helper.ts'
import type { FishId } from '../model/types.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'

type PondTrade = { kind: 'buy'; id: FishId; slot: number } | { kind: 'sell'; id: FishId }

const pondSlotOpen = (stock: ReadyProduction, slot: number | null): slot is number =>
  slot !== null && slot < stock.pondLevel * 2 && !stock.pondSlots.some((fish) => fish.slot === slot)

const fryStockBlock = (
  overlay: FarmOverlayModel,
  stock: ReadyProduction,
  id: FishId,
  selected: number | null,
): FarmTextKey | null => {
  const farm = overlay.viewedFarm
  const spec = POND_CATALOG[id]
  if (overlay.snapshot.busy || !farm || !overlay.myFarm) return 'actionBusy'
  if (farm.level < spec.level) return 'requiresFarmLevel'
  if (stock.pondSlots.length >= stock.pondLevel * 2) return 'pondFull'
  if (!pondSlotOpen(stock, selected)) return 'choosePondSlot'
  if (farm.coins < spec.fryCost) return 'notEnoughCoins'
  return null
}

const pondTradeBlock = (
  overlay: FarmOverlayModel,
  stock: ReadyProduction,
  trade: PondTrade,
): FarmTextKey | null => {
  if (trade.kind === 'buy') return fryStockBlock(overlay, stock, trade.id, trade.slot)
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

export { pondSlotOpen, fryStockBlock, pondTradeBlock, fishHarvestBlock }
export type { PondTrade }
