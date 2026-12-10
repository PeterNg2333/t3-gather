import { useState, type FormEvent } from 'react'
import type { Blinds } from '@/plugins/games/texas-holdem/model/table.dto.ts'
import { buyInRange } from '@/plugins/games/texas-holdem/model/table.reducer.ts'

interface BuyInProps {
  blinds: Blinds
  coins: number | null | undefined
  busy: boolean
  label: string
  onSubmit(buyIn: number): void
  onCancel?(): void
}

const clampBuyIn = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Math.floor(Number.isFinite(value) ? value : min)))

const BuyInForm = ({ blinds, coins, busy, label, onSubmit, onCancel }: BuyInProps) => {
  const range = buyInRange(blinds)
  const cap = Math.min(range.max, coins ?? 0)
  const [amount, setAmount] = useState(() =>
    clampBuyIn(range.min * 2, range.min, Math.max(range.min, cap)),
  )
  const affordable = cap >= range.min
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (affordable) onSubmit(clampBuyIn(amount, range.min, cap))
  }
  return (
    <form className="holdem-buyin" onSubmit={submit}>
      <label>
        Buy-in ({range.min}–{range.max} coins)
        <input
          type="number"
          min={range.min}
          max={cap}
          step={blinds.big}
          value={amount}
          disabled={!affordable || busy}
          onChange={(event) => setAmount(Number(event.target.value))}
        />
      </label>
      <p className="holdem-hint">
        {coins === undefined
          ? 'Checking your farm coins…'
          : affordable
            ? `You have ${coins ?? 0} farm coins.`
            : `You need at least ${range.min} farm coins. You have ${coins ?? 0}.`}
      </p>
      <div className="holdem-row">
        <button type="submit" disabled={!affordable || busy}>
          {label}
        </button>
        {onCancel && (
          <button type="button" className="holdem-quiet" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  )
}

export { BuyInForm }
