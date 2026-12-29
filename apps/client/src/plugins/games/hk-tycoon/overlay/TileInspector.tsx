import type { HkTycoonCommand } from '../channel.types.ts'
import { explainBuildBlock, groupProgressForTile } from '../model/activity.helper.ts'
import {
  GROUP_COLORS,
  RAILROAD_RENTS,
  isOwnableTile,
  tileById,
  type BoardTileSpec,
} from '../model/board.catalog.ts'
import {
  buildCostForTile,
  canBuildOnTile,
  canMortgageTile,
  canSellFromTile,
  canUnmortgageTile,
  ownershipOf,
  unmortgageCost,
} from '../model/economy.helper.ts'
import { boardThemeOf, type GameState, type TileOwnership } from '../model/game.dto.ts'
import { formatCash, hkText, tileName, type HkTycoonLocale } from '../model/locale.helper.ts'

interface TileInspectorProps {
  readonly state: GameState
  readonly tileId: number
  readonly myUid: string
  readonly isMyTurn: boolean
  readonly locale: HkTycoonLocale
  readonly onDispatch: (command: HkTycoonCommand) => void
  readonly onClose: () => void
}

const specialTileDescription = (
  state: GameState,
  tile: BoardTileSpec,
  locale: HkTycoonLocale,
): string => {
  if (tile.kind === 'go') return hkText(locale, 'tileDescGo')
  if (tile.kind === 'jail') return hkText(locale, 'tileDescJail')
  if (tile.kind === 'free-parking') return hkText(locale, 'tileDescBreak')
  if (tile.kind === 'go-to-jail') return hkText(locale, 'tileDescGoJail')
  if (tile.kind === 'chance') return hkText(locale, 'tileDescChance')
  if (tile.kind === 'chest') return hkText(locale, 'tileDescChest')
  if (tile.kind === 'tax') {
    return hkText(locale, 'tileDescTax', { amount: formatCash(tile.taxAmount ?? 0) })
  }
  return state.settings.freeParkingPot ? hkText(locale, 'tileDescBreak') : ''
}

const buildBlockMessage = (
  state: GameState,
  myUid: string,
  tileId: number,
  locale: HkTycoonLocale,
): string | null => {
  const reason = explainBuildBlock(state, myUid, tileId)
  if (reason === 'not-monopoly') return hkText(locale, 'needFullSet')
  if (reason === 'uneven') return hkText(locale, 'buildEvenly')
  if (reason === 'maxed') return hkText(locale, 'maxLevelHint')
  if (reason === 'low-cash') {
    return hkText(locale, 'lowCashBuildHint', {
      amount: formatCash(buildCostForTile(state, tileId)),
    })
  }
  return null
}

const RentTable = ({
  tile,
  locale,
}: {
  readonly tile: BoardTileSpec
  readonly locale: HkTycoonLocale
}) => {
  if (tile.kind === 'railroad') {
    return (
      <div className="hkt-rent-table">
        {RAILROAD_RENTS.map((rent, index) => (
          <div key={rent} className="hkt-kv-row">
            <span>{hkText(locale, 'stationRentRow', { count: index + 1 })}</span>
            <strong>{formatCash(rent)}</strong>
          </div>
        ))}
      </div>
    )
  }
  if (tile.kind === 'utility') {
    return (
      <div className="hkt-rent-table">
        <div className="hkt-kv-row">
          <span>{hkText(locale, 'utilOneRow')}</span>
          <strong>4×</strong>
        </div>
        <div className="hkt-kv-row">
          <span>{hkText(locale, 'utilTwoRow')}</span>
          <strong>10×</strong>
        </div>
      </div>
    )
  }
  if (!tile.rents) return null
  return (
    <div className="hkt-rent-table">
      <div className="hkt-kv-row">
        <span>{hkText(locale, 'rent')}</span>
        <strong>{formatCash(tile.rents[0])}</strong>
      </div>
      <div className="hkt-kv-row">
        <span>{hkText(locale, 'fullSetRent')}</span>
        <strong>{formatCash(tile.rents[0] * 2)}</strong>
      </div>
      {[1, 2, 3, 4].map((count) => (
        <div key={count} className="hkt-kv-row">
          <span>
            {count} {hkText(locale, 'house')}
          </span>
          <strong>{formatCash(tile.rents?.[count] ?? 0)}</strong>
        </div>
      ))}
      <div className="hkt-kv-row">
        <span>{hkText(locale, 'hotel')}</span>
        <strong className="hkt-gold-text">{formatCash(tile.rents[5])}</strong>
      </div>
    </div>
  )
}

const TileActions = ({
  state,
  tileId,
  own,
  myUid,
  locale,
  onDispatch,
}: {
  readonly state: GameState
  readonly tileId: number
  readonly own: TileOwnership
  readonly myUid: string
  readonly locale: HkTycoonLocale
  readonly onDispatch: (command: HkTycoonCommand) => void
}) => {
  const hint = own.mortgaged
    ? hkText(locale, 'mortgagedHint')
    : buildBlockMessage(state, myUid, tileId, locale)
  return (
    <div className="hkt-tile-actions">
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
            {hkText(locale, 'sell')}
          </button>
        )}
        {canMortgageTile(state, myUid, tileId) && (
          <button
            type="button"
            className="hkt-btn"
            onClick={() => onDispatch({ type: 'mortgage', tileId })}
          >
            {hkText(locale, 'mortgage')}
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
      {hint && !canBuildOnTile(state, myUid, tileId) && <div className="hkt-muted-sm">{hint}</div>}
    </div>
  )
}

const headerBackgroundFor = (tile: BoardTileSpec): string => {
  if (tile.group) return GROUP_COLORS[tile.group]
  if (tile.kind === 'railroad') return '#0f766e'
  if (tile.kind === 'utility') return '#4f46e5'
  if (tile.kind === 'go-to-jail') return '#b91c1c'
  if (tile.kind === 'go') return '#15803d'
  return '#1f3e48'
}

const OwnableDeedBody = ({
  state,
  tile,
  tileId,
  own,
  myUid,
  isMyTurn,
  locale,
  onDispatch,
}: {
  readonly state: GameState
  readonly tile: BoardTileSpec
  readonly tileId: number
  readonly own: TileOwnership | null
  readonly myUid: string
  readonly isMyTurn: boolean
  readonly locale: HkTycoonLocale
  readonly onDispatch: (command: HkTycoonCommand) => void
}) => {
  const owner = own ? state.players.find((player) => player.uid === own.ownerUid) : null
  const progress = owner ? groupProgressForTile(state, owner.uid, tileId) : null
  const buildCost = tile.houseCost ? buildCostForTile(state, tileId) : 0
  return (
    <>
      <div className="hkt-kv-row">
        <span>{hkText(locale, 'owner')}</span>
        <strong>
          {owner ? (
            <span className="hkt-inline-owner">
              <span className="hkt-owner-dot" style={{ background: owner.color }} />
              {owner.name}
            </span>
          ) : (
            hkText(locale, 'unowned')
          )}
        </strong>
      </div>
      <div className="hkt-kv-row">
        <span>{hkText(locale, 'price')}</span>
        <strong className="hkt-price-text">{formatCash(tile.price ?? 0)}</strong>
      </div>
      {progress && (
        <div className="hkt-kv-row">
          <span>
            {hkText(locale, 'setProgress', { owned: progress.owned, total: progress.total })}
          </span>
          {progress.isMonopoly && (
            <span className="hkt-mini-pill success">{hkText(locale, 'monopolyBadge')}</span>
          )}
        </div>
      )}
      <RentTable tile={tile} locale={locale} />
      {buildCost > 0 && (
        <div className="hkt-kv-row">
          <span>
            {hkText(locale, 'buildCost')}{' '}
            {state.weather === 'rate-hike' && (
              <span className="hkt-warn-text">({hkText(locale, 'hiborTag')})</span>
            )}
          </span>
          <strong>{formatCash(buildCost)}</strong>
        </div>
      )}
      {tile.mortgage !== undefined && (
        <div className="hkt-kv-row">
          <span>{hkText(locale, 'mortgageVal')}</span>
          <strong>{formatCash(tile.mortgage)}</strong>
        </div>
      )}
      {own && own.ownerUid === myUid && isMyTurn && (
        <TileActions
          state={state}
          tileId={tileId}
          own={own}
          myUid={myUid}
          locale={locale}
          onDispatch={onDispatch}
        />
      )}
    </>
  )
}

const TileInspector = ({
  state,
  tileId,
  myUid,
  isMyTurn,
  locale,
  onDispatch,
  onClose,
}: TileInspectorProps) => {
  const tile = tileById(tileId)
  const own = ownershipOf(state, tileId)
  const theme = boardThemeOf(state)
  const label = tileName(locale, tile, theme)

  return (
    <div className="hkt-deed-card" role="region" aria-label={label}>
      <div className="hkt-deed-head" style={{ background: headerBackgroundFor(tile) }}>
        <span className="hkt-deed-title">{label}</span>
        <button
          type="button"
          className="hkt-icon-close light"
          onClick={onClose}
          aria-label={hkText(locale, 'close')}
        >
          ×
        </button>
      </div>

      <div className="hkt-deed-body">
        {!isOwnableTile(tile) && (
          <p className="hkt-deed-desc">{specialTileDescription(state, tile, locale)}</p>
        )}
        {tile.kind === 'free-parking' && state.settings.freeParkingPot && (
          <div className="hkt-kv-row">
            <span>{hkText(locale, 'potLabel')}</span>
            <strong className="hkt-gold-text">{formatCash(state.pot)}</strong>
          </div>
        )}
        {isOwnableTile(tile) && (
          <OwnableDeedBody
            state={state}
            tile={tile}
            tileId={tileId}
            own={own}
            myUid={myUid}
            isMyTurn={isMyTurn}
            locale={locale}
            onDispatch={onDispatch}
          />
        )}
      </div>
    </div>
  )
}

export { TileInspector }
