import { useState } from 'react'
import { clampSellQuantity } from '../model/format.helper.ts'
import { useFarmLocale } from './locale.context.ts'

interface FarmSellQuantityProps {
  held: number
  unitPrice: number
  busy: boolean
  onSell(quantity: number): void
}
const FarmSellQuantity = ({ held, unitPrice, busy, onSell }: FarmSellQuantityProps) => {
  const { t } = useFarmLocale()
  const [draft, setDraft] = useState(String(held))
  const quantity = clampSellQuantity(draft, held)
  const step = (delta: number): void => {
    setDraft(String(Math.max(1, Math.min(held, (quantity || 1) + delta))))
  }
  return (
    <div className="farm-barn-sell">
      <div className="farm-qty">
        <button
          type="button"
          aria-label={t('sellLess')}
          disabled={busy || quantity <= 1}
          onClick={() => step(-1)}
        >
          −
        </button>
        <input
          type="number"
          inputMode="numeric"
          min={held > 0 ? 1 : 0}
          max={held}
          step={1}
          value={draft}
          aria-label={t('sellQuantity')}
          disabled={busy || held === 0}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => setDraft(String(Math.min(held, quantity || 1)))}
        />
        <button
          type="button"
          aria-label={t('sellMore')}
          disabled={busy || quantity >= held}
          onClick={() => step(1)}
        >
          +
        </button>
      </div>
      <button
        type="button"
        className="farm-button"
        disabled={busy || quantity === 0}
        onClick={() => onSell(quantity)}
      >
        {t('sell')} +{quantity * unitPrice} 🪙
      </button>
    </div>
  )
}
export { FarmSellQuantity }
