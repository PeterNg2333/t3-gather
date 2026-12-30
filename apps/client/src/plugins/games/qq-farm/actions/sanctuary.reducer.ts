import { CROP_CATALOG } from '../model/crops.catalog.ts'
import { MUTATION_LIMITS } from '../model/mutation.catalog.ts'
import { addPinecones, mutationStateFor, pickRareSeedReward } from '../model/mutation.helper.ts'
import { productionFor } from '../model/production.helper.ts'
import {
  EXPEDITION_SATCHEL_CATALOG,
  EXPEDITION_ZONE_CATALOG,
  SANCTUARY_LIMITS,
  WISH_ITEM_CATALOG,
} from '../model/sanctuary.catalog.ts'
import {
  effectiveWishingTree,
  expeditionStatus,
  resolveExpeditionLoot,
  rollRelicDrop,
  sanctuaryStateFor,
  unlockedCompanions,
  wishRewardQuantity,
  wishStatus,
} from '../model/sanctuary.helper.ts'
import { hasSeat, withSeat } from '../model/seat.helper.ts'
import type {
  CropId,
  ExpeditionBonusItemId,
  ExpeditionSatchelId,
  FarmMutationState,
  PlayerFarm,
  ProductId,
  WishItemId,
} from '../model/types.ts'
import type { ReadyProduction } from '../model/production.helper.ts'
import { appendLog, grantXp } from './ledger.helper.ts'
import { requireFarm } from './plot.helper.ts'
import { GALLERY_APIARY_HANDLERS, grantRelicReward } from './sanctuary-apiary.reducer.ts'
import type { FarmActionContext, FarmActionHandlers } from './types.ts'

type ExpeditionWishAction =
  'start-expedition' | 'claim-expedition' | 'set-wish' | 'bless-wishing-tree' | 'claim-wish'

const consumeExpeditionSatchel = (
  self: PlayerFarm,
  stock: ReadyProduction,
  satchelId: ExpeditionSatchelId,
  cropId?: CropId,
  productId?: ProductId,
): void => {
  const satchel = EXPEDITION_SATCHEL_CATALOG[satchelId]
  if (satchelId === 'coin-pouch') {
    if (self.coins < satchel.coinCost) {
      throw new Error(`Need ${satchel.coinCost} coins to pack this travel satchel.`)
    }
    self.coins -= satchel.coinCost
    return
  }
  if (satchelId === 'crop-bento') {
    if (!cropId || (self.barn[cropId] ?? 0) < satchel.cropQuantity) {
      throw new Error(`Need ${satchel.cropQuantity} harvested crops in your barn for Crop Bento.`)
    }
    self.barn[cropId] -= satchel.cropQuantity
    return
  }
  if (satchelId === 'workshop-crate') {
    if (!productId || (stock.products[productId] ?? 0) < satchel.productQuantity) {
      throw new Error('Need 1 workshop product for the Workshop Crate.')
    }
    stock.products[productId] = (stock.products[productId] ?? 0) - satchel.productQuantity
    return
  }
  const sanctuary = sanctuaryStateFor(stock)
  if (sanctuary.apiary.honey < satchel.honeyQuantity) {
    throw new Error(`Need ${satchel.honeyQuantity} honey from your Apiary for the Honey Pack.`)
  }
  sanctuary.apiary.honey -= satchel.honeyQuantity
}

const grantExpeditionBonusItem = (
  self: PlayerFarm,
  mutation: FarmMutationState,
  item: ExpeditionBonusItemId | undefined,
): ExpeditionBonusItemId | undefined => {
  if (!item) return undefined
  if (item === 'fast-fert') {
    self.items.fertilizerFast += 1
    return item
  }
  if (item === 'catalyst') {
    if (mutation.catalysts >= MUTATION_LIMITS.maxCatalysts) return undefined
    mutation.catalysts += 1
    return item
  }
  if (mutation.giantCharms >= MUTATION_LIMITS.maxGiantCharms) return undefined
  mutation.giantCharms += 1
  return item
}

const applyWishPayout = (
  context: FarmActionContext,
  stock: ReadyProduction,
  wishId: WishItemId,
  quantity: number,
): string => {
  const mutation = mutationStateFor(stock)
  if (wishId === 'fast-fertilizer') {
    context.self.items.fertilizerFast += quantity
    return `${quantity}× Fast Fertilizer`
  }
  if (wishId === 'mutation-catalyst') {
    const added = Math.min(quantity, MUTATION_LIMITS.maxCatalysts - mutation.catalysts)
    mutation.catalysts += Math.max(0, added)
    return `${added}× Mutation Catalyst`
  }
  if (wishId === 'giant-charm') {
    const added = Math.min(quantity, MUTATION_LIMITS.maxGiantCharms - mutation.giantCharms)
    mutation.giantCharms += Math.max(0, added)
    return `${added}× Giant Charm`
  }
  if (wishId === 'pinecone-bundle') {
    const added = addPinecones(mutation, quantity)
    return `${added}× Pinecones`
  }
  const picks: string[] = []
  for (let index = 0; index < quantity; index += 1) {
    const cropId = pickRareSeedReward(
      context.self,
      `wish:${context.self.uid}:${context.now}:${index}`,
    )
    context.self.seeds[cropId] += 1
    picks.push(CROP_CATALOG[cropId].name)
  }
  return `${picks.join(', ')} seed`
}

const EXPEDITION_WISH_HANDLERS: FarmActionHandlers<ExpeditionWishAction> = {
  'start-expedition': ({ self, player, now }, action) => {
    const zone = EXPEDITION_ZONE_CATALOG[action.zoneId]
    if (!zone) throw new Error('Choose a valid expedition zone.')
    if (!EXPEDITION_SATCHEL_CATALOG[action.satchelId]) {
      throw new Error('Choose a valid travel satchel.')
    }
    if (!unlockedCompanions(self).includes(action.companion)) {
      throw new Error('Unlock this pet companion before sending it on an expedition.')
    }
    const stock = productionFor(self, now)
    const sanctuary = sanctuaryStateFor(stock)
    if (sanctuary.expedition.active) {
      throw new Error('Your pet is already out on an expedition.')
    }
    consumeExpeditionSatchel(self, stock, action.satchelId, action.cropId, action.productId)
    sanctuary.expedition.active = {
      zoneId: action.zoneId,
      companion: action.companion,
      satchelId: action.satchelId,
      startedAt: now,
      returnsAt: now + zone.durationMs,
      ...(action.satchelId === 'crop-bento' && action.cropId ? { cropId: action.cropId } : {}),
      ...(action.satchelId === 'workshop-crate' && action.productId
        ? { productId: action.productId }
        : {}),
    }
    appendLog(self, now, 'expedition', player, `Sent ${action.companion} to ${action.zoneId}.`)
    return { message: 'Pet expedition departed! Check back when it returns.', tone: 'success' }
  },

  'claim-expedition': ({ self, player, now }) => {
    const stock = productionFor(self, now)
    const sanctuary = sanctuaryStateFor(stock)
    const status = expeditionStatus(sanctuary.expedition, now)
    if (!status.active) throw new Error('No pet expedition is currently active.')
    if (!status.ready) throw new Error('Your pet is still traveling on its expedition.')
    const active = status.active
    const loot = resolveExpeditionLoot(self, active, sanctuary.expedition.completedCount)
    sanctuary.expedition.active = null
    sanctuary.expedition.completedCount = Math.min(
      SANCTUARY_LIMITS.maxCompletedExpeditions,
      sanctuary.expedition.completedCount + 1,
    )
    const mutation = mutationStateFor(stock)
    self.coins += loot.coins
    let pinecones = addPinecones(mutation, loot.pinecones)
    const bonusItem = grantExpeditionBonusItem(self, mutation, loot.bonusItem)
    if (loot.seedId) self.seeds[loot.seedId] += 1
    pinecones += grantRelicReward(stock, loot.relicId, now)
    grantXp(self, loot.xp, now, player)
    const postcardId = `p-${now.toString(36)}-${sanctuary.expedition.completedCount.toString(36)}`
    sanctuary.expedition.postcards.unshift({
      id: postcardId.slice(0, 32),
      at: now,
      zoneId: active.zoneId,
      companion: active.companion,
      satchelId: active.satchelId,
      pinecones,
      coins: loot.coins,
      ...(loot.relicId ? { relicId: loot.relicId } : {}),
      ...(loot.seedId ? { seedId: loot.seedId } : {}),
      ...(bonusItem ? { bonusItem } : {}),
    })
    sanctuary.expedition.postcards.length = Math.min(
      sanctuary.expedition.postcards.length,
      SANCTUARY_LIMITS.maxPostcards,
    )
    const summary = `Expedition returned with +${loot.coins} coins and +${pinecones} pinecones!`
    appendLog(self, now, 'expedition', player, summary)
    return {
      message: summary,
      tone: 'success',
      pinecones,
      ...(loot.relicId ? { relicId: loot.relicId } : {}),
    }
  },

  'set-wish': ({ self, now }, { wishId }) => {
    if (!WISH_ITEM_CATALOG[wishId]) throw new Error('Choose a valid daily wish.')
    const stock = productionFor(self, now)
    const sanctuary = sanctuaryStateFor(stock)
    const todayTree = effectiveWishingTree(sanctuary.wishingTree, now)
    if (todayTree.claimed) {
      throw new Error('You already claimed today’s Wishing Tree reward.')
    }
    if (todayTree.wishId) {
      throw new Error('Today’s wish is already hanging on the Wishing Tree.')
    }
    sanctuary.wishingTree = { ...todayTree, wishId, wishSetAt: now }
    return { message: 'Hung your daily wish on the Wishing Tree!', tone: 'success' }
  },

  'bless-wishing-tree': ({ state, self, player, now }, { ownerId }) => {
    if (ownerId === player.uid) {
      throw new Error('Visit a teammate’s farm to bless their Wishing Tree.')
    }
    const owner = requireFarm(state, ownerId)
    const ownerStock = productionFor(owner, now)
    const ownerSanctuary = sanctuaryStateFor(ownerStock)
    const ownerTree = effectiveWishingTree(ownerSanctuary.wishingTree, now)
    if (!ownerTree.wishId || ownerTree.claimed) {
      throw new Error('This teammate has no active wish today.')
    }
    if (ownerTree.blessCount >= SANCTUARY_LIMITS.maxWishBlessings) {
      throw new Error('This Wishing Tree already reached maximum blessings today.')
    }
    if (hasSeat(ownerTree.blessedBySeats, self.seat)) {
      throw new Error('You already blessed this Wishing Tree today.')
    }
    const visitorStock = productionFor(self, now)
    const visitorSanctuary = sanctuaryStateFor(visitorStock)
    const visitorTree = effectiveWishingTree(visitorSanctuary.wishingTree, now)
    if (visitorTree.dailyBlessGivenCount >= SANCTUARY_LIMITS.maxDailyWishBlessGiven) {
      throw new Error('Daily Wishing Tree blessing limit reached (10/day).')
    }
    ownerSanctuary.wishingTree = {
      ...ownerTree,
      blessCount: ownerTree.blessCount + 1,
      blessedBySeats: withSeat(ownerTree.blessedBySeats, self.seat),
    }
    visitorSanctuary.wishingTree = {
      ...visitorTree,
      dailyBlessGivenCount: visitorTree.dailyBlessGivenCount + 1,
    }
    owner.coins += SANCTUARY_LIMITS.wishBlessHostCoins
    addPinecones(mutationStateFor(ownerStock), SANCTUARY_LIMITS.wishBlessHostPinecones)
    self.coins += SANCTUARY_LIMITS.wishBlessVisitorCoins
    let pinecones = addPinecones(
      mutationStateFor(visitorStock),
      SANCTUARY_LIMITS.wishBlessVisitorPinecones,
    )
    grantXp(self, SANCTUARY_LIMITS.wishBlessVisitorXp, now, player)
    const relicId =
      rollRelicDrop(
        SANCTUARY_LIMITS.wishBlessRelicChance,
        `wish-bless:${owner.uid}:${self.uid}:${ownerTree.dayKey}:${ownerTree.blessCount}`,
        4,
      ) ?? undefined
    pinecones += grantRelicReward(visitorStock, relicId, now)
    appendLog(owner, now, 'wish-bless', player, 'Blessed your Wishing Tree!')
    return {
      message: `Blessed ${owner.displayName}’s Wishing Tree! +${SANCTUARY_LIMITS.wishBlessVisitorCoins} coins, +${pinecones} pinecones.`,
      tone: 'success',
      pinecones,
      ...(relicId ? { relicId } : {}),
    }
  },

  'claim-wish': (context) => {
    const { self, player, now } = context
    const stock = productionFor(self, now)
    const sanctuary = sanctuaryStateFor(stock)
    const status = wishStatus(sanctuary.wishingTree, now)
    if (!status.wishId) throw new Error('Pick a daily wish on the Wishing Tree first.')
    if (status.claimed) throw new Error('You already claimed today’s Wishing Tree reward.')
    if (!status.ready) throw new Error('Your wish is still ripening. Invite teammates to bless it!')
    const quantity = wishRewardQuantity(status.wishId, status.blessCount)
    sanctuary.wishingTree = {
      dayKey: status.dayKey,
      wishId: status.wishId,
      wishSetAt: status.wishSetAt,
      blessCount: status.blessCount,
      blessedBySeats: status.blessedBySeats,
      claimed: true,
      dailyBlessGivenDayKey: status.dailyBlessGivenDayKey,
      dailyBlessGivenCount: status.dailyBlessGivenCount,
    }
    const rewardLabel = applyWishPayout(context, stock, status.wishId, quantity)
    const relicChance = Math.min(
      SANCTUARY_LIMITS.wishClaimMaxRelicChance,
      SANCTUARY_LIMITS.wishClaimBaseRelicChance +
        status.blessCount * SANCTUARY_LIMITS.wishClaimBlessRelicStep,
    )
    const relicId =
      rollRelicDrop(
        relicChance,
        `wish-claim:${self.uid}:${status.dayKey}:${status.wishId}:${status.blessCount}`,
        status.blessCount * 3,
      ) ?? undefined
    const bonusPinecones = grantRelicReward(stock, relicId, now)
    grantXp(self, SANCTUARY_LIMITS.wishClaimXp, now, player)
    const summary = `Claimed Wishing Tree reward: ${rewardLabel}!`
    appendLog(self, now, 'wish-claim', player, summary)
    return {
      message: summary,
      tone: 'success',
      ...(bonusPinecones > 0 ? { pinecones: bonusPinecones } : {}),
      ...(relicId ? { relicId } : {}),
    }
  },
}

const SANCTUARY_HANDLERS = {
  ...EXPEDITION_WISH_HANDLERS,
  ...GALLERY_APIARY_HANDLERS,
}

export { SANCTUARY_HANDLERS }
