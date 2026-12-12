import type { PlayerFarm } from '../model/types.ts'
import type { TrainingCrops } from '../model/progression-training.helper.ts'
import { CROP_IDS } from '../model/crops.catalog.ts'
import { TRAINING_DOMAINS, trainingOffer } from '../model/progression-training.helper.ts'
import type { FarmActionHandlers } from './types.ts'
import { grantXp, spend } from './ledger.helper.ts'

const DOMAIN_LABEL = { farm: 'Farm', pasture: 'Pasture', workshop: 'Workshop' } as const

const checkCrops = (self: PlayerFarm, crops: TrainingCrops) => {
  if (!crops || Object.keys(crops).some((id) => !CROP_IDS.some((crop) => crop === id)))
    throw new Error('Choose a harvested crop.')
  for (const id of CROP_IDS) {
    const count = crops[id] ?? 0
    if (!Number.isSafeInteger(count) || count < 0 || count > (self.barn[id] ?? 0))
      throw new Error('Not enough harvested crops.')
  }
}
const TRAINING_HANDLERS: FarmActionHandlers<'train-domain'> = {
  'train-domain': ({ self, now, player }, { domain, crops, xp }) => {
    if (!TRAINING_DOMAINS.includes(domain)) throw new Error('Choose a training domain.')
    checkCrops(self, crops)
    const offer = trainingOffer(self, domain, crops)
    if (offer.capped) throw new Error('Raise your Farm level before training.')
    if (self.coins < xp) throw new Error('Not enough coins for this training session.')
    if (
      xp !== offer.xp ||
      !Number.isSafeInteger(xp) ||
      (xp <= 0 && !offer.earnedLevel) ||
      CROP_IDS.some((id) => (offer.used[id] ?? 0) !== (crops[id] ?? 0))
    )
      throw new Error('Choose a harvested crop.')
    spend(self, 'coins', xp, 'Not enough coins for this training session.')
    for (const id of CROP_IDS) {
      const count = offer.used[id]
      if (count) self.barn[id] -= count
    }
    self.trainingCredit = offer.credit
    grantXp(self, xp, now, player, domain, 'training')
    if (offer.earnedLevel)
      return { message: `Reached ${DOMAIN_LABEL[domain]} Lv.${offer.level}!`, tone: 'success' }
    return { message: `Training complete: +${xp} ${DOMAIN_LABEL[domain]} XP.`, tone: 'success' }
  },
}

export { TRAINING_HANDLERS }
