import { useState, type FormEvent } from 'react'
import { buyInRange } from '@/plugins/games/big-two/model/scoring.helper.ts'
import type { BigTwoOptions } from '@/plugins/games/big-two/model/table.dto.ts'

interface BuyInFormProps {
  pointValue: number
  options: BigTwoOptions
  coins: number | null | undefined
  busy: boolean
  label: string
  onSubmit(buyIn: number): void
  onCancel?(): void
}

const clampBuyIn = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Math.floor(Number.isFinite(value) ? value : min)))

const buyInHint = (coins: number | null | undefined, affordable: boolean, min: number) => {
  if (coins === undefined) return 'Checking your farm coins…'
  if (affordable) return `You have ${coins ?? 0} farm coins.`
  return `You need at least ${min} farm coins. You have ${coins ?? 0}.`
}

const BuyInForm = ({
  pointValue,
  options,
  coins,
  busy,
  label,
  onSubmit,
  onCancel,
}: BuyInFormProps) => {
  const range = buyInRange(pointValue, options)
  const cap = Math.min(range.max, coins ?? 0)
  const affordable = cap >= range.min
  const top = Math.max(range.min, cap)
  const [amount, setAmount] = useState(() => clampBuyIn(range.min, range.min, top))
  const value = clampBuyIn(amount, range.min, top)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (affordable) onSubmit(value)
  }
  return (
    <form className="big-two-buyin" onSubmit={submit}>
      <label>
        Buy-in ({range.min}–{range.max} coins)
        <input
          type="range"
          min={range.min}
          max={top}
          step={pointValue}
          value={value}
          disabled={!affordable || busy}
          onChange={(event) => setAmount(Number(event.target.value))}
        />
      </label>
      <output className="big-two-pot">{value} coins</output>
      <p className="big-two-hint">{buyInHint(coins, affordable, range.min)}</p>
      <div className="big-two-row">
        <button type="submit" disabled={!affordable || busy}>
          {label}
        </button>
        {onCancel && (
          <button type="button" className="big-two-quiet" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  )
}

export { BuyInForm }
