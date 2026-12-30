import { FARM_ASSET_URLS } from '@/plugins/games/qq-farm/assets.manifest.ts'
import type { CSSProperties } from 'react'
import { guardDogAsset } from '@/plugins/games/qq-farm/model/guard-dog.helper.ts'
import type { PlayerFarm, FarmAction } from '@/plugins/games/qq-farm/model/types.ts'
import { projectProduction } from '../model/production-view.helper.ts'
import { DECORATION_CATALOG } from '../model/decorations.catalog.ts'
import { DECORATION_WORLD_LAYOUT } from '../scene/farm-world.helper.ts'
import { FarmDecorationArt } from './FarmDecorationArt.tsx'
import { PondSwimmers } from './FarmPondWater.tsx'
import { useFarmLocale } from './locale.context.ts'
interface FarmBuildingsProps {
  farm: PlayerFarm | undefined
  own: boolean
  now: number
  scale?: number
  onMarket(): void
  onBarn(): void
  onDog(): void
  onPasture(): void
  onWorkshop(): void
  onPond(): void
  onDecorations(): void
  onBank?(): void
  onDispatch(action: FarmAction): void
}
const DogBuilding = ({ farm, now, onDog }: Pick<FarmBuildingsProps, 'farm' | 'now' | 'onDog'>) => {
  const { t } = useFarmLocale()
  const dogAsset = guardDogAsset(farm?.dog, now)
  return (
    <button type="button" className="farm-building farm-dog-building" onClick={onDog}>
      <img src={FARM_ASSET_URLS[dogAsset]} alt="" />
      <span>{t('dog')}</span>
    </button>
  )
}

const WorldDecorationsLayer = ({
  decorations,
  onDecorations,
}: {
  decorations: readonly (keyof typeof DECORATION_WORLD_LAYOUT)[]
  onDecorations(): void
}) => {
  const { t } = useFarmLocale()
  return (
    <>
      {decorations.map((id) => {
        const placement = DECORATION_WORLD_LAYOUT[id]
        const hint = `${t(id)} · ${t('decorationBonus', {
          n: Math.round(DECORATION_CATALOG[id].harvestXpBonus * 100),
        })}`
        return (
          <button
            key={id}
            type="button"
            className="farm-world-decoration"
            data-decoration={id}
            style={{
              left: placement.x,
              top: placement.y,
              width: placement.width,
              height: placement.height,
            }}
            aria-label={hint}
            title={hint}
            onClick={onDecorations}
          >
            <FarmDecorationArt id={id} />
            <span className="farm-world-tooltip" aria-hidden="true">
              {hint}
            </span>
          </button>
        )
      })}
    </>
  )
}

const FarmBuildings = ({
  farm,
  own,
  now,
  scale = 1,
  onMarket,
  onBarn,
  onDog,
  onPasture,
  onWorkshop,
  onPond,
  onDecorations,
  onBank,
  onDispatch,
}: FarmBuildingsProps) => {
  const { t } = useFarmLocale()
  const production = projectProduction(farm, now)
  const pastureReady = production.animals.filter((animal) => animal.readyBatches > 0).length
  const count = Object.values(farm?.barn ?? {}).reduce((total, n) => total + n, 0)
  return (
    <div className="farm-buildings">
      <WorldDecorationsLayer decorations={production.decorations} onDecorations={onDecorations} />
      <button type="button" className="farm-building farm-market-building" onClick={onMarket}>
        <img src={FARM_ASSET_URLS['tool-shop']} alt="" />
        <span>{t('market')}</span>
      </button>
      <button
        type="button"
        className="farm-building farm-barn-building"
        aria-label={t('barn')}
        aria-description={t('stockHeld', { n: count })}
        onClick={onBarn}
      >
        <span>{t('barn')}</span>
        {own && count > 0 && <b className="farm-building-badge">{count}</b>}
      </button>
      <DogBuilding farm={farm} now={now} onDog={onDog} />
      <button
        type="button"
        className="farm-building farm-pasture-building"
        aria-label={t('pasture')}
        title={t('pastureEntrance')}
        style={
          {
            '--pasture-sign-width': `${Math.max(144, 96 / scale)}px`,
            '--pasture-sign-height': `${Math.max(96, 60 / scale)}px`,
            '--pasture-sign-font': `${Math.max(20, 13 / scale)}px`,
            bottom: 10 / scale,
            left: 8 / scale,
          } as CSSProperties
        }
        onClick={onPasture}
      >
        <i className="farm-direction-post" aria-hidden="true" />
        <span className="farm-direction-sign">{t('pastureEntrance')}</span>
        {production.animals.length > 0 && (
          <b className="farm-building-badge">
            {pastureReady || (production.fodder === 0 ? '!' : '♥')}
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
        title={t('workshop')}
        onClick={onWorkshop}
      >
        <i className="farm-entrance-gate farm-workshop-gate" aria-hidden="true" />
        <span>{t('workshop')}</span>
        {production.machines.some((machine) => machine.readyAt <= now) && (
          <b className="farm-building-badge">
            {production.machines.filter((machine) => machine.readyAt <= now).length}
          </b>
        )}
      </button>
      <button
        type="button"
        className="farm-building farm-pond-building"
        aria-label={t('fishingPond')}
        onClick={onPond}
      >
        {production.pondSlots.length > 0 && <PondSwimmers fish={production.pondSlots} now={now} />}
        <span>{t('pond')}</span>
        {production.pondSlots.length > 0 && (
          <b className="farm-building-badge">{production.pondSlots.length}</b>
        )}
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
      {own && onBank && (
        <button
          type="button"
          className="farm-building farm-bank-building"
          aria-label={t('bank')}
          onClick={onBank}
        >
          <img src={FARM_ASSET_URLS['tool-bank']} alt="" />
          <span>{t('bank')}</span>
        </button>
      )}
    </div>
  )
}
export { FarmBuildings }
