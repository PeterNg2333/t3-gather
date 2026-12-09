import { afterEach, describe, expect, test, vi } from 'vitest'
import { staticAppearancePackage } from '@/shared/assets/static-appearance.helper.ts'
import { selectAppearanceFrame } from '@/shared/assets/appearance-timeline.helper.ts'
import { validateAppearanceManifest } from '@/shared/assets/appearance-package.dto.ts'

const png = new Blob(
  [
    Uint8Array.from(
      atob(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4AWL6n8bwHwAAAP//t07F4gAAAAZJREFUAwAGPAJnX5i+PwAAAABJRU5ErkJggg==',
      ),
      (character) => character.charCodeAt(0),
    ),
  ],
  { type: 'image/png' },
)

afterEach(() => vi.unstubAllGlobals())

describe('single-image appearance patch', () => {
  test.each([
    { width: 64, height: 64, tiles: 1 },
    { width: 64, height: 96, tiles: 1.5 },
    { width: 96, height: 32, tiles: 1 },
  ])(
    'preserves legacy image size and static directions for $width × $height',
    async ({ width, height, tiles }) => {
      vi.stubGlobal('createImageBitmap', async () => ({ width, height, close() {} }))
      const result = await staticAppearancePackage('teammate-1', png)
      expect(validateAppearanceManifest(result.manifest)).toEqual([])
      expect(result.manifest.displayHeightTiles).toBe(tiles)
      expect(result.manifest.canvasSize.h).toBe(Math.max(width, height))
      expect(result.payloads).toHaveLength(2)
      expect(result.payloads[0].blob).toBe(result.payloads[1].blob)
      for (const action of ['idle', 'walk']) {
        for (const facing of ['up', 'down', 'left', 'right']) {
          const selected = selectAppearanceFrame(result.manifest, action, facing, 5_000, false)
          expect(selected?.frame.payloadId).toBe('image')
          expect(selected?.mirrored).toBe(facing === 'left')
        }
      }
      expect((await staticAppearancePackage('teammate-1', png)).manifest.versionId).toBe(
        result.manifest.versionId,
      )
    },
  )

  test('rejects invalid and oversized image data without creating a package', async () => {
    vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }))
    await expect(staticAppearancePackage('teammate-1', new Blob(['not an image']))).rejects.toThrow(
      'PNG, WebP, or JPEG',
    )
    const oversized = new Uint8Array(256 * 1024 + 1)
    oversized.set([137, 80, 78, 71, 13, 10, 26, 10])
    await expect(staticAppearancePackage('teammate-1', new Blob([oversized]))).rejects.toThrow(
      '256 KiB',
    )
  })

  test('converts a legacy JPEG to a lossless PNG package', async () => {
    const close = vi.fn()
    vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close }))
    vi.stubGlobal('document', {
      createElement: () => ({
        getContext: () => ({ drawImage: vi.fn() }),
        toBlob: (callback: (blob: Blob) => void) => callback(png),
      }),
    })
    const jpeg = new Blob([Uint8Array.of(255, 216, 255, 217)], { type: 'image/jpeg' })
    const result = await staticAppearancePackage('teammate-1', jpeg)
    expect(result.manifest.payloads.map((item) => item.mime)).toEqual(['image/png', 'image/png'])
    expect(result.payloads[0].blob).toBe(png)
    expect(close).toHaveBeenCalledOnce()
  })
})
