import { FARM_ASSET_URLS } from '../assets.manifest.ts'
import {
  DECORATION_CATALOG,
  DECORATION_IDS,
  decorationXpBonus,
} from '../model/decorations.catalog.ts'
import { projectProduction } from '../model/production-view.helper.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { useFarmLocale } from './locale.context.ts'

const FarmDecorations = ({ overlay }: { overlay: FarmOverlayModel }) => {
  const { t } = useFarmLocale()
  const farm = overlay.viewedFarm
  const stock = projectProduction(farm, overlay.now)
  return (
    <>
      <p>{t('harvestXpBonus', { n: Math.round(decorationXpBonus(stock.decorations) * 100) })}</p>
      <div className="farm-item-grid">
        {DECORATION_IDS.map((id) => {
          const spec = DECORATION_CATALOG[id]
          const owned = stock.decorations.includes(id)
          return (
            <article className="farm-item" key={id} data-decoration={id}>
              <img src={FARM_ASSET_URLS[`decoration-${id}`]} alt="" />
              <strong>{t(id)}</strong>
              <small>{t('levelCost', { level: spec.level, n: spec.cost })}</small>
              <small>{t('decorationBonus', { n: Math.round(spec.harvestXpBonus * 100) })}</small>
              {overlay.own && (
                <button
                  type="button"
                  className="farm-button"
                  disabled={
                    overlay.snapshot.busy ||
                    !farm ||
                    owned ||
                    farm.level < spec.level ||
                    farm.coins < spec.cost
                  }
                  onClick={() => overlay.dispatch({ type: 'buy-decoration', decorationId: id })}
                >
                  {t(owned ? 'placed' : 'addGarden')}
                </button>
              )}
            </article>
          )
        })}
      </div>
    </>
  )
}
export { FarmDecorations }
