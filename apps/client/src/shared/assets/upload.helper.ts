import { validateSvg } from './svg-validation.helper.ts'
import { ASSET_QUOTA, type AssetKind } from '@/shared/data/asset-library.dto.ts'
import { ACTION_PATTERN } from './action-pattern.helper.ts'

const UPLOAD_LIMITS = { sourceBytes: 2 * 1024 * 1024, dimension: 512, dataUrlLength: 196608 }

const isUploadedImage = (value: string): boolean =>
  value.length <= UPLOAD_LIMITS.dataUrlLength &&
  /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)

const prepareImageUpload = async (file: File): Promise<string> => {
  if (!file.size || file.size > UPLOAD_LIMITS.sourceBytes)
    throw new Error('Choose an SVG or PNG up to 2 MB.')
  const bytes = new Uint8Array(await file.arrayBuffer())
  const png = [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => bytes[index] === byte)
  if (!png) validateSvg(new TextDecoder().decode(bytes))
  const url = URL.createObjectURL(new Blob([bytes], { type: png ? 'image/png' : 'image/svg+xml' }))
  return Promise.resolve()
    .then(async () => {
      const image = new Image()
      image.src = url
      await image.decode()
      if (
        [image.naturalWidth, image.naturalHeight].some(
          (dimension) => dimension < 1 || dimension > 8192,
        )
      )
        throw new Error('Image dimensions must be between 1 and 8192 pixels.')
      const canvas = document.createElement('canvas')
      let size = UPLOAD_LIMITS.dimension
      while (size >= 64) {
        const ratio = Math.min(1, size / Math.max(image.naturalWidth, image.naturalHeight))
        canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio))
        canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio))
        const context = canvas.getContext('2d')
        if (!context) throw new Error('Image processing is unavailable.')
        context.drawImage(image, 0, 0, canvas.width, canvas.height)
        const dataUrl = canvas.toDataURL('image/png')
        if (isUploadedImage(dataUrl)) return dataUrl
        size = Math.floor(size * 0.75)
      }
      throw new Error('This image is too detailed. Please choose a smaller image.')
    })
    .finally(() => URL.revokeObjectURL(url))
}

const prepareAssetUpload = async (file: File, kind: AssetKind): Promise<string> => {
  const normalized = await prepareImageUpload(file)
  const image = new Image()
  image.src = normalized
  await image.decode()
  if (
    kind === 'actions' &&
    (image.naturalWidth !== ACTION_PATTERN.width || image.naturalHeight !== ACTION_PATTERN.height)
  ) {
    throw new Error(
      'Use the action pattern: a 256 × 320 PNG, 4 columns and 5 rows of 64 × 64 frames.',
    )
  }
  const canvas = document.createElement('canvas')
  let dimension = kind === 'background' ? 512 : 256
  do {
    const ratio =
      kind === 'actions'
        ? 1
        : Math.min(1, dimension / Math.max(image.naturalWidth, image.naturalHeight))
    canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Image processing is unavailable.')
    context.imageSmoothingEnabled = false
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    const dataUrl = canvas.toDataURL('image/png')
    if (dataUrl.length <= ASSET_QUOTA.imageLength) return dataUrl
    if (kind === 'actions') break
    dimension = Math.floor(dimension * 0.75)
  } while (dimension >= 32)
  throw new Error(
    'This image exceeds the 32 KiB asset limit. Use fewer colours or a simpler transparent image.',
  )
}

export { UPLOAD_LIMITS, isUploadedImage, prepareImageUpload, prepareAssetUpload, validateSvg }
