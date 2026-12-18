import { isOwnableTile, tileById } from './board.catalog.ts'
import {
  adjustCash,
  applyCardEffect,
  drawDeckCard,
  updatePlayerByUid,
} from './card-effect.helper.ts'
import {
  BOARD_SIZE,
  GO_SALARY,
  JAIL_BAIL,
  JAIL_TILE_ID,
  MAX_DOUBLES_STREAK,
  MAX_JAIL_TURNS,
  QUICK_MODE_MAX_ROUNDS,
} from './constants.ts'
import {
  buildCostForTile,
  canBuildOnTile,
  canMortgageTile,
  canSellFromTile,
  canUnmortgageTile,
  computePortfolio,
  computeRent,
  ownershipOf,
  sellHouseValue,
  unmortgageCost,
} from './economy.helper.ts'
import type { GameState, PlayerState } from './game.dto.ts'
import { deterministicDice } from './rng.helper.ts'

const activePlayerOf = (state: GameState): PlayerState | null =>
  state.players[state.turnIndex] ?? null

const isPlayersTurn = (state: GameState, actorUid: string): boolean => {
  if (state.status !== 'playing') return false
  const current = activePlayerOf(state)
  return Boolean(current && !current.bankrupt && current.uid === actorUid)
}

const sendPlayerToJail = (state: GameState, actorUid: string): GameState => ({
  ...state,
  players: updatePlayerByUid(state.players, actorUid, (player) => ({
    ...player,
    pos: JAIL_TILE_ID,
    jailTurns: 1,
    doublesStreak: 0,
  })),
  phase: 'action',
})

const resolveLanding = (
  state: GameState,
  actorUid: string,
  tileId: number,
  diceTotal: number,
  allowCardDraw: boolean,
): GameState => {
  const tile = tileById(tileId)
  if (tile.kind === 'go-to-jail') return sendPlayerToJail(state, actorUid)
  if (tile.kind === 'tax') {
    const tax = tile.taxAmount ?? 0
    return {
      ...state,
      players: adjustCash(state.players, actorUid, -tax),
      pot: state.settings.freeParkingPot ? state.pot + tax : state.pot,
      phase: 'action',
    }
  }
  if (tile.kind === 'free-parking' && state.settings.freeParkingPot && state.pot > 0) {
    return {
      ...state,
      players: adjustCash(state.players, actorUid, state.pot),
      pot: 0,
      phase: 'action',
    }
  }
  if ((tile.kind === 'chance' || tile.kind === 'chest') && allowCardDraw) {
    const card = drawDeckCard(state, tile.kind, `${actorUid}:${tileId}`)
    const applied = applyCardEffect(state, actorUid, card)
    if (applied.movedToTile !== null) {
      return resolveLanding(applied.state, actorUid, applied.movedToTile, diceTotal, false)
    }
    return { ...applied.state, phase: 'action' }
  }
  if (isOwnableTile(tile)) {
    const own = ownershipOf(state, tileId)
    if (!own) return { ...state, phase: 'buy-prompt' }
    if (own.ownerUid !== actorUid) {
      const rent = computeRent(state, tileId, diceTotal)
      if (rent > 0) {
        const afterPay = adjustCash(state.players, actorUid, -rent)
        const afterCollect = adjustCash(afterPay, own.ownerUid, rent)
        return { ...state, players: afterCollect, phase: 'action' }
      }
    }
  }
  return { ...state, phase: 'action' }
}

const resolveJailRoll = (
  base: GameState,
  actor: PlayerState,
  total: number,
  isDoubles: boolean,
): GameState => {
  if (isDoubles) {
    const nextPos = (JAIL_TILE_ID + total) % BOARD_SIZE
    const freed: GameState = {
      ...base,
      players: updatePlayerByUid(base.players, actor.uid, (player) => ({
        ...player,
        jailTurns: 0,
        doublesStreak: 0,
        pos: nextPos,
      })),
    }
    return resolveLanding(freed, actor.uid, nextPos, total, true)
  }
  if (actor.jailTurns >= MAX_JAIL_TURNS) {
    const nextPos = (JAIL_TILE_ID + total) % BOARD_SIZE
    const forcedOut: GameState = {
      ...base,
      players: updatePlayerByUid(base.players, actor.uid, (player) => ({
        ...player,
        cash: player.cash - JAIL_BAIL,
        jailTurns: 0,
        doublesStreak: 0,
        pos: nextPos,
      })),
      pot: base.settings.freeParkingPot ? base.pot + JAIL_BAIL : base.pot,
    }
    return resolveLanding(forcedOut, actor.uid, nextPos, total, true)
  }
  return {
    ...base,
    players: updatePlayerByUid(base.players, actor.uid, (player) => ({
      ...player,
      jailTurns: player.jailTurns + 1,
    })),
    phase: 'action',
  }
}

const rollDice = (state: GameState, actorUid: string, now: number): GameState => {
  if (!isPlayersTurn(state, actorUid) || state.phase !== 'roll') return state
  const actor = activePlayerOf(state)
  if (!actor) return state
  const roll = deterministicDice(state.seed, state.revision, now)
  const total = roll.d1 + roll.d2
  const base: GameState = {
    ...state,
    revision: state.revision + 1,
    lastRoll: roll,
    activeCard: null,
    updatedAt: now,
  }
  if (actor.jailTurns > 0) return resolveJailRoll(base, actor, total, roll.isDoubles)
  const nextStreak = roll.isDoubles ? actor.doublesStreak + 1 : 0
  if (nextStreak >= MAX_DOUBLES_STREAK) return sendPlayerToJail(base, actorUid)
  const rawPos = actor.pos + total
  const nextPos = rawPos % BOARD_SIZE
  const moved: GameState = {
    ...base,
    players: updatePlayerByUid(base.players, actorUid, (player) => ({
      ...player,
      pos: nextPos,
      cash: player.cash + (rawPos >= BOARD_SIZE ? GO_SALARY : 0),
      doublesStreak: nextStreak,
    })),
  }
  return resolveLanding(moved, actorUid, nextPos, total, true)
}

const payJailBail = (state: GameState, actorUid: string, now: number): GameState => {
  if (!isPlayersTurn(state, actorUid) || state.phase !== 'roll') return state
  const actor = activePlayerOf(state)
  if (!actor || actor.jailTurns <= 0 || actor.cash < JAIL_BAIL) return state
  return {
    ...state,
    revision: state.revision + 1,
    players: updatePlayerByUid(state.players, actorUid, (player) => ({
      ...player,
      cash: player.cash - JAIL_BAIL,
      jailTurns: 0,
    })),
    pot: state.settings.freeParkingPot ? state.pot + JAIL_BAIL : state.pot,
    updatedAt: now,
  }
}

const redeemJailFreeCard = (state: GameState, actorUid: string, now: number): GameState => {
  if (!isPlayersTurn(state, actorUid) || state.phase !== 'roll') return state
  const actor = activePlayerOf(state)
  if (!actor || actor.jailTurns <= 0 || actor.jailFreeCards <= 0) return state
  return {
    ...state,
    revision: state.revision + 1,
    players: updatePlayerByUid(state.players, actorUid, (player) => ({
      ...player,
      jailTurns: 0,
      jailFreeCards: player.jailFreeCards - 1,
    })),
    updatedAt: now,
  }
}

const buyCurrentTile = (state: GameState, actorUid: string, now: number): GameState => {
  if (!isPlayersTurn(state, actorUid) || state.phase !== 'buy-prompt') return state
  const actor = activePlayerOf(state)
  if (!actor) return state
  const tile = tileById(actor.pos)
  const price = tile.price ?? 0
  if (!isOwnableTile(tile) || ownershipOf(state, tile.id) || actor.cash < price) return state
  return {
    ...state,
    revision: state.revision + 1,
    players: adjustCash(state.players, actorUid, -price),
    owned: {
      ...state.owned,
      [String(tile.id)]: { ownerUid: actorUid, houses: 0, mortgaged: false },
    },
    phase: 'action',
    updatedAt: now,
  }
}

const declineCurrentTile = (state: GameState, actorUid: string, now: number): GameState => {
  if (!isPlayersTurn(state, actorUid) || state.phase !== 'buy-prompt') return state
  return { ...state, revision: state.revision + 1, phase: 'action', updatedAt: now }
}

const buildHouse = (state: GameState, actorUid: string, tileId: number, now: number): GameState => {
  if (!isPlayersTurn(state, actorUid) || !canBuildOnTile(state, actorUid, tileId)) return state
  const own = ownershipOf(state, tileId)
  if (!own) return state
  const cost = buildCostForTile(state, tileId)
  return {
    ...state,
    revision: state.revision + 1,
    players: adjustCash(state.players, actorUid, -cost),
    owned: { ...state.owned, [String(tileId)]: { ...own, houses: own.houses + 1 } },
    updatedAt: now,
  }
}

const sellHouse = (state: GameState, actorUid: string, tileId: number, now: number): GameState => {
  if (!isPlayersTurn(state, actorUid) || !canSellFromTile(state, actorUid, tileId)) return state
  const own = ownershipOf(state, tileId)
  if (!own) return state
  const refund = sellHouseValue(tileId)
  return {
    ...state,
    revision: state.revision + 1,
    players: adjustCash(state.players, actorUid, refund),
    owned: { ...state.owned, [String(tileId)]: { ...own, houses: own.houses - 1 } },
    updatedAt: now,
  }
}

const mortgageTile = (
  state: GameState,
  actorUid: string,
  tileId: number,
  now: number,
): GameState => {
  if (!isPlayersTurn(state, actorUid) || !canMortgageTile(state, actorUid, tileId)) return state
  const own = ownershipOf(state, tileId)
  if (!own) return state
  const gain = tileById(tileId).mortgage ?? 0
  return {
    ...state,
    revision: state.revision + 1,
    players: adjustCash(state.players, actorUid, gain),
    owned: { ...state.owned, [String(tileId)]: { ...own, mortgaged: true } },
    updatedAt: now,
  }
}

const unmortgageTile = (
  state: GameState,
  actorUid: string,
  tileId: number,
  now: number,
): GameState => {
  if (!isPlayersTurn(state, actorUid) || !canUnmortgageTile(state, actorUid, tileId)) return state
  const own = ownershipOf(state, tileId)
  if (!own) return state
  const cost = unmortgageCost(tileId)
  return {
    ...state,
    revision: state.revision + 1,
    players: adjustCash(state.players, actorUid, -cost),
    owned: { ...state.owned, [String(tileId)]: { ...own, mortgaged: false } },
    updatedAt: now,
  }
}

const pickWealthiestWinner = (state: GameState): string | null => {
  const alive = state.players.filter((player) => !player.bankrupt)
  if (alive.length === 0) return null
  return alive.reduce((best, candidate) =>
    computePortfolio(state, candidate).netWorth > computePortfolio(state, best).netWorth
      ? candidate
      : best,
  ).uid
}

const advanceToNextTurn = (state: GameState, now: number): GameState => {
  const alive = state.players.filter((player) => !player.bankrupt)
  if (alive.length <= 1) {
    return {
      ...state,
      status: 'finished',
      revision: state.revision + 1,
      winnerUid: alive[0]?.uid ?? null,
      pendingTrade: null,
      updatedAt: now,
    }
  }
  const count = state.players.length
  let nextIndex = (state.turnIndex + 1) % count
  let wrapped = nextIndex <= state.turnIndex
  while (state.players[nextIndex]?.bankrupt) {
    const prev = nextIndex
    nextIndex = (nextIndex + 1) % count
    if (nextIndex <= prev) wrapped = true
  }
  const nextRound = wrapped ? state.round + 1 : state.round
  if (state.settings.mode === 'quick' && nextRound > QUICK_MODE_MAX_ROUNDS) {
    return {
      ...state,
      status: 'finished',
      revision: state.revision + 1,
      winnerUid: pickWealthiestWinner(state),
      pendingTrade: null,
      updatedAt: now,
    }
  }
  const nextWeatherRounds = wrapped
    ? Math.max(0, state.weatherRoundsLeft - 1)
    : state.weatherRoundsLeft
  return {
    ...state,
    revision: state.revision + 1,
    round: nextRound,
    turnIndex: nextIndex,
    phase: 'roll',
    weather: nextWeatherRounds === 0 ? 'clear' : state.weather,
    weatherRoundsLeft: nextWeatherRounds,
    pendingTrade: null,
    updatedAt: now,
  }
}

const declareBankruptcy = (state: GameState, actorUid: string, now: number): GameState => {
  if (!isPlayersTurn(state, actorUid)) return state
  const nextOwned: Record<string, (typeof state.owned)[string]> = {}
  for (const [key, own] of Object.entries(state.owned)) {
    if (own.ownerUid !== actorUid) nextOwned[key] = own
  }
  const marked: GameState = {
    ...state,
    players: updatePlayerByUid(state.players, actorUid, (player) => ({
      ...player,
      cash: 0,
      bankrupt: true,
      doublesStreak: 0,
    })),
    owned: nextOwned,
    activeCard: null,
    pendingTrade: null,
  }
  return advanceToNextTurn(marked, now)
}

const endTurn = (state: GameState, actorUid: string, now: number): GameState => {
  if (!isPlayersTurn(state, actorUid) || state.phase !== 'action') return state
  const actor = activePlayerOf(state)
  if (!actor || actor.cash < 0) return state
  const canRollAgain =
    Boolean(state.lastRoll?.isDoubles) && actor.doublesStreak > 0 && actor.jailTurns === 0
  if (canRollAgain) {
    return {
      ...state,
      revision: state.revision + 1,
      phase: 'roll',
      pendingTrade: null,
      updatedAt: now,
    }
  }
  return advanceToNextTurn(state, now)
}

const dismissCard = (state: GameState, actorUid: string, now: number): GameState => {
  if (!state.activeCard || state.activeCard.actorUid !== actorUid) return state
  return { ...state, revision: state.revision + 1, activeCard: null, updatedAt: now }
}

export {
  activePlayerOf,
  buildHouse,
  buyCurrentTile,
  declareBankruptcy,
  declineCurrentTile,
  dismissCard,
  endTurn,
  mortgageTile,
  payJailBail,
  redeemJailFreeCard,
  rollDice,
  sellHouse,
  unmortgageTile,
}
