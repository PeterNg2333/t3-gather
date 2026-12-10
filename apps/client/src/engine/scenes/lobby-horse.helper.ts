import type Phaser from 'phaser'
import type { Facing } from '@/shared/types.ts'
import { ensureDrawnTexture } from './lobby-art.helper.ts'

const HORSE_WIDTH = 48
const HORSE_HEIGHT = 40
const COLOR = {
  outline: 0x44291f,
  coat: 0xa35e37,
  light: 0xcf8a50,
  mane: 0x643b2a,
  saddle: 0x38645e,
  muzzle: 0xe0ae81,
} as const

type HorseView = Facing | 'face'

const horseTexture = (scene: Phaser.Scene, facing: HorseView, stride: number): string => {
  const view = facing === 'left' || facing === 'right' ? 'side' : facing
  return ensureDrawnTexture(
    scene,
    `lobby:horse:${view}:${stride}`,
    HORSE_WIDTH,
    HORSE_HEIGHT,
    (g) => {
      const rect = (color: number, x: number, y: number, width: number, height: number) =>
        g.fillStyle(color).fillRect(x, y, width, height)
      const { outline, coat, light, mane, saddle, muzzle } = COLOR
      if (view === 'face') {
        rect(outline, 13, 15, 5, 11)
        rect(outline, 30, 15, 5, 11)
        rect(light, 14, 17, 2, 6)
        rect(light, 32, 17, 2, 6)
        rect(outline, 13, 22, 22, 10)
        rect(outline, 16, 31, 16, 6)
        rect(light, 15, 23, 18, 8)
        rect(mane, 18, 22, 12, 4)
        rect(muzzle, 18, 30, 12, 5)
        rect(outline, 16, 26, 3, 3)
        rect(outline, 29, 26, 3, 3)
        rect(mane, 20, 32, 2, 2)
        rect(mane, 26, 32, 2, 2)
        return
      }
      if (view === 'side') {
        rect(mane, 2, 24, 7, 10)
        rect(outline, 6, 21, 29, 13)
        rect(coat, 8, 22, 25, 10)
        rect(light, 9, 22, 22, 3)
        rect(saddle, 15, 20, 13, 6)
        rect(outline, 29, 15, 11, 15)
        rect(mane, 28, 16, 4, 10)
        rect(outline, 34, 10, 5, 8)
        rect(outline, 37, 15, 9, 12)
        rect(light, 33, 16, 10, 7)
        rect(muzzle, 37, 22, 8, 4)
        rect(outline, 38, 18, 3, 3)
        rect(outline, 10 + stride, 32, 5, 7)
        rect(outline, 29 - stride, 32, 5, 7)
        return
      }
      rect(outline, 6, 21, 36, 13)
      rect(outline, 10, 19, 28, 17)
      rect(coat, 8, 22, 32, 10)
      rect(light, 11, 20, 26, 8)
      rect(coat, 12, 28, 24, 7)
      rect(saddle, 13, 20, 22, 6)
      rect(outline, 11, 33, 5, 6 - stride)
      rect(outline, 32, 33, 5, 6 + stride)
      if (view === 'up') {
        rect(outline, 11, 11, 5, 9)
        rect(outline, 32, 11, 5, 9)
        rect(mane, 21, 29, 6, 10)
      }
    },
  )
}

const MOUNT_SHEET = { views: ['side', 'front', 'back'], minAspect: 2.5 } as const

type MountView = (typeof MOUNT_SHEET.views)[number]

const mountView = (facing: Facing): MountView =>
  facing === 'down' ? 'front' : facing === 'up' ? 'back' : 'side'

const mountSheetFrames = (
  width: number,
  height: number,
): { view: MountView; x: number; width: number }[] | null => {
  if (width < height * MOUNT_SHEET.minAspect) return null
  const frameWidth = Math.floor(width / MOUNT_SHEET.views.length)
  return MOUNT_SHEET.views.map((view, index) => ({
    view,
    x: index * frameWidth,
    width: frameWidth,
  }))
}

const mountFrame = (scene: Phaser.Scene, key: string, facing: Facing): string | undefined => {
  const texture = scene.textures.get(key)
  const source = texture.getSourceImage()
  const frames = mountSheetFrames(source.width, source.height)
  if (!frames) return undefined
  for (const frame of frames) {
    const name = `mount:${frame.view}`
    if (!texture.has(name)) texture.add(name, 0, frame.x, 0, frame.width, source.height)
  }
  return `mount:${mountView(facing)}`
}

export { horseTexture, mountFrame, mountSheetFrames, mountView }
