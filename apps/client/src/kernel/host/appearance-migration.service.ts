import type { SessionPort } from '@/kernel/ports/session.port.ts'
import type { PersonalAppearancePort } from '@/kernel/ports/personal-appearance.port.ts'
import { resolveAsset } from '@/shared/assets/asset-library.helper.ts'
import { staticAppearancePackage } from '@/shared/assets/static-appearance.helper.ts'

type MigrationResult = 'migrated' | 'skipped'

const pending = new WeakMap<PersonalAppearancePort, Promise<MigrationResult>>()

const migrate = async (session: SessionPort): Promise<MigrationResult> => {
  const service = session.personalAppearance
  if (!service || session.me.appearanceRef) return 'skipped'
  const uid = session.me.uid
  const current = await session.data.transact(async (transaction) => {
    const member = await transaction.get({ collection: 'members', id: uid })
    if (!member || member.appearanceRef || member.avatar.actionAssetId) return null
    const avatar = member.avatar
    if (!avatar.assetId && !avatar.customImageUrl) return null
    const library = avatar.assetId
      ? await transaction.get({ collection: 'assetLibraries', id: uid })
      : null
    const asset = avatar.assetId ? resolveAsset(library, avatar.assetId) : null
    const url = asset?.kind === 'avatar' ? asset.imageUrl : avatar.customImageUrl
    return url ? { avatar, url } : null
  })
  if (!current || (await service.active())) return 'skipped'
  if (!current.url.startsWith('data:image/png;base64,') && !current.url.startsWith('https://'))
    throw new Error('The original image must be imported as a PNG before migration.')
  const response = await fetch(current.url, { signal: AbortSignal.timeout(10_000) })
  if (!response.ok) throw new Error('The original image could not be read.')
  const image = await response.blob()
  const built = await staticAppearancePackage(uid, image)
  await service.publish(built.manifest, built.payloads, {
    assetId: current.avatar.assetId,
    customImageUrl: current.avatar.customImageUrl,
  })
  return 'migrated'
}

const migrateLegacyAppearance = (session: SessionPort): Promise<MigrationResult> => {
  const service = session.personalAppearance
  if (!service) return Promise.resolve('skipped')
  const current = pending.get(service)
  if (current) return current
  const operation = migrate(session).finally(() => pending.delete(service))
  pending.set(service, operation)
  return operation
}

export { migrateLegacyAppearance }
