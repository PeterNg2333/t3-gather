import type { FxLayer } from '@/shared/lobby/fx/fx.types.ts'
import {
  ensureCrestTexture,
  ensureHexTexture,
  ensureLinkTexture,
  ensurePortalTexture,
  ensurePuddleTexture,
  ensureRaysTexture,
  ensureSmokeTexture,
  ensureVineTexture,
  ensureWispTexture,
  FIELD_SIZE,
} from './fx-field-sprite.helper.ts'
import { addImage, aimEnd, bodyY, fadeAt, fadeIn, ringPoints } from './fx-piece-kit.helper.ts'
import { alphaCap, type PieceDrawer } from './fx-piece.types.ts'
import { ensureGlowTexture, ensureTwinkleTexture } from './fx-sprite.helper.ts'

const FIELD_CONFIG = {
  puddle: { sizeTiles: 3, popMs: 260 },
  chains: { maxCount: 4, links: 5, reachTiles: 2, linkStepMs: 45 },
  barrier: { sizeTiles: 2, popMs: 220, shimmerMs: 300 },
  implode: { maxCount: 12, ringTiles: 2.2, pullShare: 0.55 },
  vines: { maxCount: 6, ringTiles: 0.8, sizeTiles: 1.8, growMs: 320 },
  smoke: { maxCount: 8, spreadTiles: 1, riseTiles: 1.2, sizeTiles: 1.8 },
  rays: { heightTiles: 5, widthTiles: 4, pulseMs: 420 },
  portal: { sizeTiles: 2.4, openMs: 260 },
  wave: { maxCount: 3, reachTiles: 4, sizeTiles: 3.2 },
  wisps: { maxCount: 8, ringTiles: 1.1, bobTiles: 0.3 },
} as const

const drawPuddle: PieceDrawer = (context) => {
  const { scene, layer, tileSize } = context
  const config = FIELD_CONFIG.puddle
  if (context.budget.take('sprites', 1) === 0) return
  const size = (config.sizeTiles * tileSize * layer.scale) / FIELD_SIZE.puddle.width
  const puddle = addImage(
    context,
    context.anchor.x,
    context.anchor.y,
    ensurePuddleTexture(scene),
  ).setScale(size * 0.2)
  fadeIn(context, puddle, 0, 0.85)
  scene.tweens.add({ targets: puddle, scale: size, duration: config.popMs, ease: 'Back.easeOut' })
  scene.tweens.add({
    targets: puddle,
    scaleX: size * 1.05,
    delay: config.popMs,
    duration: 500,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  })
  fadeAt(context, puddle, layer.durationMs)
}

const drawChains: PieceDrawer = (context) => {
  const { scene, layer, tileSize } = context
  const config = FIELD_CONFIG.chains
  const chains = Math.floor(
    context.budget.take('sprites', Math.min(layer.count, config.maxCount) * config.links) /
      config.links,
  )
  const target = { x: context.anchor.x, y: bodyY(context) }
  const starts = ringPoints(target, chains, config.reachTiles * tileSize * layer.scale, 0.6)
  starts.forEach((start, chain) => {
    const rotation = Math.atan2(target.y - start.y, target.x - start.x) + Math.PI / 2
    for (let link = 0; link < config.links; link += 1) {
      const share = link / config.links
      const piece = addImage(
        context,
        start.x + (target.x - start.x) * share,
        start.y + (target.y - start.y) * share,
        ensureLinkTexture(scene),
      )
        .setRotation(rotation + (link % 2) * (Math.PI / 2) * 0.2)
        .setScale(layer.scale * context.artScale)
      fadeIn(context, piece, chain * 80 + link * config.linkStepMs)
      fadeAt(context, piece, layer.durationMs)
    }
  })
}

const drawBarrier: PieceDrawer = (context) => {
  const { scene, layer, tileSize } = context
  const config = FIELD_CONFIG.barrier
  if (context.budget.take('sprites', 1) === 0) return
  const size = (config.sizeTiles * tileSize * layer.scale) / FIELD_SIZE.hex
  const dome = addImage(
    context,
    context.anchor.x,
    bodyY(context),
    ensureHexTexture(scene),
  ).setScale(size * 0.3, size * 0.35)
  fadeIn(context, dome, 0, 0.9)
  scene.tweens.add({
    targets: dome,
    scaleX: size,
    scaleY: size * 1.15,
    duration: config.popMs,
    ease: 'Back.easeOut',
  })
  scene.tweens.add({
    targets: dome,
    alpha: alphaCap(context, 0.5),
    delay: config.popMs,
    duration: config.shimmerMs,
    yoyo: true,
    repeat: Math.max(0, Math.floor(layer.durationMs / (config.shimmerMs * 2)) - 1),
  })
  fadeAt(context, dome, layer.durationMs)
}

const drawImplode: PieceDrawer = (context) => {
  const { scene, layer, tileSize } = context
  const config = FIELD_CONFIG.implode
  const total = context.budget.take(
    'sprites',
    Math.min(Math.max(4, layer.count), config.maxCount) + 1,
  )
  if (total === 0) return
  const center = { x: context.anchor.x, y: bodyY(context) }
  const pullMs = layer.durationMs * config.pullShare
  ringPoints(center, total - 1, config.ringTiles * tileSize * layer.scale, 0.6).forEach(
    (point, index) => {
      const mote = addImage(context, point.x, point.y, ensureTwinkleTexture(scene)).setScale(
        context.artScale * 1.2,
      )
      const delay = (index % 3) * 60
      fadeIn(context, mote, delay)
      scene.tweens.add({
        targets: mote,
        x: center.x,
        y: center.y,
        scale: context.artScale * 0.4,
        delay,
        duration: pullMs,
        ease: 'Cubic.easeIn',
      })
      scene.tweens.add({ targets: mote, alpha: 0, delay: delay + pullMs, duration: 80 })
    },
  )
  const flash = addImage(context, center.x, center.y, ensureGlowTexture(scene)).setScale(0.1)
  scene.tweens.add({
    targets: flash,
    scale: (tileSize * 1.6 * layer.scale) / 64,
    alpha: { from: alphaCap(context, 1), to: 0 },
    delay: pullMs,
    duration: Math.max(200, layer.durationMs - pullMs),
    ease: 'Cubic.easeOut',
  })
}

const drawVines: PieceDrawer = (context) => {
  const { scene, layer, tileSize } = context
  const config = FIELD_CONFIG.vines
  const total = context.budget.take('sprites', Math.min(Math.max(3, layer.count), config.maxCount))
  if (total === 0) return
  const size = (config.sizeTiles * tileSize * layer.scale) / FIELD_SIZE.vine.height
  ringPoints(context.anchor, total, config.ringTiles * tileSize * layer.scale).forEach(
    (point, index) => {
      const lean = ((context.anchor.x - point.x) / (tileSize * layer.scale)) * 18
      const vine = addImage(context, point.x, point.y, ensureVineTexture(scene))
        .setOrigin(0.5, 1)
        .setAngle(lean)
        .setFlipX(index % 2 === 1)
        .setScale(size * 0.8, 0.05)
      const delay = index * 70
      fadeIn(context, vine, delay)
      scene.tweens.add({
        targets: vine,
        scaleY: size * (0.8 + Math.random() * 0.4),
        delay,
        duration: config.growMs,
        ease: 'Back.easeOut',
      })
      fadeAt(context, vine, layer.durationMs)
    },
  )
}

const drawSmoke: PieceDrawer = (context) => {
  const { scene, layer, tileSize } = context
  const config = FIELD_CONFIG.smoke
  const total = context.budget.take('sprites', Math.min(Math.max(3, layer.count), config.maxCount))
  const size = (config.sizeTiles * tileSize * layer.scale) / FIELD_SIZE.smoke
  for (let index = 0; index < total; index += 1) {
    const x = context.anchor.x + (Math.random() - 0.5) * 2 * config.spreadTiles * tileSize
    const y = bodyY(context) + (Math.random() - 0.3) * tileSize * 0.6
    const puff = addImage(context, x, y, ensureSmokeTexture(scene)).setScale(size * 0.5)
    const delay = Math.random() * layer.durationMs * 0.3
    const life = Math.max(300, layer.durationMs - delay)
    scene.tweens.add({
      targets: puff,
      y: y - config.riseTiles * tileSize,
      scale: size * 1.2,
      alpha: { from: alphaCap(context, 0.75), to: 0 },
      delay,
      duration: life,
      ease: 'Sine.easeOut',
    })
  }
}

const drawRays: PieceDrawer = (context) => {
  const { scene, layer, tileSize } = context
  const config = FIELD_CONFIG.rays
  if (context.budget.take('sprites', 1) === 0) return
  const height = config.heightTiles * tileSize
  const rays = addImage(
    context,
    context.anchor.x,
    context.anchor.y - height,
    ensureRaysTexture(scene),
  )
    .setOrigin(0.5, 0)
    .setScale(
      (config.widthTiles * tileSize * layer.scale) / FIELD_SIZE.rays,
      height / FIELD_SIZE.rays,
    )
  fadeIn(context, rays, 0, 0.9)
  scene.tweens.add({
    targets: rays,
    alpha: alphaCap(context, 0.5),
    delay: 200,
    duration: config.pulseMs,
    yoyo: true,
    repeat: Math.max(0, Math.floor(layer.durationMs / (config.pulseMs * 2)) - 1),
  })
  fadeAt(context, rays, layer.durationMs)
}

const drawPortal: PieceDrawer = (context) => {
  const { scene, layer, tileSize } = context
  const config = FIELD_CONFIG.portal
  if (context.budget.take('sprites', 1) === 0) return
  const size = (config.sizeTiles * tileSize * layer.scale) / FIELD_SIZE.portal.height
  const portal = addImage(context, context.anchor.x, bodyY(context), ensurePortalTexture(scene))
    .setDepth(context.depth - 1)
    .setScale(0.01, size)
  fadeIn(context, portal)
  scene.tweens.add({ targets: portal, scaleX: size, duration: config.openMs, ease: 'Back.easeOut' })
  scene.tweens.add({
    targets: portal,
    scaleX: 0.01,
    delay: Math.max(config.openMs, layer.durationMs - config.openMs),
    duration: config.openMs,
    ease: 'Back.easeIn',
  })
}

const drawWave: PieceDrawer = (context) => {
  const { scene, layer, tileSize } = context
  const config = FIELD_CONFIG.wave
  const total = context.budget.take('sprites', Math.min(layer.count, config.maxCount))
  const end = aimEnd(context, config.reachTiles)
  const size = (config.sizeTiles * tileSize * layer.scale) / FIELD_SIZE.crest.width
  const travel = Math.max(300, (layer.durationMs * 0.7) / Math.max(1, total))
  for (let index = 0; index < total; index += 1) {
    const crest = addImage(context, context.anchor.x, context.anchor.y, ensureCrestTexture(scene))
      .setOrigin(0.5, 1)
      .setFlipX(end.x < context.anchor.x)
      .setScale(size * 0.4)
    const delay = index * travel * 0.4
    fadeIn(context, crest, delay, 0.95)
    scene.tweens.add({
      targets: crest,
      x: end.x,
      y: end.y,
      scale: size,
      delay,
      duration: travel,
      ease: 'Sine.easeOut',
    })
    scene.tweens.add({
      targets: crest,
      alpha: 0,
      delay: delay + travel * 0.75,
      duration: travel * 0.25,
    })
  }
}

const drawWisps: PieceDrawer = (context) => {
  const { scene, layer, tileSize } = context
  const config = FIELD_CONFIG.wisps
  const total = context.budget.take('sprites', Math.min(Math.max(2, layer.count), config.maxCount))
  if (total === 0) return
  const center = { x: context.anchor.x, y: bodyY(context) }
  ringPoints(center, total, config.ringTiles * tileSize * layer.scale, 0.5).forEach(
    (point, index) => {
      const wisp = addImage(context, point.x, point.y, ensureWispTexture(scene)).setScale(
        layer.scale * context.artScale * 1.2,
      )
      fadeIn(context, wisp, index * 60, 0.95)
      scene.tweens.add({
        targets: wisp,
        y: point.y - config.bobTiles * tileSize,
        scaleY: wisp.scaleY * 1.2,
        delay: index * 60,
        duration: 380 + (index % 3) * 90,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      })
      fadeAt(context, wisp, layer.durationMs)
    },
  )
}

const FIELD_DRAWERS: Readonly<Partial<Record<FxLayer['piece'], PieceDrawer>>> = {
  puddle: drawPuddle,
  chains: drawChains,
  barrier: drawBarrier,
  implode: drawImplode,
  vines: drawVines,
  smoke: drawSmoke,
  rays: drawRays,
  portal: drawPortal,
  wave: drawWave,
  wisps: drawWisps,
}

export { FIELD_DRAWERS }
