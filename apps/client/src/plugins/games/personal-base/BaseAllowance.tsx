import { useEffect, useState } from 'react'
import type { BaseState } from './base.dto.ts'
import { baseAllowance } from './base.reducer.ts'
import { startVisibleInterval } from '@/shared/helpers/visible-interval.helper.ts'

const BaseAllowance = ({
  base,
  busy,
  now,
  onClaim,
}: {
  base: BaseState
  busy: boolean
  now(): number
  onClaim(): void
}) => {
  const [clock, setClock] = useState(() => now())
  useEffect(() => startVisibleInterval(() => setClock(now()), 30_000), [now])
  const allowance = baseAllowance(base)
  const ready = clock >= allowance.readyAt
  return (
    <section className="base-allowance" aria-label="Daily decorating allowance">
      <div>
        <strong>Daily decorating coins</strong>
        <p>100 coins every 24 hours, up to a balance of 1,000. Missed days do not stack.</p>
        <p role="status">
          {!allowance.coins
            ? 'Spend some decorating coins to make room for your next allowance.'
            : ready
              ? 'Ready to claim'
              : `Next claim: ${new Intl.DateTimeFormat('en', {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                }).format(allowance.readyAt)}`}
        </p>
      </div>
      <button
        type="button"
        aria-label="Claim daily decorating coins"
        disabled={busy || !ready || !allowance.coins}
        onClick={onClaim}
      >
        Claim {allowance.coins || 100} 🪙
      </button>
    </section>
  )
}

export { BaseAllowance }
