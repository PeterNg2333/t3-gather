import type { Teammate } from '@/kernel/sdk.ts'
import type { HkTycoonCommand, RoomSlotSummary } from '../channel.types.ts'
import { MAX_PLAYERS, MIN_PLAYERS } from '../model/constants.ts'
import { boardThemeOf, type GameState, type PlayerState } from '../model/game.dto.ts'
import { hkText, type HkTycoonLocale } from '../model/locale.helper.ts'
import type { HkTycoonRuntime } from '../model/sync.dto.ts'
import { isTeammateInTycoon } from '../session/tycoon-session.service.ts'
import { HostSettingsBar, LoadoutPicker, RoomSwitcherBar } from './LobbyControls.tsx'
import { PlayerAvatar } from './PlayerAvatar.tsx'

interface LobbySheetProps {
  readonly runtime: HkTycoonRuntime
  readonly teammates: readonly Teammate[]
  readonly state: GameState
  readonly activeRoomId: string
  readonly roomSlots: readonly RoomSlotSummary[]
  readonly locale: HkTycoonLocale
  readonly onDispatch: (command: HkTycoonCommand) => void
  readonly onToggleLocale: () => void
  readonly onOpenRules: () => void
}

const LobbyPlayerRow = ({
  runtime,
  teammates,
  state,
  player,
  isHost,
  locale,
  onDispatch,
}: {
  readonly runtime: HkTycoonRuntime
  readonly teammates: readonly Teammate[]
  readonly state: GameState
  readonly player: PlayerState
  readonly isHost: boolean
  readonly locale: HkTycoonLocale
  readonly onDispatch: (command: HkTycoonCommand) => void
}) => {
  const present = player.isBot || isTeammateInTycoon(teammates, player.uid, runtime.me.uid)
  const canKickHuman = isHost && !player.isBot && player.uid !== runtime.me.uid && !present
  return (
    <div className="hkt-lobby-row">
      <div className="hkt-lobby-player-info">
        <PlayerAvatar runtime={runtime} teammates={teammates} player={player} size="md" />
        <div className="hkt-player-head">
          <strong>{player.name}</strong>
          {player.uid === state.hostUid && (
            <span className="hkt-tag self">{hkText(locale, 'hostTag')}</span>
          )}
          {player.isBot && <span className="hkt-tag">{hkText(locale, 'botTag')}</span>}
          {!present && <span className="hkt-tag warn">{hkText(locale, 'offlineTag')}</span>}
        </div>
      </div>
      <div className="hkt-toggle-row">
        {isHost && player.isBot && (
          <button
            type="button"
            className="hkt-btn"
            onClick={() => onDispatch({ type: 'remove-bot', botUid: player.uid })}
          >
            {hkText(locale, 'remove')}
          </button>
        )}
        {canKickHuman && (
          <button
            type="button"
            className="hkt-btn"
            onClick={() => onDispatch({ type: 'kick-player', targetUid: player.uid })}
          >
            {hkText(locale, 'kickPlayer')}
          </button>
        )}
      </div>
    </div>
  )
}

const LobbyRosterActions = ({
  canClaimHost,
  canAddBot,
  canJoin,
  canLeave,
  locale,
  onDispatch,
}: {
  readonly canClaimHost: boolean
  readonly canAddBot: boolean
  readonly canJoin: boolean
  readonly canLeave: boolean
  readonly locale: HkTycoonLocale
  readonly onDispatch: (command: HkTycoonCommand) => void
}) => (
  <div className="hkt-toggle-row">
    {canClaimHost && (
      <button
        type="button"
        className="hkt-btn hkt-btn-gold"
        onClick={() => onDispatch({ type: 'claim-host' })}
      >
        {hkText(locale, 'claimHost')}
      </button>
    )}
    {canAddBot && (
      <button type="button" className="hkt-btn" onClick={() => onDispatch({ type: 'add-bot' })}>
        {hkText(locale, 'addBot')}
      </button>
    )}
    {canJoin && (
      <button
        type="button"
        className="hkt-btn hkt-btn-go"
        onClick={() => onDispatch({ type: 'join' })}
      >
        {hkText(locale, 'join')}
      </button>
    )}
    {canLeave && (
      <button type="button" className="hkt-btn" onClick={() => onDispatch({ type: 'leave' })}>
        {hkText(locale, 'leave')}
      </button>
    )}
  </div>
)

const LobbySheet = ({
  runtime,
  teammates,
  state,
  activeRoomId,
  roomSlots,
  locale,
  onDispatch,
  onToggleLocale,
  onOpenRules,
}: LobbySheetProps) => {
  const me = state.players.find((player) => player.uid === runtime.me.uid) ?? null
  const isHost = state.hostUid === runtime.me.uid
  const hostPresent = isTeammateInTycoon(teammates, state.hostUid, runtime.me.uid)
  const canJoin = !me && (state.players.length < MAX_PLAYERS || state.players.some((p) => p.isBot))
  const theme = boardThemeOf(state)
  const headline =
    theme === 'avengers' ? `⚡ ${hkText(locale, 'avengersTitle')}` : `🏙️ ${hkText(locale, 'title')}`

  return (
    <div className="hkt-modal-backdrop">
      <div className="hkt-modal hkt-lobby-modal" role="dialog" aria-label={hkText(locale, 'title')}>
        <div className="hkt-lobby-head">
          <div className="hkt-lobby-brand">
            <div className="hkt-lobby-title">{headline}</div>
            <span className="hkt-lobby-sub">{hkText(locale, 'lobbySubtitle')}</span>
          </div>
          <div className="hkt-toggle-row">
            <button type="button" className="hkt-chip-btn" onClick={onToggleLocale}>
              {locale === 'en' ? '繁' : 'EN'}
            </button>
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

        <RoomSwitcherBar
          activeRoomId={activeRoomId}
          roomSlots={roomSlots}
          locale={locale}
          onDispatch={onDispatch}
        />

        <div className="hkt-lobby-roster-head">
          <span className="hkt-section-label">
            {hkText(locale, 'seatsCount', { count: state.players.length, max: MAX_PLAYERS })}
          </span>
          <LobbyRosterActions
            canClaimHost={Boolean(me && !isHost && !hostPresent)}
            canAddBot={isHost && state.players.length < MAX_PLAYERS}
            canJoin={canJoin}
            canLeave={Boolean(me && state.players.length > 1)}
            locale={locale}
            onDispatch={onDispatch}
          />
        </div>

        <div className="hkt-lobby-players">
          {state.players.map((player) => (
            <LobbyPlayerRow
              key={player.uid}
              runtime={runtime}
              teammates={teammates}
              state={state}
              player={player}
              isHost={isHost}
              locale={locale}
              onDispatch={onDispatch}
            />
          ))}
        </div>

        {me && (
          <LoadoutPicker
            runtime={runtime}
            teammates={teammates}
            me={me}
            theme={theme}
            locale={locale}
            onDispatch={onDispatch}
          />
        )}

        <HostSettingsBar state={state} isHost={isHost} locale={locale} onDispatch={onDispatch} />

        {isHost && (
          <div className="hkt-lobby-start-row">
            {state.players.length < MIN_PLAYERS && (
              <span className="hkt-muted-sm">{hkText(locale, 'minPlayersHint')}</span>
            )}
            <button
              type="button"
              className="hkt-btn hkt-btn-go hkt-btn-cta"
              disabled={state.players.length < MIN_PLAYERS}
              onClick={() => onDispatch({ type: 'start' })}
            >
              {hkText(locale, 'start')}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

export { LobbySheet }
