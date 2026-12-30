import { createElement } from 'react'
import { describe, expect, test } from 'vitest'
import { DECORATION_IDS } from '@/plugins/games/qq-farm/model/decorations.catalog.ts'
import { DECORATION_EFFECTS } from '@/plugins/games/qq-farm/overlay/decoration-effects.catalog.ts'
import { FarmDecorationArt } from '@/plugins/games/qq-farm/overlay/FarmDecorationArt.tsx'
import { renderFarm } from './farm-ui.fixture.ts'

const effectsOf = (id: (typeof DECORATION_IDS)[number]) => [
  ...DECORATION_EFFECTS[id].behind,
  ...DECORATION_EFFECTS[id].front,
]
const SIGNATURE_EFFECTS = {
  'stone-fence': ['firefly'],
  windmill: ['wind', 'leaf'],
  'flower-arch': ['petal', 'butterfly'],
  gazebo: ['rays', 'mote'],
  'wooden-cottage': ['flicker', 'smoke'],
  'golden-fountain': ['droplet', 'ripple', 'rainbow'],
  'sakura-pavilion': ['petal', 'flicker'],
  'amethyst-greenhouse': ['gleam', 'mote'],
  'sky-observatory': ['beam', 'meteor', 'nebula'],
  'celestial-arch': ['portal', 'glow'],
} as const

describe('decoration animations', () => {
  test.each(DECORATION_IDS)('%s plays effects that match what it is', (id) => {
    const effects = effectsOf(id)
    const kinds = effects.map(({ kind }) => kind)
    expect(kinds).toEqual(expect.arrayContaining([...SIGNATURE_EFFECTS[id]]))
    expect(effects.length).toBeLessThanOrEqual(20)
    const { html } = renderFarm('en', createElement(FarmDecorationArt, { id }))
    expect(html.match(/data-fx="/g)).toHaveLength(effects.length)
    expect(html).not.toMatch(/NaN|undefined/)
  })

  test('every decoration has its own mix of effects', () => {
    const mixes = DECORATION_IDS.map((id) =>
      [...new Set(effectsOf(id).map(({ kind }) => kind))].sort().join('+'),
    )
    expect(new Set(mixes).size).toBe(DECORATION_IDS.length)
  })

  test('only the windmill splits into a tower and turning sails', () => {
    for (const id of DECORATION_IDS) {
      const { html } = renderFarm('en', createElement(FarmDecorationArt, { id }))
      const windmill = id === 'windmill'
      expect(html.includes('farm-decor-sails'), id).toBe(windmill)
      expect(html.includes('decoration-windmill-tower.webp'), id).toBe(windmill)
      expect(html.includes('decoration-windmill-sails.webp'), id).toBe(windmill)
      expect(html.includes(`decoration-${id}.webp`), id).toBe(!windmill)
    }
  })

  test('effects have stable unique keys, sizes and timing', () => {
    for (const id of DECORATION_IDS) {
      for (const layer of [DECORATION_EFFECTS[id].behind, DECORATION_EFFECTS[id].front]) {
        const keys = layer.map(({ kind, x, y, delay }) => [kind, x, y, delay].join(':'))
        expect(new Set(keys).size, id).toBe(keys.length)
        for (const { kind, duration, delay, size } of layer) {
          expect(duration, `${id} ${kind}`).toBeGreaterThanOrEqual(1)
          expect(delay, `${id} ${kind}`).toBeLessThanOrEqual(0)
          expect(size, `${id} ${kind}`).toBeGreaterThan(0)
        }
      }
    }
  })
})
