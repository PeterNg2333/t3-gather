import { APPEARANCE_LIMITS } from './appearance-package.dto.ts'
import { validateSvg } from './svg-validation.helper.ts'

const prepareAppearanceUpload = async (file: File): Promise<Blob> => {
  if (file.type !== 'image/svg+xml') return file
  if (!file.size || file.size > 2 * 1024 * 1024) throw new Error('Choose an SVG image up to 2 MiB.')
  const text = await file.text()
  validateSvg(text)
  const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }))
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const width = image.naturalWidth
    const height = image.naturalHeight
    if (
      width < 1 ||
      height < 1 ||
      width > APPEARANCE_LIMITS.atlasSide ||
      height > APPEARANCE_LIMITS.atlasSide ||
      width * height * 4 > APPEARANCE_LIMITS.atlasRgbaBytes
    )
      throw new Error('The SVG exceeds the appearance canvas limit.')
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('SVG conversion is unavailable.')
    context.drawImage(image, 0, 0)
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob?.type === 'image/png' && blob.size > 0) resolve(blob)
        else reject(new Error('The SVG could not be converted to PNG.'))
      }, 'image/png')
    })
  } finally {
    URL.revokeObjectURL(url)
  }
}

export { prepareAppearanceUpload }
