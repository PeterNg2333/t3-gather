import { BOARD_TILES, GROUP_TILE_IDS, tileById } from './board.catalog.ts'
import { HOTEL_LEVEL } from './constants.ts'
import {
  buildCostForTile,
  canBuildOnTile,
  computePortfolio,
  hasFullGroup,
  ownershipOf,
  type PlayerPortfolioStats,
} from './economy.helper.ts'
import type { GameState, PlayerState } from './game.dto.ts'

type BuildBlockReason =
  | 'ok'
  | 'not-property'
  | 'not-owner'
  | 'mortgaged'
  | 'maxed'
  | 'not-monopoly'
  | 'uneven'
  | 'low-cash'

interface GroupProgress {
  readonly owned: number
  readonly total: number
  readonly isMonopoly: boolean
  readonly willCompleteMonopoly: boolean
}

interface StandingEntry {
  readonly player: PlayerState
  readonly portfolio: PlayerPortfolioStats
}

const listBuildableTileIds = (state: GameState, uid: string): readonly number[] =>
  BOARD_TILES.filter((tile) => canBuildOnTile(state, uid, tile.id)).map((tile) => tile.id)

const explainBuildBlock = (state: GameState, uid: string, tileId: number): BuildBlockReason => {
  const tile = tileById(tileId)
  if (tile.kind !== 'property' || !tile.group) return 'not-property'
  const own = ownershipOf(state, tileId)
  if (!own || own.ownerUid !== uid) return 'not-owner'
  if (own.mortgaged) return 'mortgaged'
  if (own.houses >= HOTEL_LEVEL) return 'maxed'
  if (!hasFullGroup(state, uid, tile.group)) return 'not-monopoly'
  const groupMin = Math.min(
    ...GROUP_TILE_IDS[tile.group].map((id) => ownershipOf(state, id)?.houses ?? 0),
  )
  if (own.houses > groupMin) return 'uneven'
  const player = state.players.find((item) => item.uid === uid)
  if (!player || player.cash < buildCostForTile(state, tileId)) return 'low-cash'
  return 'ok'
}

const groupProgressForTile = (
  state: GameState,
  uid: string,
  tileId: number,
): GroupProgress | null => {
  const tile = tileById(tileId)
  if (!tile.group) return null
  const groupIds = GROUP_TILE_IDS[tile.group]
  const owned = groupIds.filter((id) => ownershipOf(state, id)?.ownerUid === uid).length
  const total = groupIds.length
  const currentOwned = ownershipOf(state, tileId)?.ownerUid === uid
  return {
    owned,
    total,
    isMonopoly: hasFullGroup(state, uid, tile.group),
    willCompleteMonopoly: !currentOwned && owned + 1 === total,
  }
}

const standingsByNetWorth = (state: GameState): readonly StandingEntry[] =>
  state.players
    .map((player) => ({ player, portfolio: computePortfolio(state, player) }))
    .sort((a, b) => {
      if (a.player.bankrupt !== b.player.bankrupt) return a.player.bankrupt ? 1 : -1
      return b.portfolio.netWorth - a.portfolio.netWorth
    })

export { explainBuildBlock, groupProgressForTile, listBuildableTileIds, standingsByNetWorth }
export type { BuildBlockReason, GroupProgress, StandingEntry }
