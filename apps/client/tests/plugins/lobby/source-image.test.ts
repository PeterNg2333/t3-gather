import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { prepareSourceImage } from '@/plugins/lobby/animation-editor/source-image.helper.ts'
import { cutSolidBackground } from '@/plugins/lobby/animation-editor/background-cutout.helper.ts'

vi.mock('@/plugins/lobby/animation-editor/background-cutout.helper.ts', () => ({
  cutSolidBackground: vi.fn(async () => null),
}))

const png = (size = 128): Blob => {
  const bytes = new Uint8Array(size)
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10])
  return new Blob([bytes], { type: 'image/png' })
}

const file = () => new File([png(256)], 'source.png', { type: 'image/png' })
const workers: EncoderWorker[] = []
const nativeCallbacks: BlobCallback[] = []
const bitmaps: { width: number; height: number; close: ReturnType<typeof vi.fn> }[] = []
const bitmap = () => {
  const value = { width: 2, height: 2, close: vi.fn() }
  bitmaps.push(value)
  return value
}
const decode = vi.fn(async () => bitmap())
const putImageData = vi.fn()

class EncoderWorker {
  onmessage: ((event: MessageEvent<{ bytes?: ArrayBuffer; error?: string }>) => void) | null = null
  onerror: (() => void) | null = null
  readonly terminate = vi.fn()
  readonly postMessage = vi.fn()
  constructor() {
    workers.push(this)
  }
  async success(blob = png()): Promise<void> {
    this.onmessage?.(new MessageEvent('message', { data: { bytes: await blob.arrayBuffer() } }))
  }
  failure(message: string): void {
    this.onmessage?.(new MessageEvent('message', { data: { error: message } }))
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  workers.length = 0
  nativeCallbacks.length = 0
  bitmaps.length = 0
  decode.mockReset().mockImplementation(async () => bitmap())
  putImageData.mockClear()
  vi.mocked(cutSolidBackground).mockReset().mockResolvedValue(null)
  vi.stubGlobal('Worker', EncoderWorker)
  vi.stubGlobal('createImageBitmap', decode)
  vi.stubGlobal('document', {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => ({
        drawImage: vi.fn(),
        getImageData: () => ({ data: new Uint8ClampedArray(16), width: 2, height: 2 }),
        putImageData,
      }),
      toBlob: (receive: BlobCallback) => nativeCallbacks.push(receive),
    }),
  })
  let nextUrl = 0
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:source-${++nextUrl}`)
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const encodingStarted = (count = 1) => vi.waitFor(() => expect(workers).toHaveLength(count))
const withCutout = () =>
  vi
    .mocked(cutSolidBackground)
    .mockResolvedValue({ pixels: new Uint8ClampedArray(16), removedPixels: 1 })

describe('Creator opportunistic lossless PNG preparation', () => {
  test('a silent optional worker does not block the native PNG or wait for its deadline', async () => {
    const original = file()
    const preparing = prepareSourceImage(original)
    await encodingStarted()
    expect(vi.getTimerCount()).toBe(1)
    const before = Date.now()
    nativeCallbacks[0](png())
    const prepared = await preparing
    expect(Date.now()).toBe(before)
    expect(prepared.file.size).toBe(128)
    expect(prepared.originalFile).toBe(original)
    expect(prepared.backgroundRemoved).toBe(false)
    expect(workers[0].terminate).toHaveBeenCalledOnce()
    expect(vi.getTimerCount()).toBe(0)
    expect(bitmaps.every((value) => value.close.mock.calls.length === 1)).toBe(true)
  })

  test('keeps a worker-first PNG and ignores a later native result without leaking URLs', async () => {
    const preparing = prepareSourceImage(file())
    await encodingStarted()
    await workers[0].success(png(64))
    const prepared = await preparing
    expect(prepared.file.size).toBe(64)
    expect(workers[0].terminate).toHaveBeenCalledOnce()
    nativeCallbacks[0](png(32))
    await vi.advanceTimersByTimeAsync(0)
    expect(URL.createObjectURL).toHaveBeenCalledTimes(2)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:source-1')
    expect(URL.revokeObjectURL).not.toHaveBeenCalledWith(prepared.image.url)
  })

  test('does not accept an oversized native cutout while a smaller optimized PNG is pending', async () => {
    withCutout()
    const original = file()
    const preparing = prepareSourceImage(original)
    let settled = false
    void preparing.then(() => {
      settled = true
    })
    await encodingStarted()
    nativeCallbacks[0](png(8 * 1024 * 1024 + 1))
    await vi.advanceTimersByTimeAsync(0)
    expect(settled).toBe(false)
    expect(workers[0].terminate).not.toHaveBeenCalled()
    await workers[0].success()
    const prepared = await preparing
    expect(prepared.file.size).toBe(128)
    expect(prepared.originalFile).toBe(original)
    expect(prepared.backgroundRemoved).toBe(true)
    expect(putImageData).toHaveBeenCalledOnce()
  })

  test('preserves the quota error when neither cutout encoder produces an acceptable PNG', async () => {
    withCutout()
    const preparing = prepareSourceImage(file())
    const failure = expect(preparing).rejects.toThrow('exceeds 8 MiB')
    await encodingStarted()
    nativeCallbacks[0](png(8 * 1024 * 1024 + 1))
    workers[0].failure('optional encoder failed')
    await failure
    expect(workers[0].terminate).toHaveBeenCalledOnce()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:source-1')
  })

  test('retains the original validated file when a native PNG is larger and no background changed', async () => {
    const original = file()
    const preparing = prepareSourceImage(original)
    await encodingStarted()
    nativeCallbacks[0](png(8 * 1024 * 1024 + 1))
    const prepared = await preparing
    expect(prepared.file).toBe(original)
    expect(prepared.originalFile).toBeNull()
    expect(prepared.backgroundRemoved).toBe(false)
    expect(URL.revokeObjectURL).not.toHaveBeenCalledWith(prepared.image.url)
    expect(workers[0].terminate).toHaveBeenCalledOnce()
  })

  test('a failed worker leaves the native lossless path available', async () => {
    const preparing = prepareSourceImage(file())
    await encodingStarted()
    workers[0].failure('WASM initialization failed')
    nativeCallbacks[0](png())
    expect((await preparing).file.type).toBe('image/png')
    expect(workers[0].terminate).toHaveBeenCalledOnce()
  })

  test('an invalid worker PNG cannot beat the valid browser-native result', async () => {
    const preparing = prepareSourceImage(file())
    await encodingStarted()
    await workers[0].success(new Blob(['invalid PNG'], { type: 'image/png' }))
    nativeCallbacks[0](png())
    expect((await preparing).file.size).toBe(128)
    expect(workers[0].terminate).toHaveBeenCalledOnce()
  })

  test('parent cancellation terminates the worker and rejects without waiting for native encoding', async () => {
    const controller = new AbortController()
    const preparing = prepareSourceImage(file(), controller.signal)
    const cancelled = expect(preparing).rejects.toThrow('cancelled')
    await encodingStarted()
    controller.abort()
    await cancelled
    expect(workers[0].terminate).toHaveBeenCalledOnce()
    expect(vi.getTimerCount()).toBe(0)
    nativeCallbacks[0](png())
    await workers[0].success()
    await vi.advanceTimersByTimeAsync(0)
    expect(URL.createObjectURL).toHaveBeenCalledOnce()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:source-1')
  })

  test('cancellation during final validation revokes both source URLs', async () => {
    const validation = Promise.withResolvers<ReturnType<typeof bitmap>>()
    decode
      .mockImplementationOnce(async () => bitmap())
      .mockImplementationOnce(async () => bitmap())
      .mockReturnValueOnce(validation.promise)
    const controller = new AbortController()
    const preparing = prepareSourceImage(file(), controller.signal)
    const cancelled = expect(preparing).rejects.toThrow('cancelled')
    await encodingStarted()
    nativeCallbacks[0](png())
    await vi.waitFor(() => expect(decode).toHaveBeenCalledTimes(3))
    controller.abort()
    validation.resolve(bitmap())
    await cancelled
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:source-1')
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:source-2')
    expect(bitmaps.every((value) => value.close.mock.calls.length === 1)).toBe(true)
  })

  test('three serial sources complete through native PNGs without advancing any worker deadline', async () => {
    const startedAt = Date.now()
    const preparing = (async () => {
      const prepared = []
      for (let index = 0; index < 3; index += 1) prepared.push(await prepareSourceImage(file()))
      return prepared
    })()
    for (let index = 0; index < 3; index += 1) {
      await encodingStarted(index + 1)
      nativeCallbacks[index](png())
    }
    expect(await preparing).toHaveLength(3)
    expect(workers.every((worker) => worker.terminate.mock.calls.length === 1)).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
    expect(Date.now() - startedAt).toBeLessThan(30_000)
  })
})
