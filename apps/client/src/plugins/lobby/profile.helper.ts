import type { AssetLibraryDoc } from '@/shared/data/asset-library.dto.ts'
import { resolveAsset } from '@/shared/assets/asset-library.helper.ts'

interface AvatarChoice {
  presetId: string
  assetId: string
  actionAssetId: string
  mountAssetId: string
  legacyImage: string
}

const avatarPayload = (library: AssetLibraryDoc | null, choice: AvatarChoice) => {
  const { presetId, assetId, actionAssetId, mountAssetId, legacyImage } = choice
  return {
    presetId,
    ...(assetId && resolveAsset(library, assetId) ? { assetId } : {}),
    ...(actionAssetId && resolveAsset(library, actionAssetId) ? { actionAssetId } : {}),
    ...(resolveAsset(library, mountAssetId)?.imageUrl ? { mountAssetId } : {}),
    ...(!assetId && legacyImage ? { customImageUrl: legacyImage } : {}),
  }
}

export { avatarPayload }
export type { AvatarChoice }
