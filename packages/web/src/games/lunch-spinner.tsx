import { useState } from 'preact/hooks'
import { spin, spinnerState } from '@t3-gather/shared'
import { useRoom } from '@core/use-room'
import type { GamePlugin } from '@core/engine'

const id = 'lunch-spinner'

const LunchSpinner: GamePlugin['View'] = ({ roomId, rooms }) => {
  const room = useRoom(rooms, id, roomId)
  const [choices, setChoices] = useState('Ramen\nCurry\nSushi')
  const [inputError, setInputError] = useState('')
  const parsed = spinnerState.safeParse(room.snapshot?.state)

  return (
    <form onSubmit={event => {
      event.preventDefault()
      const action = spin.safeParse({ choices: choices.split('\n').map(line => line.trim()).filter(Boolean) })
      setInputError(action.success ? '' : 'Enter 2–20 choices, up to 80 characters each.')
      if (action.success) void room.send(action.data)
    }}>
      <label for="choices">Lunch choices, one per line</label>
      <textarea id="choices" rows={5} value={choices} onInput={event => {
        setChoices(event.currentTarget.value)
        setInputError('')
      }} />
      <button type="submit" disabled={room.disabled}>Spin</button>
      <p role="status">{inputError || room.status || (parsed.success ? parsed.data.choice : '')}</p>
    </form>
  )
}

const lunchSpinnerGame = { id, label: 'Lunch Spinner', View: LunchSpinner } satisfies GamePlugin

export { lunchSpinnerGame }
