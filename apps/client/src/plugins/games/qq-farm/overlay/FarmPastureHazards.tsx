import type { CSSProperties } from 'react'
import { FARM_ASSET_URLS } from '../assets.manifest.ts'
import type { pastureHazards } from '../model/pasture.helper.ts'
import { mosquitoPresentation } from '../scene/farm-world.helper.ts'
import { POOP_ANCHORS } from '../scene/pasture-hazards.catalog.ts'
import { useFarmLocale } from './locale.context.ts'

interface FarmPastureHazardsProps {
  hazards: ReturnType<typeof pastureHazards>
  busy: boolean
  poop: number
  onClear: (type: 'swat-mosquito' | 'sweep-poop') => void
}
const FarmPastureHazards = ({ hazards, busy, poop, onClear }: FarmPastureHazardsProps) => {
  const { t } = useFarmLocale()
  return (
    <>
      {Array.from({ length: hazards.mosquitoes }, (_, index) => {
        const flight = mosquitoPresentation(index)
        return (
          <button
            key={`m-${index}`}
            className="farm-pasture-hazard farm-pasture-mosquito"
            data-hazard="mosquito"
            data-fly={index}
            type="button"
            style={
              {
                left: flight.x,
                top: flight.y,
                '--fly-travel-x': `${flight.travelX}px`,
                '--fly-travel-y': `${flight.travelY}px`,
                '--fly-duration': `${flight.duration}s`,
                '--fly-delay': `${flight.delay}s`,
              } as CSSProperties
            }
            aria-label={t('swatMosquito')}
            title={t('swatMosquito')}
            disabled={busy}
            onClick={() => onClear('swat-mosquito')}
          >
            <img className="farm-mosquito-body" src={FARM_ASSET_URLS['icon-mosquito']} alt="" />
            <img className="farm-mosquito-wings" src={FARM_ASSET_URLS['icon-mosquito']} alt="" />
          </button>
        )
      })}
      {Array.from({ length: hazards.poop }, (_, index) => (
        <button
          key={`p-${index}`}
          className="farm-pasture-hazard farm-pasture-poop"
          data-hazard="poop"
          type="button"
          style={{ left: POOP_ANCHORS[index].x, top: POOP_ANCHORS[index].y }}
          aria-label={t('sweepPoop')}
          disabled={busy || poop >= 999}
          onClick={() => onClear('sweep-poop')}
        >
          <img src={FARM_ASSET_URLS['icon-poop']} alt="" />
        </button>
      ))}
    </>
  )
}

export { FarmPastureHazards }
