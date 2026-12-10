import { seedOffer } from './seed-offer.helper.ts'
import { useState } from 'react'
import { ArrowLeft, Clock3, LockKeyhole } from 'lucide-react'
import { matureCropUrl } from '@/plugins/games/qq-farm/assets.manifest.ts'
import { CROP_CATALOG, CROP_IDS } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import { cropName, farmDuration, soilName } from '@/plugins/games/qq-farm/model/locale.helper.ts'
import { soilTierRank } from '@/plugins/games/qq-farm/model/land.catalog.ts'
import type {
  CropId,
  CropSpec,
  FarmAction,
  PlayerFarm,
  PlotState,
} from '@/plugins/games/qq-farm/model/types.ts'
import { useFarmLocale } from './locale.context.ts'

interface FarmSeedsPanelProps {
  farm: PlayerFarm | undefined
  busy: boolean
  mode: 'plant' | 'shop'
  plot?: PlotState
  onPlant(crop: CropId): void
  onDispatch(action: FarmAction): void
}
const SeedShopActions = ({
  selected,
  crop,
  busy,
  affordable,
  coins,
  onDispatch,
}: {
  selected: CropId
  crop: CropSpec
  busy: boolean
  affordable: boolean
  coins: number
  onDispatch(action: FarmAction): void
}) => {
  const { t } = useFarmLocale()
  if (crop.source === 'workshop') return <p>{t('workshopOnly')}</p>
  return (
    <>
      <button
        type="button"
        className="farm-button"
        disabled={busy || !affordable}
        onClick={() => onDispatch({ type: 'buy-seed', cropId: selected, quantity: 1 })}
      >
        {t('buy')} · {crop.seedCost} 🪙
      </button>
      <button
        type="button"
        className="farm-button secondary"
        disabled={busy || coins < crop.seedCost * 5}
        onClick={() => onDispatch({ type: 'buy-seed', cropId: selected, quantity: 5 })}
      >
        ×5 · {crop.seedCost * 5} 🪙
      </button>
    </>
  )
}

const SeedPlantAction = ({
  selected,
  crop,
  plot,
  owned,
  busy,
  affordable,
  onPlant,
}: {
  selected: CropId
  crop: CropSpec
  plot: PlotState | undefined
  owned: number
  busy: boolean
  affordable: boolean
  onPlant(crop: CropId): void
}) => {
  const { t } = useFarmLocale()
  const soilBlocked = plot && soilTierRank(plot.soil) < soilTierRank(crop.minSoil)
  return (
    <button
      type="button"
      className="farm-button full"
      disabled={busy || !!soilBlocked || (!owned && !affordable)}
      onClick={() => onPlant(selected)}
    >
      {owned > 0
        ? t('plant')
        : crop.source === 'workshop'
          ? t('workshopOnly')
          : t('buyPlant') + ' · ' + crop.seedCost + ' 🪙'}
    </button>
  )
}

const SelectedSeed = ({
  farm,
  busy,
  mode,
  plot,
  onPlant,
  onDispatch,
  selected,
  onBack,
}: FarmSeedsPanelProps & { selected: CropId; onBack(): void }) => {
  const { locale, t } = useFarmLocale()
  const { crop, owned, locked, affordable, coins } = seedOffer(farm, selected)
  return (
    <>
      <button type="button" className="farm-icon-button" onClick={onBack} aria-label={t('back')}>
        <ArrowLeft size={20} />
      </button>
      <div className="farm-item-detail">
        <img src={matureCropUrl(selected)} alt="" />
        <h3>{cropName(locale, selected)}</h3>
        <p className="farm-muted">{t('owned', { n: owned })}</p>
        <div className="farm-meta">
          <span>
            <Clock3 size={12} className="inline" />{' '}
            {farmDuration(locale, crop.growthSeconds * 1000)}
          </span>
          <span>{t('seasons', { n: crop.seasons })}</span>
          <span>{t('yield', { n: crop.baseYield })}</span>
        </div>
        <p className="farm-muted">
          {t('sellPrice', { n: crop.sellPrice })} · {crop.harvestXp} {t('xpUnit')}
        </p>
        <p className="farm-muted">{t('soilRequired', { soil: soilName(locale, crop.minSoil) })}</p>
      </div>
      {locked ? (
        <p className="farm-hint">{t('unlockLevel', { n: crop.unlockLevel })}</p>
      ) : (
        <div className="farm-actions">
          {mode === 'shop' ? (
            <SeedShopActions
              selected={selected}
              crop={crop}
              busy={busy}
              affordable={affordable}
              coins={coins}
              onDispatch={onDispatch}
            />
          ) : (
            <SeedPlantAction
              selected={selected}
              crop={crop}
              plot={plot}
              owned={owned}
              busy={busy}
              affordable={affordable}
              onPlant={onPlant}
            />
          )}
        </div>
      )}
      {!locked && !owned && !affordable && crop.source === 'shop' && (
        <p className="farm-muted">{t('notEnoughCoins')}</p>
      )}
    </>
  )
}

const SeedCard = ({
  id,
  farm,
  level,
  onSelect,
}: {
  id: CropId
  farm: PlayerFarm | undefined
  level: number
  onSelect(crop: CropId): void
}) => {
  const { locale, t } = useFarmLocale()
  const crop = CROP_CATALOG[id]
  const locked = level < crop.unlockLevel
  return (
    <button
      type="button"
      className="farm-item"
      key={id}
      onClick={() => onSelect(id)}
      aria-label={cropName(locale, id)}
    >
      <span className="farm-stock">
        {locked ? <LockKeyhole size={12} /> : '×' + (farm?.seeds[id] ?? 0)}
      </span>
      <img src={matureCropUrl(id)} alt="" />
      <strong>{cropName(locale, id)}</strong>
      <small>{farmDuration(locale, crop.growthSeconds * 1000)}</small>
      <b>
        {locked
          ? t('unlockLevel', { n: crop.unlockLevel })
          : crop.source === 'workshop'
            ? t('workshopOnly')
            : crop.seedCost + ' 🪙'}
      </b>
    </button>
  )
}

const FarmSeedsPanel = (props: FarmSeedsPanelProps) => {
  const { t } = useFarmLocale()
  const [selected, setSelected] = useState<CropId | null>(null)
  const [showLocked, setShowLocked] = useState(false)
  const level = props.farm?.level ?? 1
  if (selected)
    return <SelectedSeed {...props} selected={selected} onBack={() => setSelected(null)} />
  const crops = CROP_IDS.filter((id) => showLocked || CROP_CATALOG[id].unlockLevel <= level)
  return (
    <>
      <div className="farm-item-grid">
        {crops.map((id) => (
          <SeedCard key={id} id={id} farm={props.farm} level={level} onSelect={setSelected} />
        ))}
      </div>
      <button type="button" className="farm-link" onClick={() => setShowLocked(!showLocked)}>
        {t(showLocked ? 'hideLocked' : 'showLocked')}
      </button>
    </>
  )
}
export { FarmSeedsPanel }
