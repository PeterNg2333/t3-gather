import { campusSign } from '@/shared/lobby/campus.catalog.ts'
import { fitOfficeArt, roomPlaque } from './lobby-furnishing.helper.ts'
import { seasonAt } from '@/shared/lobby/seasons.catalog.ts'
import type Phaser from 'phaser'
import type { AssetLoader } from '@/engine/asset-loader.ts'
import type {
  FootVoteOverlay,
  MapObject,
  MapZoneSpec,
  Portal,
  TilePoint,
  WorldMap,
} from '@/engine/types.ts'
import type { LobbyTheme } from '@/shared/lobby/theme.dto.ts'
import { addArtSprite, DRAWN_TEXTURES, ensureDrawnTexture } from './lobby-art.helper.ts'
import { artScale, boundingRect, LOBBY_LAYOUT, objectPlacement } from './lobby-layout.helper.ts'
import {
  buildFootVoteZoneObjects,
  buildPortalBadgeObjects,
  DECOR_CONFIG,
} from './lobby-office-decor.helper.ts'
import { AvatarService } from '@/engine/avatar.ts'
import { isUploadedImage } from '@/shared/assets/upload.helper.ts'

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
  private readonly portalBadgeItems: Phaser.GameObjects.GameObject[] = []
  private readonly footVoteItems: Phaser.GameObjects.GameObject[] = []
  private readonly labels: Phaser.GameObjects.Container[] = []
  private readonly signs = new Map<Phaser.GameObjects.GameObject, TilePoint>()
  private readonly swaying: Phaser.GameObjects.Sprite[] = []
  private readonly imageKeys: string[] = []
  private generation = 0
  private lastZoom = 1
  private portalBadges: Readonly<Record<string, string>> = {}
  private footVoteOverlay: FootVoteOverlay | null = null
  private readonly images = new AvatarService()

  constructor(scene: Phaser.Scene, world: WorldMap, tileSize: number, assetLoader: AssetLoader) {
    this.scene = scene
    this.world = world
    this.tileSize = tileSize
    this.assetLoader = assetLoader
  }

  render(theme: LobbyTheme, namespace: string, zoom: number): void {
    this.clearVisuals()
    this.lastZoom = zoom
    this.world.objects.forEach((object) => this.addObject(theme, namespace, object))
    this.world.portals.forEach((portal) => this.addPortal(theme, namespace, portal))
    for (const zone of this.world.zones) {
      if (['Game boulevard', 'Cottage lane', 'Grand plaza', 'Office · 777'].includes(zone.label))
        continue
      const plaque = roomPlaque(this.scene, zone, this.tileSize)
      if (plaque) this.items.push(plaque)
      else this.addZone(zone, zoom)
    }
    for (const object of this.world.objects) {
      const label = campusSign(object)
      if (label) this.addSign(object, label, zoom)
    }
    this.renderPortalBadges()
    this.renderFootVoteZones()
  }

  setPortalBadges(badges: Readonly<Record<string, string>>): void {
    const keys = Object.keys(badges)
    if (
      keys.length === Object.keys(this.portalBadges).length &&
      keys.every((key) => this.portalBadges[key] === badges[key])
    ) {
      return
    }
    this.portalBadges = { ...badges }
    this.renderPortalBadges()
  }

  setFootVoteZones(active: FootVoteOverlay | null): void {
    const current = this.footVoteOverlay
    if (
      current === active ||
      (current &&
        active &&
        current.optionA === active.optionA &&
        current.optionB === active.optionB &&
        current.countA === active.countA &&
        current.countB === active.countB)
    ) {
      return
    }
    this.footVoteOverlay = active ? { ...active } : null
    this.renderFootVoteZones()
  }

  fitLabels(player?: { px: number; py: number }): void {
    const { worldView: view, zoom, width } = this.scene.cameras.main
    const top = view.top + (width < 640 ? 39 : 52) / zoom
    const bottom = view.bottom - 72 / zoom
    for (const label of this.labels) {
      if (player && !this.signs.has(label)) {
        const gapX = Math.abs(label.x - (player.px + 0.5) * this.tileSize) - label.displayWidth / 2
        const gapY = Math.abs(label.y - player.py * this.tileSize) - label.displayHeight / 2
        if (gapX < this.tileSize * 1.5 && gapY < this.tileSize * 1.2) {
          label.setVisible(false)
          continue
        }
      }
      const dx = Math.min(label.x - view.left, view.right - label.x) - label.displayWidth / 2
      const dy = Math.min(label.y - top, bottom - label.y) - label.displayHeight / 2
      const margin = Math.min(dx, dy) * zoom
      label.setVisible(margin > 0)
      if (margin > 0) label.setAlpha(Math.min(1, margin / 8))
    }
  }

  signTarget(over: readonly Phaser.GameObjects.GameObject[]): TilePoint | undefined {
    return this.signs.get(over[0])
  }

  swayingSprites(): readonly Phaser.GameObjects.Sprite[] {
    return this.swaying
  }

  destroy(): void {
    this.clearVisuals()
    this.portalBadges = {}
    this.footVoteOverlay = null
  }

  private clearVisuals(): void {
    this.generation += 1
    for (const item of this.items) {
      item.destroy()
    }
    this.items.length = 0
    this.labels.length = 0
    this.signs.clear()
    this.swaying.length = 0
    this.clearPortalBadgeVisuals()
    this.clearFootVoteVisuals()
    for (const key of this.imageKeys) this.images.releaseTexture(this.scene, key)
    this.imageKeys.length = 0
  }

  private clearPortalBadgeVisuals(): void {
    for (const item of this.portalBadgeItems) {
      item.destroy()
    }
    this.portalBadgeItems.length = 0
  }

  private clearFootVoteVisuals(): void {
    for (const item of this.footVoteItems) {
      item.destroy()
    }
    this.footVoteItems.length = 0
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
      : this.scene.add.sprite(placement.x, placement.y, this.resolveFallbackTexture(object))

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
    if (!object.imageUrl) fitOfficeArt(sprite, object, this.tileSize)
    if (canopy === 'tree-autumn') {
      const tone = [0xffeeb7, 0xe8bf8a, 0xecfad1, 0xf2c0a0, 0xffdd9e][(object.x + object.y * 3) % 5]
      sprite.setTint(tone)
      sprite.setFlipX(object.x % 2 === 1)
    }
    this.items.push(sprite)
    if (
      !object.imageUrl &&
      ['tree', 'treehouse', 'cherry-tree', 'tree-ginkgo', 'bamboo'].includes(object.asset)
    ) {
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

  private resolveFallbackTexture(object: MapObject): string {
    if (object.asset === 'lobby-cat') return this.ensureCat()
    return this.ensurePlaceholder(object)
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

  private renderPortalBadges(): void {
    this.clearPortalBadgeVisuals()
    if (Object.keys(this.portalBadges).length === 0) return
    this.portalBadgeItems.push(
      ...buildPortalBadgeObjects(
        this.scene,
        this.world,
        this.tileSize,
        this.lastZoom,
        this.portalBadges,
      ),
    )
  }

  private renderFootVoteZones(): void {
    this.clearFootVoteVisuals()
    if (!this.footVoteOverlay) return
    this.footVoteItems.push(
      ...buildFootVoteZoneObjects(this.scene, this.tileSize, this.lastZoom, this.footVoteOverlay),
    )
  }

  private groundObject(object: MapObject, x: number, y: number): number {
    const { asset } = object
    const building = [
      'cottage-wood',
      'cottage-mushroom',
      'cottage-tomato',
      'slot-farm-barn',
      'slot-holdem-tavern',
      'slot-water-balloon',
    ].includes(asset)
    const tree = ['tree', 'cherry-tree', 'tree-ginkgo', 'treehouse', 'bamboo'].includes(asset)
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

  private addSign(object: MapObject, label: string, zoom: number): void {
    const { x, y, depth } = objectPlacement(object, this.tileSize)
    const game = object.interaction?.kind === 'game'
    const text = this.scene.add
      .text(0, 0, label, {
        fontFamily: DECOR_CONFIG.label.fontFamily,
        fontStyle: 'bold',
        fontSize: '14px',
        color: '#fff8df',
        resolution: 2,
      })
      .setOrigin(0.5)
    const w = text.width + 24
    const h = Math.max(28, text.height + 10)
    const board = this.scene.add.graphics()
    board.fillStyle(0x392214, 0.4).fillRoundedRect(-w / 2, -h / 2 + 3, w, h, 7)
    board.fillStyle(game ? 0x214b40 : 0x603e29).fillRoundedRect(-w / 2, -h / 2, w, h, 7)
    board.lineStyle(1.5, 0xf3cb87).strokeRoundedRect(-w / 2 + 1, -h / 2 + 1, w - 2, h - 2, 6)
    const plaque = this.scene.add
      .container(x, y + (game ? 0.06 : -1.1) * this.tileSize, [board, text])
      .setScale(1 / zoom)
      .setSize(w, h)
      .setDepth(depth + LOBBY_LAYOUT.depth.overlayBias)
      .setInteractive({ useHandCursor: true })
    this.items.push(plaque)
    this.labels.push(plaque)
    this.signs.set(plaque, { x: object.x + (object.w - 1) / 2, y: object.y + object.h - 1 })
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
      .setSize(pillWidth, pillHeight)
      .setDepth(LOBBY_LAYOUT.depth.zoneLabels)
    this.labels.push(badge)
    this.items.push(badge)
  }
}

export { LobbyDecorLayer }
