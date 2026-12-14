import { createElement } from 'react'
import { expect, test } from 'vitest'
import { FarmPastureView } from '@/plugins/games/qq-farm/overlay/FarmPastureView.tsx'
import { FarmAnimalSprite } from '@/plugins/games/qq-farm/overlay/FarmAnimalSprite.tsx'
import { ANIMAL_IDS } from '@/plugins/games/qq-farm/model/pasture.catalog.ts'
import { overlayFor, populatedRoom, renderFarm } from './farm-ui.fixture.ts'

test('every pasture species has eight bitmap walking poses', () => {
  for (const species of ANIMAL_IDS) {
    const { html } = renderFarm('en', createElement(FarmAnimalSprite, { species }))
    expect(html).toContain('data-frame-count="8"')
    expect(html).toContain(`actor-${species}-walk.webp`)
    expect(html).toContain('data-action-pose-count="4"')
    expect(html).toContain(`actor-${species}-actions.webp`)
  }
})
test('pasture animals share one fenced scene and display collectable stars', () => {
  const overlay = overlayFor(populatedRoom(), { panel: 'pasture' })
  const { html } = renderFarm('en', createElement(FarmPastureView, { overlay }))
  expect((html.match(/class="farm-animal-sprite"/g) ?? []).length).toBe(12)
  expect((html.match(/data-frame-count="8"/g) ?? []).length).toBe(12)
  expect(html).toContain('pasture-shared-scene.webp')
  expect(html).toContain('data-enclosure="shared"')
  expect(html).toContain('--animal-walk-foot:')
  expect(html).toContain('--animal-shadow-width:')
  expect(html).not.toContain('--animal-duration:')
})
