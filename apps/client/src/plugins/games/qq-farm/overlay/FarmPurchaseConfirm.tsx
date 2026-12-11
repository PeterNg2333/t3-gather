import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react'
import type { CurrencyKind } from '../model/types.ts'
import {
  currencySymbol,
  marketPurchaseLimit,
  tradeIssue,
  validTradeQuantity,
  type MarketCurrencyOffer,
} from './market-offer.helper.ts'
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

const useConfirmFocus = (ref: RefObject<HTMLElement | null>) =>
  useEffect(() => {
    const opener = document.activeElement
    const dialog = ref.current?.parentElement?.closest<HTMLElement>('[role="dialog"]')
    ref.current?.querySelector<HTMLButtonElement>('[data-farm-confirm-cancel]')?.focus()
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
      else if (dialog?.isConnected)
        dialog.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true })
    }
  }, [ref])

const FarmTradeQuantity = ({
  editable,
  quantity,
  limit,
  onChange,
}: {
  editable: boolean
  quantity: number
  limit: number
  onChange(quantity: number): void
}) => {
  const { t } = useFarmLocale()
  if (!editable)
    return (
      <p>
        {t('marketQuantity')}: ×{quantity}
      </p>
    )
  return (
    <label className="farm-trade-quantity">
      {t('marketQuantity')}
      <input
        type="number"
        min={1}
        max={Math.max(1, limit)}
        step={1}
        value={quantity}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  )
}

const FarmTradeCurrencies = ({
  offers,
  selected,
  onSelect,
}: {
  offers: readonly MarketCurrencyOffer[]
  selected: CurrencyKind | undefined
  onSelect(currency: CurrencyKind): void
}) => {
  const { t } = useFarmLocale()
  if (offers.length < 2) return null
  return (
    <div className="farm-tabs" role="group" aria-label={t('marketCurrency')}>
      {offers.map((entry) => (
        <button
          key={entry.currency}
          type="button"
          aria-pressed={entry.currency === selected}
          onClick={() => onSelect(entry.currency)}
        >
          {currencySymbol(entry.currency)} {entry.unitPrice}
        </button>
      ))}
    </div>
  )
}

const FarmTradeSummary = ({
  offer,
  total,
  selling,
  issue,
}: {
  offer: MarketCurrencyOffer | undefined
  total: number
  selling: boolean
  issue: string
}) => {
  const { t } = useFarmLocale()
  const symbol = currencySymbol(offer?.currency)
  return (
    <>
      <p className="farm-trade-total" aria-live="polite">
        {t('marketTotal')}: {selling ? '+' : ''}
        {Number.isFinite(total) ? total.toLocaleString() : 0} {symbol}
      </p>
      {offer && (
        <p className="farm-muted">
          {t(selling ? 'marketBalance' : 'marketAfter')}:{' '}
          {(offer.balance + (selling ? total : -total)).toLocaleString()} {symbol}
        </p>
      )}
      {issue && (
        <p className="farm-hint" role="status">
          {issue}
        </p>
      )}
    </>
  )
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
  const { t } = useFarmLocale()
  const selling = kind === 'sell'
  const [quantity, setQuantity] = useState(selling ? Math.max(1, quantityLimit) : 1)
  const [currency, setCurrency] = useState<CurrencyKind>(offers[0]?.currency ?? 'coins')
  const ref = useRef<HTMLElement>(null)
  const titleId = useId()
  useConfirmFocus(ref)
  const offer = offers.find((entry) => entry.currency === currency) ?? offers[0]
  const amount = fixedQuantity ?? quantity
  const limit = selling ? quantityLimit : marketPurchaseLimit(offer, quantityLimit)
  const valid = validTradeQuantity(amount, limit)
  const total = amount * (offer?.unitPrice ?? 0)
  const issue = reason || (valid ? '' : t(tradeIssue(offer, limit)))
  const blocked = disabled || Boolean(issue) || !offer
  return (
    <section
      ref={ref}
      className="farm-purchase-confirm"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-farm-confirm
    >
      <h3 id={titleId}>{t(selling ? 'marketConfirmSell' : 'marketConfirmBuy')}</h3>
      <div className="farm-trade-preview">
        {imageUrl && <img src={imageUrl} alt="" />}
        <strong>{name}</strong>
      </div>
      {children}
      <FarmTradeQuantity
        editable={fixedQuantity === undefined && quantityLimit > 1}
        quantity={amount}
        limit={limit}
        onChange={setQuantity}
      />
      <FarmTradeCurrencies offers={offers} selected={offer?.currency} onSelect={setCurrency} />
      <FarmTradeSummary offer={offer} total={total} selling={selling} issue={issue} />
      <div className="farm-actions">
        <button
          type="button"
          className="farm-button secondary"
          data-farm-confirm-cancel
          onClick={onCancel}
        >
          {t('marketCancel')}
        </button>
        <button
          type="button"
          className="farm-button"
          disabled={blocked}
          onClick={() => {
            if (!blocked && offer) onConfirm(amount, offer.currency)
          }}
        >
          {t(selling ? 'sell' : 'buy')}
        </button>
      </div>
    </section>
  )
}

export { FarmPurchaseConfirm }
export type { FarmPurchaseConfirmProps }
