import { useState } from 'react'
import { OFFICE_RADIO_MAX_QUEUE } from './constants.ts'
import type { OfficeRadioController } from './radio.hook.ts'
import { RadioShoutTab } from './RadioShoutTab.tsx'
import { RadioSongTab } from './RadioSongTab.tsx'
import { RadioYouTubeDeck } from './RadioYouTubeDeck.tsx'

type RemoteSubTab = 'say' | 'music'

interface RadioRemoteViewProps {
  radio: OfficeRadioController
  onExitLobby: () => void
}

const RadioRemoteView = ({ radio, onExitLobby }: RadioRemoteViewProps) => {
  const [subTab, setSubTab] = useState<RemoteSubTab>('say')
  const { board, busy, error, hostLive, listenLocal, volume } = radio
  const nowPlaying = board.nowPlaying
  const playing = !board.paused

  const selectTab = (next: RemoteSubTab) => {
    setSubTab(next)
    radio.clearError()
  }

  return (
    <section className="radio-remote-shell" aria-label="Office Radio">
      <button type="button" className="radio-back-btn" onClick={onExitLobby}>
        ← Lobby
      </button>

      <div className="radio-remote-card">
        <header className="radio-remote-head">
          <div className="radio-remote-title">
            <span>📻 Office Radio</span>
            <span className={hostLive ? 'radio-host-badge is-live' : 'radio-host-badge'}>
              {hostLive ? `● TV Live · ${board.host?.name ?? 'Host'}` : '○ No TV hosting'}
            </span>
          </div>
          <button
            type="button"
            className="radio-host-cta"
            onClick={() => void radio.toggleTvMode(true)}
            disabled={busy}
          >
            📺 Host as TV
          </button>
        </header>

        <div className="radio-spin-strip">
          <div className="radio-spin-left">
            <div className={playing ? 'radio-vinyl-sm is-spin' : 'radio-vinyl-sm'} />
            <div className="radio-spin-info">
              <div className="radio-spin-song">{nowPlaying?.title ?? 'Office Auto-Radio'}</div>
              <div className="radio-spin-sub">
                Picked by {nowPlaying?.pickedByName ?? 'Office Radio'} · {board.queue.length}/
                {OFFICE_RADIO_MAX_QUEUE} in queue
              </div>
            </div>
          </div>

          <div className="radio-spin-actions">
            <button
              type="button"
              className={listenLocal ? 'radio-pill-btn is-on' : 'radio-pill-btn'}
              onClick={radio.toggleListenLocal}
              aria-pressed={listenLocal}
            >
              {listenLocal ? '🔊 Listening' : '🔇 Quiet here'}
            </button>
            <button
              type="button"
              className="radio-pill-btn"
              onClick={() => void radio.skipTrack()}
              disabled={busy}
            >
              ⏭ Skip
            </button>
          </div>
        </div>

        <div className="radio-remote-body">
          <div className="radio-sub-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'say'}
              className={subTab === 'say' ? 'radio-sub-tab is-active' : 'radio-sub-tab'}
              onClick={() => selectTab('say')}
            >
              📣 Shout to TV
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'music'}
              className={subTab === 'music' ? 'radio-sub-tab is-active' : 'radio-sub-tab'}
              onClick={() => selectTab('music')}
            >
              🎵 Pick a Song
            </button>
          </div>

          {error && (
            <p role="alert" className="radio-error">
              {error}
            </p>
          )}

          {subTab === 'say' ? (
            <RadioShoutTab
              shout={board.shout}
              busy={busy}
              hasError={Boolean(error)}
              onClearError={radio.clearError}
              onSendShout={radio.sendShout}
            />
          ) : (
            <RadioSongTab
              busy={busy}
              hasError={Boolean(error)}
              onClearError={radio.clearError}
              onQueueYouTube={radio.queueYouTubeLink}
              onQueuePreset={radio.queuePreset}
            />
          )}

          {listenLocal && nowPlaying?.source === 'youtube' && (
            <RadioYouTubeDeck
              videoId={nowPlaying.ref}
              title={nowPlaying.title}
              paused={board.paused}
              volume={volume}
              compact
              onEnded={() => undefined}
            />
          )}
        </div>
      </div>
    </section>
  )
}

export { RadioRemoteView }
