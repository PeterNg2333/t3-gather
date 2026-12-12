import { seasonAt } from '@/shared/lobby/seasons.catalog.ts'
import type Phaser from 'phaser'
import type { AssetLoader } from '@/engine/asset-loader.ts'
import type { MapObject, MapZoneSpec, Portal, WorldMap } from '@/engine/types.ts'
import type { LobbyTheme } from '@/shared/lobby/theme.dto.ts'
import { addArtSprite, DRAWN_TEXTURES, ensureDrawnTexture } from './lobby-art.helper.ts'
import { artScale, boundingRect, LOBBY_LAYOUT, objectPlacement } from './lobby-layout.helper.ts'
import { AvatarService } from '@/engine/avatar.ts'
import { isUploadedImage } from '@/shared/assets/upload.helper.ts'

const DECOR_CONFIG = {
  placeholder: {
    top: 0xb08b66,
    front: 0x7a5a3f,
    edge: 0x3f2c1d,
    flat: 0x94a3b8,
    flatAlpha: 0.35,
    frontShare: 0.35,
    radius: 6,
  },
  zone: {
    fill: 0xffffff,
    fillAlpha: 0.05,
    lineAlpha: 0.16,
    inset: 2,
    radius: 10,
  },
  label: {
    fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
    fontSize: '11px',
    color: '#e2e8f0',
    pill: 0x0f172a,
    pillAlpha: 0.62,
    paddingX: 8,
    paddingY: 3,
    marginTop: 6,
  },
} as const

const canopyAsset = (object: MapObject) => {
  if (object.imageUrl || (object.asset !== 'tree' && object.asset !== 'cherry-tree'))
    return object.asset
  const season = seasonAt(object.x + object.w / 2, object.y + object.h - 0.5)
  if (season === 'winter') return 'tree-winter'
  if (season === 'autumn' && (object.x + object.y) % 4 !== 0) return 'tree-autumn'
  return season === 'spring' ? object.asset : 'tree'
}

class LobbyDecorLayer {
  private readonly scene: Phaser.Scene
  private readonly world: WorldMap
  private readonly tileSize: number
  private readonly assetLoader: AssetLoader
  private readonly items: Phaser.GameObjects.GameObject[] = []
  private readonly swaying: Phaser.GameObjects.Sprite[] = []
  private readonly imageKeys: string[] = []
  private generation = 0
  private readonly images = new AvatarService()

  constructor(scene: Phaser.Scene, world: WorldMap, tileSize: number, assetLoader: AssetLoader) {
    this.scene = scene
    this.world = world
    this.tileSize = tileSize
    this.assetLoader = assetLoader
  }

  render(theme: LobbyTheme, namespace: string, zoom: number): void {
    this.destroy()
    this.world.objects.forEach((object) => this.addObject(theme, namespace, object))
    this.world.portals.forEach((portal) => this.addPortal(theme, namespace, portal))
    this.world.zones.forEach((zone) => this.addZone(zone, zoom))
  }

  swayingSprites(): readonly Phaser.GameObjects.Sprite[] {
    return this.swaying
  }

  destroy(): void {
    this.generation += 1
    for (const item of this.items) {
      item.destroy()
    }
    this.items.length = 0
    this.swaying.length = 0
    for (const key of this.imageKeys) this.images.releaseTexture(this.scene, key)
    this.imageKeys.length = 0
  }

  private addObject(theme: LobbyTheme, namespace: string, object: MapObject): void {
    const placement = objectPlacement(object, this.tileSize)
    const canopy = canopyAsset(object)
    const reference = theme.objects?.[canopy] ?? theme.objects?.[object.asset]
    const sprite = reference
      ? addArtSprite(
          this.scene,
          this.assetLoader.resolveRef(reference, namespace),
          placement.x,
          placement.y,
        )
      : this.scene.add.sprite(
          placement.x,
          placement.y,
          object.asset === 'lobby-cat' ? this.ensureCat() : this.ensurePlaceholder(object),
        )

    const targetWidth =
      object.w * this.tileSize * (object.asset === 'bamboo' ? 1.2 + (object.x % 3) * 0.18 : 1)
    const scale =
      sprite.width > targetWidth * 1.4 ? targetWidth / sprite.width : artScale(this.tileSize)
    const raised = placement.depth >= LOBBY_LAYOUT.depth.sortBase
    const base =
      raised && reference && !object.imageUrl
        ? this.groundObject(object, placement.x, placement.y)
        : 1
    sprite.setOrigin(0.5, base).setScale(scale).setDepth(placement.depth)
    if (canopy === 'tree-autumn') {
      const tone = [0xffeeb7, 0xe8bf8a, 0xecfad1, 0xf2c0a0, 0xffdd9e][(object.x + object.y * 3) % 5]
      sprite.setTint(tone)
      sprite.setFlipX(object.x % 2 === 1)
    }
    this.items.push(sprite)
    if (!object.imageUrl && ['tree', 'treehouse', 'cherry-tree', 'bamboo'].includes(object.asset)) {
      this.swaying.push(sprite)
    }
    if (object.imageUrl && isUploadedImage(object.imageUrl)) {
      const generation = this.generation
      void this.images
        .loadCustomImage(this.scene, object.imageUrl)
        .then((key) => {
          if (generation !== this.generation) {
            this.images.releaseTexture(this.scene, key)
            return
          }
          this.imageKeys.push(key)
          sprite.setTexture(key)
          sprite.setScale(
            Math.min(
              (object.w * this.tileSize) / sprite.width,
              (Math.max(1.5, object.h) * this.tileSize) / sprite.height,
            ),
          )
        })
        .catch(() => {})
    }
  }

  private ensureCat(): string {
    return ensureDrawnTexture(this.scene, 'lobby-cat', 32, 36, (graphics) => {
      graphics.fillStyle(0xe9ad75).fillEllipse(17, 25, 22, 18)
      graphics.lineStyle(5, 0xe9ad75).strokeCircle(27, 22, 5)
      graphics.fillStyle(0xe9ad75).fillCircle(13, 14, 11)
      graphics.fillTriangle(3, 9, 4, 0, 12, 7).fillTriangle(15, 6, 23, 0, 23, 12)
      graphics.fillStyle(0xf6c5b6).fillTriangle(5, 8, 5, 3, 10, 7).fillTriangle(18, 7, 22, 3, 22, 9)
      graphics.fillStyle(0x3a302c).fillCircle(9, 14, 1.5).fillCircle(17, 14, 1.5)
      graphics.fillStyle(0xb96d70).fillTriangle(11, 18, 15, 18, 13, 20)
      graphics.fillStyle(0xf5d6ae).fillEllipse(14, 28, 10, 8)
    })
  }

  private groundObject(object: MapObject, x: number, y: number): number {
    const { asset } = object
    const building =
      asset === 'cottage-wood' ||
      asset === 'cottage-mushroom' ||
      asset === 'slot-farm-barn' ||
      asset === 'slot-holdem-tavern'
    const tree = ['tree', 'cherry-tree', 'treehouse', 'bamboo'].includes(asset)
    if (!building && !tree) return 1
    const shadow = this.scene.add.graphics().setDepth(LOBBY_LAYOUT.depth.decorBase)
    this.items.push(shadow)
    const width = object.w * this.tileSize
    if (tree) {
      shadow
        .fillStyle(0x4c5226, 0.18)
        .fillEllipse(x + width * 0.05, y - 2, width * 0.66, width * 0.12)
      return 1
    }
    const wood = asset === 'cottage-wood'
    const corner = wood ? 0.34 : 0.39
    const front = wood ? 0 : -0.04
    const rise = wood ? 0.2 : 0.13
    shadow.setPosition(x, y).setScale(width)
    for (const offset of [0.035, 0.01]) {
      shadow
        .fillStyle(0x492e19, offset === 0.01 ? 0.26 : 0.12)
        .beginPath()
        .moveTo(-corner - offset, -rise)
        .lineTo(front, -0.46)
        .lineTo(corner + offset * 2, -rise)
        .lineTo(corner + offset * 2, -rise + offset)
        .lineTo(front, offset)
        .lineTo(-corner - offset, -rise + offset)
        .closePath()
        .fillPath()
    }
    return wood ? 0.92 : 0.99
  }

  private ensurePlaceholder(object: MapObject): string {
    const { placeholder } = DECOR_CONFIG
    const width = object.w * LOBBY_LAYOUT.artBasePx
    const height = object.h * LOBBY_LAYOUT.artBasePx
    const key = `${DRAWN_TEXTURES.objectPrefix}${object.w}x${object.h}:${object.solid ? 'solid' : 'flat'}`

    return ensureDrawnTexture(this.scene, key, width, height, (graphics) => {
      if (!object.solid) {
        graphics.fillStyle(placeholder.flat, placeholder.flatAlpha)
        graphics.fillRoundedRect(2, 2, width - 4, height - 4, placeholder.radius)
        return
      }
      const frontHeight = Math.round(height * placeholder.frontShare)
      graphics
        .fillStyle(placeholder.front)
        .fillRoundedRect(1, 1, width - 2, height - 2, placeholder.radius)
      graphics
        .fillStyle(placeholder.top)
        .fillRoundedRect(1, 1, width - 2, height - frontHeight, placeholder.radius)
      graphics
        .lineStyle(2, placeholder.edge)
        .strokeRoundedRect(1, 1, width - 2, height - 2, placeholder.radius)
    })
  }

  private addPortal(theme: LobbyTheme, namespace: string, portal: Portal): void {
    const rect = boundingRect(portal.tiles)
    const entrance = this.world.objectAt(rect.x, rect.y - 1)
    if (entrance?.interaction?.kind === 'game' && entrance.interaction.gameId === portal.id) return
    const reference = theme.portals?.[portal.id] ?? theme.portal
    const sprite = addArtSprite(
      this.scene,
      this.assetLoader.resolveRef(reference, namespace),
      (rect.x + rect.w / 2) * this.tileSize,
      (rect.y + rect.h / 2) * this.tileSize,
    )
      .setDisplaySize(rect.w * this.tileSize, rect.h * this.tileSize)
      .setDepth(LOBBY_LAYOUT.depth.portals)
    this.items.push(sprite)
  }

  private addZone(zone: MapZoneSpec, zoom: number): void {
    const { zone: area, label } = DECOR_CONFIG
    const left = zone.x * this.tileSize + area.inset
    const top = zone.y * this.tileSize + area.inset
    const width = zone.w * this.tileSize - area.inset * 2
    const height = zone.h * this.tileSize - area.inset * 2

    if (zone.h > 1) {
      const outline = this.scene.add.graphics().setDepth(LOBBY_LAYOUT.depth.zoneArea)
      outline
        .fillStyle(area.fill, area.fillAlpha * 0.5)
        .fillRoundedRect(left, top, width, height, area.radius)
      outline
        .lineStyle(1, area.fill, area.lineAlpha)
        .strokeRoundedRect(left, top, width, height, area.radius)
      this.items.push(outline)
    }

    const text = this.scene.add
      .text(0, 0, zone.label, {
        fontFamily: label.fontFamily,
        fontSize: label.fontSize,
        color: label.color,
      })
      .setOrigin(0.5, 0.5)
    const pillWidth = text.width + label.paddingX * 2
    const pillHeight = text.height + label.paddingY * 2
    const pill = this.scene.add.graphics()
    pill.fillStyle(label.pill, label.pillAlpha)
    pill.fillRoundedRect(-pillWidth / 2, -pillHeight / 2, pillWidth, pillHeight, pillHeight / 2)

    const badge = this.scene.add
      .container(left + width / 2, top + (label.marginTop + pillHeight / 2) / zoom, [pill, text])
      .setScale(1 / zoom)
      .setDepth(LOBBY_LAYOUT.depth.zoneLabels)
    this.items.push(badge)
  }
}

export { LobbyDecorLayer }
