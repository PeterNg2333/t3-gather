import { describe, expect, test, vi } from 'vitest'
import { adoptCreatorHeight } from '@/kernel/host/appearance-height.service.ts'
import { SERVER_TIME } from '@/kernel/ports/data.port.ts'
import type { SessionPort } from '@/kernel/ports/session.port.ts'
import { createFakeSession, member } from './session.fixture.ts'

const ref = {
  source: 'personal',
  ownerUid: 'alice',
  packageId: 'appearance-1',
  versionId: 'v1',
} as const

const setup = ({
  me = {},
  stored = {},
  manifest = {},
}: {
  me?: Partial<SessionPort['me']>
  stored?: object
  manifest?: object
}) => {
  const { session } = createFakeSession()
  const merge = vi.fn()
  const readManifest = vi.fn(async () => ({ ...ref, displayHeightTiles: 2, ...manifest }))
  const transact = vi.fn((work: (transaction: unknown) => Promise<void>) =>
    work({ get: async () => ({ ...member('Alice'), appearanceRef: ref, ...stored }), merge }),
  )
  const adopt = () =>
    adoptCreatorHeight({
      ...session,
      me: { ...session.me, appearanceRef: ref, ...me },
      data: { transact },
      personalAppearance: { manifest: readManifest },
    } as unknown as SessionPort)
  return { adopt, merge, readManifest, transact }
}

describe('character size from Creator', () => {
  test('becomes the Profile size when the member has no Profile size', async () => {
    const { adopt, merge, readManifest } = setup({})
    await adopt()
    expect(readManifest).toHaveBeenCalledWith(ref)
    expect(merge).toHaveBeenCalledExactlyOnceWith(
      { collection: 'members', id: 'alice' },
      { appearanceHeightTiles: 2, updatedAt: SERVER_TIME },
    )
  })

  test('is not read when Profile has a size or the appearance is not personal', async () => {
    for (const me of [
      { appearanceHeightTiles: 0.5 },
      { appearanceRef: undefined },
      { appearanceRef: { source: 'default' } as const },
    ]) {
      const { adopt, readManifest, transact } = setup({ me })
      await adopt()
      expect(readManifest).not.toHaveBeenCalled()
      expect(transact).not.toHaveBeenCalled()
    }
  })

  test('writes nothing when the member never moved the Creator slider', async () => {
    for (const manifest of [{ displayHeightTiles: 1.5 }, { packageId: 'original-avatar' }]) {
      const { adopt, transact } = setup({ manifest })
      await adopt()
      expect(transact).not.toHaveBeenCalled()
    }
  })

  test('keeps a Profile size or appearance that another tab saved first', async () => {
    for (const stored of [
      { appearanceHeightTiles: 1 },
      { appearanceRef: { ...ref, versionId: 'v2' } },
    ]) {
      const { adopt, merge, transact } = setup({ stored })
      await adopt()
      expect(transact).toHaveBeenCalledOnce()
      expect(merge).not.toHaveBeenCalled()
    }
  })
})
