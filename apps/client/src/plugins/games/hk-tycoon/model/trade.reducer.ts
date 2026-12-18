import { adjustCash } from './card-effect.helper.ts'
import { ownershipOf } from './economy.helper.ts'
import type { GameState, PendingTrade } from './game.dto.ts'

interface TradeDraft {
  readonly toUid: string
  readonly offerTileIds: readonly number[]
  readonly requestTileIds: readonly number[]
  readonly offerCash: number
  readonly requestCash: number
}

const canTransferTiles = (
  state: GameState,
  ownerUid: string,
  tileIds: readonly number[],
): boolean =>
  tileIds.every((id) => {
    const own = ownershipOf(state, id)
    return own !== null && own.ownerUid === ownerUid && own.houses === 0
  })

const isTradeExecutable = (state: GameState, trade: PendingTrade): boolean => {
  const from = state.players.find((player) => player.uid === trade.fromUid && !player.bankrupt)
  const to = state.players.find((player) => player.uid === trade.toUid && !player.bankrupt)
  if (!from || !to) return false
  if (from.cash < trade.offerCash || to.cash < trade.requestCash) return false
  return (
    canTransferTiles(state, trade.fromUid, trade.offerTileIds) &&
    canTransferTiles(state, trade.toUid, trade.requestTileIds)
  )
}

const proposeTrade = (
  state: GameState,
  actorUid: string,
  draft: TradeDraft,
  now: number,
): GameState => {
  const active = state.players[state.turnIndex]
  if (state.status !== 'playing' || !active || active.uid !== actorUid || active.bankrupt) {
    return state
  }
  if (state.pendingTrade !== null || draft.toUid === actorUid) return state
  const offerCash = Math.max(0, Math.floor(draft.offerCash))
  const requestCash = Math.max(0, Math.floor(draft.requestCash))
  const emptyTrade =
    draft.offerTileIds.length === 0 &&
    draft.requestTileIds.length === 0 &&
    offerCash === 0 &&
    requestCash === 0
  if (emptyTrade) return state
  const trade: PendingTrade = {
    id: `tr-${state.revision + 1}`,
    fromUid: actorUid,
    toUid: draft.toUid,
    offerTileIds: [...new Set(draft.offerTileIds)],
    requestTileIds: [...new Set(draft.requestTileIds)],
    offerCash,
    requestCash,
  }
  if (!isTradeExecutable(state, trade)) return state
  return { ...state, revision: state.revision + 1, pendingTrade: trade, updatedAt: now }
}

const respondTrade = (
  state: GameState,
  actorUid: string,
  accept: boolean,
  now: number,
): GameState => {
  const trade = state.pendingTrade
  if (state.status !== 'playing' || !trade) return state
  if (actorUid !== trade.toUid && actorUid !== trade.fromUid) return state
  const cleared: GameState = {
    ...state,
    revision: state.revision + 1,
    pendingTrade: null,
    updatedAt: now,
  }
  if (!accept || actorUid === trade.fromUid || !isTradeExecutable(state, trade)) return cleared
  const nextOwned = { ...state.owned }
  for (const id of trade.offerTileIds) {
    const prev = nextOwned[String(id)]
    if (prev) nextOwned[String(id)] = { ...prev, ownerUid: trade.toUid }
  }
  for (const id of trade.requestTileIds) {
    const prev = nextOwned[String(id)]
    if (prev) nextOwned[String(id)] = { ...prev, ownerUid: trade.fromUid }
  }
  const cashDelta = trade.requestCash - trade.offerCash
  const players = adjustCash(
    adjustCash(state.players, trade.fromUid, cashDelta),
    trade.toUid,
    -cashDelta,
  )
  return { ...cleared, players, owned: nextOwned }
}

export { proposeTrade, respondTrade }
export type { TradeDraft }
