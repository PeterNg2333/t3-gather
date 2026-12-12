import { Fragment, useEffect, useRef, useState } from 'react'
import { FARM_ASSET_URLS, type FarmAssetKey } from '../assets.manifest.ts'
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
const toolImages: Partial<Record<FarmUiSnapshot['selectedTool'], FarmAssetKey>> = {
  harvest: 'tool-harvest',
  water: 'tool-water',
  shovel: 'tool-shovel',
  weed: 'icon-weed',
  spray: 'icon-spray',
  'fertilize-normal': 'icon-fertilizer',
  'fertilize-fast': 'icon-fertilizer-fast',
  'fertilize-instant': 'icon-fertilizer-instant',
  'upgrade-soil': 'icon-upgrade',
  steal: 'icon-steal',
  'sabotage-weed': 'icon-weed',
  'sabotage-pest': 'icon-mosquito',
}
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
  const seed = tool === 'plant' && own ? snapshot.selectedSeed : null
  const icon = seed ? 'tool-seeds' : toolImages[tool]
  useEffect(() => {
    const node = field.current
    if (!icon || !node) return
    const image = new Image()
    const crop = seed ? new Image() : null
    const paint = () => {
      if (!image.naturalWidth || (crop && !crop.naturalWidth)) return
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 40
      const pen = canvas.getContext('2d')
      if (!pen) return
      pen.shadowColor = '#18361d'
      pen.shadowBlur = 3
      pen.drawImage(image, 2, 2, 36, 36)
      if (crop) pen.drawImage(crop, 15, 15, 25, 25)
      node.style.setProperty('--farm-cursor', `url("${canvas.toDataURL()}") 20 20, pointer`)
    }
    image.onload = paint
    if (crop && seed) {
      crop.onload = paint
      crop.src = FARM_ASSET_URLS[`${seed}-mature`]
    }
    image.src = FARM_ASSET_URLS[icon]
    return () => {
      image.onload = null
      if (crop) crop.onload = null
      node.style.removeProperty('--farm-cursor')
    }
  }, [icon, seed])
  const farm = snapshot.roomState?.players[snapshot.ownerId]
  const next = farm?.plots.findIndex((plot) => !plot.unlocked)
  const plots = farm?.plots.filter((plot) => plot.unlocked || plot.index === next) ?? []
  const layout = fieldLayout(width, height, displayScale)
  return (
    <div className="farm-field-controls" role="group" aria-label={t('selectPlot')} ref={field}>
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
