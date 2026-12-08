import { describe, expect, test } from 'vitest'
import rulesRaw from '../../../../firestore/database.rules.tmpl.json?raw'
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
} from '@/shared/lobby/fx.constants.ts'
import { FX_QUOTA } from '@/shared/lobby/fx-quota.helper.ts'

interface Node {
  '.validate'?: string
  [key: string]: unknown
}

const rules = JSON.parse(rulesRaw).rules as {
  aifx: { $uid: Node & { spec: Node & { layers: { $i: Node } } } }
  aifxQuota: { $uid: Node }
}
const spec = rules.aifx.$uid.spec as unknown as Record<string, Node>
const layer = rules.aifx.$uid.spec.layers.$i as unknown as Record<string, Node>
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
    expect(validate(rules.aifx.$uid.spec.layers.$i)).toContain(
      `/^[0-${FX_LIMITS.effectLayersMax - 1}]$/`,
    )
  })

  test('quota limits match', () => {
    const quota = rules.aifxQuota.$uid as unknown as Record<string, Node>
    expect(validate(quota)).toContain(`+ ${FX_QUOTA.cooldownMs}`)
    expect(validate(quota.d)).toContain(String(FX_QUOTA.dayMs))
    expect(bounds(quota.c)).toEqual([1, FX_QUOTA.dailyMax])
  })
})
