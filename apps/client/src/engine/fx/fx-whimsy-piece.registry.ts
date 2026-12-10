import type { FxLayer } from '@/shared/lobby/fx/fx.types.ts'
import { ensureSmokeTexture } from './fx-field-sprite.helper.ts'
import { addImage, bodyY, fadeAt, fadeIn } from './fx-piece-kit.helper.ts'
import { alphaCap, type PieceDrawer } from './fx-piece.types.ts'
import { ensureGlowTexture } from './fx-sprite.helper.ts'
import {
  ensureArcTexture,
  ensureBlockTexture,
  ensureBubbleTexture,
  ensureCoinTexture,
  ensureDropTexture,
  ensureNoteTexture,
  ensurePaperTexture,
  ensurePlusTexture,
  ensureSpotTexture,
  ensureStreakTexture,
  WHIMSY_SIZE,
} from './fx-whimsy-sprite.helper.ts'

const WHIMSY_CONFIG = {
  festive: [0xff4d6d, 0xffd23f, 0x3ddc97, 0x4cc9f0, 0xb388ff],
  hues: [0xff3b30, 0xff9500, 0xffd60a, 0x34c759, 0x0a84ff, 0xbf5af2],
  confetti: { maxCount: 24, burstTiles: 1.6, fallTiles: 2.2 },
  rainbow: { widthTiles: 4, bandPx: 5, liftPx: 34 },
  cloud: { puffs: 3, maxDrops: 12, heightTiles: 3, widthTiles: 1.8 },
  speed: { maxCount: 8, lengthTiles: 2, passMs: 260 },
  heal: { maxCount: 10, spreadTiles: 0.8, riseTiles: 1.4 },
  spot: { heightTiles: 6, widthTiles: 2.4 },
  glitch: { maxCount: 16, spreadTiles: 0.9, flickerMs: 70 },
  bubbles: { maxCount: 14, spreadTiles: 0.9, riseTiles: 2.2 },
  notes: { maxCount: 8, spreadTiles: 0.7, riseTiles: 1.8 },
  coins: { maxCount: 16, popTiles: 1.4, spreadTiles: 1.2 },
} as const

const pick = <T>(values: readonly T[], index: number): T => values[index % values.length] as T

const drawConfetti: PieceDrawer = (context) => {
  const { scene, layer, tileSize } = context
  const config = WHIMSY_CONFIG.confetti
  const total = context.budget.take('sprites', Math.min(Math.max(8, layer.count), config.maxCount))
  const origin = { x: context.anchor.x, y: bodyY(context) }
  const scale = context.artScale * layer.scale
  for (let index = 0; index < total; index += 1) {
    const paper = addImage(context, origin.x, origin.y, ensurePaperTexture(scene))
      .setTint(index % 3 === 0 ? context.tint : pick(WHIMSY_CONFIG.festive, index))
      .setScale(scale)
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.2
    const reach = config.burstTiles * tileSize * layer.scale * (0.35 + Math.random() * 0.65)
    const peak = { x: origin.x + Math.cos(angle) * reach, y: origin.y + Math.sin(angle) * reach }
    const burstMs = Math.min(400, layer.durationMs * 0.25)
    fadeIn(context, paper)
    scene.tweens.add({
      targets: paper,
      x: peak.x,
      y: peak.y,
      duration: burstMs,
      ease: 'Cubic.easeOut',
    })
    scene.tweens.add({
      targets: paper,
      y: peak.y + config.fallTiles * tileSize,
      x: peak.x + (Math.random() - 0.5) * tileSize,
      angle: 360 * (Math.random() < 0.5 ? -2 : 2),
      scaleY: scale * 0.3,
      delay: burstMs,
      duration: Math.max(300, Math.min(1100, layer.durationMs - burstMs)),
      ease: 'Linear',
    })
    fadeAt(context, paper, layer.durationMs)
  }
}

const drawRainbow: PieceDrawer = (context) => {
  const { scene, layer, tileSize, artScale } = context
  const config = WHIMSY_CONFIG.rainbow
  const bands = context.budget.take('sprites', WHIMSY_CONFIG.hues.length)
  const width = (config.widthTiles * tileSize * layer.scale) / WHIMSY_SIZE.arc.width
  const y = context.anchor.y - config.liftPx * artScale
  for (let index = 0; index < bands; index += 1) {
    const shrink = 1 - (index * config.bandPx * 2) / WHIMSY_SIZE.arc.width
    const band = addImage(context, context.anchor.x, y, ensureArcTexture(scene))
      .setOrigin(0.5, 1)
      .setTint(pick(WHIMSY_CONFIG.hues, index))
      .setScale(width * shrink, 0.05)
    fadeIn(context, band, index * 50, 0.85)
    scene.tweens.add({
      targets: band,
      scaleY: width * shrink,
      delay: index * 50,
      duration: 360,
      ease: 'Back.easeOut',
    })
    fadeAt(context, band, layer.durationMs)
  }
}

const drawCloud: PieceDrawer = (context) => {
  const { scene, layer, tileSize } = context
  const config = WHIMSY_CONFIG.cloud
  const top = context.anchor.y - config.heightTiles * tileSize
  const puffs = context.budget.take('sprites', config.puffs)
  for (let index = 0; index < puffs; index += 1) {
    const offset = (index - (puffs - 1) / 2) * config.widthTiles * tileSize * 0.4 * layer.scale
    const puff = addImage(
      context,
      context.anchor.x + offset,
      top,
      ensureSmokeTexture(scene),
    ).setScale((tileSize * layer.scale * (index === 1 ? 1.5 : 1.1)) / 64)
    fadeIn(context, puff, index * 60, 0.9)
    fadeAt(context, puff, layer.durationMs)
  }
  const drops = context.budget.take('sprites', Math.min(layer.count * 2, config.maxDrops))
  const fall = Math.max(260, layer.durationMs * 0.25)
  for (let index = 0; index < drops; index += 1) {
    const x = context.anchor.x + (Math.random() - 0.5) * config.widthTiles * tileSize * layer.scale
    const drop = addImage(context, x, top + tileSize * 0.3, ensureDropTexture(scene)).setScale(
      context.artScale,
    )
    const delay = 200 + Math.random() * Math.max(0, layer.durationMs - fall - 300)
    fadeIn(context, drop, delay, 0.9)
    scene.tweens.add({
      targets: drop,
      y: context.anchor.y,
      delay,
      duration: fall,
      ease: 'Quad.easeIn',
    })
    scene.tweens.add({ targets: drop, alpha: 0, delay: delay + fall, duration: 60 })
  }
}

const drawSpeedLines: PieceDrawer = (context) => {
  const { scene, layer, tileSize } = context
  const config = WHIMSY_CONFIG.speed
  const total = context.budget.take('sprites', Math.min(Math.max(3, layer.count), config.maxCount))
  const direction = layer.spin < 0 ? 1 : -1
  const length = (config.lengthTiles * tileSize * layer.scale) / WHIMSY_SIZE.streak.width
  const passes = Math.max(1, Math.floor(layer.durationMs / config.passMs) - 1)
  for (let index = 0; index < total; index += 1) {
    const y = bodyY(context) + (index / Math.max(1, total - 1) - 0.5) * tileSize * 1.1
    const startX = context.anchor.x - direction * tileSize * 0.6
    const streak = addImage(context, startX, y, ensureStreakTexture(scene))
      .setOrigin(direction < 0 ? 0 : 1, 0.5)
      .setFlipX(direction > 0)
      .setScale(length, context.artScale)
    fadeIn(context, streak, index * 30, 0.8)
    scene.tweens.add({
      targets: streak,
      x: startX + direction * tileSize * 1.5,
      alpha: { from: alphaCap(context, 0.8), to: 0.1 },
      delay: index * 30,
      duration: config.passMs,
      repeat: passes - 1,
    })
    fadeAt(context, streak, layer.durationMs)
  }
}

const drawHeal: PieceDrawer = (context) => {
  const { scene, layer, tileSize } = context
  const config = WHIMSY_CONFIG.heal
  const total = context.budget.take('sprites', Math.min(Math.max(4, layer.count), config.maxCount))
  for (let index = 0; index < total; index += 1) {
    const x = context.anchor.x + (Math.random() - 0.5) * 2 * config.spreadTiles * tileSize
    const y = context.anchor.y - Math.random() * tileSize * 0.6
    const plus = addImage(context, x, y, ensurePlusTexture(scene)).setScale(
      context.artScale * layer.scale * (0.7 + Math.random() * 0.5),
    )
    const delay = Math.random() * layer.durationMs * 0.5
    scene.tweens.add({
      targets: plus,
      y: y - config.riseTiles * tileSize,
      alpha: { from: alphaCap(context, 1), to: 0 },
      delay,
      duration: Math.max(500, layer.durationMs * 0.45),
      ease: 'Sine.easeOut',
    })
  }
}

const drawSpotlight: PieceDrawer = (context) => {
  const { scene, layer, tileSize } = context
  const config = WHIMSY_CONFIG.spot
  if (context.budget.take('sprites', 2) < 2) return
  const height = config.heightTiles * tileSize
  const cone = addImage(
    context,
    context.anchor.x,
    context.anchor.y - height,
    ensureSpotTexture(scene),
  )
    .setOrigin(0.5, 0)
    .setScale(
      (config.widthTiles * tileSize * layer.scale) / WHIMSY_SIZE.spot.width,
      height / WHIMSY_SIZE.spot.height,
    )
  const pool = addImage(
    context,
    context.anchor.x,
    context.anchor.y,
    ensureGlowTexture(scene),
  ).setScale(
    (config.widthTiles * tileSize * layer.scale) / 64,
    (config.widthTiles * tileSize * layer.scale * 0.4) / 64,
  )
  for (const part of [cone, pool]) {
    fadeIn(context, part, 0, 0.9)
    fadeAt(context, part, layer.durationMs)
  }
}

const drawGlitch: PieceDrawer = (context) => {
  const { scene, layer, tileSize } = context
  const config = WHIMSY_CONFIG.glitch
  const total = context.budget.take('sprites', Math.min(Math.max(6, layer.count), config.maxCount))
  const flickers = Math.max(1, Math.floor(layer.durationMs / (config.flickerMs * 2)) - 1)
  for (let index = 0; index < total; index += 1) {
    const x = context.anchor.x + (Math.random() - 0.5) * 2 * config.spreadTiles * tileSize
    const y = bodyY(context) + (Math.random() - 0.5) * 2 * config.spreadTiles * tileSize * 0.8
    const block = addImage(context, x, y, ensureBlockTexture(scene))
      .setTint(index % 4 === 0 ? 0x00ffff : index % 4 === 1 ? 0xff00ff : context.tint)
      .setScale(
        context.artScale * (1 + Math.random() * 3),
        context.artScale * (0.4 + Math.random()),
      )
    scene.tweens.add({
      targets: block,
      alpha: { from: alphaCap(context, 0.9), to: 0 },
      x: x + (Math.random() - 0.5) * tileSize * 0.5,
      delay: Math.random() * config.flickerMs * 4,
      duration: config.flickerMs,
      yoyo: true,
      repeat: flickers,
      ease: 'Linear',
    })
    fadeAt(context, block, layer.durationMs)
  }
}

const drawRisers = (
  texture: (scene: Parameters<PieceDrawer>[0]['scene']) => string,
  config: { maxCount: number; spreadTiles: number; riseTiles: number },
  sway: number,
): PieceDrawer => {
  const draw: PieceDrawer = (context) => {
    const { scene, layer, tileSize } = context
    const total = context.budget.take(
      'sprites',
      Math.min(Math.max(3, layer.count), config.maxCount),
    )
    for (let index = 0; index < total; index += 1) {
      const x = context.anchor.x + (Math.random() - 0.5) * 2 * config.spreadTiles * tileSize
      const y = bodyY(context) + Math.random() * tileSize * 0.4
      const item = addImage(context, x, y, texture(scene)).setScale(
        context.artScale * layer.scale * (0.6 + Math.random() * 0.6),
      )
      const delay = Math.random() * layer.durationMs * 0.5
      const life = Math.max(500, layer.durationMs - delay)
      scene.tweens.add({
        targets: item,
        y: y - config.riseTiles * tileSize,
        alpha: { from: alphaCap(context, 0.95), to: 0 },
        delay,
        duration: life,
        ease: 'Sine.easeOut',
      })
      scene.tweens.add({
        targets: item,
        x: x + sway * tileSize,
        delay,
        duration: Math.max(200, life / 3),
        yoyo: true,
        repeat: 1,
        ease: 'Sine.easeInOut',
      })
    }
  }
  return draw
}

const drawCoins: PieceDrawer = (context) => {
  const { scene, layer, tileSize } = context
  const config = WHIMSY_CONFIG.coins
  const total = context.budget.take('sprites', Math.min(Math.max(5, layer.count), config.maxCount))
  const origin = { x: context.anchor.x, y: bodyY(context) }
  for (let index = 0; index < total; index += 1) {
    const coin = addImage(context, origin.x, origin.y, ensureCoinTexture(scene)).setScale(
      context.artScale * layer.scale,
    )
    const landX = origin.x + (Math.random() - 0.5) * 2 * config.spreadTiles * tileSize
    const landY = context.anchor.y + (Math.random() - 0.5) * tileSize * 0.5
    const delay = index * Math.min(60, (layer.durationMs * 0.3) / total)
    const flight = Math.max(400, layer.durationMs * 0.35)
    fadeIn(context, coin, delay)
    scene.tweens.add({ targets: coin, x: landX, delay, duration: flight })
    scene.tweens.add({
      targets: coin,
      y: origin.y - config.popTiles * tileSize * layer.scale,
      delay,
      duration: flight * 0.45,
      ease: 'Quad.easeOut',
    })
    scene.tweens.add({
      targets: coin,
      y: landY,
      delay: delay + flight * 0.45,
      duration: flight * 0.55,
      ease: 'Bounce.easeOut',
    })
    scene.tweens.add({
      targets: coin,
      scaleX: context.artScale * layer.scale * 0.2,
      duration: 160,
      yoyo: true,
      repeat: -1,
    })
    fadeAt(context, coin, layer.durationMs)
  }
}

const WHIMSY_DRAWERS: Readonly<Partial<Record<FxLayer['piece'], PieceDrawer>>> = {
  confetti: drawConfetti,
  rainbow: drawRainbow,
  cloud: drawCloud,
  speedLines: drawSpeedLines,
  heal: drawHeal,
  spotlight: drawSpotlight,
  glitch: drawGlitch,
  bubbles: drawRisers(ensureBubbleTexture, WHIMSY_CONFIG.bubbles, 0.25),
  notes: drawRisers(ensureNoteTexture, WHIMSY_CONFIG.notes, 0.4),
  coins: drawCoins,
}

export { WHIMSY_DRAWERS }
