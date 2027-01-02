import { useState, type FormEvent } from 'react'
import { formatCoins } from '@/plugins/games/big-two/model/coins.helper.ts'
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
  if (coins === undefined) return '查緊你嘅農場金幣…'
  if (affordable) return `你有 ${formatCoins(coins ?? 0)} 農場金幣。`
  return `最少要 ${formatCoins(min)} 農場金幣，你得 ${formatCoins(coins ?? 0)}。`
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
        買入（{formatCoins(range.min)}–{formatCoins(range.max)} 金幣）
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
      <output className="big-two-pot">{formatCoins(value)} 金幣</output>
      <p className="big-two-hint">{buyInHint(coins, affordable, range.min)}</p>
      <div className="big-two-row">
        <button
          type="submit"
          className="big-two-pill big-two-pill-play"
          disabled={!affordable || busy}
        >
          {label}
        </button>
        {onCancel && (
          <button type="button" className="big-two-pill big-two-pill-quiet" onClick={onCancel}>
            取消
          </button>
        )}
      </div>
    </form>
  )
}

export { BuyInForm }
