import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { CurrencyKind } from '../model/types.ts'
import {
  marketPurchaseLimit,
  validTradeQuantity,
  type MarketCurrencyOffer,
} from './market-offer.helper.ts'
import { marketText } from './market-text.helper.ts'
import { useFarmLocale } from './locale.context.ts'

interface FarmPurchaseConfirmProps {
  name: string
  imageUrl?: string
  offers: readonly MarketCurrencyOffer[]
  quantityLimit?: number
  fixedQuantity?: number
  kind?: 'buy' | 'sell'
  disabled?: boolean
  reason?: string
  children?: ReactNode
  onConfirm(quantity: number, currency: CurrencyKind): void
  onCancel(): void
}

const FarmPurchaseConfirm = ({
  name,
  imageUrl,
  offers,
  quantityLimit = 1,
  fixedQuantity,
  kind = 'buy',
  disabled = false,
  reason,
  children,
  onConfirm,
  onCancel,
}: FarmPurchaseConfirmProps) => {
  const { locale, t } = useFarmLocale()
  const [quantity, setQuantity] = useState(kind === 'sell' ? Math.max(1, quantityLimit) : 1)
  const [currency, setCurrency] = useState<CurrencyKind>(offers[0]?.currency ?? 'coins')
  const ref = useRef<HTMLElement>(null)
  const titleId = useId()
  const offer = offers.find((entry) => entry.currency === currency) ?? offers[0]
  const amount = fixedQuantity ?? quantity
  const limit = kind === 'sell' ? quantityLimit : marketPurchaseLimit(offer, quantityLimit)
  const valid = validTradeQuantity(amount, limit)
  const total = amount * (offer?.unitPrice ?? 0)
  const symbol = offer?.currency === 'vouchers' ? '🎟' : '🪙'
  useEffect(() => {
    const opener = document.activeElement
    const dialog = ref.current?.parentElement?.closest<HTMLElement>('[role="dialog"]')
    ref.current?.querySelector<HTMLButtonElement>('[data-farm-confirm-cancel]')?.focus()
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
      else if (dialog?.isConnected)
        dialog.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true })
    }
  }, [])
  return (
    <section
      ref={ref}
      className="farm-purchase-confirm"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-farm-confirm
    >
      <h3 id={titleId}>{marketText(locale, kind === 'buy' ? 'confirmBuy' : 'confirmSell')}</h3>
      <div className="farm-trade-preview">
        {imageUrl && <img src={imageUrl} alt="" />}
        <strong>{name}</strong>
      </div>
      {children}
      {fixedQuantity === undefined && quantityLimit > 1 ? (
        <label className="farm-trade-quantity">
          {marketText(locale, 'quantity')}
          <input
            type="number"
            min={1}
            max={Math.max(1, limit)}
            step={1}
            value={quantity}
            onChange={(event) => setQuantity(Number(event.target.value))}
          />
        </label>
      ) : (
        <p>
          {marketText(locale, 'quantity')}: ×{amount}
        </p>
      )}
      {offers.length > 1 && (
        <div className="farm-tabs" role="group" aria-label={marketText(locale, 'currency')}>
          {offers.map((entry) => (
            <button
              key={entry.currency}
              type="button"
              aria-pressed={entry.currency === offer?.currency}
              onClick={() => setCurrency(entry.currency)}
            >
              {entry.currency === 'coins' ? '🪙' : '🎟'} {entry.unitPrice}
            </button>
          ))}
        </div>
      )}
      <p className="farm-trade-total" aria-live="polite">
        {marketText(locale, 'total')}: {kind === 'sell' ? '+' : ''}
        {Number.isFinite(total) ? total.toLocaleString() : 0} {symbol}
      </p>
      {offer && (
        <p className="farm-muted">
          {marketText(locale, kind === 'buy' ? 'after' : 'balance')}:{' '}
          {(offer.balance + (kind === 'sell' ? total : -total)).toLocaleString()} {symbol}
        </p>
      )}
      {(reason || !valid) && (
        <p className="farm-hint" role="status">
          {reason ||
            (offer && offer.balance < offer.unitPrice
              ? t('notEnoughCoins')
              : marketText(locale, limit === 0 ? 'stockFull' : 'invalidQuantity'))}
        </p>
      )}
      <div className="farm-actions">
        <button
          type="button"
          className="farm-button secondary"
          data-farm-confirm-cancel
          onClick={onCancel}
        >
          {marketText(locale, 'cancel')}
        </button>
        <button
          type="button"
          className="farm-button"
          disabled={disabled || !!reason || !valid || !offer}
          onClick={() => {
            if (valid && offer && !disabled && !reason) onConfirm(amount, offer.currency)
          }}
        >
          {t(kind === 'buy' ? 'buy' : 'sell')}
        </button>
      </div>
    </section>
  )
}

export { FarmPurchaseConfirm }
export type { FarmPurchaseConfirmProps }
