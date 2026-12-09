import * as z from 'zod/mini'
import { describe, expect, test } from 'vitest'
import { withinBudget } from '@/shared/lobby/skill/skill-budget.helper.ts'
import {
  FX_ANCHORS,
  FX_BLENDS,
  FX_COLOR_SLOTS,
  FX_DEPTHS,
  FX_MOTIFS,
  FX_MOTIONS,
  FX_PIECES,
  FX_SPRITES,
} from '@/shared/lobby/fx/fx.constants.ts'
import { SKILL_LIMITS } from '@/shared/lobby/skill/skill.constants.ts'
import type { FxLayer } from '@/shared/lobby/fx/fx.types.ts'
import {
  isValidSkill,
  parseSkillSpec,
  SkillDocSchema,
  SkillSpecSchema,
  skillToEffect,
  storedSkill,
} from '@/shared/lobby/skill/skill-spec.dto.ts'
import schemaFile from '@repo/apps/t3-link/schemas/skill-spec.v1.json?raw'
import { layerOf, skillOf } from './skill.fixture.ts'

const ok = (payload: unknown) => {
  const parsed = parseSkillSpec(payload)
  if (!parsed.ok) throw new Error(`rejected: ${parsed.hints.join(', ')}`)
  return parsed
}

describe('parseSkillSpec', () => {
  test('a valid skill passes unchanged', () => {
    const balanced = skillOf({ damage: 8, cooldownMs: 6725 })
    const parsed = ok(balanced)
    expect(parsed.spec).toEqual(balanced)
    expect(parsed.adjusted).toBe(false)
    expect(isValidSkill(parsed.spec)).toBe(true)
  })

  test('the helper JSON Schema file matches the zod skill schema', () => {
    expect(JSON.parse(schemaFile)).toEqual(
      JSON.parse(JSON.stringify(z.toJSONSchema(SkillSpecSchema))),
    )
  })

  test('numbers are rounded and clamped to the limits', () => {
    const { spec } = ok(
      skillOf({
        rangeTiles: 99,
        radiusTiles: 99,
        castMs: -5,
        hits: 1e308,
        tickMs: 1,
        damage: 1e9,
        cooldownMs: 1,
        shape: 'circle',
        shake: 9 as never,
        flash: -3 as never,
      }),
    )
    expect(spec.rangeTiles).toBe(8)
    expect(spec.radiusTiles).toBe(3)
    expect(spec.castMs).toBe(0)
    expect(spec.tickMs).toBe(200)
    expect(spec.hits * spec.damage).toBeLessThanOrEqual(60)
    expect(spec.cooldownMs).toBeGreaterThanOrEqual(4000)
    expect(spec.shake).toBe(2)
    expect(spec.flash).toBe(0)
    expect(withinBudget(spec)).toBe(true)
  })

  test('an over-powered request is toned down and reported as adjusted', () => {
    const parsed = ok(
      skillOf({
        damage: 30,
        hits: 2,
        shape: 'circle',
        radiusTiles: 2,
        cooldownMs: 4000,
        status: { type: 'none', magnitude: 0, durationMs: 0 },
      }),
    )
    expect(parsed.adjusted).toBe(true)
    expect(parsed.spec).toMatchObject({ damage: 8, hits: 2, cooldownMs: 7100 })
  })

  test('defence and buff skills are forced to self with no damage', () => {
    const { spec } = ok(
      skillOf({
        skillKind: 'defence',
        shape: 'cone',
        rangeTiles: 5,
        radiusTiles: 2,
        damage: 25,
        status: { type: 'shield', magnitude: 20, durationMs: 3000 },
        cooldownMs: 8000,
      }),
    )
    expect([spec.shape, spec.rangeTiles, spec.radiusTiles, spec.damage]).toEqual(['self', 0, 0, 0])
  })

  test('a self attack becomes a single-target attack with a range', () => {
    const { spec } = ok(skillOf({ shape: 'self', rangeTiles: 0 }))
    expect(spec.shape).toBe('single')
    expect(spec.rangeTiles).toBeGreaterThanOrEqual(1)
  })

  test('radius only applies to circles, and range is at least 1 for aimed skills', () => {
    expect(ok(skillOf({ shape: 'line', radiusTiles: 3 })).spec.radiusTiles).toBe(0)
    expect(ok(skillOf({ shape: 'cone', rangeTiles: 0 })).spec.rangeTiles).toBe(1)
  })

  test('a status that does not belong to the skill kind becomes none', () => {
    const { spec } = ok(skillOf({ status: { type: 'haste', magnitude: 20, durationMs: 3000 } }))
    expect(spec.status).toEqual({ type: 'none', magnitude: 0, durationMs: 0 })
  })

  test('status values are clamped per type and durations snap to 100 ms', () => {
    const slow = ok(
      skillOf({
        skillKind: 'debuff',
        damage: 0,
        status: { type: 'slow', magnitude: 99, durationMs: 9999 },
      }),
    ).spec.status
    expect(slow).toEqual({ type: 'slow', magnitude: 40, durationMs: 3000 })
    const freeze = ok(
      skillOf({
        skillKind: 'debuff',
        damage: 0,
        status: { type: 'freeze', magnitude: 7, durationMs: 1234 },
      }),
    ).spec.status
    expect(freeze).toEqual({ type: 'freeze', magnitude: 0, durationMs: 1200 })
  })

  test('phases keep at most 3 layers each and 7 in total, and need at least one', () => {
    const many = Array.from({ length: 5 }, () => layerOf())
    const { spec } = ok(skillOf({ phases: { windup: many, impact: many, linger: many } }))
    expect(spec.phases.windup).toHaveLength(3)
    expect(spec.phases.impact).toHaveLength(3)
    expect(spec.phases.linger).toHaveLength(1)
    const empty = parseSkillSpec(skillOf({ phases: { windup: [], impact: [], linger: [] } }))
    expect(empty).toEqual({ ok: false, hints: ['phases: too small'] })
  })

  test('layers are clamped into the 3 second phase window', () => {
    const { spec } = ok(
      skillOf({
        phases: {
          windup: [layerOf({ startMs: 99_999, durationMs: 99_999, count: 0, scale: 99, spin: 9 })],
          impact: [],
          linger: [],
        },
      }),
    )
    const [layer] = spec.phases.windup
    expect(layer!.startMs + layer!.durationMs).toBeLessThanOrEqual(3000)
    expect([layer!.count, layer!.scale, layer!.spin]).toEqual([1, 4, 2])
  })

  test('names and flavour are sanitised and truncated', () => {
    const { spec } = ok(
      skillOf({ name: ' <b>Ice‮</b>\n\n Spike  ', flavor: `${'x'.repeat(200)}{}` }),
    )
    expect(spec.name).toBe('bIce /b Spike')
    expect(spec.flavor.length).toBeLessThanOrEqual(120)
    expect(spec.flavor).not.toMatch(/[{}]/)
    expect(ok(skillOf({ name: '<>' })).spec.name).toBe('Untitled')
  })

  test('colours are lower-cased and invalid ones fall back to the element palette', () => {
    const { spec } = ok(
      skillOf({
        element: 'water',
        palette: {
          primary: '#ABCDEF',
          secondary: 'red' as never,
          glow: 'url(x)' as never,
          gradient: 'none',
        },
      }),
    )
    expect(spec.palette.primary).toBe('#abcdef')
    expect(spec.palette.secondary).toBe('#9be0ff')
    expect(spec.palette.glow).toBe('#e8f8ff')
  })

  test('unknown enum values are rejected with path-only hints', () => {
    const parsed = parseSkillSpec(skillOf({ element: 'void' as never }))
    expect(parsed).toEqual({ ok: false, hints: ['element: not an allowed value'] })
    const nested = parseSkillSpec({
      ...skillOf(),
      phases: { windup: [layerOf({ piece: 'hologram' as never })], impact: [], linger: [] },
    })
    expect(nested.ok).toBe(false)
    if (!nested.ok) for (const hint of nested.hints) expect(hint).not.toContain('hologram')
  })

  test('hostile payloads never throw and drop unknown or prototype keys', () => {
    for (const payload of [null, [], 'x', 1, {}, { v: 1, kind: 'skill' }, { __proto__: { v: 1 } }])
      expect(parseSkillSpec(payload).ok).toBe(false)
    const polluted = JSON.parse(
      JSON.stringify({ ...skillOf(), url: 'https://evil.example' }).replace(
        '{',
        '{"__proto__":{"admin":true},"constructor":{"x":1},',
      ),
    )
    const parsed = ok(polluted)
    expect(parsed.spec).not.toHaveProperty('url')
    expect(Object.keys(parsed.spec)).not.toContain('__proto__')
    expect(({} as Record<string, unknown>).admin).toBeUndefined()
  })

  test('the result is idempotent: parsing a parsed skill changes nothing', () => {
    const first = ok(skillOf({ damage: 30, hits: 5, cooldownMs: 4000 })).spec
    expect(ok(first).spec).toEqual(first)
  })
})

describe('skillToEffect', () => {
  test('impact and linger layers start after the cast time', () => {
    const effect = skillToEffect(
      skillOf({
        castMs: 500,
        phases: {
          windup: [layerOf({ startMs: 100, durationMs: 300 })],
          impact: [layerOf({ startMs: 0, durationMs: 800 })],
          linger: [layerOf({ startMs: 200, durationMs: 1000 })],
        },
      }),
    )
    expect(effect.kind).toBe('effect')
    expect(effect.layers.map((layer) => layer.startMs)).toEqual([100, 500, 700])
    expect(effect.durationMs).toBe(1700)
  })

  test('the effect lasts between 500 ms and 10 s', () => {
    const effect = skillToEffect(
      skillOf({
        castMs: 0,
        phases: { windup: [layerOf({ durationMs: 100 })], impact: [], linger: [] },
      }),
    )
    expect(effect.durationMs).toBe(500)
  })

  test('a stored skill doc is cleaned on read, and a broken one is rejected', () => {
    const hostile = {
      revision: 2,
      generatedAt: 1,
      spec: skillOf({
        skillKind: 'debuff',
        damage: 0,
        status: { type: 'freeze', magnitude: 0, durationMs: 4000 },
        cooldownMs: 20_000,
      }),
    }
    const parsed = SkillDocSchema.safeParse(hostile)
    expect(parsed.success && parsed.data.spec.status.durationMs).toBe(1500)
    expect(SkillDocSchema.safeParse({ ...hostile, spec: { name: 'x' } }).success).toBe(false)
    expect(SkillDocSchema.safeParse({ ...hostile, revision: 0 }).success).toBe(false)
  })

  test('a stored skill keeps its phases as a JSON string that reads back to the same skill', () => {
    const spec = ok(skillOf()).spec
    const stored = storedSkill(spec)
    expect(typeof stored.phases).toBe('string')
    const parsed = SkillDocSchema.safeParse({ revision: 1, generatedAt: 1, spec: stored })
    expect(parsed.success && parsed.data.spec).toEqual(spec)
    const broken = { revision: 1, generatedAt: 1, spec: { ...stored, phases: '{oops' } }
    expect(SkillDocSchema.safeParse(broken).success).toBe(false)
  })

  test('the largest phases a cleaned skill can hold fit the stored size limit', () => {
    const longest = (values: readonly string[]) =>
      values.reduce((best, value) => (value.length > best.length ? value : best))
    const widest = layerOf({
      piece: longest(FX_PIECES) as FxLayer['piece'],
      anchor: longest(FX_ANCHORS) as FxLayer['anchor'],
      depth: longest(FX_DEPTHS) as FxLayer['depth'],
      motion: longest(FX_MOTIONS) as FxLayer['motion'],
      motif: longest(FX_MOTIFS) as FxLayer['motif'],
      sprite: longest(FX_SPRITES) as FxLayer['sprite'],
      color: longest(FX_COLOR_SLOTS) as FxLayer['color'],
      blend: longest(FX_BLENDS) as FxLayer['blend'],
      scale: 0.3333333,
      count: 24,
      startMs: 1999.5,
      durationMs: 999.5,
      spin: -1.3333333,
    })
    const spec = ok(
      skillOf({
        phases: {
          windup: [widest, widest, widest],
          impact: [widest, widest, widest],
          linger: [widest],
        },
      }),
    ).spec
    expect(storedSkill(spec).phases.length).toBeLessThanOrEqual(SKILL_LIMITS.phasesJsonMax)
  })
})
