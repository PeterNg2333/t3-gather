import { useState, type FormEvent } from 'react'
import { OFFICE_RADIO_MAX_TITLE_CHARS } from './constants.ts'
import { RADIO_PRESETS } from './radio.catalog.ts'

interface RadioSongTabProps {
  busy: boolean
  hasError: boolean
  onClearError: () => void
  onQueueYouTube: (rawUrl: string, customTitle: string) => Promise<boolean>
  onQueuePreset: (presetId: string) => Promise<boolean>
}

const RadioSongTab = ({
  busy,
  hasError,
  onClearError,
  onQueueYouTube,
  onQueuePreset,
}: RadioSongTabProps) => {
  const [songUrl, setSongUrl] = useState('')
  const [songTitle, setSongTitle] = useState('')

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy) return
    const ok = await onQueueYouTube(songUrl, songTitle)
    if (ok) {
      setSongUrl('')
      setSongTitle('')
    }
  }

  return (
    <div className="radio-tab-pane">
      <form className="radio-yt-form" onSubmit={(event) => void handleSubmit(event)}>
        <div className="radio-input-row">
          <input
            className="radio-input"
            type="url"
            placeholder="Paste YouTube or YT Music link (https://...)"
            value={songUrl}
            onChange={(event) => {
              setSongUrl(event.target.value)
              if (hasError) onClearError()
            }}
            aria-label="YouTube or YouTube Music link"
          />
          <button type="submit" className="radio-send-btn" disabled={busy}>
            Queue
          </button>
        </div>
        <input
          className="radio-input radio-input-sm"
          type="text"
          maxLength={OFFICE_RADIO_MAX_TITLE_CHARS}
          placeholder="Optional song title (e.g. City Pop Mix)"
          value={songTitle}
          onChange={(event) => setSongTitle(event.target.value)}
          aria-label="Optional song title"
        />
      </form>

      <div className="radio-preset-grid">
        {RADIO_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className="radio-preset-card"
            disabled={busy}
            onClick={() => void onQueuePreset(preset.id)}
          >
            <div>
              <div className="radio-preset-name">{preset.title}</div>
              <div className="radio-preset-vibe">
                {preset.vibe} · {preset.durationLabel}
              </div>
            </div>
            <span className="radio-add-badge">+ Play</span>
          </button>
        ))}
      </div>
    </div>
  )
}

export { RadioSongTab }
