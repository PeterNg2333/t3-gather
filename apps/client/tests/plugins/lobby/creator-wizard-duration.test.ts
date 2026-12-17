import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, test, vi } from 'vitest'
import { WizardAsideAction } from '@/plugins/lobby/animation-editor/CreatorWizardAsideActions.tsx'
import {
  applyFrameDuration,
  changeDurationDraft,
  commitDurationDraft,
} from '@/plugins/lobby/animation-editor/duration-input.helper.ts'
import type { WizardModel } from '@/plugins/lobby/animation-editor/creator-wizard.controller.ts'

const frameModel = (layer: 'base' | 'extra'): WizardModel => {
  const frames = [
    { sourceId: 'src-1', cellIndex: 0, durationMs: 125 },
    { sourceId: 'src-1', cellIndex: 1, durationMs: 200 },
  ]
  const extra = [
    { sourceId: 'src-1', cellIndex: 4, splitAtMs: 60 },
    { sourceId: 'src-1', cellIndex: 5, splitAtMs: 90 },
  ]
  return {
    step: 'timeline',
    action: 'idle',
    facing: 'down',
    editor: { draft: { clips: { idle: { down: { frames, extra } } } } },
    clip: { frames, extra },
    frames,
    displayFrames: frames,
    mirrored: false,
    currentFrame: {
      sourceId: 'src-1',
      cellIndex: layer === 'extra' ? 4 : 0,
      durationMs: 125,
      layer,
      baseIndex: 0,
    },
    sourceNames: { 'src-1': 'hero.png' },
    selectClip: vi.fn(),
    toggleMirror: vi.fn(),
    changeFrames: vi.fn(),
  } as unknown as WizardModel
}

describe('Creator frame duration input', () => {
  test('allows clearing, backspacing, and multi-digit typing before committing', () => {
    expect(changeDurationDraft('', 50, 1000)).toEqual({ draft: '', commit: null })

    expect(changeDurationDraft('2', 50, 1000)).toEqual({ draft: '2', commit: null })
    expect(changeDurationDraft('25', 50, 1000)).toEqual({ draft: '25', commit: null })
    expect(changeDurationDraft('250', 50, 1000)).toEqual({ draft: '250', commit: 250 })

    expect(changeDurationDraft('12', 50, 1000)).toEqual({ draft: '12', commit: null })
    expect(changeDurationDraft('120', 50, 1000)).toEqual({ draft: '120', commit: 120 })
  })

  test('clamps out-of-range values on commit and ignores blank or unchanged drafts', () => {
    expect(commitDurationDraft('30', 125, 50, 1000)).toBe(50)
    expect(commitDurationDraft('2000', 125, 50, 1000)).toBe(1000)
    expect(commitDurationDraft('30', 50, 50, 1000)).toBeNull()
    expect(commitDurationDraft('', 125, 50, 1000)).toBeNull()
    expect(commitDurationDraft(null, 125, 50, 1000)).toBeNull()
  })

  test('supports typing and clamping Split after (ms) within base frame duration', () => {
    expect(changeDurationDraft('75', 1, 124)).toEqual({ draft: '75', commit: 75 })
    expect(changeDurationDraft('150', 1, 124)).toEqual({ draft: '150', commit: null })
    expect(commitDurationDraft('0', 60, 1, 124)).toBe(1)
    expect(commitDurationDraft('150', 60, 1, 124)).toBe(124)
  })

  test('updates frame durations and keeps splitAtMs inside reduced base durations', () => {
    const frames = [
      { sourceId: 'src-1', cellIndex: 0, durationMs: 125 },
      { sourceId: 'src-1', cellIndex: 1, durationMs: 200 },
    ]
    const extra = [
      { sourceId: 'src-1', cellIndex: 4, splitAtMs: 80 },
      { sourceId: 'src-1', cellIndex: 5, splitAtMs: 90 },
    ]
    const narrowed = applyFrameDuration(frames, extra, 0, 'base', 60)
    expect(narrowed?.frames[0].durationMs).toBe(60)
    expect(narrowed?.extra?.[0].splitAtMs).toBe(30)

    const split = applyFrameDuration(frames, extra, 0, 'extra', 45)
    expect(split?.extra?.[0].splitAtMs).toBe(45)
    expect(applyFrameDuration(frames, extra, 0, 'extra', 125)).toBeNull()
  })

  test('renders Base duration and Split after numeric inputs with exact bounds', () => {
    const baseHtml = renderToStaticMarkup(
      createElement(WizardAsideAction, { model: frameModel('base') }),
    )
    expect(baseHtml).toContain('Base duration (ms)')
    expect(baseHtml).toContain('min="50"')
    expect(baseHtml).toContain('max="1000"')
    expect(baseHtml).toContain('value="125"')

    const extraHtml = renderToStaticMarkup(
      createElement(WizardAsideAction, { model: frameModel('extra') }),
    )
    expect(extraHtml).toContain('Split after (ms)')
    expect(extraHtml).toContain('min="1"')
    expect(extraHtml).toContain('max="124"')
    expect(extraHtml).toContain('value="60"')
  })
})
