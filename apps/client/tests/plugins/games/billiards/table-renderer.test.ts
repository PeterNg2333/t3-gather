import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { rackEightBall } from '@/plugins/games/billiards/model/rack.helper.ts'
import { simulateShot } from '@/plugins/games/billiards/model/simulate.helper.ts'
import {
  startTableRenderer,
  type Playback,
  type SceneSnapshot,
} from '@/plugins/games/billiards/view/table-renderer.helper.ts'

const gradient = { addColorStop: () => undefined }

const fakeContext = (): CanvasRenderingContext2D => {
  const special: Record<string, unknown> = {
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    createImageData: (width: number, height: number) => ({
      width,
      height,
      data: new Uint8ClampedArray(width * height * 4),
    }),
  }
  const handler: ProxyHandler<Record<string, unknown>> = {
    get: (target, key: string) => special[key] ?? target[key] ?? (() => undefined),
    set: (target, key: string, value) => {
      target[key] = value
      return true
    },
  }
  return new Proxy({}, handler) as unknown as CanvasRenderingContext2D
}

const fakeCanvas = (): HTMLCanvasElement => {
  const context = fakeContext()
  return { width: 0, height: 0, getContext: () => context } as unknown as HTMLCanvasElement
}

let frameQueue = new Map<number, FrameRequestCallback>()
let nextHandle = 1

const runFrames = (count: number, now: number) => {
  for (let index = 0; index < count; index += 1) {
    const pending = [...frameQueue.values()]
    frameQueue = new Map()
    for (const callback of pending) callback(now)
  }
}

beforeEach(() => {
  frameQueue = new Map()
  vi.stubGlobal('document', { createElement: () => fakeCanvas() })
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    const handle = nextHandle
    nextHandle += 1
    frameQueue.set(handle, callback)
    return handle
  })
  vi.stubGlobal('cancelAnimationFrame', (handle: number) => frameQueue.delete(handle))
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('table renderer lifecycle', () => {
  test('attach, detach, and attach again keeps one loop and finishes a shot once', async () => {
    const balls = rackEightBall()
    const playback: Playback = {
      result: simulateShot(balls, { dirX: 1, dirY: 0, speed: 3, side: 0, vertical: 0 }),
      startedAt: 0,
    }
    const snapshot: SceneSnapshot = {
      balls,
      playback: null,
      aim: { x: 1, y: 0 },
      power: 0.5,
      prediction: null,
      placement: null,
    }
    const done = vi.fn()
    const canvas = fakeCanvas()

    const detach = startTableRenderer(canvas, () => snapshot, done)
    runFrames(2, 0)
    expect(frameQueue.size).toBe(1)
    detach()
    expect(frameQueue.size).toBe(0)

    const detachAgain = startTableRenderer(canvas, () => ({ ...snapshot, playback }), done)
    expect(canvas.width).toBe(1840)
    runFrames(3, 60_000)
    await Promise.resolve()
    runFrames(3, 61_000)
    await Promise.resolve()
    expect(done).toHaveBeenCalledTimes(1)
    expect(done).toHaveBeenCalledWith(playback)
    expect(frameQueue.size).toBe(1)
    detachAgain()
    expect(frameQueue.size).toBe(0)
  })
})
