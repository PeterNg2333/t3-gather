import type { FxLayer } from '@/shared/lobby/fx/fx.types.ts'
import {
  ensureBoltTexture,
  ensureCrackTexture,
  ensureOrbTexture,
  ensureSlashTexture,
  ensureSpikeTexture,
  ensureSpiralTexture,
  IMPACT_SIZE,
} from './fx-impact-sprite.helper.ts'
import { alphaCap, blendOf, type PieceContext, type PieceDrawer } from './fx-piece.types.ts'
import { ensureGlowTexture, ensureRingTexture } from './fx-sprite.helper.ts'
import { addImage, fadeAt, type Image } from './fx-piece-kit.helper.ts'

const IMPACT_CONFIG = {
  bodyLiftPx: 22,
  crack: { maxCount: 3, sizeTiles: 3, squash: 0.5, openMs: 180, fadeShare: 0.4 },
  slash: { maxCount: 6, lengthTiles: 2.6, drawMs: 120, holdMs: 260, gapMaxMs: 140 },
  vortex: { maxCount: 8, minCount: 3, baseTiles: 0.9, growTiles: 0.35, stepPx: 14, squash: 0.35 },
  swirl: { maxCount: 2, sizeTiles: 3, squash: 0.5, popMs: 240 },
  orb: { sizeTiles: 1.6, popMs: 260, pulseMs: 380 },
  eruption: { maxCount: 10, lineTiles: 4, ringTiles: 1.3, sizeTiles: 1.2, riseMs: 160 },
  lightning: { maxCount: 4, spreadTiles: 0.8, heightTiles: 6, flickerMs: 60 },
} as const

const drawGroundCrack: PieceDrawer = (context) => {
  const { scene, layer, tileSize } = context
  const config = IMPACT_CONFIG.crack
  const total = context.budget.take('sprites', Math.min(layer.count, config.maxCount))
  const size = (config.sizeTiles * tileSize * layer.scale) / IMPACT_SIZE.crack
  for (let index = 0; index < total; index += 1) {
    const holder = context.track(
      scene.add
        .container(context.anchor.x, context.anchor.y)
        .setDepth(context.depth)
        .setScale(1, config.squash),
    )
    const crack = scene.add
      .image(0, 0, ensureCrackTexture(scene))
      .setTint(context.tint)
      .setBlendMode(blendOf(layer))
      .setAngle(index * (360 / Math.max(1, total)) + Math.random() * 40)
      .setScale(size * 0.2 * (1 - index * 0.15))
    holder.add(crack)
    const delay = index * Math.min(120, layer.durationMs * 0.15)
    scene.tweens.add({
      targets: crack,
      scale: size * (1 - index * 0.15),
      delay,
      duration: config.openMs,
      ease: 'Expo.easeOut',
    })
    scene.tweens.add({
      targets: holder,
      alpha: { from: 0, to: alphaCap(context, 1) },
      delay,
      duration: 60,
    })
    scene.tweens.add({
      targets: holder,
      alpha: 0,
      delay: layer.durationMs * (1 - config.fadeShare),
      duration: layer.durationMs * config.fadeShare,
    })
  }
}

const drawSlash: PieceDrawer = (context) => {
  const { scene, layer, tileSize, artScale } = context
  const config = IMPACT_CONFIG.slash
  const total = context.budget.take('sprites', Math.min(layer.count, config.maxCount))
  const length = (config.lengthTiles * tileSize * layer.scale) / IMPACT_SIZE.slash.width
  const y = context.anchor.y - IMPACT_CONFIG.bodyLiftPx * artScale
  const gap = Math.min(config.gapMaxMs, (layer.durationMs * 0.6) / Math.max(1, total))
  for (let index = 0; index < total; index += 1) {
    const even = layer.motion === 'sweep' || layer.motion === 'line'
    const angle = even
      ? -50 + (index / Math.max(1, total - 1)) * 100
      : (Math.random() - 0.5) * 140 + (index % 2) * 180
    const slash = addImage(context, context.anchor.x, y, ensureSlashTexture(scene))
      .setAngle(angle)
      .setScale(length * 0.15, length)
    const delay = index * gap
    scene.tweens.add({ targets: slash, alpha: alphaCap(context, 1), delay, duration: 40 })
    scene.tweens.add({
      targets: slash,
      scaleX: length,
      delay,
      duration: config.drawMs,
      ease: 'Cubic.easeOut',
    })
    scene.tweens.add({
      targets: slash,
      alpha: 0,
      scaleY: length * 0.3,
      delay: delay + config.drawMs + config.holdMs,
      duration: 220,
    })
  }
}

const drawVortex: PieceDrawer = (context) => {
  const { scene, layer, tileSize, artScale } = context
  const config = IMPACT_CONFIG.vortex
  const wanted = Math.max(config.minCount, Math.min(layer.count, config.maxCount))
  const total = context.budget.take('sprites', wanted)
  const ringPx = 64
  const spinMs = Math.max(160, 600 / Math.max(0.5, Math.abs(layer.spin)))
  const columnPx = total * config.stepPx * artScale * layer.scale
  if (total > 0 && context.budget.take('sprites', 1) > 0) {
    const core = context.track(
      scene.add
        .image(context.anchor.x, context.anchor.y - columnPx / 2, ensureGlowTexture(scene))
        .setTint(context.tint)
        .setBlendMode('ADD')
        .setDepth(context.depth - 1)
        .setAlpha(0)
        .setScale((tileSize * layer.scale * 1.4) / ringPx, (columnPx * 1.3) / ringPx),
    )
    scene.tweens.add({ targets: core, alpha: alphaCap(context, 0.55), duration: 200 })
    fadeAt(context, core, layer.durationMs)
  }
  for (let index = 0; index < total; index += 1) {
    const width = ((config.baseTiles + index * config.growTiles) * tileSize * layer.scale) / ringPx
    const y = context.anchor.y - index * config.stepPx * artScale * layer.scale
    const ring = addImage(context, context.anchor.x, y, ensureRingTexture(scene)).setScale(
      width,
      width * config.squash,
    )
    const delay = index * 50
    scene.tweens.add({
      targets: ring,
      alpha: alphaCap(context, 0.95 - index * 0.06),
      delay,
      duration: 160,
    })
    scene.tweens.add({
      targets: ring,
      x: context.anchor.x + (index % 2 === 0 ? 1 : -1) * tileSize * 0.12 * (1 + index * 0.3),
      duration: spinMs,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    })
    if (layer.motion === 'rise')
      scene.tweens.add({ targets: ring, y: y - tileSize, duration: layer.durationMs })
    fadeAt(context, ring, layer.durationMs)
  }
}

const drawSwirl: PieceDrawer = (context) => {
  const { scene, layer, tileSize } = context
  const config = IMPACT_CONFIG.swirl
  const total = context.budget.take('sprites', Math.min(layer.count, config.maxCount))
  const size = (config.sizeTiles * tileSize * layer.scale) / IMPACT_SIZE.spiral
  const turns = Math.max(1, Math.abs(layer.spin) * (layer.durationMs / 1000))
  const direction = layer.spin < 0 ? -1 : 1
  for (let index = 0; index < total; index += 1) {
    const holder = context.track(
      scene.add
        .container(context.anchor.x, context.anchor.y)
        .setDepth(context.depth)
        .setScale(1, config.squash)
        .setAlpha(0),
    )
    const share = index === 0 ? 1 : 0.6
    const spiral = scene.add
      .image(0, 0, ensureSpiralTexture(scene))
      .setTint(context.tint)
      .setBlendMode(blendOf(layer))
      .setScale(size * share * 0.3)
    holder.add(spiral)
    scene.tweens.add({ targets: holder, alpha: alphaCap(context, 1), duration: config.popMs })
    scene.tweens.add({
      targets: spiral,
      scale: size * share,
      duration: config.popMs,
      ease: 'Back.easeOut',
    })
    scene.tweens.add({
      targets: spiral,
      angle: 360 * turns * direction * (index === 0 ? 1 : -1.4),
      duration: layer.durationMs,
      ease: 'Sine.easeIn',
    })
    fadeAt(context, holder, layer.durationMs)
  }
}

const drawOrb: PieceDrawer = (context) => {
  const { scene, layer, tileSize, artScale } = context
  const config = IMPACT_CONFIG.orb
  const granted = context.budget.take('sprites', 2)
  if (granted === 0) return
  const size = (config.sizeTiles * tileSize * layer.scale) / IMPACT_SIZE.orb
  const y = context.anchor.y - IMPACT_CONFIG.bodyLiftPx * artScale
  const orb = addImage(context, context.anchor.x, y, ensureOrbTexture(scene)).setScale(size * 0.2)
  const parts: Image[] = [orb]
  if (granted > 1) {
    const rim = context.track(
      scene.add
        .image(context.anchor.x, y, ensureGlowTexture(scene))
        .setTint(layer.blend === 'normal' ? 0xffffff : context.tint)
        .setBlendMode('ADD')
        .setDepth(context.depth - 1)
        .setAlpha(0)
        .setScale(size * 0.3),
    )
    parts.push(rim)
  }
  parts.forEach((part, index) => {
    const target = index === 0 ? size : (size * IMPACT_SIZE.orb * 1.35) / 64
    scene.tweens.add({
      targets: part,
      alpha: alphaCap(context, index === 0 ? 0.95 : 0.5),
      duration: config.popMs,
    })
    scene.tweens.add({ targets: part, scale: target, duration: config.popMs, ease: 'Back.easeOut' })
    scene.tweens.add({
      targets: part,
      scale: target * 1.06,
      delay: config.popMs,
      duration: config.pulseMs,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    })
    fadeAt(context, part, layer.durationMs)
  })
}

const eruptionPoints = (context: PieceContext, total: number): { x: number; y: number }[] => {
  const { layer, tileSize, anchor, toward } = context
  const config = IMPACT_CONFIG.eruption
  if (layer.motion === 'orbit' || layer.motion === 'pulse' || layer.motion === 'spiral') {
    const radius = config.ringTiles * tileSize * layer.scale
    return Array.from({ length: total }, (_, index) => {
      const angle = (index / total) * Math.PI * 2
      return {
        x: anchor.x + Math.cos(angle) * radius,
        y: anchor.y + Math.sin(angle) * radius * 0.5,
      }
    })
  }
  const aimed = toward && Math.hypot(toward.x - anchor.x, toward.y - anchor.y) > tileSize
  const end = aimed
    ? toward
    : {
        x: anchor.x + (layer.spin < 0 ? -1 : 1) * config.lineTiles * tileSize * layer.scale,
        y: anchor.y,
      }
  return Array.from({ length: total }, (_, index) => {
    const share = (index + 1) / total
    return {
      x: anchor.x + (end.x - anchor.x) * share + (Math.random() - 0.5) * tileSize * 0.3,
      y: anchor.y + (end.y - anchor.y) * share + (Math.random() - 0.5) * tileSize * 0.2,
    }
  })
}

const drawEruption: PieceDrawer = (context) => {
  const { scene, layer, tileSize } = context
  const config = IMPACT_CONFIG.eruption
  const total = context.budget.take('sprites', Math.min(Math.max(3, layer.count), config.maxCount))
  if (total === 0) return
  const size = (config.sizeTiles * tileSize * layer.scale) / IMPACT_SIZE.spike.height
  const step = Math.min(90, (layer.durationMs * 0.4) / total)
  eruptionPoints(context, total).forEach((point, index) => {
    const spike = addImage(context, point.x, point.y, ensureSpikeTexture(scene))
      .setOrigin(0.5, 1)
      .setScale(size * (0.8 + Math.random() * 0.4), 0.05)
    const delay = index * step
    const height = size * (0.85 + Math.random() * 0.5)
    scene.tweens.add({ targets: spike, alpha: alphaCap(context, 1), delay, duration: 50 })
    scene.tweens.add({
      targets: spike,
      scaleY: height,
      delay,
      duration: config.riseMs,
      ease: 'Back.easeOut',
    })
    scene.tweens.add({
      targets: spike,
      scaleY: height * 0.3,
      alpha: 0,
      delay: delay + Math.max(config.riseMs, layer.durationMs * 0.45),
      duration: Math.max(120, layer.durationMs * 0.3),
    })
  })
}

const drawLightning: PieceDrawer = (context) => {
  const { scene, layer, tileSize } = context
  const config = IMPACT_CONFIG.lightning
  const total = context.budget.take('sprites', Math.min(layer.count, config.maxCount))
  const height = (config.heightTiles * tileSize) / IMPACT_SIZE.bolt.height
  const width = (layer.scale * tileSize * 1.2) / IMPACT_SIZE.bolt.width
  for (let index = 0; index < total; index += 1) {
    const offset = index === 0 ? 0 : (Math.random() - 0.5) * 2 * config.spreadTiles * tileSize
    const bolt = addImage(
      context,
      context.anchor.x + offset,
      context.anchor.y,
      ensureBoltTexture(scene),
    )
      .setOrigin(0.5, 1)
      .setScale(width * (Math.random() < 0.5 ? -1 : 1), height)
    const delay = index * Math.min(140, (layer.durationMs * 0.5) / Math.max(1, total))
    scene.tweens.add({
      targets: bolt,
      alpha: { from: alphaCap(context, 1), to: alphaCap(context, 0.35) },
      delay,
      duration: config.flickerMs,
      yoyo: true,
      repeat: context.reduced ? 0 : 3,
    })
    fadeAt(context, bolt, layer.durationMs)
  }
}

const IMPACT_DRAWERS: Readonly<Partial<Record<FxLayer['piece'], PieceDrawer>>> = {
  groundCrack: drawGroundCrack,
  slash: drawSlash,
  vortex: drawVortex,
  swirl: drawSwirl,
  orb: drawOrb,
  eruption: drawEruption,
  lightning: drawLightning,
}

export { IMPACT_DRAWERS }
