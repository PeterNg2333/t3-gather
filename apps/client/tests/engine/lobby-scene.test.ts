import { describe, expect, test, vi } from 'vitest'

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
  const textures = new Map<string, { get: () => { width: number; height: number } }>()
  const sprites: Array<{
    depth: number
    destroyed: boolean
    setTexture: ReturnType<typeof vi.fn>
    play: ReturnType<typeof vi.fn>
  }> = []
  const texts: Array<{ setStyle: ReturnType<typeof vi.fn> }> = []
  const shutdownHandlers = new Set<() => void>()

  const renderTexture = {
    setOrigin: vi.fn().mockReturnThis(),
    setDepth: vi.fn().mockReturnThis(),
    clear: vi.fn(),
    stamp: vi.fn(),
    render: vi.fn(),
    destroy: vi.fn(),
  }
  const camera = {
    setBounds: vi.fn(),
    setRoundPixels: vi.fn(),
    setBackgroundColor: vi.fn(),
    startFollow: vi.fn(),
    stopFollow: vi.fn(),
  }

  Object.assign(scene, {
    cameras: { main: camera },
    textures: {
      exists: vi.fn((key: string) => textures.has(key)),
      get: vi.fn((key: string) => textures.get(key) ?? { get: () => ({ width: 32, height: 32 }) }),
      addFlatColor: vi.fn((key: string) => {
        textures.set(key, { get: () => ({ width: 32, height: 32 }) })
      }),
    },
    add: {
      renderTexture: vi.fn(() => renderTexture),
      sprite: vi.fn(() => {
        const sprite = {
          depth: 0,
          destroyed: false,
          setPosition: vi.fn().mockReturnThis(),
          setDepth: vi.fn((nextDepth: number) => {
            sprite.depth = nextDepth
            return sprite
          }),
          setDisplaySize: vi.fn().mockReturnThis(),
          setTexture: vi.fn().mockReturnThis(),
          setFlipX: vi.fn().mockReturnThis(),
          setTint: vi.fn().mockReturnThis(),
          clearTint: vi.fn().mockReturnThis(),
          play: vi.fn().mockReturnThis(),
          anims: { stop: vi.fn() },
          destroy: vi.fn(() => {
            sprite.destroyed = true
          }),
        }
        sprites.push(sprite)
        return sprite
      }),
      image: vi.fn(() => ({
        setTexture: vi.fn().mockReturnThis(),
        setPosition: vi.fn().mockReturnThis(),
        setDisplaySize: vi.fn().mockReturnThis(),
        setDepth: vi.fn().mockReturnThis(),
        destroy: vi.fn(),
      })),
      text: vi.fn(() => {
        const textObj = {
          setOrigin: vi.fn().mockReturnThis(),
          setText: vi.fn().mockReturnThis(),
          setPosition: vi.fn().mockReturnThis(),
          setDepth: vi.fn().mockReturnThis(),
          setStyle: vi.fn().mockReturnThis(),
          destroy: vi.fn(),
        }
        texts.push(textObj)
        return textObj
      }),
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
    renderTexture,
    camera,
    sprites,
    texts,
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

describe('LobbyScene', () => {
  test('renders tile layer into RenderTexture, spawns portals, and clamps frame delta', () => {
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
    expect(assetLoader.createAnimations).toHaveBeenCalledWith(scene, defaultTheme.manifest, {
      namespace: 'theme:1',
    })
    expect(runtime.camera.setBounds).toHaveBeenCalledWith(0, 0, 128, 96)
    expect(runtime.camera.setRoundPixels).toHaveBeenCalledWith(true)
    expect(runtime.camera.setBackgroundColor).toHaveBeenCalledWith('#101820')
    expect(runtime.renderTexture.stamp).toHaveBeenCalledTimes(12)
    expect(runtime.renderTexture.render).toHaveBeenCalledOnce()
    expect(runtime.sprites[0].play).toHaveBeenCalledWith('theme:1:portal-spin')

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

    const selfEntity: LobbyEntity = {
      id: 'me',
      spec: { presetId: 'default', tint: '#3b82f6' },
      motion: { px: 1, py: 1, facing: 'right', moving: false, frame: 0 },
      label: 'Alice',
      isSelf: true,
    }
    const peerEntity: LobbyEntity = {
      id: 'peer',
      spec: { presetId: 'default' },
      motion: { px: 2, py: 2, facing: 'left', moving: true, frame: 1 },
      label: 'Bob',
    }

    scene.setEntities([selfEntity, peerEntity])
    expect(runtime.camera.startFollow).toHaveBeenCalledOnce()
    expect(runtime.texts).toHaveLength(2)

    const selfSprite = runtime.sprites[1]
    const peerSprite = runtime.sprites[2]
    expect(peerSprite.depth).toBeGreaterThan(selfSprite.depth)
    expect(selfSprite.setTexture).toHaveBeenCalledWith('theme:1:hero', undefined)

    await scene.setTheme(nightTheme)
    expect(assetLoader.unloadNamespace).toHaveBeenCalledWith(scene, 'theme:1')
    expect(runtime.camera.setBackgroundColor).toHaveBeenCalledWith('#05080f')
    expect(selfSprite.setTexture).toHaveBeenCalledWith('theme:2:hero', undefined)
    expect(runtime.texts[0].setStyle).toHaveBeenCalled()

    scene.setEntities([peerEntity])
    expect(selfSprite.destroyed).toBe(true)
    expect(runtime.camera.stopFollow).toHaveBeenCalledOnce()

    runtime.triggerShutdown()
    expect(peerSprite.destroyed).toBe(true)
    expect(runtime.renderTexture.destroy).toHaveBeenCalledOnce()
    expect(assetLoader.unloadNamespace).toHaveBeenCalledWith(scene, 'theme:2')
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
