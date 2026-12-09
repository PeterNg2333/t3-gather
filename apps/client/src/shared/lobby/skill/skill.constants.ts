import type { FxElement, FxPalette } from '@/shared/lobby/fx/fx.types.ts'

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
  phasesJsonMax: 2400,
  powerMax: 120,
  powerPerSecond: 8,
  statusUptimeDivisor: 2,
  saveCooldownMs: 600_000,
  castHpShareMax: 0.4,
} as const

const SKILL_TRANSFER = { effectJsonMax: 2048, visualJsonMax: 6144 } as const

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

const SKILL_ELEMENT_PALETTES: Readonly<Record<FxElement, FxPalette>> = {
  fire: { primary: '#ff6a2a', secondary: '#ffc23a', glow: '#fff0b0', gradient: 'radial' },
  water: { primary: '#3aa0ff', secondary: '#9be0ff', glow: '#e8f8ff', gradient: 'radial' },
  snow: { primary: '#bfe6ff', secondary: '#ffffff', glow: '#f2fbff', gradient: 'vertical' },
  light: { primary: '#ffe27a', secondary: '#fff7c8', glow: '#ffffff', gradient: 'radial' },
  shadow: { primary: '#7a4bd6', secondary: '#2a1650', glow: '#d6b8ff', gradient: 'radial' },
  nature: { primary: '#4cc860', secondary: '#b8f06a', glow: '#eaffd0', gradient: 'vertical' },
  arcane: { primary: '#c04bff', secondary: '#6a7bff', glow: '#f0d6ff', gradient: 'radial' },
  neutral: { primary: '#ffd24a', secondary: '#ff7ab8', glow: '#fff3b0', gradient: 'radial' },
}

const SKILL_BALANCE = {
  castDamage: { attack: 15, debuff: 5, defence: 0, buff: 0 },
  shieldSlowPerPoint: 0.75,
  cooldown: { baseMs: 4000, areaStepMs: 1000, rangeTileMs: 250, baseArea4: 4 },
} as const

export {
  SKILL_BALANCE,
  SKILL_KINDS,
  SKILL_SHAPES,
  SKILL_DELIVERIES,
  SKILL_STATUSES,
  SKILL_STACKING,
  SKILL_DAMAGE_TEXTS,
  SKILL_LIMITS,
  SKILL_TRANSFER,
  SKILL_STATUS_LIMITS,
  SKILL_STATUS_BY_KIND,
  SKILL_ELEMENT_PALETTES,
}
