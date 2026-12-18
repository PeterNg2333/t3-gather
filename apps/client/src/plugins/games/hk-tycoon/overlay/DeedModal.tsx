import type { HkTycoonCommand } from '../channel.types.ts'
import { GROUP_COLORS, tileById } from '../model/board.catalog.ts'
import { HOTEL_LEVEL } from '../model/constants.ts'
import {
  buildCostForTile,
  canBuildOnTile,
  canMortgageTile,
  canSellFromTile,
  canUnmortgageTile,
  ownershipOf,
  playerOwnedTileIds,
  unmortgageCost,
} from '../model/economy.helper.ts'
import type { GameState } from '../model/game.dto.ts'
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
  return ''
}

const DeedModal = ({ state, myUid, isMyTurn, locale, onDispatch, onClose }: DeedModalProps) => {
  const tileIds = playerOwnedTileIds(state, myUid)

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

        <div className="hkt-deed-list">
          {tileIds.length === 0 && (
            <span style={{ color: '#94a3b8', fontSize: 12 }}>{hkText(locale, 'noDeeds')}</span>
          )}
          {tileIds.map((tileId) => {
            const tile = tileById(tileId)
            const own = ownershipOf(state, tileId)
            if (!own) return null
            const swatch = tile.group ? GROUP_COLORS[tile.group] : '#0f766e'
            const levelText = deedLevelText(locale, own.houses, own.mortgaged)

            return (
              <div key={tileId} className="hkt-lobby-row">
                <div className="hkt-deed-item-name">
                  <span className="hkt-swatch" style={{ background: swatch }} />
                  <strong>{tileName(locale, tile)}</strong>
                  {levelText && <span style={{ color: '#fcd34d', fontSize: 11 }}>{levelText}</span>}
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
            )
          })}
        </div>
      </div>
    </div>
  )
}

export { DeedModal }
