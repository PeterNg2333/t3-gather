import type { Uid, User } from '@/kernel/sdk.ts'
import type {
  FarmAction,
  FarmActionFeedback,
  FarmRoomState,
  PlayerFarm,
} from '@/plugins/games/qq-farm/model/types.ts'

interface FarmTurn {
  player: User
  now: number
}

interface FarmTransitionResult {
  state: FarmRoomState
  feedback: FarmActionFeedback
}

interface FarmActionContext extends FarmTurn {
  state: FarmRoomState
  self: PlayerFarm
}

type FarmActionType = FarmAction['type']

type FarmActionHandler<TType extends FarmActionType> = (
  context: FarmActionContext,
  action: Extract<FarmAction, { type: TType }>,
) => FarmActionFeedback

type TargetedActionHandler = (
  context: FarmActionContext,
  action: { ownerId: Uid; plotIndex: number },
) => FarmActionFeedback

type FarmActionHandlers<TType extends FarmActionType> = {
  [TKey in TType]: FarmActionHandler<TKey>
}

export type {
  FarmActionContext,
  FarmActionHandler,
  FarmActionHandlers,
  FarmActionType,
  FarmTransitionResult,
  FarmTurn,
  TargetedActionHandler,
}
