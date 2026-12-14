import { afterEach, describe, expect, test, vi } from 'vitest'
import { createEventBus, type User } from '@/kernel/sdk.ts'
import type { ViewActivity } from '@/shared/helpers/view-activity.helper.ts'
import type { FarmChannel, FarmUiSnapshot } from '@/plugins/games/qq-farm/channel.types.ts'
import type { FarmRuntime } from '@/plugins/games/qq-farm/farm.sync.ts'
import { createFarmOverlayStore } from '@/plugins/games/qq-farm/overlay/farm-overlay.store.ts'
import { rememberVisitScene } from '@/plugins/games/qq-farm/overlay/visit-scene.helper.ts'
import { alice, bob, carol, BASE_TIME } from './farm.fixture.ts'

const createMockRuntime = (overrides: { playerId?: string; now?: () => number } = {}) => {
  const channel = createEventBus<FarmChannel>()
  const emitted: { event: string; payload: unknown }[] = []
  const origEmit = channel.emit.bind(channel)
  channel.emit = ((event: keyof FarmChannel, payload: FarmChannel[keyof FarmChannel]) => {
    emitted.push({ event, payload })
    origEmit(event, payload as never)
  }) as typeof channel.emit

  let teammates: readonly User[] = [alice, bob]
  const teammateListeners = new Set<(users: readonly User[]) => void>()
  const visit = vi.fn()
  const invite = vi.fn(async () => undefined)
  let activity: ViewActivity = 'active'
  let clockTick: (() => void) | null = null
  let clockDisposed = 0

  const runtime = {
    me: alice,
    location: { roomId: 'room-1', playerId: overrides.playerId ?? alice.uid },
    now: overrides.now ?? (() => BASE_TIME),
    channel,
    teammates: {
      get: () => teammates,
      subscribe: (listener: (users: readonly User[]) => void) => {
        teammateListeners.add(listener)
        return () => teammateListeners.delete(listener)
      },
    },
    actions: {
      visit,
      invite,
    },
  } as unknown as FarmRuntime

  const deps = {
    readActivity: () => activity,
    startInterval: (tick: () => void) => {
      clockTick = tick
      return () => {
        clockTick = null
        clockDisposed += 1
      }
    },
  }

  return {
    runtime,
    deps,
    channel,
    emitted,
    visit,
    invite,
    setActivity: (next: ViewActivity) => {
      activity = next
    },
    tickClock: () => clockTick?.(),
    clockDisposed: () => clockDisposed,
    pushTeammates: (next: readonly User[]) => {
      teammates = next
      for (const listener of teammateListeners) listener(next)
    },
  }
}

const sampleSnapshot = (overrides: Partial<FarmUiSnapshot> = {}): FarmUiSnapshot => ({
  locale: 'en',
  roomState: null,
  farmSeats: null,
  findingFriend: false,
  ownerId: alice.uid,
  selectedTool: 'smart',
  selectedSeed: 'radish',
  busy: false,
  statusMessage: '',
  statusTone: 'info',
  ready: true,
  fieldReady: true,
  entryReady: true,
  entrySummary: null,
  ...overrides,
})

afterEach(() => {
  vi.useRealTimers()
})

describe('createFarmOverlayStore', () => {
  test('syncs channel events, auto-dismisses notices by tone, and cleans up on dispose', () => {
    vi.useFakeTimers()
    const mock = createMockRuntime()
    const controller = createFarmOverlayStore(mock.runtime, mock.deps)
    const stop = controller.start()

    expect(mock.emitted.some((entry) => entry.event === 'farm:request-sync')).toBe(true)

    mock.channel.emit('farm:state', sampleSnapshot({ fieldReady: true }))
    expect(controller.store.getState().snapshot.fieldReady).toBe(true)

    controller.open('pasture')
    expect(controller.store.getState().panel.name).toBe('pasture')
    expect(
      mock.emitted.filter((entry) => entry.event === 'farm:panel-state').at(-1)?.payload,
    ).toEqual({ open: true, fieldCovered: true })

    mock.channel.emit('farm:notice', { message: 'Info note', tone: 'info' })
    expect(controller.store.getState().notice?.message).toBe('Info note')
    vi.advanceTimersByTime(2999)
    expect(controller.store.getState().notice?.message).toBe('Info note')
    vi.advanceTimersByTime(1)
    expect(controller.store.getState().notice).toBeNull()

    mock.channel.emit('farm:notice', { message: 'Error note', tone: 'error' })
    vi.advanceTimersByTime(5499)
    expect(controller.store.getState().notice?.message).toBe('Error note')
    vi.advanceTimersByTime(1)
    expect(controller.store.getState().notice).toBeNull()

    stop()
    expect(mock.clockDisposed()).toBe(1)
    expect(
      mock.emitted.filter((entry) => entry.event === 'farm:panel-state').at(-1)?.payload,
    ).toEqual({ open: false })
  })

  test('defers snapshot and teammate updates while inactive and flushes on active clock tick', () => {
    const mock = createMockRuntime()
    const controller = createFarmOverlayStore(mock.runtime, mock.deps)
    const stop = controller.start()

    mock.setActivity('hidden')
    mock.channel.emit('farm:state', sampleSnapshot({ statusMessage: 'deferred' }))
    mock.pushTeammates([alice, bob, carol])
    expect(controller.store.getState().snapshot.statusMessage).not.toBe('deferred')
    expect(controller.store.getState().teammates).toHaveLength(2)

    mock.setActivity('active')
    mock.tickClock()
    expect(controller.store.getState().snapshot.statusMessage).toBe('deferred')
    expect(controller.store.getState().teammates).toHaveLength(3)

    stop()
  })

  test('redirects visitor log requests to friends and handles farm:next-found cleanly', () => {
    const mock = createMockRuntime({ playerId: bob.uid })
    const controller = createFarmOverlayStore(mock.runtime, mock.deps)
    const stop = controller.start()

    mock.channel.emit('farm:state', sampleSnapshot({ ownerId: bob.uid }))
    controller.open('log')
    expect(controller.store.getState().panel.name).toBe('friends')

    mock.channel.emit('farm:next-found', { ownerId: null })
    expect(controller.store.getState().notice?.tone).toBe('info')

    mock.channel.emit('farm:next-found', { ownerId: alice.uid })
    expect(mock.visit).toHaveBeenCalledWith(alice.uid)
    expect(controller.store.getState().panel.name).toBeNull()

    stop()
  })

  test('consumes remembered visit scene once on start and does not leak it to future visits', () => {
    const storage = new Map<string, string>()
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    })
    try {
      rememberVisitScene(alice.uid, 'room-1', bob.uid, 'workshop')
      const mock = createMockRuntime({ playerId: bob.uid })
      const controller = createFarmOverlayStore(mock.runtime, mock.deps)
      expect(controller.store.getState().panel.name).toBe('workshop')

      const stop = controller.start()
      expect(storage.size).toBe(0)
      stop()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  test('starts and disposes runtime automatically via ref-counted subscribe', () => {
    const mock = createMockRuntime()
    const controller = createFarmOverlayStore(mock.runtime, mock.deps)

    const unsubscribe = controller.subscribe(() => {})
    expect(mock.emitted.some((entry) => entry.event === 'farm:request-sync')).toBe(true)

    unsubscribe()
    expect(mock.clockDisposed()).toBe(1)
    expect(
      mock.emitted.filter((entry) => entry.event === 'farm:panel-state').at(-1)?.payload,
    ).toEqual({ open: false })
  })
})
