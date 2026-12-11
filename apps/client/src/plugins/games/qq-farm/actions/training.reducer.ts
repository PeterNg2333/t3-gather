import { CROP_IDS } from '../model/crops.catalog.ts'
import { trainingOffer } from '../model/progression-training.helper.ts'
import type { FarmActionHandlers } from './types.ts'
import { grantXp, spend } from './ledger.helper.ts'

const TRAINING_HANDLERS: FarmActionHandlers<'train-domain'> = {
  'train-domain': ({ self, now, player }, { domain, cropId }) => {
    if (domain !== 'pasture' && domain !== 'workshop') throw new Error('Choose a training domain.')
    if (!(CROP_IDS as readonly string[]).includes(cropId))
      throw new Error('Choose a harvested crop.')
    const offer = trainingOffer(self, domain, now)
    if (offer.capped) throw new Error('Raise your Farm level before training.')
    if (offer.remaining === 0) throw new Error('Training resets at midnight JST.')
    if (offer.nextAt > now) throw new Error('Wait one hour between training sessions.')
    if ((self.barn[cropId] ?? 0) < offer.cropQuantity)
      throw new Error('Not enough harvested crops.')
    spend(self, 'coins', offer.cost, 'Not enough coins for this training session.')
    self.barn[cropId] -= offer.cropQuantity
    const progress = (self[domain === 'pasture' ? 'pastureProgress' : 'workshopProgress'] ??= {
      xp: 0,
      level: 1,
    })
    const count = progress.training?.dayKey === offer.dayKey ? progress.training.count : 0
    progress.training = { dayKey: offer.dayKey, count: count + 1, lastAt: now, sessionXp: offer.xp }
    grantXp(self, offer.xp, now, player, domain)
    return {
      message: `Training complete: +${offer.xp} ${domain === 'pasture' ? 'Pasture' : 'Workshop'} XP.`,
      tone: 'success',
    }
  },
}

export { TRAINING_HANDLERS }
