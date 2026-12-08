import type Phaser from 'phaser'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { LobbyFxLayer } from '@/engine/scenes/lobby-fx.layer.ts'
import { FX_RUNTIME } from '@/shared/lobby/fx.constants.ts'
import type { EffectSpec, FxLayer } from '@/shared/lobby/fx.types.ts'

interface FakeObject {
  destroyed: boolean
  list: FakeObject[]
  [key: string]: unknown
}

const createObject = (): FakeObject => {
  const state: FakeObject = { destroyed: false, list: [] }
  const proxy: FakeObject = new Proxy(state, {
    get: (target, key: string) => {
      if (key in target) return target[key]
      if (key === 'destroy')
        return () => {
          target.destroyed = true
          target.list.forEach((child) => (child.destroy as () => void)())
        }
      if (key === 'add')
        return (child: FakeObject) => {
          target.list.push(child)
          return proxy
        }
      target[key] = vi.fn(() => proxy)
      return target[key]
    },
  })
  return proxy
}

const createScene = () => {
  const objects: FakeObject[] = []
  const timers: { at: number; run: () => void; removed: boolean }[] = []
  let now = 0
  const make = () => {
    const object = createObject()
    objects.push(object)
    return object
  }
  const scene = {
    add: { image: vi.fn(make), container: vi.fn(make), particles: vi.fn(make) },
    textures: { exists: () => true },
    tweens: { add: vi.fn(), addCounter: vi.fn(() => ({ stop: vi.fn() })), killTweensOf: vi.fn() },
    game: { loop: { actualFps: 60 } },
    cameras: {
      main: {
        width: 1280,
        height: 720,
        worldView: {
          centerX: 321,
          centerY: 123,
          x: 0,
          y: 0,
          width: 1280,
          height: 720,
          right: 1280,
        },
        shake: vi.fn(),
        flash: vi.fn(),
      },
    },
    time: {
      get now() {
        return now
      },
      delayedCall: (delay: number, run: () => void) => {
        const timer = { at: now + delay, run, removed: false }
        timers.push(timer)
        return { remove: () => (timer.removed = true) }
      },
    },
  }
  const advance = (ms: number) => {
    const target = now + ms
    for (;;) {
      const due = timers
        .filter((timer) => !timer.removed && timer.at <= target)
        .sort((first, second) => first.at - second.at)[0]
      if (!due) break
      now = due.at
      due.removed = true
      due.run()
    }
    now = target
  }
  return {
    scene,
    objects,
    advance,
    layer: new LobbyFxLayer(scene as unknown as Phaser.Scene, 32),
    alive: () => objects.filter((object) => !object.destroyed).length,
  }
}

const layerOf = (overrides: Partial<FxLayer> = {}): FxLayer => ({
  piece: 'sparkle',
  anchor: 'caster',
  depth: 'body',
  motion: 'static',
  motif: 'none',
  sprite: 'none',
  color: 'primary',
  blend: 'add',
  scale: 1,
  count: 4,
  startMs: 0,
  durationMs: 1000,
  spin: 0,
  ...overrides,
})

const effectOf = (overrides: Partial<EffectSpec> = {}): EffectSpec => ({
  v: 1,
  kind: 'effect',
  name: 'Test',
  palette: { primary: '#ffffff', secondary: '#ffffff', glow: '#ffffff', gradient: 'none' },
  durationMs: 2000,
  shake: 0,
  flash: 0,
  layers: [layerOf()],
  ...overrides,
})

const AT = { x: 5, y: 6 }

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('LobbyFxLayer', () => {
  test('layers start at their startMs and everything is destroyed after the end grace period', () => {
    const { layer, advance, alive, objects } = createScene()
    layer.play(effectOf({ layers: [layerOf({ startMs: 500 })] }), AT)
    expect(layer.activeCount).toBe(1)
    advance(499)
    expect(objects).toHaveLength(0)
    advance(1)
    expect(objects.length).toBeGreaterThan(0)
    advance(1999)
    expect(alive()).toBeGreaterThan(0)
    advance(1 + FX_RUNTIME.endGraceMs)
    expect(alive()).toBe(0)
    expect(layer.activeCount).toBe(0)
  })

  test('draws every implemented piece without throwing and cleans up completely', () => {
    const { layer, advance, alive } = createScene()
    const pieces = ['pillar', 'ringHalo', 'magicCircle', 'burst', 'sparkle', 'aura'] as const
    layer.play(
      effectOf({ layers: pieces.map((piece) => layerOf({ piece, count: 3, spin: 1 })) }),
      AT,
    )
    advance(1)
    expect(alive()).toBeGreaterThan(0)
    advance(5000)
    expect(alive()).toBe(0)
  })

  test('draws the motion pieces with every sprite and cleans up completely', () => {
    const { layer, advance, alive, scene } = createScene()
    const pieces = [
      'projectile',
      'orbit',
      'rain',
      'drop',
      'flyAcross',
      'summon',
      'wings',
      'crest',
    ] as const
    const sprites = ['none', 'card', 'sleigh', 'star', 'heart', 'bird', 'snowman'] as const
    layer.play(
      effectOf({
        layers: pieces.map((piece, index) =>
          layerOf({ piece, sprite: sprites[index % sprites.length]!, count: 5, spin: -1 }),
        ),
      }),
      AT,
    )
    advance(1)
    expect(scene.add.image).toHaveBeenCalled()
    expect(alive()).toBeGreaterThan(0)
    advance(5000)
    expect(alive()).toBe(0)
  })

  test('a late joiner skips the elapsed part: finished layers are dropped and the end is earlier', () => {
    const { layer, advance, objects } = createScene()
    layer.play(
      effectOf({
        durationMs: 4000,
        layers: [
          layerOf({ startMs: 0, durationMs: 1000 }),
          layerOf({ startMs: 2000, durationMs: 1500 }),
        ],
      }),
      AT,
      { skipMs: 1500 },
    )
    advance(1)
    expect(objects).toHaveLength(0)
    advance(500)
    expect(objects.length).toBeGreaterThan(0)
    advance(2500 + FX_RUNTIME.endGraceMs - 500)
    expect(layer.activeCount).toBe(0)
  })

  test('an explicit reduced option overrides the system setting for shake and flash', () => {
    const { layer, scene } = createScene()
    layer.play(effectOf({ shake: 2, flash: 2 }), AT, { reduced: true })
    expect(scene.cameras.main.shake).not.toHaveBeenCalled()
    expect(scene.cameras.main.flash).not.toHaveBeenCalled()
    layer.play(effectOf({ shake: 2, flash: 2 }), AT, { reduced: false })
    expect(scene.cameras.main.shake).toHaveBeenCalledTimes(1)
    expect(scene.cameras.main.flash).toHaveBeenCalledTimes(1)
  })

  test('flashes are limited to one per 400 ms and a late joiner does not flash or shake', () => {
    const { layer, advance, scene } = createScene()
    layer.play(effectOf({ flash: 1 }), AT, { reduced: false })
    layer.play(effectOf({ flash: 1 }), AT, { reduced: false })
    expect(scene.cameras.main.flash).toHaveBeenCalledTimes(1)
    advance(FX_RUNTIME.flashMinGapMs)
    layer.play(effectOf({ flash: 1 }), AT, { reduced: false })
    expect(scene.cameras.main.flash).toHaveBeenCalledTimes(2)
    layer.play(effectOf({ flash: 2, shake: 2 }), AT, { reduced: false, skipMs: 1000 })
    expect(scene.cameras.main.flash).toHaveBeenCalledTimes(2)
    expect(scene.cameras.main.shake).not.toHaveBeenCalled()
  })

  test('runs three effects at once, queues up to three more, and starts queued ones as slots free', () => {
    const { layer, advance } = createScene()
    for (let index = 0; index < 8; index += 1) layer.play(effectOf(), AT)
    expect(layer.activeCount).toBe(FX_RUNTIME.maxConcurrentEffects)
    expect(layer.queuedCount).toBe(FX_RUNTIME.maxQueuedEffects)
    advance(2000 + FX_RUNTIME.endGraceMs)
    expect(layer.activeCount).toBe(FX_RUNTIME.maxConcurrentEffects)
    expect(layer.queuedCount).toBe(0)
    advance(2000 + FX_RUNTIME.endGraceMs)
    expect(layer.activeCount).toBe(0)
  })

  test('one effect never creates more sprites or emitters than its budget', () => {
    const { layer, advance, scene } = createScene()
    layer.play(
      effectOf({
        layers: Array.from({ length: 6 }, (_, index) =>
          layerOf({ piece: index % 2 === 0 ? 'sparkle' : 'burst', count: 24 }),
        ),
      }),
      AT,
    )
    advance(1)
    expect(scene.add.image.mock.calls.length).toBeLessThanOrEqual(FX_RUNTIME.maxSpritesPerEffect)
    expect(scene.add.particles.mock.calls.length).toBeLessThanOrEqual(
      FX_RUNTIME.maxEmittersPerEffect,
    )
  })

  test('clear removes pending timers, kills tweens, and destroys all objects and the queue', () => {
    const { layer, advance, alive, scene } = createScene()
    for (let index = 0; index < 5; index += 1)
      layer.play(effectOf({ layers: [layerOf({ startMs: index === 4 ? 1500 : 0 })] }), AT)
    advance(1)
    layer.clear()
    expect(alive()).toBe(0)
    expect(layer.activeCount).toBe(0)
    expect(layer.queuedCount).toBe(0)
    expect(scene.tweens.killTweensOf).toHaveBeenCalled()
    const before = scene.add.image.mock.calls.length
    advance(10_000)
    expect(scene.add.image.mock.calls.length).toBe(before)
    layer.play(effectOf(), AT)
    expect(layer.activeCount).toBe(1)
  })

  test('screen anchors use the camera view and caster anchors use the entity feet', () => {
    const { layer, advance, scene } = createScene()
    layer.play(effectOf({ layers: [layerOf({ anchor: 'screen', piece: 'burst' })] }), AT)
    advance(1)
    expect((scene.add.image.mock.calls[0] as unknown[])[0]).toBe(321)
    const second = createScene()
    second.layer.play(effectOf({ layers: [layerOf({ piece: 'burst' })] }), AT)
    second.advance(1)
    expect((second.scene.add.image.mock.calls[0] as unknown[])[0]).toBe((AT.x + 0.5) * 32)
  })

  test('camera shake plays once unless the user prefers reduced motion', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    const normal = createScene()
    normal.layer.play(effectOf({ shake: 2 }), AT)
    expect(normal.scene.cameras.main.shake).toHaveBeenCalledTimes(1)
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    const reduced = createScene()
    reduced.layer.play(effectOf({ shake: 2 }), AT)
    expect(reduced.scene.cameras.main.shake).not.toHaveBeenCalled()
    const none = createScene()
    none.layer.play(effectOf({ shake: 0 }), AT)
    expect(none.scene.cameras.main.shake).not.toHaveBeenCalled()
  })
})
