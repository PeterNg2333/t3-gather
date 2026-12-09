import type Phaser from 'phaser'
import { scaledCount } from './fx-timeline.helper.ts'
import type { FxLayer } from '@/shared/lobby/fx/fx.types.ts'
import { ensureSpriteTexture } from './fx-picture-texture.helper.ts'
import { alphaCap, blendOf, type PieceContext, type PieceDrawer } from './fx-piece.types.ts'
import { ensureGlowTexture } from './fx-sprite.helper.ts'

const MOTION_CONFIG = {
  spriteScale: 0.9,
  projectile: { maxCount: 8, travelTiles: 4, arcTiles: 1.2, staggerShare: 0.5, bodyLiftPx: 22 },
  orbit: { maxCount: 8, radiusTiles: 0.9, bodyLiftPx: 22, squash: 0.55 },
  rain: { maxCount: 24, spreadTiles: 3, heightTiles: 5, fallShare: 0.5 },
  drop: { maxCount: 3, heightTiles: 6, spacingTiles: 0.9, fallShare: 0.45 },
  flyAcross: { maxCount: 4, wobbleTiles: 0.4, staggerShare: 0.5, topShare: 0.22 },
  summon: { maxCount: 3, spacingTiles: 0.8, popMs: 320, bobTiles: 0.15, liftPx: 36 },
  wings: { liftPx: 30, spreadPx: 14, flapDeg: 28, flapMs: 260, sizeTiles: 1.6 },
  crest: { liftPx: 58, bobTiles: 0.12, bobMs: 700, glowTiles: 1.1 },
} as const

const spriteOf = (context: PieceContext, x: number, y: number): Phaser.GameObjects.Image => {
  const { scene, layer, artScale } = context
  const glyph = ensureSpriteTexture(scene, layer.sprite, context.pictures)
  const image = context.track(
    scene.add
      .image(x, y, glyph.key)
      .setBlendMode(blendOf(layer))
      .setDepth(context.depth)
      .setAlpha(0)
      .setScale(layer.scale * artScale * MOTION_CONFIG.spriteScale),
  )
  if (glyph.tinted) image.setTint(context.tint)
  return image
}

const fadeOut = (context: PieceContext, target: Phaser.GameObjects.GameObject, atMs: number) => {
  const duration = Math.min(300, Math.max(80, context.layer.durationMs * 0.2))
  context.scene.tweens.add({
    targets: target,
    alpha: 0,
    delay: Math.max(0, atMs - duration),
    duration,
  })
}

const drawProjectile: PieceDrawer = (context) => {
  const { scene, layer, tileSize, artScale } = context
  const config = MOTION_CONFIG.projectile
  const total = context.budget.take('sprites', Math.min(layer.count, config.maxCount))
  const flight = layer.durationMs * (1 - config.staggerShare)
  const lift = config.bodyLiftPx * artScale
  const startY = context.anchor.y - lift
  const arc = layer.motion === 'arc' ? config.arcTiles * tileSize : 0
  for (let index = 0; index < total; index += 1) {
    const sideways = (index % 2 === 0 ? 1 : -1) * config.travelTiles * tileSize
    const end = context.toward
      ? { x: context.toward.x, y: context.toward.y - lift }
      : { x: context.anchor.x + sideways, y: startY }
    const image = spriteOf(context, context.anchor.x, startY)
    const delay = (index / Math.max(1, total)) * layer.durationMs * config.staggerShare
    scene.tweens.add({ targets: image, alpha: alphaCap(context, 1), delay, duration: 60 })
    scene.tweens.add({
      targets: image,
      x: end.x,
      y: end.y - arc,
      angle: 360 * layer.spin * (flight / 1000),
      delay,
      duration: flight,
      ease: arc > 0 ? 'Sine.easeOut' : 'Linear',
    })
    fadeOut(context, image, delay + flight)
  }
}

const drawOrbit: PieceDrawer = (context) => {
  const { scene, layer, tileSize, artScale } = context
  const config = MOTION_CONFIG.orbit
  const total = context.budget.take('sprites', Math.min(layer.count, config.maxCount))
  if (total === 0) return
  const centerY = context.anchor.y - config.bodyLiftPx * artScale
  const radius = config.radiusTiles * tileSize * layer.scale * 0.6
  const items = Array.from({ length: total }, (_, index) => {
    const image = spriteOf(context, context.anchor.x, centerY)
    scene.tweens.add({ targets: image, alpha: alphaCap(context, 1), duration: 160 })
    fadeOut(context, image, layer.durationMs)
    return { image, phase: (index / total) * Math.PI * 2 }
  })
  const turns = Math.max(0.5, Math.abs(layer.spin)) * (layer.durationMs / 1000)
  const direction = layer.spin < 0 ? -1 : 1
  context.trackTween(
    scene.tweens.addCounter({
      from: 0,
      to: 1,
      duration: layer.durationMs,
      onUpdate: (tween) => {
        const turn = tween.getValue() ?? 0
        for (const { image, phase } of items) {
          const angle = phase + direction * turn * turns * Math.PI * 2
          image.setPosition(
            context.anchor.x + Math.cos(angle) * radius,
            centerY + Math.sin(angle) * radius * config.squash,
          )
          image.setDepth(context.depth + (Math.sin(angle) > 0 ? 1 : -1))
        }
      },
    }),
  )
}

const drawRain: PieceDrawer = (context) => {
  const { scene, layer, tileSize } = context
  const config = MOTION_CONFIG.rain
  const total = context.budget.take(
    'sprites',
    scaledCount(Math.min(layer.count * 2, config.maxCount), context.factor),
  )
  const spread = config.spreadTiles * tileSize * layer.scale
  const fall = Math.max(400, layer.durationMs * config.fallShare)
  for (let index = 0; index < total; index += 1) {
    const x = context.anchor.x + (Math.random() * 2 - 1) * spread
    const top = context.anchor.y - config.heightTiles * tileSize
    const image = spriteOf(context, x, top)
    const delay = Math.random() * Math.max(0, layer.durationMs - fall)
    scene.tweens.add({ targets: image, alpha: alphaCap(context, 1), delay, duration: 120 })
    scene.tweens.add({
      targets: image,
      y: context.anchor.y - Math.random() * tileSize * 0.8,
      angle: 360 * layer.spin * (fall / 1000) * 0.3,
      delay,
      duration: fall,
      ease: layer.motion === 'fall' ? 'Quad.easeIn' : 'Linear',
    })
    fadeOut(context, image, delay + fall + 200)
  }
}

const drawDrop: PieceDrawer = (context) => {
  const { scene, layer, tileSize } = context
  const config = MOTION_CONFIG.drop
  const total = context.budget.take('sprites', Math.min(layer.count, config.maxCount))
  for (let index = 0; index < total; index += 1) {
    const x = context.anchor.x + (index - (total - 1) / 2) * config.spacingTiles * tileSize
    const image = spriteOf(context, x, context.anchor.y - config.heightTiles * tileSize)
    const delay = (index / Math.max(1, total)) * layer.durationMs * 0.3
    scene.tweens.add({ targets: image, alpha: alphaCap(context, 1), delay, duration: 100 })
    scene.tweens.add({
      targets: image,
      y: context.anchor.y - tileSize * 0.4,
      delay,
      duration: layer.durationMs * config.fallShare,
      ease: 'Bounce.easeOut',
    })
    fadeOut(context, image, layer.durationMs)
  }
}

const drawFlyAcross: PieceDrawer = (context) => {
  const { scene, layer, tileSize } = context
  const config = MOTION_CONFIG.flyAcross
  const view = scene.cameras.main.worldView
  const total = context.budget.take('sprites', Math.min(layer.count, config.maxCount))
  const flight = layer.durationMs * (1 - config.staggerShare)
  for (let index = 0; index < total; index += 1) {
    const leftToRight = layer.spin >= 0
    const y = view.y + view.height * config.topShare + index * tileSize * 0.9
    const image = spriteOf(context, leftToRight ? view.x - tileSize : view.right + tileSize, y)
    if (!leftToRight) image.setFlipX(true)
    const delay = (index / Math.max(1, total)) * layer.durationMs * config.staggerShare
    scene.tweens.add({ targets: image, alpha: alphaCap(context, 1), delay, duration: 100 })
    scene.tweens.add({
      targets: image,
      x: leftToRight ? view.right + tileSize : view.x - tileSize,
      delay,
      duration: flight,
      ease: 'Sine.easeInOut',
    })
    scene.tweens.add({
      targets: image,
      y: y - config.wobbleTiles * tileSize,
      delay,
      duration: Math.max(200, flight / 4),
      yoyo: true,
      repeat: 3,
      ease: 'Sine.easeInOut',
    })
    fadeOut(context, image, delay + flight + 100)
  }
}

const drawSummon: PieceDrawer = (context) => {
  const { scene, layer, tileSize, artScale } = context
  const config = MOTION_CONFIG.summon
  const total = context.budget.take('sprites', Math.min(layer.count, config.maxCount))
  for (let index = 0; index < total; index += 1) {
    const x = context.anchor.x + (index - (total - 1) / 2) * config.spacingTiles * tileSize
    const y = context.anchor.y - config.liftPx * artScale
    const image = spriteOf(context, x, y)
    const size = image.scale
    image.setScale(size * 0.2)
    scene.tweens.add({ targets: image, alpha: alphaCap(context, 1), duration: config.popMs })
    scene.tweens.add({ targets: image, scale: size, duration: config.popMs, ease: 'Back.easeOut' })
    scene.tweens.add({
      targets: image,
      y: y - config.bobTiles * tileSize,
      delay: config.popMs,
      duration: 420,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    })
    fadeOut(context, image, layer.durationMs)
  }
}

const drawWings: PieceDrawer = (context) => {
  const { scene, layer, tileSize, artScale } = context
  const config = MOTION_CONFIG.wings
  if (context.budget.take('sprites', 2) < 2) return
  const glyph = ensureSpriteTexture(
    scene,
    layer.sprite === 'none' ? 'feather' : layer.sprite,
    context.pictures,
  )
  const size = (config.sizeTiles * tileSize * layer.scale) / 32
  const y = context.anchor.y - config.liftPx * artScale
  const flaps = Math.max(1, Math.floor(layer.durationMs / (config.flapMs * 2)))
  for (const side of [-1, 1] as const) {
    const wing = context.track(
      scene.add
        .image(context.anchor.x + side * config.spreadPx * artScale, y, glyph.key)
        .setOrigin(side === 1 ? 0.1 : 0.9, 0.9)
        .setFlipX(side === -1)
        .setBlendMode(blendOf(layer))
        .setDepth(context.depth - 1)
        .setAlpha(0)
        .setScale(size, size * 1.4)
        .setAngle(side * 55),
    )
    if (glyph.tinted) wing.setTint(context.tint)
    scene.tweens.add({ targets: wing, alpha: alphaCap(context, 0.95), duration: 220 })
    scene.tweens.add({
      targets: wing,
      angle: side * (55 - config.flapDeg),
      duration: config.flapMs,
      yoyo: true,
      repeat: flaps - 1,
      ease: 'Sine.easeInOut',
    })
    fadeOut(context, wing, layer.durationMs)
  }
}

const drawCrest: PieceDrawer = (context) => {
  const { scene, layer, tileSize, artScale } = context
  const config = MOTION_CONFIG.crest
  if (context.budget.take('sprites', 2) < 2) return
  const y = context.anchor.y - config.liftPx * artScale
  const glow = context.track(
    scene.add
      .image(context.anchor.x, y, ensureGlowTexture(scene))
      .setTint(context.tint)
      .setBlendMode('ADD')
      .setDepth(context.depth)
      .setAlpha(0)
      .setScale((config.glowTiles * tileSize * layer.scale) / 64),
  )
  const icon = spriteOf(context, context.anchor.x, y)
  const bob = {
    y: y - config.bobTiles * tileSize,
    duration: config.bobMs,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  }
  for (const target of [glow, icon]) {
    scene.tweens.add({ targets: target, alpha: alphaCap(context, 0.9), duration: 260 })
    scene.tweens.add({ targets: target, ...bob })
    fadeOut(context, target, layer.durationMs)
  }
}

const MOTION_DRAWERS: Readonly<Partial<Record<FxLayer['piece'], PieceDrawer>>> = {
  projectile: drawProjectile,
  orbit: drawOrbit,
  rain: drawRain,
  drop: drawDrop,
  flyAcross: drawFlyAcross,
  summon: drawSummon,
  wings: drawWings,
  crest: drawCrest,
}

export { MOTION_DRAWERS }
