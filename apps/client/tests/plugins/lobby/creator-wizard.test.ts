import { afterEach, describe, expect, test, vi } from 'vitest'
import {
  gridCell,
  suggestGrid,
  timelineDuration,
  timelineFrameAt,
  timelineFrameStart,
} from '@/plugins/lobby/animation-editor/sprite-sheet.helper.ts'
import {
  detectImageMime,
  prepareSourceImage,
  readSourceImage,
} from '@/plugins/lobby/animation-editor/source-image.helper.ts'

afterEach(() => vi.unstubAllGlobals())

describe('Creator sheet and timeline', () => {
  test('suggests a four by five grid for the reference sheet and keeps every crop inside the source', () => {
    const grid = suggestGrid(776, 945)
    expect([grid.columns, grid.rows]).toEqual([4, 5])
    expect(gridCell(776, 945, grid, 0)).toEqual({ x: 0, y: 0, w: 194, h: 189 })
    expect(gridCell(776, 945, grid, 19)).toEqual({ x: 582, y: 756, w: 194, h: 189 })
    expect(gridCell(776, 945, grid, 20)).toBeNull()
  })

  test('recognizes a completed eight-cell horizontal sheet', () => {
    const grid = suggestGrid(512, 64)
    expect([grid.columns, grid.rows]).toEqual([8, 1])
    expect(gridCell(512, 64, grid, 7)).toEqual({ x: 448, y: 0, w: 64, h: 64 })
  })

  test('uses margins and gaps without reaching outside the image', () => {
    const grid = { columns: 4, rows: 2, marginX: 2, marginY: 3, gapX: 1, gapY: 2 }
    expect(gridCell(41, 25, grid, 7)).toEqual({ x: 29, y: 13, w: 8, h: 8 })
    expect(gridCell(10, 10, { ...grid, marginX: 5 }, 0)).toBeNull()
    expect(gridCell(41, 25, { ...grid, columns: Number.NaN }, 0)).toBeNull()
  })

  test('selects frames at exact boundaries, wraps loops, and handles empty clips', () => {
    const frames = [
      { cellIndex: 0, durationMs: 100 },
      { cellIndex: 2, durationMs: 200 },
      { cellIndex: 1, durationMs: 50 },
    ]
    expect(timelineDuration(frames)).toBe(350)
    expect(timelineFrameStart(frames, 2)).toBe(300)
    expect(
      [0, 99, 100, 299, 300, 349, 350, -1].map((time) => timelineFrameAt(frames, time)),
    ).toEqual([0, 0, 1, 1, 2, 2, 0, 2])
    expect(timelineFrameAt([], 0)).toBe(-1)
  })

  test('recognizes image bytes instead of trusting a filename or MIME label', () => {
    expect(detectImageMime(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]))).toBe('image/png')
    expect(detectImageMime(new Uint8Array([255, 216, 255]))).toBe('image/jpeg')
    expect(detectImageMime(new TextEncoder().encode('RIFF1234WEBP'))).toBe('image/webp')
    expect(detectImageMime(new TextEncoder().encode('<svg></svg>'))).toBeNull()
  })

  test('rejects spoofed files before decode and closes decoded sources after checking bounds', async () => {
    const close = vi.fn()
    const decode = vi.fn(async () => ({ width: 776, height: 945, close }) as unknown as ImageBitmap)
    const objectUrl = vi.fn(() => 'blob:creator-source')
    vi.stubGlobal('createImageBitmap', decode)
    vi.stubGlobal('URL', { createObjectURL: objectUrl })
    await expect(
      readSourceImage(new File(['<svg></svg>'], 'renamed.png', { type: 'image/png' })),
    ).rejects.toThrow('Choose a PNG, JPEG, or WebP image.')
    expect(decode).not.toHaveBeenCalled()

    const file = new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], 'sheet.png')
    await expect(readSourceImage(file)).resolves.toMatchObject({
      name: 'sheet.png',
      url: 'blob:creator-source',
      width: 776,
      height: 945,
    })
    expect(close).toHaveBeenCalledTimes(1)

    decode.mockResolvedValueOnce({ width: 4096, height: 4096, close } as unknown as ImageBitmap)
    await expect(readSourceImage(file)).rejects.toThrow('preview limit')
    expect(close).toHaveBeenCalledTimes(2)
    expect(objectUrl).toHaveBeenCalledTimes(1)
  })

  test('imports a solid-backdrop sheet as a transparent lossless PNG and retains the original', async () => {
    const pixels = new Uint8ClampedArray(20 * 20 * 4)
    for (let index = 0; index < 20 * 20; index += 1) {
      pixels.set([26, 33, 45, 255], index * 4)
    }
    for (let y = 5; y < 15; y += 1) {
      for (let x = 5; x < 15; x += 1) pixels.set([220, 100, 40, 255], (y * 20 + x) * 4)
    }
    const imageData = { data: pixels }
    const putImageData = vi.fn()
    const close = vi.fn()
    const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])
    const output = new Blob([signature], { type: 'image/png' })
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ({ drawImage: vi.fn(), getImageData: () => imageData, putImageData }),
      toBlob: (callback: (blob: Blob | null) => void) => callback(output),
    }
    const createObjectURL = vi
      .fn()
      .mockReturnValueOnce('blob:original')
      .mockReturnValueOnce('blob:cutout')
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('document', { createElement: () => canvas })
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => ({ width: 20, height: 20, close })),
    )
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL })

    const original = new File([signature], 'sheet.png', { type: 'image/png' })
    const result = await prepareSourceImage(original)
    expect(result.backgroundRemoved).toBe(true)
    expect(result.originalFile).toBe(original)
    expect(result.file.type).toBe('image/png')
    expect(result.image.url).toBe('blob:cutout')
    expect(imageData.data[3]).toBe(0)
    expect(imageData.data[(10 * 20 + 10) * 4 + 3]).toBe(255)
    expect(putImageData).toHaveBeenCalledOnce()
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:original')
    expect(close).toHaveBeenCalledTimes(3)
  })
})
