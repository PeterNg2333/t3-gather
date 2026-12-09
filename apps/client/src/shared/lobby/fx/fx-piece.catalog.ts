import type { FxPiece } from './fx.types.ts'

const FX_THEMES = [
  'fire',
  'water',
  'ice',
  'lightning',
  'wind',
  'earth',
  'nature',
  'poison',
  'light',
  'holy',
  'dark',
  'arcane',
  'cosmic',
  'tech',
  'heal',
  'shield',
  'speed',
  'power',
  'combat',
  'anger',
  'sadness',
  'joy',
  'love',
  'surprise',
  'calm',
  'sleep',
  'party',
  'music',
  'money',
  'weather',
  'sport',
  'animal',
  'spooky',
  'cute',
  'royal',
  'winter',
  'victory',
  'mystery',
] as const

const FX_PIECE_GROUPS = ['ground', 'body', 'overhead', 'sky', 'screen', 'sprite'] as const

type FxTheme = (typeof FX_THEMES)[number]
type FxPieceGroup = (typeof FX_PIECE_GROUPS)[number]

interface FxPieceEntry {
  group: FxPieceGroup
  look: string
  themes: readonly FxTheme[]
}

const FX_PIECE_CATALOG: Readonly<Record<FxPiece, FxPieceEntry>> = {
  pillar: {
    group: 'body',
    look: 'columns of light rise from the floor',
    themes: ['light', 'holy', 'power', 'victory', 'arcane'],
  },
  ringHalo: {
    group: 'ground',
    look: 'thin rings expand and fade, rise with motion "rise"',
    themes: ['arcane', 'calm', 'holy', 'heal', 'cosmic', 'music', 'shield'],
  },
  magicCircle: {
    group: 'ground',
    look: 'rotating glyph circle; only for rituals, seals and summoning',
    themes: ['arcane', 'mystery', 'royal'],
  },
  burst: {
    group: 'body',
    look: 'starburst flash with flying sparks',
    themes: ['surprise', 'power', 'joy', 'combat', 'light'],
  },
  projectile: {
    group: 'sprite',
    look: 'the chosen sprite or custom picture flies from caster to target',
    themes: ['combat', 'sport', 'love', 'party'],
  },
  orbit: {
    group: 'sprite',
    look: 'the chosen sprite circles the body',
    themes: ['cosmic', 'love', 'cute', 'shield', 'animal'],
  },
  rain: {
    group: 'sprite',
    look: 'many copies of the chosen sprite fall from above',
    themes: ['weather', 'winter', 'party', 'money', 'love'],
  },
  drop: {
    group: 'sprite',
    look: 'a few large copies of the sprite drop and bounce',
    themes: ['surprise', 'cute', 'party'],
  },
  flyAcross: {
    group: 'sprite',
    look: 'the chosen sprite flies across the whole screen',
    themes: ['animal', 'winter', 'party', 'joy'],
  },
  aura: {
    group: 'body',
    look: 'soft pulsing glow around the body',
    themes: ['calm', 'power', 'holy', 'heal', 'love', 'shield'],
  },
  summon: {
    group: 'sprite',
    look: 'copies of the sprite pop in beside the anchor and bob',
    themes: ['arcane', 'animal', 'cute', 'party', 'nature'],
  },
  wings: {
    group: 'overhead',
    look: 'a pair of flapping wings on the back',
    themes: ['holy', 'royal', 'animal', 'victory', 'dark'],
  },
  crest: {
    group: 'overhead',
    look: 'the chosen sprite floats and glows above the head',
    themes: ['royal', 'victory', 'joy', 'cute', 'money'],
  },
  sparkle: {
    group: 'body',
    look: 'small twinkling stars around the body',
    themes: ['cute', 'joy', 'light', 'cosmic', 'love', 'money'],
  },
  groundCrack: {
    group: 'ground',
    look: 'glowing cracks split the floor',
    themes: ['earth', 'anger', 'power', 'combat', 'lightning'],
  },
  slash: {
    group: 'body',
    look: 'crescent blade streaks; motion "sweep" fans them',
    themes: ['combat', 'speed', 'anger', 'wind', 'sport'],
  },
  vortex: {
    group: 'body',
    look: 'a spinning tornado of stacked rings',
    themes: ['wind', 'water', 'weather', 'power', 'arcane'],
  },
  swirl: {
    group: 'ground',
    look: 'a flat spiral spinning on the floor',
    themes: ['fire', 'arcane', 'dark', 'water', 'mystery'],
  },
  orb: {
    group: 'body',
    look: 'a sphere around the body; "normal" + dark colour = prison, "add" = bubble',
    themes: ['dark', 'shield', 'arcane', 'cosmic', 'water'],
  },
  eruption: {
    group: 'ground',
    look: 'flame spikes burst in a row to the target, a ring with motion "orbit"',
    themes: ['fire', 'earth', 'anger', 'power', 'combat'],
  },
  lightning: {
    group: 'sky',
    look: 'jagged bolts strike down from the sky',
    themes: ['lightning', 'weather', 'anger', 'power', 'tech'],
  },
  shockwave: {
    group: 'ground',
    look: 'a thick wave spreads fast across the floor',
    themes: ['power', 'earth', 'combat', 'surprise', 'sport', 'music'],
  },
  beam: {
    group: 'body',
    look: 'a laser from caster to target',
    themes: ['tech', 'cosmic', 'light', 'combat', 'holy'],
  },
  meteor: {
    group: 'sky',
    look: 'burning rocks fall and blast on landing',
    themes: ['fire', 'cosmic', 'earth', 'power', 'anger'],
  },
  spikes: {
    group: 'ground',
    look: 'sharp spikes in a ring, or in a line toward the target',
    themes: ['ice', 'earth', 'winter', 'combat', 'nature'],
  },
  cross: {
    group: 'ground',
    look: 'an X-shaped strike mark',
    themes: ['combat', 'speed', 'holy', 'anger'],
  },
  cone: {
    group: 'body',
    look: 'a wedge blast from the front of the caster',
    themes: ['fire', 'ice', 'wind', 'combat', 'power'],
  },
  claw: {
    group: 'body',
    look: 'three claw marks',
    themes: ['animal', 'anger', 'combat', 'spooky'],
  },
  blades: {
    group: 'sky',
    look: 'swords plunge into the floor in a ring',
    themes: ['combat', 'royal', 'power', 'holy'],
  },
  fissure: {
    group: 'ground',
    look: 'one crack line runs to the target',
    themes: ['earth', 'anger', 'lightning', 'dark'],
  },
  explosion: {
    group: 'body',
    look: 'a starburst core with flying cloud puffs',
    themes: ['fire', 'power', 'surprise', 'party', 'anger'],
  },
  puddle: {
    group: 'ground',
    look: 'a lingering pool of poison, ice, lava or water',
    themes: ['poison', 'water', 'ice', 'sadness', 'spooky'],
  },
  chains: {
    group: 'body',
    look: 'chains close in and bind the target',
    themes: ['dark', 'arcane', 'combat', 'royal'],
  },
  barrier: {
    group: 'body',
    look: 'a hexagon shield dome',
    themes: ['shield', 'tech', 'holy', 'calm'],
  },
  implode: {
    group: 'body',
    look: 'sparks are pulled inward, then a flash',
    themes: ['cosmic', 'dark', 'arcane', 'mystery', 'power'],
  },
  vines: {
    group: 'ground',
    look: 'thorny vines grow up around the anchor',
    themes: ['nature', 'poison', 'spooky', 'calm'],
  },
  smoke: {
    group: 'body',
    look: 'rising smoke puffs',
    themes: ['fire', 'poison', 'mystery', 'spooky', 'sadness'],
  },
  rays: {
    group: 'sky',
    look: 'god rays shine down on the anchor',
    themes: ['holy', 'light', 'victory', 'calm', 'royal'],
  },
  portal: {
    group: 'body',
    look: 'a vertical rift opens and closes',
    themes: ['arcane', 'cosmic', 'mystery', 'tech', 'dark'],
  },
  wave: {
    group: 'ground',
    look: 'a water crest rolls toward the target',
    themes: ['water', 'weather', 'sport', 'calm'],
  },
  wisps: {
    group: 'body',
    look: 'floating spirit flames',
    themes: ['spooky', 'mystery', 'fire', 'dark', 'calm'],
  },
  confetti: {
    group: 'body',
    look: 'colourful paper bits burst up and flutter down',
    themes: ['party', 'joy', 'victory', 'surprise', 'love'],
  },
  rainbow: {
    group: 'overhead',
    look: 'a rainbow arch over the head (fixed rainbow colours)',
    themes: ['weather', 'joy', 'cute', 'love', 'calm'],
  },
  cloud: {
    group: 'sky',
    look: 'a cloud above the head with falling drops',
    themes: ['weather', 'sadness', 'water', 'sleep', 'winter'],
  },
  speedLines: {
    group: 'body',
    look: 'motion streaks past the body; negative spin flips direction',
    themes: ['speed', 'sport', 'wind', 'combat'],
  },
  heal: {
    group: 'body',
    look: 'plus signs rise and fade',
    themes: ['heal', 'holy', 'calm', 'nature'],
  },
  spotlight: {
    group: 'sky',
    look: 'a stage spotlight shines on the anchor',
    themes: ['party', 'music', 'victory', 'royal', 'surprise'],
  },
  glitch: {
    group: 'body',
    look: 'flickering digital blocks',
    themes: ['tech', 'mystery', 'spooky', 'surprise'],
  },
  bubbles: {
    group: 'body',
    look: 'bubbles float up and sway',
    themes: ['water', 'cute', 'calm', 'sleep', 'joy'],
  },
  notes: {
    group: 'overhead',
    look: 'music notes float up and sway',
    themes: ['music', 'joy', 'party', 'love', 'sleep'],
  },
  coins: {
    group: 'body',
    look: 'spinning coins pop out and bounce on the floor',
    themes: ['money', 'victory', 'joy', 'party', 'royal'],
  },
}

export { FX_PIECE_CATALOG, FX_PIECE_GROUPS, FX_THEMES }
export type { FxPieceEntry, FxPieceGroup, FxTheme }
