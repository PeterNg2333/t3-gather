import type { HkTycoonCommand } from '../channel.types.ts'
import { GROUP_COLORS, isOwnableTile, tileById } from '../model/board.catalog.ts'
import {
  buildCostForTile,
  canBuildOnTile,
  canMortgageTile,
  canSellFromTile,
  canUnmortgageTile,
  ownershipOf,
  unmortgageCost,
} from '../model/economy.helper.ts'
import type { GameState } from '../model/game.dto.ts'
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
  const owner = own ? state.players.find((player) => player.uid === own.ownerUid) : null
  const headerBg = tile.group ? GROUP_COLORS[tile.group] : '#1e3a44'

  return (
    <div className="hkt-floating-pop" role="dialog" aria-label={tileName(locale, tile)}>
      <div
        style={{
          background: headerBg,
          padding: '8px 10px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontWeight: 800,
          fontSize: 12,
        }}
      >
        <span>{tileName(locale, tile)}</span>
        <button type="button" className="hkt-btn" onClick={onClose}>
          ×
        </button>
      </div>

      <div style={{ padding: '8px 10px', display: 'grid', gap: 5, fontSize: 11 }}>
        {tile.price !== undefined && (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>{hkText(locale, 'owner')}</span>
              <strong>{owner ? owner.name : hkText(locale, 'unowned')}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>{hkText(locale, 'cash')}</span>
              <strong>{formatCash(tile.price)}</strong>
            </div>
          </>
        )}
        {tile.kind === 'railroad' && (
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>{hkText(locale, 'rent')}</span>
            <strong>$25–$200</strong>
          </div>
        )}
        {tile.kind === 'utility' && (
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>{hkText(locale, 'rent')}</span>
            <strong>4× / 10×</strong>
          </div>
        )}
        {tile.rents && (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>{hkText(locale, 'rent')}</span>
              <strong>{formatCash(tile.rents[0])}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>1 {hkText(locale, 'house')}</span>
              <strong>{formatCash(tile.rents[1])}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>{hkText(locale, 'hotel')}</span>
              <strong>{formatCash(tile.rents[5])}</strong>
            </div>
          </>
        )}
        {isOwnableTile(tile) && own && own.ownerUid === myUid && isMyTurn && (
          <div className="hkt-toggle-row" style={{ marginTop: 4 }}>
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
        )}
      </div>
    </div>
  )
}

export { TileInspector }
