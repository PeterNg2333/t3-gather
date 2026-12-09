import type {
  FxMotif,
  FxElement,
  FxIntensity,
  FxPalette,
  FxLayer,
  FxPicture,
} from '@/shared/lobby/fx/fx.types.ts'

type SkillKind = 'attack' | 'defence' | 'buff' | 'debuff'

type SkillShape = 'single' | 'line' | 'cone' | 'circle' | 'self'

type SkillDelivery = 'projectile' | 'instant' | 'fromSky' | 'groundBurst' | 'pillar' | 'orbit'

type SkillStatusType =
  'none' | 'knockback' | 'shield' | 'guard' | 'haste' | 'slow' | 'freeze' | 'silence'

type SkillStacking = 'refresh' | 'ignore'

type SkillDamageText = 'starburst' | 'plain' | 'crit' | 'none'

type SkillRarity = 'common' | 'rare' | 'epic' | 'legendary'

interface SkillStatus {
  type: SkillStatusType
  magnitude: number
  durationMs: number
}

interface SkillPhases {
  windup: FxLayer[]
  impact: FxLayer[]
  linger: FxLayer[]
}

interface SkillSpec {
  v: 1
  kind: 'skill'
  name: string
  flavor: string
  skillKind: SkillKind
  element: FxElement
  shape: SkillShape
  rangeTiles: number
  radiusTiles: number
  delivery: SkillDelivery
  castMs: number
  hits: number
  tickMs: number
  damage: number
  status: SkillStatus
  stacking: SkillStacking
  cooldownMs: number
  palette: FxPalette
  damageText: SkillDamageText
  statusIcon: FxMotif
  shake: FxIntensity
  flash: FxIntensity
  phases: SkillPhases
  pictures?: FxPicture[]
}

interface SkillDoc {
  revision: number
  generatedAt: number
  spec: SkillSpec
}

type SkillVisual = Pick<SkillSpec, 'palette' | 'shake' | 'flash' | 'phases' | 'pictures'>

type SkillEffect = Omit<SkillSpec, keyof SkillVisual>

type StoredSkillSpec = Omit<SkillSpec, 'phases' | 'pictures'> & {
  phases: string
  pictures?: string
}

interface StoredSkillDoc extends Omit<SkillDoc, 'spec'> {
  spec: StoredSkillSpec
}

export type {
  SkillKind,
  SkillShape,
  SkillDelivery,
  SkillStatusType,
  SkillStacking,
  SkillDamageText,
  SkillRarity,
  SkillStatus,
  SkillPhases,
  SkillSpec,
  SkillEffect,
  SkillVisual,
  SkillDoc,
  StoredSkillSpec,
  StoredSkillDoc,
}
