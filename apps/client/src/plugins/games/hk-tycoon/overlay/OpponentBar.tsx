import { useState } from 'react'
import { GROUP_COLORS, tileById } from '../model/board.catalog.ts'
import { HOTEL_LEVEL } from '../model/constants.ts'
import { computePortfolio, ownershipOf } from '../model/economy.helper.ts'
import type { GameState, PlayerState } from '../model/game.dto.ts'
import { formatCash, hkText, tileName, type HkTycoonLocale } from '../model/locale.helper.ts'
import type { HkTycoonRuntime } from '../model/sync.dto.ts'
import { PlayerAvatar } from './PlayerAvatar.tsx'

interface OpponentBarProps {
  readonly runtime: HkTycoonRuntime
  readonly state: GameState
  readonly opponents: readonly PlayerState[]
  readonly activeUid: string | null
  readonly locale: HkTycoonLocale
  readonly onToggleLocale: () => void
}

const propertyLevelLabel = (locale: HkTycoonLocale, houses: number, mortgaged: boolean): string => {
  if (mortgaged) return hkText(locale, 'mortgaged')
  if (houses >= HOTEL_LEVEL) return hkText(locale, 'hotel')
  if (houses > 0) return hkText(locale, 'houseCount', { houses })
  return ''
}

const OpponentBar = ({
  runtime,
  state,
  opponents,
  activeUid,
  locale,
  onToggleLocale,
}: OpponentBarProps) => {
  const [hoveredUid, setHoveredUid] = useState<string | null>(null)
  const [pinnedUid, setPinnedUid] = useState<string | null>(null)

  const openUid = hoveredUid ?? pinnedUid

  return (
    <div className="hkt-top-row">
      <div className="hkt-opponents">
        {opponents.map((player) => {
          const isActive = player.uid === activeUid && state.status === 'playing'
          const isOpen = openUid === player.uid
          const portfolio = isOpen ? computePortfolio(state, player) : null
          return (
            <div
              key={player.uid}
              className="hkt-opponent-wrap"
              onMouseEnter={() => setHoveredUid(player.uid)}
              onMouseLeave={() => setHoveredUid((prev) => (prev === player.uid ? null : prev))}
            >
              <button
                type="button"
                className={`hkt-opponent-pill ${isActive ? 'active' : ''} ${player.bankrupt ? 'bankrupt' : ''}`}
                onClick={() => setPinnedUid((prev) => (prev === player.uid ? null : player.uid))}
              >
                <PlayerAvatar
                  art={runtime.avatarArt(player.avatar, 'down')}
                  piece={player.piece}
                  color={player.color}
                  name={player.name}
                />
                <span className="hkt-opp-name">{player.name}</span>
                <span className="hkt-opp-cash">{formatCash(player.cash)}</span>
              </button>

              {isOpen && portfolio && (
                <div className="hkt-hover-card" role="tooltip">
                  <div className="hkt-hover-head">
                    <strong>{player.name}</strong>
                    <span className="hkt-opp-cash">{formatCash(player.cash)}</span>
                  </div>
                  <div className="hkt-hover-metrics">
                    <span>
                      {hkText(locale, 'netWorth')}:{' '}
                      <strong>{formatCash(portfolio.netWorth)}</strong>
                    </span>
                    <span>{hkText(locale, 'deedCount', { deeds: portfolio.deeds })}</span>
                    {player.jailTurns > 0 && (
                      <span>
                        {hkText(locale, 'inJail')}: <strong>#{player.jailTurns}</strong>
                      </span>
                    )}
                    {player.jailFreeCards > 0 && (
                      <span>
                        {hkText(locale, 'bailCards')}: <strong>{player.jailFreeCards}</strong>
                      </span>
                    )}
                  </div>
                  <div className="hkt-deed-list">
                    {portfolio.tileIds.length === 0 ? (
                      <span style={{ color: '#94a3b8' }}>{hkText(locale, 'noDeeds')}</span>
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
                              <span>{tileName(locale, tile)}</span>
                            </span>
                            {tag && <span style={{ color: '#fcd34d' }}>{tag}</span>}
                          </div>
                        )
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>

      <div className="hkt-top-right">
        {state.weather === 'typhoon8' && (
          <span className="hkt-weather-pill">{hkText(locale, 'typhoon8')}</span>
        )}
        {state.weather === 'rate-hike' && (
          <span className="hkt-weather-pill rate">{hkText(locale, 'rateHike')}</span>
        )}
        <button type="button" className="hkt-chip-btn" onClick={onToggleLocale}>
          {locale === 'en' ? '繁' : 'EN'}
        </button>
      </div>
    </div>
  )
}

export { OpponentBar }
