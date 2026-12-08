import {
  DECORATIONS,
  FISH,
  PRODUCTION_LIMITS,
  productionOf,
} from '@/plugins/games/qq-farm/model/production.catalog.ts'
import {
  farmActivityText,
  farmCountdown,
  farmItemName,
} from '@/plugins/games/qq-farm/model/locale.helper.ts'
import type { DecorationId, FishId } from '@/plugins/games/qq-farm/model/types.ts'
import { FarmModal } from './FarmModal.tsx'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { useFarmLocale } from './locale.context.ts'

const FarmPond = ({ overlay }: { overlay: FarmOverlayModel }) => {
  const { viewedFarm, own, now, snapshot, dispatch } = overlay
  const { locale, t } = useFarmLocale()
  const stock = productionOf(viewedFarm)
  return (
    <>
      <p>{t('pondIntro')}</p>
      {own && (
        <button
          type="button"
          className="farm-button full"
          disabled={
            snapshot.busy ||
            stock.nextFishingAt > now ||
            (viewedFarm?.coins ?? 0) < PRODUCTION_LIMITS.baitCost
          }
          onClick={() => dispatch({ type: 'fish' })}
        >
          {stock.nextFishingAt > now
            ? t('pondResting', { time: farmCountdown(locale, stock.nextFishingAt - now) })
            : t('fishForCoins', { n: PRODUCTION_LIMITS.baitCost })}
        </button>
      )}
      <p className="farm-muted">{t('pondHint')}</p>
      {(Object.keys(FISH) as FishId[]).map((id) => (
        <div className="farm-row" key={id}>
          <span className="farm-product-icon" aria-hidden>
            {FISH[id].icon}
          </span>
          <div className="farm-row-main">
            <strong>
              {stock.fishBook & { carp: 1, trout: 2, koi: 4 }[id] ? '✓ ' : ''}
              {farmItemName(locale, id)} · {stock.fish[id]}
            </strong>
            <small>{t('levelPriceEach', { level: FISH[id].level, n: FISH[id].price })}</small>
          </div>
          {own && (
            <button
              type="button"
              className="farm-button secondary"
              disabled={snapshot.busy || stock.fish[id] === 0}
              onClick={() => dispatch({ type: 'sell-fish', fishId: id })}
            >
              {t('sell')}
            </button>
          )}
        </div>
      ))}
    </>
  )
}

const FarmDecorations = ({ overlay }: { overlay: FarmOverlayModel }) => {
  const { viewedFarm, own, snapshot, dispatch } = overlay
  const { locale, t } = useFarmLocale()
  const stock = productionOf(viewedFarm)
  return (
    <div className="farm-item-grid">
      {(Object.keys(DECORATIONS) as DecorationId[]).map((id) => (
        <div className="farm-item" key={id}>
          <span className="farm-product-icon" aria-hidden>
            {DECORATIONS[id].icon}
          </span>
          <strong>{farmItemName(locale, id)}</strong>
          <small>{t('levelCost', { level: DECORATIONS[id].level, n: DECORATIONS[id].cost })}</small>
          {own && (
            <button
              type="button"
              className="farm-button"
              disabled={
                snapshot.busy ||
                stock.decorations.includes(id) ||
                (viewedFarm?.level ?? 1) < DECORATIONS[id].level ||
                (viewedFarm?.coins ?? 0) < DECORATIONS[id].cost
              }
              onClick={() => dispatch({ type: 'buy-decoration', decorationId: id })}
            >
              {t(stock.decorations.includes(id) ? 'placed' : 'addGarden')}
            </button>
          )}
        </div>
      ))}
    </div>
  )
}

const FarmProductionPanels = ({ overlay }: { overlay: FarmOverlayModel }) => {
  const { panel, close, snapshot, own } = overlay
  const { locale, t } = useFarmLocale()
  const summary = snapshot.entrySummary
  if (panel.name === 'entry-summary' && own && summary)
    return (
      <FarmModal title={t('whileAway')} onClose={close}>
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
        <button type="button" className="farm-button full" onClick={close}>
          {t('startFarming')}
        </button>
      </FarmModal>
    )
  const panels = {
    pond: { title: t('fishingPond'), View: FarmPond },
    decorations: { title: t('decorations'), View: FarmDecorations },
  }
  if (!panel.name || !(panel.name in panels)) return null
  const { title, View } = panels[panel.name as keyof typeof panels]
  return (
    <FarmModal title={title} onClose={close}>
      <View overlay={overlay} />
    </FarmModal>
  )
}
export { FarmProductionPanels }
