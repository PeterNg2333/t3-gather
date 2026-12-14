import { describe, expect, test, vi } from 'vitest'
import { createApplyPrivateAppearance } from '@/plugins/lobby/animation-editor/creator-wizard-package.actions.ts'
import type { WizardState } from '@/plugins/lobby/animation-editor/creator-wizard.state.ts'

const setup = (displayHeightTiles?: number) => {
  const calls: string[] = []
  const update = vi.fn(async () => void calls.push('size'))
  const setPersonalStatus = vi.fn()
  const session = {
    me: { uid: 'alice', appearanceHeightTiles: 0.8 },
    data: { update },
    personalAppearance: { publish: vi.fn(async () => void calls.push('publish')) },
  }
  const state = {
    ctx: { session: { get: () => session } },
    editor: {
      importing: false,
      saving: false,
      loading: false,
      draft: { displayHeightTiles },
      setError: vi.fn(),
      save: vi.fn(async () => {}),
    },
    verified: { manifest: { payloads: [] }, payloadBlobs: new Map() },
    blockers: [],
    exportBusy: { current: false },
    exportProcessing: { current: null },
    personalBusy: false,
    setPersonalBusy: vi.fn(),
    setPersonalStatus,
    setExporting: vi.fn(),
    setPrepared: vi.fn(),
    setAppliedDraft: vi.fn(),
  } as unknown as WizardState
  return { apply: createApplyPrivateAppearance(state), calls, update, setPersonalStatus }
}

describe('character size when Creator applies an appearance', () => {
  test('keeps the saved Profile size when the Creator slider did not move', async () => {
    const { apply, calls, setPersonalStatus } = setup()
    await apply()
    expect(calls).toEqual(['publish'])
    expect(setPersonalStatus).toHaveBeenLastCalledWith('Personal appearance applied.')
  })

  test('saves the size from the Creator slider after publication', async () => {
    const { apply, calls, update } = setup(1.2)
    await apply()
    expect(calls).toEqual(['publish', 'size'])
    expect(update).toHaveBeenCalledWith(
      { collection: 'members', id: 'alice' },
      expect.objectContaining({ appearanceHeightTiles: 1.2 }),
    )
  })
})
