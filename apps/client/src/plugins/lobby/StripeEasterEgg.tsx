import { X } from 'lucide-react'
import { STRIPE_EASTER_EGG } from './easter-egg.catalog.ts'

const BADGE_CLASS =
  'pointer-events-auto absolute top-[calc(clamp(39px,7.2cqw,52px)+4px)] right-2 flex w-25 items-center overflow-hidden rounded-xl border border-[#a99aff] bg-[#635bff] text-sm text-white shadow-lg @[560px]:w-44'

const StripeEasterEgg = ({ disable, inArena }: { disable: () => void; inArena: boolean }) => (
  <section
    aria-label="Stripe integration easter egg"
    className={BADGE_CLASS + (inArena ? ' @max-[620px]:hidden' : '')}
  >
    <a
      href={STRIPE_EASTER_EGG.url}
      target="_blank"
      rel="noopener noreferrer"
      className="flex min-h-8 min-w-0 flex-1 items-center gap-1.5 px-2 hover:bg-white/15 focus-visible:-outline-offset-2 @[360px]:min-h-10"
    >
      <span aria-hidden className="text-base font-black italic tracking-tight">
        stripe
      </span>
      <span className="sr-only @min-[560px]:not-sr-only">Upgrade</span>
    </a>
    <button
      type="button"
      aria-label="Turn off Stripe easter egg"
      title="Turn off Stripe easter egg"
      onClick={disable}
      className="grid min-h-8 min-w-10 shrink-0 place-items-center border-l border-white/20 hover:bg-white/15 focus-visible:-outline-offset-2 @[360px]:min-h-10"
    >
      <X size={16} aria-hidden />
    </button>
  </section>
)

export { StripeEasterEgg }
