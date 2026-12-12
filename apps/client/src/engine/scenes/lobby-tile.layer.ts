import type Phaser from 'phaser'
import type { AssetLoader } from '@/engine/asset-loader.ts'
import { PHASER_CONSTANTS } from '@/engine/constants.ts'
import type { WorldMap } from '@/engine/types.ts'
import type { AssetRef } from '@/shared/assets/manifest.dto.ts'
import type { LobbyTheme, LobbyFloorChunk } from '@/shared/lobby/theme.dto.ts'
import { DRAWN_TEXTURES, ensureDrawnTexture } from './lobby-art.helper.ts'
import { LOBBY_LAYOUT, sortDepth, wallPlacement } from './lobby-layout.helper.ts'

const TILE_LAYER_CONFIG = {
  variantHash: { x: 73_856_093, y: 19_349_663 },
  wallFace: {
    size: 32,
    top: 10,
    shade: 0x000000,
    shadeAlpha: 0.32,
    edge: 0xffffff,
    edgeAlpha: 0.2,
  },
} as const

class LobbyTileLayer {
  private readonly scene: Phaser.Scene
  private readonly world: WorldMap
  private readonly tileSize: number
  private readonly assetLoader: AssetLoader
  private readonly renderTexture: Phaser.GameObjects.RenderTexture
  private readonly animatedSprites: Phaser.GameObjects.Sprite[] = []
  private readonly clipped = new Set<string>()
  private readonly chunkImages: Phaser.GameObjects.GameObject[] = []
  private readonly raisedWalls: Phaser.GameObjects.GameObject[] = []

  constructor(scene: Phaser.Scene, world: WorldMap, tileSize: number, assetLoader: AssetLoader) {
    this.scene = scene
    this.world = world
    this.tileSize = tileSize
    this.assetLoader = assetLoader
    this.renderTexture = scene.add
      .renderTexture(0, 0, world.width * tileSize, world.height * tileSize)
      .setOrigin(0, 0)
      .setDepth(LOBBY_LAYOUT.depth.floor)
    this.renderTexture.texture.setFilter(
      PHASER_CONSTANTS.filterNearest as Phaser.Textures.FilterMode,
    )
  }

  render(theme: LobbyTheme, namespace: string): void {
    this.destroyAnimated()
    this.destroyChunks()
    this.destroyRaisedWalls()
    this.renderTexture.clear()

    const { width, height } = this.world
    for (let index = 0; index < width * height; index += 1) {
      const x = index % width
      const y = Math.floor(index / width)
      this.renderTile(theme, namespace, x, y)
    }

    this.renderTexture.render()
    this.renderChunks(theme, namespace)
  }

  destroy(): void {
    this.destroyAnimated()
    this.destroyChunks()
    this.destroyRaisedWalls()
    this.renderTexture.destroy()
  }

  private renderTile(theme: LobbyTheme, namespace: string, x: number, y: number): void {
    const floorKey = this.world.floorAt(x, y)
    if (floorKey !== null) {
      const floorSource = theme.floors?.[floorKey] ?? theme.floor
      this.placeVisual(this.pickVariant(floorSource, x, y), namespace, x, y)
      return
    }

    const showsFace = this.world.tileAt(x, y + 1) !== 'wall'
    if (showsFace && y < this.world.height - 1) this.addStandingWall(theme, namespace, x, y)
    if (showsFace && theme.wallFace) {
      this.placeVisual(theme.wallFace, namespace, x, y)
      return
    }

    this.placeVisual(this.pickVariant(theme.wall, x, y), namespace, x, y)
    if (showsFace) {
      const { size, top, shade, shadeAlpha, edge, edgeAlpha } = TILE_LAYER_CONFIG.wallFace
      const faceKey = ensureDrawnTexture(
        this.scene,
        DRAWN_TEXTURES.wallFace,
        size,
        size,
        (graphics) => {
          graphics.fillStyle(shade, shadeAlpha).fillRect(0, top, size, size - top)
          graphics.fillStyle(edge, edgeAlpha).fillRect(0, top, size, 2)
        },
      )
      this.stamp(faceKey, undefined, x, y)
    }
  }

  private addStandingWall(theme: LobbyTheme, namespace: string, x: number, y: number): void {
    const placement = wallPlacement(x, y, this.tileSize, theme.wallHeight)
    if (placement.faceHeight <= 0) return
    const roof = this.pickVariant(theme.wall, x, y)
    const face = theme.wallFace ?? roof
    this.addWallImage(
      face,
      namespace,
      placement.x,
      placement.y,
      placement.faceHeight,
      placement.depth,
    )
    this.addWallImage(
      roof,
      namespace,
      placement.x,
      placement.y - placement.faceHeight,
      placement.capHeight,
      placement.depth + 0.0001,
    )
    const shadow = this.scene.add.graphics().setDepth(LOBBY_LAYOUT.depth.decorBase)
    shadow
      .fillStyle(0x000000, 0.18)
      .fillRect(x * this.tileSize, placement.y, this.tileSize, this.tileSize * 0.18)
    this.raisedWalls.push(shadow)
  }

  private addWallImage(
    reference: AssetRef,
    namespace: string,
    x: number,
    y: number,
    height: number,
    depth: number,
  ): void {
    const resolved = this.assetLoader.resolveRef(reference, namespace)
    if (!('texture' in resolved)) return
    const image = this.scene.add
      .image(x, y, resolved.texture, resolved.frame)
      .setOrigin(0.5, 1)
      .setDisplaySize(this.tileSize, height)
      .setDepth(depth)
    this.raisedWalls.push(image)
  }

  private clipChunk(chunk: LobbyFloorChunk, texture: string, frameKey?: string | number): string {
    if (!chunk.clip) return texture
    const key = `${texture}:clip:${frameKey ?? ''}:${chunk.w}x${chunk.h}:${JSON.stringify(chunk.clip)}`
    if (this.clipped.has(key)) return key
    const frame = this.scene.textures.get(texture).get(frameKey)
    const surface = this.scene.textures.createCanvas(key, frame.cutWidth, frame.cutHeight)
    if (!surface) return texture
    const ctx = surface.getContext()
    const sx = frame.cutWidth / chunk.w
    const sy = frame.cutHeight / chunk.h
    for (const region of chunk.clip) {
      const { x, y, w, h, radius, source = region } = region
      const left = Math.round(x * sx)
      const top = Math.round(y * sy)
      const width = Math.round((x + w) * sx) - left
      const height = Math.round((y + h) * sy) - top
      ctx.save()
      if (radius) {
        ctx.beginPath()
        ctx.roundRect(left, top, width, height, { x: radius * sx, y: radius * sy })
        ctx.clip()
      }
      ctx.drawImage(
        frame.source.image as CanvasImageSource,
        frame.cutX + source.x * sx,
        frame.cutY + source.y * sy,
        source.w * sx,
        source.h * sy,
        left,
        top,
        width,
        height,
      )
      ctx.restore()
    }
    surface.refresh()
    this.clipped.add(key)
    return key
  }

  private renderChunks(theme: LobbyTheme, namespace: string): void {
    for (const chunk of theme.chunks ?? []) {
      const resolved = this.assetLoader.resolveRef(chunk.asset, namespace)
      if (!('texture' in resolved)) continue
      const key = this.clipChunk(chunk, resolved.texture, resolved.frame)
      const image = this.scene.add
        .image(
          chunk.x * this.tileSize,
          chunk.y * this.tileSize,
          key,
          key === resolved.texture ? resolved.frame : undefined,
        )
        .setOrigin(0, 0)
        .setDisplaySize(chunk.w * this.tileSize, chunk.h * this.tileSize)
        .setDepth(LOBBY_LAYOUT.depth.floor + 0.5)
      this.chunkImages.push(image)
      for (const band of chunk.clip ?? []) {
        if (!band.foreground) continue
        const sx = image.frame.cutWidth / chunk.w
        const sy = image.frame.cutHeight / chunk.h
        const foreground = this.scene.add
          .image(image.x, image.y, key, image.frame.name)
          .setOrigin(0, 0)
          .setScale(image.scaleX, image.scaleY)
          .setCrop(band.x * sx, band.y * sy, band.w * sx, band.h * sy)
          .setDepth(sortDepth(chunk.y + band.y + band.h))
        this.chunkImages.push(foreground)
      }
    }
  }

  private destroyChunks(): void {
    for (const image of this.chunkImages) {
      image.destroy()
    }
    this.chunkImages.length = 0
    for (const key of this.clipped) this.scene.textures.remove(key)
    this.clipped.clear()
  }

  private destroyRaisedWalls(): void {
    this.raisedWalls.forEach((wall) => wall.destroy())
    this.raisedWalls.length = 0
  }

  private placeVisual(reference: AssetRef, namespace: string, tileX: number, tileY: number): void {
    const resolved = this.assetLoader.resolveRef(reference, namespace)
    if ('animation' in resolved) {
      const sprite = this.scene.add
        .sprite((tileX + 0.5) * this.tileSize, (tileY + 0.5) * this.tileSize, '')
        .setDisplaySize(this.tileSize, this.tileSize)
        .setDepth(LOBBY_LAYOUT.depth.floor)
      sprite.play(resolved.animation)
      this.animatedSprites.push(sprite)
      return
    }

    this.stamp(resolved.texture, resolved.frame, tileX, tileY)
  }

  private stamp(
    texture: string,
    frameKey: string | number | undefined,
    x: number,
    y: number,
  ): void {
    const frame = this.scene.textures.exists(texture)
      ? this.scene.textures.get(texture).get(frameKey)
      : null
    this.renderTexture.stamp(
      texture,
      frameKey,
      (x + 0.5) * this.tileSize,
      (y + 0.5) * this.tileSize,
      {
        originX: 0.5,
        originY: 0.5,
        scaleX: frame && frame.width > 0 ? this.tileSize / frame.width : 1,
        scaleY: frame && frame.height > 0 ? this.tileSize / frame.height : 1,
      },
    )
  }

  private pickVariant(source: AssetRef | AssetRef[], tileX: number, tileY: number): AssetRef {
    if (!Array.isArray(source)) {
      return source
    }
    const { variantHash } = TILE_LAYER_CONFIG
    const hash = Math.imul(tileX, variantHash.x) ^ Math.imul(tileY, variantHash.y)
    return source[(hash >>> 0) % source.length]
  }

  private destroyAnimated(): void {
    for (const sprite of this.animatedSprites) {
      sprite.destroy()
    }
    this.animatedSprites.length = 0
  }
}

export { LobbyTileLayer }
