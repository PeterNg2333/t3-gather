import type { FxLayer } from '@/shared/lobby/fx/fx.types.ts'
import type { SkillSpec } from '@/shared/lobby/skill/skill.types.ts'

const layerOf = (overrides: Partial<FxLayer> = {}): FxLayer => ({
  piece: 'burst',
  anchor: 'caster',
  depth: 'body',
  motion: 'static',
  motif: 'none',
  sprite: 'none',
  color: 'primary',
  blend: 'add',
  scale: 1,
  count: 3,
  startMs: 0,
  durationMs: 1000,
  spin: 0,
  ...overrides,
})

const skillOf = (overrides: Partial<SkillSpec> = {}): SkillSpec => ({
  v: 1,
  kind: 'skill',
  name: 'Ember Lance',
  flavor: 'A bright spear of heat.',
  skillKind: 'attack',
  element: 'fire',
  shape: 'line',
  rangeTiles: 6,
  radiusTiles: 0,
  delivery: 'projectile',
  castMs: 400,
  hits: 2,
  tickMs: 300,
  damage: 12,
  status: { type: 'knockback', magnitude: 2, durationMs: 0 },
  stacking: 'refresh',
  cooldownMs: 6000,
  palette: { primary: '#ff6a2a', secondary: '#ffc23a', glow: '#fff0b0', gradient: 'radial' },
  damageText: 'starburst',
  statusIcon: 'flames',
  shake: 1,
  flash: 1,
  phases: { windup: [layerOf({ piece: 'aura' })], impact: [layerOf()], linger: [] },
  ...overrides,
})

export { layerOf, skillOf }
