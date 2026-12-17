import { afterEach, describe, expect, test, vi } from 'vitest'

vi.mock('phaser', () => {
  class FakePhaserScene {
    constructor(config?: unknown) {
      void config
    }
  }
  return {
    default: {
      Scene: FakePhaserScene,
      Renderer: { Events: { RESTORE_WEBGL: 'restorewebgl' } },
    },
  }
})

import { AvatarService } from '@/engine/avatar.ts'
import { LobbyChromeLayer } from '@/engine/scenes/lobby-chrome.layer.ts'
import { LobbyScene } from '@/engine/scenes/LobbyScene.ts'
import { World } from '@/engine/world.ts'
import { officeAppearance } from '@/plugins/skins/default/appearance.catalog.ts'
import { officeAppearanceAssets } from '@/plugins/skins/default/art.manifest.ts'
import type { AppearanceManifest } from '@/shared/assets/appearance-package.dto.ts'
import { personalAssetKey } from '@/engine/scenes/personal-appearance-key.helper.ts'

import {
  fn,
  createTheme,
  createStubLoader,
  attachFakePhaserRuntime,
  createWorld,
  createEntity,
  type FakeObject,
} from './lobby-scene.fixture.ts'

afterEach(() => vi.unstubAllGlobals())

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
  test('a knockout clears ice, turns the patterned sprite and keeps one upright timer until recovery', () => {
    const theme = createTheme('default', '#101820')
    const scene = new LobbyScene(
      { world: createWorld(), theme, fallbackTheme: theme },
      createStubLoader(),
    )
    const runtime = attachFakePhaserRuntime(scene)
    scene.create()
    const bob = createEntity('Bob', 1, 1, {
      isSelf: true,
      spec: { presetId: 'walker', pattern: 'dots' },
      arena: { hp: 10, maxHp: 20 },
    })
    scene.setEntities([bob])
    const sprite = runtime.ofKind('sprite').at(-1)!
    sprite.frame = {
      name: 'standing',
      source: { image: {} },
      cutX: 0,
      cutY: 0,
      cutWidth: 32,
      cutHeight: 48,
    }
    const mask = vi.spyOn(AvatarService.prototype, 'ensurePatternOverlay').mockReturnValue('dots')
    try {
      scene.playReaction('Bob', 'snow')
      const ice = runtime.ofKind('rectangle').at(-1)!
      const down = createEntity('Bob', 1, 1, {
        ...bob,
        arena: { hp: 0, maxHp: 20 },
        arenaFrame: { phase: 'down', elapsedMs: 1200, seconds: 2, reduced: false },
      })
      scene.setEntities([down])
      scene.update(0, 16)
      const pattern = runtime.ofKind('image').at(-1)!
      expect(ice.destroyed).toBe(true)
      expect(fn(sprite, 'setAngle')).toHaveBeenLastCalledWith(-86)
      expect(fn(pattern, 'setAngle')).toHaveBeenLastCalledWith(-86)
      expect(fn(pattern, 'setPosition')).toHaveBeenLastCalledWith(sprite.x, sprite.y)
      const label = runtime.ofKind('container').at(-1)!
      expect(fn(label, 'setAngle')).not.toHaveBeenCalled()
      scene.setEntities([down])
      const labels = () => vi.mocked(scene.add.text).mock.calls.map(([, , text]) => text)
      expect(labels().filter((label) => label === 'Bob · KO · 2s')).toHaveLength(1)
      scene.setEntities([
        {
          ...bob,
          arena: { hp: 20, maxHp: 20 },
          arenaFrame: { phase: 'revive', elapsedMs: 180, seconds: 0, reduced: false },
        },
      ])
      expect(label.destroyed).toBe(true)
      expect(labels().at(-1)).toBe('Bob · Revived')
      expect(fn(sprite, 'setAngle')).toHaveBeenLastCalledWith(-10.75)
      expect(fn(pattern, 'setAngle')).toHaveBeenLastCalledWith(-10.75)
      scene.setEntities([bob])
      expect(labels().at(-1)).toBe('Bob · 10/20 HP')
      expect(sprite.angle).toBe(pattern.angle)
    } finally {
      mask.mockRestore()
      runtime.triggerShutdown()
    }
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
    expect(fn(runtime.camera, 'setZoom')).toHaveBeenCalledWith(1.7)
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

  test('redraws the floor after WebGL restoration and removes the renderer listener on shutdown', () => {
    const theme = createTheme('default', '#101820')
    const scene = new LobbyScene(
      { world: createWorld(), theme, fallbackTheme: theme },
      createStubLoader(),
    )
    const runtime = attachFakePhaserRuntime(scene)
    scene.create()
    const floor = runtime.renderTexture()
    const initialStamps = fn(floor, 'stamp').mock.calls.length

    runtime.triggerRendererRestore()
    expect(fn(floor, 'render')).toHaveBeenCalledTimes(2)
    expect(fn(floor, 'stamp')).toHaveBeenCalledTimes(initialStamps * 2)

    runtime.triggerShutdown()
    runtime.triggerRendererRestore()
    expect(fn(floor, 'render')).toHaveBeenCalledTimes(2)
    expect(runtime.renderer.off).toHaveBeenCalledWith('restorewebgl', expect.any(Function))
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

  test('compact speech and riding only displace the local name while space is tight', () => {
    const theme = createTheme('default', '#101820')
    const scene = new LobbyScene(
      { world: createWorld(), theme, fallbackTheme: theme },
      createStubLoader(),
    )
    const runtime = attachFakePhaserRuntime(scene)
    Object.assign(runtime.camera, { width: 390, height: 219, zoom: 1.65 })
    const chrome = new LobbyChromeLayer(scene)
    chrome.setStyle(theme.nameTag, 1.5)
    const self = createEntity('me', 1, 2, { isSelf: true, bubble: 'Watering' })
    chrome.sync(self)
    chrome.place(self, 50, 75, 100)
    const [label, bubble] = runtime.ofKind('container')
    expect(fn(label, 'setVisible')).toHaveBeenLastCalledWith(false)
    expect(fn(bubble, 'setVisible')).toHaveBeenLastCalledWith(true)
    const down = createEntity('me', 1, 2, {
      ...self,
      arena: { hp: 0, maxHp: 20 },
      arenaFrame: { phase: 'down', elapsedMs: 250, seconds: 3, reduced: true },
    })
    chrome.sync(down)
    chrome.place(down, 50, 56, 100)
    expect(fn(runtime.ofKind('container').at(-1)!, 'setVisible')).toHaveBeenLastCalledWith(true)
    expect(fn(bubble, 'setVisible')).toHaveBeenLastCalledWith(false)
    chrome.sync(self)
    const restored = runtime.ofKind('container').at(-1)!
    runtime.camera.height = 480
    chrome.place(self, 50, 75, 100)
    expect(fn(restored, 'setVisible')).toHaveBeenLastCalledWith(true)
    expect(fn(bubble, 'setVisible')).toHaveBeenLastCalledWith(true)
    runtime.camera.height = 219
    const quiet = createEntity('me', 1, 2, { isSelf: true })
    chrome.sync(quiet)
    chrome.place(quiet, 50, 75, 100)
    expect(bubble.destroyed).toBe(true)
    expect(fn(restored, 'setVisible')).toHaveBeenLastCalledWith(true)
    quiet.motion.mount = 'horse'
    chrome.place(quiet, 50, 56, 100)
    expect(fn(restored, 'setVisible')).toHaveBeenLastCalledWith(false)
    delete quiet.motion.mount
    chrome.place(quiet, 50, 75, 100)
    expect(fn(restored, 'setVisible')).toHaveBeenLastCalledWith(true)
    const peer = createEntity('peer', 1, 2, { bubble: 'Hello' })
    const arena = { ...self, arena: { hp: 50, maxHp: 100 } }
    for (const entity of [peer, arena]) {
      chrome.sync(entity)
      chrome.place(entity, 50, 56, 100)
      expect(fn(runtime.ofKind('container').at(-2)!, 'setVisible')).toHaveBeenLastCalledWith(true)
    }
    chrome.destroy()
    expect(label.destroyed).toBe(true)
    expect(restored.destroyed).toBe(true)
  })

  test('a viewport resize keeps the last world center without restarting follow', () => {
    const theme = createTheme('default', '#101820')
    const scene = new LobbyScene(
      { world: createWorld(), theme, fallbackTheme: theme },
      createStubLoader(),
    )
    const runtime = attachFakePhaserRuntime(scene)
    scene.create()
    scene.setEntities([createEntity('me', 1, 1, { isSelf: true })])
    const [event, resize] = fn(runtime.scale, 'on').mock.calls[0]
    expect(event).toBe('resize')
    for (const [width, height] of [
      [32, 18],
      [96, 54],
    ]) {
      Object.assign(runtime.camera, { width, height, midPoint: { x: 51, y: 62 } })
      fn(runtime.camera, 'centerOn').mockClear()
      resize()
      expect(fn(runtime.camera, 'centerOn')).toHaveBeenCalledExactlyOnceWith(51, 62)
    }
    expect(fn(runtime.camera, 'startFollow')).toHaveBeenCalledOnce()
    runtime.triggerShutdown()
    expect(fn(runtime.scale, 'off')).toHaveBeenCalledWith('resize', resize)
  })

  test('camera follows ground position without inheriting walking bob or reaction lift', () => {
    const theme = createTheme('default', '#101820')
    const scene = new LobbyScene(
      { world: createWorld(), theme, fallbackTheme: theme },
      createStubLoader(),
    )
    const runtime = attachFakePhaserRuntime(scene)
    scene.create()
    const entity = createEntity('me', 1, 1, { isSelf: true })
    entity.motion.moving = true
    scene.setEntities([entity])
    const target = fn(runtime.camera, 'startFollow').mock.calls[0][0] as { x: number; y: number }
    expect(target).toMatchObject({ x: 48, y: 64 })
    scene.time.now = (Math.PI / 2) * 130
    scene.update(scene.time.now, 16)
    expect(target).toMatchObject({ x: 48, y: 64 })
    scene.playReaction('me', 'water')
    scene.time.now += 100
    scene.update(scene.time.now, 16)
    expect(target).toMatchObject({ x: 48, y: 64 })
    entity.motion.px = 2
    entity.motion.py = 3
    scene.setEntities([entity])
    expect(target).toMatchObject({ x: 80, y: 128 })
    expect(fn(runtime.camera, 'startFollow')).toHaveBeenCalledOnce()
    scene.setEntities([])
    expect(fn(runtime.camera, 'stopFollow')).toHaveBeenCalledOnce()
    runtime.triggerShutdown()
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

  test('advances official frames during render updates and mirrors the left side', () => {
    const theme = createTheme('default', '#101820')
    theme.appearancePackages = { [officeAppearance.packageId]: officeAppearance }
    theme.avatars = { ...theme.avatars, default: { asset: 'hero' } }
    const scene = new LobbyScene(
      { world: createWorld(), theme, fallbackTheme: theme },
      createStubLoader(),
    )
    const runtime = attachFakePhaserRuntime(scene)
    for (const facing of ['down', 'up', 'right'])
      runtime.registerTexture(`theme:1:appearance-avatar-one-${facing}`)
    scene.create()

    const official = createEntity('official', 1, 1, {
      appearanceRef: { source: 'official', packageId: 'studio-avatar-one', versionId: 'v1' },
      motion: { px: 1, py: 1, facing: 'right', moving: true, frame: 0 },
    })
    scene.setEntities([official])
    const officialSprite = runtime.ofKind('sprite').at(-1)!
    expect(fn(officialSprite, 'setTexture')).toHaveBeenLastCalledWith(
      'theme:1:appearance-avatar-one-right',
      'appearance-studio-avatar-one-v1-0-0-32-48',
    )

    scene.time.now = 150
    scene.update(150, 16)
    expect(fn(officialSprite, 'setTexture')).toHaveBeenLastCalledWith(
      'theme:1:appearance-avatar-one-right',
      'appearance-studio-avatar-one-v1-32-0-32-48',
    )
    expect(fn(officialSprite, 'setOrigin')).toHaveBeenLastCalledWith(0.5, 46 / 48)

    scene.setEntities([{ ...official, motion: { ...official.motion, facing: 'left' } }])
    expect(fn(officialSprite, 'setFlipX')).toHaveBeenLastCalledWith(true)
    expect(fn(officialSprite, 'setTexture')).toHaveBeenLastCalledWith(
      'theme:1:appearance-avatar-one-right',
      'appearance-studio-avatar-one-v1-32-0-32-48',
    )

    scene.setEntities([
      {
        ...official,
        arena: { hp: 0, maxHp: 20 },
        motion: { ...official.motion, moving: false, facing: 'left' },
        arenaFrame: { phase: 'down', elapsedMs: 700, seconds: 3, reduced: false },
      },
    ])
    scene.update(700, 16)
    expect(fn(officialSprite, 'setAngle')).toHaveBeenLastCalledWith(86)
    expect(fn(officialSprite, 'setOrigin')).toHaveBeenLastCalledWith(0.5, 46 / 48)

    scene.setEntities([
      createEntity('legacy', 2, 1, { spec: { presetId: 'walker' } }),
      createEntity('missing', 3, 1, {
        appearanceRef: { source: 'official', packageId: 'studio-avatar-one', versionId: 'v2' },
      }),
    ])
    const [legacySprite, missingSprite] = runtime.ofKind('sprite').slice(-2)
    expect(fn(legacySprite, 'setTexture')).toHaveBeenCalledWith('theme:1:walker', 0)
    expect(fn(missingSprite, 'setVisible')).toHaveBeenLastCalledWith(false)
  })

  test.each([
    { facing: 'right', moving: false },
    { facing: 'left', moving: false },
    { facing: 'right', moving: true },
    { facing: 'left', moving: true },
  ] as const)(
    'keeps the foot anchor stable during entity sync ($facing, moving=$moving)',
    ({ facing, moving }) => {
      const theme = createTheme('default', '#101820')
      theme.appearancePackages = { [officeAppearance.packageId]: officeAppearance }
      const scene = new LobbyScene(
        { world: createWorld(), theme, fallbackTheme: theme },
        createStubLoader(),
      )
      const runtime = attachFakePhaserRuntime(scene)
      for (const facing of ['down', 'up', 'right'])
        runtime.registerTexture(`theme:1:appearance-avatar-one-${facing}`)
      scene.create()
      const entity = createEntity('player', 1, 1, {
        appearanceRef: { source: 'official', packageId: 'studio-avatar-one', versionId: 'v1' },
        motion: { px: 1, py: 1, facing, moving, frame: 0 },
      })
      scene.setEntities([entity])
      const sprite = runtime.ofKind('sprite').at(-1)!
      for (const time of [16, 64, 140, 156, 280, 296]) {
        scene.time.now = time
        scene.setEntities([entity])
        expect(fn(sprite, 'setOrigin')).toHaveBeenLastCalledWith(0.5, 46 / 48)
        scene.update(time, 16)
        expect(fn(sprite, 'setOrigin')).toHaveBeenLastCalledWith(0.5, 46 / 48)
      }
      scene.setEntities([
        createEntity('player', 1, 1, {
          spec: { presetId: 'walker' },
          motion: { px: 1, py: 1, facing, moving: true, frame: 0 },
        }),
      ])
      expect(fn(sprite, 'setOrigin')).toHaveBeenLastCalledWith(0.5, 1)
      scene.setEntities([entity])
      expect(fn(sprite, 'setOrigin')).toHaveBeenLastCalledWith(0.5, 46 / 48)
      runtime.triggerShutdown()
    },
  )

  const sizedScene = () => {
    const theme = createTheme('default', '#101820')
    theme.appearancePackages = { [officeAppearance.packageId]: { ...officeAppearance } }
    const scene = new LobbyScene(
      { world: createWorld(), theme, fallbackTheme: theme },
      createStubLoader(),
    )
    const runtime = attachFakePhaserRuntime(scene)
    for (const facing of ['down', 'up', 'right'])
      runtime.registerTexture(`theme:1:appearance-avatar-one-${facing}`)
    scene.create()
    return { scene, runtime }
  }
  const official = { source: 'official', packageId: 'studio-avatar-one', versionId: 'v1' } as const

  test('resizes a character as soon as its saved height changes and stops at three tiles', () => {
    const { scene, runtime } = sizedScene()
    const entity = createEntity('player', 1, 1, { appearanceRef: official })
    scene.setEntities([entity])
    const sprite = runtime.ofKind('sprite').at(-1)!
    const displayed = () => fn(sprite, 'setDisplaySize').mock.lastCall!
    expect(displayed()[1]).toBeCloseTo(48)
    for (const [heightTiles, height] of [
      [2, 64],
      [0.5, 16],
      [3, 96],
      [9, 96],
    ]) {
      scene.setEntities([{ ...entity, heightTiles }])
      expect(displayed()[1]).toBeCloseTo(height)
    }
  })

  test('uses the size from Creator only while no Profile size is saved', async () => {
    const theme = createTheme('default', '#101820')
    const loader = createStubLoader()
    const ref = {
      source: 'personal' as const,
      ownerUid: 'owner',
      packageId: 'hand-sized',
      versionId: 'v1',
    }
    const manifest: AppearanceManifest = { ...officeAppearance, ...ref, displayHeightTiles: 2 }
    const reader = {
      manifest: vi.fn(async () => manifest),
      payload: vi.fn(async () => new Blob(['validated image'], { type: 'image/png' })),
      useExtraFrames: () => false,
    }
    const scene = new LobbyScene(
      { world: createWorld(), theme, fallbackTheme: theme, getPersonalAppearance: () => reader },
      loader,
    )
    const runtime = attachFakePhaserRuntime(scene)
    loader.loadManifestNow = vi.fn(async (...args: unknown[]) => {
      const assets = (args[1] as { assets: Record<string, unknown> }).assets
      runtime.registerTexture(`theme:1:${Object.keys(assets)[0]}`)
    })
    scene.create()
    const entity = createEntity('hand-sized', 1, 1, { appearanceRef: ref, isSelf: true })
    scene.setEntities([entity])
    const sprite = runtime.ofKind('sprite').at(-1)!
    await vi.waitFor(() => expect(fn(sprite, 'setVisible')).toHaveBeenLastCalledWith(true))
    const displayed = () => fn(sprite, 'setDisplaySize').mock.lastCall![1]
    expect(displayed()).toBeCloseTo(64)
    scene.setEntities([{ ...entity, heightTiles: 0.5 }])
    expect(displayed()).toBeCloseTo(16)
    scene.setEntities([entity])
    expect(displayed()).toBeCloseTo(64)
    runtime.triggerShutdown()
  })

  test('resizes older avatars and keeps their size when no height is saved', () => {
    const { scene, runtime } = sizedScene()
    const entity = createEntity('legacy', 1, 1, {
      spec: { presetId: 'walker' },
      motion: { px: 1, py: 1, facing: 'down', moving: true, frame: 0 },
    })
    scene.setEntities([entity])
    const sprite = runtime.ofKind('sprite').at(-1)!
    expect(sprite.scaleX).toBeCloseTo(1)
    scene.setEntities([{ ...entity, heightTiles: 2 }])
    expect(sprite.scaleX).toBeCloseTo(2 / 1.5)
    scene.setEntities([{ ...entity, heightTiles: 2 }])
    expect(sprite.scaleX).toBeCloseTo(2 / 1.5)
  })

  test('ignores transparent edges and keeps the feet and the head label on the visible body', () => {
    const alpha = (width: number, height: number) => {
      const data = new Uint8ClampedArray(width * height * 4)
      for (let y = height / 4; y < (height * 3) / 4; y += 1)
        for (let x = 0; x < width; x += 1) data[(y * width + x) * 4 + 3] = 255
      return { data }
    }
    vi.stubGlobal('document', {
      visibilityState: 'visible',
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      createElement: () => ({
        getContext: () => ({
          drawImage: vi.fn(),
          getImageData: (_x: number, _y: number, width: number, height: number) =>
            alpha(width, height),
        }),
      }),
    })
    const { scene, runtime } = sizedScene()
    scene.setEntities([createEntity('padded', 1, 1, { appearanceRef: official })])
    const sprite = runtime.ofKind('sprite').at(-1)!
    expect(fn(sprite, 'setDisplaySize').mock.lastCall![1]).toBeCloseTo(96)
    expect(fn(sprite, 'setOrigin')).toHaveBeenLastCalledWith(0.5, 36 / 48)
    const layers = scene as unknown as {
      layers: { entities: { headOf(id: string): { x: number; y: number } | null } }
    }
    expect(sprite.y - layers.layers.entities.headOf('padded')!.y).toBeCloseTo(48)
    expect(layers.layers.entities.headOf('absent')).toBeNull()
  })

  test('keeps a hidden older official version available to existing players', () => {
    const theme = createTheme('default', '#101820')
    theme.appearancePackages = {
      old: { ...officeAppearance, galleryVisible: false },
      current: { ...officeAppearance, versionId: 'v2' },
    }
    theme.avatars = { ...theme.avatars, default: { asset: 'hero' } }
    const scene = new LobbyScene(
      { world: createWorld(), theme, fallbackTheme: theme },
      createStubLoader(),
    )
    const runtime = attachFakePhaserRuntime(scene)
    for (const facing of ['down', 'up', 'right'])
      runtime.registerTexture(`theme:1:appearance-avatar-one-${facing}`)
    scene.create()
    scene.setEntities([
      createEntity('old-version', 1, 1, {
        appearanceRef: { source: 'official', packageId: 'studio-avatar-one', versionId: 'v1' },
        motion: { px: 1, py: 1, facing: 'right', moving: false, frame: 0 },
      }),
      createEntity('new-version', 2, 1, {
        appearanceRef: { source: 'official', packageId: 'studio-avatar-one', versionId: 'v2' },
        motion: { px: 2, py: 1, facing: 'right', moving: false, frame: 0 },
      }),
    ])
    const [oldSprite, newSprite] = runtime.ofKind('sprite').slice(-2)
    expect(fn(oldSprite, 'setTexture')).toHaveBeenLastCalledWith(
      'theme:1:appearance-avatar-one-right',
      'appearance-studio-avatar-one-v1-32-0-32-48',
    )
    expect(fn(newSprite, 'setTexture')).toHaveBeenLastCalledWith(
      'theme:1:appearance-avatar-one-right',
      'appearance-studio-avatar-one-v2-32-0-32-48',
    )
  })

  test('shows no character until the entire animation set loads, then reuses every cached view', async () => {
    const theme = createTheme('default', '#101820')
    theme.appearancePackages = { [officeAppearance.packageId]: officeAppearance }
    theme.appearanceAssets = officeAppearanceAssets
    theme.avatars = { ...theme.avatars, default: { asset: 'hero' } }
    const loader = createStubLoader()
    const scene = new LobbyScene({ world: createWorld(), theme, fallbackTheme: theme }, loader)
    const runtime = attachFakePhaserRuntime(scene)
    const loaded: string[] = []
    const releases = new Map<string, () => void>()
    loader.loadManifestNow = vi.fn(async (...args: unknown[]) => {
      const manifest = args[1] as { assets: Record<string, unknown> }
      const options = args[2] as { namespace: string }
      const key = Object.keys(manifest.assets)[0]
      loaded.push(key)
      await new Promise<void>((resolve) => releases.set(key, resolve))
      runtime.registerTexture(`${options.namespace}:${key}`)
    })
    scene.create()
    const official = createEntity('official', 1, 1, {
      appearanceRef: { source: 'official', packageId: 'studio-avatar-one', versionId: 'v1' },
    })
    scene.setEntities([official])
    const sprite = runtime.ofKind('sprite').at(-1)!
    expect(fn(sprite, 'setVisible')).toHaveBeenLastCalledWith(false)
    expect(loaded).toEqual([
      'appearance-avatar-one-down',
      'appearance-avatar-one-up',
      'appearance-avatar-one-right',
    ])
    releases.get('appearance-avatar-one-down')!()
    releases.get('appearance-avatar-one-up')!()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(fn(sprite, 'setVisible')).toHaveBeenLastCalledWith(false)
    expect(fn(sprite, 'setTexture')).not.toHaveBeenCalled()
    releases.get('appearance-avatar-one-right')!()
    await vi.waitFor(() =>
      expect(fn(sprite, 'setTexture')).toHaveBeenLastCalledWith(
        'theme:1:appearance-avatar-one-down',
        'appearance-studio-avatar-one-v1-32-0-32-48',
      ),
    )
    expect(fn(sprite, 'setVisible')).toHaveBeenLastCalledWith(true)

    scene.setEntities([{ ...official, motion: { ...official.motion, facing: 'left' } }])
    expect(fn(sprite, 'setFlipX')).toHaveBeenLastCalledWith(true)
    scene.setEntities([{ ...official, motion: { ...official.motion, facing: 'right' } }])
    scene.setEntities([{ ...official, motion: { ...official.motion, facing: 'up' } }])
    expect(fn(sprite, 'setTexture')).toHaveBeenLastCalledWith(
      'theme:1:appearance-avatar-one-up',
      'appearance-studio-avatar-one-v1-32-0-32-48',
    )
    for (let frame = 0; frame < 20; frame += 1) {
      scene.setEntities([official])
      scene.update(frame * 16, 16)
    }
    expect(loaded).toHaveLength(3)
    expect(fn(sprite, 'setVisible')).toHaveBeenLastCalledWith(true)
    expect(fn(sprite, 'setTexture')).not.toHaveBeenCalledWith('theme:1:hero', undefined)
    scene.setEntities([
      {
        ...official,
        appearanceRef: {
          source: 'official',
          packageId: 'studio-avatar-one',
          versionId: 'pending-version',
        },
      },
    ])
    expect(fn(sprite, 'setVisible')).toHaveBeenLastCalledWith(false)
    scene.setEntities([official])
    expect(fn(sprite, 'setVisible')).toHaveBeenLastCalledWith(true)
    expect(loaded).toHaveLength(3)
  })

  test('keeps the entire character hidden after a failed load without retrying every update', async () => {
    const theme = createTheme('default', '#101820')
    theme.appearancePackages = { [officeAppearance.packageId]: officeAppearance }
    theme.appearanceAssets = officeAppearanceAssets
    theme.avatars = { ...theme.avatars, default: { asset: 'hero' } }
    const loader = createStubLoader()
    loader.loadManifestNow = vi.fn(async () => {
      throw new Error('image unavailable')
    })
    const scene = new LobbyScene({ world: createWorld(), theme, fallbackTheme: theme }, loader)
    const runtime = attachFakePhaserRuntime(scene)
    scene.create()
    const official = createEntity('official', 1, 1, {
      appearanceRef: { source: 'official', packageId: 'studio-avatar-one', versionId: 'v1' },
    })
    scene.setEntities([official])
    await new Promise((resolve) => setTimeout(resolve, 0))
    scene.setEntities([official])
    scene.update(16, 16)
    expect(loader.loadManifestNow).toHaveBeenCalledTimes(3)
    expect(fn(runtime.ofKind('sprite').at(-1)!, 'setVisible')).toHaveBeenLastCalledWith(false)
    expect(fn(runtime.ofKind('sprite').at(-1)!, 'setTexture')).not.toHaveBeenCalled()
  })

  test('discards a direction that finishes loading after scene shutdown', async () => {
    const theme = createTheme('default', '#101820')
    theme.appearancePackages = { [officeAppearance.packageId]: officeAppearance }
    theme.appearanceAssets = officeAppearanceAssets
    theme.avatars = { ...theme.avatars, default: { asset: 'hero' } }
    const loader = createStubLoader()
    const scene = new LobbyScene({ world: createWorld(), theme, fallbackTheme: theme }, loader)
    const runtime = attachFakePhaserRuntime(scene)
    let releaseLoad!: () => void
    const blocked = new Promise<void>((resolve) => {
      releaseLoad = resolve
    })
    loader.loadManifestNow = vi.fn(async (...args: unknown[]) => {
      await blocked
      const manifest = args[1] as { assets: Record<string, unknown> }
      runtime.registerTexture(`theme:1:${Object.keys(manifest.assets)[0]}`)
    })
    scene.create()
    scene.setEntities([
      createEntity('official', 1, 1, {
        appearanceRef: { source: 'official', packageId: 'studio-avatar-one', versionId: 'v1' },
      }),
    ])
    const sprite = runtime.ofKind('sprite').at(-1)!
    runtime.triggerShutdown()
    releaseLoad()
    await vi.waitFor(() =>
      expect(scene.textures.remove).toHaveBeenCalledWith('theme:1:appearance-avatar-one-down'),
    )
    expect(sprite.destroyed).toBe(true)
    for (const facing of ['down', 'up', 'right'])
      expect(scene.textures.remove).toHaveBeenCalledWith(`theme:1:appearance-avatar-one-${facing}`)
  })

  test('recovers a transient personal payload failure without retrying every frame', async () => {
    const theme = createTheme('default', '#101820')
    const loader = createStubLoader()
    const ref = {
      source: 'personal' as const,
      ownerUid: 'owner',
      packageId: 'recovering',
      versionId: 'v1',
    }
    const manifest: AppearanceManifest = { ...officeAppearance, ...ref }
    let ready = false
    const payload = vi.fn(async () => {
      if (!ready) throw new Error('network unavailable')
      return new Blob(['validated image'], { type: 'image/png' })
    })
    const reader = { manifest: vi.fn(async () => manifest), payload, useExtraFrames: () => false }
    const scene = new LobbyScene(
      { world: createWorld(), theme, fallbackTheme: theme, getPersonalAppearance: () => reader },
      loader,
    )
    const runtime = attachFakePhaserRuntime(scene)
    loader.loadManifestNow = vi.fn(async (...args: unknown[]) => {
      const assets = (args[1] as { assets: Record<string, unknown> }).assets
      runtime.registerTexture(`theme:1:${Object.keys(assets)[0]}`)
    })
    scene.create()
    const entity = createEntity('recovering', 1, 1, { appearanceRef: ref, isSelf: true })
    scene.setEntities([entity])
    const count = manifest.payloads.filter((item) => item.layer !== 'thumbnail').length
    await vi.waitFor(() => expect(payload).toHaveBeenCalledTimes(count))
    for (let frame = 0; frame < 100; frame += 1) scene.setEntities([entity])
    expect(payload).toHaveBeenCalledTimes(count)
    ready = true
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1_100)
    scene.setEntities([entity])
    await vi.waitFor(() => expect(payload).toHaveBeenCalledTimes(count * 2))
    await vi.waitFor(() =>
      expect(fn(runtime.ofKind('sprite').at(-1)!, 'setVisible')).toHaveBeenLastCalledWith(true),
    )
    clock.mockRestore()
    runtime.triggerShutdown()
  })

  test('does not retry a verified invalid personal payload', async () => {
    const theme = createTheme('default', '#101820')
    const ref = {
      source: 'personal' as const,
      ownerUid: 'owner',
      packageId: 'invalid',
      versionId: 'v1',
    }
    const manifest: AppearanceManifest = { ...officeAppearance, ...ref }
    const payload = vi.fn(async () => null)
    const reader = { manifest: vi.fn(async () => manifest), payload, useExtraFrames: () => false }
    const scene = new LobbyScene(
      { world: createWorld(), theme, fallbackTheme: theme, getPersonalAppearance: () => reader },
      createStubLoader(),
    )
    const runtime = attachFakePhaserRuntime(scene)
    scene.create()
    const entity = createEntity('invalid', 1, 1, { appearanceRef: ref, isSelf: true })
    scene.setEntities([entity])
    const count = manifest.payloads.filter((item) => item.layer !== 'thumbnail').length
    await vi.waitFor(() => expect(payload).toHaveBeenCalledTimes(count))
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 30_000)
    for (let frame = 0; frame < 100; frame += 1) scene.setEntities([entity])
    expect(payload).toHaveBeenCalledTimes(count)
    expect(fn(runtime.ofKind('sprite').at(-1)!, 'setVisible')).toHaveBeenLastCalledWith(false)
    clock.mockRestore()
    runtime.triggerShutdown()
  })

  test('waits for every personal payload to decode and ignores an old version finishing late', async () => {
    const theme = createTheme('default', '#101820')
    const loader = createStubLoader()
    const ref = {
      source: 'personal' as const,
      ownerUid: 'owner',
      packageId: 'my-avatar',
      versionId: 'v1',
    }
    const manifest: AppearanceManifest = { ...officeAppearance, ...ref }
    manifest.payloads = [
      ...manifest.payloads,
      { ...manifest.payloads[0], id: 'optional-extra', layer: 'extra' },
    ]
    const payload = vi.fn(async () => new Blob(['validated image'], { type: 'image/png' }))
    const reader = { manifest: vi.fn(async () => manifest), payload, useExtraFrames: () => false }
    const scene = new LobbyScene(
      { world: createWorld(), theme, fallbackTheme: theme, getPersonalAppearance: () => reader },
      loader,
    )
    const runtime = attachFakePhaserRuntime(scene)
    const releases = new Map<string, () => void>()
    loader.loadManifestNow = vi.fn(async (...args: unknown[]) => {
      const assets = (args[1] as { assets: Record<string, unknown> }).assets
      const key = Object.keys(assets)[0]
      await new Promise<void>((resolve) => releases.set(key, resolve))
      runtime.registerTexture(`theme:1:${key}`)
    })
    scene.create()
    const entity = createEntity('personal', 1, 1, {
      appearanceRef: ref,
      isSelf: true,
      bubble: 'Hello',
    })
    scene.setEntities([entity])
    const sprite = runtime.ofKind('sprite').at(-1)!
    expect(fn(sprite, 'setVisible')).toHaveBeenLastCalledWith(false)
    await vi.waitFor(() => expect(payload).toHaveBeenCalledTimes(4))
    await vi.waitFor(() => expect(releases.size).toBeGreaterThan(0))
    const base = manifest.payloads.filter((item) => item.layer !== 'thumbnail')
    for (const item of base.slice(0, -1)) {
      const key = personalAssetKey(ref, item.id)
      await vi.waitFor(() => expect(releases.has(key)).toBe(true))
      releases.get(key)!()
    }
    const lastKey = personalAssetKey(ref, base.at(-1)!.id)
    await vi.waitFor(() => expect(releases.has(lastKey)).toBe(true))
    for (let frame = 0; frame < 10; frame += 1) scene.setEntities([entity])
    expect(fn(sprite, 'setVisible')).toHaveBeenLastCalledWith(false)
    expect(fn(sprite, 'setTexture')).not.toHaveBeenCalled()
    for (const chrome of runtime.ofKind('container'))
      expect(fn(chrome, 'setVisible')).toHaveBeenLastCalledWith(false)
    const nextRef = { ...ref, versionId: 'v2' }
    reader.manifest.mockResolvedValue({ ...manifest, versionId: 'v2' })
    const next = { ...entity, appearanceRef: nextRef }
    scene.setEntities([next])
    releases.get(lastKey)!()
    await vi.waitFor(() => expect(payload).toHaveBeenCalledTimes(8))
    expect(fn(sprite, 'setVisible')).toHaveBeenLastCalledWith(false)
    expect(fn(sprite, 'setTexture')).not.toHaveBeenCalled()
    for (const item of base) {
      const key = personalAssetKey(nextRef, item.id)
      await vi.waitFor(() => expect(releases.has(key)).toBe(true))
      releases.get(key)!()
    }
    await vi.waitFor(() => expect(fn(sprite, 'setVisible')).toHaveBeenLastCalledWith(true))
    expect(fn(sprite, 'setTexture')).toHaveBeenLastCalledWith(
      `theme:1:${personalAssetKey(nextRef, 'avatar-down')}`,
      expect.stringContaining('v2'),
    )
    for (const facing of ['down', 'up', 'right', 'left'] as const) {
      scene.setEntities([{ ...next, motion: { ...next.motion, facing, moving: true } }])
      scene.update(160, 16)
    }
    expect(payload).toHaveBeenCalledTimes(8)
    expect(loader.loadManifestNow).toHaveBeenCalledTimes(8)
    runtime.triggerShutdown()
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

  test('keeps the chosen preset avatar when appearanceRef uses default and suppresses legacy custom URLs', () => {
    const baseTheme = createTheme('default', '#101820')
    const theme = {
      ...baseTheme,
      manifest: {
        ...baseTheme.manifest,
        assets: {
          ...baseTheme.manifest.assets,
          'avatar-2': { kind: 'image' as const, url: '/avatar-2.png' },
        },
      },
      avatars: {
        ...baseTheme.avatars,
        'avatar-2': { asset: 'avatar-2' },
      },
    }
    const loader = createStubLoader()
    const avatar = new AvatarService(loader)
    const loadCustom = vi.spyOn(avatar, 'loadCustomImage')
    const scene = new LobbyScene(
      { world: createWorld(), theme, fallbackTheme: theme },
      loader,
      undefined,
      avatar,
    )
    const runtime = attachFakePhaserRuntime(scene)
    runtime.registerTexture('theme:1:avatar-2')
    scene.create()
    scene.setEntities([
      createEntity('alice', 1, 1, {
        spec: { presetId: 'avatar-2', customImageUrl: '/legacy.png' },
        appearanceRef: { source: 'default' },
      }),
    ])
    expect(loadCustom).not.toHaveBeenCalled()
    expect(
      runtime
        .ofKind('sprite')
        .some((sprite) =>
          fn(sprite, 'setTexture').mock.calls.some((call) => call[0] === 'theme:1:avatar-2'),
        ),
    ).toBe(true)
  })
})
