import { FARM_ASSET_URLS, matureCropUrl } from '@/plugins/games/qq-farm/assets.manifest.ts'
import { evaluatePlot } from '@/plugins/games/qq-farm/model/growth.helper.ts'
import { cropName, farmDuration, soilName } from '@/plugins/games/qq-farm/model/locale.helper.ts'
import {
  effectiveMutationChance,
  readMutationState,
} from '@/plugins/games/qq-farm/model/mutation.helper.ts'
import { currentWeather } from '@/plugins/games/qq-farm/model/weather.helper.ts'
import type {
  EffectivePlotConditions,
  FarmAction,
  PlayerFarm,
  PlotState,
} from '@/plugins/games/qq-farm/model/types.ts'
import { FarmModal } from './FarmModal.tsx'
import { useFarmLocale } from './locale.context.ts'
interface FarmPlotModalProps {
  plot: PlotState
  farm: PlayerFarm
  own: boolean
  busy: boolean
  now: number
  onDispatch(action: FarmAction): void
  onTools(): void
  onClose(): void
}
const FarmPlotConditions = ({ conditions: c }: { conditions: EffectivePlotConditions }) => {
  const { t } = useFarmLocale()
  return (
    <div className="farm-meta">
      {c.dry && <span>💧 {t('needsWater')}</span>}
      {c.weeds > 0 && <span>🌿 {t('needsWeed')}</span>}
      {c.pests > 0 && <span>🐛 {t('needsSpray')}</span>}
      {!c.dry && !c.weeds && !c.pests && <span>{t('healthy')}</span>}
    </div>
  )
}

const FarmPlotDetails = ({ plot, now }: Pick<FarmPlotModalProps, 'plot' | 'now'>) => {
  const { locale, t } = useFarmLocale()
  const c = evaluatePlot(plot, now)
  const weather = currentWeather(now)
  const mutationPct = Math.round(
    effectiveMutationChance(plot.soil, weather.id, Boolean(plot.catalystUsed)) * 100,
  )
  return (
    <div className="farm-item-detail">
      <img
        src={plot.cropId ? matureCropUrl(plot.cropId) : FARM_ASSET_URLS['soil-ordinary']}
        alt=""
      />
      <h3>{plot.cropId ? cropName(locale, plot.cropId) : t('empty')}</h3>
      <p className="farm-muted">
        {soilName(locale, plot.soil)} · {t('season', { n: c.season, total: c.totalSeasons })}
      </p>
      <progress className="farm-progress" aria-label={t('growing')} value={c.progress} max={1} />
      <p>
        {c.stage === 'mature'
          ? t('mature')
          : t('readyIn', { time: farmDuration(locale, c.remainingMs) })}
      </p>
      {plot.cropId && !plot.withered && (
        <p className="farm-muted">
          {t('mutationChance', { n: mutationPct })}
          {plot.catalystUsed ? ` · ✨ ${t('catalystActive')}` : ''}
        </p>
      )}
      <FarmPlotConditions conditions={c} />
    </div>
  )
}

const FarmPlotModal = ({
  plot,
  farm,
  own,
  busy,
  now,
  onDispatch,
  onTools,
  onClose,
}: FarmPlotModalProps) => {
  const { t } = useFarmLocale()
  const c = evaluatePlot(plot, now)
  const catalysts = readMutationState(farm).catalysts
  return (
    <FarmModal title={t('plot', { n: plot.index + 1 })} onClose={onClose}>
      <FarmPlotDetails plot={plot} now={now} />
      <div className="farm-actions">
        {own && c.stage !== 'mature' && (
          <button
            className="farm-button"
            type="button"
            disabled={busy || !farm.items.fertilizerNormal || plot.normalFertUsed}
            onClick={() => {
              onDispatch({ type: 'fertilize', plotIndex: plot.index, kind: 'normal' })
              onClose()
            }}
          >
            {t('normal')} ×{farm.items.fertilizerNormal}
          </button>
        )}
        {own && c.stage !== 'mature' && plot.cropId && !plot.withered && (
          <button
            className="farm-button secondary"
            type="button"
            disabled={busy || catalysts <= 0 || Boolean(plot.catalystUsed)}
            onClick={() => {
              onDispatch({ type: 'apply-catalyst', plotIndex: plot.index })
              onClose()
            }}
          >
            🧪 {t('applyCatalyst', { n: catalysts })}
          </button>
        )}
        <button className="farm-button secondary" type="button" onClick={onTools}>
          {t('tools')}
        </button>
      </div>
    </FarmModal>
  )
}
export { FarmPlotModal }
