import { CARE_REWARDS, GROWTH_THRESHOLDS } from '@/plugins/games/qq-farm/model/constants.ts'
import {
  computeGrowthDurationMs,
  evaluatePlot,
} from '@/plugins/games/qq-farm/model/growth.helper.ts'
import type {
  ActivityKind,
  EffectivePlotConditions,
  PlotState,
} from '@/plugins/games/qq-farm/model/types.ts'
import { appendLog, grantVisitorHelpReward, grantXp } from './ledger.helper.ts'
import { requireFarm, requirePlot } from './plot.helper.ts'
import type { FarmActionHandlers, TargetedActionHandler } from './types.ts'

type CareType = 'water' | 'weed' | 'spray'

interface CareSpec {
  isNeeded: (conditions: EffectivePlotConditions) => boolean
  notNeededMessage: string
  apply: (plot: PlotState, conditions: EffectivePlotConditions, now: number) => void
  ownerMessage: string
  ownerFloatingText: string
  logKind: ActivityKind
  logMessage: (helperName: string, plotNumber: number) => string
  helpedMessage: (ownerName: string) => string
  cappedFloatingText: string
}

const HELP_REWARD = `+${CARE_REWARDS.visitorHelpCoins} coin, +${CARE_REWARDS.visitorHelpXp} XP.`
const HELP_CAPPED = `(Daily help cap of ${CARE_REWARDS.dailyVisitorHelpCap} reached.)`
const HELP_FLOATING_TEXT = `+${CARE_REWARDS.visitorHelpCoins}c +${CARE_REWARDS.visitorHelpXp} XP`

const CARE_SPECS: Readonly<Record<CareType, CareSpec>> = {
  water: {
    isNeeded: (conditions) => conditions.dry,
    notNeededMessage: 'This plot does not need water right now.',
    apply: (plot, _conditions, now) => {
      plot.wateredAt = now
      plot.reducedMs += Math.round(
        computeGrowthDurationMs(plot) * GROWTH_THRESHOLDS.waterSpeedBonusRatio,
      )
    },
    ownerMessage: `Watered plot (+${CARE_REWARDS.ownerCareXp} XP, faster growth!).`,
    ownerFloatingText: `Watered +${CARE_REWARDS.ownerCareXp} XP`,
    logKind: 'help-water',
    logMessage: (helperName, plotNumber) => `${helperName} watered your Plot #${plotNumber}.`,
    helpedMessage: (ownerName) => `Helped water ${ownerName}'s plot!`,
    cappedFloatingText: 'Watered!',
  },
  weed: {
    isNeeded: (conditions) => conditions.weeds > 0,
    notNeededMessage: 'There are no weeds on this plot.',
    apply: (plot, conditions) => {
      if (plot.sabotageWeeds > 0) {
        plot.sabotageWeeds -= 1
      } else if (conditions.hasNaturalWeed) {
        plot.naturalWeedCleared = true
      }
    },
    ownerMessage: `Pulled weeds (+${CARE_REWARDS.ownerCareXp} XP).`,
    ownerFloatingText: `Weeded +${CARE_REWARDS.ownerCareXp} XP`,
    logKind: 'help-weed',
    logMessage: (helperName, plotNumber) => `${helperName} pulled weeds on Plot #${plotNumber}.`,
    helpedMessage: (ownerName) => `Helped weed ${ownerName}'s plot!`,
    cappedFloatingText: 'Weeded!',
  },
  spray: {
    isNeeded: (conditions) => conditions.pests > 0,
    notNeededMessage: 'There are no pests on this plot.',
    apply: (plot, conditions) => {
      if (plot.sabotagePests > 0) {
        plot.sabotagePests -= 1
      } else if (conditions.hasNaturalPest) {
        plot.naturalPestCleared = true
      }
    },
    ownerMessage: `Cleared pests (+${CARE_REWARDS.ownerCareXp} XP).`,
    ownerFloatingText: `Sprayed +${CARE_REWARDS.ownerCareXp} XP`,
    logKind: 'help-spray',
    logMessage: (helperName, plotNumber) => `${helperName} sprayed pests on Plot #${plotNumber}.`,
    helpedMessage: (ownerName) => `Cleared pests for ${ownerName}!`,
    cappedFloatingText: 'Sprayed!',
  },
}

const tendPlot =
  (spec: CareSpec): TargetedActionHandler =>
  ({ state, self, player, now }, action) => {
    const owner = requireFarm(state, action.ownerId)
    const plot = requirePlot(owner, action.plotIndex)
    const conditions = evaluatePlot(plot, now)
    if (!spec.isNeeded(conditions)) {
      throw new Error(spec.notNeededMessage)
    }
    spec.apply(plot, conditions, now)
    if (action.ownerId === player.uid) {
      grantXp(self, CARE_REWARDS.ownerCareXp, now, player)
      return {
        message: spec.ownerMessage,
        tone: 'success',
        floatingText: spec.ownerFloatingText,
        plotIndex: action.plotIndex,
      }
    }
    const rewarded = grantVisitorHelpReward(self, now, player, undefined, owner.seat)
    appendLog(
      owner,
      now,
      spec.logKind,
      player,
      spec.logMessage(player.displayName, action.plotIndex + 1),
    )
    return {
      message: `${spec.helpedMessage(owner.displayName)} ${rewarded ? HELP_REWARD : HELP_CAPPED}`,
      tone: 'success',
      floatingText: rewarded ? HELP_FLOATING_TEXT : spec.cappedFloatingText,
      plotIndex: action.plotIndex,
    }
  }

const CARE_HANDLERS: FarmActionHandlers<CareType> = {
  water: tendPlot(CARE_SPECS.water),
  weed: tendPlot(CARE_SPECS.weed),
  spray: tendPlot(CARE_SPECS.spray),
}

export { CARE_HANDLERS }
