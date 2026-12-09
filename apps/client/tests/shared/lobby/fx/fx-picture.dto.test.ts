import { describe, expect, test } from 'vitest'
import {
  cleanPictures,
  FX_PICTURE_LIMITS,
  pictureFor,
  pictureKey,
  withPictureSprites,
} from '@/shared/lobby/fx/fx-picture.dto.ts'
import { parseEffectSpec } from '@/shared/lobby/fx/fx-spec.dto.ts'
import {
  parseSkillSpec,
  storedSkill,
  unpackStoredSkill,
} from '@/shared/lobby/skill/skill-spec.dto.ts'
import type { FxLayer, FxPicture } from '@/shared/lobby/fx/fx.types.ts'
import { layerOf, skillOf } from '../skill/skill.fixture.ts'

const CUP: FxPicture = {
  size: 8,
  colors: ['#3b2314', '#ffffff'],
  rows: [
    '11111111',
    '12222221',
    '12222221',
    '12222221',
    '12222221',
    '12222221',
    '.122221.',
    '..1111..',
  ],
}

const layer = (sprite: string): FxLayer =>
  ({
    piece: 'rain',
    anchor: 'caster',
    depth: 'overhead',
    motion: 'static',
    motif: 'none',
    sprite,
    color: 'primary',
    blend: 'normal',
    scale: 1,
    count: 4,
    startMs: 0,
    durationMs: 1000,
    spin: 0,
  }) as FxLayer

const effect = (overrides: Record<string, unknown> = {}) => ({
  v: 1,
  kind: 'effect',
  name: 'Coffee Rain',
  palette: { primary: '#ffd24a', secondary: '#ff7ab8', glow: '#fff3b0', gradient: 'radial' },
  durationMs: 2000,
  shake: 0,
  flash: 0,
  layers: [layer('custom1')],
  ...overrides,
})

describe('cleanPictures', () => {
  test('keeps a valid picture unchanged', () => {
    expect(cleanPictures([CUP])).toEqual([CUP])
  })

  test('cleaning is idempotent', () => {
    const once = cleanPictures([{ ...CUP, colors: ['#FFAA00', 'red'], rows: ['1x9', '2'] }])
    expect(cleanPictures(once)).toEqual(once)
  })

  test('clamps the size and pads or cuts rows to the grid', () => {
    const [small] = cleanPictures([{ size: 2, colors: ['#ffffff'], rows: ['1'] }])
    expect(small?.size).toBe(FX_PICTURE_LIMITS.size.min)
    expect(small?.rows).toHaveLength(FX_PICTURE_LIMITS.size.min)
    expect(small?.rows[0]).toBe('1.......')
    const [large] = cleanPictures([
      { size: 99, colors: ['#ffffff'], rows: Array.from({ length: 40 }, () => '1'.repeat(40)) },
    ])
    expect(large?.size).toBe(FX_PICTURE_LIMITS.size.max)
    expect(large?.rows).toHaveLength(FX_PICTURE_LIMITS.size.max)
    expect(large?.rows.every((row) => row.length === FX_PICTURE_LIMITS.size.max)).toBe(true)
  })

  test('turns unknown characters and missing colours into transparency', () => {
    const [picture] = cleanPictures([{ size: 8, colors: ['#ffffff'], rows: ['12<a>9.1'] }])
    expect(picture?.rows[0]).toBe('1......1')
  })

  test('drops bad colours, extra colours and empty pictures', () => {
    const [picture] = cleanPictures([
      {
        size: 8,
        colors: ['url(x)', ...Array.from({ length: 9 }, () => '#123456')],
        rows: ['123456'],
      },
    ])
    expect(picture?.colors).toHaveLength(FX_PICTURE_LIMITS.colorsMax)
    expect(cleanPictures([{ size: 8, colors: ['nope'], rows: ['1'] }])).toEqual([])
    expect(cleanPictures([{ size: 8, colors: ['#ffffff'], rows: ['........'] }])).toEqual([])
    expect(cleanPictures([{ size: Number.NaN, colors: ['#ffffff'], rows: ['1'] }])).toEqual([])
  })

  test('keeps at most the allowed number of pictures', () => {
    expect(cleanPictures([CUP, CUP, CUP])).toHaveLength(FX_PICTURE_LIMITS.max)
  })

  test('content keys differ when the drawing differs', () => {
    const other = { ...CUP, rows: [...CUP.rows.slice(1), '11111111'] }
    expect(pictureKey(CUP as never)).not.toBe(pictureKey(other as never))
  })
})

describe('picture sprites', () => {
  test('custom sprites find their picture by slot', () => {
    expect(pictureFor([CUP as never], 'custom1')).toEqual(CUP)
    expect(pictureFor([CUP as never], 'custom2')).toBeNull()
    expect(pictureFor([CUP as never], 'star')).toBeNull()
  })

  test('a custom sprite without a picture falls back to a built-in sprite', () => {
    expect(withPictureSprites(layer('custom2'), [CUP as never]).sprite).toBe(
      FX_PICTURE_LIMITS.fallbackSprite,
    )
    expect(withPictureSprites(layer('custom1'), [CUP as never]).sprite).toBe('custom1')
  })
})

describe('effects and skills carry pictures', () => {
  test('an effect keeps its picture and an older effect without pictures still parses', () => {
    const withPicture = parseEffectSpec(effect({ pictures: [CUP] }))
    expect(withPicture.ok && withPicture.spec.pictures).toEqual([CUP])
    const legacy = parseEffectSpec(effect({ layers: [layer('star')] }))
    expect(legacy.ok && legacy.spec.pictures).toBeUndefined()
    const orphan = parseEffectSpec(effect({ pictures: [] }))
    expect(orphan.ok && orphan.spec.layers[0]?.sprite).toBe(FX_PICTURE_LIMITS.fallbackSprite)
  })

  test('a skill stores its pictures as a small JSON string and reads them back', () => {
    const payload = skillOf({
      pictures: [CUP],
      phases: { windup: [layerOf({ sprite: 'custom1' })], impact: [layerOf()], linger: [] },
    })
    const parsed = parseSkillSpec(payload)
    if (!parsed.ok) throw new Error(parsed.hints.join(', '))
    const stored = storedSkill(parsed.spec)
    expect(typeof stored.pictures).toBe('string')
    const again = parseSkillSpec(unpackStoredSkill(stored))
    expect(again.ok && again.spec.pictures).toEqual([CUP])
    expect(storedSkill(skillOf()).pictures).toBeUndefined()
  })

  test('the largest stored pictures fit the storage limit', () => {
    const max = FX_PICTURE_LIMITS.size.max
    const widest: FxPicture = {
      size: max,
      colors: Array.from({ length: FX_PICTURE_LIMITS.colorsMax }, () => '#abcdef' as const),
      rows: Array.from({ length: max }, () => '6'.repeat(max)),
    }
    const parsed = parseSkillSpec(skillOf({ pictures: [widest, widest] }))
    if (!parsed.ok) throw new Error(parsed.hints.join(', '))
    expect(storedSkill(parsed.spec).pictures?.length).toBeLessThanOrEqual(FX_PICTURE_LIMITS.jsonMax)
  })
})
