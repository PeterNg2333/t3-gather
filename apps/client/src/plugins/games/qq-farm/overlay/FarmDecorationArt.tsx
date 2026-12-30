import type { CSSProperties } from 'react'
import { FARM_ASSET_URLS } from '../assets.manifest.ts'
import type { DecorationId } from '../model/types.ts'
import {
  DECORATION_EFFECTS,
  WINDMILL_ART,
  type DecorationEffect,
} from './decoration-effects.catalog.ts'

interface EffectStageProps {
  layer: 'behind' | 'front'
  effects: readonly DecorationEffect[]
}

const effectStyle = (effect: DecorationEffect): CSSProperties =>
  ({
    '--fx-x': effect.x,
    '--fx-y': effect.y,
    '--fx-size': effect.size,
    '--fx-ratio': effect.ratio ?? 1,
    '--fx-dx': effect.dx ?? 0,
    '--fx-dy': effect.dy ?? 0,
    '--fx-rise': effect.rise ?? 0,
    '--fx-color': effect.color ?? '#fff',
    '--fx-duration': `${effect.duration}s`,
    '--fx-delay': `${effect.delay}s`,
  }) as CSSProperties

const EffectStage = ({ layer, effects }: EffectStageProps) => (
  <i className="farm-decor-stage" data-layer={layer} aria-hidden="true">
    {effects.map((effect) => (
      <i
        key={`${effect.kind}:${effect.x}:${effect.y}:${effect.delay}`}
        className="farm-decor-fx"
        data-fx={effect.kind}
        style={effectStyle(effect)}
      />
    ))}
  </i>
)

const FarmDecorationArt = ({ id }: { id: DecorationId }) => {
  const { behind, front } = DECORATION_EFFECTS[id]
  const windmill = id === 'windmill'
  return (
    <>
      <EffectStage layer="behind" effects={behind} />
      <img src={windmill ? WINDMILL_ART.tower : FARM_ASSET_URLS[`decoration-${id}`]} alt="" />
      {windmill && (
        <i className="farm-decor-stage" data-layer="sails" aria-hidden="true">
          <i className="farm-decor-sails">
            <img src={WINDMILL_ART.sails} alt="" />
          </i>
        </i>
      )}
      <EffectStage layer="front" effects={front} />
    </>
  )
}

export { FarmDecorationArt }
