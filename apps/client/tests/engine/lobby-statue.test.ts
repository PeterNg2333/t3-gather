import { describe, expect, test, vi } from 'vitest'
import type Phaser from 'phaser'

vi.mock('phaser', () => ({
  default: { Scene: class {}, Renderer: { Events: { RESTORE_WEBGL: 'restorewebgl' } } },
}))

import { AvatarService } from '@/engine/avatar.ts'
import { LobbyScene } from '@/engine/scenes/LobbyScene.ts'
import { LobbyStatueLayer } from '@/engine/scenes/lobby-statue.layer.ts'
import { createStoneTexture, stonePixels } from '@/engine/scenes/stone-texture.helper.ts'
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
