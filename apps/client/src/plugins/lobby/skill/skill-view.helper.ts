import { clipRange, type WalkableCheck } from '@/engine/skill/skill-area.helper.ts'
import type { FxAim } from '@/engine/types.ts'
import type { SkillSpec } from '@/shared/lobby/skill/skill.types.ts'
import type { SkillCastView } from '@/plugins/lobby/types.ts'

const SKILL_VIEW = { markTailMs: 300 } as const

const skillAim = (spec: SkillSpec, cast: SkillCastView, walkable: WalkableCheck): FxAim => {
  if (spec.shape === 'self') return { target: { x: cast.x, y: cast.y }, area: null }
  const reach = clipRange(cast, cast.a, spec.rangeTiles, walkable)
  const radians = (cast.a * Math.PI) / 180
  return {
    target: { x: cast.x + Math.cos(radians) * reach, y: cast.y + Math.sin(radians) * reach },
    area: {
      shape: spec.shape,
      angleDeg: cast.a,
      reachTiles: reach,
      radiusTiles: spec.radiusTiles,
      durationMs: spec.castMs + (spec.hits - 1) * spec.tickMs + SKILL_VIEW.markTailMs,
    },
  }
}

export { SKILL_VIEW, skillAim }
