import {
  ANIMAL_CATALOG,
  ANIMAL_IDS,
  byproductPrice,
  CAT_SPEC,
  ENCLOSURE_UPGRADES,
  PASTURE_LIMITS,
} from '../model/pasture.catalog.ts'
import {
  pastureStage,
  settlePasture,
  pastureHazards,
  clearPastureHazard,
  enclosureCapacity,
} from '../model/pasture.helper.ts'
import {
  productionFor,
  wholeQuantity,
  addStock,
  byproductCount,
  setByproduct,
  pastureYield,
  pastureYieldFits,
} from '../model/production.helper.ts'
import { withBit } from '../model/bitmask.helper.ts'
import { progressDaily } from '../model/daily.helper.ts'
import { MUTATION_LIMITS } from '../model/mutation.catalog.ts'
import { addPinecones, mutationStateFor } from '../model/mutation.helper.ts'
import { withSeat } from '../model/seat.helper.ts'
import { getProgress } from '../model/progression.helper.ts'
import type { PastureAnimalSlot } from '../model/types.ts'
import { requireFarm } from './plot.helper.ts'
import { grantXp, grantVisitorHelpReward, spend, appendLog } from './ledger.helper.ts'
import type { FarmActionContext, FarmActionHandlers } from './types.ts'

const pastureFor = (context: FarmActionContext, ownerId = context.player.uid) => {
  const farm = requireFarm(context.state, ownerId)
  const stock = productionFor(farm, context.now)
  settlePasture(stock, context.now)
  return { farm, stock }
}
const requireAnimal = (animals: PastureAnimalSlot[], id: string): PastureAnimalSlot => {
  const animal = animals.find((entry) => entry.id === id)
  if (!animal) throw new Error('This pasture animal is no longer here.')
  return animal
}
const collectAnimal = (context: FarmActionContext, animalId: string) => {
  const { farm, stock } = pastureFor(context)
  const animal = requireAnimal(stock.animals, animalId)
  const spec = ANIMAL_CATALOG[animal.species]
  if (!animal.readyBatches) throw new Error('No pasture produce is ready.')
  const quantity = pastureYield(animal)
  setByproduct(stock, spec.byproductId, addStock(byproductCount(stock, spec.byproductId), quantity))
  const penalty =
    pastureHazards(stock, context.now).mosquitoes *
    PASTURE_LIMITS.mosquitoXpPenalty *
    (stock.cat ? CAT_SPEC.mosquitoPenaltyMultiplier : 1)
  const xp = Math.round(
    (spec.wholeHarvestXp / spec.maxCycles) *
      animal.readyBatches *
      (1 - penalty) *
      (stock.cat ? 1 + CAT_SPEC.pastureXpBonus : 1),
  )
  animal.readyBatches = 0
  animal.stolenCount = 0
  if (animal.giant) {
    addPinecones(mutationStateFor(stock), MUTATION_LIMITS.giantCollectPinecones)
  }
  grantXp(farm, xp, context.now, context.player, 'pasture')
  progressDaily(farm, context.now, 'pastureCollected', quantity)
  appendLog(
    farm,
    context.now,
    'animal',
    context.player,
    'Collected ' + quantity + ' ' + spec.byproductId + '.',
  )
  return { animalId, product: spec.byproductId, quantity }
}
type PastureAction =
  | 'buy-animal'
  | 'upgrade-enclosure'
  | 'add-fodder'
  | 'collect-pasture'
  | 'collect-all-pasture'
  | 'harvest-animal'
  | 'steal-pasture'
  | 'swat-mosquito'
  | 'sweep-poop'
  | 'help-fodder'
  | 'sell-byproduct'
const PASTURE_HANDLERS: FarmActionHandlers<PastureAction> = {
  'buy-animal': (context, { species }) => {
    const { farm, stock } = pastureFor(context)
    const spec = ANIMAL_CATALOG[species]
    if (!spec || getProgress(farm, 'pasture').level < spec.level)
      throw new Error('This animal is not unlocked.')
    const capacity = enclosureCapacity(farm, stock, spec.enclosure)
    if (stock.animals.filter((animal) => animal.enclosure === spec.enclosure).length >= capacity)
      throw new Error('This enclosure is full.')
    spend(farm, 'coins', spec.cost, 'Not enough coins for this animal.')
    const seq = stock.animalSeq++
    stock.animals.push({
      id: 'a-' + seq,
      species,
      enclosure: spec.enclosure,
      placedAt: context.now,
      timingVersion: 2,
      lastProducedAt: context.now + spec.growMs,
      cyclesDone: 0,
      readyBatches: 0,
      stolenBySeats: 0,
    })
    if (species === 'cow') stock.cow = true
    stock.animalBook = withBit(stock.animalBook, ANIMAL_IDS.indexOf(species))
    return { message: spec.name + ' joined your pasture.', tone: 'success' }
  },
  'upgrade-enclosure': (context, { enclosure }) => {
    const { farm, stock } = pastureFor(context)
    const current = enclosure === 'nest' ? stock.nestLevel : stock.penLevel
    const next = ENCLOSURE_UPGRADES[enclosure][current]
    if (!next) throw new Error('This enclosure is fully upgraded.')
    if (getProgress(farm, 'pasture').level < next.level)
      throw new Error('This enclosure upgrade is not unlocked.')
    spend(farm, 'coins', next.cost, 'Not enough coins for this enclosure.')
    if (enclosure === 'nest') stock.nestLevel += 1
    else stock.penLevel += 1
    return { message: 'Enclosure upgraded.', tone: 'success' }
  },
  'add-fodder': (context, { quantity, source }) => {
    const amount = wholeQuantity(quantity, PASTURE_LIMITS.fodder)
    const { farm, stock } = pastureFor(context)
    if (stock.fodder + amount > PASTURE_LIMITS.fodder) throw new Error('The fodder trough is full.')
    if (source === 'barn') {
      if (farm.barn.fodder < amount) throw new Error('Not enough farm fodder.')
      farm.barn.fodder -= amount
    } else {
      if (!(PASTURE_LIMITS.fodderPacks as readonly number[]).includes(amount))
        throw new Error('Buy fodder in packs of 10 or 50.')
      spend(farm, 'coins', amount * PASTURE_LIMITS.fodderPrice, 'Not enough coins for fodder.')
    }
    stock.fodder += amount
    return { message: 'Fodder added.', tone: 'success' }
  },
  'collect-pasture': (context, { animalId }) => {
    const reward = collectAnimal(context, animalId)
    return {
      message: 'Collected ' + reward.quantity + ' pasture items.',
      tone: 'success',
      pastureRewards: [reward],
    }
  },
  'collect-all-pasture': (context) => {
    const { stock } = pastureFor(context)
    const ready = stock.animals.filter((animal) => animal.readyBatches > 0)
    if (!ready.length) throw new Error('No pasture produce is ready.')
    const pastureRewards = ready.flatMap((animal) =>
      pastureYieldFits(stock, animal) ? [collectAnimal(context, animal.id)] : [],
    )
    if (!pastureRewards.length) throw new Error('Storage is full. Sell some stock first.')
    const quantity = pastureRewards.reduce((total, reward) => total + reward.quantity, 0)
    const skipped = pastureRewards.length < ready.length
    return {
      message:
        'Collected ' +
        quantity +
        ' pasture items.' +
        (skipped ? ' Storage is full for the rest.' : ''),
      tone: 'success',
      pastureRewards,
    }
  },
  'harvest-animal': (context, { animalId }) => {
    const { farm, stock } = pastureFor(context)
    const animal = requireAnimal(stock.animals, animalId)
    if (pastureStage(animal, context.now) !== 'harvestable')
      throw new Error('This animal is not ready for whole harvest.')
    const spec = ANIMAL_CATALOG[animal.species]
    const coins = animal.giant
      ? Math.round(spec.wholeHarvestCoins * MUTATION_LIMITS.giantWholeHarvestMultiplier)
      : spec.wholeHarvestCoins
    farm.coins += coins
    const pinecones = animal.giant
      ? addPinecones(mutationStateFor(stock), MUTATION_LIMITS.giantWholeHarvestPinecones)
      : 0
    grantXp(
      farm,
      Math.round(spec.wholeHarvestXp * (stock.cat ? 1 + CAT_SPEC.pastureXpBonus : 1)),
      context.now,
      context.player,
      'pasture',
    )
    stock.animals = stock.animals.filter((entry) => entry.id !== animalId)
    stock.cow = stock.animals.some((entry) => entry.species === 'cow')
    return {
      message: 'Harvested ' + spec.name + '.',
      tone: 'success',
      pastureRewards: [{ animalId, product: 'coin', quantity: coins }],
      ...(pinecones > 0 ? { pinecones } : {}),
    }
  },
  'steal-pasture': (context, { ownerId, animalId }) => {
    if (ownerId === context.player.uid) throw new Error('Collect your own pasture instead.')
    const { stock } = pastureFor(context, ownerId)
    const animal = requireAnimal(stock.animals, animalId)
    if (
      !animal.readyBatches ||
      animal.stolenBySeats !== 0 ||
      (animal.stolenCount ?? 0) >= animal.readyBatches
    )
      throw new Error('This pasture batch was already visited or is reserved.')
    const spec = ANIMAL_CATALOG[animal.species]
    const visitor = productionFor(context.self, context.now)
    setByproduct(visitor, spec.byproductId, addStock(byproductCount(visitor, spec.byproductId), 1))
    animal.stolenCount = (animal.stolenCount ?? 0) + 1
    animal.stolenBySeats = withSeat(animal.stolenBySeats, context.self.seat)
    grantXp(context.self, 2, context.now, context.player, 'pasture')
    return {
      message: 'Stole one pasture item.',
      tone: 'success',
      pastureRewards: [{ animalId, product: spec.byproductId, quantity: 1 }],
    }
  },
  'swat-mosquito': (context, { ownerId }) => {
    const { farm, stock } = pastureFor(context, ownerId)
    clearPastureHazard(stock, context.now, 'mosquitoes')
    if (ownerId === context.player.uid)
      grantXp(context.self, 4, context.now, context.player, 'pasture')
    else
      grantVisitorHelpReward(
        context.self,
        context.now,
        context.player,
        { xp: 4, coins: 1 },
        farm.seat,
        'pasture',
      )
    progressDaily(context.self, context.now, 'hazardsCleared')
    return { message: 'Mosquito swatted.', tone: 'success' }
  },
  'sweep-poop': (context, { ownerId }) => {
    const { farm, stock } = pastureFor(context, ownerId)
    stock.poop = addStock(stock.poop, 1)
    clearPastureHazard(stock, context.now, 'poop')
    if (ownerId === context.player.uid)
      grantXp(context.self, 4, context.now, context.player, 'pasture')
    else
      grantVisitorHelpReward(
        context.self,
        context.now,
        context.player,
        { xp: 4, coins: 5 },
        farm.seat,
        'pasture',
      )
    progressDaily(context.self, context.now, 'hazardsCleared')
    return { message: 'Poop swept into the owner inventory.', tone: 'success' }
  },
  'help-fodder': (context, { ownerId, source }) => {
    if (ownerId === context.player.uid) throw new Error('Use your own fodder controls.')
    const { farm, stock } = pastureFor(context, ownerId)
    if (stock.fodder + 10 > PASTURE_LIMITS.fodder) throw new Error('The fodder trough is full.')
    const payment = source ?? (context.self.barn.fodder >= 10 ? 'barn' : 'coins')
    if (payment === 'barn') {
      if (context.self.barn.fodder < 10) throw new Error('Not enough farm fodder.')
      context.self.barn.fodder -= 10
    } else spend(context.self, 'coins', 50, 'Not enough coins to help with fodder.')
    stock.fodder += 10
    grantVisitorHelpReward(
      context.self,
      context.now,
      context.player,
      { xp: 6, coins: 60 },
      farm.seat,
      'pasture',
    )
    return { message: 'Added fodder to your friend trough.', tone: 'success' }
  },
  'sell-byproduct': (context, { byproductId, quantity: requested }) => {
    const stock = productionFor(context.self, context.now)
    const held = byproductId === 'poop' ? stock.poop : byproductCount(stock, byproductId)
    if (!held) throw new Error('Nothing to sell.')
    const quantity = wholeQuantity(requested === undefined ? held : requested, held)
    context.self.coins += quantity * byproductPrice(byproductId)
    if (byproductId === 'poop') stock.poop = held - quantity
    else setByproduct(stock, byproductId, held - quantity)
    return { message: 'Pasture stock sold.', tone: 'success' }
  },
}
export { PASTURE_HANDLERS, pastureFor }
