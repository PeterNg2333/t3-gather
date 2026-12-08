import { BUG_REPORT_CONFIG } from './constants.ts'
import { createScreenshotFilename, validateScreenshotFile } from './bug-report.helper.ts'

interface CapturedScreenshot {
  blob: Blob
  previewUrl: string
  width: number
  height: number
  filename: string
  source: 'screen' | 'canvas' | 'file' | 'paste'
}

const canvasToPngBlob = (canvas: HTMLCanvasElement): Promise<Blob> =>
  new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('Could not encode screenshot as PNG.'))
    }, 'image/png')
  })

const scaleToBounds = (width: number, height: number, maxWidth: number) => {
  if (width <= 0 || height <= 0) return { width: 1, height: 1 }
  const ratio = Math.min(1, maxWidth / width)
  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
  }
}

const captureCanvasElement = async (
  sourceCanvas: HTMLCanvasElement,
): Promise<CapturedScreenshot> => {
  const { width, height } = scaleToBounds(
    sourceCanvas.width || sourceCanvas.clientWidth,
    sourceCanvas.height || sourceCanvas.clientHeight,
    BUG_REPORT_CONFIG.maxCaptureWidth,
  )
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Screenshot canvas is unavailable.')
  context.drawImage(sourceCanvas, 0, 0, width, height)
  const blob = await canvasToPngBlob(canvas)
  return {
    blob,
    previewUrl: URL.createObjectURL(blob),
    width,
    height,
    filename: createScreenshotFilename(),
    source: 'canvas',
  }
}

const captureCurrentScreen = async (): Promise<CapturedScreenshot> => {
  const mediaDevices = navigator.mediaDevices
  if (mediaDevices && typeof mediaDevices.getDisplayMedia === 'function') {
    const stream = await mediaDevices.getDisplayMedia({
      video: { displaySurface: 'browser' },
      audio: false,
    })
    try {
      const video = document.createElement('video')
      video.srcObject = stream
      video.muted = true
      video.playsInline = true
      await new Promise<void>((resolve, reject) => {
        video.onloadedmetadata = () => resolve()
        video.onerror = () => reject(new Error('Could not read captured screen frame.'))
      })
      await video.play()
      const { width, height } = scaleToBounds(
        video.videoWidth,
        video.videoHeight,
        BUG_REPORT_CONFIG.maxCaptureWidth,
      )
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Screenshot canvas is unavailable.')
      context.drawImage(video, 0, 0, width, height)
      video.pause()
      video.srcObject = null
      const blob = await canvasToPngBlob(canvas)
      return {
        blob,
        previewUrl: URL.createObjectURL(blob),
        width,
        height,
        filename: createScreenshotFilename(),
        source: 'screen',
      }
    } finally {
      stream.getTracks().forEach((track) => track.stop())
    }
  }
  const activeCanvas = document.querySelector<HTMLCanvasElement>('main canvas')
  if (activeCanvas) {
    return captureCanvasElement(activeCanvas)
  }
  throw new Error(
    'Screen capture is not supported in this browser. Upload or paste an image instead.',
  )
}

const normalizeImageFile = async (
  file: File,
  source: 'file' | 'paste',
): Promise<CapturedScreenshot> => {
  const error = validateScreenshotFile(file)
  if (error) throw new Error(error)
  const sourceUrl = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = sourceUrl
    await image.decode()
    const { width, height } = scaleToBounds(
      image.naturalWidth,
      image.naturalHeight,
      BUG_REPORT_CONFIG.maxCaptureWidth,
    )
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Image processing is unavailable.')
    context.drawImage(image, 0, 0, width, height)
    const blob = await canvasToPngBlob(canvas)
    return {
      blob,
      previewUrl: URL.createObjectURL(blob),
      width,
      height,
      filename: createScreenshotFilename(),
      source,
    }
  } finally {
    URL.revokeObjectURL(sourceUrl)
  }
}

const copyScreenshotToClipboard = async (blob: Blob): Promise<boolean> => {
  if (
    typeof ClipboardItem === 'undefined' ||
    !navigator.clipboard ||
    typeof navigator.clipboard.write !== 'function'
  ) {
    return false
  }
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
    return true
  } catch {
    return false
  }
}

const downloadScreenshot = (screenshot: Pick<CapturedScreenshot, 'blob' | 'filename'>): void => {
  const url = URL.createObjectURL(screenshot.blob)
  const link = document.createElement('a')
  link.href = url
  link.download = screenshot.filename
  link.rel = 'noopener'
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
}

export {
  captureCanvasElement,
  captureCurrentScreen,
  copyScreenshotToClipboard,
  downloadScreenshot,
  normalizeImageFile,
}
export type { CapturedScreenshot }
