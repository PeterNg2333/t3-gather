import { OFFICE_RADIO_MAX_VOLUME } from './constants.ts'
import { useRadioClock } from './radio-deck.hook.ts'
import type { OfficeRadioController } from './radio.hook.ts'
import { CampusHorizonArt, RadioMascotStage } from './RadioStageArt.tsx'
import { RadioYouTubeDeck } from './RadioYouTubeDeck.tsx'

interface RadioTvViewProps {
  radio: OfficeRadioController
  onExitLobby: () => void
}

const RadioTvView = ({ radio, onExitLobby }: RadioTvViewProps) => {
  const clock = useRadioClock()
  const { board, sky, volume, hopping } = radio
  const nowPlaying = board.nowPlaying
  const playing = !board.paused

  const upNextText =
    board.queue.length > 0
      ? board.queue
          .slice(0, 2)
          .map((track) => track.title)
          .join(' · ')
      : 'Office Auto-Radio'

  const stageClass = ['radio-tv', sky === 'day' ? 'is-day' : '', playing ? 'is-playing' : '']
    .filter(Boolean)
    .join(' ')

  return (
    <section className={stageClass} aria-label="Office Radio Kiosk TV">
      <CampusHorizonArt />

      <header className="radio-tv-hud">
        <div className="radio-now-pill">
          <div className={playing ? 'radio-vinyl is-spin' : 'radio-vinyl'} />
          <div className="radio-song-meta">
            <div className="radio-song-name">{nowPlaying?.title ?? 'Office Auto-Radio'}</div>
            <div className="radio-song-by">
              Picked by {nowPlaying?.pickedByName ?? 'Office Radio'}
            </div>
          </div>
        </div>

        <div className="radio-tv-controls">
          <label className="radio-vol-control" aria-label="TV Volume">
            <span>🔊</span>
            <input
              type="range"
              min={0}
              max={OFFICE_RADIO_MAX_VOLUME}
              value={volume}
              onChange={(event) => radio.setVolume(Number(event.target.value))}
            />
          </label>
          <button
            type="button"
            className="radio-hud-btn"
            onClick={radio.toggleSky}
            aria-label="Toggle day or night sky"
          >
            {sky === 'day' ? '🌙' : '☀️'}
          </button>
          <button
            type="button"
            className="radio-hud-btn"
            onClick={() => void radio.togglePause()}
            disabled={radio.busy}
            aria-label={playing ? 'Pause music' : 'Play music'}
          >
            {playing ? '⏸' : '▶'}
          </button>
          <button
            type="button"
            className="radio-hud-btn"
            onClick={() => void radio.skipTrack()}
            disabled={radio.busy}
            aria-label="Skip track"
          >
            ⏭
          </button>
          <button
            type="button"
            className="radio-hud-btn"
            onClick={() => void radio.toggleTvMode(false)}
          >
            Remote
          </button>
          <button type="button" className="radio-hud-btn" onClick={onExitLobby}>
            Lobby
          </button>
          <span className="radio-clock-pill">{clock}</span>
        </div>
      </header>

      <div className="radio-tv-hero">
        <div className={hopping ? 'radio-bubble is-pop' : 'radio-bubble'} aria-live="polite">
          <div className="radio-bubble-sender">
            📣 {board.shout ? board.shout.senderName : 'Office Radio'}
          </div>
          <p className="radio-bubble-msg">
            {board.shout
              ? board.shout.text
              : 'Send a shoutout or YouTube link from Office Radio in Gather!'}
          </p>
        </div>

        <div className="radio-tv-stage-row">
          <RadioMascotStage hopping={hopping} />
          {nowPlaying?.source === 'youtube' && (
            <RadioYouTubeDeck
              videoId={nowPlaying.ref}
              title={nowPlaying.title}
              paused={board.paused}
              volume={volume}
              onEnded={() => void radio.handleTrackEnded()}
            />
          )}
        </div>
      </div>

      <footer className="radio-tv-footer">
        <div className="radio-up-next">
          <strong>Up Next</strong>
          <span>{upNextText}</span>
        </div>
        <span className="radio-online-pill">
          ● {radio.onlineCount} in office · Host: {board.host?.name ?? 'This PC'}
        </span>
      </footer>
    </section>
  )
}

export { RadioTvView }
