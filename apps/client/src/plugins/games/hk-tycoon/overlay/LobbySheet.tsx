import { HK_TYCOON_ASSETS, PIECE_ASSET_URLS } from '../assets.manifest.ts'
import type { HkTycoonCommand } from '../channel.types.ts'
import { HOME_STYLE_IDS, MAX_PLAYERS, MIN_PLAYERS, PIECE_IDS } from '../model/constants.ts'
import type { GameState, PlayerState } from '../model/game.dto.ts'
import { hkText, homeStyleLabel, pieceLabel, type HkTycoonLocale } from '../model/locale.helper.ts'
import type { HkTycoonRuntime } from '../model/sync.dto.ts'
import { PlayerAvatar } from './PlayerAvatar.tsx'

interface LobbySheetProps {
  readonly runtime: HkTycoonRuntime
  readonly state: GameState
  readonly locale: HkTycoonLocale
  readonly onDispatch: (command: HkTycoonCommand) => void
}

const LoadoutPicker = ({
  runtime,
  me,
  locale,
  onDispatch,
}: {
  readonly runtime: HkTycoonRuntime
  readonly me: PlayerState
  readonly locale: HkTycoonLocale
  readonly onDispatch: (command: HkTycoonCommand) => void
}) => (
  <>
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
              <PlayerAvatar
                art={runtime.avatarArt(me.avatar, 'down')}
                piece="avatar"
                color={me.color}
                name={me.name}
              />
            ) : (
              <img src={PIECE_ASSET_URLS[piece]} alt={pieceLabel(locale, piece)} />
            )}
            <span>{pieceLabel(locale, piece)}</span>
          </button>
        ))}
      </div>
    </div>

    <div>
      <div className="hkt-section-label">{hkText(locale, 'homeLabel')}</div>
      <div className="hkt-toggle-row">
        {HOME_STYLE_IDS.map((style) => (
          <button
            key={style}
            type="button"
            className={`hkt-option-tile ${me.homeStyle === style ? 'selected' : ''}`}
            onClick={() => onDispatch({ type: 'loadout', homeStyle: style })}
          >
            {style === 'hk-deluxe' ? (
              <img src={HK_TYCOON_ASSETS.house} alt="" />
            ) : (
              <span
                style={{
                  width: 14,
                  height: 14,
                  borderRadius: 3,
                  background: '#22c55e',
                  border: '1px solid #14532d',
                  display: 'inline-block',
                }}
              />
            )}
            <span>{homeStyleLabel(locale, style)}</span>
          </button>
        ))}
      </div>
    </div>
  </>
)

const HostSettingsBar = ({
  state,
  locale,
  onDispatch,
}: Pick<LobbySheetProps, 'state' | 'locale' | 'onDispatch'>) => (
  <div className="hkt-toggle-row">
    <button
      type="button"
      className={`hkt-option-tile ${state.settings.mode === 'standard' ? 'selected' : ''}`}
      onClick={() => onDispatch({ type: 'settings', patch: { mode: 'standard' } })}
    >
      {hkText(locale, 'standard')}
    </button>
    <button
      type="button"
      className={`hkt-option-tile ${state.settings.mode === 'quick' ? 'selected' : ''}`}
      onClick={() => onDispatch({ type: 'settings', patch: { mode: 'quick' } })}
    >
      {hkText(locale, 'quick')}
    </button>
    <button
      type="button"
      className={`hkt-option-tile ${state.settings.hkEventsEnabled ? 'selected' : ''}`}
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
      className={`hkt-option-tile ${state.settings.freeParkingPot ? 'selected' : ''}`}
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

const LobbySheet = ({ runtime, state, locale, onDispatch }: LobbySheetProps) => {
  const me = state.players.find((player) => player.uid === runtime.me.uid) ?? null
  const isHost = state.hostUid === runtime.me.uid
  const canStart = isHost && state.players.length >= MIN_PLAYERS
  const canAddBot = isHost && state.players.length < MAX_PLAYERS

  return (
    <div className="hkt-modal-backdrop">
      <div className="hkt-modal" role="dialog" aria-label={hkText(locale, 'title')}>
        <div className="hkt-modal-head">
          <span className="hkt-modal-title">{hkText(locale, 'title')}</span>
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
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <PlayerAvatar
                  art={runtime.avatarArt(player.avatar, 'down')}
                  piece={player.piece}
                  color={player.color}
                  name={player.name}
                />
                <strong>{player.name}</strong>
                <span style={{ color: '#94a3b8', fontSize: 11 }}>
                  {pieceLabel(locale, player.piece)} · {homeStyleLabel(locale, player.homeStyle)}
                </span>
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

        {me && <LoadoutPicker runtime={runtime} me={me} locale={locale} onDispatch={onDispatch} />}

        {isHost && <HostSettingsBar state={state} locale={locale} onDispatch={onDispatch} />}

        {isHost && (
          <button
            type="button"
            className="hkt-btn hkt-btn-primary"
            disabled={!canStart}
            onClick={() => onDispatch({ type: 'start' })}
          >
            {hkText(locale, 'start')}
          </button>
        )}
      </div>
    </div>
  )
}

export { LobbySheet }
