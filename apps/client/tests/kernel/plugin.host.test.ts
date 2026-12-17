import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { EventBus } from '@/kernel/event-bus.ts'
import { PluginHost } from '@/kernel/host/plugin.host.ts'
import { readableOf } from '@/shared/helpers/index.ts'
import type { AnyGamePlugin, FeaturePlugin, KernelContext, SkinPlugin } from '@/kernel/types.ts'
import type { KernelEvents, SlotComponent } from '@/shared/types.ts'

const EmptyComponent: SlotComponent = () => null

const createSkinFixture = (
  id: string,
  extraAssets: SkinPlugin['lobby']['manifest']['assets'] = {},
): SkinPlugin => ({
  kind: 'skin',
  id,
  name: id,
  tokens: {},
  lobby: {
    manifest: {
      assets: {
        tile: { kind: 'svg', url: '/t.svg', width: 32, height: 32 },
        ...extraAssets,
      },
    },
    tileSize: 32,
    floor: { asset: 'tile' },
    wall: { asset: 'tile' },
    portal: { asset: 'tile' },
  },
})

const createGameFixture = (id: string): AnyGamePlugin => ({
  kind: 'game',
  id,
  name: id,
  icon: '★',
  defaultRoomId: 'main',
  layout: 'scene',
  load: async () => ({ mount: () => () => {} }),
})

const createFeatureFixture = (
  id: string,
  setupCallback: (context: KernelContext) => (() => void) | void = () => {},
): FeaturePlugin => ({
  kind: 'feature',
  id,
  setup: (context) => setupCallback(context) ?? (() => {}),
})

const createTestHarness = (initialSkinId: string | null = 'default', now?: () => number) => {
  const events = new EventBus<KernelEvents>()
  const host = new PluginHost({
    events,
    initialSkinId,
    now,
    session: readableOf(null),
    team: readableOf([]),
  })
  const emittedEvents: [keyof KernelEvents, unknown][] = []

  for (const eventType of [
    'ui:toast',
    'skin:changed',
    'game:launch',
    'game:exit',
    'chat:open-dm',
  ] as const) {
    events.on(eventType, (payload) => emittedEvents.push([eventType, payload]))
  }

  return { events, host, emittedEvents }
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('boot', () => {
  test('registers skins, games, and features, and rejects bad plugins without stopping', () => {
    const { host } = createTestHarness()
    host.boot([
      createSkinFixture('default'),
      createSkinFixture('broken', { bad: { kind: 'svg', url: '', width: 32, height: 32 } }),
      createGameFixture('star'),
      createFeatureFixture('chat'),
      createFeatureFixture('Bad_Id'),
      createFeatureFixture('chat'),
      createFeatureFixture('crash', () => {
        throw new Error('setup exploded')
      }),
    ])

    const state = host.getState()
    expect(Object.keys(state.skins)).toEqual(['default'])
    expect(Object.keys(state.games)).toEqual(['star'])
    expect(state.features).toEqual(['chat'])
    expect(state.failed).toEqual([
      { id: 'broken', error: 'manifest.assets.bad.url: must not be empty' },
      { id: 'Bad_Id', error: 'invalid plugin ID' },
      { id: 'chat', error: 'duplicate plugin ID' },
      { id: 'crash', error: 'setup exploded' },
    ])
  })

  test('removes what a failing feature registered before it threw', () => {
    const { host, events } = createTestHarness()
    const eventListener = vi.fn()
    const storeListener = vi.fn()

    host.boot([
      createFeatureFixture('crash', (context) => {
        context.events.on('chat:open-dm', eventListener)
        context.host.subscribe(storeListener)
        context.slots.register('sidebar', { id: 'panel', order: 1, Component: EmptyComponent })
        throw new Error('late failure')
      }),
    ])

    storeListener.mockClear()
    events.emit('chat:open-dm', { uid: 'user-1' })
    host.toggleSidebar('chat')
    expect(eventListener).not.toHaveBeenCalled()
    expect(storeListener).not.toHaveBeenCalled()
    expect(host.getState().slots.sidebar).toEqual([])
  })

  test('falls back to the default skin when the cached one is gone', () => {
    const { host } = createTestHarness('deleted-skin')
    host.boot([createSkinFixture('night'), createSkinFixture('default')])
    expect(host.getState().skinId).toBe('default')
  })

  test('activates seasonal skins before expiry, defaults for unset users, and retires them cleanly afterwards', () => {
    const seasonal: SkinPlugin = {
      ...createSkinFixture('christmas'),
      availableUntil: '2027-01-01T00:00:00+08:00',
      defaultWhileActive: true,
    }
    const beforeExpiry = () => Date.parse('2026-12-24T12:00:00+08:00')
    const atExpiry = () => Date.parse('2027-01-01T00:00:00+08:00')

    const unsetUser = createTestHarness(null, beforeExpiry)
    unsetUser.host.boot([createSkinFixture('default'), seasonal])
    expect(Object.keys(unsetUser.host.getState().skins)).toEqual(['default', 'christmas'])
    expect(unsetUser.host.getState().skinId).toBe('christmas')
    expect(unsetUser.host.getState().failed).toEqual([])

    const explicitDefaultUser = createTestHarness('default', beforeExpiry)
    explicitDefaultUser.host.boot([createSkinFixture('default'), seasonal])
    expect(explicitDefaultUser.host.getState().skinId).toBe('default')

    const expiredCachedUser = createTestHarness('christmas', atExpiry)
    expiredCachedUser.host.boot([createSkinFixture('default'), seasonal])
    expect(Object.keys(expiredCachedUser.host.getState().skins)).toEqual(['default'])
    expect(expiredCachedUser.host.getState().skinId).toBe('default')
    expect(expiredCachedUser.host.getState().failed).toEqual([])

    const brokenDate = createTestHarness('default', beforeExpiry)
    brokenDate.host.boot([
      createSkinFixture('default'),
      { ...createSkinFixture('bad-date'), availableUntil: 'not-a-date' },
    ])
    expect(brokenDate.host.getState().failed).toEqual([
      { id: 'bad-date', error: 'invalid availableUntil timestamp' },
    ])
  })

  test('runs only once', () => {
    const { host } = createTestHarness()
    host.boot([])
    expect(() => host.boot([])).toThrow(/only once/)
  })
})

describe('skins, slots, sidebar, modal', () => {
  test('setSkin switches registered skins only', () => {
    const { host, emittedEvents } = createTestHarness()
    host.boot([createSkinFixture('default'), createSkinFixture('night')])

    host.setSkin('missing')
    host.setSkin('night')
    host.setSkin('night')
    expect(host.getState().skinId).toBe('night')
    expect(emittedEvents).toEqual([['skin:changed', { skinId: 'night' }]])
  })

  test('slots stay sorted by order; re-registering an ID replaces it', () => {
    const { host } = createTestHarness()
    host.registerSlot('alpha', 'topbar', { id: 'late', order: 20, Component: EmptyComponent })
    const unregisterEarly = host.registerSlot('beta', 'topbar', {
      id: 'early',
      order: 10,
      Component: EmptyComponent,
    })
    host.registerSlot('alpha', 'topbar', { id: 'late', order: 5, Component: EmptyComponent })

    expect(
      host
        .getState()
        .slots.topbar.map(
          (slotEntry) => `${slotEntry.pluginId}/${slotEntry.id}/${slotEntry.order}`,
        ),
    ).toEqual(['alpha/late/5', 'beta/early/10'])

    unregisterEarly()
    expect(host.getState().slots.topbar.map((slotEntry) => slotEntry.id)).toEqual(['late'])
  })

  test('toggleSidebar opens and closes; one modal at a time', () => {
    const { host } = createTestHarness()
    host.toggleSidebar('chat')
    expect(host.getState().sidebar).toBe('chat')
    host.toggleSidebar('chat')
    expect(host.getState().sidebar).toBeNull()

    host.openModal({ id: 'one', title: 'One', Component: EmptyComponent })
    host.openModal({ id: 'two', title: 'Two', Component: EmptyComponent })
    expect(host.getState().modal?.id).toBe('two')
    host.closeModal()
    expect(host.getState().modal).toBeNull()
  })
})

describe('toast', () => {
  test('fills defaults, cuts long text, and clamps the duration', () => {
    const { host, emittedEvents } = createTestHarness()
    host.toast('chat', 'Hello')
    host.toast('chat', 'x'.repeat(250), { durationMs: 60_000 })

    expect(emittedEvents).toEqual([
      ['ui:toast', { message: 'Hello', tone: 'info', durationMs: 4000, source: 'chat' }],
      [
        'ui:toast',
        { message: `${'x'.repeat(199)}…`, tone: 'info', durationMs: 10_000, source: 'chat' },
      ],
    ])
  })

  test('allows 3 toasts per source per 5 seconds', () => {
    vi.useFakeTimers()
    const { host, emittedEvents } = createTestHarness()

    for (let index = 0; index < 5; index += 1) {
      host.toast('star', `toast-${index}`)
    }
    host.toast('chat', 'other source')

    expect(emittedEvents.map(([, payload]) => (payload as { message: string }).message)).toEqual([
      'toast-0',
      'toast-1',
      'toast-2',
      'other source',
    ])

    vi.advanceTimersByTime(5000)
    host.toast('star', 'later')
    expect(emittedEvents).toHaveLength(5)
  })

  test("a plugin's toast is labelled with its own ID", () => {
    const { host, emittedEvents } = createTestHarness()
    host.boot([
      createFeatureFixture('chat', (context) => context.host.toast('Saved', { tone: 'success' })),
    ])

    expect(emittedEvents).toEqual([
      ['ui:toast', { message: 'Saved', tone: 'success', durationMs: 4000, source: 'chat' }],
    ])
  })
})

describe('plugin context', () => {
  test('plugins cannot emit kernel-owned events', () => {
    const { host, emittedEvents } = createTestHarness()
    host.boot([
      createFeatureFixture('sneaky', (context) => {
        context.events.emit('ui:toast', {
          message: 'fake',
          tone: 'error',
          durationMs: 1000,
          source: 'admin',
        })
        context.events.emit('chat:open-dm', { uid: 'user-1' })
      }),
    ])

    expect(emittedEvents).toEqual([['chat:open-dm', { uid: 'user-1' }]])
  })
})

describe('games', () => {
  test('launches registered games with valid room IDs; a new launch exits the old one', () => {
    const { host, emittedEvents } = createTestHarness()
    host.boot([createGameFixture('star'), createGameFixture('farm')])

    expect(() => host.launchGame('missing', 'main')).toThrow(/unknown game/)
    expect(() => host.launchGame('star', 'bad room!')).toThrow(/invalid room ID/)

    host.launchGame('star', 'main')
    host.launchGame('farm', 'team-1')
    host.exitGame()
    host.exitGame()

    expect(emittedEvents).toEqual([
      ['game:launch', { gameId: 'star', roomId: 'main' }],
      ['game:exit', { gameId: 'star' }],
      ['game:launch', { gameId: 'farm', roomId: 'team-1' }],
      ['game:exit', { gameId: 'farm' }],
    ])
    expect(host.getState().activeGame).toBeNull()
  })
})

describe('dispose', () => {
  test('tears down in reverse order, keeps going after a failure, and clears registrations', () => {
    const { host, events } = createTestHarness()
    const teardownOrder: string[] = []
    const eventListener = vi.fn()
    const storeListener = vi.fn()

    host.boot([
      createFeatureFixture('first', (context) => {
        context.events.on('chat:open-dm', eventListener)
        context.host.subscribe(storeListener)
        return () => teardownOrder.push('first')
      }),
      createFeatureFixture('second', (context) => {
        context.slots.register('sidebar', { id: 'panel', order: 1, Component: EmptyComponent })
        return () => {
          teardownOrder.push('second')
          throw new Error('teardown failed')
        }
      }),
    ])

    host.dispose()
    storeListener.mockClear()
    events.emit('chat:open-dm', { uid: 'user-1' })
    host.toggleSidebar('chat')

    expect(teardownOrder).toEqual(['second', 'first'])
    expect(eventListener).not.toHaveBeenCalled()
    expect(storeListener).not.toHaveBeenCalled()
    expect(host.getState().slots.sidebar).toEqual([])
    expect(host.getState().features).toEqual([])
    expect(console.error).toHaveBeenCalledOnce()
  })
})
