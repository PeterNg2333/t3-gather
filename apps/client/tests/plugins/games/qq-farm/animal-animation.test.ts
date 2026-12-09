import { createElement } from 'react'
import { expect, test } from 'vitest'
import { FarmPastureView } from '@/plugins/games/qq-farm/overlay/FarmPastureView.tsx'
import { ANIMAL_IDS } from '@/plugins/games/qq-farm/model/pasture.catalog.ts'
import { overlayFor, populatedRoom, renderFarm } from './farm-ui.fixture.ts'

test('all twelve pasture species render eight actual bitmap poses instead of a sliding still', () => {
  const overlay = overlayFor(populatedRoom(), { panel: 'pasture' })
  const { html } = renderFarm('en', createElement(FarmPastureView, { overlay }))
  expect((html.match(/class="farm-animal-sprite"/g) ?? []).length).toBe(12)
  expect((html.match(/data-frame-count="8"/g) ?? []).length).toBe(12)
  for (const species of ANIMAL_IDS) expect(html).toContain(`actor-${species}-walk.webp`)
  expect(html).not.toContain('--animal-duration:')
})
