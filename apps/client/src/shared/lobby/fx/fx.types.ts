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
  | 'groundCrack'
  | 'slash'
  | 'vortex'
  | 'swirl'
  | 'orb'
  | 'eruption'
  | 'lightning'
  | 'shockwave'
  | 'beam'
  | 'meteor'
  | 'spikes'
  | 'cross'
  | 'cone'
  | 'claw'
  | 'blades'
  | 'fissure'
  | 'explosion'
  | 'puddle'
  | 'chains'
  | 'barrier'
  | 'implode'
  | 'vines'
  | 'smoke'
  | 'rays'
  | 'portal'
  | 'wave'
  | 'wisps'
  | 'confetti'
  | 'rainbow'
  | 'cloud'
  | 'speedLines'
  | 'heal'
  | 'spotlight'
  | 'glitch'
  | 'bubbles'
  | 'notes'
  | 'coins'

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
  | 'custom1'
  | 'custom2'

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

interface FxPicture {
  size: number
  colors: HexColor[]
  rows: string[]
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
  pictures?: FxPicture[]
}

export type {
  HexColor,
  FxPiece,
  FxMotif,
  FxSprite,
  FxElement,
  FxAnchor,
  FxDepth,
  FxMotion,
  FxColorSlot,
  FxBlend,
  FxGradient,
  FxIntensity,
  FxPalette,
  FxLayer,
  FxPicture,
  EffectSpec,
}
