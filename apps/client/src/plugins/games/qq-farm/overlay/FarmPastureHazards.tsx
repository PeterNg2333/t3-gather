import type { CSSProperties } from 'react'
import { FARM_ASSET_URLS } from '../assets.manifest.ts'
import type { pastureHazards } from '../model/pasture.helper.ts'
import { mosquitoPresentation, poopPresentation } from '../scene/farm-world.helper.ts'
import type { PastureEffect, PastureEffects } from './pasture-effect.hooks.ts'
import { useFarmLocale } from './locale.context.ts'

interface FarmPastureHazardsProps {
  hazards: ReturnType<typeof pastureHazards>
  busy: boolean
  poop: number
  effects: PastureEffects
}
const EFFECT_TOOL = {
  'sweep-poop': 'tool-broom',
  'swat-mosquito': 'tool-swatter',
  'collect-pasture': 'basket',
  'collect-all-pasture': 'basket',
  'harvest-animal': 'basket',
} as const satisfies Record<PastureEffect['type'], keyof typeof FARM_ASSET_URLS>

const FarmPastureHazards = ({ hazards, busy, poop, effects }: FarmPastureHazardsProps) => {
  const { t } = useFarmLocale()
  const blocked = busy || effects.pending
  return (
    <>
      {effects.slots('swat-mosquito', hazards.mosquitoes).map((index) => {
        const flight = mosquitoPresentation(index)
        return (
          <button
            key={`m-${index}`}
            className="farm-pasture-hazard farm-pasture-mosquito"
            data-hazard="mosquito"
            data-hazard-index={index}
            data-clearing={effects.clearing('swat-mosquito', index)}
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
            disabled={blocked}
            onClick={(event) => effects.clearHazard('swat-mosquito', index, event.currentTarget)}
          >
            <img className="farm-mosquito-body" src={FARM_ASSET_URLS['icon-mosquito']} alt="" />
            <img className="farm-mosquito-wings" src={FARM_ASSET_URLS['icon-mosquito']} alt="" />
          </button>
        )
      })}
      {effects.slots('sweep-poop', hazards.poop).map((index) => {
        const spot = poopPresentation(index)
        return (
          <button
            key={`p-${index}`}
            className="farm-pasture-hazard farm-pasture-poop"
            data-hazard="poop"
            data-hazard-index={index}
            data-clearing={effects.clearing('sweep-poop', index)}
            type="button"
            style={{ left: spot.x, top: spot.y }}
            aria-label={t('sweepPoop')}
            disabled={blocked || poop >= 999}
            onClick={(event) => effects.clearHazard('sweep-poop', index, event.currentTarget)}
          >
            <img src={FARM_ASSET_URLS['icon-poop']} alt="" />
          </button>
        )
      })}
    </>
  )
}

const FarmPastureEffect = ({ effect }: { effect: PastureEffect | null }) =>
  effect?.points.map((position, index) => (
    <span
      key={`${effect.key}-${index}`}
      className="farm-pasture-action-effect"
      data-effect={effect.type}
      style={{ left: position.x, top: position.y }}
      aria-hidden="true"
    >
      <img src={FARM_ASSET_URLS[EFFECT_TOOL[effect.type]]} alt="" />
      <i>✦</i>
      <i>✦</i>
      <i>✦</i>
    </span>
  )) ?? null

export { FarmPastureHazards, FarmPastureEffect }
