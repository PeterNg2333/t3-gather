import { withBit } from '../model/bitmask.helper.ts'
import { POND_CATALOG, POND_UPGRADES, FISH_IDS, fishGrowMs } from '../model/pond.catalog.ts'
import { productionFor, addStock, wholeQuantity } from '../model/production.helper.ts'
import { hasSeat, withSeat } from '../model/seat.helper.ts'
import { requireFarm } from './plot.helper.ts'
import { grantXp, spend } from './ledger.helper.ts'
import type { FarmActionHandlers } from './types.ts'
const POND_HANDLERS: FarmActionHandlers<
  'upgrade-pond' | 'plant-fry' | 'harvest-fish' | 'steal-fish' | 'sell-fish'
> = {
  'upgrade-pond': ({ self, now }) => {
    const stock = productionFor(self, now)
    const offer = POND_UPGRADES[stock.pondLevel]
    if (!offer) throw new Error('Your pond is fully upgraded.')
    if (self.level < offer.level) throw new Error('This pond upgrade is not unlocked.')
    spend(self, 'coins', offer.cost, 'Not enough coins for this pond.')
    stock.pondLevel += 1
    return { message: 'Pond upgraded.', tone: 'success' }
  },
  'plant-fry': ({ self, now }, { slot, fishId, quantity = 1 }) => {
    const stock = productionFor(self, now)
    const spec = POND_CATALOG[fishId]
    if (!FISH_IDS.includes(fishId) || self.level < spec.level)
      throw new Error('This fish is not unlocked.')
    const capacity = POND_UPGRADES[stock.pondLevel - 1].slots
    const open = Array.from({ length: capacity }, (_, i) => i).filter(
      (i) => !stock.pondSlots.some((fish) => fish.slot === i),
    )
    if (
      slot !== undefined &&
      (!Number.isInteger(slot) || slot < 0 || slot >= capacity || quantity !== 1)
    )
      throw new Error('This pond slot is locked.')
    if (slot !== undefined && !open.includes(slot)) throw new Error('This pond slot is occupied.')
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > open.length)
      throw new Error('Choose a quantity that fits the pond.')
    spend(self, 'coins', spec.fryCost * quantity, 'Not enough coins for this fish.')
    for (const index of slot === undefined ? open.slice(0, quantity) : [slot])
      stock.pondSlots.push({
        slot: index,
        fishId,
        placedAt: now,
        timingVersion: 2,
        stolenCount: 0,
        stolenBySeats: 0,
      })
    return { message: 'Fish fry planted.', tone: 'success' }
  },
  'harvest-fish': ({ self, now, player }, action) => {
    const stock = productionFor(self, now)
    const ready = stock.pondSlots.filter(
      (fish) =>
        ('slot' in action ? fish.slot === action.slot : fish.fishId === action.fishId) &&
        now >= fish.placedAt + fishGrowMs(fish),
    )
    if (!ready.length) throw new Error('This fish is not ready.')
    const id = ready[0].fishId
    const spec = POND_CATALOG[id]
    const quantity = ready.reduce((sum, fish) => sum + spec.harvestQty - fish.stolenCount, 0)
    stock.fish[id] = addStock(stock.fish[id] ?? 0, quantity)
    stock.pondSlots = stock.pondSlots.filter((fish) => !ready.includes(fish))
    stock.fishBook = withBit(stock.fishBook, FISH_IDS.indexOf(id))
    grantXp(self, spec.harvestXp * ready.length, now, player)
    return { message: 'Fish harvested.', tone: 'success' }
  },
  'steal-fish': ({ state, self, now, player }, { ownerId, slot }) => {
    if (ownerId === player.uid) throw new Error('Harvest your own fish instead.')
    const owner = requireFarm(state, ownerId)
    const pond = productionFor(owner, now)
    const fish = pond.pondSlots.find((entry) => entry.slot === slot)
    if (
      !fish ||
      now < fish.placedAt + fishGrowMs(fish) ||
      fish.stolenCount >= 2 ||
      hasSeat(fish.stolenBySeats, self.seat)
    )
      throw new Error('This fish is not ready, already visited or reserved.')
    const stock = productionFor(self, now)
    stock.fish[fish.fishId] = addStock(stock.fish[fish.fishId] ?? 0, 1)
    fish.stolenCount += 1
    fish.stolenBySeats = withSeat(fish.stolenBySeats, self.seat)
    grantXp(self, 2, now, player)
    return { message: 'Scooped one fish.', tone: 'success' }
  },
  'sell-fish': ({ self, now }, { fishId, quantity: requested }) => {
    const stock = productionFor(self, now)
    const held = stock.fish[fishId] ?? 0
    if (!held) throw new Error('No fish of this kind to sell.')
    const quantity = wholeQuantity(requested === undefined ? held : requested, held)
    self.coins += quantity * POND_CATALOG[fishId].sellPrice
    stock.fish[fishId] = held - quantity
    return { message: 'Fish sold.', tone: 'success' }
  },
}
export { POND_HANDLERS }
