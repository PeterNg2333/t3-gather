import { BILLIARDS_ART } from '@/plugins/games/billiards/assets.manifest.ts'

type ArtKey = keyof typeof BILLIARDS_ART

const images = new Map<ArtKey, HTMLImageElement>()

const artImage = (key: ArtKey): HTMLImageElement | null => {
  if (typeof Image === 'undefined') return null
  let image = images.get(key)
  if (!image) {
    image = new Image()
    image.decoding = 'async'
    image.src = BILLIARDS_ART[key]
    images.set(key, image)
  }
  return image.complete && image.naturalWidth > 0 ? image : null
}

export { artImage }
