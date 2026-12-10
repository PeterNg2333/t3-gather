import * as z from 'zod/mini'
import type { FxLayer, FxPicture, FxSprite, HexColor } from './fx.types.ts'

const FX_PICTURE_LIMITS = {
  max: 2,
  size: { min: 8, max: 16 },
  colorsMax: 6,
  transparent: '.',
  fallbackSprite: 'star',
  jsonMax: 900,
} as const

const PICTURE_SPRITES = ['custom1', 'custom2'] as const satisfies readonly FxSprite[]

const FxPictureSchema = z.object({
  size: z.number(),
  colors: z.array(z.string()),
  rows: z.array(z.string()),
})

type RawPicture = z.infer<typeof FxPictureSchema>

interface CleanPictures {
  pictures: FxPicture[]
  spritesBySlot: FxSprite[]
}

const HEX = /^#[0-9a-f]{6}$/

const cleanRow = (row: string | undefined, size: number, colorCount: number): string =>
  Array.from({ length: size }, (_, index) => {
    const char = row?.[index] ?? FX_PICTURE_LIMITS.transparent
    const slot = Number(char)
    return Number.isInteger(slot) && slot >= 1 && slot <= colorCount
      ? char
      : FX_PICTURE_LIMITS.transparent
  }).join('')

const cleanPicture = (raw: RawPicture): FxPicture | null => {
  const colors = raw.colors
    .map((color) => color.trim().toLowerCase())
    .filter((color): color is HexColor => HEX.test(color))
    .slice(0, FX_PICTURE_LIMITS.colorsMax)
  if (colors.length === 0 || !Number.isFinite(raw.size)) return null
  const size = Math.min(
    FX_PICTURE_LIMITS.size.max,
    Math.max(FX_PICTURE_LIMITS.size.min, Math.round(raw.size)),
  )
  const rows = Array.from({ length: size }, (_, index) =>
    cleanRow(raw.rows[index], size, colors.length),
  )
  const painted = rows.some((row) => row.replace(/\./g, '').length > 0)
  return painted ? { size, colors, rows } : null
}

const cleanPictures = (raw: readonly RawPicture[]): CleanPictures => {
  const pictures: FxPicture[] = []
  const spritesBySlot = raw
    .slice(0, FX_PICTURE_LIMITS.max)
    .map(cleanPicture)
    .map((picture) => {
      if (!picture) return FX_PICTURE_LIMITS.fallbackSprite
      const sprite = PICTURE_SPRITES[pictures.length] ?? FX_PICTURE_LIMITS.fallbackSprite
      pictures.push(picture)
      return sprite
    })
  return { pictures, spritesBySlot }
}

const pictureSlot = (sprite: FxSprite): number => PICTURE_SPRITES.indexOf(sprite as never)

const pictureFor = (
  pictures: readonly FxPicture[] | undefined,
  sprite: FxSprite,
): FxPicture | null => {
  const slot = pictureSlot(sprite)
  return slot < 0 ? null : (pictures?.[slot] ?? null)
}

const withPictureSprites = (layer: FxLayer, cleaned: CleanPictures): FxLayer => {
  const slot = pictureSlot(layer.sprite)
  if (slot < 0) return layer
  const sprite = cleaned.spritesBySlot[slot] ?? FX_PICTURE_LIMITS.fallbackSprite
  return sprite === layer.sprite ? layer : { ...layer, sprite }
}

const withDefaultPictures = (payload: unknown): unknown =>
  typeof payload === 'object' &&
  payload !== null &&
  !Array.isArray(payload) &&
  !('pictures' in payload)
    ? { ...payload, pictures: [] }
    : payload

const pictureKey = (picture: FxPicture): string =>
  `${picture.size}:${picture.colors.join('')}:${picture.rows.join('')}`

export {
  cleanPictures,
  FX_PICTURE_LIMITS,
  FxPictureSchema,
  PICTURE_SPRITES,
  pictureFor,
  pictureKey,
  withDefaultPictures,
  withPictureSprites,
}
export type { CleanPictures }
