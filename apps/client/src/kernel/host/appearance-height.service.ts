import { SERVER_TIME } from '@/kernel/ports/data.port.ts'
import type { SessionPort } from '@/kernel/ports/session.port.ts'
import { creatorHeight } from '@/shared/assets/appearance-size.helper.ts'

const adoptCreatorHeight = async ({ me, data, personalAppearance }: SessionPort): Promise<void> => {
  const { uid, appearanceRef, appearanceHeightTiles } = me
  if (appearanceHeightTiles !== undefined || appearanceRef?.source !== 'personal') return
  const manifest = await personalAppearance?.manifest(appearanceRef)
  const tiles = manifest ? creatorHeight(manifest) : undefined
  if (tiles === undefined) return
  const ref = { collection: 'members', id: uid } as const
  await data.transact(async (transaction) => {
    const member = await transaction.get(ref)
    if (!member || member.appearanceHeightTiles !== undefined) return
    if (JSON.stringify(member.appearanceRef) !== JSON.stringify(appearanceRef)) return
    transaction.merge(ref, { appearanceHeightTiles: tiles, updatedAt: SERVER_TIME })
  })
}

export { adoptCreatorHeight }
