import { cutSolidBackground } from './background-cutout.helper.ts'

interface SourceImage {
  name: string
  url: string
  width: number
  height: number
  bytes: number
  mime: 'image/png' | 'image/jpeg' | 'image/webp'
}

interface PreparedSourceImage {
  file: File
  image: SourceImage
  originalFile: File | null
  backgroundRemoved: boolean
}

const MAX_SOURCE_BYTES = 8 * 1024 * 1024
const MAX_SOURCE_SIDE = 4096
const MAX_SOURCE_RGBA_BYTES = 32 * 1024 * 1024

const detectImageMime = (bytes: Uint8Array): SourceImage['mime'] | null => {
  if (
    bytes.length >= 8 &&
    [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value)
  )
    return 'image/png'
  if (bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255)
    return 'image/jpeg'
  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' &&
    String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP'
  )
    return 'image/webp'
  return null
}

const readSourceImage = async (file: File): Promise<SourceImage> => {
  if (file.name.length > 120) throw new Error('Image filename must be 120 characters or fewer.')
  if (file.size === 0 || file.size > MAX_SOURCE_BYTES)
    throw new Error('Choose an image smaller than 8 MiB.')
  const signature = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const mime = detectImageMime(signature)
  if (!mime) throw new Error('Choose a PNG, JPEG, or WebP image.')
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error('This image could not be decoded. Choose another file.')
  }
  try {
    if (
      bitmap.width < 1 ||
      bitmap.height < 1 ||
      bitmap.width > MAX_SOURCE_SIDE ||
      bitmap.height > MAX_SOURCE_SIDE ||
      bitmap.width * bitmap.height * 4 > MAX_SOURCE_RGBA_BYTES
    )
      throw new Error('Image dimensions exceed the 4096 px or 32 MiB preview limit.')
    return {
      name: file.name,
      url: URL.createObjectURL(file),
      width: bitmap.width,
      height: bitmap.height,
      bytes: file.size,
      mime,
    }
  } finally {
    bitmap.close()
  }
}

const pngBlob = (canvas: HTMLCanvasElement): Promise<Blob> =>
  new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob?.type === 'image/png') resolve(blob)
      else reject(new Error('Could not encode this image without quality loss.'))
    }, 'image/png')
  })

const optimizedPngBlob = (imageData: ImageData, signal?: AbortSignal): Promise<Blob> =>
  new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./png-encode.worker.ts', import.meta.url), {
      type: 'module',
    })
    let settled = false
    const cleanup = () => {
      settled = true
      clearTimeout(timeout)
      signal?.removeEventListener('abort', onAbort)
      worker.terminate()
    }
    const fail = (message: string) => {
      if (settled) return
      cleanup()
      reject(new Error(message))
    }
    const onAbort = () => fail('Image processing was cancelled.')
    const timeout = setTimeout(() => fail('Lossless PNG encoding timed out.'), 30_000)
    signal?.addEventListener('abort', onAbort, { once: true })
    worker.onmessage = (event: MessageEvent<{ bytes?: ArrayBuffer; error?: string }>) => {
      if (settled) return
      if (event.data.bytes instanceof ArrayBuffer) {
        cleanup()
        resolve(new Blob([event.data.bytes], { type: 'image/png' }))
      } else fail(event.data.error ?? 'Could not optimize PNG.')
    }
    worker.onerror = () => fail('Could not start the lossless PNG encoder.')
    if (signal?.aborted) {
      onAbort()
      return
    }
    try {
      worker.postMessage(imageData)
    } catch {
      fail('Could not send the image to the lossless PNG encoder.')
    }
  })

const losslessPngBlob = async (
  canvas: HTMLCanvasElement,
  imageData: ImageData,
  cutout: boolean,
  signal?: AbortSignal,
): Promise<Blob> => {
  if (signal?.aborted) throw new Error('Image processing was cancelled.')
  const controller = new AbortController()
  const accept = async (candidate: Promise<Blob>): Promise<Blob> => {
    const blob = await candidate
    if (cutout && blob.size > MAX_SOURCE_BYTES)
      throw new Error('The lossless PNG exceeds 8 MiB. Choose a smaller source image.')
    const signature = new Uint8Array(await blob.slice(0, 12).arrayBuffer())
    if (blob.type !== 'image/png' || detectImageMime(signature) !== 'image/png')
      throw new Error('Could not encode this image without quality loss.')
    return blob
  }
  let cancel = () => {}
  const cancelled = new Promise<never>((_resolve, reject) => {
    cancel = () => {
      controller.abort()
      reject(new Error('Image processing was cancelled.'))
    }
    signal?.addEventListener('abort', cancel, { once: true })
  })
  try {
    return await Promise.race([
      Promise.any([
        accept(pngBlob(canvas)),
        accept(optimizedPngBlob(imageData, controller.signal)),
      ]),
      cancelled,
    ])
  } catch (cause) {
    const failures: unknown[] = cause instanceof AggregateError ? cause.errors : [cause]
    const error = failures.find((failure) => failure instanceof Error)
    throw error instanceof Error
      ? error
      : new Error('Could not encode this image without quality loss.')
  } finally {
    signal?.removeEventListener('abort', cancel)
    controller.abort()
  }
}

const prepareSourceImage = async (
  file: File,
  signal?: AbortSignal,
): Promise<PreparedSourceImage> => {
  const original = await readSourceImage(file)
  try {
    if (signal?.aborted) throw new Error('Image processing was cancelled.')
    const bitmap = await createImageBitmap(file)
    const canvas = document.createElement('canvas')
    canvas.width = original.width
    canvas.height = original.height
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) throw new Error('This browser cannot process source images.')
    try {
      context.drawImage(bitmap, 0, 0)
    } finally {
      bitmap.close()
    }
    const imageData = context.getImageData(0, 0, original.width, original.height)
    const cutout = await cutSolidBackground(imageData.data, original.width, original.height)
    if (cutout) context.putImageData(imageData, 0, 0)
    const blob = await losslessPngBlob(canvas, imageData, Boolean(cutout), signal)
    if (signal?.aborted) throw new Error('Image processing was cancelled.')
    if (!cutout && blob.size >= file.size) {
      return { file, image: original, originalFile: null, backgroundRemoved: false }
    }
    if (blob.size > MAX_SOURCE_BYTES)
      throw new Error('The lossless PNG exceeds 8 MiB. Choose a smaller source image.')
    const name = `${file.name.replace(/\.[^.]+$/, '').slice(0, 116)}.png`
    const optimized = new File([blob], name, { type: 'image/png' })
    const image = await readSourceImage(optimized)
    if (signal?.aborted) {
      URL.revokeObjectURL(image.url)
      throw new Error('Image processing was cancelled.')
    }
    if (image.width !== original.width || image.height !== original.height) {
      URL.revokeObjectURL(image.url)
      throw new Error('The optimized image dimensions changed unexpectedly.')
    }
    URL.revokeObjectURL(original.url)
    return { file: optimized, image, originalFile: file, backgroundRemoved: Boolean(cutout) }
  } catch (cause) {
    URL.revokeObjectURL(original.url)
    throw cause
  }
}

export {
  detectImageMime,
  prepareSourceImage,
  readSourceImage,
  type PreparedSourceImage,
  type SourceImage,
}
