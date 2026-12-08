import { describe, expect, test, vi } from 'vitest'
import type { SessionPort } from '@/kernel/sdk.ts'
import { FxBroadcastService } from '@/plugins/lobby/fx-broadcast.service.ts'
import { FxPrefs } from '@/plugins/lobby/fx-prefs.service.ts'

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

const setup = () => {
  let receive: (
    uid: string,
    effect: { t: number; x: number; y: number; spec: unknown },
  ) => void = () => {}
  const stop = vi.fn()
  const presence = {
    now: () => NOW,
    watchEffects: (callback: typeof receive) => {
      receive = callback
      return stop
    },
  }
  const session = { me: { uid: 'alice' }, presence } as unknown as SessionPort
  const viewer = { playEffectAt: vi.fn(() => true) }
  const prefs = new FxPrefs()
  const service = new FxBroadcastService(
    { session: { get: () => session, subscribe: () => () => {} } },
    viewer,
    prefs,
  )
  return {
    service,
    viewer,
    prefs,
    stop,
    send: (...args: Parameters<typeof receive>) => receive(...args),
  }
}

describe('FxBroadcastService', () => {
  test('plays a teammate effect at their position and trims the elapsed time', () => {
    const { viewer, send } = setup()
    send('bob', { t: NOW - 1500, x: 7, y: 8, spec })
    expect(viewer.playEffectAt).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Confetti' }),
      { x: 7, y: 8 },
      { reduced: false, skipMs: 1500 },
    )
  })

  test('plays the same cast only once', () => {
    const { viewer, send } = setup()
    send('bob', { t: NOW - 100, x: 1, y: 1, spec })
    send('bob', { t: NOW - 100, x: 1, y: 1, spec })
    send('bob', { t: NOW - 50, x: 1, y: 1, spec })
    expect(viewer.playEffectAt).toHaveBeenCalledTimes(2)
  })

  test('drops an effect that already ended', () => {
    const { viewer, send } = setup()
    send('bob', { t: NOW - 4600, x: 1, y: 1, spec })
    expect(viewer.playEffectAt).not.toHaveBeenCalled()
  })

  test('drops hostile or malformed specs without throwing', () => {
    const { viewer, send } = setup()
    send('bob', { t: NOW, x: 1, y: 1, spec: { ...spec, layers: [{ ...layer, piece: 'meteor' }] } })
    send('eve', { t: NOW, x: 1, y: 1, spec: 'nope' })
    send('mal', { t: NOW, x: 1, y: 1, spec: { ...spec, name: 'x'.repeat(20_000) } })
    expect(viewer.playEffectAt).not.toHaveBeenCalled()
  })

  test('mute hides others, and reduce flashing is passed to the viewer', () => {
    const { viewer, prefs, send } = setup()
    prefs.set({ muted: true })
    send('bob', { t: NOW, x: 1, y: 1, spec })
    expect(viewer.playEffectAt).not.toHaveBeenCalled()
    prefs.set({ muted: false, reduceFlashing: true })
    send('bob', { t: NOW + 1, x: 1, y: 1, spec })
    expect(viewer.playEffectAt).toHaveBeenCalledWith(expect.anything(), expect.anything(), {
      reduced: true,
      skipMs: 0,
    })
  })

  test('dispose stops watching', () => {
    const { service, stop } = setup()
    service.dispose()
    expect(stop).toHaveBeenCalled()
  })
})
