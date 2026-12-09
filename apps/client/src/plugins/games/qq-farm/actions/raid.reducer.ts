import {
  HAZARD_LIMITS,
  STEAL_CONFIG,
  GUARD_DOG_CATALOG,
} from '@/plugins/games/qq-farm/model/constants.ts'
import { CROP_CATALOG } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import { canVisitorStealPlot, evaluatePlot } from '@/plugins/games/qq-farm/model/growth.helper.ts'
import { isDogActive, rollsDogCatch } from '@/plugins/games/qq-farm/model/guard-dog.helper.ts'
import { hasSeat, withSeat } from '@/plugins/games/qq-farm/model/seat.helper.ts'
import type {
  ActivityKind,
  EffectivePlotConditions,
  PlotState,
} from '@/plugins/games/qq-farm/model/types.ts'
import { appendLog, grantXp } from './ledger.helper.ts'
import { requireFarm, requirePlot } from './plot.helper.ts'
import type { FarmActionHandlers, TargetedActionHandler } from './types.ts'

type PrankType = 'sabotage-weed' | 'sabotage-pest'

interface PrankSpec {
  ownFarmMessage: string
  notGrowingMessage: string
  isFull: (conditions: EffectivePlotConditions) => boolean
  fullMessage: string
  apply: (plot: PlotState) => void
  logKind: ActivityKind
  logMessage: (prankster: string, cropName: string) => string
  message: (ownerName: string, cropName: string) => string
  floatingText: string
}

const PRANK_SPECS: Readonly<Record<PrankType, PrankSpec>> = {
  'sabotage-weed': {
    ownFarmMessage: 'You cannot plant weeds on your own farm.',
    notGrowingMessage: 'Choose a growing crop to plant weeds on.',
    isFull: (conditions) => conditions.weeds >= HAZARD_LIMITS.maxWeedsPerPlot,
    fullMessage: 'This plot is already full of weeds.',
    apply: (plot) => {
      plot.sabotageWeeds += 1
    },
    logKind: 'sabotage-weed',
    logMessage: (prankster, cropName) => `${prankster} sneaked weeds onto your ${cropName}!`,
    message: (ownerName, cropName) => `Planted weeds on ${ownerName}'s ${cropName}!`,
    floatingText: 'Weeds Planted!',
  },
  'sabotage-pest': {
    ownFarmMessage: 'You cannot release bugs on your own farm.',
    notGrowingMessage: 'Choose a growing crop to release bugs on.',
    isFull: (conditions) => conditions.pests >= HAZARD_LIMITS.maxPestsPerPlot,
    fullMessage: 'This plot is already swarming with bugs.',
    apply: (plot) => {
      plot.sabotagePests += 1
    },
    logKind: 'sabotage-pest',
    logMessage: (prankster, cropName) => `${prankster} released bugs onto your ${cropName}!`,
    message: (ownerName, cropName) => `Released bugs on ${ownerName}'s ${cropName}!`,
    floatingText: 'Bugs Released!',
  },
}

const prankPlot =
  (spec: PrankSpec): TargetedActionHandler =>
  ({ state, self, player, now }, action) => {
    if (action.ownerId === player.uid) {
      throw new Error(spec.ownFarmMessage)
    }
    const owner = requireFarm(state, action.ownerId)
    const plot = requirePlot(owner, action.plotIndex)
    const conditions = evaluatePlot(plot, now)
    const growingCropId =
      conditions.stage === 'mature' || conditions.stage === 'withered' ? null : plot.cropId
    if (!growingCropId) {
      throw new Error(spec.notGrowingMessage)
    }
    if (hasSeat(plot.sabotagedBySeats, self.seat)) {
      throw new Error('You already played a prank on this plot.')
    }
    if (spec.isFull(conditions)) {
      throw new Error(spec.fullMessage)
    }
    spec.apply(plot)
    plot.sabotagedBySeats = withSeat(plot.sabotagedBySeats, self.seat)
    const cropName = CROP_CATALOG[growingCropId].name
    appendLog(owner, now, spec.logKind, player, spec.logMessage(player.displayName, cropName))
    return {
      message: spec.message(owner.displayName, cropName),
      tone: 'warning',
      floatingText: spec.floatingText,
      plotIndex: action.plotIndex,
    }
  }

const RAID_HANDLERS: FarmActionHandlers<PrankType | 'steal'> = {
  'sabotage-weed': prankPlot(PRANK_SPECS['sabotage-weed']),
  'sabotage-pest': prankPlot(PRANK_SPECS['sabotage-pest']),
  steal: ({ state, self, player, now }, action) => {
    if (action.ownerId === player.uid) {
      throw new Error('Harvest your own crops instead of stealing.')
    }
    const owner = requireFarm(state, action.ownerId)
    const plot = requirePlot(owner, action.plotIndex)
    if (!plot.cropId || !canVisitorStealPlot(plot, self.seat, now)) {
      throw new Error('This crop is not ripe, already visited, or protected by owner reserve.')
    }
    const crop = CROP_CATALOG[plot.cropId]
    const caught =
      isDogActive(owner.dog, now) && rollsDogCatch(action.ownerId, player.uid, plot, owner.dog, now)
    plot.stolenBySeats = withSeat(plot.stolenBySeats, self.seat)
    if (caught) {
      const guard = GUARD_DOG_CATALOG[owner.dog.breed === 'none' ? 'shiba' : owner.dog.breed]
      const penalty = Math.min(
        self.coins,
        Math.max(guard.minimumBite, crop.sellPrice * guard.biteMultiplier),
      )
      const dogName = owner.dog.breed === 'spotted' ? 'Spotted Guard Dog' : 'Guard Dog'
      self.coins -= penalty
      owner.coins += penalty
      appendLog(
        owner,
        now,
        'dog-bite',
        player,
        `${dogName} bit ${player.displayName} trying to steal ${crop.name}! +${penalty} coins.`,
      )
      appendLog(
        self,
        now,
        'dog-bite',
        player,
        `Bitten by ${owner.displayName}'s ${dogName}! Dropped ${penalty} coins.`,
      )
      return {
        message: `Woof! ${owner.displayName}'s ${dogName} caught you! Lost ${penalty} coins.`,
        tone: 'warning',
        floatingText: `Bitten! -${penalty}c`,
        plotIndex: action.plotIndex,
        bittenByDog: true,
      }
    }
    plot.stolenCount += STEAL_CONFIG.stealAmount
    self.barn[plot.cropId] += STEAL_CONFIG.stealAmount
    grantXp(self, STEAL_CONFIG.stealXp, now, player)
    appendLog(
      owner,
      now,
      'steal',
      player,
      `${player.displayName} stole ${STEAL_CONFIG.stealAmount}× ${crop.name} from Plot #${action.plotIndex + 1}.`,
    )
    return {
      message: `Snagged ${STEAL_CONFIG.stealAmount}× ${crop.name} (+${STEAL_CONFIG.stealXp} XP)!`,
      tone: 'success',
      floatingText: `Stole +1 ${crop.name}!`,
      plotIndex: action.plotIndex,
    }
  },
}

export { RAID_HANDLERS }
