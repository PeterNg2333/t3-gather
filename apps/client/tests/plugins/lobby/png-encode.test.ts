import { afterEach, describe, expect, test, vi } from 'vitest'
import {
  losslessCanvasPng,
  optimizedPngBlob,
} from '@/plugins/lobby/animation-editor/png-encode.helper.ts'

const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])
const pixels = {
  width: 64,
  height: 64,
  colorSpace: 'srgb',
  data: new Uint8ClampedArray(64 * 64 * 4),
} satisfies ImageData
const canvas = (bytes = 501 * 1024) =>
  ({
    width: 64,
    height: 64,
    getContext: () => ({ getImageData: () => pixels }),
    toBlob: (callback: (blob: Blob | null) => void) =>
      callback(
        new Blob([signature, new Uint8Array(bytes - signature.length)], { type: 'image/png' }),
      ),
  }) as unknown as HTMLCanvasElement

const workerWith = (encode: (worker: Worker, data: ImageData) => void) => {
  const terminate = vi.fn()
  const postMessage = vi.fn()
  class Encoder {
    onmessage: Worker['onmessage'] = null
    onerror: Worker['onerror'] = null
    terminate = terminate
    postMessage(data: ImageData) {
      postMessage(data)
      encode(this as unknown as Worker, data)
    }
  }
  vi.stubGlobal('Worker', Encoder)
  return { terminate, postMessage }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('lossless PNG export encoding', () => {
  test('uses the source encoder for a smaller PNG without resizing or changing pixels', async () => {
    const { terminate, postMessage } = workerWith((worker) => {
      worker.onmessage?.call(worker, { data: { bytes: signature.buffer } } as MessageEvent)
    })
    const input = canvas()
    const result = await losslessCanvasPng(input)
    expect(result.size).toBe(signature.length)
    expect(result.type).toBe('image/png')
    expect(postMessage).toHaveBeenCalledWith(pixels)
    expect(input.width).toBe(64)
    expect(input.height).toBe(64)
    expect(pixels.data.every((value) => value === 0)).toBe(true)
    expect(terminate).toHaveBeenCalledOnce()
  })

  test('keeps the smaller native lossless PNG when optimization grows the file', async () => {
    const { terminate } = workerWith((worker) => {
      worker.onmessage?.call(worker, { data: { bytes: new ArrayBuffer(2048) } } as MessageEvent)
    })
    expect((await losslessCanvasPng(canvas(1024))).size).toBe(1024)
    expect(terminate).toHaveBeenCalledOnce()
  })

  test('falls back to native PNG on worker failure and releases the worker', async () => {
    const { terminate } = workerWith((worker) => worker.onerror?.call(worker, {} as ErrorEvent))
    expect((await losslessCanvasPng(canvas(1024))).size).toBe(1024)
    expect(terminate).toHaveBeenCalledOnce()
  })

  test('times out a stalled encoder, terminates it, and keeps a valid native PNG', async () => {
    vi.useFakeTimers()
    const { terminate } = workerWith(() => {})
    const pending = losslessCanvasPng(canvas(1024))
    await vi.advanceTimersByTimeAsync(30_000)
    expect((await pending).size).toBe(1024)
    expect(terminate).toHaveBeenCalledOnce()
    expect(vi.getTimerCount()).toBe(0)
  })

  test('cancels active encoding without returning a fallback result', async () => {
    const { terminate } = workerWith(() => {})
    const controller = new AbortController()
    const pending = optimizedPngBlob(pixels, controller.signal)
    const rejected = expect(pending).rejects.toThrow('cancelled')
    controller.abort()
    await rejected
    expect(terminate).toHaveBeenCalledOnce()
  })

  test('rejects empty encoder output and null native output', async () => {
    const { terminate } = workerWith((worker) => {
      worker.onmessage?.call(worker, { data: { bytes: new ArrayBuffer(0) } } as MessageEvent)
    })
    expect((await losslessCanvasPng(canvas(1024))).size).toBe(1024)
    expect(terminate).toHaveBeenCalledOnce()
    const input = canvas()
    input.toBlob = (callback) => callback(null)
    await expect(losslessCanvasPng(input)).rejects.toThrow('without quality loss')
  })
})
