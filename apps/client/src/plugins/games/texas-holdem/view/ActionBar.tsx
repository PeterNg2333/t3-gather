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
      <button
        type="button"
        className="holdem-pill holdem-pill-red"
        disabled={busy}
        onClick={() => onAct({ kind: 'fold' })}
      >
        Fold
      </button>
      <button
        type="button"
        className="holdem-pill"
        disabled={busy}
        onClick={() => onAct({ kind: turn.canCheck ? 'check' : 'call' })}
      >
        {turn.canCheck ? 'Check' : `Call ${turn.callAmount}`}
      </button>
      {turn.canRaise && (
        <div className="holdem-raise">
          <label>
            <span className="holdem-sr">Raise to</span>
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
            className="holdem-pill holdem-pill-gold"
            disabled={busy}
            onClick={() => onAct({ kind: 'raise', to: amount })}
          >
            Raise to {amount}
          </button>
          <button
            type="button"
            className="holdem-pill holdem-pill-quiet"
            disabled={busy}
            onClick={() => onAct({ kind: 'allin' })}
          >
            All in ({turn.maxTo})
          </button>
        </div>
      )}
    </section>
  )
}

export { ActionBar }
