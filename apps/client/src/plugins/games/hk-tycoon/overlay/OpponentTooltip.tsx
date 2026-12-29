import type { Teammate } from '@/kernel/sdk.ts'
import { GROUP_COLORS, tileById } from '../model/board.catalog.ts'
import { HOTEL_LEVEL } from '../model/constants.ts'
import { computePortfolio, ownershipOf } from '../model/economy.helper.ts'
import { boardThemeOf, type GameState, type PlayerState } from '../model/game.dto.ts'
import { formatCash, hkText, tileName, type HkTycoonLocale } from '../model/locale.helper.ts'
import type { HkTycoonRuntime } from '../model/sync.dto.ts'
import { PlayerAvatar } from './PlayerAvatar.tsx'

interface OpponentTooltipProps {
  readonly runtime: HkTycoonRuntime
  readonly teammates: readonly Teammate[]
  readonly state: GameState
  readonly opponent: PlayerState
  readonly locale: HkTycoonLocale
  readonly onClose: () => void
}

const propertyLevelLabel = (locale: HkTycoonLocale, houses: number, mortgaged: boolean): string => {
  if (mortgaged) return hkText(locale, 'mortgaged')
  if (houses >= HOTEL_LEVEL) return hkText(locale, 'hotel')
  if (houses > 0) return hkText(locale, 'houseCount', { houses })
  return ''
}

const OpponentTooltip = ({
  runtime,
  teammates,
  state,
  opponent,
  locale,
  onClose,
}: OpponentTooltipProps) => {
  const portfolio = computePortfolio(state, opponent)
  return (
    <div className="hkt-tooltip-floating" role="tooltip">
      <div className="hkt-hover-head">
        <div className="hkt-tooltip-title">
          <PlayerAvatar runtime={runtime} teammates={teammates} player={opponent} size="sm" />
          <strong>{opponent.name}</strong>
          {opponent.isBot && <span className="hkt-tag">{hkText(locale, 'botTag')}</span>}
        </div>
        <button
          type="button"
          className="hkt-icon-close"
          onClick={onClose}
          aria-label={hkText(locale, 'close')}
        >
          ×
        </button>
      </div>
      <div className="hkt-hover-metrics">
        <span>
          {hkText(locale, 'cash')}:{' '}
          <strong className="hkt-cash-inline">{formatCash(opponent.cash)}</strong>
        </span>
        <span>
          {hkText(locale, 'netWorth')}: <strong>{formatCash(portfolio.netWorth)}</strong>
        </span>
        <span>{hkText(locale, 'deedCount', { deeds: portfolio.deeds })}</span>
        {opponent.jailTurns > 0 && (
          <span className="hkt-warn-text">
            {hkText(locale, 'inJail')} #{opponent.jailTurns}
          </span>
        )}
        {opponent.jailFreeCards > 0 && (
          <span>
            {hkText(locale, 'bailCards')}: <strong>{opponent.jailFreeCards}</strong>
          </span>
        )}
      </div>
      <div className="hkt-deed-list">
        {portfolio.tileIds.length === 0 ? (
          <span className="hkt-muted">{hkText(locale, 'noDeeds')}</span>
        ) : (
          portfolio.tileIds.map((tileId) => {
            const tile = tileById(tileId)
            const own = ownershipOf(state, tileId)
            const swatch = tile.group ? GROUP_COLORS[tile.group] : '#0f766e'
            const tag = own ? propertyLevelLabel(locale, own.houses, own.mortgaged) : ''
            return (
              <div key={tileId} className="hkt-deed-item">
                <span className="hkt-deed-item-name">
                  <span className="hkt-swatch" style={{ background: swatch }} />
                  <span>{tileName(locale, tile, boardThemeOf(state))}</span>
                </span>
                {tag && <span className="hkt-gold-text">{tag}</span>}
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}

export { OpponentTooltip }
