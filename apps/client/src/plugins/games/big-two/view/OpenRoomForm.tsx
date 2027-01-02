import { useState } from 'react'
import { formatCoins } from '@/plugins/games/big-two/model/coins.helper.ts'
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
    <section className="big-two-panel big-two-open" aria-label="Open a room">
      <h4>開枱</h4>
      <label>
        枱名
        <input value={name} maxLength={40} onChange={(event) => setName(event.target.value)} />
      </label>
      <fieldset className="big-two-points">
        <legend>底分（每分幾多金幣）</legend>
        <div className="big-two-row">
          {POINT_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              className="big-two-pill big-two-pill-quiet big-two-pill-mid"
              aria-pressed={pointValue === preset}
              onClick={() => setPointValue(preset)}
            >
              {formatCoins(preset)}
            </button>
          ))}
        </div>
        <label>
          每分金幣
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
            開咗枱之後唔可以改底分。買入：{formatCoins(range.min)}–{formatCoins(range.max)} 金幣。
          </p>
        )}
        {!valid && (
          <p className="big-two-error" role="alert">
            請輸入 {formatCoins(POINT_LIMITS.min)} 至 {formatCoins(POINT_LIMITS.max)} 嘅整數。
          </p>
        )}
      </fieldset>
      {valid ? (
        <BuyInForm
          key={pointValue}
          pointValue={pointValue}
          options={DEFAULT_OPTIONS}
          coins={coins}
          busy={busy}
          label="開枱坐低"
          onSubmit={(buyIn) => onOpen({ name, pointValue, buyIn })}
          onCancel={onCancel}
        />
      ) : (
        <div className="big-two-row">
          <button type="button" className="big-two-pill big-two-pill-quiet" onClick={onCancel}>
            取消
          </button>
        </div>
      )}
    </section>
  )
}

export { OpenRoomForm }
