import { BOARD_TILES, tileById } from './board.catalog.ts'
import { JAIL_BAIL } from './constants.ts'
import {
  buildCostForTile,
  canBuildOnTile,
  canMortgageTile,
  canSellFromTile,
  ownershipOf,
  playerOwnedTileIds,
} from './economy.helper.ts'
import type { GameState, PlayerState } from './game.dto.ts'
import { respondTrade } from './trade.reducer.ts'
import {
  activePlayerOf,
  buildHouse,
  buyCurrentTile,
  declareBankruptcy,
  declineCurrentTile,
  endTurn,
  mortgageTile,
  payJailBail,
  redeemJailFreeCard,
  rollDice,
  sellHouse,
} from './turn.reducer.ts'

const CASH_RESERVE_FOR_BUILD = 260
const CASH_RESERVE_FOR_BUY = 120

const evaluateTradeForBot = (state: GameState): boolean => {
  const trade = state.pendingTrade
  if (!trade) return false
  const offeredValue =
    trade.offerCash + trade.offerTileIds.reduce((sum, id) => sum + (tileById(id).price ?? 0), 0)
  const requestedValue =
    trade.requestCash + trade.requestTileIds.reduce((sum, id) => sum + (tileById(id).price ?? 0), 0)
  return offeredValue >= requestedValue * 0.95
}

const recoverBotDebt = (state: GameState, botUid: string, now: number): GameState => {
  const ownedIds = playerOwnedTileIds(state, botUid)
  const sellable = ownedIds.find((id) => canSellFromTile(state, botUid, id))
  if (sellable !== undefined) return sellHouse(state, botUid, sellable, now)
  const mortgageable = ownedIds.find((id) => canMortgageTile(state, botUid, id))
  if (mortgageable !== undefined) return mortgageTile(state, botUid, mortgageable, now)
  return declareBankruptcy(state, botUid, now)
}

const stepBotRollPhase = (state: GameState, actor: PlayerState, now: number): GameState => {
  if (actor.jailTurns > 0) {
    if (actor.jailFreeCards > 0) return redeemJailFreeCard(state, actor.uid, now)
    if (actor.cash >= JAIL_BAIL + CASH_RESERVE_FOR_BUY) {
      return payJailBail(state, actor.uid, now)
    }
  }
  return rollDice(state, actor.uid, now)
}

const stepBotBuyPhase = (state: GameState, actor: PlayerState, now: number): GameState => {
  const price = tileById(actor.pos).price ?? 0
  const affordable =
    actor.cash >= price + CASH_RESERVE_FOR_BUY || (actor.cash >= price && price <= 200)
  return affordable
    ? buyCurrentTile(state, actor.uid, now)
    : declineCurrentTile(state, actor.uid, now)
}

const stepBotActionPhase = (state: GameState, actor: PlayerState, now: number): GameState => {
  if (actor.cash < 0) return recoverBotDebt(state, actor.uid, now)
  for (const tile of BOARD_TILES) {
    if (!canBuildOnTile(state, actor.uid, tile.id)) continue
    if (!ownershipOf(state, tile.id)) continue
    if (actor.cash - buildCostForTile(state, tile.id) >= CASH_RESERVE_FOR_BUILD) {
      return buildHouse(state, actor.uid, tile.id, now)
    }
  }
  return endTurn(state, actor.uid, now)
}

const stepBotTurn = (state: GameState, now: number): GameState | null => {
  if (state.status !== 'playing') return null
  if (state.pendingTrade) {
    const recipient = state.players.find((player) => player.uid === state.pendingTrade?.toUid)
    if (recipient?.isBot) {
      return respondTrade(state, recipient.uid, evaluateTradeForBot(state), now)
    }
    return null
  }
  const actor = activePlayerOf(state)
  if (!actor || !actor.isBot || actor.bankrupt) return null
  if (state.phase === 'roll') return stepBotRollPhase(state, actor, now)
  if (state.phase === 'buy-prompt') return stepBotBuyPhase(state, actor, now)
  return stepBotActionPhase(state, actor, now)
}

export { evaluateTradeForBot, stepBotTurn }
