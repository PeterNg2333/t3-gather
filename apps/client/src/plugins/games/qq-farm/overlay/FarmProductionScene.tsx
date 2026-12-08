import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { FarmPastureView } from './FarmPastureView.tsx'
import { FarmWorkshopView } from './FarmWorkshopView.tsx'
import { useFarmLocale } from './locale.context.ts'

const FarmProductionScene = ({ overlay }: { overlay: FarmOverlayModel }) => {
  const { t } = useFarmLocale()
  const pasture = overlay.panel.name === 'pasture'
  return (
    <section
      className="farm-production-scene"
      data-scene={pasture ? 'pasture' : 'workshop'}
      aria-label={t(pasture ? 'pasture' : 'workshop')}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        event.stopPropagation()
        overlay.close()
      }}
    >
      {!overlay.own && <p className="sr-only">{t('visitorActionsHint')}</p>}
      {pasture ? <FarmPastureView overlay={overlay} /> : <FarmWorkshopView overlay={overlay} />}
    </section>
  )
}
export { FarmProductionScene }
