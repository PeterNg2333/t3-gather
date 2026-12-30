import { ROOM_LIMITS } from '@/plugins/games/qq-farm/model/constants.ts'
import { normalizeRoomState } from '@/plugins/games/qq-farm/model/save-migration.helper.ts'
import { FarmRoomStateSchema } from '@/plugins/games/qq-farm/model/state.dto.ts'
import { admitPlayer } from '@/plugins/games/qq-farm/model/state.helper.ts'
import type { FarmAction, FarmRoomState } from '@/plugins/games/qq-farm/model/types.ts'
import { CARE_HANDLERS } from './care.reducer.ts'
import { FIELD_HANDLERS } from './field.reducer.ts'
import { LAND_HANDLERS } from './land.reducer.ts'
import { RAID_HANDLERS } from './raid.reducer.ts'
import { SHOP_HANDLERS } from './shop.reducer.ts'
import { PRODUCTION_HANDLERS } from './production.reducer.ts'
import { SOCIAL_HANDLERS } from './social.reducer.ts'
import { BATCH_HANDLERS } from './batch.reducer.ts'
import { PASTURE_HANDLERS } from './pasture.reducer.ts'
import { WORKSHOP_HANDLERS } from './workshop.reducer.ts'
import { ORDERS_HANDLERS } from './orders.reducer.ts'
import { POND_HANDLERS } from './pond.reducer.ts'
import { DAILY_HANDLERS } from './daily.reducer.ts'
import { TRAINING_HANDLERS } from './training.reducer.ts'
import { BANK_HANDLERS } from './bank.reducer.ts'
import { MUTATION_HANDLERS } from './mutation.reducer.ts'
import { SANCTUARY_HANDLERS } from './sanctuary.reducer.ts'
import type {
  FarmActionHandler,
  FarmActionHandlers,
  FarmActionType,
  FarmTransitionResult,
  FarmTurn,
} from './types.ts'

const FARM_ACTION_HANDLERS: FarmActionHandlers<FarmActionType> = {
  ...SHOP_HANDLERS,
  ...FIELD_HANDLERS,
  ...LAND_HANDLERS,
  ...CARE_HANDLERS,
  ...RAID_HANDLERS,
  ...PRODUCTION_HANDLERS,
  ...SOCIAL_HANDLERS,
  ...BATCH_HANDLERS,
  ...PASTURE_HANDLERS,
  ...WORKSHOP_HANDLERS,
  ...ORDERS_HANDLERS,
  ...POND_HANDLERS,
  ...DAILY_HANDLERS,
  ...TRAINING_HANDLERS,
  ...BANK_HANDLERS,
  ...MUTATION_HANDLERS,
  ...SANCTUARY_HANDLERS,
}

const applyFarmTransition = (
  current: FarmRoomState | null,
  action: FarmAction,
  turn: FarmTurn,
): FarmTransitionResult => {
  const state = normalizeRoomState(current, turn.player.uid, turn.now)
  const { player, now } = turn
  const displayName = player.displayName.slice(0, ROOM_LIMITS.maxNameLength)
  const self = state.players[player.uid] ?? admitPlayer(state, player.uid, displayName, now)
  self.displayName = displayName
  const ownerId = 'ownerId' in action ? action.ownerId : player.uid
  const plotIndex = 'plotIndex' in action ? action.plotIndex : -1
  const cropId =
    'cropId' in action ? action.cropId : (state.players[ownerId]?.plots[plotIndex]?.cropId ?? null)
  const handle = FARM_ACTION_HANDLERS[action.type] as FarmActionHandler<FarmActionType>
  const feedback = handle({ state, self, player, now }, action)
  state.lastAction = {
    type: action.type,
    ownerId,
    plotIndex,
    cropId,
    ...('productId' in action ? { productId: action.productId } : {}),
  }
  if (!FarmRoomStateSchema.safeParse(state).success) {
    throw new Error('That farm action was rejected because it would corrupt the farm room.')
  }
  return { state, feedback }
}

const changeFarm = (
  current: FarmRoomState | null,
  action: FarmAction,
  turn: FarmTurn,
): FarmRoomState => applyFarmTransition(current, action, turn).state

export { applyFarmTransition, changeFarm }
export type { FarmTransitionResult, FarmTurn }
