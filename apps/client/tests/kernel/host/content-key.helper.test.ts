import { describe, expect, test } from 'vitest'
import { contentKey } from '@/kernel/host/content-key.helper.ts'

const hash = 'a'.repeat(64)
const parts = { kind: 'appearance', scope: ['owner', 'package'], version: 'v-1', name: 'base' }

describe('contentKey', () => {
  test('builds a key that holds the version and the SHA-256 hash', () => {
    expect(contentKey({ ...parts, sha256: hash })).toBe(`appearance/owner/package/v-1/base#${hash}`)
  })

  test.each([
    ['a short hash', { ...parts, sha256: 'a'.repeat(63) }],
    ['an uppercase hash', { ...parts, sha256: 'A'.repeat(64) }],
    ['an empty version', { ...parts, version: '', sha256: hash }],
    ['a path separator in a segment', { ...parts, name: 'base/extra', sha256: hash }],
    ['a hash separator in a segment', { ...parts, name: `base#${hash}`, sha256: hash }],
    ['a missing scope', { ...parts, scope: [], sha256: hash }],
    ['an invalid kind', { ...parts, kind: 'Appearance', sha256: hash }],
    ['a dot segment', { ...parts, version: '..', sha256: hash }],
  ])('rejects %s', (_label, input) => {
    expect(contentKey(input)).toBeNull()
  })
})
