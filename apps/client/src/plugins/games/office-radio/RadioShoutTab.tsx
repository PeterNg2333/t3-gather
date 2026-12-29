import { useState, type FormEvent } from 'react'
import { OFFICE_RADIO_MAX_SHOUT_CHARS, QUICK_STAMPS } from './constants.ts'
import type { RadioShout } from './radio.dto.ts'

interface RadioShoutTabProps {
  shout: RadioShout | null
  busy: boolean
  hasError: boolean
  onClearError: () => void
  onSendShout: (text: string) => Promise<boolean>
}

const RadioShoutTab = ({
  shout,
  busy,
  hasError,
  onClearError,
  onSendShout,
}: RadioShoutTabProps) => {
  const [shoutText, setShoutText] = useState('')

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy) return
    const ok = await onSendShout(shoutText)
    if (ok) setShoutText('')
  }

  return (
    <div className="radio-tab-pane">
      <form className="radio-input-row" onSubmit={(event) => void handleSubmit(event)}>
        <input
          className="radio-input"
          type="text"
          maxLength={OFFICE_RADIO_MAX_SHOUT_CHARS}
          placeholder="Write a message for the kiosk TV..."
          value={shoutText}
          onChange={(event) => {
            setShoutText(event.target.value)
            if (hasError) onClearError()
          }}
          aria-label="Shoutout message"
        />
        <button type="submit" className="radio-send-btn" disabled={busy}>
          Send
        </button>
      </form>

      <div className="radio-stamps">
        {QUICK_STAMPS.map((stamp) => (
          <button
            key={stamp.id}
            type="button"
            className="radio-stamp-btn"
            disabled={busy}
            onClick={() => void onSendShout(stamp.text)}
          >
            {stamp.label}
          </button>
        ))}
      </div>

      <div className="radio-now-preview">
        <span>
          On TV now: <strong>{shout ? `"${shout.text}"` : 'Waiting for first shoutout'}</strong>
        </span>
        <span>{shout ? `— ${shout.senderName}` : ''}</span>
      </div>
    </div>
  )
}

export { RadioShoutTab }
