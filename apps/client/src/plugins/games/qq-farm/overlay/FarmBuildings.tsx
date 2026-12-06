import { FARM_ASSET_URLS } from '@/plugins/games/qq-farm/assets.manifest.ts'
import { isDogActive } from '@/plugins/games/qq-farm/model/guard-dog.helper.ts'
import type { PlayerFarm } from '@/plugins/games/qq-farm/model/types.ts'
import { useFarmLocale } from './locale.context.ts'
interface FarmBuildingsProps {
  farm: PlayerFarm | undefined
  own: boolean
  now: number
  onMarket(): void
  onBarn(): void
  onDog(): void
}
const DogBuilding = ({ farm, now, onDog }: Pick<FarmBuildingsProps, 'farm' | 'now' | 'onDog'>) => {
  const { t } = useFarmLocale()
  const active = farm ? isDogActive(farm.dog, now) : false
  const dogAsset =
    !farm || farm.dog.breed === 'none'
      ? 'dog-kennel'
      : farm.dog.breed === 'spotted'
        ? active
          ? 'dog-spotted-awake'
          : 'dog-spotted-sleeping'
        : active
          ? 'dog-awake'
          : 'dog-sleeping'
  return (
    <button type="button" className="farm-building farm-dog-building" onClick={onDog}>
      <img src={FARM_ASSET_URLS[dogAsset]} alt="" />
      <span>{t('dog')}</span>
    </button>
  )
}

const FarmBuildings = ({ farm, own, now, onMarket, onBarn, onDog }: FarmBuildingsProps) => {
  const { t } = useFarmLocale()
  const count = Object.values(farm?.barn ?? {}).reduce((total, n) => total + n, 0)
  return (
    <div className="farm-buildings">
      <button type="button" className="farm-building farm-market-building" onClick={onMarket}>
        <img src={FARM_ASSET_URLS['icon-shop']} alt="" />
        <span>{t('market')}</span>
      </button>
      <button type="button" className="farm-building farm-barn-building" onClick={onBarn}>
        <span>{t('barn')}</span>
        {own && count > 0 && <b className="farm-building-badge">{count}</b>}
      </button>
      <DogBuilding farm={farm} now={now} onDog={onDog} />
    </div>
  )
}
export { FarmBuildings }
