import {
  GROUP_TILE_IDS,
  RAILROAD_RENTS,
  RAILROAD_TILE_IDS,
  UTILITY_TILE_IDS,
  tileById,
  type PropertyGroupId,
} from './board.catalog.ts'
import {
  HOTEL_LEVEL,
  HOUSE_SELL_RATIO,
  RATE_HIKE_MULTIPLIER,
  UNMORTGAGE_RATE,
} from './constants.ts'
import type { GameState, PlayerState, TileOwnership } from './game.dto.ts'

interface PlayerPortfolioStats {
  readonly deeds: number
  readonly houses: number
  readonly hotels: number
  readonly mortgaged: number
  readonly netWorth: number
  readonly tileIds: readonly number[]
}

const ownershipOf = (state: GameState, tileId: number): TileOwnership | null =>
  state.owned[String(tileId)] ?? null

const playerOwnedTileIds = (state: GameState, uid: string): number[] =>
  Object.entries(state.owned)
    .filter(([, own]) => own.ownerUid === uid)
    .map(([key]) => Number(key))
    .sort((a, b) => a - b)

const hasFullGroup = (state: GameState, uid: string, group: PropertyGroupId): boolean =>
  GROUP_TILE_IDS[group].every((id) => {
    const own = ownershipOf(state, id)
    return own !== null && own.ownerUid === uid && !own.mortgaged
  })

const buildCostForTile = (state: GameState, tileId: number): number => {
  const base = tileById(tileId).houseCost ?? 0
  if (base <= 0) return 0
  if (state.weather === 'rate-hike') return Math.round(base * RATE_HIKE_MULTIPLIER)
  return base
}

const sellHouseValue = (tileId: number): number =>
  Math.floor((tileById(tileId).houseCost ?? 0) * HOUSE_SELL_RATIO)

const unmortgageCost = (tileId: number): number =>
  Math.ceil((tileById(tileId).mortgage ?? 0) * UNMORTGAGE_RATE)

const countOwnedInSet = (state: GameState, ownerUid: string, tileIds: readonly number[]): number =>
  tileIds.reduce((count, id) => {
    const own = ownershipOf(state, id)
    return own && own.ownerUid === ownerUid && !own.mortgaged ? count + 1 : count
  }, 0)

const computeRent = (state: GameState, tileId: number, diceTotal: number): number => {
  if (state.weather === 'typhoon8') return 0
  const own = ownershipOf(state, tileId)
  if (!own || own.mortgaged) return 0
  const tile = tileById(tileId)
  if (tile.kind === 'railroad') {
    const ownedCount = countOwnedInSet(state, own.ownerUid, RAILROAD_TILE_IDS)
    return RAILROAD_RENTS[Math.max(0, Math.min(ownedCount - 1, RAILROAD_RENTS.length - 1))] ?? 0
  }
  if (tile.kind === 'utility') {
    const ownedCount = countOwnedInSet(state, own.ownerUid, UTILITY_TILE_IDS)
    const multiplier = ownedCount >= 2 ? 10 : 4
    return Math.max(0, diceTotal) * multiplier
  }
  if (tile.kind === 'property' && tile.rents && tile.group) {
    const level = Math.max(0, Math.min(own.houses, HOTEL_LEVEL))
    const baseRent = tile.rents[level] ?? 0
    if (level === 0 && hasFullGroup(state, own.ownerUid, tile.group)) return baseRent * 2
    return baseRent
  }
  return 0
}

const canBuildOnTile = (state: GameState, uid: string, tileId: number): boolean => {
  const tile = tileById(tileId)
  if (tile.kind !== 'property' || !tile.group) return false
  const own = ownershipOf(state, tileId)
  if (!own || own.ownerUid !== uid || own.mortgaged || own.houses >= HOTEL_LEVEL) return false
  if (!hasFullGroup(state, uid, tile.group)) return false
  const player = state.players.find((item) => item.uid === uid)
  if (!player || player.cash < buildCostForTile(state, tileId)) return false
  const groupMin = Math.min(
    ...GROUP_TILE_IDS[tile.group].map((id) => ownershipOf(state, id)?.houses ?? 0),
  )
  return own.houses <= groupMin
}

const canSellFromTile = (state: GameState, uid: string, tileId: number): boolean => {
  const tile = tileById(tileId)
  if (tile.kind !== 'property' || !tile.group) return false
  const own = ownershipOf(state, tileId)
  if (!own || own.ownerUid !== uid || own.houses <= 0) return false
  const groupMax = Math.max(
    ...GROUP_TILE_IDS[tile.group].map((id) => ownershipOf(state, id)?.houses ?? 0),
  )
  return own.houses >= groupMax
}

const groupHasAnyBuildings = (state: GameState, group: PropertyGroupId): boolean =>
  GROUP_TILE_IDS[group].some((id) => (ownershipOf(state, id)?.houses ?? 0) > 0)

const canMortgageTile = (state: GameState, uid: string, tileId: number): boolean => {
  const tile = tileById(tileId)
  const own = ownershipOf(state, tileId)
  if (!own || own.ownerUid !== uid || own.mortgaged || own.houses > 0) return false
  if (tile.group && groupHasAnyBuildings(state, tile.group)) return false
  return (tile.mortgage ?? 0) > 0
}

const canUnmortgageTile = (state: GameState, uid: string, tileId: number): boolean => {
  const own = ownershipOf(state, tileId)
  if (!own || own.ownerUid !== uid || !own.mortgaged) return false
  const player = state.players.find((item) => item.uid === uid)
  return Boolean(player && player.cash >= unmortgageCost(tileId))
}

const computePortfolio = (state: GameState, player: PlayerState): PlayerPortfolioStats => {
  const tileIds = playerOwnedTileIds(state, player.uid)
  let houses = 0
  let hotels = 0
  let mortgaged = 0
  let assetValue = 0
  for (const id of tileIds) {
    const tile = tileById(id)
    const own = ownershipOf(state, id)
    if (!own) continue
    if (own.mortgaged) {
      mortgaged += 1
      assetValue += tile.mortgage ?? 0
    } else {
      assetValue += tile.price ?? 0
    }
    if (own.houses === HOTEL_LEVEL) {
      hotels += 1
      assetValue += (tile.houseCost ?? 0) * HOTEL_LEVEL
    } else {
      houses += own.houses
      assetValue += (tile.houseCost ?? 0) * own.houses
    }
  }
  return {
    deeds: tileIds.length,
    houses,
    hotels,
    mortgaged,
    netWorth: player.cash + assetValue,
    tileIds,
  }
}

export {
  buildCostForTile,
  canBuildOnTile,
  canMortgageTile,
  canSellFromTile,
  canUnmortgageTile,
  computePortfolio,
  computeRent,
  hasFullGroup,
  ownershipOf,
  playerOwnedTileIds,
  sellHouseValue,
  unmortgageCost,
}
export type { PlayerPortfolioStats }
