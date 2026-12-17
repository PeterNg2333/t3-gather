import { FARM_ASSET_URLS } from '../assets.manifest.ts'
import { GUARD_DOG_CONFIG as DOG, GUARD_DOG_CATALOG, GUARD_DOG_IDS } from '../model/constants.ts'
import { guardDogAsset, isDogActive, ownedDogBreeds } from '../model/guard-dog.helper.ts'
import { farmDuration } from '../model/locale.helper.ts'
import type { ActiveDogBreed, FarmAction, PlayerFarm } from '../model/types.ts'
import { FarmModal } from './FarmModal.tsx'
import { useFarmLocale } from './locale.context.ts'

interface FarmDogModalProps {
  farm: PlayerFarm | undefined
  own: boolean
  busy: boolean
  now: number
  onDispatch(action: FarmAction): void
  onClose(): void
}

const DogBreedRow = ({
  id,
  farm,
  activeBreed,
  isOwned,
  busy,
  now,
  onDispatch,
}: {
  id: ActiveDogBreed
  farm: PlayerFarm | undefined
  activeBreed: string
  isOwned: boolean
  busy: boolean
  now: number
  onDispatch(action: FarmAction): void
}) => {
  const { t } = useFarmLocale()
  const offer = GUARD_DOG_CATALOG[id]
  const locked = (farm?.level ?? 1) < offer.level
  const active = activeBreed === id
  return (
    <article className="farm-catalog-row" data-breed={id}>
      <img src={FARM_ASSET_URLS[guardDogAsset({ breed: id, fedUntil: now + 1 }, now)]} alt="" />
      <div>
        <strong>{t(id)}</strong>
        <small>
          {t('catchRate', { n: offer.catchChancePercent })} · {t('unlockLevel', { n: offer.level })}
        </small>
        <small>
          {t('dogPenalty', {
            multiplier: offer.biteMultiplier,
            minimum: offer.minimumBite,
          })}
        </small>
        <div className="farm-actions">
          {active && (
            <button type="button" className="farm-button" disabled>
              {t('dogActive')}
            </button>
          )}
          {!active && isOwned && (
            <button
              type="button"
              className="farm-button"
              disabled={busy || !farm}
              onClick={() => onDispatch({ type: 'switch-dog', breed: id })}
            >
              {t('switchDog')}
            </button>
          )}
          {!active && !isOwned && (
            <>
              <button
                type="button"
                className="farm-button"
                disabled={busy || !farm || locked || farm.coins < offer.cost}
                onClick={() => onDispatch({ type: 'adopt-dog', breed: id, currency: 'coins' })}
              >
                {t('adopt')} · {offer.cost} 🪙
              </button>
              <button
                type="button"
                className="farm-button voucher"
                disabled={busy || !farm || locked || farm.vouchers < offer.voucherCost}
                onClick={() => onDispatch({ type: 'adopt-dog', breed: id, currency: 'vouchers' })}
              >
                {t('adopt')} · {offer.voucherCost} 🎟
              </button>
            </>
          )}
        </div>
      </div>
    </article>
  )
}

const FarmDogModal = ({ farm, own, busy, now, onDispatch, onClose }: FarmDogModalProps) => {
  const { locale, t } = useFarmLocale()
  const breed = farm?.dog.breed ?? 'none'
  const owned = new Set(farm ? ownedDogBreeds(farm.dog) : [])
  return (
    <FarmModal title={t('dog')} onClose={onClose}>
      {farm && breed !== 'none' && (
        <section className="farm-item-detail">
          <img src={FARM_ASSET_URLS[guardDogAsset(farm.dog, now)]} alt="" />
          <h3>{t(breed)}</h3>
          <p>
            {isDogActive(farm.dog, now)
              ? `${t('guarding')} · ${farmDuration(locale, farm.dog.fedUntil - now)}`
              : t('sleeping')}
          </p>
          <p>
            {t('dogPenalty', {
              multiplier: GUARD_DOG_CATALOG[breed].biteMultiplier,
              minimum: GUARD_DOG_CATALOG[breed].minimumBite,
            })}
          </p>
          {own && (
            <div className="farm-actions">
              <button
                type="button"
                className="farm-button"
                disabled={
                  busy ||
                  (!farm.items.dogFood && farm.coins < DOG.foodCoinCost) ||
                  farm.dog.fedUntil >= now + DOG.maxStackedDurationMs
                }
                onClick={() => onDispatch({ type: 'feed-dog', currency: 'coins' })}
              >
                {farm.items.dogFood ? t('feedStock') : t('feedCost', { n: DOG.foodCoinCost })}
              </button>
              <button
                type="button"
                className="farm-button voucher"
                disabled={
                  busy ||
                  farm.vouchers < DOG.foodVoucherCost ||
                  farm.dog.fedUntil >= now + DOG.maxStackedDurationMs
                }
                onClick={() => onDispatch({ type: 'feed-dog', currency: 'vouchers' })}
              >
                {t('feedVoucher', { n: DOG.foodVoucherCost })}
              </button>
            </div>
          )}
        </section>
      )}
      {own &&
        GUARD_DOG_IDS.map((id) => (
          <DogBreedRow
            key={id}
            id={id}
            farm={farm}
            activeBreed={breed}
            isOwned={owned.has(id)}
            busy={busy}
            now={now}
            onDispatch={onDispatch}
          />
        ))}
      {!own && breed === 'none' && <p>{t('sleeping')}</p>}
    </FarmModal>
  )
}

export { FarmDogModal }
