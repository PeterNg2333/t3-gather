import { describe, expect, test } from 'vitest'
import { PersonalBlobCache } from '@/kernel/firebase/personal-blob-cache.ts'

describe('personal appearance cache', () => {
  test('does not restore a late payload after cache clear or account change', async () => {
    const cache = new PersonalBlobCache()
    const key = 'viewer/owner/package/v1/base'
    const blob = new Blob(['image'], { type: 'image/png' })
    try {
      const beforeClear = cache.token()
      await cache.put(key, 'hash', blob, beforeClear)
      expect(await cache.get(key, 'hash')).toBe(blob)
      await cache.clearCache()
      expect(await cache.get(key, 'hash')).toBeNull()
      await cache.put(key, 'hash', blob, beforeClear)
      expect(await cache.get(key, 'hash')).toBeNull()
      await cache.put(key, 'hash', blob, cache.token())
      expect(await cache.get(key, 'hash')).toBe(blob)
    } finally {
      await cache.clearSession('viewer')
    }
    expect(await cache.get(key, 'hash')).toBeNull()
  })
})
