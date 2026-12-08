import type { FxPalette } from './fx.types.ts'

const FX_PIECES = [
  'pillar',
  'ringHalo',
  'magicCircle',
  'burst',
  'projectile',
  'orbit',
  'rain',
  'drop',
  'flyAcross',
  'aura',
  'summon',
  'wings',
  'crest',
  'sparkle',
] as const

const FX_MOTIFS = [
  'none',
  'runes',
  'rings',
  'cardSuits',
  'stars',
  'snowflakes',
  'petals',
  'hearts',
  'leaves',
  'flames',
  'bubbles',
  'feathers',
  'notes',
  'gifts',
] as const

const FX_SPRITES = [
  'none',
  'card',
  'gift',
  'tree',
  'sleigh',
  'star',
  'snowflake',
  'petal',
  'lantern',
  'firework',
  'feather',
  'crystal',
  'heart',
  'balloon',
  'bird',
  'snowman',
] as const

const FX_ELEMENTS = [
  'fire',
  'water',
  'snow',
  'light',
  'shadow',
  'nature',
  'arcane',
  'neutral',
] as const
const SKILL_KINDS = ['attack', 'defence', 'buff', 'debuff'] as const
const SKILL_SHAPES = ['single', 'line', 'cone', 'circle', 'self'] as const
const SKILL_DELIVERIES = [
  'projectile',
  'instant',
  'fromSky',
  'groundBurst',
  'pillar',
  'orbit',
] as const
const SKILL_STATUSES = [
  'none',
  'knockback',
  'shield',
  'guard',
  'haste',
  'slow',
  'freeze',
  'silence',
] as const
const SKILL_STACKING = ['refresh', 'ignore'] as const
const SKILL_DAMAGE_TEXTS = ['starburst', 'plain', 'crit', 'none'] as const

const FX_ANCHORS = ['caster', 'target', 'screen'] as const
const FX_DEPTHS = ['ground', 'body', 'overhead', 'sky'] as const
const FX_MOTIONS = [
  'static',
  'rise',
  'fall',
  'arc',
  'line',
  'orbit',
  'spiral',
  'pulse',
  'sweep',
] as const
const FX_COLOR_SLOTS = ['primary', 'secondary', 'glow'] as const
const FX_BLENDS = ['add', 'normal'] as const
const FX_GRADIENTS = ['none', 'radial', 'vertical'] as const

const FX_LIMITS = {
  payloadMaxBytes: 16_000,
  promptMax: 280,
  nameMax: 32,
  nameFallback: 'Untitled',
  effectLayersMax: 6,
  effectDurationMs: { min: 500, max: 10_000 },
  layerDurationMinMs: 100,
  scale: { min: 0.25, max: 4 },
  count: { min: 1, max: 24 },
  spin: { min: -2, max: 2 },
  intensityMax: 2,
  hintsMax: 8,
} as const

const SKILL_LIMITS = {
  flavorMax: 120,
  rangeTiles: { min: 0, max: 8 },
  radiusTiles: { min: 0, max: 3 },
  castMs: { min: 0, max: 1500 },
  hits: { min: 1, max: 5 },
  tickMs: { min: 200, max: 1000 },
  damage: { min: 0, max: 30 },
  totalDamageMax: 60,
  cooldownMs: { min: 4000, max: 20_000 },
  statusStepMs: 100,
  phaseMs: 3000,
  phaseLayersMax: 3,
  layersMax: 7,
  powerMax: 120,
  powerPerSecond: 8,
  saveCooldownMs: 600_000,
} as const

const SKILL_STATUS_LIMITS: Readonly<
  Record<
    (typeof SKILL_STATUSES)[number],
    { magnitude: { min: number; max: number }; durationMs: { min: number; max: number } }
  >
> = {
  none: { magnitude: { min: 0, max: 0 }, durationMs: { min: 0, max: 0 } },
  knockback: { magnitude: { min: 1, max: 3 }, durationMs: { min: 0, max: 0 } },
  shield: { magnitude: { min: 1, max: 40 }, durationMs: { min: 100, max: 6000 } },
  guard: { magnitude: { min: 1, max: 30 }, durationMs: { min: 100, max: 6000 } },
  haste: { magnitude: { min: 1, max: 30 }, durationMs: { min: 100, max: 6000 } },
  slow: { magnitude: { min: 1, max: 40 }, durationMs: { min: 100, max: 3000 } },
  freeze: { magnitude: { min: 0, max: 0 }, durationMs: { min: 100, max: 1500 } },
  silence: { magnitude: { min: 0, max: 0 }, durationMs: { min: 100, max: 2000 } },
}

const SKILL_STATUS_BY_KIND: Readonly<
  Record<(typeof SKILL_KINDS)[number], readonly (typeof SKILL_STATUSES)[number][]>
> = {
  attack: ['none', 'knockback'],
  defence: ['none', 'shield', 'guard'],
  buff: ['none', 'haste'],
  debuff: ['none', 'slow', 'freeze', 'silence'],
}

const SKILL_ELEMENT_PALETTES: Readonly<Record<(typeof FX_ELEMENTS)[number], FxPalette>> = {
  fire: { primary: '#ff6a2a', secondary: '#ffc23a', glow: '#fff0b0', gradient: 'radial' },
  water: { primary: '#3aa0ff', secondary: '#9be0ff', glow: '#e8f8ff', gradient: 'radial' },
  snow: { primary: '#bfe6ff', secondary: '#ffffff', glow: '#f2fbff', gradient: 'vertical' },
  light: { primary: '#ffe27a', secondary: '#fff7c8', glow: '#ffffff', gradient: 'radial' },
  shadow: { primary: '#7a4bd6', secondary: '#2a1650', glow: '#d6b8ff', gradient: 'radial' },
  nature: { primary: '#4cc860', secondary: '#b8f06a', glow: '#eaffd0', gradient: 'vertical' },
  arcane: { primary: '#c04bff', secondary: '#6a7bff', glow: '#f0d6ff', gradient: 'radial' },
  neutral: { primary: '#ffd24a', secondary: '#ff7ab8', glow: '#fff3b0', gradient: 'radial' },
}

const FX_RUNTIME = {
  maxConcurrentEffects: 3,
  maxQueuedEffects: 3,
  maxParticlesPerEffect: 120,
  maxSpritesPerEffect: 24,
  maxEmittersPerEffect: 6,
  maxParticlesGlobal: 400,
  lowFps: 40,
  lowFpsFactor: 0.5,
  flashMinGapMs: 400,
  referenceViewportArea: 1280 * 720,
  minViewportFactor: 0.4,
  endGraceMs: 500,
} as const

const FX_TIMING = {
  attemptTimeoutMs: 95_000,
  attempts: 2,
} as const

const FX_DEFAULT_PALETTE: FxPalette = {
  primary: '#ffd24a',
  secondary: '#ff7ab8',
  glow: '#fff3b0',
  gradient: 'radial',
}

export {
  FX_ANCHORS,
  FX_ELEMENTS,
  SKILL_DAMAGE_TEXTS,
  SKILL_DELIVERIES,
  SKILL_ELEMENT_PALETTES,
  SKILL_KINDS,
  SKILL_LIMITS,
  SKILL_SHAPES,
  SKILL_STACKING,
  SKILL_STATUS_BY_KIND,
  SKILL_STATUS_LIMITS,
  SKILL_STATUSES,
  FX_BLENDS,
  FX_COLOR_SLOTS,
  FX_DEFAULT_PALETTE,
  FX_DEPTHS,
  FX_GRADIENTS,
  FX_LIMITS,
  FX_MOTIFS,
  FX_MOTIONS,
  FX_PIECES,
  FX_RUNTIME,
  FX_SPRITES,
  FX_TIMING,
}
