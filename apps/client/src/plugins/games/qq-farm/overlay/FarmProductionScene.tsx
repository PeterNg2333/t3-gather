import { useEffect, useRef } from 'react'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { FarmPastureView } from './FarmPastureView.tsx'
import { FarmWorkshopView } from './FarmWorkshopView.tsx'
import { useFarmLocale } from './locale.context.ts'
import './farm-production.css'

const FarmProductionScene = ({ overlay }: { overlay: FarmOverlayModel }) => {
  const { panel, own, close, open } = overlay
  const { t } = useFarmLocale()
  const pasture = panel.name === 'pasture'
  const back = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    back.current?.focus()
  }, [pasture])
  return (
    <section
      className="farm-production-scene"
      data-scene={pasture ? 'pasture' : 'workshop'}
      aria-label={t(pasture ? 'pasture' : 'workshop')}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        event.stopPropagation()
        close()
      }}
    >
      <header className="farm-production-heading">
        <button
          ref={back}
          type="button"
          className="farm-production-back"
          onClick={close}
          aria-label={t('backToFarm')}
        >
          ← {t('backToFarm')}
        </button>
        <nav aria-label={t('productionAreas')}>
          <button
            type="button"
            aria-label={t('pasture')}
            aria-pressed={pasture}
            onClick={() => open('pasture')}
          >
            {t('pasture')}
          </button>
          <button
            type="button"
            aria-label={t('workshop')}
            aria-pressed={!pasture}
            onClick={() => open('workshop')}
          >
            {t('workshop')}
          </button>
        </nav>
      </header>
      {!own && <p className="farm-production-visitor">{t('visitingReadOnly')}</p>}
      {pasture ? <FarmPastureView overlay={overlay} /> : <FarmWorkshopView overlay={overlay} />}
    </section>
  )
}

export { FarmProductionScene }
