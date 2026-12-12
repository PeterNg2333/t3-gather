import type Phaser from 'phaser'
import { describe, expect, test, vi } from 'vitest'
import { AvatarService, normalizeAvatarSpec } from '@/engine/avatar.ts'
import { PHASER_CONSTANTS } from '@/engine/constants.ts'
import type { AvatarVisual } from '@/engine/types.ts'

const createFakeScene = (shouldFailLoad = false, autoComplete = true) => {
  const textures = new Map<string, { setFilter: ReturnType<typeof vi.fn> }>()
  const listeners = new Map<string, Set<(...args: unknown[]) => void>>()
  let queuedKey = ''
  const sceneListeners = new Map<string, Set<() => void>>()
  const events = {
    once: (eventName: string, handler: () => void) => {
      const handlers = sceneListeners.get(eventName) ?? new Set<() => void>()
      handlers.add(handler)
      sceneListeners.set(eventName, handlers)
    },
    off: (eventName: string, handler: () => void) => {
      const handlers = sceneListeners.get(eventName)
      handlers?.delete(handler)
      if (handlers?.size === 0) sceneListeners.delete(eventName)
    },
    emit: (eventName: string) => {
      const handlers = [...(sceneListeners.get(eventName) ?? [])]
      sceneListeners.delete(eventName)
      for (const handler of handlers) handler()
    },
    eventNames: () => [...sceneListeners.keys()],
  }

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

  const emit = (eventName: string, ...args: unknown[]) => {
    for (const handler of Array.from(listeners.get(eventName) ?? [])) {
      handler(...args)
    }
  }

  const complete = (): void => {
    if (shouldFailLoad) emit('loaderror', { key: queuedKey })
    else textures.set(queuedKey, { setFilter: vi.fn() })
    emit('complete')
  }
  const scene = {
    events,
    textures: {
      exists: vi.fn((key: string) => textures.has(key)),
      remove: vi.fn((key: string) => textures.delete(key)),
      addCanvas: vi.fn((key: string) => {
        const texture = { setFilter: vi.fn() }
        textures.set(key, texture)
        return texture
      }),
    },
    load: {
      image: vi.fn((key: string) => {
        queuedKey = key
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
      start: vi.fn(() => {
        if (autoComplete) complete()
      }),
    },
  } as unknown as Phaser.Scene

  return { scene, textures, complete, events, listeners }
}

describe('normalizeAvatarSpec', () => {
  test('retains quota references and validated runtime action URLs', () => {
    expect(
      normalizeAvatarSpec({
        presetId: 'avatar-3',
        assetId: 'outfit-1',
        actionAssetId: 'actions-2',
        mountAssetId: 'mount-3',
        customActionImageUrl: 'data:image/png;base64,aGVsbG8=',
        customMountImageUrl: 'data:image/png;base64,aGVsbG8=',
      }),
    ).toMatchObject({
      assetId: 'outfit-1',
      actionAssetId: 'actions-2',
      mountAssetId: 'mount-3',
      customActionImageUrl: 'data:image/png;base64,aGVsbG8=',
      customMountImageUrl: 'data:image/png;base64,aGVsbG8=',
    })
    expect(
      normalizeAvatarSpec({
        actionAssetId: '../escape',
        mountAssetId: '../escape',
        customActionImageUrl: 'javascript:alert(1)',
        customMountImageUrl: 'javascript:alert(1)',
      }),
    ).toEqual({ presetId: 'default', pattern: 'none' })
  })
  test('sanitizes presetId, safe URLs, hex tint, and pattern', () => {
    expect(
      normalizeAvatarSpec({
        presetId: 'cat-hero',
        customImageUrl: ' https://cdn.example.com/hero.png ',
        tint: ' #3B82F6 ',
        pattern: 'stripes',
      }),
    ).toEqual({
      presetId: 'cat-hero',
      customImageUrl: 'https://cdn.example.com/hero.png',
      tint: '#3b82f6',
      pattern: 'stripes',
    })

    expect(
      normalizeAvatarSpec({
        presetId: 'Invalid Key!',
        customImageUrl: 'javascript:alert(1)',
        tint: 'red',
        pattern: 'rainbow',
      }),
    ).toEqual({
      presetId: 'default',
      pattern: 'none',
    })

    expect(normalizeAvatarSpec(null)).toEqual({
      presetId: 'default',
      pattern: 'none',
    })
  })
})

describe('AvatarService', () => {
  test('software tint and stripes follow each torso row and clip to sprite alpha', () => {
    const image = {}
    const fillRect = vi.fn()
    const context = {
      fillStyle: '',
      fillRect,
      globalCompositeOperation: 'source-over',
      drawImage: vi.fn(),
      createPattern: vi.fn(() => ({})),
    }
    const createCanvas = vi.fn((width: number, height: number) => ({
      width,
      height,
      getContext: () => context,
    })) as unknown as (width: number, height: number) => HTMLCanvasElement
    const service = new AvatarService(undefined, createCanvas)
    const { scene } = createFakeScene()
    const frame = {
      texture: { key: 'hero' },
      sourceIndex: 0,
      source: { width: 36, height: 80, image },
      cutHeight: 40,
      cutWidth: 36,
    } as unknown as Phaser.Textures.Frame
    const key = service.ensurePatternOverlay(scene, 'stripes', '#ffffff', frame, 0x778899)
    expect(createCanvas).toHaveBeenLastCalledWith(36, 80)
    expect(context.globalCompositeOperation).toBe('destination-in')
    expect(context.drawImage).toHaveBeenLastCalledWith(image, 0, 0, 36, 80)
    expect(fillRect).toHaveBeenCalledWith(0, 22, 36, 12)
    expect(fillRect).toHaveBeenCalledWith(0, 62, 36, 12)
    expect(service.ensurePatternOverlay(scene, 'stripes', '#ffffff', frame, 0x778899)).toBe(key)
    expect(createCanvas).toHaveBeenCalledTimes(2)
    expect(service.ensurePatternOverlay(scene, 'none', '#ffffff', frame, 0x445566, true)).not.toBe(
      key,
    )
  })
  const presets: Record<string, AvatarVisual> = {
    default: { asset: 'avatar-default' },
    knight: {
      down: { animation: 'knight-down' },
      up: { animation: 'knight-up' },
      left: { animation: 'knight-left' },
      right: { animation: 'knight-right' },
    },
  }

  test('validates imported image and spritesheet compliance rules', () => {
    const service = new AvatarService()

    expect(
      service.validateImage({
        mimeType: 'image/png',
        byteSize: 24_000,
        width: 128,
        height: 64,
        frameWidth: 32,
        frameHeight: 32,
      }),
    ).toEqual([])

    const problems = service.validateImage({
      mimeType: 'image/gif',
      byteSize: 900_000,
      width: 10,
      height: 2048,
      frameWidth: 30,
      frameHeight: 32,
    })

    expect(problems).toEqual([
      'unsupported image type "image/gif"',
      'image size must be between 1 and 524288 bytes',
      'dimensions must be integers between 16 and 1024 px',
      'image dimensions must be divisible by frameWidth and frameHeight',
    ])

    expect(
      service.validateImage({
        mimeType: 'image/webp',
        byteSize: 4000,
        width: 64,
        height: 64,
        frameWidth: 32,
      }),
    ).toEqual(['spritesheet requires both frameWidth and frameHeight'])
  })

  test('resolves single-image presets with left flip and directional presets without flip', () => {
    const service = new AvatarService()

    const fallbackLeft = service.resolveVisual(
      { presetId: 'unknown', tint: '#ff8800', pattern: 'dots' },
      presets,
      'theme:default',
      'left',
    )
    expect(fallbackLeft).toEqual({
      visual: { texture: 'theme:default:avatar-default' },
      flipX: true,
      tintColor: 0xff8800,
      pattern: 'dots',
    })

    const directionalLeft = service.resolveVisual(
      { presetId: 'knight' },
      presets,
      'theme:default',
      'left',
    )
    expect(directionalLeft).toEqual({
      visual: { animation: 'theme:default:knight-left' },
      flipX: false,
      tintColor: null,
      pattern: 'none',
    })
  })

  test('loads and caches compliant custom images and rejects unsafe or broken URLs', async () => {
    const service = new AvatarService()
    const { scene } = createFakeScene()

    const firstKey = await service.loadCustomImage(scene, '/uploads/alice.webp')
    const secondKey = await service.loadCustomImage(scene, '/uploads/alice.webp')
    expect(firstKey).toBe(secondKey)
    expect(scene.load.start).toHaveBeenCalledOnce()

    await expect(service.loadCustomImage(scene, 'javascript:alert(1)')).rejects.toThrow(
      /not allowed/,
    )

    const failing = createFakeScene(true)
    await expect(
      service.loadCustomImage(failing.scene, 'https://cdn.example.com/missing.png'),
    ).rejects.toThrow(/failed to load custom image/)
  })

  test('generates and caches lightweight pattern overlays and applies visuals to sprites', () => {
    const fillRect = vi.fn()
    const createCanvas = vi.fn((width: number, height: number) => ({
      width,
      height,
      getContext: () => ({ fillStyle: '', globalAlpha: 1, fillRect }),
    })) as unknown as (width: number, height: number) => HTMLCanvasElement

    const service = new AvatarService(undefined, createCanvas)
    const { scene, textures } = createFakeScene()

    expect(service.ensurePatternOverlay(scene, 'none')).toBeNull()

    const patternKey = service.ensurePatternOverlay(scene, 'check', '#ffffff')
    const cachedKey = service.ensurePatternOverlay(scene, 'check', '#ffffff')
    expect(patternKey).toBe('avatar-pattern:check:#ffffff')
    expect(cachedKey).toBe(patternKey)
    expect(createCanvas).toHaveBeenCalledOnce()
    expect(fillRect).toHaveBeenCalled()
    expect(textures.get(patternKey!)?.setFilter).toHaveBeenCalledWith(
      PHASER_CONSTANTS.filterNearest,
    )

    const fakeSprite = {
      play: vi.fn(),
      anims: { stop: vi.fn() },
      setTexture: vi.fn(),
      setFlipX: vi.fn(),
      setTint: vi.fn(),
      clearTint: vi.fn(),
    } as unknown as Phaser.GameObjects.Sprite

    service.applyToSprite(
      fakeSprite,
      {
        visual: { animation: 'theme:default:knight-left' },
        flipX: false,
        tintColor: 0x112233,
        pattern: 'check',
      },
      true,
    )
    expect(fakeSprite.play).toHaveBeenCalledWith('theme:default:knight-left', true)
    expect(fakeSprite.setFlipX).toHaveBeenCalledWith(false)
    expect(fakeSprite.setTint).toHaveBeenCalledWith(0x112233)

    service.applyToSprite(
      fakeSprite,
      {
        visual: { texture: 'theme:default:avatar-default' },
        flipX: true,
        tintColor: null,
        pattern: 'none',
      },
      false,
    )
    expect(fakeSprite.setTexture).toHaveBeenCalledWith('theme:default:avatar-default', undefined)
    expect(fakeSprite.setFlipX).toHaveBeenCalledWith(true)
    expect(fakeSprite.clearTint).toHaveBeenCalledOnce()
  })

  test('generates all twenty outfit-preserving action frames with bounded cells and farming effects', () => {
    const source = { width: 96, height: 192 }
    const frames = new Map<string, number[]>()
    const decorations: { color: string; rectangle: number[] }[] = []
    const context = {
      imageSmoothingEnabled: true,
      fillStyle: '',
      save: vi.fn(),
      beginPath: vi.fn(),
      rect: vi.fn(),
      clip: vi.fn(),
      translate: vi.fn(),
      rotate: vi.fn(),
      scale: vi.fn(),
      restore: vi.fn(),
      drawImage: vi.fn(),
      fillRect: vi.fn((...rectangle: number[]) =>
        decorations.push({ color: context.fillStyle, rectangle }),
      ),
    }
    const canvas = { width: 256, height: 320, getContext: () => context }
    const makeCanvas = vi.fn(() => canvas as unknown as HTMLCanvasElement)
    const generated = {
      has: (name: string) => frames.has(name),
      add: (name: string, ...rectangle: number[]) => frames.set(name, rectangle),
      setFilter: vi.fn(),
    }
    const loaded = new Set(['outfit'])
    const scene = {
      textures: {
        exists: (key: string) => loaded.has(key),
        get: () => ({
          get: () => ({
            source: { image: source },
            cutX: 32,
            cutY: 96,
            cutWidth: 32,
            cutHeight: 48,
          }),
        }),
        addCanvas: vi.fn((key: string) => {
          loaded.add(key)
          return generated
        }),
      },
    } as unknown as Phaser.Scene
    const service = new AvatarService(undefined, makeCanvas)
    const key = service.ensureDefaultActionSheet(scene, 'outfit', 7)
    expect(key).toBe('outfit:avatar-actions:7')
    expect(service.ensureDefaultActionSheet(scene, 'outfit', 7)).toBe(key)
    expect(makeCanvas).toHaveBeenCalledExactlyOnceWith(256, 320)
    expect(context.drawImage).toHaveBeenCalledTimes(20)
    expect(context.drawImage).toHaveBeenNthCalledWith(1, source, 32, 96, 32, 48, -16, -48, 32, 48)
    expect(context.rect.mock.calls).toEqual(
      Array.from({ length: 20 }, (_, i) => [(i % 4) * 64, Math.floor(i / 4) * 64, 64, 64]),
    )
    expect([...frames.keys()]).toEqual(Array.from({ length: 20 }, (_, i) => String(i)))
    expect(frames.get('19')).toEqual([0, 192, 256, 64, 64])
    expect(decorations.filter((item) => item.color === '#56b6cb')).toHaveLength(8)
    expect(decorations.filter((item) => item.color === '#b7e6f4')).toHaveLength(4)
    expect(decorations.filter((item) => item.color === '#f397af')).toHaveLength(8)
    expect(decorations.filter((item) => item.color === '#ffe384')).toHaveLength(8)
    expect(generated.setFilter).toHaveBeenCalledWith(PHASER_CONSTANTS.filterNearest)
  })

  test('custom action sheets validate dimensions and register frames for each consumer', async () => {
    const frames = new Map<string, number[]>()
    const sheet = {
      getSourceImage: () => ({ width: 256, height: 320 }),
      has: (name: string) => frames.has(name),
      add: (name: string, ...rectangle: number[]) => frames.set(name, rectangle),
    }
    const scene = { textures: { get: () => sheet } } as unknown as Phaser.Scene
    const service = new AvatarService()
    const load = vi.spyOn(service, 'loadCustomImage').mockResolvedValue('actions')
    await Promise.all([
      service.loadActionSheet(scene, '/actions.png'),
      service.loadActionSheet(scene, '/actions.png'),
    ])
    expect(load).toHaveBeenCalledTimes(2)
    expect(frames.size).toBe(20)
    expect(frames.get('12')).toEqual([0, 0, 192, 64, 64])
    const invalid = {
      textures: { get: () => ({ getSourceImage: () => ({ width: 64, height: 64 }) }) },
    } as unknown as Phaser.Scene
    await expect(service.loadActionSheet(invalid, '/invalid.png')).rejects.toThrow('256 × 320')
  })

  test('concurrent consumers share one image load and release only their last texture reference', async () => {
    const first = new AvatarService()
    const second = new AvatarService()
    const fake = createFakeScene(false, false)
    const a = first.loadCustomImage(fake.scene, '/shared.png')
    const b = second.loadCustomImage(fake.scene, '/shared.png')
    expect(fake.scene.load.image).toHaveBeenCalledOnce()
    fake.complete()
    const [key, shared] = await Promise.all([a, b])
    expect(shared).toBe(key)
    first.releaseTexture(fake.scene, key)
    expect(fake.textures.has(key)).toBe(true)
    second.releaseTexture(fake.scene, key)
    expect(fake.textures.size).toBe(0)
    second.releaseTexture(fake.scene, key)
    expect(fake.scene.textures.remove).toHaveBeenCalledOnce()
    const next = first.loadCustomImage(fake.scene, '/shared.png')
    fake.complete()
    expect(await next).toBe(key)
    expect(fake.scene.load.image).toHaveBeenCalledTimes(2)
    first.releaseTexture(fake.scene, key)
    expect(fake.events.eventNames()).toEqual([])
    expect([...fake.listeners.values()].every((set) => set.size === 0)).toBe(true)
  })

  test('scene shutdown cancels a pending image and removes its loader listeners', async () => {
    const service = new AvatarService()
    const fake = createFakeScene(false, false)
    const pending = service.loadCustomImage(fake.scene, '/closing.png')
    const rejected = expect(pending).rejects.toThrow('scene closed')
    fake.events.emit('shutdown')
    await rejected
    expect(fake.events.eventNames()).toEqual([])
    expect([...fake.listeners.values()].every((set) => set.size === 0)).toBe(true)
    const retry = service.loadCustomImage(fake.scene, '/closing.png')
    fake.complete()
    const key = await retry
    service.releaseTexture(fake.scene, key)
    expect(fake.textures.size).toBe(0)
  })

  test('repeated avatar changes leave no retired textures in the manager', async () => {
    const service = new AvatarService()
    const fake = createFakeScene()
    let previous: string | undefined
    for (let index = 0; index < 100; index++) {
      const key = await service.loadCustomImage(fake.scene, `/avatar-${index}.png`)
      if (previous) service.releaseTexture(fake.scene, previous)
      expect(fake.textures.size).toBe(1)
      previous = key
    }
    service.releaseTexture(fake.scene, previous!)
    expect(fake.textures.size).toBe(0)
  })
})
