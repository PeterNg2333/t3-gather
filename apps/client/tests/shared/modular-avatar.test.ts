import { describe, expect, test, vi } from 'vitest'
import {
  applyStudioClassic,
  applyStudioPatch,
  applyStudioRandom,
  applyStudioTemplate,
  initialStudioSnapshot,
  studioPresetId,
} from '@/shared/components/character-studio.helper.ts'
import { SHARED_PATTERNS } from '@/shared/constants.ts'
import {
  DEFAULT_MODULAR_AVATAR,
  MODULAR_ACCESSORIES,
  MODULAR_BOTTOMS,
  MODULAR_FACES,
  MODULAR_HAIRS,
  MODULAR_HAIR_COLORS,
  MODULAR_SKIN_TONES,
  MODULAR_TEMPLATES,
  MODULAR_TOPS,
} from '@/shared/lobby/modular-avatar.catalog.ts'
import {
  decodeModularAvatar,
  encodeModularAvatar,
  isModularAvatarId,
  modularConfigFromPreset,
  randomModularAvatar,
} from '@/shared/lobby/modular-avatar.helper.ts'
import {
  MODULAR_SHEET,
  renderModularFrameDataUrl,
  renderModularSpriteCanvas,
} from '@/shared/lobby/modular-avatar-renderer.helper.ts'

describe('modular avatar catalog, codec, renderer, and studio transitions', () => {
  test('encodes and decodes modular avatar configs into Firestore-safe asset keys', () => {
    const sample = {
      hair: 8,
      hairColor: 6,
      face: 2,
      skin: 3,
      top: 4,
      topColor: 9,
      bottom: 3,
      bottomColor: 1,
      accessory: 5,
    }
    const id = encodeModularAvatar(sample)
    expect(isModularAvatarId(id)).toBe(true)
    expect(id.length).toBeLessThanOrEqual(64)
    expect(SHARED_PATTERNS.assetKey.test(id)).toBe(true)
    expect(decodeModularAvatar(id)).toEqual(sample)
  })

  test('rejects invalid, empty-segment, whitespace, and malformed modular ids', () => {
    expect(decodeModularAvatar('avatar-2')).toBeNull()
    expect(decodeModularAvatar('m1.1.2')).toBeNull()
    expect(decodeModularAvatar('m1.-1.0.0.0.0.0.0.0.0')).toBeNull()
    expect(decodeModularAvatar('m1.........')).toBeNull()
    expect(decodeModularAvatar('m1. 1 .0.0.0.0.0.0.0.0')).toBeNull()
    expect(decodeModularAvatar('m1.999.999.999.999.999.999.999.999.999')).toEqual({
      hair: 999 % MODULAR_HAIRS.length,
      hairColor: 999 % MODULAR_HAIR_COLORS.length,
      face: 999 % MODULAR_FACES.length,
      skin: 999 % MODULAR_SKIN_TONES.length,
      top: 999 % MODULAR_TOPS.length,
      topColor: 999 % 10,
      bottom: 999 % MODULAR_BOTTOMS.length,
      bottomColor: 999 % 8,
      accessory: 999 % MODULAR_ACCESSORIES.length,
    })
  })

  test('maps classic presets and random seeds into valid deterministic modular configs', () => {
    expect(modularConfigFromPreset('avatar-2')).toEqual(MODULAR_TEMPLATES[1].config)
    expect(modularConfigFromPreset('unknown')).toEqual(MODULAR_TEMPLATES[0].config)
    const encodedDefault = encodeModularAvatar(DEFAULT_MODULAR_AVATAR)
    expect(modularConfigFromPreset(encodedDefault)).toEqual(DEFAULT_MODULAR_AVATAR)
    expect(randomModularAvatar(42)).toEqual(randomModularAvatar(42))
    expect(randomModularAvatar(42)).not.toEqual(randomModularAvatar(43))
  })

  test('renders a 96x192 modular spritesheet and caches 32x48 single-frame previews', () => {
    const fills: { x: number; y: number; w: number; h: number }[] = []
    const createCanvas = vi.fn((width: number, height: number) => {
      const ctx = {
        imageSmoothingEnabled: true,
        fillStyle: '',
        fillRect: (x: number, y: number, w: number, h: number) => fills.push({ x, y, w, h }),
      }
      return {
        width,
        height,
        getContext: () => ctx,
        toDataURL: () => `data:image/png;base64,${width}x${height}:${fills.length}`,
      } as unknown as HTMLCanvasElement
    })

    const sheet = renderModularSpriteCanvas(MODULAR_TEMPLATES[4].config, createCanvas)
    expect(sheet?.width).toBe(MODULAR_SHEET.width)
    expect(sheet?.height).toBe(MODULAR_SHEET.height)
    expect(fills.some((rect) => rect.x >= 64 && rect.y >= 144)).toBe(true)

    const previewA = renderModularFrameDataUrl(MODULAR_TEMPLATES[6].config, 'down', 0, createCanvas)
    const previewB = renderModularFrameDataUrl(MODULAR_TEMPLATES[6].config, 'down', 0, createCanvas)
    expect(previewA).toMatch(/^data:image\/png;base64,32x48:/)
    expect(previewB).toBe(previewA)
    expect(createCanvas).toHaveBeenCalledTimes(2)
  })

  test('transitions studio snapshots cleanly across modular, template, random, and classic modes', () => {
    const start = initialStudioSnapshot('default')
    expect(start.mode).toBe('modular')
    const patched = applyStudioPatch(start, { hair: 8, hairColor: 6, accessory: 4 })
    expect(studioPresetId(patched)).toBe(encodeModularAvatar(patched.modular))

    const classic = applyStudioClassic('avatar-2')
    expect(classic.mode).toBe('classic')
    expect(studioPresetId(classic)).toBe('avatar-2')

    const fromClassic = applyStudioPatch(classic, { hairColor: 4 })
    expect(fromClassic.mode).toBe('modular')
    expect(fromClassic.modular.hairColor).toBe(4)

    const templated = applyStudioTemplate(classic, MODULAR_TEMPLATES[5].config)
    expect(templated.mode).toBe('modular')
    expect(templated.modular).toEqual(MODULAR_TEMPLATES[5].config)

    const randomized = applyStudioRandom(classic, 12345)
    expect(randomized.mode).toBe('modular')
    expect(isModularAvatarId(studioPresetId(randomized))).toBe(true)
  })
})
