import type { GenerationKind, JsonObject, RunT3, T3ErrorCode, T3RunOptions } from '#types'

type GradientKind = 'none' | 'radial' | 'vertical'
type PieceKind =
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
type AnchorKind = 'caster' | 'target' | 'screen'
type DepthKind = 'ground' | 'body' | 'overhead' | 'sky'
type MotionKind =
  'static' | 'rise' | 'fall' | 'arc' | 'line' | 'orbit' | 'spiral' | 'pulse' | 'sweep'
type MotifKind =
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
type SpriteKind =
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
type ColorRole = 'primary' | 'secondary' | 'glow'
type BlendKind = 'add' | 'normal'
type SkillKind = 'attack' | 'defence' | 'buff' | 'debuff'
type ElementKind = 'fire' | 'water' | 'snow' | 'light' | 'shadow' | 'nature' | 'arcane' | 'neutral'
type ShapeKind = 'single' | 'line' | 'cone' | 'circle' | 'self'
type DeliveryKind = 'projectile' | 'instant' | 'fromSky' | 'groundBurst' | 'pillar' | 'orbit'
type StatusKind =
  'none' | 'knockback' | 'shield' | 'guard' | 'haste' | 'slow' | 'freeze' | 'silence'
type StackingKind = 'refresh' | 'ignore'
type DamageTextKind = 'starburst' | 'plain' | 'crit' | 'none'

interface PalettePayload extends JsonObject {
  readonly primary: string
  readonly secondary: string
  readonly glow: string
  readonly gradient: GradientKind
}

interface LayerPayload extends JsonObject {
  readonly piece: PieceKind
  readonly anchor: AnchorKind
  readonly depth: DepthKind
  readonly motion: MotionKind
  readonly motif: MotifKind
  readonly sprite: SpriteKind
  readonly color: ColorRole
  readonly blend: BlendKind
  readonly scale: number
  readonly count: number
  readonly startMs: number
  readonly durationMs: number
  readonly spin: number
}

interface PicturePayload extends JsonObject {
  readonly size: number
  readonly colors: readonly string[]
  readonly rows: readonly string[]
}

interface EffectSpecPayload extends JsonObject {
  readonly v: 1
  readonly kind: 'effect'
  readonly name: string
  readonly palette: PalettePayload
  readonly durationMs: number
  readonly shake: number
  readonly flash: number
  readonly layers: readonly LayerPayload[]
  readonly pictures: readonly PicturePayload[]
}

interface SkillStatusPayload extends JsonObject {
  readonly type: StatusKind
  readonly magnitude: number
  readonly durationMs: number
}

interface SkillPhasesPayload extends JsonObject {
  readonly windup: readonly LayerPayload[]
  readonly impact: readonly LayerPayload[]
  readonly linger: readonly LayerPayload[]
}

interface SkillSpecPayload extends JsonObject {
  readonly v: 1
  readonly kind: 'skill'
  readonly name: string
  readonly flavor: string
  readonly skillKind: SkillKind
  readonly element: ElementKind
  readonly shape: ShapeKind
  readonly rangeTiles: number
  readonly radiusTiles: number
  readonly delivery: DeliveryKind
  readonly castMs: number
  readonly hits: number
  readonly tickMs: number
  readonly damage: number
  readonly status: SkillStatusPayload
  readonly stacking: StackingKind
  readonly cooldownMs: number
  readonly palette: PalettePayload
  readonly damageText: DamageTextKind
  readonly statusIcon: MotifKind
  readonly shake: number
  readonly flash: number
  readonly phases: SkillPhasesPayload
  readonly pictures: readonly PicturePayload[]
}

type SimulatorScenario =
  | { readonly mode: 'valid'; readonly fenced?: boolean }
  | { readonly mode: 'repair'; readonly firstOutput: JsonObject }
  | { readonly mode: 'error'; readonly code: T3ErrorCode }
  | { readonly mode: 'incomplete' }
  | { readonly mode: 'prose'; readonly text: string }

interface SimulatorCallRecord {
  readonly kind: GenerationKind
  readonly hasRepairHints: boolean
  readonly args: readonly string[]
  readonly timeoutMs: number
}

const SAMPLE_EFFECT: EffectSpecPayload = {
  v: 1,
  kind: 'effect',
  name: 'Cafe Fireworks',
  palette: { primary: '#ff7a45', secondary: '#ffd666', glow: '#fff2b2', gradient: 'radial' },
  durationMs: 3200,
  shake: 1,
  flash: 1,
  layers: [
    {
      piece: 'ringHalo',
      anchor: 'caster',
      depth: 'ground',
      motion: 'pulse',
      motif: 'stars',
      sprite: 'none',
      color: 'secondary',
      blend: 'add',
      scale: 1.1,
      count: 6,
      startMs: 0,
      durationMs: 900,
      spin: 0.4,
    },
    {
      piece: 'burst',
      anchor: 'caster',
      depth: 'sky',
      motion: 'rise',
      motif: 'stars',
      sprite: 'firework',
      color: 'primary',
      blend: 'add',
      scale: 1.4,
      count: 10,
      startMs: 400,
      durationMs: 2200,
      spin: 0.8,
    },
    {
      piece: 'rain',
      anchor: 'caster',
      depth: 'overhead',
      motion: 'static',
      motif: 'none',
      sprite: 'custom1',
      color: 'primary',
      blend: 'normal',
      scale: 1,
      count: 8,
      startMs: 800,
      durationMs: 2000,
      spin: 0,
    },
  ],
  pictures: [
    {
      size: 10,
      colors: ['#3b2314', '#ffffff', '#8b5a2b', '#d9d9d9'],
      rows: [
        '..4..4....',
        '...4..4...',
        '11111111..',
        '13333331..',
        '122222211.',
        '12222221.1',
        '12222221.1',
        '122222211.',
        '.1222221..',
        '..11111...',
      ],
    },
  ],
}

const SAMPLE_SKILL: SkillSpecPayload = {
  v: 1,
  kind: 'skill',
  name: 'Frost Ring',
  flavor: 'Chills rivals who step too close.',
  skillKind: 'debuff',
  element: 'snow',
  shape: 'circle',
  rangeTiles: 4,
  radiusTiles: 2,
  delivery: 'groundBurst',
  castMs: 300,
  hits: 1,
  tickMs: 200,
  damage: 12,
  status: { type: 'slow', magnitude: 30, durationMs: 2000 },
  stacking: 'refresh',
  cooldownMs: 8000,
  palette: { primary: '#5cdbd3', secondary: '#91d5ff', glow: '#e6fffb', gradient: 'radial' },
  damageText: 'plain',
  statusIcon: 'snowflakes',
  shake: 1,
  flash: 0,
  phases: {
    windup: [
      {
        piece: 'magicCircle',
        anchor: 'caster',
        depth: 'ground',
        motion: 'static',
        motif: 'snowflakes',
        sprite: 'none',
        color: 'secondary',
        blend: 'add',
        scale: 1,
        count: 4,
        startMs: 0,
        durationMs: 500,
        spin: 0.5,
      },
    ],
    impact: [
      {
        piece: 'burst',
        anchor: 'target',
        depth: 'body',
        motion: 'pulse',
        motif: 'snowflakes',
        sprite: 'snowflake',
        color: 'primary',
        blend: 'add',
        scale: 1.5,
        count: 8,
        startMs: 0,
        durationMs: 700,
        spin: 0.6,
      },
    ],
    linger: [
      {
        piece: 'sparkle',
        anchor: 'target',
        depth: 'ground',
        motion: 'rise',
        motif: 'snowflakes',
        sprite: 'none',
        color: 'glow',
        blend: 'add',
        scale: 0.9,
        count: 6,
        startMs: 100,
        durationMs: 900,
        spin: 0.2,
      },
    ],
  },
  pictures: [],
}

class T3CliSimulator {
  private readonly calls: SimulatorCallRecord[] = []
  private scenario: SimulatorScenario

  constructor(scenario: SimulatorScenario = { mode: 'valid' }) {
    this.scenario = scenario
  }

  get history(): readonly SimulatorCallRecord[] {
    return this.calls
  }

  setScenario(scenario: SimulatorScenario): void {
    this.scenario = scenario
  }

  readonly run: RunT3 = async (options: T3RunOptions): Promise<unknown> => {
    options.signal.throwIfAborted()
    const kind: GenerationKind =
      options.args.some((arg) => arg.includes('skill-spec')) || options.input.includes('KIND=skill')
        ? 'skill'
        : 'effect'
    const hasRepairHints = options.input.includes(
      'Your previous reply was rejected for these fields:',
    )
    this.calls.push({ kind, hasRepairHints, args: [...options.args], timeoutMs: options.timeoutMs })
    const spec: EffectSpecPayload | SkillSpecPayload =
      kind === 'skill' ? SAMPLE_SKILL : SAMPLE_EFFECT
    switch (this.scenario.mode) {
      case 'error':
        throw new Error(this.scenario.code)
      case 'incomplete':
        return { status: 'failed' }
      case 'prose':
        return { status: 'completed', reply: this.scenario.text }
      case 'repair':
        return { status: 'completed', output: hasRepairHints ? spec : this.scenario.firstOutput }
      case 'valid':
        return this.scenario.fenced
          ? { status: 'completed', reply: `\`\`\`json\n${JSON.stringify(spec)}\n\`\`\`` }
          : { status: 'completed', output: spec }
    }
  }
}

export { SAMPLE_EFFECT, SAMPLE_SKILL, T3CliSimulator }
export type {
  EffectSpecPayload,
  LayerPayload,
  PalettePayload,
  SimulatorCallRecord,
  SimulatorScenario,
  SkillPhasesPayload,
  SkillSpecPayload,
  SkillStatusPayload,
}
