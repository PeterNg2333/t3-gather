import type { FxLayer } from '@/shared/lobby/fx/fx.types.ts'
import {
  addImage,
  aimEnd,
  bodyY,
  fadeAt,
  fadeIn,
  groundImage,
  ringPoints,
  usesRing,
  type Point,
} from './fx-piece-kit.helper.ts'
import { alphaCap, type PieceContext, type PieceDrawer } from './fx-piece.types.ts'
import { ensureSmokeTexture } from './fx-field-sprite.helper.ts'
import { ensureBurstTexture, ensureGlowTexture } from './fx-sprite.helper.ts'
import {
  ensureBeamTexture,
  ensureBladeTexture,
  ensureClawTexture,
  ensureConeTexture,
  ensureCrossTexture,
  ensureFissureTexture,
  ensureMeteorTexture,
  ensureShardTexture,
  ensureShockTexture,
  STRIKE_SIZE,
} from './fx-strike-sprite.helper.ts'

const STRIKE_CONFIG = {
  shockwave: { maxCount: 3, sizeTiles: 4 },
  beam: { reachTiles: 5, growMs: 140, thickness: 1.2 },
  meteor: { maxCount: 5, heightTiles: 6, spreadTiles: 1.2, sizeTiles: 3.2 },
  spikes: { maxCount: 10, ringTiles: 1.2, sizeTiles: 1.3, riseMs: 140 },
  cross: { maxCount: 2, sizeTiles: 2.6, popMs: 160 },
  cone: { reachTiles: 3, popMs: 180 },
  claw: { maxCount: 3, sizeTiles: 1.6, drawMs: 90 },
  blades: { maxCount: 8, ringTiles: 1.1, heightTiles: 4, sizeTiles: 1.4 },
  fissure: { reachTiles: 5, openMs: 320 },
  explosion: { maxCount: 8, sizeTiles: 2.4, flyTiles: 1.4 },
} as const

const angleTo = (from: Point, to: Point): number => Math.atan2(to.y - from.y, to.x - from.x)

const drawShockwave: PieceDrawer = (context) => {
  const { scene, layer, tileSize } = context
  const config = STRIKE_CONFIG.shockwave
  const total = context.budget.take('sprites', Math.min(layer.count, config.maxCount))
  const size = (config.sizeTiles * tileSize * layer.scale) / STRIKE_SIZE.shock
  const waveMs = Math.max(300, (layer.durationMs * 0.7) / Math.max(1, total))
  for (let index = 0; index < total; index += 1) {
    const { holder, image } = groundImage(context, ensureShockTexture(scene))
    image.setScale(size * 0.1)
    const delay = index * waveMs * 0.8
    scene.tweens.add({
      targets: holder,
      alpha: { from: alphaCap(context, 1), to: 0 },
      delay,
      duration: waveMs,
      ease: 'Quad.easeIn',
    })
    scene.tweens.add({
      targets: image,
      scale: size,
      delay,
      duration: waveMs,
      ease: 'Cubic.easeOut',
    })
  }
}

const drawBeam: PieceDrawer = (context) => {
  const { scene, layer, tileSize } = context
  const config = STRIKE_CONFIG.beam
  if (context.budget.take('sprites', 3) < 3) return
  const start = { x: context.anchor.x, y: bodyY(context) }
  const aimed = aimEnd(context, config.reachTiles)
  const end = { x: aimed.x, y: aimed.y - (context.anchor.y - start.y) }
  const length = Math.hypot(end.x - start.x, end.y - start.y)
  const thick = (config.thickness * layer.scale * tileSize) / STRIKE_SIZE.beam.height / 2
  const beam = addImage(context, start.x, start.y, ensureBeamTexture(scene))
    .setOrigin(0, 0.5)
    .setRotation(angleTo(start, end))
    .setScale(0.01, thick)
  fadeIn(context, beam)
  scene.tweens.add({
    targets: beam,
    scaleX: length / STRIKE_SIZE.beam.width,
    duration: config.growMs,
  })
  scene.tweens.add({
    targets: beam,
    scaleY: thick * 0.6,
    delay: config.growMs,
    duration: 90,
    yoyo: true,
    repeat: Math.max(0, Math.floor(layer.durationMs / 180) - 2),
  })
  fadeAt(context, beam, layer.durationMs)
  for (const point of [start, end]) {
    const glow = addImage(context, point.x, point.y, ensureGlowTexture(scene)).setScale(
      (tileSize * layer.scale) / 64,
    )
    fadeIn(context, glow, 0, 0.8)
    fadeAt(context, glow, layer.durationMs)
  }
}

const drawMeteor: PieceDrawer = (context) => {
  const { scene, layer, tileSize } = context
  const config = STRIKE_CONFIG.meteor
  const total = context.budget.take('sprites', Math.min(layer.count, config.maxCount) * 2)
  const pairs = Math.floor(total / 2)
  const side = layer.spin < 0 ? 1 : -1
  const fallMs = Math.max(260, (layer.durationMs * 0.5) / Math.max(1, Math.sqrt(pairs)))
  const size = (config.sizeTiles * tileSize * layer.scale) / STRIKE_SIZE.meteor.width
  for (let index = 0; index < pairs; index += 1) {
    const land = {
      x:
        context.anchor.x +
        (index === 0 ? 0 : (Math.random() - 0.5) * 2 * config.spreadTiles * tileSize),
      y:
        context.anchor.y +
        (index === 0 ? 0 : (Math.random() - 0.5) * config.spreadTiles * tileSize),
    }
    const from = {
      x: land.x + side * config.heightTiles * tileSize * 0.6,
      y: land.y - config.heightTiles * tileSize,
    }
    const delay = index * Math.min(180, (layer.durationMs * 0.4) / Math.max(1, pairs))
    const rock = addImage(context, from.x, from.y, ensureMeteorTexture(scene))
      .setOrigin(0.85, 0.5)
      .setRotation(angleTo(from, land))
      .setScale(size)
    fadeIn(context, rock, delay)
    scene.tweens.add({
      targets: rock,
      x: land.x,
      y: land.y,
      delay,
      duration: fallMs,
      ease: 'Quad.easeIn',
    })
    scene.tweens.add({ targets: rock, alpha: 0, delay: delay + fallMs, duration: 60 })
    const blast = addImage(context, land.x, land.y, ensureGlowTexture(scene)).setScale(0.2)
    scene.tweens.add({
      targets: blast,
      alpha: { from: alphaCap(context, 1), to: 0 },
      scale: (tileSize * 3.2 * layer.scale) / 64,
      delay: delay + fallMs,
      duration: Math.max(500, layer.durationMs * 0.35),
      ease: 'Cubic.easeOut',
    })
  }
}

const spikePoints = (context: PieceContext, total: number): Point[] => {
  const { anchor, tileSize, layer, toward } = context
  if (usesRing(context) || !toward)
    return ringPoints(anchor, total, STRIKE_CONFIG.spikes.ringTiles * tileSize * layer.scale)
  const end = aimEnd(context, 4)
  return Array.from({ length: total }, (_, index) => ({
    x: anchor.x + ((end.x - anchor.x) * (index + 1)) / total,
    y: anchor.y + ((end.y - anchor.y) * (index + 1)) / total,
  }))
}

const drawSpikes: PieceDrawer = (context) => {
  const { scene, layer, tileSize } = context
  const config = STRIKE_CONFIG.spikes
  const total = context.budget.take('sprites', Math.min(Math.max(4, layer.count), config.maxCount))
  if (total === 0) return
  const size = (config.sizeTiles * tileSize * layer.scale) / STRIKE_SIZE.shard.height
  const step = Math.min(70, (layer.durationMs * 0.3) / total)
  spikePoints(context, total).forEach((point, index) => {
    const height = size * (0.7 + Math.random() * 0.6)
    const shard = addImage(context, point.x, point.y, ensureShardTexture(scene))
      .setOrigin(0.5, 1)
      .setAngle((Math.random() - 0.5) * 30)
      .setScale(size, 0.05)
    const delay = index * step
    fadeIn(context, shard, delay)
    scene.tweens.add({
      targets: shard,
      scaleY: height,
      delay,
      duration: config.riseMs,
      ease: 'Back.easeOut',
    })
    fadeAt(context, shard, layer.durationMs)
  })
}

const drawCross: PieceDrawer = (context) => {
  const { scene, layer, tileSize } = context
  const config = STRIKE_CONFIG.cross
  const total = context.budget.take('sprites', Math.min(layer.count, config.maxCount))
  const size = (config.sizeTiles * tileSize * layer.scale) / STRIKE_SIZE.cross
  for (let index = 0; index < total; index += 1) {
    const { holder, image } = groundImage(context, ensureCrossTexture(scene))
    image.setAngle(index * 45).setScale(size * 1.6)
    const delay = index * 140
    fadeIn(context, holder, delay)
    scene.tweens.add({
      targets: image,
      scale: size,
      delay,
      duration: config.popMs,
      ease: 'Expo.easeOut',
    })
    fadeAt(context, holder, layer.durationMs)
  }
}

const drawCone: PieceDrawer = (context) => {
  const { scene, layer, tileSize } = context
  const config = STRIKE_CONFIG.cone
  if (context.budget.take('sprites', 1) === 0) return
  const start = { x: context.anchor.x, y: bodyY(context) }
  const end = aimEnd(context, config.reachTiles)
  const size = (config.reachTiles * tileSize * layer.scale) / STRIKE_SIZE.cone
  const cone = addImage(context, start.x, start.y, ensureConeTexture(scene))
    .setOrigin(0, 0.5)
    .setRotation(angleTo(context.anchor, end))
    .setScale(size * 0.2, size * 0.6)
  fadeIn(context, cone)
  scene.tweens.add({
    targets: cone,
    scaleX: size,
    scaleY: size,
    duration: config.popMs,
    ease: 'Cubic.easeOut',
  })
  fadeAt(context, cone, layer.durationMs)
}

const drawClaw: PieceDrawer = (context) => {
  const { scene, layer, tileSize } = context
  const config = STRIKE_CONFIG.claw
  const total = context.budget.take('sprites', Math.min(layer.count, config.maxCount))
  const size = (config.sizeTiles * tileSize * layer.scale) / STRIKE_SIZE.claw
  for (let index = 0; index < total; index += 1) {
    const claw = addImage(context, context.anchor.x, bodyY(context), ensureClawTexture(scene))
      .setAngle(index * 70 - 30 + (Math.random() - 0.5) * 20)
      .setScale(size, size * 0.1)
    const delay = index * 160
    fadeIn(context, claw, delay)
    scene.tweens.add({
      targets: claw,
      scaleY: size,
      delay,
      duration: config.drawMs,
      ease: 'Cubic.easeOut',
    })
    fadeAt(context, claw, Math.min(layer.durationMs, Math.max(delay + 900, layer.durationMs * 0.7)))
  }
}

const drawBlades: PieceDrawer = (context) => {
  const { scene, layer, tileSize } = context
  const config = STRIKE_CONFIG.blades
  const total = context.budget.take('sprites', Math.min(Math.max(3, layer.count), config.maxCount))
  if (total === 0) return
  const size = (config.sizeTiles * tileSize * layer.scale) / STRIKE_SIZE.blade.height
  const radius = config.ringTiles * tileSize * layer.scale
  const points = total === 1 ? [context.anchor] : ringPoints(context.anchor, total, radius)
  points.forEach((point, index) => {
    const blade = addImage(
      context,
      point.x,
      point.y - config.heightTiles * tileSize,
      ensureBladeTexture(scene),
    )
      .setOrigin(0.5, 1)
      .setScale(size)
    const delay = index * Math.min(110, (layer.durationMs * 0.4) / total)
    fadeIn(context, blade, delay)
    scene.tweens.add({ targets: blade, y: point.y + 4, delay, duration: 220, ease: 'Quad.easeIn' })
    fadeAt(context, blade, layer.durationMs)
  })
}

const drawFissure: PieceDrawer = (context) => {
  const { scene, layer } = context
  const config = STRIKE_CONFIG.fissure
  if (context.budget.take('sprites', 1) === 0) return
  const end = aimEnd(context, config.reachTiles)
  const length = Math.hypot(end.x - context.anchor.x, end.y - context.anchor.y)
  const fissure = addImage(context, context.anchor.x, context.anchor.y, ensureFissureTexture(scene))
    .setOrigin(0, 0.5)
    .setRotation(angleTo(context.anchor, end))
    .setScale(0.01, layer.scale * 1.8)
  fadeIn(context, fissure)
  scene.tweens.add({
    targets: fissure,
    scaleX: length / STRIKE_SIZE.fissure.width,
    duration: config.openMs,
    ease: 'Cubic.easeOut',
  })
  fadeAt(context, fissure, layer.durationMs)
}

const drawExplosion: PieceDrawer = (context) => {
  const { scene, layer, tileSize } = context
  const config = STRIKE_CONFIG.explosion
  const center = { x: context.anchor.x, y: bodyY(context) }
  const pieces = context.budget.take('sprites', 1 + Math.min(layer.count, config.maxCount))
  if (pieces === 0) return
  const size = (config.sizeTiles * tileSize * layer.scale) / 64
  const core = addImage(context, center.x, center.y, ensureBurstTexture(scene)).setScale(size * 0.2)
  scene.tweens.add({
    targets: core,
    scale: size * 0.7,
    alpha: { from: alphaCap(context, 1), to: 0 },
    duration: Math.max(600, layer.durationMs * 0.6),
    ease: 'Cubic.easeOut',
  })
  for (let index = 1; index < pieces; index += 1) {
    const angle = (index / (pieces - 1)) * Math.PI * 2 + Math.random() * 0.4
    const puff = addImage(context, center.x, center.y, ensureSmokeTexture(scene)).setScale(
      size * 0.25,
    )
    const reach = config.flyTiles * tileSize * layer.scale * (0.7 + Math.random() * 0.5)
    scene.tweens.add({
      targets: puff,
      x: center.x + Math.cos(angle) * reach,
      y: center.y + Math.sin(angle) * reach * 0.6,
      scale: size * 0.4,
      alpha: { from: alphaCap(context, 0.9), to: 0 },
      duration: Math.max(700, layer.durationMs * 0.75),
      ease: 'Cubic.easeOut',
    })
  }
}

const STRIKE_DRAWERS: Readonly<Partial<Record<FxLayer['piece'], PieceDrawer>>> = {
  shockwave: drawShockwave,
  beam: drawBeam,
  meteor: drawMeteor,
  spikes: drawSpikes,
  cross: drawCross,
  cone: drawCone,
  claw: drawClaw,
  blades: drawBlades,
  fissure: drawFissure,
  explosion: drawExplosion,
}

export { STRIKE_DRAWERS }
