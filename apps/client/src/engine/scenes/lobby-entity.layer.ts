import type Phaser from 'phaser'
import { normalizeAvatarSpec, type AvatarService } from '@/engine/avatar.ts'
import type { AvatarVisual, LobbyEntity } from '@/engine/types.ts'
import type { LobbyNameTagStyle } from '@/shared/lobby/theme.dto.ts'

const ENTITY_LAYER_CONFIG = {
  fallbackAvatarKey: 'lobby:fallback-avatar',
  fallbackAvatarColor: 0x3b82f6,
  defaultNameTag: {
    color: '#f8fafc',
    background: '#0f172a',
  },
  depth: {
    entityBase: 10,
    overlayOffset: 0.1,
    nameTagBase: 1000,
  },
  nameTagStyle: {
    fontFamily: 'sans-serif',
    fontSize: '12px',
    paddingX: 4,
    paddingY: 2,
    offsetY: -22,
  },
} as const

interface EntityVisualNode {
  sprite: Phaser.GameObjects.Sprite
  overlay: Phaser.GameObjects.Image | null
  nameTag: Phaser.GameObjects.Text | null
  customUrl: string | null
  customTextureKey: string | null
}

class LobbyEntityLayer {
  private readonly scene: Phaser.Scene
  private readonly tileSize: number
  private readonly avatarService: AvatarService
  private readonly avatarPresets?: Readonly<Record<string, AvatarVisual>>
  private readonly nodes = new Map<string, EntityVisualNode>()

  private followedEntityId: string | null = null
  private nameTagColors: LobbyNameTagStyle = ENTITY_LAYER_CONFIG.defaultNameTag
  private isDestroyed = false

  constructor(
    scene: Phaser.Scene,
    tileSize: number,
    avatarService: AvatarService,
    avatarPresets?: Readonly<Record<string, AvatarVisual>>,
  ) {
    this.scene = scene
    this.tileSize = tileSize
    this.avatarService = avatarService
    this.avatarPresets = avatarPresets
  }

  sync(entities: readonly LobbyEntity[], activeNamespace: string): void {
    const activeIds = new Set(entities.map((entity) => entity.id))
    this.removeDeparted(activeIds)

    for (const entity of entities) {
      this.upsert(entity, activeNamespace)
    }
  }

  setNameTagStyle(nameTag?: LobbyNameTagStyle): void {
    this.nameTagColors = nameTag ?? ENTITY_LAYER_CONFIG.defaultNameTag
    const style = this.buildNameTagStyle()

    for (const node of this.nodes.values()) {
      node.nameTag?.setStyle(style)
    }
  }

  destroy(): void {
    this.isDestroyed = true
    this.followedEntityId = null

    for (const node of this.nodes.values()) {
      node.sprite.destroy()
      node.overlay?.destroy()
      node.nameTag?.destroy()
    }
    this.nodes.clear()
  }

  private removeDeparted(activeIds: ReadonlySet<string>): void {
    for (const [entityId, node] of this.nodes.entries()) {
      if (activeIds.has(entityId)) {
        continue
      }

      if (this.followedEntityId === entityId) {
        this.scene.cameras.main.stopFollow()
        this.followedEntityId = null
      }

      node.sprite.destroy()
      node.overlay?.destroy()
      node.nameTag?.destroy()
      this.nodes.delete(entityId)
    }
  }

  private upsert(entity: LobbyEntity, activeNamespace: string): void {
    const worldX = (entity.motion.px + 0.5) * this.tileSize
    const worldY = (entity.motion.py + 0.5) * this.tileSize
    const entityDepth = ENTITY_LAYER_CONFIG.depth.entityBase + entity.motion.py

    const node = this.getOrCreateNode(entity.id, worldX, worldY)
    node.sprite.setPosition(worldX, worldY).setDepth(entityDepth)

    this.applyAppearance(node, entity, activeNamespace)
    this.syncOverlay(node, entity, worldX, worldY, entityDepth)
    this.syncNameTag(node, entity, worldX, worldY)

    if (entity.isSelf && this.followedEntityId !== entity.id) {
      this.scene.cameras.main.startFollow(node.sprite, true)
      this.followedEntityId = entity.id
    }
  }

  private getOrCreateNode(entityId: string, worldX: number, worldY: number): EntityVisualNode {
    const existing = this.nodes.get(entityId)
    if (existing) {
      return existing
    }

    const fallbackKey = this.ensureFallbackTexture()
    const sprite = this.scene.add
      .sprite(worldX, worldY, fallbackKey)
      .setDisplaySize(this.tileSize, this.tileSize)

    const node: EntityVisualNode = {
      sprite,
      overlay: null,
      nameTag: null,
      customUrl: null,
      customTextureKey: null,
    }
    this.nodes.set(entityId, node)
    return node
  }

  private applyAppearance(
    node: EntityVisualNode,
    entity: LobbyEntity,
    activeNamespace: string,
  ): void {
    const normalizedSpec = normalizeAvatarSpec(entity.spec)

    if (normalizedSpec.customImageUrl) {
      this.applyCustomImage(node, normalizedSpec.customImageUrl, entity)
      return
    }

    node.customUrl = null
    node.customTextureKey = null

    if (this.avatarPresets) {
      const resolved = this.avatarService.resolveVisual(
        normalizedSpec,
        this.avatarPresets,
        activeNamespace,
        entity.motion.facing,
      )
      this.avatarService.applyToSprite(node.sprite, resolved, entity.motion.moving)
      node.sprite.setDisplaySize(this.tileSize, this.tileSize)
      return
    }

    this.applyTintAndFacing(node.sprite, normalizedSpec.tint, entity.motion.facing === 'left')
  }

  private applyCustomImage(
    node: EntityVisualNode,
    customImageUrl: string,
    entity: LobbyEntity,
  ): void {
    const flipX = entity.motion.facing === 'left'
    if (node.customUrl === customImageUrl && node.customTextureKey !== null) {
      node.sprite.setTexture(node.customTextureKey).setDisplaySize(this.tileSize, this.tileSize)
      this.applyTintAndFacing(node.sprite, entity.spec.tint, flipX)
      return
    }

    node.customUrl = customImageUrl
    node.customTextureKey = null
    this.applyTintAndFacing(node.sprite, entity.spec.tint, flipX)

    this.avatarService
      .loadCustomImage(this.scene, customImageUrl)
      .then((textureKey) => {
        if (this.isDestroyed || node.customUrl !== customImageUrl) {
          return
        }
        node.customTextureKey = textureKey
        node.sprite.setTexture(textureKey).setDisplaySize(this.tileSize, this.tileSize)
      })
      .catch(() => {})
  }

  private applyTintAndFacing(
    sprite: Phaser.GameObjects.Sprite,
    tint: string | undefined,
    flipX: boolean,
  ): void {
    sprite.setFlipX(flipX)
    if (tint) {
      sprite.setTint(Number.parseInt(tint.slice(1), 16))
    } else {
      sprite.clearTint()
    }
  }

  private syncOverlay(
    node: EntityVisualNode,
    entity: LobbyEntity,
    worldX: number,
    worldY: number,
    entityDepth: number,
  ): void {
    const normalizedSpec = normalizeAvatarSpec(entity.spec)
    const patternKey = this.avatarService.ensurePatternOverlay(
      this.scene,
      normalizedSpec.pattern ?? 'none',
      normalizedSpec.tint,
    )

    if (patternKey === null) {
      node.overlay?.destroy()
      node.overlay = null
      return
    }

    if (!node.overlay) {
      node.overlay = this.scene.add.image(worldX, worldY, patternKey)
    } else {
      node.overlay.setTexture(patternKey)
    }

    node.overlay
      .setPosition(worldX, worldY)
      .setDisplaySize(this.tileSize, this.tileSize)
      .setDepth(entityDepth + ENTITY_LAYER_CONFIG.depth.overlayOffset)
  }

  private syncNameTag(
    node: EntityVisualNode,
    entity: LobbyEntity,
    worldX: number,
    worldY: number,
  ): void {
    if (!entity.label) {
      node.nameTag?.destroy()
      node.nameTag = null
      return
    }

    const nameTagY = worldY + ENTITY_LAYER_CONFIG.nameTagStyle.offsetY
    const nameTagDepth = ENTITY_LAYER_CONFIG.depth.nameTagBase + entity.motion.py

    if (!node.nameTag) {
      node.nameTag = this.scene.add
        .text(worldX, nameTagY, entity.label, this.buildNameTagStyle())
        .setOrigin(0.5, 1)
    } else {
      node.nameTag.setText(entity.label)
    }

    node.nameTag.setPosition(worldX, nameTagY).setDepth(nameTagDepth)
  }

  private buildNameTagStyle(): Phaser.Types.GameObjects.Text.TextStyle {
    return {
      fontFamily: ENTITY_LAYER_CONFIG.nameTagStyle.fontFamily,
      fontSize: ENTITY_LAYER_CONFIG.nameTagStyle.fontSize,
      color: this.nameTagColors.color,
      backgroundColor: this.nameTagColors.background,
      padding: {
        x: ENTITY_LAYER_CONFIG.nameTagStyle.paddingX,
        y: ENTITY_LAYER_CONFIG.nameTagStyle.paddingY,
      },
    }
  }

  private ensureFallbackTexture(): string {
    const key = ENTITY_LAYER_CONFIG.fallbackAvatarKey
    if (!this.scene.textures.exists(key)) {
      this.scene.textures.addFlatColor(
        key,
        this.tileSize,
        this.tileSize,
        ENTITY_LAYER_CONFIG.fallbackAvatarColor,
        255,
      )
    }
    return key
  }
}

export { LobbyEntityLayer }
