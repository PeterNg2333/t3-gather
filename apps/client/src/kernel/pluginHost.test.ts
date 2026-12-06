import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { KernelEvents, SlotComponent } from '@/shared/types.ts'
import type { AnyGamePlugin, FeaturePlugin, KernelContext, SkinPlugin } from './contracts.ts'
import { createEventBus } from './eventBus.ts'
import { createPluginHost } from './pluginHost.ts'

const Empty: SlotComponent = () => null

const skin = (id: string, assets: SkinPlugin['lobby']['manifest']['assets'] = {}): SkinPlugin => ({
  kind: 'skin',
  id,
  name: id,
  tokens: {},
  lobby: {
    manifest: {
      assets: { tile: { kind: 'svg', url: '/t.svg', width: 32, height: 32 }, ...assets },
    },
    tileSize: 32,
    floor: { asset: 'tile' },
    wall: { asset: 'tile' },
    portal: { asset: 'tile' },
  },
})

const game = (id: string): AnyGamePlugin => ({
  kind: 'game',
  id,
  name: id,
  icon: '★',
  defaultRoomId: 'main',
  layout: 'scene',
  load: async () => ({ mount: () => () => {} }),
})

const feature = (
  id: string,
  setup: (ctx: KernelContext) => (() => void) | void = () => {},
): FeaturePlugin => ({
  kind: 'feature',
  id,
  setup: (ctx) => setup(ctx) ?? (() => {}),
})

const setUp = (initialSkinId = 'default') => {
  const events = createEventBus<KernelEvents>()
  const host = createPluginHost({ events, initialSkinId })
  const emitted: [keyof KernelEvents, unknown][] = []
  for (const type of [
    'ui:toast',
    'skin:changed',
    'game:launch',
    'game:exit',
    'chat:open-dm',
  ] as const) {
    events.on(type, (payload) => emitted.push([type, payload]))
  }
  return { events, host, emitted }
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
    const { host } = setUp()
    host.boot([
      skin('default'),
      skin('broken', { bad: { kind: 'svg', url: '', width: 32, height: 32 } }),
      game('star'),
      feature('chat'),
      feature('Bad_Id'),
      feature('chat'),
      feature('crash', () => {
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
    const { host, events } = setUp()
    const listener = vi.fn()
    host.boot([
      feature('crash', (ctx) => {
        ctx.events.on('chat:open-dm', listener)
        ctx.slots.register('sidebar', { id: 'panel', order: 1, Component: Empty })
        throw new Error('late failure')
      }),
    ])

    events.emit('chat:open-dm', { uid: 'u1' })
    expect(listener).not.toHaveBeenCalled()
    expect(host.getState().slots.sidebar).toEqual([])
  })

  test('falls back to the default skin when the cached one is gone', () => {
    const { host } = setUp('deleted-skin')
    host.boot([skin('night'), skin('default')])
    expect(host.getState().skinId).toBe('default')
  })

  test('runs only once', () => {
    const { host } = setUp()
    host.boot([])
    expect(() => host.boot([])).toThrow(/only once/)
  })
})

describe('skins, slots, sidebar, modal', () => {
  test('setSkin switches registered skins only', () => {
    const { host, emitted } = setUp()
    host.boot([skin('default'), skin('night')])

    host.setSkin('missing')
    host.setSkin('night')
    host.setSkin('night')
    expect(host.getState().skinId).toBe('night')
    expect(emitted).toEqual([['skin:changed', { skinId: 'night' }]])
  })

  test('slots stay sorted by order; re-registering an ID replaces it', () => {
    const { host } = setUp()
    host.registerSlot('a', 'topbar', { id: 'late', order: 20, Component: Empty })
    const offEarly = host.registerSlot('b', 'topbar', { id: 'early', order: 10, Component: Empty })
    host.registerSlot('a', 'topbar', { id: 'late', order: 5, Component: Empty })

    expect(host.getState().slots.topbar.map((e) => `${e.pluginId}/${e.id}/${e.order}`)).toEqual([
      'a/late/5',
      'b/early/10',
    ])
    offEarly()
    expect(host.getState().slots.topbar.map((e) => e.id)).toEqual(['late'])
  })

  test('toggleSidebar opens and closes; one modal at a time', () => {
    const { host } = setUp()
    host.toggleSidebar('chat')
    expect(host.getState().sidebar).toBe('chat')
    host.toggleSidebar('chat')
    expect(host.getState().sidebar).toBeNull()

    host.openModal({ id: 'one', title: 'One', Component: Empty })
    host.openModal({ id: 'two', title: 'Two', Component: Empty })
    expect(host.getState().modal?.id).toBe('two')
    host.closeModal()
    expect(host.getState().modal).toBeNull()
  })
})

describe('toast', () => {
  test('fills defaults, cuts long text, and clamps the duration', () => {
    const { host, emitted } = setUp()
    host.toast('chat', 'Hello')
    host.toast('chat', 'x'.repeat(250), { durationMs: 60_000 })

    expect(emitted).toEqual([
      ['ui:toast', { message: 'Hello', tone: 'info', durationMs: 4000, source: 'chat' }],
      [
        'ui:toast',
        { message: `${'x'.repeat(199)}…`, tone: 'info', durationMs: 10_000, source: 'chat' },
      ],
    ])
  })

  test('allows 3 toasts per source per 5 seconds', () => {
    vi.useFakeTimers()
    const { host, emitted } = setUp()
    for (let i = 0; i < 5; i++) host.toast('star', `t${i}`)
    host.toast('chat', 'other source')
    expect(emitted.map(([, p]) => (p as { message: string }).message)).toEqual([
      't0',
      't1',
      't2',
      'other source',
    ])

    vi.advanceTimersByTime(5000)
    host.toast('star', 'later')
    expect(emitted).toHaveLength(5)
  })

  test("a plugin's toast is labelled with its own ID", () => {
    const { host, emitted } = setUp()
    host.boot([feature('chat', (ctx) => ctx.host.toast('Saved', { tone: 'success' }))])
    expect(emitted).toEqual([
      ['ui:toast', { message: 'Saved', tone: 'success', durationMs: 4000, source: 'chat' }],
    ])
  })
})

describe('plugin context', () => {
  test('plugins cannot emit kernel-owned events', () => {
    const { host, emitted } = setUp()
    host.boot([
      feature('sneaky', (ctx) => {
        ctx.events.emit('ui:toast', {
          message: 'fake',
          tone: 'error',
          durationMs: 1000,
          source: 'admin',
        })
        ctx.events.emit('chat:open-dm', { uid: 'u1' })
      }),
    ])
    expect(emitted).toEqual([['chat:open-dm', { uid: 'u1' }]])
  })
})

describe('games', () => {
  test('launches registered games with valid room IDs; a new launch exits the old one', () => {
    const { host, emitted } = setUp()
    host.boot([game('star'), game('farm')])

    expect(() => host.launchGame('missing', 'main')).toThrow(/unknown game/)
    expect(() => host.launchGame('star', 'bad room!')).toThrow(/invalid room ID/)

    host.launchGame('star', 'main')
    host.launchGame('farm', 'team-1')
    host.exitGame()
    host.exitGame()
    expect(emitted).toEqual([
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
    const { host, events } = setUp()
    const order: string[] = []
    const listener = vi.fn()
    host.boot([
      feature('first', (ctx) => {
        ctx.events.on('chat:open-dm', listener)
        return () => order.push('first')
      }),
      feature('second', (ctx) => {
        ctx.slots.register('sidebar', { id: 'panel', order: 1, Component: Empty })
        return () => {
          order.push('second')
          throw new Error('teardown failed')
        }
      }),
    ])

    host.dispose()
    events.emit('chat:open-dm', { uid: 'u1' })
    expect(order).toEqual(['second', 'first'])
    expect(listener).not.toHaveBeenCalled()
    expect(host.getState().slots.sidebar).toEqual([])
    expect(host.getState().features).toEqual([])
    expect(console.error).toHaveBeenCalledOnce()
  })
})
