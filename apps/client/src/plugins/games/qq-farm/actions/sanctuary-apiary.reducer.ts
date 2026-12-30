import { evaluatePlot, hashString } from '../model/growth.helper.ts'
import { addPinecones, mutationStateFor } from '../model/mutation.helper.ts'
import { productionFor, wholeQuantity } from '../model/production.helper.ts'
import { RELIC_CATALOG, SANCTUARY_LIMITS } from '../model/sanctuary.catalog.ts'
import {
  apiaryStatus,
  grantRelicToGallery,
  rollRelicDrop,
  sanctuaryStateFor,
} from '../model/sanctuary.helper.ts'
import type { ReadyProduction } from '../model/production.helper.ts'
import type { RelicId } from '../model/types.ts'
import { appendLog, grantXp } from './ledger.helper.ts'
import type { FarmActionHandlers } from './types.ts'

type GalleryApiaryAction =
  | 'set-relic-showcase'
  | 'upgrade-apiary'
  | 'collect-apiary'
  | 'sell-apiary-goods'
  | 'use-royal-jelly'

const grantRelicReward = (
  stock: ReadyProduction,
  relicId: RelicId | undefined,
  now: number,
): number => {
  if (!relicId) return 0
  const sanctuary = sanctuaryStateFor(stock)
  const result = grantRelicToGallery(sanctuary.gallery, relicId, now)
  if (result.maxedPinecones <= 0) return 0
  return addPinecones(mutationStateFor(stock), result.maxedPinecones)
}

const GALLERY_APIARY_HANDLERS: FarmActionHandlers<GalleryApiaryAction> = {
  'set-relic-showcase': ({ self, now }, { slot, relicId }) => {
    if (!Number.isSafeInteger(slot) || slot < 0 || slot >= SANCTUARY_LIMITS.maxShowcaseSlots) {
      throw new Error('Choose a valid relic showcase pedestal.')
    }
    const stock = productionFor(self, now)
    const { gallery } = sanctuaryStateFor(stock)
    if (relicId === null) {
      if (slot >= gallery.showcase.length) {
        throw new Error('That showcase pedestal is already empty.')
      }
      gallery.showcase.splice(slot, 1)
      return { message: 'Removed relic from the showcase pedestal.', tone: 'info' }
    }
    if (!RELIC_CATALOG[relicId] || !gallery.relics[relicId]) {
      throw new Error('Collect this relic before placing it on a showcase pedestal.')
    }
    const filtered = gallery.showcase.filter((entry) => entry !== relicId)
    const clampedIndex = Math.min(slot, filtered.length)
    filtered.splice(clampedIndex, 0, relicId)
    gallery.showcase = filtered.slice(0, SANCTUARY_LIMITS.maxShowcaseSlots)
    return { message: 'Updated Relic Gallery showcase pedestal!', tone: 'success' }
  },

  'upgrade-apiary': ({ self, player, now }) => {
    const stock = productionFor(self, now)
    const sanctuary = sanctuaryStateFor(stock)
    const status = apiaryStatus(self, now)
    if (!status.nextLevelSpec) {
      throw new Error('Your Apiary is already at maximum level.')
    }
    if (self.level < status.nextLevelSpec.unlockLevel) {
      throw new Error(
        `Apiary Lv.${status.nextLevelSpec.level} unlocks at Farm Lv.${status.nextLevelSpec.unlockLevel}.`,
      )
    }
    if (self.coins < status.nextLevelSpec.cost) {
      throw new Error(`Need ${status.nextLevelSpec.cost} coins to upgrade the Apiary.`)
    }
    self.coins -= status.nextLevelSpec.cost
    const wasUnbuilt = sanctuary.apiary.level === 0
    sanctuary.apiary.level = status.nextLevelSpec.level
    if (wasUnbuilt) sanctuary.apiary.lastCollectedAt = now
    const verb = wasUnbuilt ? 'Built' : 'Upgraded'
    appendLog(self, now, 'apiary', player, `${verb} Apiary to Lv.${sanctuary.apiary.level}.`)
    return {
      message: `${verb} Apiary to Lv.${sanctuary.apiary.level}!`,
      tone: 'success',
    }
  },

  'collect-apiary': ({ self, player, now }) => {
    const stock = productionFor(self, now)
    const sanctuary = sanctuaryStateFor(stock)
    const status = apiaryStatus(self, now)
    if (status.level <= 0) throw new Error('Build the Apiary first.')
    if (!status.ready) throw new Error('Bees are still gathering nectar.')
    if (
      sanctuary.apiary.honey >= SANCTUARY_LIMITS.maxApiaryStock &&
      sanctuary.apiary.royalJelly >= SANCTUARY_LIMITS.maxApiaryStock
    ) {
      throw new Error('Apiary storage is full. Sell or use honey first.')
    }
    const seed = `apiary:${self.uid}:${status.level}:${sanctuary.apiary.lastCollectedAt}:${now}:${status.activeFlowers}`
    const jellyRoll = hashString(`jelly:${seed}`) % 10_000
    const gotJelly = jellyRoll < Math.round(status.royalJellyChance * 10_000) ? 1 : 0
    const honeyBefore = sanctuary.apiary.honey
    const jellyBefore = sanctuary.apiary.royalJelly
    sanctuary.apiary.honey = Math.min(
      SANCTUARY_LIMITS.maxApiaryStock,
      honeyBefore + status.expectedHoney,
    )
    sanctuary.apiary.royalJelly = Math.min(SANCTUARY_LIMITS.maxApiaryStock, jellyBefore + gotJelly)
    const gainedHoney = sanctuary.apiary.honey - honeyBefore
    const gainedJelly = sanctuary.apiary.royalJelly - jellyBefore
    sanctuary.apiary.lastCollectedAt = now
    const relicChance =
      SANCTUARY_LIMITS.apiaryBaseRelicChance +
      status.level * SANCTUARY_LIMITS.apiaryLevelRelicStep +
      (gainedJelly > 0 ? 0.1 : 0)
    const relicId =
      rollRelicDrop(relicChance, `apiary-relic:${seed}`, status.level * 2) ?? undefined
    const bonusPinecones = grantRelicReward(stock, relicId, now)
    grantXp(self, 12 + status.level * 6, now, player)
    const jellyNote = gainedJelly > 0 ? ` & +${gainedJelly} Royal Jelly` : ''
    const summary = `Collected +${gainedHoney} Honey${jellyNote}!`
    appendLog(self, now, 'apiary', player, summary)
    return {
      message: summary,
      tone: 'success',
      ...(bonusPinecones > 0 ? { pinecones: bonusPinecones } : {}),
      ...(relicId ? { relicId } : {}),
    }
  },

  'sell-apiary-goods': ({ self, now }, { item, quantity }) => {
    const stock = productionFor(self, now)
    const { apiary } = sanctuaryStateFor(stock)
    const field = item === 'honey' ? 'honey' : 'royalJelly'
    const held = apiary[field]
    if (held <= 0) throw new Error('Nothing to sell.')
    const amount = quantity === undefined ? held : wholeQuantity(quantity, held)
    const unitPrice =
      item === 'honey' ? SANCTUARY_LIMITS.honeySellPrice : SANCTUARY_LIMITS.royalJellySellPrice
    const earnings = amount * unitPrice
    apiary[field] -= amount
    self.coins += earnings
    const label = item === 'honey' ? 'Honey' : 'Royal Jelly'
    return {
      message: `Sold ${amount}× ${label} for ${earnings} coins.`,
      tone: 'success',
    }
  },

  'use-royal-jelly': ({ self, player, now }) => {
    const stock = productionFor(self, now)
    const { apiary } = sanctuaryStateFor(stock)
    if (apiary.royalJelly <= 0) {
      throw new Error('Collect Royal Jelly from your Apiary first.')
    }
    const growing = self.plots.filter(
      (plot) =>
        plot.unlocked &&
        plot.cropId !== null &&
        !plot.withered &&
        evaluatePlot(plot, now).stage !== 'mature',
    )
    if (growing.length === 0) {
      throw new Error('Plant a growing crop before using Royal Jelly Tonic.')
    }
    apiary.royalJelly -= 1
    for (const plot of growing) {
      plot.reducedMs += SANCTUARY_LIMITS.royalJellyTrimMs
    }
    grantXp(self, SANCTUARY_LIMITS.royalJellyXp, now, player)
    return {
      message: `Royal Jelly Tonic boosted ${growing.length} growing plots (-1h) and +${SANCTUARY_LIMITS.royalJellyXp} XP!`,
      tone: 'success',
    }
  },
}

export { GALLERY_APIARY_HANDLERS, grantRelicReward }
