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
  'plant-fry': ({ self, now }, { slot, fishId }) => {
    const stock = productionFor(self, now)
    const spec = POND_CATALOG[fishId]
    if (!spec || self.level < spec.level) throw new Error('This fish is not unlocked.')
    if (!Number.isInteger(slot) || slot < 0 || slot >= stock.pondLevel * 2)
      throw new Error('This pond slot is locked.')
    if (stock.pondSlots.some((fish) => fish.slot === slot))
      throw new Error('This pond slot is occupied.')
    spend(self, 'coins', spec.fryCost, 'Not enough coins for this fish.')
    stock.pondSlots.push({
      slot,
      fishId,
      placedAt: now,
      timingVersion: 2,
      stolenCount: 0,
      stolenBySeats: 0,
    })
    return { message: 'Fish fry planted.', tone: 'success' }
  },
  'harvest-fish': ({ self, now, player }, { slot }) => {
    const stock = productionFor(self, now)
    const fish = stock.pondSlots.find((entry) => entry.slot === slot)
    if (!fish || now < fish.placedAt + fishGrowMs(fish)) throw new Error('This fish is not ready.')
    const spec = POND_CATALOG[fish.fishId]
    stock.fish[fish.fishId] = addStock(
      stock.fish[fish.fishId] ?? 0,
      spec.harvestQty - fish.stolenCount,
    )
    stock.pondSlots = stock.pondSlots.filter((entry) => entry.slot !== slot)
    stock.fishBook |= 2 ** FISH_IDS.indexOf(fish.fishId)
    grantXp(self, spec.harvestXp, now, player)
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
