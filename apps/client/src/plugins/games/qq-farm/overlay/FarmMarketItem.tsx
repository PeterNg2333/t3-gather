import { useId, type ReactNode } from 'react'

const FarmMarketItem = ({
  name,
  imageUrl,
  price,
  details,
  disabled,
  reason,
  owned,
  onSelect,
  children,
  species,
}: {
  name: string
  imageUrl: string
  price: ReactNode
  details: ReactNode
  disabled?: boolean
  reason?: string
  owned?: number
  onSelect(): void
  children?: ReactNode
  species?: string
}) => {
  const detailsId = useId()
  return (
    <article className="farm-market-item" data-species={species}>
      <button
        type="button"
        className="farm-market-select"
        aria-label={name}
        aria-describedby={detailsId}
        aria-disabled={disabled || undefined}
        onClick={() => {
          if (!disabled) onSelect()
        }}
      >
        <img src={imageUrl} alt="" />
        <strong>{name}</strong>
        {owned !== undefined && <span className="farm-market-owned">×{owned}</span>}
        <b>{price}</b>
      </button>
      <div className="farm-market-details" id={detailsId} role="tooltip">
        {details}
        {reason && <p className="farm-hint">{reason}</p>}
      </div>
      {children}
    </article>
  )
}

export { FarmMarketItem }
