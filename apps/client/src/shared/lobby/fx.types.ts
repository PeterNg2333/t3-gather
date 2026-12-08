type HexColor = `#${string}`

type FxPiece =
  | 'pillar'
  | 'ringHalo'
  | 'magicCircle'
  | 'burst'
  | 'projectile'
  | 'orbit'
  | 'rain'
  | 'drop'
  | 'flyAcross'
  | 'aura'
  | 'summon'
  | 'wings'
  | 'crest'
  | 'sparkle'

type FxMotif =
  | 'none'
  | 'runes'
  | 'rings'
  | 'cardSuits'
  | 'stars'
  | 'snowflakes'
  | 'petals'
  | 'hearts'
  | 'leaves'
  | 'flames'
  | 'bubbles'
  | 'feathers'
  | 'notes'
  | 'gifts'

type FxSprite =
  | 'none'
  | 'card'
  | 'gift'
  | 'tree'
  | 'sleigh'
  | 'star'
  | 'snowflake'
  | 'petal'
  | 'lantern'
  | 'firework'
  | 'feather'
  | 'crystal'
  | 'heart'
  | 'balloon'
  | 'bird'
  | 'snowman'

type FxElement = 'fire' | 'water' | 'snow' | 'light' | 'shadow' | 'nature' | 'arcane' | 'neutral'
type FxAnchor = 'caster' | 'target' | 'screen'
type FxDepth = 'ground' | 'body' | 'overhead' | 'sky'
type FxMotion = 'static' | 'rise' | 'fall' | 'arc' | 'line' | 'orbit' | 'spiral' | 'pulse' | 'sweep'
type FxColorSlot = 'primary' | 'secondary' | 'glow'
type FxBlend = 'add' | 'normal'
type FxGradient = 'none' | 'radial' | 'vertical'
type FxIntensity = 0 | 1 | 2

interface FxPalette {
  primary: HexColor
  secondary: HexColor
  glow: HexColor
  gradient: FxGradient
}

interface FxLayer {
  piece: FxPiece
  anchor: FxAnchor
  depth: FxDepth
  motion: FxMotion
  motif: FxMotif
  sprite: FxSprite
  color: FxColorSlot
  blend: FxBlend
  scale: number
  count: number
  startMs: number
  durationMs: number
  spin: number
}

interface EffectSpec {
  v: 1
  kind: 'effect'
  name: string
  palette: FxPalette
  durationMs: number
  shake: FxIntensity
  flash: FxIntensity
  layers: FxLayer[]
}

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
}

interface SkillDoc {
  revision: number
  generatedAt: number
  spec: SkillSpec
}

export type {
  EffectSpec,
  FxElement,
  SkillDamageText,
  SkillDelivery,
  SkillDoc,
  SkillKind,
  SkillPhases,
  SkillRarity,
  SkillShape,
  SkillSpec,
  SkillStacking,
  SkillStatus,
  SkillStatusType,
  FxAnchor,
  FxBlend,
  FxColorSlot,
  FxDepth,
  FxGradient,
  FxIntensity,
  FxLayer,
  FxMotif,
  FxMotion,
  FxPalette,
  FxPiece,
  FxSprite,
  HexColor,
}
