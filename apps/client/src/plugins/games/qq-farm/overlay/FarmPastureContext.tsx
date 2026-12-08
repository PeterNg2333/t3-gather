import { FARM_ASSET_URLS } from '../assets.manifest.ts'
import {
  ANIMAL_CATALOG,
  BYPRODUCT_IDS,
  CAT_SPEC,
  ENCLOSURE_UPGRADES,
} from '../model/pasture.catalog.ts'
import { byproductCount, type ReadyProduction } from '../model/production.helper.ts'
import {
  animalStatus,
  canStealPasture,
  projectProduction,
} from '../model/production-view.helper.ts'
import { farmCountdown } from '../model/locale.helper.ts'
import type { Enclosure, PastureAnimalSlot } from '../model/types.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { FarmPastureShopModal } from './FarmPastureShopModal.tsx'
import { FarmFodderControls } from './FarmFodderControls.tsx'
import { useFarmLocale } from './locale.context.ts'

const animalHarvestXp = (xp: number, cat: boolean): number => Math.round(xp * (cat ? 1.1 : 1))

const FarmAnimalCare = ({
  overlay,
  stock,
  animal,
}: {
  overlay: FarmOverlayModel
  stock: ReadyProduction
  animal: PastureAnimalSlot
}) => {
  const { locale, t } = useFarmLocale()
  const spec = ANIMAL_CATALOG[animal.species]
  const status = animalStatus(animal, stock, overlay.now)
  const quantity = animal.readyBatches * spec.batchQty - (animal.stolenCount ?? 0)
  const full = byproductCount(stock, spec.byproductId) + quantity > 999
  const wholeHarvestXp = animalHarvestXp(spec.wholeHarvestXp, stock.cat)
  return (
    <article className="farm-production-card">
      <p role="status">{status.paused ? t('animalPaused') : t(status.stage)}</p>
      <p>{t('animalCycles', { done: animal.cyclesDone, total: spec.maxCycles })}</p>
      {status.remaining > 0 && !status.paused && (
        <p>
          {t(status.stage === 'producing' ? 'pastureNext' : 'animalGrowing', {
            time: farmCountdown(locale, status.remaining),
          })}
        </p>
      )}
      {animal.readyBatches > 0 && (
        <p>
          {t('pastureReady', { n: quantity })} · {t(spec.byproductId)}
        </p>
      )}
      {overlay.own ? (
        status.stage === 'harvestable' ? (
          <>
            <p>
              {t('wholeHarvestValue', {
                coins: spec.wholeHarvestCoins,
                xp: wholeHarvestXp,
              })}
            </p>
            <button
              className="farm-production-button"
              type="button"
              disabled={overlay.snapshot.busy}
              onClick={() => overlay.dispatch({ type: 'harvest-animal', animalId: animal.id })}
            >
              {t('harvestAnimal')}
            </button>
          </>
        ) : (
          <>
            <button
              className="farm-production-button"
              type="button"
              disabled={overlay.snapshot.busy || animal.readyBatches === 0 || full}
              onClick={() => overlay.dispatch({ type: 'collect-pasture', animalId: animal.id })}
            >
              {t('collectPasture')}
            </button>
            {full && <small>{t('inventoryFull')}</small>}
          </>
        )
      ) : (
        <>
          <button
            className="farm-production-button"
            type="button"
            disabled={
              overlay.snapshot.busy ||
              !overlay.myFarm ||
              !canStealPasture(animal) ||
              byproductCount(projectProduction(overlay.myFarm, overlay.now), spec.byproductId) >=
                999
            }
            onClick={() =>
              overlay.dispatch({
                type: 'steal-pasture',
                ownerId: overlay.snapshot.ownerId,
                animalId: animal.id,
              })
            }
          >
            {t('steal')}
          </button>
          {!canStealPasture(animal) && <small>{t('reserved')}</small>}
        </>
      )}
    </article>
  )
}
const FarmCatCare = ({ overlay, stock }: { overlay: FarmOverlayModel; stock: ReadyProduction }) => {
  const { locale, t } = useFarmLocale()
  const readyAt = stock.catPettedAt + CAT_SPEC.petCooldownMs
  const ready = !stock.catPettedAt || overlay.now >= readyAt
  return (
    <>
      <p>{t('catPerks')}</p>
      {stock.cat && (
        <p role="status">
          {ready
            ? t('catAffection')
            : t('nextPet', { time: farmCountdown(locale, readyAt - overlay.now) })}
        </p>
      )}
      {overlay.own && (
        <button
          className="farm-production-button"
          type="button"
          disabled={
            overlay.snapshot.busy ||
            !overlay.viewedFarm ||
            (stock.cat
              ? !ready
              : overlay.viewedFarm.level < CAT_SPEC.level ||
                overlay.viewedFarm.coins < CAT_SPEC.cost)
          }
          onClick={() =>
            overlay.dispatch(
              stock.cat ? { type: 'pet-cat' } : { type: 'adopt-animal', animal: 'cat' },
            )
          }
        >
          {stock.cat ? t('petCat') : t('coinAction', { action: t('adoptCat'), n: CAT_SPEC.cost })}
        </button>
      )}
    </>
  )
}
const FarmEnclosureCare = ({
  overlay,
  stock,
  enclosure,
}: {
  overlay: FarmOverlayModel
  stock: ReadyProduction
  enclosure: Enclosure
}) => {
  const { t } = useFarmLocale()
  const current = enclosure === 'nest' ? stock.nestLevel : stock.penLevel
  const upgrade = ENCLOSURE_UPGRADES[enclosure][current]
  return (
    <>
      {upgrade ? (
        <>
          <p>{t('levelCost', { level: upgrade.level, n: upgrade.cost })}</p>
          {overlay.own && (
            <button
              type="button"
              className="farm-production-button"
              disabled={
                overlay.snapshot.busy ||
                !overlay.viewedFarm ||
                overlay.viewedFarm.level < upgrade.level ||
                overlay.viewedFarm.coins < upgrade.cost
              }
              onClick={() => overlay.dispatch({ type: 'upgrade-enclosure', enclosure })}
            >
              {t('upgradeEnclosure', { name: t(enclosure) })}
            </button>
          )}
        </>
      ) : (
        <p>{t('maximumTier')}</p>
      )}
      <FarmPastureShopModal overlay={overlay} stock={stock} initialTab={enclosure} />
    </>
  )
}
const FarmPastureStock = ({
  overlay,
  stock,
}: {
  overlay: FarmOverlayModel
  stock: ReadyProduction
}) => {
  const { t } = useFarmLocale()
  return (
    <>
      <p>{t('poopWorkshopHint')}</p>
      {([...BYPRODUCT_IDS, 'poop'] as const).map((id) => {
        const held = id === 'poop' ? stock.poop : byproductCount(stock, id)
        const asset = id === 'poop' ? 'icon-poop' : (`byproduct-${id}` as const)
        return (
          <article className="farm-catalog-row" key={id}>
            <img src={FARM_ASSET_URLS[asset]} alt="" />
            <div>
              <strong>{t(id)}</strong>
              <span>{t('stockHeld', { n: held })}</span>
              {overlay.own && (
                <button
                  type="button"
                  className="farm-production-button secondary"
                  disabled={overlay.snapshot.busy || held === 0}
                  onClick={() => overlay.dispatch({ type: 'sell-byproduct', byproductId: id })}
                >
                  {t('sell')}
                </button>
              )}
            </div>
          </article>
        )
      })}
    </>
  )
}
export { FarmAnimalCare, FarmCatCare, FarmEnclosureCare, FarmPastureStock, FarmFodderControls }
