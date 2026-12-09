import { describe, expect, test } from 'vitest'
import { PersonalLoadQueue } from '@/kernel/firebase/personal-load-queue.ts'

describe('personal payload loading', () => {
  test('keeps the hard two-request limit after a visible request times out', async () => {
    const queue = new PersonalLoadQueue<string>(2, 20)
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
    expect(await first).toBeNull()
    expect(await second).toBeNull()
    expect(await third).toBeNull()
    expect(peak).toBe(2)
    expect(releases).toHaveLength(2)
    releases[0]()
    releases[1]()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(active).toBe(0)
    expect(peak).toBe(2)
  })

  test('starts current player and visible players before gallery images', async () => {
    const queue = new PersonalLoadQueue<string>(1, 1_000)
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
