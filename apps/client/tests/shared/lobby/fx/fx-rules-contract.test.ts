import { describe, expect, test } from 'vitest'
import rulesRaw from '@repo/apps/firestore/database.rules.tmpl.json?raw'
import {
  FX_ANCHORS,
  FX_BLENDS,
  FX_COLOR_SLOTS,
  FX_DEPTHS,
  FX_GRADIENTS,
  FX_LIMITS,
  FX_MOTIFS,
  FX_MOTIONS,
  FX_PIECES,
  FX_SPRITES,
} from '@/shared/lobby/fx/fx.constants.ts'
import { FX_QUOTA } from '@/shared/lobby/fx/fx-quota.helper.ts'
import { FX_PICTURE_LIMITS, PICTURE_SPRITES } from '@/shared/lobby/fx/fx-picture.dto.ts'

interface Node {
  '.validate'?: string
  [key: string]: unknown
}

const rules = JSON.parse(rulesRaw).rules as {
  aifx: { $uid: Node }
  aifxBody: { $uid: Node & { spec: Node & { layers: { $i: Node } } } }
  aifxQuota: { $uid: Node }
}
const spec = rules.aifxBody.$uid.spec as unknown as Record<string, Node>
const layer = rules.aifxBody.$uid.spec.layers.$i as unknown as Record<string, Node>
const validate = (node: Node | undefined): string => node?.['.validate'] ?? ''
const enumOf = (node: Node | undefined): string[] =>
  /matches\(\/\^\(([^)]*)\)\$\/\)/.exec(validate(node))?.[1]?.split('|') ?? []
const bounds = (node: Node | undefined): [number, number] => {
  const text = validate(node)
  return [Number(/>= (-?[\d.]+)/.exec(text)?.[1]), Number(/<= (-?[\d.]+)/.exec(text)?.[1])]
}

describe('RTDB rules match the effect constants', () => {
  test.each([
    ['piece', FX_PIECES],
    ['anchor', FX_ANCHORS],
    ['depth', FX_DEPTHS],
    ['motion', FX_MOTIONS],
    ['motif', FX_MOTIFS],
    ['sprite', FX_SPRITES],
    ['color', FX_COLOR_SLOTS],
    ['blend', FX_BLENDS],
  ] as const)('layer %s allows exactly the shared values', (key, values) => {
    expect(enumOf(layer[key])).toEqual([...values])
  })

  test('palette gradient allows exactly the shared values', () => {
    expect(enumOf((spec.palette as unknown as Record<string, Node>).gradient)).toEqual([
      ...FX_GRADIENTS,
    ])
  })

  test('numeric limits match', () => {
    expect(bounds(spec.durationMs)).toEqual([
      FX_LIMITS.effectDurationMs.min,
      FX_LIMITS.effectDurationMs.max,
    ])
    expect(bounds(spec.shake)).toEqual([0, FX_LIMITS.intensityMax])
    expect(bounds(spec.flash)).toEqual([0, FX_LIMITS.intensityMax])
    expect(bounds(layer.scale)).toEqual([FX_LIMITS.scale.min, FX_LIMITS.scale.max])
    expect(bounds(layer.count)).toEqual([FX_LIMITS.count.min, FX_LIMITS.count.max])
    expect(bounds(layer.spin)).toEqual([FX_LIMITS.spin.min, FX_LIMITS.spin.max])
    expect(bounds(layer.durationMs)).toEqual([
      FX_LIMITS.layerDurationMinMs,
      FX_LIMITS.effectDurationMs.max,
    ])
    expect(validate(spec.name)).toContain(`<= ${FX_LIMITS.nameMax}`)
    expect(validate(rules.aifxBody.$uid.spec.layers.$i)).toContain(
      `/^[0-${FX_LIMITS.effectLayersMax - 1}]$/`,
    )
  })

  test('the feed holds only a small pointer that must be written with its body and quota', () => {
    const pointer = rules.aifx.$uid as unknown as Record<string, Node>
    expect(
      Object.keys(pointer)
        .filter((key) => !key.startsWith('.'))
        .sort(),
    ).toEqual(['$other', 't', 'x', 'y'].sort())
    expect(validate(rules.aifx.$uid)).toContain(
      "child('aifxBody').child($uid).child('t').val() === now",
    )
    expect(validate(rules.aifx.$uid)).toContain(
      "child('aifxQuota').child($uid).child('t').val() === now",
    )
    expect(validate(rules.aifxBody.$uid)).toContain(
      "child('aifx').child($uid).child('t').val() === now",
    )
  })

  test('picture limits match', () => {
    const picture = (spec.pictures as unknown as Record<string, Record<string, Node>>).$p
    const colors = picture?.colors as unknown as Record<string, Node>
    const rows = picture?.rows as unknown as Record<string, Node>
    expect(validate(picture as Node)).toContain(`/^[0-${FX_PICTURE_LIMITS.max - 1}]$/`)
    expect(bounds(picture?.size)).toEqual([FX_PICTURE_LIMITS.size.min, FX_PICTURE_LIMITS.size.max])
    expect(validate(colors.$c)).toContain(`/^[0-${FX_PICTURE_LIMITS.colorsMax - 1}]$/`)
    expect(validate(rows.$r)).toContain(`[.1-${FX_PICTURE_LIMITS.colorsMax}]`)
    expect(validate(rows.$r)).toContain(
      `{${FX_PICTURE_LIMITS.size.min},${FX_PICTURE_LIMITS.size.max}}`,
    )
    for (const sprite of PICTURE_SPRITES) expect(enumOf(layer.sprite)).toContain(sprite)
  })

  test('quota limits match', () => {
    const quota = rules.aifxQuota.$uid as unknown as Record<string, Node>
    expect(validate(quota)).toContain(`+ ${FX_QUOTA.cooldownMs}`)
    expect(validate(quota.d)).toContain(String(FX_QUOTA.dayMs))
    expect(bounds(quota.c)).toEqual([1, FX_QUOTA.dailyMax])
  })
})
