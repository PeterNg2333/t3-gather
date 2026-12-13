import { afterEach, describe, expect, test, vi } from 'vitest'
import { officeRenderer } from '@/plugins/lobby/office-renderer.helper.ts'

afterEach(() => vi.unstubAllGlobals())

describe('Office renderer selection', () => {
  test.each([
    ['ANGLE (SwiftShader Device)', 'canvas'],
    ['Mesa llvmpipe', 'canvas'],
    ['Microsoft Basic Render Driver', 'canvas'],
    ['ANGLE (Apple M2)', 'auto'],
    ['Intel Iris', 'auto'],
    [undefined, 'auto'],
  ])('chooses a renderer for %s and releases the probe', (name, expected) => {
    const loseContext = vi.fn()
    const getParameter = vi.fn(() => name)
    const getExtension = (key: string) =>
      key === 'WEBGL_lose_context' ? { loseContext } : name ? { UNMASKED_RENDERER_WEBGL: 1 } : null
    const getContext = vi.fn(() => ({ getExtension, getParameter }))
    vi.stubGlobal('document', { createElement: () => ({ getContext }) })
    expect(officeRenderer()).toBe(expected)
    expect(getContext).toHaveBeenCalledWith('webgl', { failIfMajorPerformanceCaveat: true })
    expect(loseContext).toHaveBeenCalledOnce()
    if (!name) expect(getParameter).not.toHaveBeenCalled()
  })

  test('restricted extensions do not block loading Office', () => {
    const getExtension = () => {
      throw new Error('Blocked extension')
    }
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ getExtension }) }) })
    expect(officeRenderer()).toBe('auto')
  })

  test('unavailable and restricted graphics APIs do not prevent entry', () => {
    const getContext = vi
      .fn()
      .mockReturnValueOnce(null)
      .mockImplementationOnce(() => {
        throw new Error('Blocked')
      })
    vi.stubGlobal('document', { createElement: () => ({ getContext }) })
    expect(officeRenderer()).toBe('canvas')
    expect(officeRenderer()).toBe('auto')
  })
})
