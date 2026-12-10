import type Phaser from 'phaser'
import { pictureFor, pictureKey } from '@/shared/lobby/fx/fx-picture.dto.ts'
import type { FxPicture, FxSprite } from '@/shared/lobby/fx/fx.types.ts'
import { ensureDrawnTexture, hexToNumber } from '@/engine/scenes/lobby-art.helper.ts'
import { ensureGlyphTexture, GLYPH_SIZE, type GlyphTexture } from './fx-glyph.helper.ts'

const PICTURE_TEXTURES = { prefix: 'fx:picture:', maxCached: 48 } as const

class PictureTextureCache {
  private readonly keys: string[] = []

  constructor(private readonly scene: Phaser.Scene) {}

  ensure(picture: FxPicture): string {
    const key = `${PICTURE_TEXTURES.prefix}${pictureKey(picture)}`
    const known = this.keys.indexOf(key)
    if (known >= 0) this.keys.splice(known, 1)
    this.keys.push(key)
    const cell = Math.floor(GLYPH_SIZE / picture.size)
    const offset = Math.floor((GLYPH_SIZE - cell * picture.size) / 2)
    ensureDrawnTexture(this.scene, key, GLYPH_SIZE, GLYPH_SIZE, (graphics) => {
      picture.rows.forEach((row, y) => {
        for (let x = 0; x < row.length; x += 1) {
          const color = picture.colors[Number(row[x]) - 1]
          if (!color) continue
          graphics.fillStyle(hexToNumber(color), 1)
          graphics.fillRect(offset + x * cell, offset + y * cell, cell, cell)
        }
      })
    })
    this.evict()
    return key
  }

  private evict(): void {
    while (this.keys.length > PICTURE_TEXTURES.maxCached) {
      const oldest = this.keys.shift()
      if (oldest && this.scene.textures.exists(oldest)) this.scene.textures.remove(oldest)
    }
  }
}

const caches = new WeakMap<Phaser.Scene, PictureTextureCache>()

const pictureCache = (scene: Phaser.Scene): PictureTextureCache => {
  const known = caches.get(scene)
  if (known) return known
  const created = new PictureTextureCache(scene)
  caches.set(scene, created)
  return created
}

const ensureSpriteTexture = (
  scene: Phaser.Scene,
  sprite: FxSprite,
  pictures: readonly FxPicture[],
): GlyphTexture => {
  const picture = pictureFor(pictures, sprite)
  return picture
    ? { key: pictureCache(scene).ensure(picture), tinted: false }
    : ensureGlyphTexture(scene, sprite)
}

export { ensureSpriteTexture, PICTURE_TEXTURES, PictureTextureCache }
