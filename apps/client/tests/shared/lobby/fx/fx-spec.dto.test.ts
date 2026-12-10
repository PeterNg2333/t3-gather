import { describe, expect, test } from 'vitest'
import { FX_LIMITS } from '@/shared/lobby/fx/fx.constants.ts'
import { parseEffectSpec, payloadFits, sanitizeText } from '@/shared/lobby/fx/fx-spec.dto.ts'

const layer = (overrides: Record<string, unknown> = {}) => ({
  piece: 'pillar',
  anchor: 'caster',
  depth: 'body',
  motion: 'rise',
  motif: 'none',
  sprite: 'none',
  color: 'primary',
  blend: 'add',
  scale: 1,
  count: 1,
  startMs: 0,
  durationMs: 1000,
  spin: 0,
  ...overrides,
})

const effect = (overrides: Record<string, unknown> = {}) => ({
  v: 1,
  kind: 'effect',
  name: 'Golden Rain',
  palette: { primary: '#ffd24a', secondary: '#ff7ab8', glow: '#fff3b0', gradient: 'radial' },
  durationMs: 4000,
  shake: 0,
  flash: 0,
  layers: [layer()],
  ...overrides,
})

const parsed = (payload: unknown) => {
  const result = parseEffectSpec(payload)
  if (!result.ok) throw new Error(`expected valid, got ${result.hints.join('; ')}`)
  return result.spec
}

describe('parseEffectSpec', () => {
  test('accepts a valid effect unchanged', () => {
    expect(parsed(effect())).toEqual(effect())
  })

  test('clamps zero, negative, and maximum numbers', () => {
    const spec = parsed(
      effect({
        durationMs: 99_999,
        shake: 9,
        flash: -3,
        layers: [
          layer({ scale: 0, count: 0, startMs: -50, durationMs: -1, spin: -9 }),
          layer({ scale: 1e308, count: 1e308, startMs: 1e9, durationMs: 1e9, spin: 9 }),
        ],
      }),
    )
    expect(spec.durationMs).toBe(FX_LIMITS.effectDurationMs.max)
    expect([spec.shake, spec.flash]).toEqual([2, 0])
    const [low, high] = spec.layers
    expect(low).toMatchObject({ scale: 0.25, count: 1, startMs: 0, durationMs: 100, spin: -2 })
    expect(high).toMatchObject({ scale: 4, count: 24, spin: 2 })
    expect(high!.startMs + high!.durationMs).toBeLessThanOrEqual(spec.durationMs + 100)
    expect(high!.startMs).toBeLessThanOrEqual(spec.durationMs - 100)
  })

  test('rounds fractional integers and keeps layer timing inside the effect', () => {
    const spec = parsed(
      effect({ durationMs: 500, layers: [layer({ count: 2.6, startMs: 450.4, durationMs: 700 })] }),
    )
    expect(spec.layers[0]).toMatchObject({ count: 3, startMs: 400, durationMs: 100 })
  })

  test('truncates to six layers and rejects zero layers', () => {
    expect(
      parsed(effect({ layers: Array.from({ length: 9 }, () => layer()) })).layers,
    ).toHaveLength(6)
    expect(parseEffectSpec(effect({ layers: [] }))).toEqual({
      ok: false,
      hints: ['layers: too small'],
    })
  })

  test('repairs bad colours and sanitises names', () => {
    const spec = parsed(
      effect({
        name: '  <script>alert(1)</script>‮ Fire\u0000works  {x}\\ ',
        palette: { primary: 'red', secondary: '#FFAA00', glow: 'javascript:1', gradient: 'none' },
      }),
    )
    expect(spec.palette).toEqual({
      primary: '#ffd24a',
      secondary: '#ffaa00',
      glow: '#fff3b0',
      gradient: 'none',
    })
    expect(
      [...spec.name].every(
        (char) =>
          !'<>{}\\'.includes(char) && char.charCodeAt(0) > 31 && char.charCodeAt(0) !== 0x202e,
      ),
    ).toBe(true)
    expect(spec.name.length).toBeLessThanOrEqual(FX_LIMITS.nameMax)
    expect(parsed(effect({ name: '   ' })).name).toBe(FX_LIMITS.nameFallback)
  })

  test('drops unknown keys at every level and cannot be polluted', () => {
    const payload = JSON.parse(
      '{"__proto__":{"polluted":true},"constructor":{"x":1},"extra":1,"v":1,"kind":"effect","name":"a","palette":{"primary":"#ffffff","secondary":"#ffffff","glow":"#ffffff","gradient":"none","url":"http://x"},"durationMs":1000,"shake":0,"flash":0,"layers":[{"piece":"burst","anchor":"caster","depth":"body","motion":"static","motif":"none","sprite":"none","color":"glow","blend":"add","scale":1,"count":1,"startMs":0,"durationMs":500,"spin":0,"src":"https://evil"}]}',
    )
    const spec = parsed(payload)
    expect(Object.keys(spec).sort()).toEqual(
      ['v', 'kind', 'name', 'palette', 'durationMs', 'shake', 'flash', 'layers'].sort(),
    )
    expect('src' in spec.layers[0]!).toBe(false)
    expect('url' in spec.palette).toBe(false)
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })

  test.each([
    ['null', null],
    ['array', []],
    ['string', '{"v":1}'],
    ['number', 7],
    ['wrong version', effect({ v: 2 })],
    ['wrong kind', effect({ kind: 'skill' })],
    ['unknown piece', effect({ layers: [layer({ piece: 'hologram' })] })],
    ['unknown motif', effect({ layers: [layer({ motif: 'skulls' })] })],
    ['string number', effect({ durationMs: '4000' })],
    ['NaN-like', effect({ durationMs: Number.NaN })],
    ['Infinity', effect({ layers: [layer({ scale: Infinity })] })],
    ['missing palette', effect({ palette: undefined })],
    ['layers not array', effect({ layers: 'x' })],
  ])('rejects %s with repair hints that never echo the payload', (_label, payload) => {
    const result = parseEffectSpec(payload)
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.hints.length).toBeGreaterThan(0)
    expect(result.hints.length).toBeLessThanOrEqual(FX_LIMITS.hintsMax)
    for (const hint of result.hints) expect(hint).toMatch(/^[A-Za-z0-9_.]{1,64}: [a-z ]{1,40}$/)
  })

  test('hints are capped for a payload full of errors', () => {
    const result = parseEffectSpec(
      effect({ layers: Array.from({ length: 6 }, () => layer({ piece: 'x', anchor: 'y' })) }),
    )
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.hints).toHaveLength(FX_LIMITS.hintsMax)
  })
})

describe('payloadFits and sanitizeText', () => {
  test('payloadFits counts UTF-8 bytes and survives cycles', () => {
    expect(payloadFits({ a: 'x'.repeat(100) })).toBe(true)
    expect(payloadFits({ a: 'x'.repeat(16_000) })).toBe(false)
    expect(payloadFits({ a: '東'.repeat(6000) })).toBe(false)
    const cyclic: Record<string, unknown> = {}
    cyclic.self = cyclic
    expect(payloadFits(cyclic)).toBe(false)
  })

  test('sanitizeText normalises, strips markup and truncates', () => {
    expect(sanitizeText('a\n\n b\t c', 10)).toBe('a b c')
    expect(sanitizeText('<b>hi</b>', 10)).toBe('bhi/b')
    expect(sanitizeText('x'.repeat(50), 5)).toBe('xxxxx')
  })
})
