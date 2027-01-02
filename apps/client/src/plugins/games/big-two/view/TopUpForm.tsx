import { useState, type FormEvent } from 'react'
import { formatCoins } from '@/plugins/games/big-two/model/coins.helper.ts'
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
        加錢金額（1–{formatCoins(Math.max(1, cap))} 金幣）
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
      <output className="big-two-pot">{formatCoins(value)} 金幣</output>
      <p className="big-two-hint">
        枱面錢 {formatCoins(seat.stack)} / {formatCoins(range.max)} 金幣。你有{' '}
        {formatCoins(coins ?? 0)} 農場金幣。
      </p>
      {!allowed && (
        <p className="big-two-error" role="alert">
          {room < 1 ? '你嘅枱面錢已經到上限。' : '你冇農場金幣可以加。'}
        </p>
      )}
      <div className="big-two-row">
        <button
          type="submit"
          className="big-two-pill big-two-pill-play"
          disabled={!allowed || busy}
        >
          加錢
        </button>
        <button type="button" className="big-two-pill big-two-pill-quiet" onClick={onCancel}>
          取消
        </button>
      </div>
    </form>
  )
}

export { TopUpForm }
