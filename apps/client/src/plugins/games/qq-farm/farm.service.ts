import type { User } from '@/kernel/sdk.ts'
import {
  CROP_CATALOG,
  CROP_IDS,
  SHOP_ITEM_CATALOG,
  SOIL_CATALOG,
  getExpansionSpec,
  nextSoilTier,
  soilTierRank,
} from './catalog.ts'
import {
  CARE_REWARDS,
  FERTILIZER_CONFIG,
  GROWTH_THRESHOLDS,
  GUARD_DOG_CONFIG,
  HAZARD_LIMITS,
  PROGRESSION_CONFIG,
  STEAL_CONFIG,
  T3_TIME_CONFIG,
} from './constants.ts'
import {
  canVisitorStealPlot,
  computeGrowthDurationMs,
  evaluatePlot,
  formatDurationShort,
  isDogActive,
  isDogOwned,
  rollsDogCatch,
  utcDayKey,
  xpForNextLevel,
} from './growth.helper.ts'
import { createNewPlayerFarm, normalizeRoomState, utcDateKey } from './state.dto.ts'
import type {
  ActivityKind,
  FarmAction,
  FarmActionFeedback,
  FarmRoomState,
  PlayerFarm,
  PlotState,
} from './types.ts'

interface FarmTurn {
  player: User
  now: number
}

interface FarmTransitionResult {
  state: FarmRoomState
  feedback: FarmActionFeedback
}

const pushLog = (
  farm: PlayerFarm,
  now: number,
  kind: ActivityKind,
  actor: User,
  message: string,
): void => {
  farm.log.unshift({
    id: `${now}-${kind}-${actor.uid}-${farm.log.length}`,
    at: now,
    kind,
    actorUid: actor.uid,
    actorName: actor.displayName,
    message,
  })
  if (farm.log.length > PROGRESSION_CONFIG.maxActivityLogEntries) {
    farm.log.length = PROGRESSION_CONFIG.maxActivityLogEntries
  }
}

const grantXp = (farm: PlayerFarm, xpGain: number, now: number, actor: User): number => {
  if (xpGain <= 0) {
    return 0
  }
  farm.xp += xpGain
  let levelsGained = 0
  let threshold = xpForNextLevel(farm.level)
  while (farm.xp >= threshold) {
    farm.xp -= threshold
    farm.level += 1
    levelsGained += 1
    const coinBonus = farm.level * PROGRESSION_CONFIG.levelUpCoinPerLevel
    farm.coins += coinBonus
    pushLog(
      farm,
      now,
      'level-up',
      actor,
      `Reached Farm Lv.${farm.level}! Earned +${coinBonus} bonus coins.`,
    )
    threshold = xpForNextLevel(farm.level)
  }
  return levelsGained
}

const grantVisitorHelpReward = (visitor: PlayerFarm, now: number, actor: User): boolean => {
  const today = utcDayKey(now)
  if (visitor.dailyHelps.dayKey !== today) {
    visitor.dailyHelps = { dayKey: today, count: 0 }
  }
  if (visitor.dailyHelps.count >= CARE_REWARDS.dailyVisitorHelpCap) {
    return false
  }
  visitor.dailyHelps.count += 1
  visitor.coins += CARE_REWARDS.visitorHelpCoins
  grantXp(visitor, CARE_REWARDS.visitorHelpXp, now, actor)
  return true
}

const settleT3TimeAccrual = (
  farm: PlayerFarm,
  now: number,
): { credited: number; dailyCapped: boolean; remainingToNextMs: number } => {
  const todayKey = utcDateKey(now)
  if (farm.t3Time.dailyDayKey !== todayKey) {
    farm.t3Time.dailyDayKey = todayKey
    farm.t3Time.dailyEarned = 0
  }

  if (farm.t3Time.lastHeartbeatAt === 0) {
    farm.t3Time.lastHeartbeatAt = now
    return {
      credited: 0,
      dailyCapped: farm.t3Time.dailyEarned >= T3_TIME_CONFIG.maxDailyVouchers,
      remainingToNextMs: T3_TIME_CONFIG.msPerVoucher,
    }
  }

  const elapsed = Math.max(
    0,
    Math.min(now - farm.t3Time.lastHeartbeatAt, T3_TIME_CONFIG.maxHeartbeatDeltaMs),
  )
  farm.t3Time.lastHeartbeatAt = now

  const remainingCap = Math.max(0, T3_TIME_CONFIG.maxDailyVouchers - farm.t3Time.dailyEarned)
  if (remainingCap <= 0) {
    farm.t3Time.accruedMs = 0
    return { credited: 0, dailyCapped: true, remainingToNextMs: 0 }
  }

  farm.t3Time.accruedMs += elapsed
  const earnedWhole = Math.floor(farm.t3Time.accruedMs / T3_TIME_CONFIG.msPerVoucher)
  const credited = Math.min(remainingCap, earnedWhole)

  if (credited > 0) {
    farm.vouchers += credited
    farm.t3Time.dailyEarned += credited
    if (farm.t3Time.dailyEarned >= T3_TIME_CONFIG.maxDailyVouchers) {
      farm.t3Time.accruedMs = 0
    } else {
      farm.t3Time.accruedMs -= credited * T3_TIME_CONFIG.msPerVoucher
    }
  }

  const dailyCapped = farm.t3Time.dailyEarned >= T3_TIME_CONFIG.maxDailyVouchers
  const remainingToNextMs = dailyCapped
    ? 0
    : Math.max(0, T3_TIME_CONFIG.msPerVoucher - farm.t3Time.accruedMs)

  return { credited, dailyCapped, remainingToNextMs }
}

const requirePlot = (farm: PlayerFarm, plotIndex: number): PlotState => {
  const plot = farm.plots[plotIndex]
  if (!plot) {
    throw new Error('Choose a valid farm plot.')
  }
  return plot
}

const resetPlotCrop = (plot: PlotState, withered: boolean): void => {
  plot.cropId = null
  plot.season = 0
  plot.plantedAt = 0
  plot.withered = withered
  plot.reducedMs = 0
  plot.normalFertUsed = false
  plot.wateredAt = 0
  plot.naturalWeedCleared = false
  plot.naturalPestCleared = false
  plot.sabotageWeeds = 0
  plot.sabotagePests = 0
  plot.sabotagedBy = {}
  plot.stolenCount = 0
  plot.stolenBy = {}
}

const advancePlotSeason = (plot: PlotState, nextSeason: number, now: number): void => {
  plot.season = nextSeason
  plot.plantedAt = now
  plot.withered = false
  plot.reducedMs = 0
  plot.normalFertUsed = false
  plot.wateredAt = 0
  plot.naturalWeedCleared = false
  plot.naturalPestCleared = false
  plot.sabotageWeeds = 0
  plot.sabotagePests = 0
  plot.sabotagedBy = {}
  plot.stolenCount = 0
  plot.stolenBy = {}
}

const applyFarmTransition = (
  current: FarmRoomState | null,
  action: FarmAction,
  turn: FarmTurn,
): FarmTransitionResult => {
  const state = normalizeRoomState(current)
  const { player, now } = turn
  const uid = player.uid

  if (action.type === 'join') {
    const existing = state.players[uid]
    if (!existing) {
      state.players[uid] = createNewPlayerFarm(uid, player.displayName, now)
    } else {
      existing.displayName = player.displayName
      existing.t3Time.lastHeartbeatAt = now
    }
    return {
      state,
      feedback: { message: 'Welcome to QQ Farm!', tone: 'info', silent: true },
    }
  }

  const self = state.players[uid]
  if (!self) {
    throw new Error('Open your farm before taking an action.')
  }
  self.displayName = player.displayName

  switch (action.type) {
    case 't3-heartbeat': {
      const result = settleT3TimeAccrual(self, now)
      return {
        state,
        feedback: {
          message:
            result.credited > 0
              ? `T3 Online Reward: +${result.credited} T3 Voucher${result.credited > 1 ? 's' : ''}!`
              : 'T3 online time synced.',
          tone: result.credited > 0 ? 'success' : 'info',
          silent: result.credited === 0,
        },
      }
    }

    case 'claim-t3-vouchers': {
      const result = settleT3TimeAccrual(self, now)
      if (result.credited > 0) {
        pushLog(
          self,
          now,
          't3-voucher',
          player,
          `Claimed +${result.credited} T3 Vouchers from active T3 online time.`,
        )
        return {
          state,
          feedback: {
            message: `Claimed +${result.credited} T3 Voucher${result.credited > 1 ? 's' : ''}!`,
            tone: 'success',
          },
        }
      }
      if (result.dailyCapped) {
        return {
          state,
          feedback: {
            message: `Daily T3 Voucher cap (${T3_TIME_CONFIG.maxDailyVouchers}) reached for today.`,
            tone: 'info',
          },
        }
      }
      return {
        state,
        feedback: {
          message: `Next T3 Voucher ready in ${formatDurationShort(result.remainingToNextMs)} (${T3_TIME_CONFIG.vouchersPerHour}/hr).`,
          tone: 'info',
        },
      }
    }

    case 'buy-seed': {
      const quantity = Math.floor(action.quantity)
      if (quantity <= 0 || quantity > 99) {
        throw new Error('Choose a valid seed quantity.')
      }
      const crop = CROP_CATALOG[action.cropId]
      if (self.level < crop.unlockLevel) {
        throw new Error(`${crop.name} unlocks at Farm Lv.${crop.unlockLevel}.`)
      }
      const totalCost = crop.seedCost * quantity
      if (self.coins < totalCost) {
        throw new Error(`Need ${totalCost} coins to buy ${quantity}× ${crop.name} seeds.`)
      }
      self.coins -= totalCost
      self.seeds[action.cropId] += quantity
      return {
        state,
        feedback: {
          message: `Bought ${quantity}× ${crop.name} seed${quantity > 1 ? 's' : ''}.`,
          tone: 'success',
        },
      }
    }

    case 'buy-item': {
      const quantity = Math.floor(action.quantity)
      if (quantity <= 0 || quantity > 99) {
        throw new Error('Choose a valid item quantity.')
      }
      const item = SHOP_ITEM_CATALOG[action.itemId]
      const chosenCurrency = action.currency ?? (item.coinCost !== null ? 'coins' : 'vouchers')
      if (chosenCurrency === 'coins') {
        if (item.coinCost === null) {
          throw new Error(`${item.name} can only be purchased with T3 Vouchers.`)
        }
        const totalCost = item.coinCost * quantity
        if (self.coins < totalCost) {
          throw new Error(`Need ${totalCost} coins to buy ${quantity}× ${item.name}.`)
        }
        self.coins -= totalCost
      } else {
        if (item.voucherCost === null) {
          throw new Error(`${item.name} is purchased with coins.`)
        }
        const totalCost = item.voucherCost * quantity
        if (self.vouchers < totalCost) {
          throw new Error(`Need ${totalCost} T3 Vouchers to buy ${quantity}× ${item.name}.`)
        }
        self.vouchers -= totalCost
      }

      if (action.itemId === 'fertilizer-normal') {
        self.items.fertilizerNormal += quantity
      } else if (action.itemId === 'fertilizer-fast') {
        self.items.fertilizerFast += quantity
      } else if (action.itemId === 'fertilizer-instant') {
        self.items.fertilizerInstant += quantity
      } else {
        self.items.dogFood += quantity
      }
      return {
        state,
        feedback: {
          message: `Bought ${quantity}× ${item.name}.`,
          tone: 'success',
        },
      }
    }

    case 'adopt-dog': {
      if (action.breed === 'shiba') {
        if (self.dog.breed === 'shiba' || self.dog.breed === 'spotted') {
          throw new Error('You already have a Guard Dog.')
        }
        const currency = action.currency ?? 'coins'
        if (currency === 'coins') {
          if (self.level < GUARD_DOG_CONFIG.shibaUnlockLevel) {
            throw new Error(
              `Farm Shiba unlocks at Lv.${GUARD_DOG_CONFIG.shibaUnlockLevel} (or adopt immediately with T3 Vouchers).`,
            )
          }
          if (self.coins < GUARD_DOG_CONFIG.shibaCoinCost) {
            throw new Error(`Need ${GUARD_DOG_CONFIG.shibaCoinCost} coins to adopt Farm Shiba.`)
          }
          self.coins -= GUARD_DOG_CONFIG.shibaCoinCost
        } else {
          if (self.vouchers < GUARD_DOG_CONFIG.shibaVoucherCost) {
            throw new Error(
              `Need ${GUARD_DOG_CONFIG.shibaVoucherCost} T3 Vouchers to adopt Farm Shiba.`,
            )
          }
          self.vouchers -= GUARD_DOG_CONFIG.shibaVoucherCost
        }
        self.dog = {
          breed: 'shiba',
          fedUntil: now + GUARD_DOG_CONFIG.foodDurationMs,
        }
        return {
          state,
          feedback: {
            message: 'Adopted a Farm Shiba (40% catch rate)! Guarding for 12h.',
            tone: 'success',
          },
        }
      }

      if (self.dog.breed === 'spotted') {
        throw new Error('You already own the Spotted Guard Dog.')
      }
      if (self.vouchers < GUARD_DOG_CONFIG.spottedVoucherCost) {
        throw new Error(
          `Need ${GUARD_DOG_CONFIG.spottedVoucherCost} T3 Vouchers for Spotted Guard Dog.`,
        )
      }
      self.vouchers -= GUARD_DOG_CONFIG.spottedVoucherCost
      self.dog = {
        breed: 'spotted',
        fedUntil: Math.max(now, self.dog.fedUntil) + GUARD_DOG_CONFIG.foodDurationMs,
      }
      return {
        state,
        feedback: {
          message: 'Adopted the Spotted Guard Dog (50% max catch rate)! Guarding for 12h.',
          tone: 'success',
        },
      }
    }

    case 'feed-dog': {
      if (!isDogOwned(self.dog)) {
        throw new Error('Adopt a Guard Dog in the Market first.')
      }
      if (self.items.dogFood > 0) {
        self.items.dogFood -= 1
      } else {
        const currency = action.currency ?? 'coins'
        if (currency === 'vouchers') {
          if (self.vouchers < GUARD_DOG_CONFIG.foodVoucherCost) {
            throw new Error(
              `Need ${GUARD_DOG_CONFIG.foodVoucherCost} T3 Vouchers for Guard Dog Food.`,
            )
          }
          self.vouchers -= GUARD_DOG_CONFIG.foodVoucherCost
        } else {
          if (self.coins < GUARD_DOG_CONFIG.foodCoinCost) {
            throw new Error(`Buy Dog Food (${GUARD_DOG_CONFIG.foodCoinCost} coins) first.`)
          }
          self.coins -= GUARD_DOG_CONFIG.foodCoinCost
        }
      }
      const baseTime = Math.max(now, self.dog.fedUntil)
      const maxUntil = now + GUARD_DOG_CONFIG.maxStackedDurationMs
      self.dog.fedUntil = Math.min(maxUntil, baseTime + GUARD_DOG_CONFIG.foodDurationMs)
      return {
        state,
        feedback: {
          message: 'Fed your Guard Dog! Active protection extended by 12h.',
          tone: 'success',
        },
      }
    }

    case 'expand-plot': {
      const plot = requirePlot(self, action.plotIndex)
      if (plot.unlocked) {
        throw new Error('This plot is already unlocked.')
      }
      const unlockedCount = self.plots.filter((item) => item.unlocked).length
      if (action.plotIndex !== unlockedCount) {
        throw new Error(`Expand plot #${unlockedCount + 1} first.`)
      }
      const spec = getExpansionSpec(action.plotIndex)
      if (!spec) {
        throw new Error('No further land expansions available.')
      }
      const currency = action.currency ?? 'coins'
      if (currency === 'vouchers') {
        if (self.vouchers < spec.voucherCost) {
          throw new Error(
            `Need ${spec.voucherCost} T3 Vouchers to unlock Plot #${action.plotIndex + 1}.`,
          )
        }
        self.vouchers -= spec.voucherCost
      } else {
        if (self.level < spec.unlockLevel) {
          throw new Error(
            `Plot #${action.plotIndex + 1} requires Farm Lv.${spec.unlockLevel} (or ${spec.voucherCost} T3 Vouchers).`,
          )
        }
        if (self.coins < spec.cost) {
          throw new Error(`Need ${spec.cost} coins to expand Plot #${action.plotIndex + 1}.`)
        }
        self.coins -= spec.cost
      }
      plot.unlocked = true
      pushLog(
        self,
        now,
        'expand',
        player,
        `Expanded Plot #${action.plotIndex + 1} (${currency === 'vouchers' ? `${spec.voucherCost} vouchers` : `${spec.cost} coins`}).`,
      )
      return {
        state,
        feedback: {
          message: `Expanded Plot #${action.plotIndex + 1}!`,
          tone: 'success',
          floatingText: 'New Plot!',
          plotIndex: action.plotIndex,
        },
      }
    }

    case 'upgrade-soil': {
      const plot = requirePlot(self, action.plotIndex)
      if (!plot.unlocked) {
        throw new Error('Expand this plot before upgrading its soil.')
      }
      if (plot.cropId || plot.withered) {
        throw new Error('Clear this plot before upgrading its soil.')
      }
      const targetTier = nextSoilTier(plot.soil)
      if (!targetTier) {
        throw new Error('This plot is already at maximum Gold Soil.')
      }
      const spec = SOIL_CATALOG[targetTier]
      const currency = action.currency ?? 'coins'
      if (currency === 'vouchers') {
        if (self.vouchers < spec.voucherCost) {
          throw new Error(`Need ${spec.voucherCost} T3 Vouchers to upgrade to ${spec.name}.`)
        }
        self.vouchers -= spec.voucherCost
      } else {
        if (self.level < spec.unlockLevel) {
          throw new Error(
            `${spec.name} requires Farm Lv.${spec.unlockLevel} (or ${spec.voucherCost} T3 Vouchers).`,
          )
        }
        if (self.coins < spec.upgradeCost) {
          throw new Error(`Need ${spec.upgradeCost} coins to upgrade to ${spec.name}.`)
        }
        self.coins -= spec.upgradeCost
      }
      plot.soil = targetTier
      pushLog(
        self,
        now,
        'upgrade-soil',
        player,
        `Upgraded Plot #${action.plotIndex + 1} to ${spec.name}.`,
      )
      return {
        state,
        feedback: {
          message: `Upgraded Plot #${action.plotIndex + 1} to ${spec.name}!`,
          tone: 'success',
          floatingText: spec.name,
          plotIndex: action.plotIndex,
        },
      }
    }

    case 'plant': {
      const plot = requirePlot(self, action.plotIndex)
      if (!plot.unlocked) {
        throw new Error('Expand this locked plot first.')
      }
      if (plot.withered) {
        throw new Error('Plow the withered stubble with the shovel first.')
      }
      if (plot.cropId) {
        throw new Error('This plot already has a growing crop.')
      }
      const crop = CROP_CATALOG[action.cropId]
      if (self.level < crop.unlockLevel) {
        throw new Error(`${crop.name} unlocks at Farm Lv.${crop.unlockLevel}.`)
      }
      if (soilTierRank(plot.soil) < soilTierRank(crop.minSoil)) {
        throw new Error(`${crop.name} requires ${SOIL_CATALOG[crop.minSoil].name} or higher.`)
      }
      if (self.seeds[action.cropId] > 0) {
        self.seeds[action.cropId] -= 1
      } else if (action.autoBuy !== false && self.coins >= crop.seedCost) {
        self.coins -= crop.seedCost
      } else {
        throw new Error(`Not enough ${crop.name} seeds or coins (${crop.seedCost} coins).`)
      }
      resetPlotCrop(plot, false)
      plot.cropId = action.cropId
      plot.season = 1
      plot.plantedAt = now
      grantXp(self, CARE_REWARDS.plantXp, now, player)
      return {
        state,
        feedback: {
          message: `Planted ${crop.name} (+${CARE_REWARDS.plantXp} XP)! Growth continues offline.`,
          tone: 'success',
          floatingText: `Planted +${CARE_REWARDS.plantXp} XP`,
          plotIndex: action.plotIndex,
        },
      }
    }

    case 'harvest': {
      const plot = requirePlot(self, action.plotIndex)
      if (!plot.unlocked || !plot.cropId || plot.withered) {
        throw new Error('No mature crop on this plot.')
      }
      const conditions = evaluatePlot(plot, now)
      if (conditions.stage !== 'mature') {
        throw new Error(`${CROP_CATALOG[plot.cropId].name} is still growing.`)
      }
      const crop = CROP_CATALOG[plot.cropId]
      const soil = SOIL_CATALOG[plot.soil]
      const harvested = conditions.remainingYield
      const xpGain = Math.round(crop.harvestXp * soil.xpMultiplier)
      const harvestedSeason = conditions.season
      self.barn[plot.cropId] += harvested

      const hasMoreSeasons = harvestedSeason < crop.seasons
      if (hasMoreSeasons) {
        advancePlotSeason(plot, harvestedSeason + 1, now)
      } else {
        resetPlotCrop(plot, true)
      }

      const levels = grantXp(self, xpGain, now, player)
      const seasonTag = crop.seasons > 1 ? ` (Season ${harvestedSeason}/${crop.seasons})` : ''
      pushLog(
        self,
        now,
        'harvest',
        player,
        `Harvested ${harvested}× ${crop.name}${seasonTag} (+${xpGain} XP).`,
      )
      return {
        state,
        feedback: {
          message:
            levels > 0
              ? `Harvested ${harvested}× ${crop.name}${seasonTag} and leveled up to Lv.${self.level}!`
              : hasMoreSeasons
                ? `Harvested ${harvested}× ${crop.name}${seasonTag}! Season ${harvestedSeason + 1} is now regrowing.`
                : `Harvested ${harvested}× ${crop.name}${seasonTag} (+${xpGain} XP).`,
          tone: 'success',
          floatingText: `+${harvested} ${crop.name}`,
          plotIndex: action.plotIndex,
        },
      }
    }

    case 'plow': {
      const plot = requirePlot(self, action.plotIndex)
      if (!plot.unlocked) {
        throw new Error('Expand this locked plot first.')
      }
      if (!plot.withered && !plot.cropId) {
        throw new Error('This plot is already clear and ready to plant.')
      }
      const wasWithered = plot.withered
      resetPlotCrop(plot, false)
      if (wasWithered) {
        grantXp(self, CARE_REWARDS.plowXp, now, player)
      }
      return {
        state,
        feedback: {
          message: wasWithered
            ? `Plowed stubble (+${CARE_REWARDS.plowXp} XP). Ready to plant!`
            : 'Cleared plot. Ready to plant!',
          tone: 'info',
          floatingText: wasWithered ? `+${CARE_REWARDS.plowXp} XP` : 'Cleared',
          plotIndex: action.plotIndex,
        },
      }
    }

    case 'fertilize': {
      const plot = requirePlot(self, action.plotIndex)
      if (!plot.unlocked || !plot.cropId || plot.withered) {
        throw new Error('Choose a growing crop to fertilize.')
      }
      const conditions = evaluatePlot(plot, now)
      if (conditions.stage === 'mature') {
        throw new Error('This crop is already ripe and ready to harvest.')
      }

      if (action.kind === 'normal') {
        if (plot.normalFertUsed) {
          throw new Error(
            'Normal Fertilizer can only be used once per season. Use Fast Fertilizer for more!',
          )
        }
        if (self.items.fertilizerNormal <= 0) {
          throw new Error('Buy Normal Fertilizer in the Market first.')
        }
        self.items.fertilizerNormal -= 1
        plot.reducedMs += FERTILIZER_CONFIG.normalReductionMs
        plot.normalFertUsed = true
        return {
          state,
          feedback: {
            message: `Applied Normal Fertilizer! Trimmed ${formatDurationShort(FERTILIZER_CONFIG.normalReductionMs)} of growth time.`,
            tone: 'success',
            floatingText: `-${formatDurationShort(FERTILIZER_CONFIG.normalReductionMs)}!`,
            plotIndex: action.plotIndex,
          },
        }
      }

      if (action.kind === 'fast') {
        if (self.items.fertilizerFast <= 0) {
          throw new Error('Buy Fast Fertilizer with T3 Vouchers in the Market first.')
        }
        self.items.fertilizerFast -= 1
        plot.reducedMs += FERTILIZER_CONFIG.fastReductionMs
        return {
          state,
          feedback: {
            message: `Applied Fast Fertilizer! Trimmed ${formatDurationShort(FERTILIZER_CONFIG.fastReductionMs)} of growth time.`,
            tone: 'success',
            floatingText: `-${formatDurationShort(FERTILIZER_CONFIG.fastReductionMs)} Fast!`,
            plotIndex: action.plotIndex,
          },
        }
      }

      if (self.items.fertilizerInstant <= 0) {
        throw new Error('Buy Instant Fertilizer with T3 Vouchers in the Market first.')
      }
      self.items.fertilizerInstant -= 1
      plot.reducedMs = computeGrowthDurationMs(plot)
      return {
        state,
        feedback: {
          message: 'Instant Fertilizer bloomed! Your crop is ripe right now!',
          tone: 'success',
          floatingText: 'Instant Ripe!',
          plotIndex: action.plotIndex,
        },
      }
    }

    case 'water': {
      const targetFarm = state.players[action.ownerId]
      if (!targetFarm) {
        throw new Error('Teammate farm not found.')
      }
      const plot = requirePlot(targetFarm, action.plotIndex)
      const conditions = evaluatePlot(plot, now)
      if (!conditions.dry) {
        throw new Error('This plot does not need water right now.')
      }
      plot.wateredAt = now
      const speedBonus = Math.round(
        computeGrowthDurationMs(plot) * GROWTH_THRESHOLDS.waterSpeedBonusRatio,
      )
      plot.reducedMs += speedBonus
      const isSelf = action.ownerId === uid
      if (isSelf) {
        grantXp(self, CARE_REWARDS.ownerCareXp, now, player)
        return {
          state,
          feedback: {
            message: `Watered plot (+${CARE_REWARDS.ownerCareXp} XP, faster growth!).`,
            tone: 'success',
            floatingText: `Watered +${CARE_REWARDS.ownerCareXp} XP`,
            plotIndex: action.plotIndex,
          },
        }
      }
      const rewarded = grantVisitorHelpReward(self, now, player)
      pushLog(
        targetFarm,
        now,
        'help-water',
        player,
        `${player.displayName} watered your Plot #${action.plotIndex + 1}.`,
      )
      return {
        state,
        feedback: {
          message: rewarded
            ? `Helped water ${targetFarm.displayName}'s plot! +${CARE_REWARDS.visitorHelpCoins} coin, +${CARE_REWARDS.visitorHelpXp} XP.`
            : `Helped water ${targetFarm.displayName}'s plot! (Daily help cap of ${CARE_REWARDS.dailyVisitorHelpCap} reached.)`,
          tone: 'success',
          floatingText: rewarded
            ? `+${CARE_REWARDS.visitorHelpCoins}c +${CARE_REWARDS.visitorHelpXp} XP`
            : 'Watered!',
          plotIndex: action.plotIndex,
        },
      }
    }

    case 'weed': {
      const targetFarm = state.players[action.ownerId]
      if (!targetFarm) {
        throw new Error('Teammate farm not found.')
      }
      const plot = requirePlot(targetFarm, action.plotIndex)
      const conditions = evaluatePlot(plot, now)
      if (conditions.weeds <= 0) {
        throw new Error('There are no weeds on this plot.')
      }
      if (plot.sabotageWeeds > 0) {
        plot.sabotageWeeds -= 1
      } else if (conditions.hasNaturalWeed) {
        plot.naturalWeedCleared = true
      }
      const isSelf = action.ownerId === uid
      if (isSelf) {
        grantXp(self, CARE_REWARDS.ownerCareXp, now, player)
        return {
          state,
          feedback: {
            message: `Pulled weeds (+${CARE_REWARDS.ownerCareXp} XP).`,
            tone: 'success',
            floatingText: `Weeded +${CARE_REWARDS.ownerCareXp} XP`,
            plotIndex: action.plotIndex,
          },
        }
      }
      const rewarded = grantVisitorHelpReward(self, now, player)
      pushLog(
        targetFarm,
        now,
        'help-weed',
        player,
        `${player.displayName} pulled weeds on Plot #${action.plotIndex + 1}.`,
      )
      return {
        state,
        feedback: {
          message: rewarded
            ? `Helped weed ${targetFarm.displayName}'s plot! +${CARE_REWARDS.visitorHelpCoins} coin, +${CARE_REWARDS.visitorHelpXp} XP.`
            : `Helped weed ${targetFarm.displayName}'s plot! (Daily help cap of ${CARE_REWARDS.dailyVisitorHelpCap} reached.)`,
          tone: 'success',
          floatingText: rewarded
            ? `+${CARE_REWARDS.visitorHelpCoins}c +${CARE_REWARDS.visitorHelpXp} XP`
            : 'Weeded!',
          plotIndex: action.plotIndex,
        },
      }
    }

    case 'spray': {
      const targetFarm = state.players[action.ownerId]
      if (!targetFarm) {
        throw new Error('Teammate farm not found.')
      }
      const plot = requirePlot(targetFarm, action.plotIndex)
      const conditions = evaluatePlot(plot, now)
      if (conditions.pests <= 0) {
        throw new Error('There are no pests on this plot.')
      }
      if (plot.sabotagePests > 0) {
        plot.sabotagePests -= 1
      } else if (conditions.hasNaturalPest) {
        plot.naturalPestCleared = true
      }
      const isSelf = action.ownerId === uid
      if (isSelf) {
        grantXp(self, CARE_REWARDS.ownerCareXp, now, player)
        return {
          state,
          feedback: {
            message: `Cleared pests (+${CARE_REWARDS.ownerCareXp} XP).`,
            tone: 'success',
            floatingText: `Sprayed +${CARE_REWARDS.ownerCareXp} XP`,
            plotIndex: action.plotIndex,
          },
        }
      }
      const rewarded = grantVisitorHelpReward(self, now, player)
      pushLog(
        targetFarm,
        now,
        'help-spray',
        player,
        `${player.displayName} sprayed pests on Plot #${action.plotIndex + 1}.`,
      )
      return {
        state,
        feedback: {
          message: rewarded
            ? `Cleared pests for ${targetFarm.displayName}! +${CARE_REWARDS.visitorHelpCoins} coin, +${CARE_REWARDS.visitorHelpXp} XP.`
            : `Cleared pests for ${targetFarm.displayName}! (Daily help cap of ${CARE_REWARDS.dailyVisitorHelpCap} reached.)`,
          tone: 'success',
          floatingText: rewarded
            ? `+${CARE_REWARDS.visitorHelpCoins}c +${CARE_REWARDS.visitorHelpXp} XP`
            : 'Sprayed!',
          plotIndex: action.plotIndex,
        },
      }
    }

    case 'sabotage-weed': {
      if (action.ownerId === uid) {
        throw new Error('You cannot plant weeds on your own farm.')
      }
      const targetFarm = state.players[action.ownerId]
      if (!targetFarm) {
        throw new Error('Teammate farm not found.')
      }
      const plot = requirePlot(targetFarm, action.plotIndex)
      const conditions = evaluatePlot(plot, now)
      if (!plot.cropId || conditions.stage === 'mature' || conditions.stage === 'withered') {
        throw new Error('Choose a growing crop to plant weeds on.')
      }
      if (plot.sabotagedBy[uid]) {
        throw new Error('You already played a prank on this plot.')
      }
      if (conditions.weeds >= HAZARD_LIMITS.maxWeedsPerPlot) {
        throw new Error('This plot is already full of weeds.')
      }
      plot.sabotageWeeds += 1
      plot.sabotagedBy[uid] = true
      pushLog(
        targetFarm,
        now,
        'sabotage-weed',
        player,
        `${player.displayName} sneaked weeds onto your ${CROP_CATALOG[plot.cropId].name}!`,
      )
      return {
        state,
        feedback: {
          message: `Planted weeds on ${targetFarm.displayName}'s ${CROP_CATALOG[plot.cropId].name}!`,
          tone: 'warning',
          floatingText: 'Weeds Planted!',
          plotIndex: action.plotIndex,
        },
      }
    }

    case 'sabotage-pest': {
      if (action.ownerId === uid) {
        throw new Error('You cannot release bugs on your own farm.')
      }
      const targetFarm = state.players[action.ownerId]
      if (!targetFarm) {
        throw new Error('Teammate farm not found.')
      }
      const plot = requirePlot(targetFarm, action.plotIndex)
      const conditions = evaluatePlot(plot, now)
      if (!plot.cropId || conditions.stage === 'mature' || conditions.stage === 'withered') {
        throw new Error('Choose a growing crop to release bugs on.')
      }
      if (plot.sabotagedBy[uid]) {
        throw new Error('You already played a prank on this plot.')
      }
      if (conditions.pests >= HAZARD_LIMITS.maxPestsPerPlot) {
        throw new Error('This plot is already swarming with bugs.')
      }
      plot.sabotagePests += 1
      plot.sabotagedBy[uid] = true
      pushLog(
        targetFarm,
        now,
        'sabotage-pest',
        player,
        `${player.displayName} released bugs onto your ${CROP_CATALOG[plot.cropId].name}!`,
      )
      return {
        state,
        feedback: {
          message: `Released bugs on ${targetFarm.displayName}'s ${CROP_CATALOG[plot.cropId].name}!`,
          tone: 'warning',
          floatingText: 'Bugs Released!',
          plotIndex: action.plotIndex,
        },
      }
    }

    case 'steal': {
      if (action.ownerId === uid) {
        throw new Error('Harvest your own crops instead of stealing.')
      }
      const targetFarm = state.players[action.ownerId]
      if (!targetFarm) {
        throw new Error('Teammate farm not found.')
      }
      const plot = requirePlot(targetFarm, action.plotIndex)
      if (!plot.cropId || !canVisitorStealPlot(plot, uid, now)) {
        throw new Error('This crop is not ripe, already visited, or protected by owner reserve.')
      }
      const crop = CROP_CATALOG[plot.cropId]
      if (
        isDogActive(targetFarm.dog, now) &&
        rollsDogCatch(action.ownerId, uid, plot, targetFarm.dog, now)
      ) {
        const penalty = Math.min(self.coins, STEAL_CONFIG.dogBiteCoinPenalty)
        const dogName = targetFarm.dog.breed === 'spotted' ? 'Spotted Guard Dog' : 'Guard Dog'
        self.coins -= penalty
        targetFarm.coins += penalty
        plot.stolenBy[uid] = true
        pushLog(
          targetFarm,
          now,
          'dog-bite',
          player,
          `${dogName} bit ${player.displayName} trying to steal ${crop.name}! +${penalty} coins.`,
        )
        pushLog(
          self,
          now,
          'dog-bite',
          player,
          `Bitten by ${targetFarm.displayName}'s ${dogName}! Dropped ${penalty} coins.`,
        )
        return {
          state,
          feedback: {
            message: `Woof! ${targetFarm.displayName}'s ${dogName} caught you! Lost ${penalty} coins.`,
            tone: 'warning',
            floatingText: `Bitten! -${penalty}c`,
            plotIndex: action.plotIndex,
            bittenByDog: true,
          },
        }
      }

      plot.stolenCount += STEAL_CONFIG.stealAmount
      plot.stolenBy[uid] = true
      self.barn[plot.cropId] += STEAL_CONFIG.stealAmount
      grantXp(self, STEAL_CONFIG.stealXp, now, player)
      pushLog(
        targetFarm,
        now,
        'steal',
        player,
        `${player.displayName} stole ${STEAL_CONFIG.stealAmount}× ${crop.name} from Plot #${action.plotIndex + 1}.`,
      )
      return {
        state,
        feedback: {
          message: `Snagged ${STEAL_CONFIG.stealAmount}× ${crop.name} (+${STEAL_CONFIG.stealXp} XP)!`,
          tone: 'success',
          floatingText: `Stole +1 ${crop.name}!`,
          plotIndex: action.plotIndex,
        },
      }
    }

    case 'sell-crop': {
      const amount = self.barn[action.cropId]
      if (amount <= 0) {
        throw new Error(`No ${CROP_CATALOG[action.cropId].name} in your barn to sell.`)
      }
      const earnings = amount * CROP_CATALOG[action.cropId].sellPrice
      self.coins += earnings
      self.barn[action.cropId] = 0
      return {
        state,
        feedback: {
          message: `Sold ${amount}× ${CROP_CATALOG[action.cropId].name} for +${earnings} coins!`,
          tone: 'success',
        },
      }
    }

    case 'sell-all': {
      let totalEarnings = 0
      let totalCount = 0
      for (const cropId of CROP_IDS) {
        const count = self.barn[cropId]
        if (count > 0) {
          totalEarnings += count * CROP_CATALOG[cropId].sellPrice
          totalCount += count
          self.barn[cropId] = 0
        }
      }
      if (totalCount === 0) {
        throw new Error('Your barn is empty. Harvest crops before selling.')
      }
      self.coins += totalEarnings
      return {
        state,
        feedback: {
          message: `Sold ${totalCount} crops for +${totalEarnings} coins!`,
          tone: 'success',
        },
      }
    }
  }
}

const changeFarm = (
  current: FarmRoomState | null,
  action: FarmAction,
  turn: FarmTurn,
): FarmRoomState => applyFarmTransition(current, action, turn).state

export { applyFarmTransition, changeFarm }
export type { FarmTransitionResult, FarmTurn }
