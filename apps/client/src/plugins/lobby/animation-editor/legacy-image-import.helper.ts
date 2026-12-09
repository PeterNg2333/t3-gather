import { resolveAsset } from '@/shared/assets/asset-library.helper.ts'
import type { AssetLibraryDoc } from '@/shared/data/asset-library.dto.ts'
import type { AvatarSpec } from '@/shared/types.ts'
import { detectImageMime } from './source-image.helper.ts'

const MAX_LEGACY_SOURCE_BYTES = 8 * 1024 * 1024

const legacyImageFile = async (
  avatar: AvatarSpec,
  library: AssetLibraryDoc | null,
): Promise<File> => {
  const url = resolveAsset(library, avatar.assetId)?.imageUrl ?? avatar.customImageUrl
  if (!url) throw new Error('Your current appearance has no single image to import.')
  if (!url.startsWith('data:image/png;base64,') && !url.startsWith('https://'))
    throw new Error('Download this image and import the PNG manually.')
  let response: Response
  try {
    response = await fetch(url)
  } catch {
    throw new Error(
      'This image cannot be read in the browser. Download it and import the PNG manually.',
    )
  }
  if (!response.ok) throw new Error('Could not read the current image.')
  if (Number(response.headers.get('Content-Length')) > MAX_LEGACY_SOURCE_BYTES)
    throw new Error('The current image exceeds the 8 MiB import limit.')
  const blob = await response.blob()
  if (blob.size === 0 || blob.size > MAX_LEGACY_SOURCE_BYTES)
    throw new Error('The current image exceeds the 8 MiB import limit.')
  const mime = detectImageMime(new Uint8Array(await blob.slice(0, 12).arrayBuffer()))
  if (!mime) throw new Error('This image format is unsupported. Import it manually.')
  const extension = mime === 'image/jpeg' ? 'jpg' : mime.split('/')[1]
  return new File([blob], `legacy-avatar.${extension}`, { type: mime })
}

export { legacyImageFile }
