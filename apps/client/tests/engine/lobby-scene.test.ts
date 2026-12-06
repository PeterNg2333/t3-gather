import { describe, expect, test, vi, type Mock } from 'vitest'

vi.mock('phaser', () => {
  class FakePhaserScene {
    constructor(config?: unknown) {
      void config
    }
  }
  return { default: { Scene: FakePhaserScene } }
})

import { AssetLoader } from '@/engine/asset-loader.ts'
import { AvatarService } from '@/engine/avatar.ts'
import { LobbyScene } from '@/engine/scenes/LobbyScene.ts'
import type { LobbyEntity } from '@/engine/types.ts'
import { World } from '@/engine/world.ts'
import type { LobbyTheme } from '@/shared/lobby/theme.dto.ts'

interface FakeObject {
  kind: string
  depth: number
  x: number
  y: number
  destroyed: boolean
  [method: string]: unknown
}

const fn = (target: FakeObject, method: string): Mock => target[method] as Mock

const createFake = (kind: string, props: Record<string, unknown> = {}): FakeObject => {
  const state: FakeObject = {
    kind,
    depth: 0,
    x: 0,
    y: 0,
    destroyed: false,
    width: 40,
    height: 14,
    displayHeight: 32,
    scale: 1,
    ...props,
  }
  const proxy: FakeObject = new Proxy(state, {
    get: (target, key: string) => {
      if (key in target || key === 'then') {
        return target[key]
      }
      target[key] = vi.fn((...args: unknown[]) => {
        if (key === 'setDepth') target.depth = args[0] as number
        if (key === 'setPosition') Object.assign(target, { x: args[0], y: args[1] })
        if (key === 'destroy') target.destroyed = true
        return proxy
      })
      return target[key]
    },
  })
  return proxy
}

const createTheme = (prefix: string, background: `#${string}`): LobbyTheme => ({
  manifest: {
    assets: {
      floor: { kind: 'svg', url: `/${prefix}/floor.svg`, width: 32, height: 32 },
      'floor-alt': { kind: 'svg', url: `/${prefix}/floor-alt.svg`, width: 32, height: 32 },
      wall: { kind: 'svg', url: `/${prefix}/wall.svg`, width: 32, height: 32 },
      portal: {
        kind: 'spritesheet',
        url: `/${prefix}/portal.png`,
        frameWidth: 32,
        frameHeight: 32,
        frameCount: 4,
      },
      hero: { kind: 'image', url: `/${prefix}/hero.png` },
      walker: {
        kind: 'spritesheet',
        url: `/${prefix}/walker.png`,
        frameWidth: 32,
        frameHeight: 48,
        frameCount: 12,
      },
    },
    animations: {
      'portal-spin': { frames: { asset: 'portal', start: 0, end: 3 }, frameRate: 6 },
    },
  },
  tileSize: 32,
  floor: [{ asset: 'floor' }, { asset: 'floor-alt' }],
  wall: { asset: 'wall' },
  portal: { animation: 'portal-spin' },
  background,
  nameTag: { color: '#ffffff', background },
  avatars: { walker: { asset: 'walker' } },
})

const createStubLoader = (loadManifestNow = vi.fn(async () => {})) =>
  ({
    queueManifest: vi.fn(),
    createAnimations: vi.fn(),
    loadManifestNow,
    resolveRef: vi.fn((ref, namespace) => new AssetLoader().resolveRef(ref, namespace)),
    unloadNamespace: vi.fn(),
  }) as unknown as AssetLoader

const attachFakePhaserRuntime = (scene: LobbyScene) => {
  const created: FakeObject[] = []
  const frameTotals = new Map<string, number>([['theme:1:walker', 13]])
  const shutdownHandlers = new Set<() => void>()
  const make = (kind: string, props?: Record<string, unknown>) => {
    const fake = createFake(kind, props)
    created.push(fake)
    return fake
  }

  const camera = createFake('camera', {
    width: 64,
    height: 48,
    getWorldPoint: vi.fn((x: number, y: number) => ({ x: x * 2, y: y * 2 })),
  })
  const input = createFake('input')
  const scale = createFake('scale')

  Object.assign(scene, {
    cameras: { main: camera },
    input,
    scale,
    time: { now: 0, delayedCall: vi.fn() },
    tweens: { add: vi.fn(), killTweensOf: vi.fn() },
    textures: {
      exists: vi.fn((key: string) => frameTotals.has(key)),
      get: vi.fn((key: string) => ({
        frameTotal: frameTotals.get(key) ?? 1,
        get: () => ({ width: 32, height: 32 }),
      })),
    },
    make: {
      graphics: vi.fn(() =>
        createFake('graphics', {
          generateTexture: vi.fn((key: string) => frameTotals.set(key, 1)),
        }),
      ),
    },
    add: {
      renderTexture: vi.fn(() => make('renderTexture', { texture: createFake('texture') })),
      sprite: vi.fn(() => make('sprite')),
      image: vi.fn(() => make('image')),
      text: vi.fn(() => make('text')),
      graphics: vi.fn(() => make('graphics')),
      container: vi.fn(() => make('container')),
      particles: vi.fn(() => make('particles')),
    },
    events: {
      once: vi.fn((eventName: string, handler: () => void) => {
        if (eventName === 'shutdown') {
          shutdownHandlers.add(handler)
        }
      }),
    },
  })

  return {
    camera,
    input,
    scale,
    ofKind: (kind: string) => created.filter((item) => item.kind === kind),
    renderTexture: () => created.find((item) => item.kind === 'renderTexture') as FakeObject,
    triggerShutdown: () => {
      for (const handler of Array.from(shutdownHandlers)) {
        shutdownHandlers.delete(handler)
        handler()
      }
    },
  }
}

const createWorld = () =>
  new World({
    rows: ['####', '#SA#', '####'],
    portals: { A: { id: 'farm', label: 'Farm' } },
  })

const createEntity = (
  id: string,
  px: number,
  py: number,
  extra: Partial<LobbyEntity> = {},
): LobbyEntity => ({
  id,
  spec: { presetId: 'default' },
  motion: { px, py, facing: 'down', moving: false, frame: 0 },
  label: id,
  ...extra,
})

describe('LobbyScene', () => {
  test('renders floors, wall faces, and portals, zooms the camera, and clamps frame delta', () => {
    const world = createWorld()
    const defaultTheme = createTheme('default', '#101820')
    const onFrame = vi.fn()
    const assetLoader = createStubLoader()

    const scene = new LobbyScene(
      { world, theme: defaultTheme, fallbackTheme: defaultTheme, tileSize: 32, onFrame },
      assetLoader,
    )
    const runtime = attachFakePhaserRuntime(scene)

    scene.preload()
    scene.create()

    expect(assetLoader.queueManifest).toHaveBeenCalledWith(scene, defaultTheme.manifest, {
      namespace: 'theme:1',
    })
    expect(fn(runtime.camera, 'setZoom')).toHaveBeenCalledWith(2)
    expect(fn(runtime.camera, 'setBounds')).toHaveBeenCalledWith(0, 0, 128, 96)
    expect(fn(runtime.camera, 'setBackgroundColor')).toHaveBeenCalledWith('#101820')
    expect(fn(runtime.renderTexture(), 'stamp')).toHaveBeenCalledTimes(14)
    expect(fn(runtime.renderTexture(), 'render')).toHaveBeenCalledOnce()

    const [portalSprite] = runtime.ofKind('sprite')
    expect(fn(portalSprite, 'play')).toHaveBeenCalledWith('theme:1:portal-spin')
    expect(fn(portalSprite, 'setDisplaySize')).toHaveBeenCalledWith(32, 32)

    scene.update(1000, 500)
    scene.update(1016, 16)
    expect(onFrame).toHaveBeenNthCalledWith(1, 100)
    expect(onFrame).toHaveBeenNthCalledWith(2, 16)
  })

  test('manages entity lifecycle, depth sorting, camera follow, and theme switching', async () => {
    const world = createWorld()
    const defaultTheme = createTheme('default', '#101820')
    const nightTheme = createTheme('night', '#05080f')
    const assetLoader = createStubLoader()

    const scene = new LobbyScene(
      {
        world,
        theme: defaultTheme,
        fallbackTheme: defaultTheme,
        avatarPresets: { default: { asset: 'hero' } },
      },
      assetLoader,
      undefined,
      new AvatarService(assetLoader),
    )
    const runtime = attachFakePhaserRuntime(scene)
    scene.create()

    const selfEntity = createEntity('me', 1, 1, {
      isSelf: true,
      spec: { presetId: 'default', tint: '#3b82f6' },
    })
    const peerEntity = createEntity('peer', 2, 2, { online: false, bubble: 'hello' })

    scene.setEntities([selfEntity, peerEntity])
    expect(fn(runtime.camera, 'startFollow')).toHaveBeenCalledOnce()
    expect(runtime.ofKind('text')).toHaveLength(3)

    const [, selfSprite, peerSprite] = runtime.ofKind('sprite')
    expect(peerSprite.depth).toBeGreaterThan(selfSprite.depth)
    expect(fn(selfSprite, 'setTexture')).toHaveBeenCalledWith('theme:1:hero', undefined)
    expect(fn(selfSprite, 'setTint')).toHaveBeenCalledWith(0x3b82f6)

    await scene.setTheme(nightTheme)
    expect(assetLoader.unloadNamespace).toHaveBeenCalledWith(scene, 'theme:1')
    expect(fn(runtime.camera, 'setBackgroundColor')).toHaveBeenCalledWith('#05080f')
    expect(fn(selfSprite, 'setTexture')).toHaveBeenCalledWith('theme:2:hero', undefined)

    scene.setEntities([peerEntity])
    expect(selfSprite.destroyed).toBe(true)
    expect(fn(runtime.camera, 'stopFollow')).toHaveBeenCalledOnce()

    runtime.triggerShutdown()
    expect(peerSprite.destroyed).toBe(true)
    expect(runtime.renderTexture().destroyed).toBe(true)
    expect(fn(runtime.input, 'off')).toHaveBeenCalledWith('pointerdown', expect.any(Function))
    expect(assetLoader.unloadNamespace).toHaveBeenCalledWith(scene, 'theme:2')
  })

  test('drives sprite-sheet avatars from facing and walk frame', () => {
    const world = createWorld()
    const theme = createTheme('default', '#101820')
    const scene = new LobbyScene({ world, theme, fallbackTheme: theme }, createStubLoader())
    const runtime = attachFakePhaserRuntime(scene)
    scene.create()

    scene.setEntities([
      createEntity('walker', 1, 1, {
        spec: { presetId: 'walker' },
        motion: { px: 1, py: 1, facing: 'right', moving: true, frame: 2 },
      }),
    ])

    const [, walkerSprite] = runtime.ofKind('sprite')
    expect(fn(walkerSprite, 'setTexture')).toHaveBeenLastCalledWith('theme:1:walker', 8)
    expect(fn(walkerSprite, 'setScale')).toHaveBeenLastCalledWith(1)
  })

  test('flies projectiles into the first other entity and reports the hit', () => {
    const world = new World({ rows: ['########', '#S.....#', '########'], portals: {} })
    const theme = createTheme('default', '#101820')
    const onProjectileHit = vi.fn()
    const scene = new LobbyScene(
      { world, theme, fallbackTheme: theme, onProjectileHit },
      createStubLoader(),
    )
    const runtime = attachFakePhaserRuntime(scene)
    scene.create()
    scene.setEntities([createEntity('thrower', 1, 1), createEntity('target', 4, 1)])

    scene.spawnProjectile({ ownerId: 'thrower', kind: 'snow', x: 1, y: 1, angleDeg: 0 })
    for (let frame = 0; frame < 10; frame += 1) {
      scene.update(frame * 50, 50)
    }

    expect(onProjectileHit).toHaveBeenCalledOnce()
    expect(onProjectileHit).toHaveBeenCalledWith('target', 'snow')
    const projectileSprite = runtime.ofKind('sprite').at(-1) as FakeObject
    expect(projectileSprite.destroyed).toBe(true)

    scene.playReaction('target', 'water')
    scene.update(600, 16)
    const targetSprite = runtime.ofKind('sprite')[1]
    expect(fn(targetSprite, 'setTint')).toHaveBeenLastCalledWith(0x7fb4ff)
  })

  test('reports pointer clicks in tile-centre coordinates', () => {
    const world = createWorld()
    const theme = createTheme('default', '#101820')
    const onPointerDown = vi.fn()
    const scene = new LobbyScene(
      { world, theme, fallbackTheme: theme, onPointerDown },
      createStubLoader(),
    )
    const runtime = attachFakePhaserRuntime(scene)
    scene.create()

    const [eventName, handler] = fn(runtime.input, 'on').mock.calls[0]
    expect(eventName).toBe('pointerdown')
    handler({ x: 24, y: 40 })

    expect(onPointerDown).toHaveBeenCalledWith({ x: 1, y: 2 })
  })

  test('reports theme fallbacks and discards superseded theme switches', async () => {
    const world = createWorld()
    const defaultTheme = createTheme('default', '#101820')
    const nightTheme = createTheme('night', '#05080f')
    const onThemeFallback = vi.fn()

    let resolveSlowLoad: (() => void) | undefined
    let loadCalls = 0
    const assetLoader = createStubLoader(
      vi.fn(
        () =>
          new Promise<void>((resolve) => {
            loadCalls += 1
            if (loadCalls === 1) {
              resolveSlowLoad = resolve
            } else {
              resolve()
            }
          }),
      ),
    )

    const scene = new LobbyScene(
      {
        world,
        theme: { ...defaultTheme, portal: { animation: 'missing' } },
        fallbackTheme: defaultTheme,
        onThemeFallback,
      },
      assetLoader,
    )
    attachFakePhaserRuntime(scene)
    scene.create()

    expect(onThemeFallback).toHaveBeenCalledWith(['portal'])

    const firstSwitch = scene.setTheme(nightTheme)
    const secondSwitch = scene.setTheme(defaultTheme)
    await secondSwitch

    resolveSlowLoad?.()
    await firstSwitch

    expect(assetLoader.unloadNamespace).toHaveBeenCalledWith(scene, 'theme:2')
  })
})
