import { FARM_ASSET_URLS } from '@/plugins/games/qq-farm/assets.manifest.ts'
import { GUARD_DOG_CONFIG as DOG } from '@/plugins/games/qq-farm/model/constants.ts'
import { isDogActive } from '@/plugins/games/qq-farm/model/guard-dog.helper.ts'
import { farmDuration } from '@/plugins/games/qq-farm/model/locale.helper.ts'
import type { FarmAction, PlayerFarm } from '@/plugins/games/qq-farm/model/types.ts'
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

type DogActionProps = Pick<FarmDogModalProps, 'farm' | 'busy' | 'onDispatch'>
type OwnedDogProps = Omit<FarmDogModalProps, 'farm' | 'onClose'> & { farm: PlayerFarm }

const DogFeeding = ({ farm, busy, onDispatch }: DogActionProps & { farm: PlayerFarm }) => {
  const { t } = useFarmLocale()
  return (
    <div className="farm-actions">
      <button
        type="button"
        className="farm-button"
        disabled={busy || (!farm.items.dogFood && farm.coins < DOG.foodCoinCost)}
        onClick={() => onDispatch({ type: 'feed-dog', currency: 'coins' })}
      >
        {farm.items.dogFood ? t('feedStock') : t('feedCost', { n: DOG.foodCoinCost })}
      </button>
      <button
        type="button"
        className="farm-button voucher"
        disabled={busy || farm.vouchers < DOG.foodVoucherCost}
        onClick={() => onDispatch({ type: 'feed-dog', currency: 'vouchers' })}
      >
        {t('feedVoucher', { n: DOG.foodVoucherCost })}
      </button>
    </div>
  )
}

const DogCoinAdoption = ({ farm, busy, onDispatch }: DogActionProps) => {
  const { t } = useFarmLocale()
  return (
    <button
      type="button"
      className="farm-button"
      disabled={
        busy || (farm?.level ?? 1) < DOG.shibaUnlockLevel || (farm?.coins ?? 0) < DOG.shibaCoinCost
      }
      onClick={() => onDispatch({ type: 'adopt-dog', breed: 'shiba', currency: 'coins' })}
    >
      {t('adopt')} · {DOG.shibaCoinCost} 🪙
    </button>
  )
}

const DogOffer = ({
  farm,
  busy,
  onDispatch,
  breed,
}: DogActionProps & { breed: 'shiba' | 'spotted' }) => {
  const { t } = useFarmLocale()
  const cost = breed === 'shiba' ? DOG.shibaVoucherCost : DOG.spottedVoucherCost
  return (
    <div className="farm-row" key={breed}>
      <img src={FARM_ASSET_URLS[breed === 'shiba' ? 'dog-awake' : 'dog-spotted-awake']} alt="" />
      <div className="farm-row-main">
        <strong>{t(breed)}</strong>
        <p className="farm-muted">{t('catchRate', { n: breed === 'shiba' ? 40 : 50 })}</p>
        <div className="farm-actions">
          {breed === 'shiba' && <DogCoinAdoption farm={farm} busy={busy} onDispatch={onDispatch} />}
          <button
            type="button"
            className="farm-button voucher"
            disabled={busy || (farm?.vouchers ?? 0) < cost}
            onClick={() => onDispatch({ type: 'adopt-dog', breed, currency: 'vouchers' })}
          >
            {t('adopt')} · {cost} 🎟
          </button>
        </div>
        {breed === 'shiba' && (
          <p className="farm-muted">{t('unlockLevel', { n: DOG.shibaUnlockLevel })}</p>
        )}
      </div>
    </div>
  )
}

const OwnedDog = ({ farm, own, busy, now, onDispatch }: OwnedDogProps) => {
  const { locale, t } = useFarmLocale()
  return (
    <div className="farm-item-detail">
      <img
        src={FARM_ASSET_URLS[farm.dog.breed === 'spotted' ? 'dog-spotted-awake' : 'dog-awake']}
        alt=""
      />
      <h3>{t(farm.dog.breed === 'spotted' ? 'spotted' : 'shiba')}</h3>
      <p>
        {isDogActive(farm.dog, now)
          ? t('guarding') + ' · ' + farmDuration(locale, farm.dog.fedUntil - now)
          : t('sleeping')}
      </p>
      {own && <DogFeeding farm={farm} busy={busy} onDispatch={onDispatch} />}
    </div>
  )
}

const FarmDogModal = ({ farm, own, busy, now, onDispatch, onClose }: FarmDogModalProps) => {
  const { t } = useFarmLocale()
  const owned = farm && farm.dog.breed !== 'none'
  return (
    <FarmModal title={t('dog')} onClose={onClose}>
      {owned && <OwnedDog farm={farm} own={own} busy={busy} now={now} onDispatch={onDispatch} />}
      {own &&
        (['shiba', 'spotted'] as const)
          .filter((breed) => breed !== farm?.dog.breed && !(owned && breed === 'shiba'))
          .map((breed) => (
            <DogOffer key={breed} farm={farm} busy={busy} onDispatch={onDispatch} breed={breed} />
          ))}
      {!owned && !own && <p className="farm-muted">{t('sleeping')}</p>}
    </FarmModal>
  )
}
export { FarmDogModal }
