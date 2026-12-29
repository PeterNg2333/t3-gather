import type { Teammate } from '@/kernel/sdk.ts'
import { AVENGERS_GROUP_COLORS, GROUP_COLORS, tileById } from '../model/board.catalog.ts'
import { QUICK_MODE_MAX_ROUNDS } from '../model/constants.ts'
import { computePortfolio } from '../model/economy.helper.ts'
import {
  boardThemeOf,
  type BoardThemeId,
  type GameState,
  type PlayerState,
} from '../model/game.dto.ts'
import { formatCash, hkText, type HkTycoonLocale } from '../model/locale.helper.ts'
import type { HkTycoonRuntime } from '../model/sync.dto.ts'
import { PlayerAvatar } from './PlayerAvatar.tsx'

interface PlayerRosterPanelProps {
  readonly runtime: HkTycoonRuntime
  readonly teammates: readonly Teammate[]
  readonly state: GameState
  readonly myUid: string
  readonly activeUid: string | null
  readonly openOpponentUid: string | null
  readonly canResetToLobby: boolean
  readonly locale: HkTycoonLocale
  readonly onHoverOpponent: (uid: string | null) => void
  readonly onPinOpponent: (uid: string) => void
  readonly onToggleLocale: () => void
  readonly onOpenRules: () => void
  readonly onResetToLobby: () => void
}

const PlayerCard = ({
  runtime,
  teammates,
  state,
  player,
  theme,
  isSelf,
  isActive,
  isOpen,
  locale,
  onHoverOpponent,
  onPinOpponent,
}: {
  readonly runtime: HkTycoonRuntime
  readonly teammates: readonly Teammate[]
  readonly state: GameState
  readonly player: PlayerState
  readonly theme: BoardThemeId
  readonly isSelf: boolean
  readonly isActive: boolean
  readonly isOpen: boolean
  readonly locale: HkTycoonLocale
  readonly onHoverOpponent: (uid: string | null) => void
  readonly onPinOpponent: (uid: string) => void
}) => {
  const portfolio = computePortfolio(state, player)
  const dots = portfolio.tileIds.slice(0, 10)
  const groupColors = theme === 'avengers' ? AVENGERS_GROUP_COLORS : GROUP_COLORS
  const classes = [
    'hkt-player-card',
    isActive ? 'active' : '',
    isSelf ? 'self' : '',
    isOpen ? 'inspected' : '',
    player.bankrupt ? 'bankrupt' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <button
      type="button"
      className={classes}
      style={{ borderLeftColor: player.color }}
      onMouseEnter={isSelf ? undefined : () => onHoverOpponent(player.uid)}
      onMouseLeave={isSelf ? undefined : () => onHoverOpponent(null)}
      onClick={isSelf ? undefined : () => onPinOpponent(player.uid)}
      aria-label={player.name}
    >
      <PlayerAvatar runtime={runtime} teammates={teammates} player={player} size="md" />
      <div className="hkt-player-body">
        <div className="hkt-player-head">
          <span className="hkt-player-name">{player.name}</span>
          {isSelf && <span className="hkt-tag self">{hkText(locale, 'youTag')}</span>}
          {player.isBot && <span className="hkt-tag">{hkText(locale, 'botTag')}</span>}
        </div>
        <div className="hkt-player-meta">
          <span className={player.cash < 0 ? 'hkt-cash-neg' : 'hkt-opp-cash'}>
            {formatCash(player.cash)}
          </span>
          {player.jailTurns > 0 && <span className="hkt-mini-pill warn">🔒</span>}
          {player.bankrupt && (
            <span className="hkt-mini-pill danger">{hkText(locale, 'bankruptTag')}</span>
          )}
        </div>
        {dots.length > 0 && (
          <div className="hkt-player-dots">
            {dots.map((tileId) => {
              const tile = tileById(tileId)
              const swatch = tile.group ? groupColors[tile.group] : '#0284c7'
              return <span key={tileId} className="hkt-mini-dot" style={{ background: swatch }} />
            })}
            {portfolio.tileIds.length > dots.length && (
              <span className="hkt-muted-sm">+{portfolio.tileIds.length - dots.length}</span>
            )}
          </div>
        )}
      </div>
    </button>
  )
}

const SelfProfileHeader = ({
  state,
  selfPlayer,
  locale,
}: {
  readonly state: GameState
  readonly selfPlayer: PlayerState | null
  readonly locale: HkTycoonLocale
}) => {
  if (!selfPlayer) return null
  const portfolio = computePortfolio(state, selfPlayer)
  return (
    <div className="hkt-go-profile-pill">
      <div className="hkt-go-stat cash">
        <span className="hkt-go-stat-label">{hkText(locale, 'cash')}</span>
        <strong className={selfPlayer.cash < 0 ? 'hkt-cash-neg' : 'hkt-go-cash-val'}>
          {formatCash(selfPlayer.cash)}
        </strong>
      </div>
      <div className="hkt-go-stat net">
        <span className="hkt-go-stat-label">★ {hkText(locale, 'netWorth')}</span>
        <strong className="hkt-go-net-val">{formatCash(portfolio.netWorth)}</strong>
      </div>
    </div>
  )
}

const PlayerRosterPanel = ({
  runtime,
  teammates,
  state,
  myUid,
  activeUid,
  openOpponentUid,
  canResetToLobby,
  locale,
  onHoverOpponent,
  onPinOpponent,
  onToggleLocale,
  onOpenRules,
  onResetToLobby,
}: PlayerRosterPanelProps) => {
  const theme = boardThemeOf(state)
  const selfPlayer = state.players.find((player) => player.uid === myUid) ?? null
  const roundLabel =
    state.settings.mode === 'quick'
      ? hkText(locale, 'roundOf', { round: state.round, max: QUICK_MODE_MAX_ROUNDS })
      : hkText(locale, 'roundNum', { round: state.round })
  const shieldLabel =
    theme === 'avengers' ? hkText(locale, 'snapShield') : hkText(locale, 'typhoon8')
  const surgeLabel =
    theme === 'avengers' ? hkText(locale, 'starkSurge') : hkText(locale, 'rateHike')

  return (
    <aside className="hkt-rail hkt-rail-left" aria-label={hkText(locale, 'title')}>
      <div className="hkt-match-meta">
        <span className="hkt-meta-pill theme">
          {theme === 'avengers' ? '⚡ AVENGERS' : '🏙️ HK'}
        </span>
        <span className="hkt-meta-pill">{roundLabel}</span>
        {state.settings.freeParkingPot && (
          <span className="hkt-meta-pill pot">🪙 {formatCash(state.pot)}</span>
        )}
        {state.weather === 'typhoon8' && <span className="hkt-weather-pill">{shieldLabel}</span>}
        {state.weather === 'rate-hike' && (
          <span className="hkt-weather-pill rate">{surgeLabel}</span>
        )}
      </div>

      <SelfProfileHeader state={state} selfPlayer={selfPlayer} locale={locale} />

      <div className="hkt-roster-list">
        {state.players.map((player) => (
          <PlayerCard
            key={player.uid}
            runtime={runtime}
            teammates={teammates}
            state={state}
            player={player}
            theme={theme}
            isSelf={player.uid === myUid}
            isActive={state.status === 'playing' && player.uid === activeUid}
            isOpen={openOpponentUid === player.uid}
            locale={locale}
            onHoverOpponent={onHoverOpponent}
            onPinOpponent={onPinOpponent}
          />
        ))}
      </div>

      <div className="hkt-rail-footer">
        <button type="button" className="hkt-chip-btn" onClick={onToggleLocale}>
          {locale === 'en' ? '繁' : 'EN'}
        </button>
        <div className="hkt-toggle-row">
          {canResetToLobby && (
            <button type="button" className="hkt-chip-btn" onClick={onResetToLobby}>
              {hkText(locale, 'backToLobby')}
            </button>
          )}
          <button
            type="button"
            className="hkt-chip-btn hkt-icon-pill"
            aria-label={hkText(locale, 'rulesBtn')}
            title={hkText(locale, 'rulesBtn')}
            onClick={onOpenRules}
          >
            ?
          </button>
        </div>
      </div>
    </aside>
  )
}

export { PlayerRosterPanel }
