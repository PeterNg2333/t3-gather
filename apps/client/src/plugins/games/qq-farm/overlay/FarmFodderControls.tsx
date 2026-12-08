import { PASTURE_LIMITS } from '../model/pasture.catalog.ts'
import type { ReadyProduction } from '../model/production.helper.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { useFarmLocale } from './locale.context.ts'

const FarmFodderControls = ({
  overlay,
  stock,
}: {
  overlay: FarmOverlayModel
  stock: ReadyProduction
}) => {
  const { t } = useFarmLocale()
  const actor = overlay.myFarm
  const held = actor?.barn.fodder ?? 0
  const quantity = Math.max(0, Math.min(50, held, PASTURE_LIMITS.fodder - stock.fodder))
  const busy = overlay.snapshot.busy || !actor || !overlay.viewedFarm
  return (
    <>
      <p>{t('fodderMeter', { n: stock.fodder })}</p>
      <progress
        className="farm-progress"
        max={1000}
        value={stock.fodder}
        aria-label={t('addFodder')}
      />
      <p>{t('farmFodderHeld', { n: held })}</p>
      {overlay.own ? (
        <>
          <button
            className="farm-production-button"
            type="button"
            disabled={busy || quantity === 0}
            onClick={() => overlay.dispatch({ type: 'add-fodder', source: 'barn', quantity })}
          >
            {t('transferFodder', { n: quantity })}
          </button>
          {PASTURE_LIMITS.fodderPacks.map((amount) => (
            <button
              key={amount}
              className="farm-production-button secondary"
              type="button"
              disabled={
                busy ||
                stock.fodder + amount > 1000 ||
                (actor?.coins ?? 0) < amount * PASTURE_LIMITS.fodderPrice
              }
              onClick={() =>
                overlay.dispatch({ type: 'add-fodder', quantity: amount, source: 'coins' })
              }
            >
              {t('buyFodder', { n: amount, coins: amount * PASTURE_LIMITS.fodderPrice })}
            </button>
          ))}
        </>
      ) : (
        <>
          <button
            className="farm-production-button"
            type="button"
            disabled={busy || stock.fodder > 990 || held < 10}
            onClick={() =>
              overlay.dispatch({
                type: 'help-fodder',
                ownerId: overlay.snapshot.ownerId,
                source: 'barn',
              })
            }
          >
            {t('helpFodderBarn')}
          </button>
          <button
            className="farm-production-button secondary"
            type="button"
            disabled={busy || stock.fodder > 990 || (actor?.coins ?? 0) < 50}
            onClick={() =>
              overlay.dispatch({
                type: 'help-fodder',
                ownerId: overlay.snapshot.ownerId,
                source: 'coins',
              })
            }
          >
            {t('helpFodderCoins')}
          </button>
        </>
      )}
      <small>{t('fodderBridge')}</small>
    </>
  )
}
export { FarmFodderControls }
