import { describe, expect, test } from 'vitest'
import { officeAppearance } from '@/plugins/skins/default/appearance.catalog.ts'
import {
  findOfficialAppearance,
  validOfficialAppearances,
} from '@/shared/assets/official-appearance.catalog.ts'

describe('official appearance versions', () => {
  test('retains an older version when the gallery hides it', () => {
    const first = { ...officeAppearance, galleryVisible: false }
    const second = { ...officeAppearance, versionId: 'v2', name: 'Studio Avatar 2' }
    const catalog = validOfficialAppearances({ first, second })
    expect(Object.keys(catalog)).toEqual(['studio-avatar-one/v1', 'studio-avatar-one/v2'])
    expect(
      findOfficialAppearance(catalog, {
        source: 'official',
        packageId: 'studio-avatar-one',
        versionId: 'v1',
      }),
    ).toEqual(first)
    expect(
      findOfficialAppearance(catalog, {
        source: 'official',
        packageId: 'studio-avatar-one',
        versionId: 'v2',
      }),
    ).toEqual(second)
    expect(
      findOfficialAppearance(catalog, {
        source: 'official',
        packageId: 'studio-avatar-one',
        versionId: 'v3',
      }),
    ).toBeNull()
  })
})
