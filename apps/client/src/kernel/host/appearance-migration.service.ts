import type { SessionPort } from '@/kernel/ports/session.port.ts'
import type { PersonalAppearancePort } from '@/kernel/ports/personal-appearance.port.ts'
import { resolveAsset } from '@/shared/assets/asset-library.helper.ts'
import { actionSheetPackage } from '@/shared/assets/action-sheet-package.helper.ts'
import { staticAppearancePackage } from '@/shared/assets/static-appearance.helper.ts'
import { prepareAppearanceUpload } from '@/shared/assets/appearance-upload.helper.ts'

type MigrationResult = 'migrated' | 'skipped'
type LegacySource = { kind: 'original-avatar' | 'original-actions'; url: string }

const pending = new WeakMap<PersonalAppearancePort, Promise<MigrationResult>>()

const readOriginal = async (url: string): Promise<Blob> => {
  if (!/^(data:image\/(png|webp|jpeg|svg\+xml);base64,|https:\/\/|\/(?!\/)|\.\/)/i.test(url))
    throw new Error('Download this image and import it manually.')
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000) })
  if (!response.ok) throw new Error('The image could not be read.')
  if (Number(response.headers.get('Content-Length')) > 8 * 1024 * 1024)
    throw new Error('The image exceeds the 8 MiB source limit.')
  const image = await response.blob()
  if (!image.size || image.size > 8 * 1024 * 1024)
    throw new Error('The image exceeds the 8 MiB source limit.')
  return image.type === 'image/svg+xml'
    ? prepareAppearanceUpload(new File([image], 'original.svg', { type: image.type }))
    : image
}

const migrate = async (session: SessionPort): Promise<MigrationResult> => {
  const service = session.personalAppearance
  if (!service) return 'skipped'
  const uid = session.me.uid
  const current = await session.data.transact(async (transaction) => {
    const member = await transaction.get({ collection: 'members', id: uid })
    if (!member) return null
    const avatar = member.avatar
    if (!avatar.assetId && !avatar.actionAssetId && !avatar.customImageUrl) return null
    const library =
      avatar.assetId || avatar.actionAssetId
        ? await transaction.get({ collection: 'assetLibraries', id: uid })
        : null
    const imageAsset = resolveAsset(library, avatar.assetId)
    const actionAsset = resolveAsset(library, avatar.actionAssetId)
    const sources: LegacySource[] = []
    const imageUrl = imageAsset?.kind === 'avatar' ? imageAsset.imageUrl : avatar.customImageUrl
    if (imageUrl) sources.push({ kind: 'original-avatar', url: imageUrl })
    if (actionAsset?.kind === 'actions')
      sources.push({ kind: 'original-actions', url: actionAsset.imageUrl })
    return { avatar, sources }
  })
  if (!current) return 'skipped'
  const expected = {
    assetId: current.avatar.assetId,
    actionAssetId: current.avatar.actionAssetId,
    customImageUrl: current.avatar.customImageUrl,
  }
  const sources = [...current.sources].sort(
    (left, right) =>
      Number(right.kind === 'original-actions') - Number(left.kind === 'original-actions'),
  )
  const failures: string[] = []
  let migrated = false
  for (const source of sources) {
    try {
      const image = await readOriginal(source.url)
      const built =
        source.kind === 'original-actions'
          ? await actionSheetPackage(uid, image)
          : await staticAppearancePackage(uid, image)
      await service.archive(built.manifest, built.payloads, expected, true)
      migrated = true
    } catch (cause) {
      failures.push(
        `${source.kind === 'original-actions' ? 'Original actions' : 'Original avatar'}: ${cause instanceof Error ? cause.message : 'The source could not be imported.'}`,
      )
    }
  }
  if (current.sources.length === 0)
    failures.push('The original image is missing from your artwork library.')
  if (failures.length) throw new Error(failures.join(' '))
  return migrated ? 'migrated' : 'skipped'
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
