import { scaledCount } from './fx-timeline.helper.ts'
import type { FxLayer } from '@/shared/lobby/fx/fx.types.ts'
import { FIELD_DRAWERS } from './fx-field-piece.registry.ts'
import { IMPACT_DRAWERS } from './fx-impact-piece.registry.ts'
import { STRIKE_DRAWERS } from './fx-strike-piece.registry.ts'
import { WHIMSY_DRAWERS } from './fx-whimsy-piece.registry.ts'
import { MOTION_DRAWERS } from './fx-motion-piece.registry.ts'
import { alphaCap, blendOf, type PieceContext, type PieceDrawer } from './fx-piece.types.ts'
import {
  ensureBurstTexture,
  ensureCircleTexture,
  ensureGlowTexture,
  ensurePillarTexture,
  ensureRingTexture,
  ensureSphereTexture,
  ensureTwinkleTexture,
  SPRITE,
} from './fx-sprite.helper.ts'

const PIECE_CONFIG = {
  pillar: { spacingPx: 20, growShare: 0.3, fadeStartShare: 0.6, maxCount: 3 },
  ring: { squash: 0.4, maxCount: 5, riseTiles: 2 },
  circle: { sizeShare: 0.75, popMs: 280, innerShare: 0.55 },
  burst: {
    raysPerCount: 4,
    speedMin: 60,
    speedMax: 160,
    lifespanMs: 500,
    bodyLiftPx: 22,
    popShare: 0.35,
  },
  sparkle: { radiusTiles: 1.1, riseTiles: 0.8, twinkleMs: 260 },
  aura: {
    sizeTiles: 1.5,
    sinkShare: 0.08,
    pulseMs: 500,
    minAlpha: 0.45,
    maxAlpha: 0.85,
    breathe: 1.04,
    shadowSquash: 0.3,
    shadowAlpha: 0.35,
  },
} as const

const drawPillar: PieceDrawer = (context) => {
  const { scene, layer, artScale } = context
  const config = PIECE_CONFIG.pillar
  const total = context.budget.take('sprites', Math.min(layer.count, config.maxCount))
  const texture = ensurePillarTexture(scene)
  const targetScale = layer.scale * artScale * 1.4
  for (let index = 0; index < total; index += 1) {
    const offset = (index - (total - 1) / 2) * config.spacingPx * layer.scale * artScale
    const pillar = context.track(
      scene.add
        .image(context.anchor.x + offset, context.anchor.y, texture)
        .setOrigin(0.5, 1)
        .setTint(context.tint)
        .setBlendMode(blendOf(layer))
        .setDepth(context.depth)
        .setAlpha(alphaCap(context, 1))
        .setScale(layer.scale * artScale, 0.05),
    )
    scene.tweens.add({
      targets: pillar,
      scaleY: targetScale,
      duration: layer.durationMs * config.growShare,
      ease: 'Quad.easeOut',
    })
    scene.tweens.add({
      targets: pillar,
      alpha: 0,
      delay: layer.durationMs * config.fadeStartShare,
      duration: layer.durationMs * (1 - config.fadeStartShare),
    })
  }
}

const drawRingHalo: PieceDrawer = (context) => {
  const { scene, layer, artScale } = context
  const config = PIECE_CONFIG.ring
  const total = context.budget.take('sprites', Math.min(layer.count, config.maxCount))
  const texture = ensureRingTexture(scene)
  const ringMs = layer.durationMs * 0.6
  const rises = layer.motion === 'rise' || layer.motion === 'fall'
  const squash = rises ? config.squash : 1
  for (let index = 0; index < total; index += 1) {
    const delay = (index / Math.max(1, total)) * layer.durationMs * 0.4
    const baseScale = layer.scale * artScale
    const ring = context.track(
      scene.add
        .image(context.anchor.x, context.anchor.y, texture)
        .setTint(context.tint)
        .setBlendMode(blendOf(layer))
        .setDepth(context.depth)
        .setAlpha(0)
        .setScale(baseScale * 0.4, baseScale * 0.4 * squash),
    )
    scene.tweens.add({
      targets: ring,
      alpha: { from: alphaCap(context, 0.95), to: 0 },
      scaleX: baseScale * 1.1,
      scaleY: baseScale * 1.1 * squash,
      y: rises ? context.anchor.y - config.riseTiles * context.tileSize * layer.scale : ring.y,
      delay,
      duration: ringMs,
      ease: 'Sine.easeOut',
    })
  }
}

const drawMagicCircle: PieceDrawer = (context) => {
  const { scene, layer, artScale } = context
  const config = PIECE_CONFIG.circle
  const layers = [
    { share: 1, direction: 1 },
    { share: config.innerShare, direction: -1 },
  ]
  const granted = context.budget.take('sprites', layers.length)
  const container = context.track(
    scene.add.container(context.anchor.x, context.anchor.y).setDepth(context.depth).setAlpha(0),
  )
  const size = layer.scale * artScale * config.sizeShare
  layers.slice(0, granted).forEach((entry, index) => {
    const image = scene.add
      .image(0, 0, ensureCircleTexture(scene, index === 0 ? layer.motif : 'runes'))
      .setTint(context.tint)
      .setBlendMode(blendOf(layer))
      .setScale(size * entry.share * 0.2)
    container.add(image)
    scene.tweens.add({
      targets: image,
      scale: size * entry.share,
      duration: config.popMs,
      ease: 'Back.easeOut',
    })
    scene.tweens.add({
      targets: image,
      angle: 360 * layer.spin * entry.direction * (layer.durationMs / 1000),
      duration: layer.durationMs,
      ease: 'Linear',
    })
  })
  scene.tweens.add({
    targets: container,
    alpha: alphaCap(context, 1),
    duration: config.popMs,
  })
  scene.tweens.add({
    targets: container,
    alpha: 0,
    delay: Math.max(config.popMs, layer.durationMs - Math.min(500, layer.durationMs * 0.3)),
    duration: Math.min(500, layer.durationMs * 0.3),
  })
}

const drawBurst: PieceDrawer = (context) => {
  const { scene, layer, artScale } = context
  const config = PIECE_CONFIG.burst
  const y = context.anchor.y - config.bodyLiftPx * artScale
  if (context.budget.take('sprites', 1) > 0) {
    const flash = context.track(
      scene.add
        .image(context.anchor.x, y, ensureBurstTexture(scene))
        .setTint(context.tint)
        .setBlendMode(blendOf(layer))
        .setDepth(context.depth)
        .setAlpha(alphaCap(context, 1))
        .setScale(layer.scale * artScale * 0.2),
    )
    scene.tweens.add({
      targets: flash,
      scale: layer.scale * artScale * 1.1,
      duration: layer.durationMs * config.popShare,
      ease: 'Back.easeOut',
    })
    scene.tweens.add({
      targets: flash,
      alpha: 0,
      delay: layer.durationMs * config.popShare,
      duration: layer.durationMs * (1 - config.popShare),
    })
  }
  const rays = context.budget.take(
    'particles',
    scaledCount(layer.count * config.raysPerCount, context.factor),
  )
  if (rays > 0 && context.budget.take('emitters', 1) > 0) {
    const emitter = context.track(
      scene.add.particles(context.anchor.x, y, ensureTwinkleTexture(scene), {
        speed: { min: config.speedMin * artScale, max: config.speedMax * artScale * layer.scale },
        lifespan: config.lifespanMs,
        scale: { start: artScale * 0.9, end: 0 },
        tint: context.tint,
        blendMode: blendOf(layer),
        emitting: false,
      }),
    )
    emitter.setDepth(context.depth)
    emitter.explode(rays)
  }
}

const drawSparkle: PieceDrawer = (context) => {
  const { scene, layer, artScale, tileSize } = context
  const config = PIECE_CONFIG.sparkle
  const total = context.budget.take('sprites', scaledCount(layer.count, context.factor))
  const texture = ensureTwinkleTexture(scene)
  const radius = config.radiusTiles * tileSize * layer.scale
  for (let index = 0; index < total; index += 1) {
    const angle = Math.random() * Math.PI * 2
    const distance = Math.sqrt(Math.random()) * radius
    const startY = context.anchor.y - 20 * artScale + Math.sin(angle) * distance * 0.6
    const star = context.track(
      scene.add
        .image(context.anchor.x + Math.cos(angle) * distance, startY, texture)
        .setTint(context.tint)
        .setBlendMode(blendOf(layer))
        .setDepth(context.depth)
        .setAlpha(0)
        .setScale(artScale * (0.6 + Math.random() * 0.9)),
    )
    scene.tweens.add({
      targets: star,
      alpha: alphaCap(context, 1),
      y: layer.motion === 'rise' ? startY - config.riseTiles * tileSize : startY,
      delay: Math.random() * layer.durationMs * 0.6,
      duration: config.twinkleMs,
      yoyo: true,
      ease: 'Sine.easeInOut',
    })
  }
}

const drawAura: PieceDrawer = (context) => {
  const { scene, layer, tileSize, anchor } = context
  const config = PIECE_CONFIG.aura
  const granted = context.budget.take('sprites', 2)
  if (granted === 0) return
  const diameter = config.sizeTiles * tileSize * layer.scale
  const fadeDelay = Math.max(0, layer.durationMs - 300)
  if (granted > 1) {
    const glowScale = diameter / SPRITE.glow
    const shadow = context.track(
      scene.add
        .image(anchor.x, anchor.y, ensureGlowTexture(scene))
        .setTint(context.tint)
        .setBlendMode(blendOf(layer))
        .setDepth(context.depth)
        .setAlpha(alphaCap(context, config.shadowAlpha))
        .setScale(glowScale, glowScale * config.shadowSquash),
    )
    scene.tweens.add({ targets: shadow, alpha: 0, delay: fadeDelay, duration: 300 })
  }
  const scale = diameter / SPRITE.sphere
  const sphere = context.track(
    scene.add
      .image(anchor.x, anchor.y - diameter * (0.5 - config.sinkShare), ensureSphereTexture(scene))
      .setTint(context.tint)
      .setBlendMode(blendOf(layer))
      .setDepth(context.depth)
      .setAlpha(0)
      .setScale(scale),
  )
  const pulses = Math.max(1, Math.floor(layer.durationMs / (config.pulseMs * 2)))
  scene.tweens.add({
    targets: sphere,
    alpha: { from: config.minAlpha, to: alphaCap(context, config.maxAlpha) },
    scale: context.reduced ? scale : scale * config.breathe,
    duration: config.pulseMs,
    yoyo: true,
    repeat: pulses - 1,
    ease: 'Sine.easeInOut',
  })
  scene.tweens.add({ targets: sphere, alpha: 0, delay: fadeDelay, duration: 300 })
}

const PIECE_DRAWERS: Readonly<Partial<Record<FxLayer['piece'], PieceDrawer>>> = {
  pillar: drawPillar,
  ringHalo: drawRingHalo,
  magicCircle: drawMagicCircle,
  burst: drawBurst,
  sparkle: drawSparkle,
  aura: drawAura,
  ...MOTION_DRAWERS,
  ...IMPACT_DRAWERS,
  ...STRIKE_DRAWERS,
  ...FIELD_DRAWERS,
  ...WHIMSY_DRAWERS,
}

const drawerFor = (piece: FxLayer['piece']): PieceDrawer => PIECE_DRAWERS[piece] ?? drawSparkle

export { drawerFor, PIECE_DRAWERS }
export type { PieceContext, PieceDrawer }
