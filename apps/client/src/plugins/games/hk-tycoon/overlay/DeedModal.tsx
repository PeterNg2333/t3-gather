import type { HkTycoonCommand } from '../channel.types.ts'
import { explainBuildBlock, groupProgressForTile } from '../model/activity.helper.ts'
import { GROUP_COLORS, tileById } from '../model/board.catalog.ts'
import { HOTEL_LEVEL } from '../model/constants.ts'
import {
  buildCostForTile,
  canBuildOnTile,
  canMortgageTile,
  canSellFromTile,
  canUnmortgageTile,
  computePortfolio,
  ownershipOf,
  playerOwnedTileIds,
  sellHouseValue,
  unmortgageCost,
} from '../model/economy.helper.ts'
import { boardThemeOf, type GameState } from '../model/game.dto.ts'
import { formatCash, hkText, tileName, type HkTycoonLocale } from '../model/locale.helper.ts'

interface DeedModalProps {
  readonly state: GameState
  readonly myUid: string
  readonly isMyTurn: boolean
  readonly locale: HkTycoonLocale
  readonly onDispatch: (command: HkTycoonCommand) => void
  readonly onClose: () => void
}

const deedLevelText = (locale: HkTycoonLocale, houses: number, mortgaged: boolean): string => {
  if (mortgaged) return hkText(locale, 'mortgaged')
  if (houses >= HOTEL_LEVEL) return hkText(locale, 'hotel')
  if (houses > 0) return hkText(locale, 'houseCount', { houses })
  return hkText(locale, 'noHousesYet')
}

const groupKeyFor = (tileId: number): string => {
  const tile = tileById(tileId)
  if (tile.group) return tile.group
  if (tile.kind === 'railroad') return 'railroad'
  return 'utility'
}

const blockHintText = (
  state: GameState,
  myUid: string,
  tileId: number,
  locale: HkTycoonLocale,
): string | null => {
  const reason = explainBuildBlock(state, myUid, tileId)
  if (reason === 'not-monopoly') return hkText(locale, 'needFullSet')
  if (reason === 'uneven') return hkText(locale, 'buildEvenly')
  if (reason === 'low-cash') {
    return hkText(locale, 'lowCashBuildHint', {
      amount: formatCash(buildCostForTile(state, tileId)),
    })
  }
  return null
}

const DeedRow = ({
  state,
  tileId,
  myUid,
  isMyTurn,
  locale,
  onDispatch,
}: {
  readonly state: GameState
  readonly tileId: number
  readonly myUid: string
  readonly isMyTurn: boolean
  readonly locale: HkTycoonLocale
  readonly onDispatch: (command: HkTycoonCommand) => void
}) => {
  const tile = tileById(tileId)
  const own = ownershipOf(state, tileId)
  if (!own) return null
  const swatch = tile.group ? GROUP_COLORS[tile.group] : '#0f766e'
  const progress = groupProgressForTile(state, myUid, tileId)
  const hint = blockHintText(state, myUid, tileId, locale)

  return (
    <div className="hkt-deed-row">
      <div className="hkt-deed-row-info">
        <div className="hkt-deed-item-name">
          <span className="hkt-swatch" style={{ background: swatch }} />
          <strong>{tileName(locale, tile, boardThemeOf(state))}</strong>
          <span className="hkt-muted-sm">{deedLevelText(locale, own.houses, own.mortgaged)}</span>
          {progress?.isMonopoly && (
            <span className="hkt-mini-pill success">{hkText(locale, 'monopolyBadge')}</span>
          )}
        </div>
        {isMyTurn && hint && !canBuildOnTile(state, myUid, tileId) && (
          <span className="hkt-muted-sm">{hint}</span>
        )}
      </div>
      {isMyTurn && (
        <div className="hkt-toggle-row">
          {canBuildOnTile(state, myUid, tileId) && (
            <button
              type="button"
              className="hkt-btn hkt-btn-primary"
              onClick={() => onDispatch({ type: 'build', tileId })}
            >
              {hkText(locale, 'build')} {formatCash(buildCostForTile(state, tileId))}
            </button>
          )}
          {canSellFromTile(state, myUid, tileId) && (
            <button
              type="button"
              className="hkt-btn"
              onClick={() => onDispatch({ type: 'sell', tileId })}
            >
              {hkText(locale, 'sell')} +{formatCash(sellHouseValue(tileId))}
            </button>
          )}
          {canMortgageTile(state, myUid, tileId) && (
            <button
              type="button"
              className="hkt-btn"
              onClick={() => onDispatch({ type: 'mortgage', tileId })}
            >
              {hkText(locale, 'mortgage')} +{formatCash(tile.mortgage ?? 0)}
            </button>
          )}
          {canUnmortgageTile(state, myUid, tileId) && (
            <button
              type="button"
              className="hkt-btn hkt-btn-primary"
              onClick={() => onDispatch({ type: 'unmortgage', tileId })}
            >
              {hkText(locale, 'redeem')} {formatCash(unmortgageCost(tileId))}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

const DeedModal = ({ state, myUid, isMyTurn, locale, onDispatch, onClose }: DeedModalProps) => {
  const me = state.players.find((player) => player.uid === myUid)
  const portfolio = me ? computePortfolio(state, me) : null
  const sortedIds = playerOwnedTileIds(state, myUid).sort((a, b) =>
    groupKeyFor(a).localeCompare(groupKeyFor(b)),
  )

  return (
    <div className="hkt-modal-backdrop" onClick={onClose}>
      <div
        className="hkt-modal"
        role="dialog"
        aria-label={hkText(locale, 'deeds')}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="hkt-modal-head">
          <span className="hkt-modal-title">{hkText(locale, 'deeds')}</span>
          <button type="button" className="hkt-btn" onClick={onClose}>
            {hkText(locale, 'close')}
          </button>
        </div>

        {me && portfolio && (
          <div className="hkt-deed-summary">
            <span>
              {hkText(locale, 'cash')}:{' '}
              <strong className="hkt-cash-inline">{formatCash(me.cash)}</strong>
            </span>
            <span>
              {hkText(locale, 'netWorth')}: <strong>{formatCash(portfolio.netWorth)}</strong>
            </span>
            <span>{hkText(locale, 'deedCount', { deeds: portfolio.deeds })}</span>
          </div>
        )}

        <div className="hkt-deed-list">
          {sortedIds.length === 0 && <span className="hkt-muted">{hkText(locale, 'noDeeds')}</span>}
          {sortedIds.map((tileId) => (
            <DeedRow
              key={tileId}
              state={state}
              tileId={tileId}
              myUid={myUid}
              isMyTurn={isMyTurn}
              locale={locale}
              onDispatch={onDispatch}
            />
          ))}
        </div>
      </div>
    </div>
  )
}

export { DeedModal }
