import { farmActivityText } from '../model/locale.helper.ts'
import { FarmModal } from './FarmModal.tsx'
import { FarmPondModal } from './FarmPondModal.tsx'
import { FarmDecorations } from './FarmDecorations.tsx'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { useFarmLocale } from './locale.context.ts'

const FarmProductionPanels = ({ overlay }: { overlay: FarmOverlayModel }) => {
  const { panel, close, snapshot, own } = overlay
  const { locale, t } = useFarmLocale()
  const summary = snapshot.entrySummary
  if (panel.name === 'pond') return <FarmPondModal overlay={overlay} />
  if (panel.name === 'decorations')
    return (
      <FarmModal title={t('decorations')} onClose={close}>
        <FarmDecorations overlay={overlay} />
      </FarmModal>
    )
  if (panel.name !== 'entry-summary' || !own || !summary) return null
  return (
    <FarmModal
      title={t('whileAway')}
      onClose={close}
      footer={
        <button type="button" className="farm-button full" onClick={close}>
          {t('startFarming')}
        </button>
      }
    >
      <p>{t('visitsSinceLeft', { n: summary.visitors })}</p>
      {summary.entries.length ? (
        <ul className="farm-entry-log">
          {summary.entries.map((entry) => (
            <li key={entry.id}>{farmActivityText(locale, entry.kind, entry.actorName)}</li>
          ))}
        </ul>
      ) : (
        <p className="farm-muted">{t('peacefulFarm')}</p>
      )}
      <p className="farm-muted">{t('recentActivityRetention')}</p>
    </FarmModal>
  )
}
export { FarmProductionPanels }
