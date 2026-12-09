import { describe, expect, test, vi } from 'vitest'
import { legacyImageFile } from '@/plugins/lobby/animation-editor/legacy-image-import.helper.ts'
import type { AssetLibraryDoc } from '@/shared/data/asset-library.dto.ts'

const image =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4AWL6n8bwHwAAAP//t07F4gAAAAZJREFUAwAGPAJnX5i+PwAAAABJRU5ErkJggg=='

describe('legacy single-image import', () => {
  test('copies the existing PNG without changing its source reference', async () => {
    const avatar = { presetId: 'default', customImageUrl: image }
    const file = await legacyImageFile(avatar, null)
    expect(file.name).toBe('legacy-avatar.png')
    expect(file.type).toBe('image/png')
    expect(file.size).toBeGreaterThan(0)
    expect(avatar.customImageUrl).toBe(image)
  })

  test('reads a personal asset slot and refuses an unsafe source', async () => {
    const library: AssetLibraryDoc = {
      slots: {
        '0': { id: 'old-image', name: 'Old image', kind: 'avatar', imageUrl: image },
      },
      updatedAt: 0,
    }
    const file = await legacyImageFile({ presetId: 'default', assetId: 'old-image' }, library)
    expect(file.type).toBe('image/png')
    await expect(
      legacyImageFile({ presetId: 'default', customImageUrl: 'javascript:alert(1)' }, null),
    ).rejects.toThrow('Download this image')
  })

  test('uses image bytes when a legacy URL sends an inaccurate content type', async () => {
    const encoded = image.split(',')[1]
    const bytes = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0))
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(new Blob([bytes], { type: 'application/octet-stream' }))),
    )
    try {
      const file = await legacyImageFile(
        { presetId: 'default', customImageUrl: 'https://example.test/old-avatar' },
        null,
      )
      expect(file.type).toBe('image/png')
      expect(file.name).toBe('legacy-avatar.png')
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
