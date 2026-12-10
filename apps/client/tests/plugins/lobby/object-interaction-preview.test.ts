import { describe, expect, test } from 'vitest'
import { PRESETS } from '@/shared/lobby/object-presets.catalog.ts'
import {
  initialInteractionPreview,
  stepInteractionPreview,
} from '@/plugins/lobby/object-interaction-preview.helper.ts'

describe('creator interaction simulation', () => {
  test('shows one winner, late join phase, stale cancellation, and release', () => {
    const preset = PRESETS.find((item) => item.presetId === 'computer')!
    let state = initialInteractionPreview()
    state = stepInteractionPreview(state, preset, { kind: 'claim', actor: 'creator' })
    expect(state).toMatchObject({ occupant: 'creator', phaseId: 'approach' })
    state = stepInteractionPreview(state, preset, { kind: 'claim', actor: 'teammate' })
    expect(state).toMatchObject({ occupant: 'creator', phaseId: 'approach' })
    expect(state.message).toContain('already in use')
    state = stepInteractionPreview(state, preset, { kind: 'reach', actor: 'creator' })
    state = stepInteractionPreview(state, preset, { kind: 'join' })
    expect(state).toMatchObject({ phaseId: 'sit', observedPhaseId: 'sit' })
    state = stepInteractionPreview(state, preset, { kind: 'advance', actor: 'creator' })
    expect(state.phaseId).toBe('typing')
    state = stepInteractionPreview(state, preset, { kind: 'release', actor: 'teammate' })
    expect(state.occupant).toBe('creator')
    state = stepInteractionPreview(state, preset, { kind: 'disconnect', actor: 'creator' })
    expect(state.occupant).toBeNull()
    state = stepInteractionPreview(state, preset, { kind: 'claim', actor: 'teammate' })
    expect(state.occupant).toBe('teammate')
    state = stepInteractionPreview(state, preset, { kind: 'release', actor: 'creator' })
    expect(state.occupant).toBe('teammate')
  })
})
