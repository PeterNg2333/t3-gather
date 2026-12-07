import type { CSSProperties } from 'react'
import { Bug, Droplets, Leaf } from 'lucide-react'
import { evaluatePlot } from '@/plugins/games/qq-farm/model/growth.helper.ts'
import { cropName, farmDuration } from '@/plugins/games/qq-farm/model/locale.helper.ts'
import type { PlotState } from '@/plugins/games/qq-farm/model/types.ts'
import { useFarmLocale } from './locale.context.ts'
import './farm-status.css'

interface FarmPlotStatusProps {
  plot: PlotState
  now: number
  style: CSSProperties
}

const FarmPlotStatus = ({ plot, now, style }: FarmPlotStatusProps) => {
  const { locale, t } = useFarmLocale()
  const conditions = evaluatePlot(plot, now)
  const stage = plot.unlocked ? conditions.stage : 'locked'
  const growing = plot.unlocked && plot.cropId !== null && !plot.withered
  const remaining = farmDuration(locale, conditions.remainingMs)
  return (
    <div
      id={`farm-plot-status-${plot.index}`}
      className="farm-plot-status"
      role="group"
      aria-label={t('plotStatus', { n: plot.index + 1 })}
      data-stage={stage}
      style={style}
    >
      <span className="sr-only">
        {plot.cropId && cropName(locale, plot.cropId)} · {t(stage)}
      </span>
      <span className="farm-plot-status-caption">
        {growing && stage !== 'mature' ? remaining : t(stage)}
      </span>
      {growing && (
        <>
          <span className="sr-only">
            {stage === 'mature' ? '' : t('readyIn', { time: remaining })}
          </span>
          <progress aria-label={t('growthProgress')} value={conditions.progress} max={1} />
          <span className="farm-plot-status-care">
            {conditions.dry && <Droplets size={10} aria-label={t('needsWater')} />}
            {conditions.weeds > 0 && <Leaf size={10} aria-label={t('needsWeed')} />}
            {conditions.pests > 0 && <Bug size={10} aria-label={t('needsSpray')} />}
          </span>
        </>
      )}
    </div>
  )
}

export { FarmPlotStatus }
