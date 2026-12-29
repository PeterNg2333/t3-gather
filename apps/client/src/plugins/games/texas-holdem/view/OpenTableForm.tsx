import { useState } from 'react'
import { BLIND_LIMITS, BLIND_PRESETS } from '@/plugins/games/texas-holdem/model/constants.ts'
import type { Blinds } from '@/plugins/games/texas-holdem/model/table.dto.ts'
import { validBlinds } from '@/plugins/games/texas-holdem/model/table.reducer.ts'
import { BuyInForm } from './BuyInForm.tsx'

interface OpenTableProps {
  defaultName: string
  coins: number | null | undefined
  busy: boolean
  onOpen(options: { name: string; blinds: Blinds; buyIn: number }): void
  onCancel(): void
}

const OpenTableForm = ({ defaultName, coins, busy, onOpen, onCancel }: OpenTableProps) => {
  const [name, setName] = useState(defaultName)
  const [blinds, setBlinds] = useState<Blinds>({ ...BLIND_PRESETS[1] })
  const valid = validBlinds(blinds)
  const setBig = (big: number) =>
    setBlinds({ big: Math.floor(big), small: Math.max(1, Math.floor(big / 2)) })
  return (
    <section className="holdem-panel holdem-open" aria-label="Open a table">
      <h4>Open a table</h4>
      <label>
        Table name
        <input value={name} maxLength={40} onChange={(event) => setName(event.target.value)} />
      </label>
      <fieldset className="holdem-blinds">
        <legend>Blind level</legend>
        <div className="holdem-row">
          {BLIND_PRESETS.map((preset) => (
            <button
              key={preset.big}
              type="button"
              className="holdem-pill holdem-pill-quiet holdem-pill-mid"
              aria-pressed={blinds.big === preset.big && blinds.small === preset.small}
              onClick={() => setBlinds({ ...preset })}
            >
              {preset.small}/{preset.big}
            </button>
          ))}
        </div>
        <div className="holdem-blind-inputs">
          <label>
            Small blind
            <input
              type="number"
              min={1}
              max={blinds.big}
              value={blinds.small}
              onChange={(event) =>
                setBlinds({ ...blinds, small: Math.floor(Number(event.target.value)) })
              }
            />
          </label>
          <label>
            Big blind
            <input
              type="number"
              min={BLIND_LIMITS.minBig}
              max={BLIND_LIMITS.maxBig}
              value={blinds.big}
              onChange={(event) => setBig(Number(event.target.value))}
            />
          </label>
        </div>
        {!valid && (
          <p className="holdem-error" role="alert">
            Use a big blind from {BLIND_LIMITS.minBig} to {BLIND_LIMITS.maxBig}, and a small blind
            from 1 up to the big blind.
          </p>
        )}
      </fieldset>
      {valid ? (
        <BuyInForm
          key={`${blinds.small}/${blinds.big}`}
          blinds={blinds}
          coins={coins}
          busy={busy}
          label="Open table and sit"
          onSubmit={(buyIn) => onOpen({ name, blinds, buyIn })}
          onCancel={onCancel}
        />
      ) : (
        <div className="holdem-row">
          <button type="button" className="holdem-pill holdem-pill-quiet" onClick={onCancel}>
            Cancel
          </button>
        </div>
      )}
    </section>
  )
}

export { OpenTableForm }
