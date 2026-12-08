import { FARM_ASSET_URLS } from '@/plugins/games/qq-farm/assets.manifest.ts'
import { isDogActive } from '@/plugins/games/qq-farm/model/guard-dog.helper.ts'
import type { PlayerFarm, FarmAction } from '@/plugins/games/qq-farm/model/types.ts'
import { productionOf } from '@/plugins/games/qq-farm/model/production.catalog.ts'
import { useFarmLocale } from './locale.context.ts'
interface FarmBuildingsProps {
  farm: PlayerFarm | undefined
  own: boolean
  now: number
  onMarket(): void
  onBarn(): void
  onDog(): void
  onPasture(): void
  onWorkshop(): void
  onPond(): void
  onDecorations(): void
  onDispatch(action: FarmAction): void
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

const FarmBuildings = ({
  farm,
  own,
  now,
  onMarket,
  onBarn,
  onDog,
  onPasture,
  onWorkshop,
  onPond,
  onDecorations,
  onDispatch,
}: FarmBuildingsProps) => {
  const { t } = useFarmLocale()
  const production = productionOf(farm)
  const milkReady =
    production.cow &&
    production.milkReadyAt > 0 &&
    production.milkReadyAt <= now &&
    production.milkReadyAt <= production.fedUntil
  const count = Object.values(farm?.barn ?? {}).reduce((total, n) => total + n, 0)
  return (
    <div className="farm-buildings">
      <button type="button" className="farm-building farm-market-building" onClick={onMarket}>
        <img src={FARM_ASSET_URLS['tool-shop']} alt="" />
        <span>{t('market')}</span>
      </button>
      <button type="button" className="farm-building farm-barn-building" onClick={onBarn}>
        <span>{t('barn')}</span>
        {own && count > 0 && <b className="farm-building-badge">{count}</b>}
      </button>
      <DogBuilding farm={farm} now={now} onDog={onDog} />
      <button
        type="button"
        className="farm-building farm-pasture-building"
        aria-label={t('pasture')}
        onClick={onPasture}
      >
        <img src={FARM_ASSET_URLS['actor-cow']} alt="" />
        <span>{t('pasture')}</span>
        {production.cow && (
          <b className="farm-building-badge">
            {milkReady ? '✓' : production.fedUntil <= now ? '!' : '♥'}
          </b>
        )}
      </button>
      {production.cat && (
        <button
          type="button"
          className="farm-building farm-cat-building"
          aria-label={t('petCat')}
          onClick={own ? () => onDispatch({ type: 'pet-cat' }) : onPasture}
        >
          <img src={FARM_ASSET_URLS['actor-cat']} alt="" />
          <span>♥</span>
        </button>
      )}
      <button
        type="button"
        className="farm-building farm-workshop-building"
        aria-label={t('workshop')}
        onClick={onWorkshop}
      >
        <img src={FARM_ASSET_URLS['tool-workshop']} alt="" />
        <span>{t('workshop')}</span>
        {production.job && production.job.readyAt <= now && (
          <b className="farm-building-badge">✓</b>
        )}
      </button>
      <button
        type="button"
        className="farm-building farm-pond-building"
        aria-label={t('fishingPond')}
        onClick={onPond}
      >
        <span>{t('pond')}</span>
      </button>
      <button
        type="button"
        className="farm-building farm-decoration-building"
        aria-label={t('decorations')}
        onClick={onDecorations}
      >
        <img src={FARM_ASSET_URLS['tool-decor']} alt="" />
        <span>{t('garden')}</span>
      </button>
    </div>
  )
}
export { FarmBuildings }
