import type { Uid } from '@/kernel/sdk.ts'
import {
  FARM_DEFAULT_ROOM_ID,
  PLAYER_DEFAULTS,
  PLOT_GRID,
  ROOM_ID_PATTERN,
  ROOM_LIMITS,
} from './constants.ts'
import { CROP_IDS } from './crops.catalog.ts'
import type { CropId, FarmRoomState, PlayerFarm, PlotState } from './types.ts'

const createEmptyCropRecord = (): Record<CropId, number> =>
  Object.fromEntries(CROP_IDS.map((id) => [id, 0])) as Record<CropId, number>

const createPlotState = (index: number, unlocked: boolean): PlotState => ({
  id: `plot-${index}`,
  index,
  unlocked,
  soil: 'ordinary',
  cropId: null,
  season: 0,
  plantedAt: 0,
  withered: false,
  reducedMs: 0,
  normalFertUsed: false,
  wateredAt: 0,
  naturalWeedCleared: false,
  naturalPestCleared: false,
  sabotageWeeds: 0,
  sabotagePests: 0,
  sabotagedBySeats: 0,
  stolenCount: 0,
  stolenBySeats: 0,
})

const utcDateKey = (now: number): string => new Date(Math.max(0, now)).toISOString().slice(0, 10)

const createNewPlayerFarm = (uid: Uid, displayName: string, seat: number, now = 0): PlayerFarm => {
  const seeds = createEmptyCropRecord()
  seeds.radish = PLAYER_DEFAULTS.startingRadishSeeds
  seeds.cosmos = PLAYER_DEFAULTS.startingFlowerSeeds
  seeds.daisy = PLAYER_DEFAULTS.startingFlowerSeeds
  seeds.tulip = PLAYER_DEFAULTS.startingFlowerSeeds

  return {
    uid,
    seat,
    displayName,
    coins: PLAYER_DEFAULTS.startingCoins,
    vouchers: PLAYER_DEFAULTS.startingVouchers,
    xp: PLAYER_DEFAULTS.startingXp,
    level: PLAYER_DEFAULTS.startingLevel,
    pastureProgress: { xp: 0, level: 1 },
    workshopProgress: { xp: 0, level: 1 },
    seeds,
    barn: createEmptyCropRecord(),
    items: {
      fertilizerNormal: PLAYER_DEFAULTS.startingFertilizerNormal,
      fertilizerFast: 0,
      fertilizerInstant: 0,
      dogFood: 0,
    },
    dog: {
      breed: 'none',
      fedUntil: 0,
    },
    dailyHelps: {
      dayKey: 0,
      count: 0,
    },
    t3Time: {
      lastHeartbeatAt: now,
      accruedMs: 0,
      dailyEarned: 0,
      dailyDayKey: utcDateKey(now),
    },
    plots: Array.from({ length: PLOT_GRID.totalPlots }, (_, index) =>
      createPlotState(index, index < PLOT_GRID.initialUnlockedPlots),
    ),
    log: [],
  }
}

const admitPlayer = (
  state: FarmRoomState,
  uid: Uid,
  displayName: string,
  now: number,
): PlayerFarm => {
  const seat = Math.max(-1, ...Object.values(state.players).map((farm) => farm.seat)) + 1
  if (seat >= ROOM_LIMITS.maxPlayers) {
    throw new Error(`This farm room is full (${ROOM_LIMITS.maxPlayers} farms).`)
  }
  const farm = createNewPlayerFarm(uid, displayName, seat, now)
  state.players[uid] = farm
  return farm
}

const sanitizeRoomId = (roomId: string | undefined): string => {
  if (!roomId) {
    return FARM_DEFAULT_ROOM_ID
  }
  const trimmed = roomId.trim()
  if (ROOM_ID_PATTERN.test(trimmed)) {
    return trimmed
  }
  const cleaned = trimmed.replace(/[^A-Za-z0-9-]/g, '-').slice(0, 64)
  return cleaned.length > 0 ? cleaned : FARM_DEFAULT_ROOM_ID
}

export {
  admitPlayer,
  createEmptyCropRecord,
  createNewPlayerFarm,
  createPlotState,
  sanitizeRoomId,
  utcDateKey,
}
