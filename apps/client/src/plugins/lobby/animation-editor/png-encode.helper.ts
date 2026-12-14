const pngBlob = (canvas: HTMLCanvasElement): Promise<Blob> =>
  new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob?.type === 'image/png' && blob.size > 0) resolve(blob)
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
      if (event.data.bytes instanceof ArrayBuffer && event.data.bytes.byteLength > 0) {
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

const losslessCanvasPng = async (
  canvas: HTMLCanvasElement,
  signal?: AbortSignal,
): Promise<Blob> => {
  signal?.throwIfAborted()
  const native = await pngBlob(canvas)
  signal?.throwIfAborted()
  try {
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) return native
    const optimized = await optimizedPngBlob(
      context.getImageData(0, 0, canvas.width, canvas.height),
      signal,
    )
    return optimized.size < native.size ? optimized : native
  } catch (cause) {
    if (signal?.aborted) throw cause
    return native
  }
}

export { losslessCanvasPng, optimizedPngBlob, pngBlob }
