import { Fragment, useEffect, useRef, useState } from 'react'
import { cursorArt, loadToolCursor } from './tool-cursor.helper.ts'
import type { FarmUiSnapshot } from '@/plugins/games/qq-farm/channel.types.ts'
import { evaluatePlot } from '@/plugins/games/qq-farm/model/growth.helper.ts'
import { cropName } from '@/plugins/games/qq-farm/model/locale.helper.ts'
import {
  FIELD_LAYOUT,
  fieldLayout,
  plotPosition,
} from '@/plugins/games/qq-farm/scene/field-layout.helper.ts'
import { useFarmLocale } from './locale.context.ts'
import { FarmPlotStatus } from './FarmPlotStatus.tsx'
interface FarmFieldControlsProps {
  own: boolean
  snapshot: FarmUiSnapshot
  now: number
  width: number
  height: number
  displayScale?: number
  onInteract(index: number): void
}
const FarmFieldControls = ({
  own,
  snapshot,
  now,
  width,
  height,
  displayScale = 1,
  onInteract,
}: FarmFieldControlsProps) => {
  const { locale, t } = useFarmLocale()
  const [touchPlot, setTouchPlot] = useState<number | null>(null)
  const field = useRef<HTMLDivElement>(null)
  const tool = snapshot.selectedTool
  const icon = cursorArt(tool)
  useEffect(() => {
    const node = field.current
    if (!icon || !node) return
    let active = true
    void loadToolCursor(icon).then((cursor) => {
      if (active) node.style.setProperty('--farm-cursor', cursor)
    })
    return () => {
      active = false
      node.style.removeProperty('--farm-cursor')
    }
  }, [icon])
  const farm = snapshot.roomState?.players[snapshot.ownerId]
  const next = farm?.plots.findIndex((plot) => !plot.unlocked)
  const plots = farm?.plots.filter((plot) => plot.unlocked || plot.index === next) ?? []
  const layout = fieldLayout(width, height, displayScale)
  return (
    <div
      className="farm-field-controls"
      role="group"
      aria-label={t('selectPlot')}
      ref={field}
      data-tool={icon ? tool : undefined}
    >
      {plots.map((plot) => {
        if (!own && !plot.unlocked) return null
        const pos = plotPosition(plot.index, layout)
        const conditions = evaluatePlot(plot, now)
        const stage = plot.unlocked ? conditions.stage : 'locked'
        const planting = own && snapshot.selectedTool === 'plant' && stage === 'empty'
        const actionable =
          plot.unlocked &&
          (stage === 'mature' ||
            (own && stage === 'withered') ||
            conditions.dry ||
            conditions.weeds > 0 ||
            conditions.pests > 0)
        const label =
          t('plot', { n: plot.index + 1 }) +
          ': ' +
          (plot.cropId ? cropName(locale, plot.cropId) + ' · ' : '') +
          t(stage)
        return (
          <Fragment key={plot.id}>
            <button
              type="button"
              className="farm-plot-hit"
              aria-label={label}
              aria-describedby={`farm-plot-status-${plot.index}`}
              data-plot={plot.index}
              data-stage={stage}
              data-planting={planting || undefined}
              data-selected={touchPlot === plot.index || undefined}
              disabled={snapshot.busy}
              onBlur={() => setTouchPlot(null)}
              onTouchStart={(event) => event.stopPropagation()}
              onTouchEnd={(event) => event.stopPropagation()}
              onClick={(event) => {
                if (
                  event.detail > 0 &&
                  window.matchMedia('(hover: none)').matches &&
                  !actionable &&
                  !planting &&
                  touchPlot !== plot.index
                ) {
                  setTouchPlot(plot.index)
                  return
                }
                onInteract(plot.index)
              }}
              style={{
                left: layout.x + pos.x * layout.scale,
                top: layout.y + pos.y * layout.scale,
                width: FIELD_LAYOUT.tileWidth * layout.scale,
                height: FIELD_LAYOUT.tileHeight * layout.scale,
                zIndex: Math.round(pos.y) + 200,
              }}
            />
            <FarmPlotStatus
              plot={plot}
              now={now}
              style={{
                left: layout.x + pos.x * layout.scale,
                top: layout.y + (pos.y + 23) * layout.scale,
                width: Math.max(76, Math.min(132, 100 * layout.scale)),
                fontSize: Math.max(10, Math.min(12, 10 * layout.scale)),
                zIndex: Math.round(pos.y) + 201,
              }}
            />
          </Fragment>
        )
      })}
    </div>
  )
}
export { FarmFieldControls }
