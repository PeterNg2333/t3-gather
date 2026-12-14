import { useState } from 'react'
import { FARM_ASSET_URLS, soilAssetKey } from '@/plugins/games/qq-farm/assets.manifest.ts'
import { soilOffer } from './soil-offer.helper.ts'
import { soilName } from '@/plugins/games/qq-farm/model/locale.helper.ts'
import type { FarmAction, PlayerFarm, PlotState } from '@/plugins/games/qq-farm/model/types.ts'
import { FarmModal } from './FarmModal.tsx'
import { useFarmLocale } from './locale.context.ts'
interface FarmSoilModalProps {
  myFarm: PlayerFarm | undefined
  busy: boolean
  initialPlot?: number
  onDispatch(action: FarmAction): void
  onClose(): void
}
interface SoilPurchaseProps {
  myFarm: PlayerFarm | undefined
  blocked: boolean
  dispatch(currency: 'coins' | 'vouchers'): void
}
const SoilCoinPurchase = ({
  myFarm,
  blocked,
  level,
  cost,
  dispatch,
}: SoilPurchaseProps & { level: number; cost: number }) => (
  <button
    type="button"
    className="farm-button"
    disabled={blocked || (myFarm?.level ?? 1) < level || (myFarm?.coins ?? 0) < cost}
    onClick={() => dispatch('coins')}
  >
    {cost} 🪙
  </button>
)

const SoilVoucherPurchase = ({
  myFarm,
  blocked,
  voucherCost,
  dispatch,
}: SoilPurchaseProps & { voucherCost: number | undefined }) => (
  <button
    type="button"
    className="farm-button voucher"
    disabled={blocked || (myFarm?.vouchers ?? 0) < (voucherCost ?? 0)}
    onClick={() => dispatch('vouchers')}
  >
    {voucherCost} 🎟
  </button>
)

const soilHeading = (
  expansion: ReturnType<typeof soilOffer>['expansion'],
  tier: ReturnType<typeof soilOffer>['tier'],
  plotIndex: number,
  locale: ReturnType<typeof useFarmLocale>['locale'],
  t: ReturnType<typeof useFarmLocale>['t'],
): string => {
  if (expansion) return t('expand', { n: plotIndex + 1 })
  if (tier) return soilName(locale, tier)
  return t('maxSoil')
}

const SoilDetails = ({
  plot,
  myFarm,
  busy,
  onDispatch,
}: Pick<FarmSoilModalProps, 'myFarm' | 'busy' | 'onDispatch'> & { plot: PlotState }) => {
  const { locale, t } = useFarmLocale()
  const { expansion, tier, upgrade, cost, voucherCost, level } = soilOffer(plot)
  const occupied = plot.unlocked && (plot.cropId || plot.withered)
  const blocked = busy || !!occupied
  const dispatch = (currency: 'coins' | 'vouchers'): void =>
    onDispatch({
      type: plot.unlocked ? 'upgrade-soil' : 'expand-plot',
      plotIndex: plot.index,
      currency,
    })
  return (
    <div className="farm-item-detail">
      <img src={FARM_ASSET_URLS[soilAssetKey(tier ?? plot.soil, true)]} alt="" />
      <h3>{soilHeading(expansion, tier, plot.index, locale, t)}</h3>
      {upgrade && (
        <p className="farm-muted">
          {t('soilBonus', {
            yield: Math.round((upgrade.yieldMultiplier - 1) * 100),
            time: Math.round((1 - upgrade.growthTimeMultiplier) * 100),
          })}
        </p>
      )}
      {cost !== undefined && (
        <>
          <p className="farm-muted">{t('unlockLevel', { n: level })}</p>
          <div className="farm-actions">
            <SoilCoinPurchase
              myFarm={myFarm}
              blocked={blocked}
              level={level}
              cost={cost}
              dispatch={dispatch}
            />
            <SoilVoucherPurchase
              myFarm={myFarm}
              blocked={blocked}
              voucherCost={voucherCost}
              dispatch={dispatch}
            />
          </div>
        </>
      )}
      {occupied && <p className="farm-muted">{t('emptyOnly')}</p>}
    </div>
  )
}

const FarmSoilGrid = ({
  myFarm,
  next,
  selected,
  setSelected,
}: {
  myFarm: PlayerFarm | undefined
  next: PlotState | undefined
  selected: number
  setSelected(index: number): void
}) => {
  const { locale, t } = useFarmLocale()
  return (
    <>
      <p className="farm-section-title">
        {t('selectPlot')}
        <span className="farm-muted">
          {t('unlocked', { n: myFarm?.plots.filter((p) => p.unlocked).length ?? 0 })}
        </span>
      </p>
      <div className="farm-item-grid">
        {myFarm?.plots
          .filter((p) => p.unlocked || p.index === next?.index)
          .map((p) => (
            <button
              className="farm-item"
              type="button"
              key={p.id}
              aria-pressed={selected === p.index}
              onClick={() => setSelected(p.index)}
            >
              <strong>{t('plot', { n: p.index + 1 })}</strong>
              <small>{p.unlocked ? soilName(locale, p.soil) : t('locked')}</small>
            </button>
          ))}
      </div>
    </>
  )
}

const FarmSoilModal = ({ myFarm, busy, initialPlot, onDispatch, onClose }: FarmSoilModalProps) => {
  const { t } = useFarmLocale()
  const next = myFarm?.plots.find((plot) => !plot.unlocked)
  const [selected, setSelected] = useState(initialPlot ?? next?.index ?? 0)
  const plot = myFarm?.plots[selected]
  return (
    <FarmModal title={t('land')} onClose={onClose}>
      {plot && <SoilDetails plot={plot} myFarm={myFarm} busy={busy} onDispatch={onDispatch} />}
      <FarmSoilGrid myFarm={myFarm} next={next} selected={selected} setSelected={setSelected} />
    </FarmModal>
  )
}
export { FarmSoilModal }
