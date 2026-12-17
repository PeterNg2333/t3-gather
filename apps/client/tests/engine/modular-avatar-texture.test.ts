import type Phaser from 'phaser'
import { describe, expect, test, vi } from 'vitest'
import {
  ensureModularTexture,
  evictUnusedModularTextures,
  resolveModularVisual,
} from '@/engine/modular-avatar-texture.helper.ts'
import { MODULAR_TEMPLATES } from '@/shared/lobby/modular-avatar.catalog.ts'
import { encodeModularAvatar } from '@/shared/lobby/modular-avatar.helper.ts'

const createStubScene = () => {
  const textures = new Map<string, { frames: number[]; setFilter: ReturnType<typeof vi.fn> }>()
  const removed: string[] = []
  const manager = {
    exists: (key: string) => textures.has(key),
    addCanvas: vi.fn((key: string) => {
      const entry = {
        frames: [] as number[],
        add: (index: number) => {
          entry.frames.push(index)
        },
        setFilter: vi.fn(),
      }
      textures.set(key, entry)
      return entry
    }),
    remove: vi.fn((key: string) => {
      removed.push(key)
      textures.delete(key)
    }),
  }
  return {
    scene: { textures: manager } as unknown as Phaser.Scene,
    textures,
    removed,
    manager,
  }
}

const createFakeCanvas = (width: number, height: number): HTMLCanvasElement => {
  const ctx = { imageSmoothingEnabled: true, fillStyle: '', fillRect: () => {} }
  return { width, height, getContext: () => ctx } as unknown as HTMLCanvasElement
}

describe('modular avatar Phaser texture helper', () => {
  test('registers 12 spritesheet frames once and reuses existing modular textures', () => {
    const { scene, textures, manager } = createStubScene()
    const presetId = encodeModularAvatar(MODULAR_TEMPLATES[1].config)

    const firstKey = ensureModularTexture(scene, presetId, { createCanvas: createFakeCanvas })
    const secondKey = ensureModularTexture(scene, presetId, { createCanvas: createFakeCanvas })
    expect(firstKey).toBe(`avatar-modular:${presetId}`)
    expect(secondKey).toBe(firstKey)
    expect(manager.addCanvas).toHaveBeenCalledTimes(1)
    expect(textures.get(firstKey!)?.frames).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
    expect(textures.get(firstKey!)?.setFilter).toHaveBeenCalledTimes(1)
  })

  test('evicts oldest unused modular textures and derived action sheets while keeping active keys', () => {
    const { scene, textures, removed } = createStubScene()
    const id0 = encodeModularAvatar(MODULAR_TEMPLATES[0].config)
    const id1 = encodeModularAvatar(MODULAR_TEMPLATES[1].config)
    const id2 = encodeModularAvatar(MODULAR_TEMPLATES[2].config)
    const activeKey = `avatar-modular:${id0}`
    const evictedKey = `avatar-modular:${id1}`

    ensureModularTexture(scene, id0, {
      createCanvas: createFakeCanvas,
      maxTextures: 2,
      isKeyActive: (key) => key === activeKey,
    })
    ensureModularTexture(scene, id1, {
      createCanvas: createFakeCanvas,
      maxTextures: 2,
      isKeyActive: (key) => key === activeKey,
    })
    textures.set(`${evictedKey}:avatar-actions:0`, { frames: [], setFilter: vi.fn() })

    ensureModularTexture(scene, id2, {
      createCanvas: createFakeCanvas,
      maxTextures: 2,
      isKeyActive: (key) => key === activeKey,
    })

    expect(textures.has(activeKey)).toBe(true)
    expect(textures.has(evictedKey)).toBe(false)
    expect(textures.has(`${evictedKey}:avatar-actions:0`)).toBe(false)
    expect(removed).toContain(evictedKey)
    expect(removed).toContain(`${evictedKey}:avatar-actions:0`)

    const order = [activeKey, `avatar-modular:${id2}`]
    evictUnusedModularTextures(scene, order, () => false, 1)
    expect(order).toEqual([`avatar-modular:${id2}`])
  })

  test('resolveModularVisual returns null for classic presets and parses tint/pattern for modular ids', () => {
    const { scene } = createStubScene()
    expect(resolveModularVisual(scene, { presetId: 'avatar-2' })).toBeNull()

    const presetId = encodeModularAvatar(MODULAR_TEMPLATES[5].config)
    ensureModularTexture(scene, presetId, { createCanvas: createFakeCanvas })
    expect(resolveModularVisual(scene, { presetId, tint: '#4f86f7', pattern: 'stripes' })).toEqual({
      visual: { texture: `avatar-modular:${presetId}` },
      flipX: false,
      tintColor: 0x4f86f7,
      pattern: 'stripes',
    })
  })
})
