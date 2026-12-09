import type Phaser from 'phaser'
import { describe, expect, test, vi } from 'vitest'
import { AssetLoader } from '@/engine/asset-loader.ts'
import { PHASER_CONSTANTS } from '@/engine/constants.ts'
import type { AssetManifest } from '@/shared/assets/manifest.dto.ts'

interface FakeTexture {
  key: string
  setFilter: ReturnType<typeof vi.fn>
}

interface FakeLoaderCall {
  kind: 'svg' | 'image' | 'spritesheet' | 'atlas'
  key: string
  args: unknown[]
}

const createFakeScene = () => {
  const loaderCalls: FakeLoaderCall[] = []
  const textures = new Map<string, FakeTexture>()
  const animations = new Map<string, unknown>()
  const listeners = new Map<string, Set<(...args: unknown[]) => void>>()
  let failedKeys = new Set<string>()

  const addListener = (eventName: string, handler: (...args: unknown[]) => void) => {
    let set = listeners.get(eventName)
    if (!set) {
      set = new Set()
      listeners.set(eventName, set)
    }
    set.add(handler)
  }

  const removeListener = (eventName: string, handler: (...args: unknown[]) => void) => {
    listeners.get(eventName)?.delete(handler)
  }

  const emitLoaderEvent = (eventName: string, ...args: unknown[]) => {
    const handlers = Array.from(listeners.get(eventName) ?? [])
    for (const handler of handlers) {
      handler(...args)
    }
  }

  const finishLoad = () => {
    for (const call of loaderCalls) {
      if (failedKeys.has(call.key)) {
        emitLoaderEvent('loaderror', { key: call.key, url: call.args[0] })
        continue
      }
      textures.set(call.key, { key: call.key, setFilter: vi.fn() })
    }
    emitLoaderEvent('complete')
  }

  const load = {
    svg: vi.fn((key: string, url: string, config: unknown) => {
      loaderCalls.push({ kind: 'svg', key, args: [url, config] })
    }),
    image: vi.fn((key: string, url: string) => {
      loaderCalls.push({ kind: 'image', key, args: [url] })
    }),
    spritesheet: vi.fn((key: string, url: string, config: unknown) => {
      loaderCalls.push({ kind: 'spritesheet', key, args: [url, config] })
    }),
    atlas: vi.fn((key: string, url: string, dataUrl: string) => {
      loaderCalls.push({ kind: 'atlas', key, args: [url, dataUrl] })
    }),
    on: vi.fn((eventName: string, handler: (...args: unknown[]) => void) => {
      addListener(eventName, handler)
    }),
    once: vi.fn((eventName: string, handler: (...args: unknown[]) => void) => {
      const wrapped = (...args: unknown[]) => {
        removeListener(eventName, wrapped)
        handler(...args)
      }
      addListener(eventName, wrapped)
    }),
    off: vi.fn((eventName: string, handler: (...args: unknown[]) => void) => {
      removeListener(eventName, handler)
    }),
    start: vi.fn(finishLoad),
  }

  const textureManager = {
    exists: vi.fn((key: string) => textures.has(key)),
    get: vi.fn((key: string) => {
      const texture = textures.get(key)
      if (!texture) {
        throw new Error(`Missing fake texture "${key}"`)
      }
      return texture
    }),
    getTextureKeys: vi.fn(() => Array.from(textures.keys())),
    remove: vi.fn((key: string) => {
      textures.delete(key)
    }),
  }

  const animManager = {
    exists: vi.fn((key: string) => animations.has(key)),
    create: vi.fn((config: { key: string }) => {
      animations.set(config.key, config)
      return config
    }),
    generateFrameNumbers: vi.fn((key: string, config: { start: number; end: number }) => {
      const frames: { key: string; frame: number }[] = []
      for (let frame = config.start; frame <= config.end; frame += 1) {
        frames.push({ key, frame })
      }
      return frames
    }),
    toJSON: vi.fn(() => ({
      anims: Array.from(animations.keys()).map((key) => ({ key })),
    })),
    remove: vi.fn((key: string) => {
      animations.delete(key)
    }),
  }

  const scene = {
    load,
    textures: textureManager,
    anims: animManager,
  } as unknown as Phaser.Scene

  const setFailedKeys = (keys: readonly string[]) => {
    failedKeys = new Set(keys)
  }

  return {
    scene,
    load,
    textures,
    animations,
    loaderCalls,
    finishLoad,
    setFailedKeys,
  }
}

const fullManifest: AssetManifest = {
  assets: {
    floor: { kind: 'svg', url: '/floor.svg', width: 32, height: 32 },
    hero: { kind: 'image', url: '/hero.webp', filter: 'pixel' },
    portal: {
      kind: 'spritesheet',
      url: '/portal.png',
      frameWidth: 32,
      frameHeight: 32,
      frameCount: 4,
      filter: 'pixel',
    },
    ui: { kind: 'atlas', url: '/ui.png', dataUrl: '/ui.json' },
  },
  animations: {
    'portal-spin': { frames: { asset: 'portal', start: 0, end: 3 }, frameRate: 6 },
    'ui-blink': {
      frames: [
        { asset: 'ui', frame: 'on' },
        { asset: 'ui', frame: 'off' },
      ],
      frameRate: 2,
      repeat: 0,
      yoyo: true,
    },
  },
}

describe('AssetLoader', () => {
  const loader = new AssetLoader()

  test('queues all asset kinds with scaled SVG dimensions, capped resolution, and pixel filters', async () => {
    const fake = createFakeScene()

    await loader.loadManifestNow(fake.scene, fullManifest, {
      namespace: 'theme:default',
      resolution: 5,
    })

    expect(fake.load.svg).toHaveBeenCalledWith('theme:default:floor', '/floor.svg', {
      width: 96,
      height: 96,
    })
    expect(fake.load.image).toHaveBeenCalledWith('theme:default:hero', '/hero.webp')
    expect(fake.load.spritesheet).toHaveBeenCalledWith('theme:default:portal', '/portal.png', {
      frameWidth: 32,
      frameHeight: 32,
      endFrame: 3,
    })
    expect(fake.load.atlas).toHaveBeenCalledWith('theme:default:ui', '/ui.png', '/ui.json')

    expect(fake.textures.get('theme:default:hero')?.setFilter).toHaveBeenCalledWith(
      PHASER_CONSTANTS.filterNearest,
    )
    expect(fake.textures.get('theme:default:portal')?.setFilter).toHaveBeenCalledWith(
      PHASER_CONSTANTS.filterNearest,
    )
    expect(fake.textures.get('theme:default:floor')?.setFilter).not.toHaveBeenCalled()
    expect(fake.textures.get('theme:default:ui')?.setFilter).not.toHaveBeenCalled()
  })

  test('rejects loadManifestNow with failed keys and URLs when downloads fail', async () => {
    const fake = createFakeScene()
    fake.setFailedKeys(['theme:night:floor', 'theme:night:portal'])

    await expect(
      loader.loadManifestNow(fake.scene, fullManifest, { namespace: 'theme:night', resolution: 2 }),
    ).rejects.toThrow(
      'AssetLoader: failed to load asset(s): theme:night:floor (/floor.svg), theme:night:portal (/portal.png)',
    )
  })

  test('skips already loaded textures and resolves immediately when nothing needs loading', async () => {
    const fake = createFakeScene()

    await loader.loadManifestNow(fake.scene, fullManifest, { namespace: 'theme:default' })
    fake.load.start.mockClear()

    await loader.loadManifestNow(fake.scene, fullManifest, { namespace: 'theme:default' })
    expect(fake.load.start).not.toHaveBeenCalled()
  })

  test('serializes simultaneous directional and theme loads on one Phaser scene', async () => {
    const fake = createFakeScene()
    fake.load.start.mockImplementationOnce(() => {})
    const direction = loader.loadManifestNow(
      fake.scene,
      { assets: { down: { kind: 'image', url: '/down.png' } } },
      { namespace: 'theme:1' },
    )
    const theme = loader.loadManifestNow(
      fake.scene,
      { assets: { floor: { kind: 'image', url: '/floor.png' } } },
      { namespace: 'theme:2' },
    )
    await vi.waitFor(() => expect(fake.load.start).toHaveBeenCalledTimes(1))
    expect(fake.loaderCalls.map(({ key }) => key)).toEqual(['theme:1:down'])
    fake.finishLoad()
    await Promise.all([direction, theme])
    expect(fake.load.start).toHaveBeenCalledTimes(2)
    expect(fake.loaderCalls.map(({ key }) => key)).toEqual(['theme:1:down', 'theme:2:floor'])
  })

  test('rejects invalid manifests and empty namespaces before calling Phaser', () => {
    const fake = createFakeScene()
    const invalidManifest = {
      assets: { broken: { kind: 'image', url: '' } },
    } as unknown as AssetManifest

    expect(() =>
      loader.queueManifest(fake.scene, invalidManifest, { namespace: 'theme:bad' }),
    ).toThrow(/invalid manifest/)
    expect(() => loader.queueManifest(fake.scene, fullManifest, { namespace: '   ' })).toThrow(
      /namespace must not be empty/,
    )
    expect(fake.load.image).not.toHaveBeenCalled()
  })

  test('creates both range and frame-list animations and skips duplicates', () => {
    const fake = createFakeScene()

    loader.createAnimations(fake.scene, fullManifest, { namespace: 'theme:default' })
    loader.createAnimations(fake.scene, fullManifest, { namespace: 'theme:default' })

    expect(fake.animations.size).toBe(2)
    expect(fake.animations.get('theme:default:portal-spin')).toEqual({
      key: 'theme:default:portal-spin',
      frames: [
        { key: 'theme:default:portal', frame: 0 },
        { key: 'theme:default:portal', frame: 1 },
        { key: 'theme:default:portal', frame: 2 },
        { key: 'theme:default:portal', frame: 3 },
      ],
      frameRate: 6,
      repeat: -1,
      yoyo: false,
    })
    expect(fake.animations.get('theme:default:ui-blink')).toEqual({
      key: 'theme:default:ui-blink',
      frames: [
        { key: 'theme:default:ui', frame: 'on' },
        { key: 'theme:default:ui', frame: 'off' },
      ],
      frameRate: 2,
      repeat: 0,
      yoyo: true,
    })
  })

  test('resolves still frames and animations under a namespace', () => {
    expect(loader.resolveRef({ asset: 'floor' }, 'theme:default')).toEqual({
      texture: 'theme:default:floor',
    })
    expect(loader.resolveRef({ asset: 'portal', frame: 2 }, 'theme:default')).toEqual({
      texture: 'theme:default:portal',
      frame: 2,
    })
    expect(loader.resolveRef({ animation: 'portal-spin' }, 'theme:default')).toEqual({
      animation: 'theme:default:portal-spin',
    })
  })

  test('unloads only textures and animations in the target namespace', async () => {
    const fake = createFakeScene()

    await loader.loadManifestNow(fake.scene, fullManifest, { namespace: 'theme:default' })
    loader.createAnimations(fake.scene, fullManifest, { namespace: 'theme:default' })

    await loader.loadManifestNow(fake.scene, fullManifest, { namespace: 'theme:night' })
    loader.createAnimations(fake.scene, fullManifest, { namespace: 'theme:night' })

    loader.unloadNamespace(fake.scene, 'theme:default')

    expect(Array.from(fake.textures.keys())).toEqual([
      'theme:night:floor',
      'theme:night:hero',
      'theme:night:portal',
      'theme:night:ui',
    ])
    expect(Array.from(fake.animations.keys())).toEqual([
      'theme:night:portal-spin',
      'theme:night:ui-blink',
    ])
  })

  test('normalizes URL-encoded SVG data URLs to base64 for Phaser XHRLoader', () => {
    const fake = createFakeScene()
    const rawSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"></svg>'
    const encodedUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(rawSvg)}`

    loader.queueManifest(
      fake.scene,
      { assets: { star: { kind: 'svg', url: encodedUrl, width: 16, height: 16 } } },
      { namespace: 'game:demo', resolution: 1 },
    )

    const queuedUrl = fake.load.svg.mock.calls[0]?.[1] as string
    expect(queuedUrl.startsWith('data:image/svg+xml;base64,')).toBe(true)
    expect(atob(queuedUrl.split(';base64,')[1])).toBe(rawSvg)
  })
})
