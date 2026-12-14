import { isPartKey, type Uid } from '@/kernel/sdk.ts'
import { normalizeRoomState } from './save-migration.helper.ts'
import { PlayerFarmSchema } from './state.dto.ts'
import { FarmBoardSchema, FarmPartSchema, type FarmBoard, type FarmPart } from './sync.dto.ts'
import { FARM_TOKEN_IDS } from './tokens.catalog.ts'
import type { FarmRoomState, PlayerFarm } from './types.ts'

const emptyFarmBoard = (): FarmBoard => ({ seats: {}, nextSeat: 0 })

const splitFarmPart = (farm: PlayerFarm): { state: FarmPart; balances: Record<string, number> } => {
  if (!PlayerFarmSchema.safeParse(farm).success || !isPartKey(farm.uid)) {
    throw new Error('This farm requires a compatible Farm version.')
  }
  const { coins, vouchers, ...state } = structuredClone(farm)
  return {
    state,
    balances: { [FARM_TOKEN_IDS.coins]: coins, [FARM_TOKEN_IDS.vouchers]: vouchers },
  }
}

const balanceOf = (balances: Readonly<Record<string, number>>, tokenId: string): number => {
  const balance = balances[tokenId]
  if (!Object.hasOwn(balances, tokenId) || !Number.isSafeInteger(balance) || balance < 0) {
    throw new Error(`Missing or invalid Farm token balance "${tokenId}".`)
  }
  return balance
}

const hydrateFarmPart = (
  part: FarmPart,
  balances: Readonly<Record<string, number>>,
): PlayerFarm => {
  const parsed = FarmPartSchema.safeParse(part)
  if (!parsed.success) {
    throw new Error('This farm requires a compatible Farm version.')
  }
  return {
    ...structuredClone(parsed.data),
    coins: balanceOf(balances, FARM_TOKEN_IDS.coins),
    vouchers: balanceOf(balances, FARM_TOKEN_IDS.vouchers),
  }
}

const boardOf = (state: FarmRoomState): FarmBoard => {
  const entries = Object.entries(state.players)
  if (entries.some(([uid, farm]) => uid !== farm.uid)) {
    throw new Error('This farm room requires a compatible Farm version.')
  }
  const board: FarmBoard = {
    seats: Object.fromEntries(entries.map(([uid, farm]) => [uid, farm.seat])),
    nextSeat: Math.max(-1, ...entries.map(([, farm]) => farm.seat)) + 1,
  }
  if (!FarmBoardSchema.safeParse(board).success) {
    throw new Error('This farm room requires a compatible Farm version.')
  }
  return board
}

const legacyRoom = (input: unknown): FarmRoomState | null => {
  if (input === null || input === undefined) return null
  const state = normalizeRoomState(input)
  boardOf(state)
  return state
}

const farmBoardFromLegacy = (input: unknown): FarmBoard => {
  const state = legacyRoom(input)
  return state ? boardOf(state) : emptyFarmBoard()
}

const legacyPlayer = (input: unknown, uid: Uid): PlayerFarm | null => {
  if (!isPartKey(uid)) throw new Error(`Invalid Farm player ID "${uid}".`)
  const state = legacyRoom(input)
  return state && Object.hasOwn(state.players, uid) ? state.players[uid] : null
}

const legacyFarmPart = (input: unknown, uid: Uid): FarmPart | null => {
  const farm = legacyPlayer(input, uid)
  return farm ? splitFarmPart(farm).state : null
}

const legacyFarmBalances = (input: unknown, uid: Uid): Record<string, number> | null => {
  const farm = legacyPlayer(input, uid)
  return farm ? splitFarmPart(farm).balances : null
}

export {
  emptyFarmBoard,
  farmBoardFromLegacy,
  hydrateFarmPart,
  legacyFarmBalances,
  legacyFarmPart,
  splitFarmPart,
}
