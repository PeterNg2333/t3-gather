import { useState, type FormEvent } from 'react'
import { buyInRange } from '@/plugins/games/big-two/model/scoring.helper.ts'
import type { Seat, TableState } from '@/plugins/games/big-two/model/table.dto.ts'

interface TopUpFormProps {
  table: TableState
  seat: Seat
  coins: number | null | undefined
  busy: boolean
  onSubmit(amount: number): void
  onCancel(): void
}

const clampAmount = (value: number, max: number) =>
  Math.min(max, Math.max(1, Math.floor(Number.isFinite(value) ? value : 1)))

const TopUpForm = ({ table, seat, coins, busy, onSubmit, onCancel }: TopUpFormProps) => {
  const range = buyInRange(table.pointValue, table.options)
  const room = Math.max(0, range.max - seat.stack)
  const cap = Math.min(room, coins ?? 0)
  const allowed = cap >= 1
  const [amount, setAmount] = useState(() =>
    clampAmount(Math.min(cap, range.min), Math.max(1, cap)),
  )
  const value = clampAmount(amount, Math.max(1, cap))
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (allowed) onSubmit(value)
  }
  return (
    <form className="big-two-buyin" onSubmit={submit}>
      <label>
        Top-up amount (1–{Math.max(1, cap)} coins)
        <input
          type="range"
          min={1}
          max={Math.max(1, cap)}
          step={1}
          value={value}
          disabled={!allowed || busy}
          onChange={(event) => setAmount(Number(event.target.value))}
        />
      </label>
      <output className="big-two-pot">{value} coins</output>
      <p className="big-two-hint">
        Table stack {seat.stack} of {range.max} coins. You have {coins ?? 0} farm coins.
      </p>
      {!allowed && (
        <p className="big-two-error" role="alert">
          {room < 1
            ? 'Your table stack is already at the maximum.'
            : 'You have no farm coins to add.'}
        </p>
      )}
      <div className="big-two-row">
        <button type="submit" disabled={!allowed || busy}>
          Top up
        </button>
        <button type="button" className="big-two-quiet" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  )
}

export { TopUpForm }
