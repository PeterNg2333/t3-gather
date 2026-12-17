import { useState } from 'react'
import {
  DEFAULT_OPTIONS,
  DEFAULT_POINT_VALUE,
  POINT_LIMITS,
  POINT_PRESETS,
} from '@/plugins/games/big-two/model/constants.ts'
import { buyInRange } from '@/plugins/games/big-two/model/scoring.helper.ts'
import { validPointValue } from '@/plugins/games/big-two/model/table.reducer.ts'
import { BuyInForm } from './BuyInForm.tsx'

interface OpenRoomFormProps {
  defaultName: string
  coins: number | null | undefined
  busy: boolean
  onOpen(options: { name: string; pointValue: number; buyIn: number }): void
  onCancel(): void
}

const OpenRoomForm = ({ defaultName, coins, busy, onOpen, onCancel }: OpenRoomFormProps) => {
  const [name, setName] = useState(defaultName)
  const [pointValue, setPointValue] = useState(DEFAULT_POINT_VALUE)
  const valid = validPointValue(pointValue)
  const range = valid ? buyInRange(pointValue, DEFAULT_OPTIONS) : null
  const setPoints = (value: number) => setPointValue(Math.floor(Number.isFinite(value) ? value : 0))
  return (
    <section className="big-two-panel" aria-label="Open a room">
      <h4>Open a room</h4>
      <label>
        Room name
        <input value={name} maxLength={40} onChange={(event) => setName(event.target.value)} />
      </label>
      <fieldset className="big-two-points">
        <legend>Point value (coins per point)</legend>
        <div className="big-two-row">
          {POINT_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              aria-pressed={pointValue === preset}
              onClick={() => setPointValue(preset)}
            >
              {preset}
            </button>
          ))}
        </div>
        <label>
          Point value
          <input
            type="number"
            min={POINT_LIMITS.min}
            max={POINT_LIMITS.max}
            value={pointValue}
            onChange={(event) => setPoints(Number(event.target.value))}
          />
        </label>
        {range && (
          <p className="big-two-hint">
            Point value cannot change after the room opens. Buy-in: {range.min}–{range.max} coins.
          </p>
        )}
        {!valid && (
          <p className="big-two-error" role="alert">
            Use a whole number from {POINT_LIMITS.min} to {POINT_LIMITS.max}.
          </p>
        )}
      </fieldset>
      {valid && (
        <BuyInForm
          key={pointValue}
          pointValue={pointValue}
          options={DEFAULT_OPTIONS}
          coins={coins}
          busy={busy}
          label="Open room and sit"
          onSubmit={(buyIn) => onOpen({ name, pointValue, buyIn })}
        />
      )}
      <button type="button" className="big-two-quiet" onClick={onCancel}>
        Cancel
      </button>
    </section>
  )
}

export { OpenRoomForm }
