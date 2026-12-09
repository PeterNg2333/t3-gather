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
  'groundCrack',
  'slash',
  'vortex',
  'swirl',
  'orb',
  'eruption',
  'lightning',
  'shockwave',
  'beam',
  'meteor',
  'spikes',
  'cross',
  'cone',
  'claw',
  'blades',
  'fissure',
  'explosion',
  'puddle',
  'chains',
  'barrier',
  'implode',
  'vines',
  'smoke',
  'rays',
  'portal',
  'wave',
  'wisps',
  'confetti',
  'rainbow',
  'cloud',
  'speedLines',
  'heal',
  'spotlight',
  'glitch',
  'bubbles',
  'notes',
  'coins',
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
  'custom1',
  'custom2',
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
  FX_PIECES,
  FX_MOTIFS,
  FX_SPRITES,
  FX_ELEMENTS,
  FX_ANCHORS,
  FX_DEPTHS,
  FX_MOTIONS,
  FX_COLOR_SLOTS,
  FX_BLENDS,
  FX_GRADIENTS,
  FX_LIMITS,
  FX_RUNTIME,
  FX_TIMING,
  FX_DEFAULT_PALETTE,
}
