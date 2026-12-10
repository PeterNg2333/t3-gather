import { describe, expect, test, vi } from 'vitest'
import type { SessionPort } from '@/kernel/sdk.ts'
import { FxBroadcastService } from '@/plugins/lobby/fx/fx-broadcast.service.ts'
import { FxPrefs } from '@/plugins/lobby/fx/fx-prefs.service.ts'
import { SpecCache } from '@/plugins/lobby/cache/spec-cache.service.ts'
import { readEffectSpec } from '@/shared/lobby/fx/fx-spec.dto.ts'
import type { EffectSpec } from '@/shared/lobby/fx/fx.types.ts'

const NOW = 1_700_000_000_000
const layer = {
  piece: 'sparkle',
  anchor: 'caster',
  depth: 'body',
  motion: 'static',
  motif: 'none',
  sprite: 'none',
  color: 'primary',
  blend: 'add',
  scale: 1,
  count: 3,
  startMs: 0,
  durationMs: 1000,
  spin: 0,
}
const spec = {
  v: 1,
  kind: 'effect',
  name: 'Confetti',
  palette: { primary: '#ffffff', secondary: '#ffffff', glow: '#ffffff', gradient: 'none' },
  durationMs: 4000,
  shake: 0,
  flash: 0,
  layers: [layer],
}

type Sent = { t: number; x: number; y: number; spec: unknown }

const setup = () => {
  const feed: { receive: (uid: string, pointer: { t: number; x: number; y: number }) => void } = {
    receive: () => {},
  }
  const bodies = new Map<string, Sent>()
  const stop = vi.fn()
  const readEffect = vi.fn(async (uid: string, t: number) => {
    const body = bodies.get(uid)
    return body && body.t === t ? body.spec : null
  })
  const presence = {
    now: () => NOW,
    readEffect,
    watchEffects: (callback: typeof feed.receive) => {
      feed.receive = callback
      return stop
    },
  }
  const session = { me: { uid: 'alice' }, presence } as unknown as SessionPort
  const viewer = { playEffectAt: vi.fn(() => true) }
  const prefs = new FxPrefs()
  const cache = new SpecCache<EffectSpec>({ name: 'test-effects', limit: 4, parse: readEffectSpec })
  const service = new FxBroadcastService(
    { session: { get: () => session, subscribe: () => () => {} } },
    viewer,
    prefs,
    cache,
  )
  return {
    service,
    viewer,
    prefs,
    stop,
    readEffect,
    send: async (uid: string, sent: Sent) => {
      bodies.set(uid, sent)
      feed.receive(uid, { t: sent.t, x: sent.x, y: sent.y })
      await new Promise((resolve) => setTimeout(resolve, 0))
    },
  }
}

describe('FxBroadcastService', () => {
  test('plays a teammate effect at their position and trims the elapsed time', async () => {
    const { viewer, send } = setup()
    await send('bob', { t: NOW - 1500, x: 7, y: 8, spec })
    expect(viewer.playEffectAt).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Confetti' }),
      { x: 7, y: 8 },
      { reduced: false, skipMs: 1500 },
    )
  })

  test('plays the same cast only once and reads each body once', async () => {
    const { viewer, send, readEffect } = setup()
    await send('bob', { t: NOW - 100, x: 1, y: 1, spec })
    await send('bob', { t: NOW - 100, x: 1, y: 1, spec })
    await send('bob', { t: NOW - 50, x: 1, y: 1, spec })
    expect(viewer.playEffectAt).toHaveBeenCalledTimes(2)
    expect(readEffect).toHaveBeenCalledTimes(2)
  })

  test('a pointer whose body was replaced or removed plays nothing', async () => {
    const { viewer, readEffect, send } = setup()
    readEffect.mockResolvedValueOnce(null)
    await send('bob', { t: NOW - 100, x: 1, y: 1, spec })
    expect(viewer.playEffectAt).not.toHaveBeenCalled()
  })

  test('drops an effect that already ended', async () => {
    const { viewer, send } = setup()
    await send('bob', { t: NOW - 4600, x: 1, y: 1, spec })
    expect(viewer.playEffectAt).not.toHaveBeenCalled()
  })

  test('drops hostile or malformed specs without throwing', async () => {
    const { viewer, send } = setup()
    await send('bob', {
      t: NOW,
      x: 1,
      y: 1,
      spec: { ...spec, layers: [{ ...layer, piece: 'hologram' }] },
    })
    await send('eve', { t: NOW, x: 1, y: 1, spec: 'nope' })
    await send('mal', { t: NOW, x: 1, y: 1, spec: { ...spec, name: 'x'.repeat(20_000) } })
    expect(viewer.playEffectAt).not.toHaveBeenCalled()
  })

  test('mute hides others without reading the body, and reduce flashing is passed on', async () => {
    const { viewer, prefs, send, readEffect } = setup()
    prefs.set({ muted: true })
    await send('bob', { t: NOW, x: 1, y: 1, spec })
    expect(viewer.playEffectAt).not.toHaveBeenCalled()
    expect(readEffect).not.toHaveBeenCalled()
    prefs.set({ muted: false, reduceFlashing: true })
    await send('bob', { t: NOW + 1, x: 1, y: 1, spec })
    expect(viewer.playEffectAt).toHaveBeenCalledWith(expect.anything(), expect.anything(), {
      reduced: true,
      skipMs: 0,
    })
  })

  test('dispose stops watching and drops a body that arrives later', async () => {
    const { service, stop, viewer, readEffect, send } = setup()
    const body = Promise.withResolvers<unknown>()
    readEffect.mockReturnValueOnce(body.promise)
    await send('bob', { t: NOW, x: 1, y: 1, spec })
    service.dispose()
    body.resolve(spec)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(stop).toHaveBeenCalled()
    expect(viewer.playEffectAt).not.toHaveBeenCalled()
  })
})
