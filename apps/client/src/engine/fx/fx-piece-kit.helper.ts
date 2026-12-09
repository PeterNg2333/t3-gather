import type Phaser from 'phaser'
import { alphaCap, blendOf, type PieceContext } from './fx-piece.types.ts'

const KIT = { bodyLiftPx: 22, groundSquash: 0.5, fadeMinMs: 80, fadeMaxMs: 320 } as const

type Image = Phaser.GameObjects.Image
type Container = Phaser.GameObjects.Container
type Point = { x: number; y: number }

const addImage = (context: PieceContext, x: number, y: number, texture: string): Image =>
  context.track(
    context.scene.add
      .image(x, y, texture)
      .setTint(context.tint)
      .setBlendMode(blendOf(context.layer))
      .setDepth(context.depth)
      .setAlpha(0),
  )

const fadeAt = (context: PieceContext, target: Phaser.GameObjects.GameObject, endMs: number) => {
  const duration = Math.min(KIT.fadeMaxMs, Math.max(KIT.fadeMinMs, context.layer.durationMs * 0.25))
  context.scene.tweens.add({
    targets: target,
    alpha: 0,
    delay: Math.max(0, endMs - duration),
    duration,
  })
}

const fadeIn = (
  context: PieceContext,
  target: Phaser.GameObjects.GameObject,
  delay = 0,
  alpha = 1,
) =>
  context.scene.tweens.add({
    targets: target,
    alpha: alphaCap(context, alpha),
    delay,
    duration: 120,
  })

const groundImage = (
  context: PieceContext,
  texture: string,
  at: Point = context.anchor,
): { holder: Container; image: Image } => {
  const holder = context.track(
    context.scene.add
      .container(at.x, at.y)
      .setDepth(context.depth)
      .setScale(1, KIT.groundSquash)
      .setAlpha(0),
  )
  const image = context.scene.add
    .image(0, 0, texture)
    .setTint(context.tint)
    .setBlendMode(blendOf(context.layer))
  holder.add(image)
  return { holder, image }
}

const bodyY = (context: PieceContext): number =>
  context.anchor.y - KIT.bodyLiftPx * context.artScale

const aimEnd = (context: PieceContext, reachTiles: number): Point => {
  const { anchor, toward, tileSize, layer } = context
  if (toward && Math.hypot(toward.x - anchor.x, toward.y - anchor.y) > tileSize) return toward
  return {
    x: anchor.x + (layer.spin < 0 ? -1 : 1) * reachTiles * tileSize * layer.scale,
    y: anchor.y,
  }
}

const ringPoints = (center: Point, total: number, radius: number, squash = 0.5): Point[] =>
  Array.from({ length: total }, (_, index) => {
    const angle = (index / total) * Math.PI * 2
    return {
      x: center.x + Math.cos(angle) * radius,
      y: center.y + Math.sin(angle) * radius * squash,
    }
  })

const usesRing = (context: PieceContext): boolean =>
  ['orbit', 'pulse', 'spiral'].includes(context.layer.motion)

export { addImage, aimEnd, bodyY, fadeAt, fadeIn, groundImage, KIT, ringPoints, usesRing }
export type { Image, Point }
