import type { CSSProperties } from 'react'
import { Bug, Droplets, Leaf, Sparkles } from 'lucide-react'
import { evaluatePlot } from '@/plugins/games/qq-farm/model/growth.helper.ts'
import { cropName, farmDuration } from '@/plugins/games/qq-farm/model/locale.helper.ts'
import type { EffectivePlotConditions, PlotState } from '@/plugins/games/qq-farm/model/types.ts'
import { useFarmLocale } from './locale.context.ts'
import './farm-status.css'

interface FarmPlotStatusProps {
  plot: PlotState
  now: number
  style: CSSProperties
}

const FarmPlotCare = ({ conditions }: { conditions: EffectivePlotConditions }) => {
  const { t } = useFarmLocale()
  return (
    <span className="sr-only">
      {conditions.dry && <Droplets size={10} role="img" aria-label={t('needsWater')} />}
      {conditions.weeds > 0 && <Leaf size={10} role="img" aria-label={t('needsWeed')} />}
      {conditions.pests > 0 && <Bug size={10} role="img" aria-label={t('needsSpray')} />}
    </span>
  )
}

const FarmPlotStatus = ({ plot, now, style }: FarmPlotStatusProps) => {
  const { locale, t } = useFarmLocale()
  const conditions = evaluatePlot(plot, now)
  const stage = plot.unlocked ? conditions.stage : 'locked'
  const hasGrowth = plot.unlocked && plot.cropId !== null && !plot.withered
  const remaining = farmDuration(locale, conditions.remainingMs)
  const seconds = Math.max(0, Math.ceil(conditions.remainingMs / 1000))
  const hours = Math.floor(seconds / 3600)
  const minutes = String(Math.floor((seconds % 3600) / 60)).padStart(2, '0')
  const countdown = `${hours}:${minutes}:${String(seconds % 60).padStart(2, '0')}`
  return (
    <div
      id={`farm-plot-status-${plot.index}`}
      className="farm-plot-status"
      role="group"
      aria-label={t('plotStatus', { n: plot.index + 1 })}
      data-stage={stage}
      style={style}
    >
      {plot.cropId && <span className="sr-only">{cropName(locale, plot.cropId)}</span>}
      <span className="farm-plot-status-caption">
        <span className="farm-plot-status-stage">{t(stage)}</span>
        {stage === 'mature' && <Sparkles size={12} aria-hidden="true" />}
        {hasGrowth && stage !== 'mature' && (
          <span className="farm-plot-status-time">{countdown}</span>
        )}
      </span>
      {hasGrowth && (
        <>
          <span className="sr-only">
            {stage === 'mature' ? '' : t('readyIn', { time: remaining })}
          </span>
          <progress aria-label={t('growthProgress')} value={conditions.progress} max={1} />
          <FarmPlotCare conditions={conditions} />
        </>
      )}
    </div>
  )
}

export { FarmPlotStatus }
