import { FarmSellQuantity } from './FarmSellQuantity.tsx'
import { FARM_ASSET_URLS } from '../assets.manifest.ts'
import { PRODUCT_IDS, WORKSHOP_RECIPES } from '../model/workshop.catalog.ts'
import type { ReadyProduction } from '../model/production.helper.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { useFarmLocale } from './locale.context.ts'

const FarmWorkshopStock = ({
  overlay,
  stock,
}: {
  overlay: FarmOverlayModel
  stock: ReadyProduction
}) => {
  const { t } = useFarmLocale()
  return (
    <>
      {PRODUCT_IDS.map((id) => {
        const held = stock.products[id] ?? 0
        return (
          <article key={id} className="farm-catalog-row">
            <img src={FARM_ASSET_URLS[`product-${id}`]} alt="" />
            <div>
              <strong>{t(id)}</strong>
              <span>{t('stockHeld', { n: held })}</span>
              <small>{t('sellPrice', { n: WORKSHOP_RECIPES[id].value })}</small>
              {overlay.own && (
                <FarmSellQuantity
                  key={held}
                  held={held}
                  busy={overlay.snapshot.busy}
                  unitPrice={WORKSHOP_RECIPES[id].value}
                  onSell={(quantity) =>
                    overlay.dispatch({ type: 'sell-product', productId: id, quantity })
                  }
                />
              )}
            </div>
          </article>
        )
      })}
    </>
  )
}
export { FarmWorkshopStock }
