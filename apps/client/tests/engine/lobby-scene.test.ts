import { describe, expect, test, vi } from 'vitest'

vi.mock('phaser', () => {
  class FakePhaserScene {
    constructor(config?: unknown) {
      void config
    }
  }
  return { default: { Scene: FakePhaserScene } }
})

import { AvatarService } from '@/engine/avatar.ts'
import { LobbyScene } from '@/engine/scenes/LobbyScene.ts'
import { World } from '@/engine/world.ts'

import {
  fn,
  createTheme,
  createStubLoader,
  attachFakePhaserRuntime,
  createWorld,
  createEntity,
  type FakeObject,
} from './lobby-scene.fixture.ts'

describe('LobbyScene', () => {
  test('rapid A-B-A avatar changes and removal release every stale load', async () => {
    const theme = createTheme('default', '#101820')
    const loader = createStubLoader()
    const avatar = new AvatarService(loader)
    const scene = new LobbyScene(
      { world: createWorld(), theme, fallbackTheme: theme },
      loader,
      undefined,
      avatar,
    )
    const runtime = attachFakePhaserRuntime(scene)
    const pending: { key: string; resolve: (key: string) => void }[] = []
    vi.spyOn(avatar, 'loadCustomImage').mockImplementation((_scene, url) => {
      const key = `avatar-custom:${url}`
      avatar.retainTexture(scene, key)
      runtime.registerTexture(key)
      return new Promise<string>((resolve) => pending.push({ key, resolve }))
    })
    scene.create()
    for (const url of ['/a.png', '/b.png', '/a.png']) {
      scene.setEntities([
        createEntity('player', 1, 1, {
          spec: { presetId: 'default', customImageUrl: url },
        }),
      ])
    }
    expect(pending).toHaveLength(3)
    for (const item of pending) item.resolve(item.key)
    await Promise.resolve()
    expect(scene.textures.exists(pending[0].key)).toBe(true)
    expect(scene.textures.exists(pending[1].key)).toBe(false)
    scene.setEntities([])
    expect(scene.textures.exists(pending[2].key)).toBe(false)
    scene.setEntities([
      createEntity('player', 1, 1, {
        spec: { presetId: 'default', customImageUrl: '/closing.png' },
      }),
    ])
    runtime.triggerShutdown()
    pending[3].resolve(pending[3].key)
    await Promise.resolve()
    expect(scene.textures.exists(pending[3].key)).toBe(false)
  })

  test('shared avatars survive one player leaving and are freed after the final player leaves', async () => {
    const theme = createTheme('default', '#101820')
    const loader = createStubLoader()
    const avatar = new AvatarService(loader)
    const scene = new LobbyScene(
      { world: createWorld(), theme, fallbackTheme: theme },
      loader,
      undefined,
      avatar,
    )
    const runtime = attachFakePhaserRuntime(scene)
    const key = 'avatar-custom:shared'
    vi.spyOn(avatar, 'loadCustomImage').mockImplementation(async () => {
      avatar.retainTexture(scene, key)
      runtime.registerTexture(key)
      return key
    })
    scene.create()
    const entities = ['alice', 'bob'].map((id) =>
      createEntity(id, 1, 1, {
        spec: { presetId: 'default', customImageUrl: '/shared.png' },
      }),
    )
    scene.setEntities(entities)
    await Promise.resolve()
    scene.setEntities([entities[1]])
    expect(scene.textures.exists(key)).toBe(true)
    scene.setEntities([])
    expect(scene.textures.exists(key)).toBe(false)
    expect(scene.textures.remove).toHaveBeenCalledExactlyOnceWith(key)
  })

  test('burning becomes steam and an ice block expires with its reaction', () => {
    const world = new World({ rows: ['####', '#S.#', '####'], portals: {} })
    const theme = createTheme('default', '#101820')
    const scene = new LobbyScene({ world, theme, fallbackTheme: theme }, createStubLoader())
    const runtime = attachFakePhaserRuntime(scene)
    scene.create()
    scene.setEntities([createEntity('target', 1, 1)])
    scene.playReaction('target', 'fire')
    const flames = runtime.ofKind('particles').at(-1)!
    scene.time.now = 400
    scene.playReaction('target', 'water')
    expect(fn(flames, 'stop')).toHaveBeenCalledOnce()
    scene.update(400, 16)
    expect(fn(runtime.ofKind('sprite')[0], 'setTint')).toHaveBeenLastCalledWith(0xe8f1f4)
    scene.playReaction('target', 'snow')
    const ice = runtime.ofKind('rectangle').at(-1)!
    expect(ice).toBeDefined()
    expect(ice.destroyed).toBe(false)
    scene.time.now = 1401
    scene.update(1401, 16)
    expect(ice.destroyed).toBe(true)
  })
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
    expect(fn(runtime.camera, 'setZoom')).toHaveBeenCalledWith(2.5)
    expect(fn(runtime.camera, 'setBounds')).toHaveBeenCalledWith(0, -20, 128, 116)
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
    expect(fn(walkerSprite, 'setScale')).toHaveBeenLastCalledWith(1, 1)
  })

  test('raises facades above the floor and occludes avatars behind tall furniture', () => {
    const world = new World({
      rows: ['#######', '#S....#', '#.....#', '#.....#', '#######'],
      portals: {},
      objects: [{ asset: 'tree', x: 3, y: 2, w: 1, h: 1, solid: false, layer: 'world' }],
    })
    const theme = createTheme('default', '#101820')
    const scene = new LobbyScene({ world, theme, fallbackTheme: theme }, createStubLoader())
    const runtime = attachFakePhaserRuntime(scene)
    scene.create()
    const facade = runtime
      .ofKind('image')
      .find((image) => fn(image, 'setDisplaySize').mock.calls.some(([, height]) => height === 40))!
    expect(facade).toBeDefined()
    expect(fn(facade, 'setOrigin')).toHaveBeenCalledWith(0.5, 1)
    scene.setEntities([createEntity('behind', 3, 1)])
    const [tree, avatar] = runtime.ofKind('sprite')
    expect(avatar.depth).toBeLessThan(tree.depth)
    scene.setEntities([createEntity('behind', 3, 3)])
    expect(avatar.depth).toBeGreaterThan(tree.depth)
    expect(fn(tree, 'setOrigin')).toHaveBeenCalledWith(0.5, 1)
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
    expect(onProjectileHit).toHaveBeenCalledWith(
      'target',
      'snow',
      { x: 1, y: 0 },
      expect.objectContaining({ kind: 'snow' }),
    )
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
