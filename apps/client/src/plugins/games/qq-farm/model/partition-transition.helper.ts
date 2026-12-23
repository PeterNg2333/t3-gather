import {
  toPartKey,
  type RoomPatch,
  type RoomView,
  type TokenChange,
  type Turn,
} from '@/kernel/sdk.ts'
import { applyFarmTransition } from '../actions/farm.service.ts'
import { FARM_SCHEMA_VERSION, ROOM_LIMITS } from './constants.ts'
import { createNewPlayerFarm } from './state.helper.ts'
import { hydrateFarmPart, splitFarmPart } from './sync.helper.ts'
import type { FarmBoard, FarmPart } from './sync.dto.ts'
import { FARM_TOKEN_IDS } from './tokens.catalog.ts'
import type { FarmAction, FarmActionFeedback, PlayerFarm } from './types.ts'

const farmActionUids = (selfUid: string, action: FarmAction): readonly string[] =>
  'ownerId' in action && action.ownerId !== selfUid ? [selfUid, action.ownerId] : [selfUid]

const hydrateRoomFarm = (view: RoomView<FarmBoard, FarmPart>, uid: string): PlayerFarm | null => {
  const part = view.part(toPartKey(uid))
  if (!part) return null
  const coins = view.balance(uid, FARM_TOKEN_IDS.coins)
  const vouchers = view.balance(uid, FARM_TOKEN_IDS.vouchers)
  if (coins === null || vouchers === null) throw new Error('Farm balances are still loading.')
  if (part.uid !== uid || view.board.seats[uid] !== part.seat)
    throw new Error('This farm requires a compatible Farm version.')
  return hydrateFarmPart(part, {
    [FARM_TOKEN_IDS.coins]: coins,
    [FARM_TOKEN_IDS.vouchers]: vouchers,
  })
}

const partitionFarmTransition = (
  view: RoomView<FarmBoard, FarmPart>,
  action: FarmAction,
  turn: Turn,
): { patch: RoomPatch<FarmBoard, FarmPart>; feedback: FarmActionFeedback } => {
  const before = new Map<string, PlayerFarm>()
  for (const uid of farmActionUids(turn.player.uid, action)) {
    const farm = hydrateRoomFarm(view, uid)
    if (farm) before.set(uid, farm)
    else if (Object.hasOwn(view.board.seats, uid))
      throw new Error('This farm is still loading. Please try again.')
  }
  const players = Object.fromEntries(before)
  let board: FarmBoard | undefined
  if (!players[turn.player.uid]) {
    if (view.board.nextSeat >= ROOM_LIMITS.maxPlayers)
      throw new Error(`This farm room is full (${ROOM_LIMITS.maxPlayers} farms).`)
    const seat = view.board.nextSeat
    players[turn.player.uid] = createNewPlayerFarm(
      turn.player.uid,
      turn.player.displayName,
      seat,
      turn.now,
    )
    board = { seats: { ...view.board.seats, [turn.player.uid]: seat }, nextSeat: seat + 1 }
  }
  const transition = applyFarmTransition(
    { schemaVersion: FARM_SCHEMA_VERSION, players },
    action,
    turn,
  )
  const parts = new Map<ReturnType<typeof toPartKey>, FarmPart>()
  const tokens: TokenChange[] = []
  for (const [uid, next] of Object.entries(transition.state.players)) {
    const previous = before.get(uid)
    const split = splitFarmPart(next)
    if (
      action.type === 'join' ||
      !previous ||
      JSON.stringify(splitFarmPart(previous).state) !== JSON.stringify(split.state)
    )
      parts.set(toPartKey(uid), split.state)
    for (const [field, tokenId] of [
      ['coins', FARM_TOKEN_IDS.coins],
      ['vouchers', FARM_TOKEN_IDS.vouchers],
    ] as const) {
      const delta = next[field] - (previous?.[field] ?? 0)
      if (!previous || delta !== 0)
        tokens.push({ ownerUid: uid, tokenId, delta, reason: action.type })
    }
  }
  return {
    patch: { ...(board ? { board } : {}), parts, ...(tokens.length ? { tokens } : {}) },
    feedback: transition.feedback,
  }
}

export { farmActionUids, hydrateRoomFarm, partitionFarmTransition }
