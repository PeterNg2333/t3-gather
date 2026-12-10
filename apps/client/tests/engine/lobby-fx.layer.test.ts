import type Phaser from 'phaser'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { LobbyFxLayer } from '@/engine/scenes/lobby-fx.layer.ts'
import { PIECE_DRAWERS } from '@/engine/fx/fx-piece.registry.ts'
import { FX_LIMITS, FX_PIECES, FX_RUNTIME } from '@/shared/lobby/fx/fx.constants.ts'
import type { EffectSpec, FxLayer } from '@/shared/lobby/fx/fx.types.ts'

interface FakeObject {
  destroyed: boolean
  list: FakeObject[]
  [key: string]: unknown
}

const createScene = (walkable?: (x: number, y: number) => boolean) => {
  const objects: FakeObject[] = []
  const timers: { at: number; run: () => void; removed: boolean }[] = []
  let now = 0
  const make = (): FakeObject => {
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
    objects.push(proxy)
    return proxy
  }
  const scene = {
    add: {
      image: vi.fn(make),
      container: vi.fn(make),
      particles: vi.fn(make),
      graphics: vi.fn(make),
    },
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
    layer: new LobbyFxLayer(scene as unknown as Phaser.Scene, 32, walkable),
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

  test.each([false, true])('the spherical aura respects reduced motion: %s', (reduced) => {
    const { layer, advance, scene, objects } = createScene()
    layer.play(effectOf({ layers: [layerOf({ piece: 'aura' })] }), AT, { reduced })
    advance(1)
    const sphere = objects[1]!
    expect(sphere.setScale).toHaveBeenCalledWith(0.5)
    expect(scene.tweens.add).toHaveBeenCalledWith(
      expect.objectContaining({ targets: sphere, scale: reduced ? 0.5 : 0.52 }),
    )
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

  test.each(['static', 'sweep', 'orbit', 'rise'] as const)(
    'draws every piece with %s motion, aimed or not, and cleans up completely',
    (motion) => {
      const { layer, advance, alive, scene } = createScene()
      for (let start = 0; start < FX_PIECES.length; start += FX_LIMITS.effectLayersMax) {
        const group = FX_PIECES.slice(start, start + FX_LIMITS.effectLayersMax)
        layer.play(
          effectOf({
            layers: group.map((piece, index) =>
              layerOf({ piece, motion, count: 24, scale: 4, spin: index % 2 === 0 ? 2 : -2 }),
            ),
          }),
          AT,
          start % 2 === 0 ? { aim: { target: { x: AT.x + 4, y: AT.y }, area: null } } : {},
        )
        advance(1)
        expect(scene.add.image).toHaveBeenCalled()
        expect(alive()).toBeGreaterThan(0)
        advance(5000)
        expect(alive()).toBe(0)
      }
    },
  )

  test('every shared piece has its own drawer instead of the sparkle fallback', () => {
    expect(FX_PIECES.filter((piece) => !(piece in PIECE_DRAWERS))).toEqual([])
  })

  test('impact pieces respect the per-effect sprite budget', () => {
    const { layer, advance, scene } = createScene()
    layer.play(
      effectOf({
        layers: Array.from({ length: 6 }, () => layerOf({ piece: 'eruption', count: 24 })),
      }),
      AT,
    )
    advance(1)
    expect(scene.add.image.mock.calls.length).toBeLessThanOrEqual(FX_RUNTIME.maxSpritesPerEffect)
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

  test('an aimed skill plays its target layers at the aim point', () => {
    const { layer, advance, scene } = createScene()
    const aim = { target: { x: 10, y: 4 }, area: null }
    layer.play(
      effectOf({ layers: [layerOf({ piece: 'pillar', anchor: 'target', count: 1 })] }),
      AT,
      { aim },
    )
    advance(1)
    expect(scene.add.image).toHaveBeenCalledWith(10.5 * 32, 5 * 32, expect.anything())
  })

  test.each([0, 0.5, 1, 2])('a wave respects an aim point %s tiles to the left', (distance) => {
    const { layer, advance, scene } = createScene()
    const target = { x: AT.x - distance, y: AT.y }
    layer.play(effectOf({ layers: [layerOf({ piece: 'wave', count: 1 })] }), AT, {
      aim: { target, area: null },
    })
    advance(1)
    const travel = scene.tweens.add.mock.calls
      .map(([config]) => config as { x?: number; y?: number })
      .filter((config) => config.x !== undefined)
    expect(travel).toEqual([
      expect.objectContaining({ x: (target.x + 0.5) * 32, y: (target.y + 1) * 32 }),
    ])
  })

  test('an eruption grows toward an adjacent left aim point instead of behind the caster', () => {
    const { layer, advance, scene } = createScene()
    layer.play(effectOf({ layers: [layerOf({ piece: 'eruption', count: 3 })] }), AT, {
      aim: { target: { x: AT.x - 1, y: AT.y }, area: null },
    })
    advance(1)
    const originX = (AT.x + 0.5) * 32
    const positions = scene.add.image.mock.calls as unknown as [number, number, string][]
    expect(positions.every(([x]) => x < originX)).toBe(true)
  })

  test('aimed projectiles leave the caster and fly to the aim point', () => {
    const { layer, advance, scene } = createScene()
    const aim = { target: { x: 10, y: 6 }, area: null }
    layer.play(
      effectOf({ layers: [layerOf({ piece: 'projectile', anchor: 'target', count: 2 })] }),
      AT,
      { aim },
    )
    advance(1)
    const [startX] = scene.add.image.mock.calls[0] as unknown as [number]
    expect(startX).toBe(5.5 * 32)
    const flights = scene.tweens.add.mock.calls
      .map(([config]) => config as { x?: number })
      .filter((config) => config.x !== undefined)
    expect(flights.map((config) => config.x)).toEqual([10.5 * 32, 10.5 * 32])
  })

  test('the hit area is marked on the ground for the hit window and then removed', () => {
    const { layer, advance, scene, objects } = createScene()
    const area = { shape: 'cone', angleDeg: 0, reachTiles: 4, radiusTiles: 0, durationMs: 3000 }
    layer.play(effectOf({ durationMs: 1000 }), AT, {
      aim: { target: { x: 9, y: 6 }, area: area as never },
    })
    expect(scene.add.graphics).toHaveBeenCalledTimes(1)
    const mark = objects[0]!
    expect(mark.setDepth).toHaveBeenCalledWith(5)
    expect(mark.moveTo).toHaveBeenCalledWith(5.5 * 32, 7 * 32)
    expect(mark.lineTo).toHaveBeenCalledWith(
      expect.closeTo((5.5 + 4.45) * 32),
      expect.closeTo(7 * 32),
    )
    advance(2000)
    expect(mark.destroyed).toBe(false)
    advance(1000 + FX_RUNTIME.endGraceMs)
    expect(mark.destroyed).toBe(true)
  })

  test('a late viewer sees only the rest of the hit window, and none once it has passed', () => {
    const { layer, scene } = createScene()
    const area = { shape: 'line', angleDeg: 90, reachTiles: 3, radiusTiles: 0, durationMs: 800 }
    layer.play(effectOf(), AT, { skipMs: 900, aim: { target: AT, area: area as never } })
    expect(scene.add.graphics).not.toHaveBeenCalled()
    layer.play(effectOf(), AT, { skipMs: 300, aim: { target: AT, area: area as never } })
    expect(scene.add.graphics).toHaveBeenCalledTimes(1)
  })

  test('the hit circle lies on the floor at the feet and stops at walls', () => {
    const wallAbove = (_x: number, y: number) => y >= 6
    const open = createScene()
    const walled = createScene(wallAbove)
    const area = { shape: 'circle', angleDeg: 0, reachTiles: 0, radiusTiles: 1, durationMs: 1000 }
    const reachOf = (objects: FakeObject[]) => {
      const calls = (objects[0]!.lineTo as ReturnType<typeof vi.fn>).mock.calls as number[][]
      return Math.min(...calls.map(([, y]) => y!))
    }
    for (const { layer } of [open, walled])
      layer.play(effectOf(), AT, { reduced: true, aim: { target: AT, area: area as never } })
    const feetY = 7 * 32
    expect(reachOf(open.objects)).toBeCloseTo(feetY - 1.45 * 32, 0)
    expect(reachOf(walled.objects)).toBeGreaterThanOrEqual(6 * 32 - 2)
  })

  test.each(['clear', 'timeout'] as const)('circle rotation stops on %s', (ending) => {
    const { layer, scene, advance, alive } = createScene()
    const area = {
      shape: 'circle',
      angleDeg: 0,
      reachTiles: 0,
      radiusTiles: 1,
      durationMs: 1000,
    } as const
    layer.play(effectOf(), AT, { reduced: false, aim: { target: AT, area } })
    const rotation = scene.tweens.addCounter.mock.results[0]!.value
    expect(rotation.stop).not.toHaveBeenCalled()
    if (ending === 'clear') layer.clear()
    else advance(5000)
    expect(rotation.stop).toHaveBeenCalledOnce()
    expect(alive()).toBe(0)
    expect(layer.activeCount).toBe(0)
  })

  test('reduced-motion circles do not start rotation', () => {
    const { layer, scene } = createScene()
    const area = {
      shape: 'circle',
      angleDeg: 0,
      reachTiles: 0,
      radiusTiles: 1,
      durationMs: 1000,
    } as const
    layer.play(effectOf(), AT, { reduced: true, aim: { target: AT, area } })
    expect(scene.add.graphics).toHaveBeenCalledOnce()
    expect(scene.tweens.addCounter).not.toHaveBeenCalled()
  })

  test('a cone stops before the adjacent wall across its whole arc', () => {
    const { layer, objects } = createScene((x) => x < 6)
    const area = {
      shape: 'cone',
      angleDeg: 0,
      reachTiles: 4,
      radiusTiles: 0,
      durationMs: 1000,
    } as const
    layer.play(effectOf(), AT, { reduced: true, aim: { target: AT, area } })
    const calls = (objects[0]!.lineTo as ReturnType<typeof vi.fn>).mock.calls as number[][]
    expect(calls.length).toBeGreaterThan(2)
    for (const [x] of calls) {
      expect(x).toBeGreaterThanOrEqual(5.5 * 32)
      expect(x).toBeLessThan(6 * 32)
    }
  })
})
