import type { Teammate } from '@/kernel/sdk.ts'
import type { HkTycoonCommand } from '../channel.types.ts'
import { HOME_STYLE_IDS, MAX_PLAYERS, MIN_PLAYERS, PIECE_IDS } from '../model/constants.ts'
import type { GameState, PlayerState } from '../model/game.dto.ts'
import { hkText, homeStyleLabel, pieceLabel, type HkTycoonLocale } from '../model/locale.helper.ts'
import type { HkTycoonRuntime } from '../model/sync.dto.ts'
import { pixelBuildingDataUrl, pixelPieceDataUrl } from '../scene/pixel-art.helper.ts'
import { PlayerAvatar } from './PlayerAvatar.tsx'

interface LobbySheetProps {
  readonly runtime: HkTycoonRuntime
  readonly teammates: readonly Teammate[]
  readonly state: GameState
  readonly locale: HkTycoonLocale
  readonly onDispatch: (command: HkTycoonCommand) => void
  readonly onToggleLocale: () => void
  readonly onOpenRules: () => void
}

const LoadoutPicker = ({
  runtime,
  teammates,
  me,
  locale,
  onDispatch,
}: {
  readonly runtime: HkTycoonRuntime
  readonly teammates: readonly Teammate[]
  readonly me: PlayerState
  readonly locale: HkTycoonLocale
  readonly onDispatch: (command: HkTycoonCommand) => void
}) => (
  <div className="hkt-loadout-grid">
    <div>
      <div className="hkt-section-label">{hkText(locale, 'pieceLabel')}</div>
      <div className="hkt-grid-pieces">
        {PIECE_IDS.map((piece) => (
          <button
            key={piece}
            type="button"
            className={`hkt-option-tile ${me.piece === piece ? 'selected' : ''}`}
            onClick={() => onDispatch({ type: 'loadout', piece })}
          >
            {piece === 'avatar' ? (
              <PlayerAvatar runtime={runtime} teammates={teammates} player={me} size="sm" />
            ) : (
              <img
                src={pixelPieceDataUrl(piece)}
                alt={pieceLabel(locale, piece)}
                className="hkt-pixel-icon"
              />
            )}
            <span>{pieceLabel(locale, piece)}</span>
          </button>
        ))}
      </div>
    </div>

    <div>
      <div className="hkt-section-label">{hkText(locale, 'homeLabel')}</div>
      <div className="hkt-home-options">
        {HOME_STYLE_IDS.map((style) => (
          <button
            key={style}
            type="button"
            className={`hkt-option-tile ${me.homeStyle === style ? 'selected' : ''}`}
            onClick={() => onDispatch({ type: 'loadout', homeStyle: style })}
          >
            {style === 'hk-deluxe' ? (
              <img src={pixelBuildingDataUrl('house')} alt="" className="hkt-pixel-icon" />
            ) : (
              <span className="hkt-classic-swatch" />
            )}
            <span>{homeStyleLabel(locale, style)}</span>
          </button>
        ))}
      </div>
    </div>
  </div>
)

const HostSettingsBar = ({
  state,
  isHost,
  locale,
  onDispatch,
}: {
  readonly state: GameState
  readonly isHost: boolean
  readonly locale: HkTycoonLocale
  readonly onDispatch: (command: HkTycoonCommand) => void
}) => (
  <div className="hkt-toggle-row">
    <button
      type="button"
      disabled={!isHost}
      title={hkText(locale, 'standardDesc')}
      className={`hkt-setting-pill ${state.settings.mode === 'standard' ? 'selected' : ''}`}
      onClick={() => onDispatch({ type: 'settings', patch: { mode: 'standard' } })}
    >
      {hkText(locale, 'standard')}
    </button>
    <button
      type="button"
      disabled={!isHost}
      title={hkText(locale, 'quickDesc')}
      className={`hkt-setting-pill ${state.settings.mode === 'quick' ? 'selected' : ''}`}
      onClick={() => onDispatch({ type: 'settings', patch: { mode: 'quick' } })}
    >
      {hkText(locale, 'quick')}
    </button>
    <button
      type="button"
      disabled={!isHost}
      title={hkText(locale, 'hkEventsDesc')}
      className={`hkt-setting-pill ${state.settings.hkEventsEnabled ? 'selected' : ''}`}
      onClick={() =>
        onDispatch({
          type: 'settings',
          patch: { hkEventsEnabled: !state.settings.hkEventsEnabled },
        })
      }
    >
      {hkText(locale, 'hkEvents')}
    </button>
    <button
      type="button"
      disabled={!isHost}
      title={hkText(locale, 'freePotDesc')}
      className={`hkt-setting-pill ${state.settings.freeParkingPot ? 'selected' : ''}`}
      onClick={() =>
        onDispatch({
          type: 'settings',
          patch: { freeParkingPot: !state.settings.freeParkingPot },
        })
      }
    >
      {hkText(locale, 'freePot')}
    </button>
  </div>
)

const LobbySheet = ({
  runtime,
  teammates,
  state,
  locale,
  onDispatch,
  onToggleLocale,
  onOpenRules,
}: LobbySheetProps) => {
  const me = state.players.find((player) => player.uid === runtime.me.uid) ?? null
  const isHost = state.hostUid === runtime.me.uid
  const canStart = isHost && state.players.length >= MIN_PLAYERS
  const canAddBot = isHost && state.players.length < MAX_PLAYERS

  return (
    <div className="hkt-modal-backdrop">
      <div className="hkt-modal hkt-lobby-modal" role="dialog" aria-label={hkText(locale, 'title')}>
        <div className="hkt-lobby-head">
          <div className="hkt-lobby-title">{hkText(locale, 'title')}</div>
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

        <div className="hkt-lobby-roster-head">
          <span className="hkt-section-label">
            {hkText(locale, 'seatsCount', { count: state.players.length, max: MAX_PLAYERS })}
          </span>
          <div className="hkt-toggle-row">
            {canAddBot && (
              <button
                type="button"
                className="hkt-btn"
                onClick={() => onDispatch({ type: 'add-bot' })}
              >
                {hkText(locale, 'addBot')}
              </button>
            )}
            {!me && state.players.length < MAX_PLAYERS && (
              <button
                type="button"
                className="hkt-btn hkt-btn-primary"
                onClick={() => onDispatch({ type: 'join' })}
              >
                {hkText(locale, 'join')}
              </button>
            )}
            {me && state.players.length > 1 && (
              <button
                type="button"
                className="hkt-btn"
                onClick={() => onDispatch({ type: 'leave' })}
              >
                {hkText(locale, 'leave')}
              </button>
            )}
          </div>
        </div>

        <div className="hkt-lobby-players">
          {state.players.map((player) => (
            <div key={player.uid} className="hkt-lobby-row">
              <div className="hkt-lobby-player-info">
                <PlayerAvatar runtime={runtime} teammates={teammates} player={player} size="md" />
                <div className="hkt-player-head">
                  <strong>{player.name}</strong>
                  {player.uid === state.hostUid && (
                    <span className="hkt-tag self">{hkText(locale, 'hostTag')}</span>
                  )}
                  {player.isBot && <span className="hkt-tag">{hkText(locale, 'botTag')}</span>}
                </div>
              </div>
              {isHost && player.isBot && (
                <button
                  type="button"
                  className="hkt-btn"
                  onClick={() => onDispatch({ type: 'remove-bot', botUid: player.uid })}
                >
                  {hkText(locale, 'remove')}
                </button>
              )}
            </div>
          ))}
        </div>

        {me && (
          <LoadoutPicker
            runtime={runtime}
            teammates={teammates}
            me={me}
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
              className="hkt-btn hkt-btn-primary hkt-btn-cta"
              disabled={!canStart}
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
