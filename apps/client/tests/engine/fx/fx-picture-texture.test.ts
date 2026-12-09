import type Phaser from 'phaser'
import { describe, expect, test, vi } from 'vitest'
import {
  ensureSpriteTexture,
  PICTURE_TEXTURES,
  PictureTextureCache,
} from '@/engine/fx/fx-picture-texture.helper.ts'
import type { FxPicture } from '@/shared/lobby/fx/fx.types.ts'

const createScene = () => {
  const textures = new Set<string>()
  const rects: [number, number, number][] = []
  let color = 0
  const known: Record<string, unknown> = {
    fillStyle: (next: number) => {
      color = next
      return graphics
    },
    fillRect: (x: number, y: number) => {
      rects.push([x, y, color])
      return graphics
    },
    generateTexture: (key: string) => textures.add(key),
  }
  const graphics: unknown = new Proxy(known, {
    get: (target, key: string) => target[key] ?? (() => graphics),
  })
  const scene = {
    make: { graphics: () => graphics },
    textures: {
      exists: (key: string) => textures.has(key),
      remove: vi.fn((key: string) => textures.delete(key)),
    },
  }
  return { scene: scene as unknown as Phaser.Scene, textures, rects, remove: scene.textures.remove }
}

const pictureOf = (seed: number): FxPicture => ({
  size: 8,
  colors: ['#112233', '#ffffff'],
  rows: Array.from({ length: 8 }, (_, row) => (row === seed % 8 ? '12121212' : '1.......')),
})

describe('picture textures', () => {
  test('draws each painted cell in its own colour and leaves dots empty', () => {
    const { scene, rects } = createScene()
    const key = new PictureTextureCache(scene).ensure({
      size: 8,
      colors: ['#112233', '#ffffff'],
      rows: ['12......', ...Array.from({ length: 7 }, () => '........')],
    })
    expect(key.startsWith(PICTURE_TEXTURES.prefix)).toBe(true)
    expect(rects).toEqual([
      [0, 0, 0x112233],
      [4, 0, 0xffffff],
    ])
  })

  test('the same drawing reuses one texture and a new drawing gets a new one', () => {
    const { scene, textures } = createScene()
    const cache = new PictureTextureCache(scene)
    expect(cache.ensure(pictureOf(1))).toBe(cache.ensure(pictureOf(1)))
    expect(cache.ensure(pictureOf(2))).not.toBe(cache.ensure(pictureOf(1)))
    expect(textures.size).toBe(2)
  })

  test('removes the least recently used textures past the cache limit', () => {
    const { scene, textures, remove } = createScene()
    const cache = new PictureTextureCache(scene)
    const first = cache.ensure({ ...pictureOf(0), colors: ['#000001'] })
    for (let index = 0; index < PICTURE_TEXTURES.maxCached; index += 1) {
      cache.ensure({ ...pictureOf(index), colors: [`#${String(index + 2).padStart(6, '0')}`] })
    }
    expect(textures.size).toBe(PICTURE_TEXTURES.maxCached)
    expect(textures.has(first)).toBe(false)
    expect(remove).toHaveBeenCalledWith(first)
  })

  test('custom sprites use the picture untinted and built-in sprites keep their glyph', () => {
    const { scene } = createScene()
    const picture = ensureSpriteTexture(scene, 'custom1', [pictureOf(3)])
    expect(picture).toMatchObject({ tinted: false })
    expect(picture.key.startsWith(PICTURE_TEXTURES.prefix)).toBe(true)
    expect(ensureSpriteTexture(scene, 'custom2', [pictureOf(3)]).key).not.toContain(
      PICTURE_TEXTURES.prefix,
    )
  })
})
