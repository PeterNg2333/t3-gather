import { useState } from 'react'
import type { BetAction } from '@/plugins/games/texas-holdem/model/betting.helper.ts'
import type { MyTurn } from './table-view.helper.ts'

interface ActionBarProps {
  turn: MyTurn
  busy: boolean
  seconds: number | null
  onAct(action: BetAction): void
}

const ActionBar = ({ turn, busy, seconds, onAct }: ActionBarProps) => {
  const [raiseTo, setRaiseTo] = useState(turn.minTo)
  const amount = Math.min(turn.maxTo, Math.max(turn.minTo, Math.floor(raiseTo) || turn.minTo))
  return (
    <section className="holdem-actions" aria-label="Your turn">
      <p className="holdem-turn" role="status">
        Your turn{seconds !== null ? ` · ${seconds}s` : ''}
      </p>
      <div className="holdem-row">
        <button type="button" disabled={busy} onClick={() => onAct({ kind: 'fold' })}>
          Fold
        </button>
        {turn.canCheck ? (
          <button type="button" disabled={busy} onClick={() => onAct({ kind: 'check' })}>
            Check
          </button>
        ) : (
          <button type="button" disabled={busy} onClick={() => onAct({ kind: 'call' })}>
            Call {turn.callAmount}
          </button>
        )}
      </div>
      {turn.canRaise && (
        <div className="holdem-row">
          <label className="holdem-raise">
            Raise to
            <input
              type="number"
              min={turn.minTo}
              max={turn.maxTo}
              value={raiseTo}
              disabled={busy}
              onChange={(event) => setRaiseTo(Number(event.target.value))}
            />
          </label>
          <button
            type="button"
            disabled={busy}
            onClick={() => onAct({ kind: 'raise', to: amount })}
          >
            Raise to {amount}
          </button>
          <button type="button" disabled={busy} onClick={() => onAct({ kind: 'allin' })}>
            All in ({turn.maxTo})
          </button>
        </div>
      )}
    </section>
  )
}

export { ActionBar }
