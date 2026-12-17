import type Phaser from 'phaser'
import { LOBBY_AMBIENT_CONFIG as AMBIENT_CONFIG } from '@/engine/constants.ts'
import type { MapObject } from '@/engine/types.ts'
import type { LobbyEnvironment } from '@/shared/lobby/theme.dto.ts'
import { hexToNumber } from './lobby-art.helper.ts'
import { LOBBY_LAYOUT, objectPlacement, sortDepth } from './lobby-layout.helper.ts'

interface LandmarkGlow {
  sprite: Phaser.GameObjects.Image
  phase: number
  baseAlpha: number
}

type Art = Phaser.GameObjects.Graphics

const jetY = (t: number, time: number) =>
  -57 + 10 * t - 4 * (18 + 4 * Math.sin(time / 550 - t)) * t * (1 - t)

const spray = (art: Art, time: number) => {
  for (const side of [-1, 1]) {
    art.lineStyle(1.4, 0x9de7f4, 0.8).beginPath().moveTo(side, -57)
    for (let segment = 1; segment <= 10; segment++) {
      const t = segment / 10
      art.lineTo(side * (1 + t * 10), jetY(t, time))
    }
    art.strokePath()
    for (let i = 0; i < 7; i += 1) {
      const t = (time / 760 + i / 7) % 1
      const x = side * (1 + t * 10)
      const y = jetY(t, time)
      art.fillStyle(0x70dce8, 0.68).fillCircle(x, y, 1.55)
      art.fillStyle(0xf0ffff, 0.96).fillCircle(x - 0.3, y - 0.6, 0.86)
    }
    for (let i = 0; i < 5; i += 1) {
      const t = (time / 620 + i / 5) % 1
      const x = side * (8 + 11 * (2 * t - t * t))
      const y = -47 + 25 * t * t
      art.lineStyle(1.8, 0xa2f0f5, 0.86).lineBetween(x, y, x + side * (1 - t), y + 3 * t)
      art.fillStyle(0xffffff, 0.95).fillCircle(x, y, 0.85)
    }
    const t = (time / 840 + side * 0.14 + 1) % 1
    art.lineStyle(1.3, 0xe5ffff, 1 - t).strokeEllipse(side * 19, -22, 3 + 12 * t, 2 + 4 * t)
    art.lineStyle(1, 0xffffff, 1 - t).strokeEllipse(side * 8, -18, 2 + 6 * t, 2 + 2 * t)
  }
}

const smoke = (art: Art, time: number) => {
  for (let i = 0; i < 5; i += 1) {
    const t = (time / 3200 + i / 5) % 1
    const x = 11 * t + t * Math.sin(time / 460 + i * 1.25) * 4
    art.fillStyle(0xfff9e7, (1 - t) * 0.43).fillCircle(x, -22 * t, 1.5 + 4.5 * t)
  }
}

const landmarkAnchor = (fountain: boolean, tavern: boolean) => {
  if (fountain) return { left: 0, height: 0, baseWidth: 64 }
  if (tavern) return { left: 0.17, height: 1.06, baseWidth: 100 }
  return { left: 0.21, height: 0.97, baseWidth: 100 }
}

const createLandmarks = (
  scene: Phaser.Scene,
  objects: readonly MapObject[],
  tileSize: number,
  environment?: LobbyEnvironment,
) => {
  const features: { art: Art; draw: typeof spray }[] = []
  const skipFountain = environment?.landmarkLights?.replaceFountainSpray === true
  for (const object of objects) {
    if (object.imageUrl) continue
    const fountain = object.asset === 'plaza-fountain'
    if (fountain && skipFountain) continue
    const tavern = object.asset === 'slot-holdem-tavern'
    if (!fountain && !tavern && object.asset !== 'cottage-mushroom') continue
    const { x, y, depth } = objectPlacement(object, tileSize)
    const width = object.w * tileSize
    const { left, height, baseWidth } = landmarkAnchor(fountain, tavern)
    const art = scene.add
      .graphics()
      .setPosition(x + left * width, y - height * width)
      .setScale(width / baseWidth)
      .setDepth(depth + LOBBY_LAYOUT.depth.overlayBias)
    features.push({ art, draw: fountain ? spray : smoke })
  }
  let elapsed = 0
  let next = 0
  const update = (delta: number) => {
    elapsed += delta
    if (elapsed < next) return
    next = elapsed + 40
    for (const { art, draw } of features) draw(art.clear(), elapsed)
  }
  return {
    update,
    destroy: () => {
      for (const { art } of features) art.destroy()
    },
  }
}

const addGlow = (
  scene: Phaser.Scene,
  glows: LandmarkGlow[],
  x: number,
  y: number,
  tint: number,
  scale: number,
  baseAlpha: number,
  depth: number,
  phase: number,
): void => {
  const sprite = scene.add
    .image(x, y, AMBIENT_CONFIG.textures.glow)
    .setTint(tint)
    .setScale(scale)
    .setAlpha(baseAlpha)
    .setDepth(depth)
  glows.push({ sprite, phase, baseAlpha })
}

const createLandmarkGlows = (
  scene: Phaser.Scene,
  objects: readonly MapObject[],
  tileSize: number,
  environment?: LobbyEnvironment,
): LandmarkGlow[] => {
  const glows: LandmarkGlow[] = []
  const lights = environment?.landmarkLights
  const palette = lights?.palette.map(hexToNumber) ?? []
  const treeAssets = new Set(lights?.treeAssets ?? [])
  const ornamentOffsets = [
    { dx: -0.55, dy: 0.95 },
    { dx: 0.55, dy: 1.05 },
    { dx: -0.35, dy: 1.55 },
    { dx: 0.4, dy: 1.65 },
    { dx: 0, dy: 1.95 },
  ]
  let treeLights = 0
  objects.forEach((object, index) => {
    const placement = objectPlacement(object, tileSize)
    const depth = sortDepth(object.y + object.h) + LOBBY_LAYOUT.depth.overlayBias
    if (object.asset === 'treehouse' || object.asset === 'plaza-fountain') {
      const isTreehouse = object.asset === 'treehouse'
      let spec = { offsetX: 0, offsetY: 1.05, alpha: 0.2, tint: 0xbae6fd, scale: 1.35 }
      if (isTreehouse) {
        spec = { offsetX: 0.62, offsetY: 1.95, alpha: 0.34, tint: 0xffd166, scale: 1.15 }
      } else if (lights) {
        spec = { offsetX: 0, offsetY: 2.45, alpha: 0.52, tint: 0xffe066, scale: 1.45 }
      }
      addGlow(
        scene,
        glows,
        placement.x + tileSize * spec.offsetX,
        placement.y - tileSize * spec.offsetY,
        spec.tint,
        spec.scale,
        spec.alpha,
        depth,
        index * 1.3,
      )
      if (lights && !isTreehouse) {
        ornamentOffsets.forEach((offset, idx) => {
          addGlow(
            scene,
            glows,
            placement.x + offset.dx * tileSize,
            placement.y - offset.dy * tileSize,
            palette[idx % palette.length],
            0.75,
            0.4,
            depth,
            idx * 1.4,
          )
        })
      }
      return
    }
    if (
      lights &&
      treeLights < AMBIENT_CONFIG.festiveMaxTreeLights &&
      treeAssets.has(object.asset)
    ) {
      addGlow(
        scene,
        glows,
        placement.x + ((treeLights % 3) - 1) * tileSize * 0.28,
        placement.y - tileSize * (1.2 + (treeLights % 2) * 0.45),
        palette[treeLights % palette.length],
        0.72,
        0.34,
        depth,
        treeLights * 1.1,
      )
      treeLights += 1
    }
  })
  return glows
}

export { createLandmarkGlows, createLandmarks }
export type { LandmarkGlow }
