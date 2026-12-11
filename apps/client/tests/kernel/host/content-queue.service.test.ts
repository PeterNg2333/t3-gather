import { afterEach, describe, expect, test, vi } from 'vitest'
import { ContentQueue } from '@/kernel/host/content-queue.service.ts'

afterEach(() => vi.useRealTimers())

describe('content queue', () => {
  test('keeps the hard two-request limit after a visible request times out', async () => {
    vi.useFakeTimers()
    const queue = new ContentQueue<string>(2, 20)
    let active = 0
    let peak = 0
    const releases: (() => void)[] = []
    const run = (value: string) => () =>
      new Promise<string>((resolve) => {
        active += 1
        peak = Math.max(peak, active)
        releases.push(() => {
          active -= 1
          resolve(value)
        })
      })
    const first = queue.load('first', 'visible', run('first'))
    const second = queue.load('second', 'visible', run('second'))
    const third = queue.load('third', 'self', run('third'))
    expect(active).toBe(2)
    expect(releases).toHaveLength(2)
    const failures = Promise.all([
      expect(first).rejects.toThrow('timed out'),
      expect(second).rejects.toThrow('timed out'),
    ])
    const finished = vi.fn()
    void third.then(finished)
    await vi.advanceTimersByTimeAsync(21)
    await failures
    expect(finished).not.toHaveBeenCalled()
    expect(peak).toBe(2)
    expect(releases).toHaveLength(2)
    const late = queue.load('first', 'self', run('duplicate'))
    releases[0]()
    expect(await late).toBe('first')
    expect(releases).toHaveLength(3)
    releases[2]()
    expect(await third).toBe('third')
    releases[1]()
    await Promise.resolve()
    expect(active).toBe(0)
    expect(peak).toBe(2)
  })

  test('retries rejected requests but preserves verified missing content as null', async () => {
    vi.useFakeTimers()
    const queue = new ContentQueue<string>()
    const fetch = vi
      .fn<() => Promise<string | null>>()
      .mockRejectedValueOnce(new Error('network unavailable'))
      .mockRejectedValueOnce(new Error('network unavailable'))
      .mockResolvedValueOnce('ready')
    const request = queue.load('recovering', 'visible', fetch)
    await vi.advanceTimersByTimeAsync(700)
    expect(await request).toBe('ready')
    expect(fetch).toHaveBeenCalledTimes(3)
    const missing = vi.fn(async () => null)
    expect(await queue.load('missing', 'visible', missing)).toBeNull()
    expect(missing).toHaveBeenCalledOnce()
    const rejected = vi.fn(async () => {
      throw new Error('unavailable')
    })
    const failure = expect(queue.load('failed', 'visible', rejected)).rejects.toThrow('unavailable')
    await vi.advanceTimersByTimeAsync(700)
    await failure
    expect(rejected).toHaveBeenCalledTimes(3)
  })

  test('starts current player and visible players before gallery images', async () => {
    const queue = new ContentQueue<string>(1, 1_000)
    const started: string[] = []
    const releases: Record<string, () => void> = {}
    const run = (name: string) => () =>
      new Promise<string>((resolve) => {
        started.push(name)
        releases[name] = () => resolve(name)
      })
    const blocking = queue.load('blocking', 'visible', run('blocking'))
    const gallery = queue.load('gallery', 'gallery', run('gallery'))
    const visible = queue.load('visible', 'visible', run('visible'))
    const self = queue.load('self', 'self', run('self'))
    releases.blocking()
    await blocking
    expect(started).toEqual(['blocking', 'self'])
    releases.self()
    await self
    expect(started).toEqual(['blocking', 'self', 'visible'])
    releases.visible()
    await visible
    expect(started).toEqual(['blocking', 'self', 'visible', 'gallery'])
    releases.gallery()
    await gallery
  })
})
