import { withBit } from '../model/bitmask.helper.ts'
import { CROP_CATALOG } from '../model/crops.catalog.ts'
import { evaluatePlot, utcDayKey } from '../model/growth.helper.ts'
import { MUTATION_LIMITS, RAT_SHOP_CATALOG } from '../model/mutation.catalog.ts'
import {
  addPinecones,
  canBlessAnimal,
  formatWeightKg,
  mutationStateFor,
  pickRareSeedReward,
  recordGiantWeight,
  rollFriendBlessGiant,
  rollGiantWeightTenths,
} from '../model/mutation.helper.ts'
import { ANIMAL_CATALOG, ANIMAL_IDS } from '../model/pasture.catalog.ts'
import { enclosureCapacity, settlePasture } from '../model/pasture.helper.ts'
import { productionFor } from '../model/production.helper.ts'
import { getProgress } from '../model/progression.helper.ts'
import { withSeat } from '../model/seat.helper.ts'
import type { AnimalId, FarmMutationState, PlayerFarm, RatShopOfferId } from '../model/types.ts'
import { appendLog, grantXp } from './ledger.helper.ts'
import { requireFarm, requirePlot } from './plot.helper.ts'
import type { FarmActionContext, FarmActionHandlers } from './types.ts'

type MutationAction = 'apply-catalyst' | 'pet-friend-animal' | 'use-giant-charm' | 'buy-rat-offer'

const grantGiantGiftToVisitor = (
  visitorFarm: PlayerFarm,
  species: AnimalId,
  seed: string,
  now: number,
): { giftedAnimal: boolean; extraPinecones: number } => {
  const visitorStock = productionFor(visitorFarm, now)
  settlePasture(visitorStock, now)
  const spec = ANIMAL_CATALOG[species]
  const unlocked = getProgress(visitorFarm, 'pasture').level >= spec.level
  const count = visitorStock.animals.filter((entry) => entry.enclosure === spec.enclosure).length
  const capacity = enclosureCapacity(visitorFarm, visitorStock, spec.enclosure)
  if (!unlocked || count >= capacity) {
    visitorFarm.coins += MUTATION_LIMITS.giantGiftFallbackCoins
    const extraPinecones = addPinecones(
      mutationStateFor(visitorStock),
      MUTATION_LIMITS.giantGiftFallbackPinecones,
    )
    return { giftedAnimal: false, extraPinecones }
  }
  const weightTenths = rollGiantWeightTenths(species, `gift:${seed}`)
  const seq = visitorStock.animalSeq++
  visitorStock.animals.push({
    id: 'a-' + seq,
    species,
    enclosure: spec.enclosure,
    placedAt: now,
    timingVersion: 2,
    lastProducedAt: now + spec.growMs,
    cyclesDone: 0,
    readyBatches: 0,
    stolenBySeats: 0,
    giant: true,
    weightTenths,
  })
  if (species === 'cow') visitorStock.cow = true
  visitorStock.animalBook = withBit(visitorStock.animalBook, ANIMAL_IDS.indexOf(species))
  recordGiantWeight(mutationStateFor(visitorStock), species, weightTenths, now)
  return { giftedAnimal: true, extraPinecones: 0 }
}

const applyRatOfferReward = (
  context: FarmActionContext,
  mutation: FarmMutationState,
  offerId: RatShopOfferId,
): string => {
  const offer = RAT_SHOP_CATALOG[offerId]
  if (offerId === 'catalyst') {
    if (mutation.catalysts + offer.quantity > MUTATION_LIMITS.maxCatalysts) {
      throw new Error('Mutation catalyst stock is full.')
    }
    mutation.catalysts += offer.quantity
    return 'Received 1 Mutation Catalyst.'
  }
  if (offerId === 'giant-charm') {
    if (mutation.giantCharms + offer.quantity > MUTATION_LIMITS.maxGiantCharms) {
      throw new Error('Giant charm stock is full.')
    }
    mutation.giantCharms += offer.quantity
    return 'Received 1 Giant Pasture Charm.'
  }
  if (offerId === 'fast-fert-pack') {
    context.self.items.fertilizerFast += offer.quantity
    return `Received ${offer.quantity} Fast Fertilizers.`
  }
  if (offerId === 'instant-fert') {
    context.self.items.fertilizerInstant += offer.quantity
    return 'Received 1 Instant Fertilizer.'
  }
  const seedKey = `${context.self.uid}:${context.now}:${mutation.pinecones}:${context.self.xp}`
  const cropId = pickRareSeedReward(context.self, seedKey)
  context.self.seeds[cropId] += offer.quantity
  return `Received 1 ${CROP_CATALOG[cropId].name} seed from the Mystery Rat.`
}

const MUTATION_HANDLERS: FarmActionHandlers<MutationAction> = {
  'apply-catalyst': ({ self, now }, { plotIndex }) => {
    const plot = requirePlot(self, plotIndex)
    if (!plot.unlocked || !plot.cropId || plot.withered) {
      throw new Error('Choose a growing crop for the Mutation Catalyst.')
    }
    if (evaluatePlot(plot, now).stage === 'mature') {
      throw new Error('This crop is already ripe to harvest.')
    }
    if (plot.catalystUsed) {
      throw new Error('This plot already has a Mutation Catalyst.')
    }
    const mutation = mutationStateFor(productionFor(self, now))
    if (mutation.catalysts <= 0) {
      throw new Error('Buy a Mutation Catalyst from the Mystery Rat first.')
    }
    mutation.catalysts -= 1
    plot.catalystUsed = true
    return {
      message: 'Applied Mutation Catalyst! Higher chance of rare crop mutation.',
      tone: 'success',
      floatingText: 'Catalyst ✨',
      plotIndex,
    }
  },
  'pet-friend-animal': ({ state, self, player, now }, { ownerId, animalId }) => {
    if (ownerId === player.uid) {
      throw new Error('Visit a teammate pasture to send a Giant Blessing.')
    }
    const owner = requireFarm(state, ownerId)
    const ownerStock = productionFor(owner, now)
    settlePasture(ownerStock, now)
    const animal = ownerStock.animals.find((entry) => entry.id === animalId)
    if (!animal) throw new Error('This pasture animal is no longer here.')
    if (!canBlessAnimal(animal, self.seat)) {
      throw new Error('This animal is already giant or blessed by you.')
    }
    const visitorStock = productionFor(self, now)
    const visitorMutation = mutationStateFor(visitorStock)
    const dayKey = utcDayKey(now)
    const usedToday =
      visitorMutation.dailyBlessDayKey === dayKey ? (visitorMutation.dailyBlessCount ?? 0) : 0
    if (usedToday >= MUTATION_LIMITS.dailyBlessLimit) {
      throw new Error('Daily Giant Blessing limit reached (10/day).')
    }
    const triggered = rollFriendBlessGiant(animal, player.uid, now)
    animal.blessedBySeats = withSeat(animal.blessedBySeats ?? 0, self.seat)
    visitorMutation.dailyBlessDayKey = dayKey
    visitorMutation.dailyBlessCount = usedToday + 1
    self.coins += MUTATION_LIMITS.blessCoins
    let pinecones = addPinecones(visitorMutation, MUTATION_LIMITS.blessPinecones)
    grantXp(self, MUTATION_LIMITS.blessXp, now, player, 'pasture')
    const spec = ANIMAL_CATALOG[animal.species]
    if (!triggered) {
      appendLog(owner, now, 'giant-bless', player, `Petted ${spec.name} for a Giant Blessing.`)
      return {
        message: `Petted ${spec.name}! +${pinecones} pinecones and +${MUTATION_LIMITS.blessCoins} coins.`,
        tone: 'success',
        pinecones,
        giantTriggered: false,
      }
    }
    const weightTenths = rollGiantWeightTenths(animal.species, `${animal.id}:${player.uid}:${now}`)
    animal.giant = true
    animal.weightTenths = weightTenths
    recordGiantWeight(mutationStateFor(ownerStock), animal.species, weightTenths, now)
    const gift = grantGiantGiftToVisitor(self, animal.species, `${animal.id}:${now}`, now)
    pinecones += gift.extraPinecones
    appendLog(
      owner,
      now,
      'giant-bless',
      player,
      `Triggered Giant ${spec.name} (${formatWeightKg(weightTenths)})!`,
    )
    return {
      message: gift.giftedAnimal
        ? `Giant ${spec.name} (${formatWeightKg(weightTenths)})! You received a Giant cub too!`
        : `Giant ${spec.name} (${formatWeightKg(weightTenths)})! Bonus +${pinecones} pinecones.`,
      tone: 'success',
      pinecones,
      giantTriggered: true,
    }
  },
  'use-giant-charm': ({ self, player, now }, { animalId }) => {
    const stock = productionFor(self, now)
    settlePasture(stock, now)
    const animal = stock.animals.find((entry) => entry.id === animalId)
    if (!animal) throw new Error('This pasture animal is no longer here.')
    if (animal.giant) throw new Error('This animal is already giant.')
    const mutation = mutationStateFor(stock)
    if (mutation.giantCharms <= 0) {
      throw new Error('Buy a Giant Pasture Charm from the Mystery Rat first.')
    }
    mutation.giantCharms -= 1
    const weightTenths = rollGiantWeightTenths(animal.species, `charm:${animal.id}:${now}`)
    animal.giant = true
    animal.weightTenths = weightTenths
    recordGiantWeight(mutation, animal.species, weightTenths, now)
    const spec = ANIMAL_CATALOG[animal.species]
    appendLog(
      self,
      now,
      'giant-bless',
      player,
      `Used Giant Charm on ${spec.name} (${formatWeightKg(weightTenths)})!`,
    )
    return {
      message: `${spec.name} grew into a Giant (${formatWeightKg(weightTenths)})!`,
      tone: 'success',
      giantTriggered: true,
    }
  },
  'buy-rat-offer': (context, { offerId }) => {
    const offer = RAT_SHOP_CATALOG[offerId]
    if (!offer) throw new Error('Unknown Mystery Rat offer.')
    const stock = productionFor(context.self, context.now)
    const mutation = mutationStateFor(stock)
    if (mutation.pinecones < offer.pineconeCost) {
      throw new Error(`Need ${offer.pineconeCost} pinecones for this offer.`)
    }
    mutation.pinecones -= offer.pineconeCost
    const message = applyRatOfferReward(context, mutation, offerId)
    return { message, tone: 'success' }
  },
}

export { MUTATION_HANDLERS }
