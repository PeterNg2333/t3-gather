import type Phaser from 'phaser'
import type { ResolvedAssetRef } from '@/engine/types.ts'

const DRAWN_TEXTURES = {
  avatar: 'lobby:avatar-placeholder',
  wallFace: 'lobby:wall-face',
  spark: 'lobby:spark',
  ring: 'lobby:ring',
  objectPrefix: 'lobby:object:',
  projectilePrefix: 'lobby:projectile:',
} as const

type DrawFn = (graphics: Phaser.GameObjects.Graphics) => void

const ensureDrawnTexture = (
  scene: Phaser.Scene,
  key: string,
  width: number,
  height: number,
  draw: DrawFn,
): string => {
  if (!scene.textures.exists(key)) {
    const graphics = scene.make.graphics({}, false)
    draw(graphics)
    graphics.generateTexture(key, width, height)
    graphics.destroy()
  }
  return key
}

const addArtSprite = (
  scene: Phaser.Scene,
  resolved: ResolvedAssetRef,
  x: number,
  y: number,
): Phaser.GameObjects.Sprite => {
  if ('animation' in resolved) {
    return scene.add.sprite(x, y, '').play(resolved.animation)
  }
  return scene.add.sprite(x, y, resolved.texture, resolved.frame)
}

const hexToNumber = (color: string): number => Number.parseInt(color.slice(1), 16)

const ensureSparkTexture = (scene: Phaser.Scene): string =>
  ensureDrawnTexture(scene, DRAWN_TEXTURES.spark, 8, 8, (graphics) => {
    graphics.fillStyle(0xffffff, 0.45).fillCircle(4, 4, 4)
    graphics.fillStyle(0xffffff, 1).fillCircle(4, 4, 2.5)
  })

const retireLater = (
  scene: Phaser.Scene,
  bin: Set<Phaser.GameObjects.GameObject>,
  item: Phaser.GameObjects.GameObject,
  delayMs: number,
): void => {
  bin.add(item)
  scene.time.delayedCall(delayMs, () => {
    bin.delete(item)
    item.destroy()
  })
}

const destroyAll = (bin: Set<Phaser.GameObjects.GameObject>): void => {
  for (const item of bin) {
    item.destroy()
  }
  bin.clear()
}

export {
  addArtSprite,
  destroyAll,
  DRAWN_TEXTURES,
  ensureDrawnTexture,
  ensureSparkTexture,
  hexToNumber,
  retireLater,
}
