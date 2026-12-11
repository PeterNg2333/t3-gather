import { CROP_IDS } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import {
  TRAINING_DOMAINS,
  trainingCropQuantity,
  trainingOffer,
} from '@/plugins/games/qq-farm/model/progression-training.helper.ts'
import type { FarmActionHandlers } from './types.ts'
import { grantXp, spend } from './ledger.helper.ts'

const DOMAIN_LABEL = { farm: 'Farm', pasture: 'Pasture', workshop: 'Workshop' } as const

const TRAINING_HANDLERS: FarmActionHandlers<'train-domain'> = {
  'train-domain': ({ self, now, player }, { domain, cropId }) => {
    if (!(TRAINING_DOMAINS as readonly string[]).includes(domain))
      throw new Error('Choose a training domain.')
    if (cropId !== undefined && !(CROP_IDS as readonly string[]).includes(cropId))
      throw new Error('Choose a harvested crop.')
    const offer = trainingOffer(self, domain, now)
    if (offer.capped) throw new Error('Raise your Farm level before training.')
    if (offer.remaining === 0) throw new Error('Training resets at midnight JST.')
    if (offer.nextAt > now) throw new Error('Wait for the next training session.')
    if (cropId === undefined) {
      spend(self, 'coins', offer.cost, 'Not enough coins for this training session.')
    } else {
      const quantity = trainingCropQuantity(offer.cost, cropId)
      if ((self.barn[cropId] ?? 0) < quantity) throw new Error('Not enough harvested crops.')
      self.barn[cropId] -= quantity
    }
    const previous =
      domain === 'farm'
        ? self.farmTraining
        : self[domain === 'pasture' ? 'pastureProgress' : 'workshopProgress']?.training
    const training = {
      dayKey: offer.dayKey,
      count: (previous?.dayKey === offer.dayKey ? previous.count : 0) + 1,
      lastAt: now,
      sessionXp: offer.xp,
    }
    if (domain === 'farm') self.farmTraining = training
    else
      (self[domain === 'pasture' ? 'pastureProgress' : 'workshopProgress'] ??= {
        xp: 0,
        level: 1,
      }).training = training
    grantXp(self, offer.xp, now, player, domain)
    return {
      message: `Training complete: +${offer.xp} ${DOMAIN_LABEL[domain]} XP.`,
      tone: 'success',
    }
  },
}

export { TRAINING_HANDLERS }
