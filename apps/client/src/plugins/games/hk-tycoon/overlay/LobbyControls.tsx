import type { Teammate } from '@/kernel/sdk.ts'
import type { HkTycoonCommand, RoomSlotSummary } from '../channel.types.ts'
import {
  AVENGERS_PIECE_IDS,
  HK_PIECE_IDS,
  HOME_STYLE_IDS,
  MAX_PLAYERS,
  ROOM_IDS,
} from '../model/constants.ts'
import {
  boardThemeOf,
  type BoardThemeId,
  type GameState,
  type PieceId,
  type PlayerState,
} from '../model/game.dto.ts'
import {
  hkText,
  homeStyleLabel,
  pieceLabel,
  themeLabel,
  type HkTycoonLocale,
} from '../model/locale.helper.ts'
import type { HkTycoonRuntime } from '../model/sync.dto.ts'
import { pixelBuildingDataUrl, pixelPieceDataUrl } from '../scene/pixel-art.helper.ts'
import { PlayerAvatar } from './PlayerAvatar.tsx'

const orderedPiecesForTheme = (theme: BoardThemeId): readonly PieceId[] =>
  theme === 'avengers'
    ? ['avatar', ...AVENGERS_PIECE_IDS, ...HK_PIECE_IDS]
    : ['avatar', ...HK_PIECE_IDS, ...AVENGERS_PIECE_IDS]

const roomStatusLabel = (slot: RoomSlotSummary, locale: HkTycoonLocale): string => {
  if (slot.status === 'playing') return hkText(locale, 'roomPlaying')
  if (slot.status === 'finished') return hkText(locale, 'roomFinished')
  return hkText(locale, 'roomOpen')
}

const RoomSwitcherBar = ({
  activeRoomId,
  roomSlots,
  locale,
  onDispatch,
}: {
  readonly activeRoomId: string
  readonly roomSlots: readonly RoomSlotSummary[]
  readonly locale: HkTycoonLocale
  readonly onDispatch: (command: HkTycoonCommand) => void
}) => {
  const byId = new Map(roomSlots.map((slot) => [slot.roomId, slot]))
  return (
    <div className="hkt-room-bar" role="tablist" aria-label={hkText(locale, 'roomLabel')}>
      {ROOM_IDS.map((roomId, index) => {
        const slot = byId.get(roomId) ?? {
          roomId,
          status: 'empty' as const,
          playerCount: 0,
          humanCount: 0,
          theme: 'avengers' as const,
          hasSelf: false,
        }
        const selected = roomId === activeRoomId
        return (
          <button
            key={roomId}
            type="button"
            role="tab"
            aria-selected={selected}
            className={`hkt-room-chip ${selected ? 'selected' : ''} status-${slot.status}`}
            onClick={() => onDispatch({ type: 'switch-room', roomId })}
          >
            <span className="hkt-room-name">{hkText(locale, 'roomSlot', { num: index + 1 })}</span>
            <span className="hkt-room-meta">
              {slot.playerCount}/{MAX_PLAYERS} · {roomStatusLabel(slot, locale)}
            </span>
          </button>
        )
      })}
    </div>
  )
}

const HomeStylePreview = ({ style }: { readonly style: (typeof HOME_STYLE_IDS)[number] }) => {
  if (style === 'stark-tech') {
    return <img src={pixelBuildingDataUrl('starktower')} alt="" className="hkt-pixel-icon" />
  }
  if (style === 'hk-deluxe') {
    return <img src={pixelBuildingDataUrl('house')} alt="" className="hkt-pixel-icon" />
  }
  return <span className="hkt-classic-swatch" />
}

const LoadoutPicker = ({
  runtime,
  teammates,
  me,
  theme,
  locale,
  onDispatch,
}: {
  readonly runtime: HkTycoonRuntime
  readonly teammates: readonly Teammate[]
  readonly me: PlayerState
  readonly theme: BoardThemeId
  readonly locale: HkTycoonLocale
  readonly onDispatch: (command: HkTycoonCommand) => void
}) => {
  const pieces = orderedPiecesForTheme(theme)
  return (
    <div className="hkt-loadout-grid">
      <div>
        <div className="hkt-section-label">{hkText(locale, 'pieceLabel')}</div>
        <div className="hkt-grid-pieces">
          {pieces.map((piece) => (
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
              <HomeStylePreview style={style} />
              <span>{homeStyleLabel(locale, style)}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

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
}) => {
  const theme = boardThemeOf(state)
  return (
    <div className="hkt-settings-stack">
      <div className="hkt-toggle-row">
        <button
          type="button"
          disabled={!isHost}
          className={`hkt-setting-pill theme-avengers ${theme === 'avengers' ? 'selected' : ''}`}
          onClick={() => onDispatch({ type: 'settings', patch: { theme: 'avengers' } })}
        >
          ⚡ {themeLabel(locale, 'avengers')}
        </button>
        <button
          type="button"
          disabled={!isHost}
          className={`hkt-setting-pill theme-hk ${theme === 'hk' ? 'selected' : ''}`}
          onClick={() => onDispatch({ type: 'settings', patch: { theme: 'hk' } })}
        >
          🏙️ {themeLabel(locale, 'hk')}
        </button>
      </div>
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
    </div>
  )
}

export { HostSettingsBar, LoadoutPicker, RoomSwitcherBar }
