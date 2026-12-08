import type Phaser from 'phaser'
import type { Facing } from '@/shared/types.ts'
import { ensureDrawnTexture } from './lobby-art.helper.ts'

const HORSE_SIZE = 32
const COLOR = {
  outline: 0x44291f,
  coat: 0xa35e37,
  light: 0xcf8a50,
  mane: 0x643b2a,
  saddle: 0x38645e,
  muzzle: 0xe0ae81,
} as const

const horseTexture = (scene: Phaser.Scene, facing: Facing, stride: number): string => {
  const view = facing === 'left' || facing === 'right' ? 'side' : facing
  return ensureDrawnTexture(scene, `lobby:horse:${view}:${stride}`, HORSE_SIZE, HORSE_SIZE, (g) => {
    const rect = (color: number, x: number, y: number, width: number, height: number) =>
      g.fillStyle(color).fillRect(x, y, width, height)
    const { outline, coat, light, mane, saddle, muzzle } = COLOR
    if (view === 'side') {
      rect(outline, 4, 17, 5, 10)
      rect(mane, 3, 19, 4, 10)
      rect(outline, 7, 15, 19, 11)
      rect(coat, 8, 16, 17, 9)
      rect(light, 9, 16, 15, 3)
      rect(saddle, 13, 15, 8, 5)
      rect(outline, 21, 10, 8, 14)
      rect(mane, 20, 11, 3, 9)
      rect(outline, 24, 7, 3, 5)
      rect(coat, 23, 11, 6, 11)
      rect(light, 24, 11, 5, 6)
      rect(muzzle, 26, 15, 5, 5)
      rect(outline, 27, 13, 2, 2)
      rect(outline, 9 + stride, 24, 3, 7)
      rect(outline, 21 - stride, 24, 3, 7)
      return
    }
    rect(outline, 8, 15, 16, 13)
    rect(coat, 9, 16, 14, 11)
    rect(outline, 9, 25, 4, 6 - stride)
    rect(outline, 19, 25, 4, 6 + stride)
    rect(saddle, 11, 15, 10, 5)
    if (view === 'up') {
      rect(outline, 10, 8, 3, 7)
      rect(outline, 19, 8, 3, 7)
      rect(mane, 14, 20, 4, 10)
      return
    }
    rect(outline, 10, 11, 3, 7)
    rect(outline, 19, 11, 3, 7)
    rect(outline, 10, 15, 12, 13)
    rect(light, 11, 16, 10, 9)
    rect(mane, 14, 15, 4, 5)
    rect(outline, 12, 20, 2, 2)
    rect(outline, 18, 20, 2, 2)
    rect(muzzle, 12, 24, 8, 3)
  })
}

export { horseTexture, HORSE_SIZE }
