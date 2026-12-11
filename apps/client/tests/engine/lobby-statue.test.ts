import { describe, expect, test, vi } from 'vitest'
import type Phaser from 'phaser'

vi.mock('phaser', () => ({
  default: { Scene: class {}, Renderer: { Events: { RESTORE_WEBGL: 'restorewebgl' } } },
}))

import { AvatarService } from '@/engine/avatar.ts'
import { LobbyScene } from '@/engine/scenes/LobbyScene.ts'
import { LobbyStatueLayer } from '@/engine/scenes/lobby-statue.layer.ts'
import { createStoneTexture, stonePixels } from '@/engine/scenes/stone-texture.helper.ts'
import { officeAppearance } from '@/plugins/skins/default/appearance.catalog.ts'
import { officeAppearanceAssets } from '@/plugins/skins/default/art.manifest.ts'
import type { AppearanceManifest } from '@/shared/assets/appearance-package.dto.ts'
import { selectAppearanceFrame } from '@/shared/assets/appearance-timeline.helper.ts'
import type { PersonalAppearanceReader } from '@/shared/assets/personal-appearance.reader.ts'
import type { MapObject } from '@/engine/types.ts'
import { World } from '@/engine/world.ts'
import {
  attachFakePhaserRuntime,
  createStubLoader,
  createTheme,
  fn,
} from './lobby-scene.fixture.ts'

const object: MapObject = {
  id: 'honor-statue-0',
  asset: 'honor-statue',
  x: 1,
  y: 1,
  w: 2,
  h: 1,
  solid: true,
  statue: { displayName: 'Public name', role: 'Contributor', avatar: { presetId: 'walker' } },
}

const setup = () => {
  const theme = createTheme('default', '#101820')
  const loader = createStubLoader()
  const scene = new LobbyScene(
    {
      world: new World({
        rows: ['######', '#...S#', '#....#', '######'],
        portals: {},
        objects: [object],
      }),
      theme,
      fallbackTheme: theme,
    },
    loader,
  )
  const runtime = attachFakePhaserRuntime(scene)
  const frame = {
    source: { image: {} },
    cutX: 0,
    cutY: 0,
    cutWidth: 32,
    cutHeight: 48,
  } as Phaser.Textures.Frame
  vi.mocked(scene.textures.get('theme:1:walker').get).mockReturnValue(frame)
  const context = {
    imageSmoothingEnabled: true,
    clearRect: vi.fn(),
    drawImage: vi.fn(),
    getImageData: vi.fn(() => ({ data: new Uint8ClampedArray([255, 0, 0, 255]) })),
    putImageData: vi.fn(),
  }
  const refresh = vi.fn()
  const createCanvas = vi.fn(() => ({ context, refresh }))
  Object.assign(scene.textures, { createCanvas })
  return { scene, theme, runtime, context, refresh, createCanvas, frame }
}

describe('stone statues', () => {
  test('transparent padding does not leave the character floating above its pedestal', () => {
    const { scene, context, frame } = setup()
    const pixels = new Uint8ClampedArray(40 * 48 * 4)
    pixels[(40 * 40 + 20) * 4 + 3] = 255
    const image = { data: pixels }
    context.getImageData.mockReturnValue(image)
    expect(createStoneTexture(scene, 'aligned-stone', frame)).toBe(true)
    expect(context.clearRect).toHaveBeenCalledWith(0, 0, 40, 48)
    expect(context.putImageData).toHaveBeenCalledWith(image, 0, 7)
  })

  test('an empty portrait cannot replace the visible preset statue', () => {
    const { scene, context, frame } = setup()
    context.getImageData.mockReturnValue({ data: new Uint8ClampedArray(40 * 48 * 4) })
    expect(createStoneTexture(scene, 'empty-stone', frame)).toBe(false)
    expect(scene.textures.remove).toHaveBeenCalledWith('empty-stone')
  })

  test('stone pixels are grayscale and retain transparent and translucent edges', () => {
    const pixels = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 128, 0, 0, 255, 0])
    stonePixels(pixels)
    for (let offset = 0; offset < pixels.length; offset += 4) {
      expect(pixels[offset]).toBe(pixels[offset + 1])
      expect(pixels[offset]).toBe(pixels[offset + 2])
    }
    expect([pixels[3], pixels[7], pixels[11]]).toEqual([255, 128, 0])
    expect(pixels[4]).toBeGreaterThan(pixels[0])
  })

  test('the scene draws names, roles and a static avatar, then disposes and rebuilds on skin changes', async () => {
    const { scene, runtime, context, createCanvas } = setup()
    scene.create()
    const texts = vi.mocked(scene.add.text).mock.calls.map((call) => call[2])
    expect(texts).toContain('Public name')
    expect(texts).toContain('Contributor')
    expect(context.drawImage).toHaveBeenCalled()
    expect(createCanvas).toHaveBeenCalledWith('theme:1:statue:1:1', 40, 48)
    const statue = runtime
      .ofKind('sprite')
      .find((sprite) =>
        fn(sprite, 'setTexture').mock.calls.some((call) => call[0] === 'theme:1:statue:1:1'),
      )
    expect(statue).toBeDefined()
    expect(fn(statue!, 'play')).not.toHaveBeenCalled()
    await scene.setTheme(createTheme('night', '#202020'))
    expect(statue?.destroyed).toBe(true)
    expect(scene.textures.remove).toHaveBeenCalledWith('theme:1:statue:1:1')
    runtime.triggerShutdown()
    expect(runtime.ofKind('text').every((item) => item.destroyed)).toBe(true)
  })

  test('unavailable image decoding keeps the fallback and releases failed canvas textures', () => {
    const { scene, frame, context } = setup()
    context.getImageData.mockImplementation(() => {
      throw new Error('Image is unavailable')
    })
    expect(createStoneTexture(scene, 'failed-stone', frame)).toBe(false)
    expect(scene.textures.remove).toHaveBeenCalledWith('failed-stone')
    expect(() => scene.create()).not.toThrow()
  })

  test('a custom portrait completing after disposal is released without creating a stale texture', async () => {
    const { scene, runtime, theme, createCanvas } = setup()
    const avatars = new AvatarService()
    let finish: (key: string) => void = () => {}
    vi.spyOn(avatars, 'loadCustomImage').mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    const release = vi.spyOn(avatars, 'releaseTexture')
    const layer = new LobbyStatueLayer(scene, 32, avatars)
    layer.add(
      {
        ...object,
        statue: {
          ...object.statue!,
          avatar: { presetId: 'walker', imageUrl: '/assets/public.png' },
        },
      },
      theme,
      'theme:1',
    )
    layer.destroy()
    createCanvas.mockClear()
    finish('custom-portrait')
    await Promise.resolve()
    expect(release).toHaveBeenCalledWith(scene, 'custom-portrait')
    expect(createCanvas).not.toHaveBeenCalled()
    expect(runtime.ofKind('text').every((item) => item.destroyed)).toBe(true)
  })

  test.each([true, false])(
    'custom portrait decoding success=%s preserves or replaces the preset safely',
    async (available) => {
      const { scene, runtime, theme, context, frame } = setup()
      const avatars = new AvatarService()
      vi.spyOn(avatars, 'loadCustomImage').mockResolvedValue('custom-portrait')
      const release = vi.spyOn(avatars, 'releaseTexture')
      vi.mocked(scene.textures.get('custom-portrait').get).mockReturnValue(frame)
      const layer = new LobbyStatueLayer(scene, 32, avatars)
      layer.add(
        {
          ...object,
          statue: {
            ...object.statue!,
            avatar: { presetId: 'walker', imageUrl: '/assets/public.png' },
          },
        },
        theme,
        'theme:1',
      )
      if (!available)
        context.getImageData.mockImplementation(() => {
          throw new Error('Image cannot be decoded')
        })
      await Promise.resolve()
      const key = 'theme:1:statue:1:1'
      expect(fn(runtime.ofKind('sprite')[0], 'setTexture')).toHaveBeenLastCalledWith(
        available ? `${key}:portrait` : key,
      )
      expect(release).toHaveBeenCalledWith(scene, 'custom-portrait')
      if (available) expect(scene.textures.remove).toHaveBeenCalledWith(key)
      else expect(scene.textures.remove).not.toHaveBeenCalledWith(key)
      layer.destroy()
      expect(scene.textures.remove).toHaveBeenCalledWith(available ? `${key}:portrait` : key)
    },
  )
})

describe('member statues', () => {
  const memberUid = 'Abcdefghij0123456789KLMNOPqr'
  const bound: MapObject = { ...object, statue: { ...object.statue!, memberUid } }
  const personalRef = {
    source: 'personal' as const,
    ownerUid: memberUid,
    packageId: 'my-look',
    versionId: 'v3',
  }
  const personalManifest: AppearanceManifest = { ...officeAppearance, ...personalRef }

  const memberSetup = (reader?: PersonalAppearanceReader) => {
    const base = setup()
    const loader = createStubLoader()
    loader.loadManifestNow = vi.fn(async (...args: unknown[]) => {
      const assets = (args[1] as { assets: Record<string, unknown> }).assets
      const { namespace } = args[2] as { namespace: string }
      for (const key of Object.keys(assets)) {
        base.runtime.registerTexture(`${namespace}:${key}`)
        vi.mocked(base.scene.textures.get(`${namespace}:${key}`).get).mockReturnValue(base.frame)
      }
    })
    const avatars = new AvatarService(loader)
    const layer = new LobbyStatueLayer(base.scene, 32, avatars, loader, () => reader)
    layer.add(bound, base.theme, 'theme:1')
    const shown = () => fn(base.runtime.ofKind('sprite').at(-1)!, 'setTexture').mock.lastCall?.[0]
    return { ...base, loader, avatars, layer, shown }
  }

  const personalReader = (
    manifest: () => Promise<AppearanceManifest | null> = vi.fn(async () => personalManifest),
  ) => ({
    manifest,
    payload: vi.fn(async () => new Blob(['validated image'], { type: 'image/png' })),
    useExtraFrames: () => false,
  })

  test("a personal appearance replaces the preset with the member's idle front frame", async () => {
    const reader = personalReader()
    const { scene, layer, shown } = memberSetup(reader)
    expect(shown()).toBe('theme:1:statue:1:1')
    const look = { spec: { presetId: 'walker' }, appearanceRef: personalRef }
    layer.setLooks(new Map([[memberUid, look]]))
    await vi.waitFor(() => expect(shown()).toBe('theme:1:statue:1:1:member:1'))
    const idle = selectAppearanceFrame(personalManifest, 'idle', 'down', 0, false)
    expect(reader.payload).toHaveBeenCalledWith(personalRef, idle?.frame.payloadId, 'visible')
    const removed = vi.mocked(scene.textures.remove).mock.calls.map((call) => call[0])
    expect(removed).toContain('theme:1:statue:1:1')
    expect(
      removed.some((key) => String(key).startsWith('theme:1:statue:1:1:source:1:personal-')),
    ).toBe(true)
    layer.setLooks(new Map([[memberUid, { ...look }]]))
    expect(reader.manifest).toHaveBeenCalledTimes(1)
  })

  test('an official appearance loads its theme asset once per change', async () => {
    const { theme, loader, layer, shown } = memberSetup()
    theme.appearancePackages = { [officeAppearance.packageId]: officeAppearance }
    theme.appearanceAssets = officeAppearanceAssets
    layer.destroy()
    layer.add(bound, theme, 'theme:1')
    const ref = {
      source: 'official' as const,
      packageId: officeAppearance.packageId,
      versionId: officeAppearance.versionId,
    }
    layer.setLooks(new Map([[memberUid, { spec: { presetId: 'walker' }, appearanceRef: ref }]]))
    await vi.waitFor(() => expect(shown()).toBe('theme:1:statue:1:1:member:1'))
    const [, manifest] = vi.mocked(loader.loadManifestNow).mock.calls[0]
    const [assetKey] = Object.keys(manifest.assets)
    expect(manifest.assets[assetKey]).toBe(officeAppearanceAssets[assetKey])
  })

  test.each([
    ['customImageUrl', 'loadCustomImage'],
    ['customActionImageUrl', 'loadActionSheet'],
  ] as const)(
    'an uploaded %s look is turned to stone and its source released',
    async (field, method) => {
      const { scene, avatars, layer, frame, shown } = memberSetup()
      vi.spyOn(avatars, method).mockResolvedValue('uploaded-look')
      const release = vi.spyOn(avatars, 'releaseTexture')
      vi.mocked(scene.textures.get('uploaded-look').get).mockReturnValue(frame)
      const spec = { presetId: 'walker', [field]: 'data:image/png;base64,AAAA' }
      layer.setLooks(new Map([[memberUid, { spec }]]))
      await vi.waitFor(() => expect(shown()).toBe('theme:1:statue:1:1:member:1'))
      expect(release).toHaveBeenCalledWith(scene, 'uploaded-look')
    },
  )

  test('a newer look wins over an older one that finishes late', async () => {
    let finish: (manifest: AppearanceManifest) => void = () => {}
    const reader = personalReader(
      vi.fn(
        () =>
          new Promise<AppearanceManifest>((resolve) => {
            finish = resolve
          }),
      ),
    )
    const { scene, layer, shown } = memberSetup(reader)
    layer.setLooks(
      new Map([[memberUid, { spec: { presetId: 'walker' }, appearanceRef: personalRef }]]),
    )
    layer.setLooks(new Map([[memberUid, { spec: { presetId: 'walker' } }]]))
    await vi.waitFor(() => expect(shown()).toBe('theme:1:statue:1:1:member:2'))
    finish(personalManifest)
    await vi.waitFor(() =>
      expect(
        vi
          .mocked(scene.textures.remove)
          .mock.calls.some((call) => String(call[0]).startsWith('theme:1:statue:1:1:source:1:')),
      ).toBe(true),
    )
    expect(shown()).toBe('theme:1:statue:1:1:member:2')
  })

  test('a missing, revoked or unbound look keeps the preset statue', async () => {
    const reader = personalReader(vi.fn(async () => null))
    const { createCanvas, layer, shown } = memberSetup(reader)
    layer.setLooks(new Map([['Someone0123456789abcdefghij', { spec: { presetId: 'walker' } }]]))
    layer.setLooks(
      new Map([[memberUid, { spec: { presetId: 'walker' }, appearanceRef: personalRef }]]),
    )
    await vi.waitFor(() => expect(reader.manifest).toHaveBeenCalled())
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(shown()).toBe('theme:1:statue:1:1')
    expect(createCanvas).toHaveBeenCalledTimes(1)
    layer.setLooks(
      new Map([[memberUid, { spec: { presetId: 'walker' }, appearanceRef: personalRef }]]),
    )
    expect(reader.manifest).toHaveBeenCalledTimes(1)
  })

  test('a failed personal read retries on the next team update but a revoked one does not', async () => {
    let attempts = 0
    const reader = personalReader(
      vi.fn(async () => {
        attempts += 1
        if (attempts === 1) throw new Error('network unavailable')
        return personalManifest
      }),
    )
    const { layer, shown } = memberSetup(reader)
    const look = { spec: { presetId: 'walker' }, appearanceRef: personalRef }
    layer.setLooks(new Map([[memberUid, look]]))
    await vi.waitFor(() => expect(reader.manifest).toHaveBeenCalledTimes(1))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(shown()).toBe('theme:1:statue:1:1')
    layer.setLooks(new Map([[memberUid, { ...look }]]))
    await vi.waitFor(() => expect(shown()).toBe('theme:1:statue:1:1:member:2'))
    expect(reader.manifest).toHaveBeenCalledTimes(2)
  })

  test('a skin change rebuilds the statue with the remembered look', async () => {
    const { avatars, scene, frame, layer, theme, shown } = memberSetup()
    vi.spyOn(avatars, 'loadCustomImage').mockResolvedValue('uploaded-look')
    vi.mocked(scene.textures.get('uploaded-look').get).mockReturnValue(frame)
    layer.setLooks(
      new Map([
        [memberUid, { spec: { presetId: 'walker', customImageUrl: 'data:image/png;base64,AAAA' } }],
      ]),
    )
    await vi.waitFor(() => expect(shown()).toBe('theme:1:statue:1:1:member:1'))
    layer.destroy()
    expect(scene.textures.remove).toHaveBeenCalledWith('theme:1:statue:1:1:member:1')
    layer.add(bound, theme, 'theme:2')
    await vi.waitFor(() => expect(shown()).toBe('theme:2:statue:1:1:member:1'))
  })

  test('a look finishing after disposal is released without creating a texture', async () => {
    const { avatars, scene, createCanvas, layer } = memberSetup()
    let finish: (key: string) => void = () => {}
    vi.spyOn(avatars, 'loadCustomImage').mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    const release = vi.spyOn(avatars, 'releaseTexture')
    layer.setLooks(
      new Map([
        [memberUid, { spec: { presetId: 'walker', customImageUrl: 'data:image/png;base64,AAAA' } }],
      ]),
    )
    layer.destroy()
    createCanvas.mockClear()
    finish('late-look')
    await vi.waitFor(() => expect(release).toHaveBeenCalledWith(scene, 'late-look'))
    expect(createCanvas).not.toHaveBeenCalled()
  })

  test('the scene keeps looks sent before it was created', async () => {
    const theme = createTheme('default', '#101820')
    const scene = new LobbyScene(
      {
        world: new World({
          rows: ['######', '#...S#', '#....#', '######'],
          portals: {},
          objects: [bound],
        }),
        theme,
        fallbackTheme: theme,
      },
      createStubLoader(),
    )
    const runtime = attachFakePhaserRuntime(scene)
    const frame = { source: { image: {} }, cutX: 0, cutY: 0, cutWidth: 32, cutHeight: 48 }
    vi.mocked(scene.textures.get('theme:1:walker').get).mockReturnValue(
      frame as Phaser.Textures.Frame,
    )
    const context = {
      imageSmoothingEnabled: true,
      clearRect: vi.fn(),
      drawImage: vi.fn(),
      getImageData: vi.fn(() => ({ data: new Uint8ClampedArray([255, 0, 0, 255]) })),
      putImageData: vi.fn(),
    }
    Object.assign(scene.textures, { createCanvas: vi.fn(() => ({ context, refresh: vi.fn() })) })
    scene.setStatueLooks(new Map([[memberUid, { spec: { presetId: 'walker' } }]]))
    scene.create()
    await vi.waitFor(() =>
      expect(
        runtime
          .ofKind('sprite')
          .some((sprite) =>
            fn(sprite, 'setTexture').mock.calls.some(
              (call) => call[0] === 'theme:1:statue:1:1:member:1',
            ),
          ),
      ).toBe(true),
    )
  })
})
