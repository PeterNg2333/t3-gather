import { FarmSellQuantity } from './FarmSellQuantity.tsx'
import { FARM_ASSET_URLS } from '../assets.manifest.ts'
import { MUTATION_LIMITS } from '../model/mutation.catalog.ts'
import {
  canBlessAnimal,
  countSeatMask,
  dailyBlessUsed,
  formatWeightKg,
  giantBlessChancePercent,
  readMutationState,
} from '../model/mutation.helper.ts'
import {
  ANIMAL_CATALOG,
  BYPRODUCT_IDS,
  byproductPrice,
  CAT_SPEC,
} from '../model/pasture.catalog.ts'
import { nextEnclosureUpgrade } from '../model/pasture.helper.ts'
import {
  byproductCount,
  pastureYield,
  pastureYieldFits,
  type ReadyProduction,
} from '../model/production.helper.ts'
import {
  animalStatus,
  canStealPasture,
  projectProduction,
} from '../model/production-view.helper.ts'
import { farmCountdown, type FarmTextKey } from '../model/locale.helper.ts'
import { getProgress } from '../model/progression.helper.ts'
import type { Enclosure, FarmAction, PastureAnimalSlot } from '../model/types.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { FarmFodderControls } from './FarmFodderControls.tsx'
import { useFarmLocale } from './locale.context.ts'

interface AnimalCareProps {
  overlay: FarmOverlayModel
  stock: ReadyProduction
  animal: PastureAnimalSlot
  onAction?(action: FarmAction): void
}
const FarmAnimalCare = ({ overlay, stock, animal, onAction }: AnimalCareProps) => {
  const { locale, t } = useFarmLocale()
  const spec = ANIMAL_CATALOG[animal.species]
  const status = animalStatus(animal, stock, overlay.now)
  const quantity = pastureYield(animal)
  const blessings = countSeatMask(animal.blessedBySeats ?? 0)
  return (
    <article className="farm-production-card">
      <p role="status">{status.paused ? t('animalPaused') : t(status.stage)}</p>
      {animal.giant && animal.weightTenths ? (
        <p className="farm-giant-summary">
          🌟 {t('giantBadge', { weight: formatWeightKg(animal.weightTenths) })} · {t('giantStatus')}
        </p>
      ) : (
        <p className="farm-muted">
          {t('giantBlessings', {
            n: blessings,
            chance: giantBlessChancePercent(blessings),
          })}
        </p>
      )}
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
      <FarmAnimalActions
        overlay={overlay}
        stock={stock}
        animal={animal}
        onAction={onAction}
        harvestable={status.stage === 'harvestable'}
      />
    </article>
  )
}
const FriendBlessAction = ({ overlay, animal, onAction }: Omit<AnimalCareProps, 'stock'>) => {
  const { t } = useFarmLocale()
  if (animal.giant) return null
  const dispatch = onAction ?? overlay.dispatch
  const blessUsed = dailyBlessUsed(overlay.myFarm, overlay.now)
  const blessCapReached = blessUsed >= MUTATION_LIMITS.dailyBlessLimit
  const canBless = Boolean(
    overlay.myFarm && !blessCapReached && canBlessAnimal(animal, overlay.myFarm.seat),
  )
  return (
    <>
      <button
        className="farm-production-button secondary"
        type="button"
        disabled={overlay.snapshot.busy || !canBless}
        onClick={() =>
          dispatch({
            type: 'pet-friend-animal',
            ownerId: overlay.snapshot.ownerId,
            animalId: animal.id,
          })
        }
      >
        ✨ {t('petForGiant')}
      </button>
      {blessCapReached && (
        <small>
          {t('dailyBlessCap', { used: blessUsed, max: MUTATION_LIMITS.dailyBlessLimit })}
        </small>
      )}
      {!blessCapReached && !canBless && overlay.myFarm && <small>{t('alreadyBlessed')}</small>}
    </>
  )
}
const FriendAnimalActions = ({ overlay, animal, onAction }: Omit<AnimalCareProps, 'stock'>) => {
  const { t } = useFarmLocale()
  const spec = ANIMAL_CATALOG[animal.species]
  const dispatch = onAction ?? overlay.dispatch
  const stockFull =
    Boolean(overlay.myFarm) &&
    byproductCount(projectProduction(overlay.myFarm, overlay.now), spec.byproductId) >= 999
  return (
    <>
      <button
        className="farm-production-button"
        type="button"
        disabled={overlay.snapshot.busy || !overlay.myFarm || !canStealPasture(animal) || stockFull}
        onClick={() =>
          dispatch({
            type: 'steal-pasture',
            ownerId: overlay.snapshot.ownerId,
            animalId: animal.id,
          })
        }
      >
        {t('collectFriendProduce')}
      </button>
      {!canStealPasture(animal) && (
        <small>{t(animal.readyBatches > 0 ? 'pastureReserved' : 'noPastureReady')}</small>
      )}
      <FriendBlessAction overlay={overlay} animal={animal} onAction={onAction} />
    </>
  )
}
const FarmAnimalActions = ({
  overlay,
  stock,
  animal,
  onAction,
  harvestable,
}: AnimalCareProps & { harvestable: boolean }) => {
  const { t } = useFarmLocale()
  const spec = ANIMAL_CATALOG[animal.species]
  const dispatch = onAction ?? overlay.dispatch
  if (!overlay.own) {
    return <FriendAnimalActions overlay={overlay} animal={animal} onAction={onAction} />
  }
  const giantCharms = readMutationState(overlay.myFarm).giantCharms
  const wholeCoins = animal.giant
    ? Math.round(spec.wholeHarvestCoins * MUTATION_LIMITS.giantWholeHarvestMultiplier)
    : spec.wholeHarvestCoins
  if (harvestable)
    return (
      <>
        <p>
          {t('wholeHarvestValue', {
            coins: wholeCoins,
            xp: Math.round(spec.wholeHarvestXp * (stock.cat ? 1.1 : 1)),
          })}
        </p>
        <button
          className="farm-production-button"
          type="button"
          disabled={overlay.snapshot.busy}
          onClick={() => dispatch({ type: 'harvest-animal', animalId: animal.id })}
        >
          {t('harvestAnimal')}
        </button>
      </>
    )
  const full = !pastureYieldFits(stock, animal)
  return (
    <>
      <button
        className="farm-production-button"
        type="button"
        disabled={overlay.snapshot.busy || animal.readyBatches === 0 || full}
        onClick={() => dispatch({ type: 'collect-pasture', animalId: animal.id })}
      >
        {t('collectPasture')}
      </button>
      {full && <small>{t('inventoryFull')}</small>}
      {!animal.giant && giantCharms > 0 && (
        <button
          className="farm-production-button secondary"
          type="button"
          disabled={overlay.snapshot.busy}
          onClick={() => dispatch({ type: 'use-giant-charm', animalId: animal.id })}
        >
          🔮 {t('useGiantCharm', { n: giantCharms })}
        </button>
      )}
    </>
  )
}
const catCareState = (overlay: FarmOverlayModel, stock: ReadyProduction) => {
  const readyAt = stock.catPettedAt + CAT_SPEC.petCooldownMs
  const ready = !stock.catPettedAt || overlay.now >= readyAt
  let reason: FarmTextKey | undefined
  if (overlay.snapshot.busy || !overlay.viewedFarm) reason = 'actionBusy'
  else if (!stock.cat) {
    if (getProgress(overlay.viewedFarm, 'pasture').level < CAT_SPEC.level)
      reason = 'requiresPastureLevel'
    else if (overlay.viewedFarm.coins < CAT_SPEC.cost) reason = 'notEnoughCoins'
  }
  return { readyAt, ready, reason, disabled: Boolean(reason) || (stock.cat && !ready) }
}
const FarmCatCare = ({ overlay, stock }: { overlay: FarmOverlayModel; stock: ReadyProduction }) => {
  const { locale, t } = useFarmLocale()
  const state = catCareState(overlay, stock)
  const reason = state.reason ? t(state.reason, { n: CAT_SPEC.level }) : ''
  return (
    <>
      <p>{t('catPerks')}</p>
      {stock.cat && (
        <p role="status">
          {state.ready
            ? t('catAffection')
            : t('nextPet', { time: farmCountdown(locale, state.readyAt - overlay.now) })}
        </p>
      )}
      {overlay.own && (
        <button
          className="farm-production-button"
          type="button"
          title={reason || t(stock.cat ? 'petCat' : 'adoptCat')}
          disabled={state.disabled}
          onClick={() =>
            overlay.dispatch(
              stock.cat ? { type: 'pet-cat' } : { type: 'adopt-animal', animal: 'cat' },
            )
          }
        >
          {stock.cat ? t('petCat') : t('coinAction', { action: t('adoptCat'), n: CAT_SPEC.cost })}
        </button>
      )}
      {reason && <small>{reason}</small>}
    </>
  )
}
const enclosureUpgradeReason = (
  overlay: FarmOverlayModel,
  upgrade: NonNullable<ReturnType<typeof nextEnclosureUpgrade>>,
  t: ReturnType<typeof useFarmLocale>['t'],
): string => {
  if (overlay.snapshot.busy || !overlay.viewedFarm) return t('actionBusy')
  if (upgrade.locked) return t('requiresPastureLevel', { n: upgrade.level })
  if (!upgrade.affordable) return t('notEnoughCoins')
  return ''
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
  const upgrade = nextEnclosureUpgrade(overlay.viewedFarm, stock, enclosure)
  if (!upgrade) return <div className="farm-enclosure-upgrade">{t('maximumTier')}</div>
  const slots = t('enclosureSlots', { current: upgrade.capacity, next: upgrade.slots })
  if (upgrade.paid)
    return (
      <div className="farm-enclosure-upgrade">
        <strong>{slots}</strong>
        <small>{t('enclosurePaid', { n: upgrade.level })}</small>
      </div>
    )
  const reason = enclosureUpgradeReason(overlay, upgrade, t)
  return (
    <div className="farm-enclosure-upgrade">
      <p>
        <strong>{slots}</strong> · {t('rewardCoins', { n: upgrade.cost.toLocaleString() })}
      </p>
      {overlay.own && (
        <button
          type="button"
          className="farm-production-button"
          title={reason || t('hintUpgrade')}
          disabled={!!reason}
          onClick={() => overlay.dispatch({ type: 'upgrade-enclosure', enclosure })}
        >
          {t('upgradeEnclosure', { name: t(enclosure) })}
        </button>
      )}
      {reason && <small>{reason}</small>}
    </div>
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
                <FarmSellQuantity
                  key={held}
                  held={held}
                  busy={overlay.snapshot.busy}
                  unitPrice={byproductPrice(id)}
                  onSell={(quantity) =>
                    overlay.dispatch({ type: 'sell-byproduct', byproductId: id, quantity })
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
export { FarmAnimalCare, FarmCatCare, FarmEnclosureCare, FarmPastureStock, FarmFodderControls }
