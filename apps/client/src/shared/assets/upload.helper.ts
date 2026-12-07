const UPLOAD_LIMITS = { sourceBytes: 2 * 1024 * 1024, dimension: 512, dataUrlLength: 196608 }

const isUploadedImage = (value: string): boolean =>
  value.length <= UPLOAD_LIMITS.dataUrlLength &&
  /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)

const validateSvg = (text: string): void => {
  if (/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(text))
    throw new Error('SVG must be self-contained.')
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml')
  if (doc.querySelector('parsererror') || doc.documentElement.localName !== 'svg')
    throw new Error('Invalid SVG image.')
  for (const element of doc.querySelectorAll('*')) {
    if (
      [
        'script',
        'foreignobject',
        'iframe',
        'object',
        'embed',
        'image',
        'style',
        'animate',
        'animatetransform',
        'set',
      ].includes(element.localName.toLowerCase())
    )
      throw new Error('SVG must contain static shapes without scripts, images, or stylesheets.')
    for (const attr of element.attributes) {
      if (attr.name === 'xmlns' || attr.name.startsWith('xmlns:')) continue
      if (
        /^on/i.test(attr.name) ||
        /@import|javascript:|https?:|\/\//i.test(attr.value) ||
        (/href$/i.test(attr.name) && !attr.value.startsWith('#')) ||
        [...attr.value.matchAll(/url\(([^)]*)\)/gi)].some(
          (match) =>
            !match[1]
              .trim()
              .replace(/^['"]|['"]$/g, '')
              .startsWith('#'),
        )
      )
        throw new Error('SVG must not contain active content or external resources.')
    }
  }
}

const prepareImageUpload = async (file: File): Promise<string> => {
  if (!file.size || file.size > UPLOAD_LIMITS.sourceBytes)
    throw new Error('Choose an SVG or PNG up to 2 MB.')
  const bytes = new Uint8Array(await file.arrayBuffer())
  const png = [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => bytes[index] === byte)
  if (!png) validateSvg(new TextDecoder().decode(bytes))
  const url = URL.createObjectURL(new Blob([bytes], { type: png ? 'image/png' : 'image/svg+xml' }))
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    if (
      !image.naturalWidth ||
      !image.naturalHeight ||
      image.naturalWidth > 8192 ||
      image.naturalHeight > 8192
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
  } finally {
    URL.revokeObjectURL(url)
  }
}

export { UPLOAD_LIMITS, isUploadedImage, prepareImageUpload, validateSvg }
