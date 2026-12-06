import type Phaser from 'phaser'
import { normalizeAvatarSpec, type AvatarService } from '@/engine/avatar.ts'
import { PHASER_CONSTANTS } from '@/engine/constants.ts'
import type { AvatarVisual, LobbyEntity } from '@/engine/types.ts'
import type { LobbyNameTagStyle } from '@/shared/lobby/theme.dto.ts'
import type { AvatarSpec } from '@/shared/types.ts'
import { DRAWN_TEXTURES, ensureDrawnTexture, hexToNumber } from './lobby-art.helper.ts'
import { LobbyChromeLayer } from './lobby-chrome.layer.ts'
import { artScale, entityPlacement, LOBBY_LAYOUT } from './lobby-layout.helper.ts'
import type { LobbyReactionLayer } from './lobby-reaction.layer.ts'

const ENTITY_LAYER_CONFIG = {
  walkSheet: { columns: 3, frames: 12, rows: { down: 0, left: 1, right: 2, up: 3 } },
  placeholder: { width: 32, height: 48, body: 0xe2e8f0, outline: 0x334155, eyes: 0x1e293b },
  followLerp: 0.12,
} as const

interface EntityNode {
  entity: LobbyEntity
  sprite: Phaser.GameObjects.Sprite
  overlay: Phaser.GameObjects.Image | null
  baseTint: number | null
  customUrl: string | null
  customTextureKey: string | null
}

class LobbyEntityLayer {
  private readonly scene: Phaser.Scene
  private readonly tileSize: number
  private readonly avatarService: AvatarService
  private readonly reactions: LobbyReactionLayer
  private readonly chrome: LobbyChromeLayer
  private readonly nodes = new Map<string, EntityNode>()

  private presets: Readonly<Record<string, AvatarVisual>> = {}
  private followedEntityId: string | null = null
  private isDestroyed = false

  constructor(
    scene: Phaser.Scene,
    tileSize: number,
    avatarService: AvatarService,
    reactions: LobbyReactionLayer,
  ) {
    this.scene = scene
    this.tileSize = tileSize
    this.avatarService = avatarService
    this.reactions = reactions
    this.chrome = new LobbyChromeLayer(scene)
  }

  setTheme(
    presets: Readonly<Record<string, AvatarVisual>>,
    nameTag: LobbyNameTagStyle | undefined,
    zoom: number,
  ): void {
    this.presets = presets
    this.chrome.setStyle(nameTag, zoom)
  }

  sync(entities: readonly LobbyEntity[], activeNamespace: string): void {
    const activeIds = new Set(entities.map((entity) => entity.id))
    for (const entityId of this.nodes.keys()) {
      if (!activeIds.has(entityId)) {
        this.remove(entityId)
      }
    }

    for (const entity of entities) {
      this.upsert(entity, activeNamespace)
    }
  }

  spriteOf(entityId: string): Phaser.GameObjects.Sprite | null {
    return this.nodes.get(entityId)?.sprite ?? null
  }

  layout(): void {
    for (const node of this.nodes.values()) {
      this.place(node)
    }
  }

  destroy(): void {
    this.isDestroyed = true
    for (const entityId of [...this.nodes.keys()]) {
      this.remove(entityId)
    }
    this.chrome.destroy()
  }

  private remove(entityId: string): void {
    const node = this.nodes.get(entityId)
    if (this.followedEntityId === entityId) {
      this.scene.cameras.main.stopFollow()
      this.followedEntityId = null
    }

    node?.sprite.destroy()
    node?.overlay?.destroy()
    this.chrome.remove(entityId)
    this.reactions.stop(entityId)
    this.nodes.delete(entityId)
  }

  private upsert(entity: LobbyEntity, activeNamespace: string): void {
    let node = this.nodes.get(entity.id)
    if (!node) {
      const sprite = this.scene.add.sprite(0, 0, this.ensurePlaceholder()).setOrigin(0.5, 1)
      node = {
        entity,
        sprite,
        overlay: null,
        baseTint: null,
        customUrl: null,
        customTextureKey: null,
      }
      this.nodes.set(entity.id, node)
    }

    node.entity = entity
    this.applyAppearance(node, activeNamespace)
    this.chrome.sync(entity)
    this.place(node)

    if (entity.isSelf && this.followedEntityId !== entity.id) {
      const { followLerp } = ENTITY_LAYER_CONFIG
      const camera = this.scene.cameras.main
      camera.startFollow(node.sprite, true, followLerp, followLerp)
      camera.centerOn(node.sprite.x, node.sprite.y)
      this.followedEntityId = entity.id
    }
  }

  private place(node: EntityNode): void {
    const { id, motion } = node.entity
    const placement = entityPlacement({ x: motion.px, y: motion.py }, this.tileSize)
    const style = this.reactions.styleOf(id)
    const tint = style ? style.tint : node.baseTint

    node.sprite.setPosition(placement.x, placement.y + (style?.lift ?? 0)).setDepth(placement.depth)
    if (tint === null) {
      node.sprite.clearTint()
    } else {
      node.sprite.setTint(tint)
    }
    node.sprite.setTintMode(style?.fill ? PHASER_CONSTANTS.tintFill : PHASER_CONSTANTS.tintMultiply)

    node.overlay
      ?.setPosition(node.sprite.x, node.sprite.y)
      .setDepth(placement.depth + LOBBY_LAYOUT.depth.overlayBias)
    this.chrome.place(id, placement.x, node.sprite.y - node.sprite.displayHeight, motion.py)
  }

  private applyAppearance(node: EntityNode, activeNamespace: string): void {
    const spec = normalizeAvatarSpec(node.entity.spec)
    const { facing, moving, frame } = node.entity.motion
    node.baseTint = spec.tint ? hexToNumber(spec.tint) : null

    if (spec.customImageUrl) {
      this.applyCustomImage(node, spec.customImageUrl)
      this.syncOverlay(node, spec, true)
      return
    }

    node.customUrl = null
    node.customTextureKey = null

    if (!this.presets[spec.presetId] && !this.presets.default) {
      node.sprite.setTexture(this.ensurePlaceholder()).setFlipX(facing === 'left')
      node.sprite.setScale(artScale(this.tileSize))
      this.syncOverlay(node, spec, false)
      return
    }

    const resolved = this.avatarService.resolveVisual(spec, this.presets, activeNamespace, facing)
    const visual = resolved.visual
    const isWalkSheet =
      'texture' in visual &&
      visual.frame === undefined &&
      this.scene.textures.exists(visual.texture) &&
      this.scene.textures.get(visual.texture).frameTotal > ENTITY_LAYER_CONFIG.walkSheet.frames

    if (isWalkSheet) {
      const { columns, rows } = ENTITY_LAYER_CONFIG.walkSheet
      node.sprite.setTexture(visual.texture, rows[facing] * columns + frame).setFlipX(false)
      node.sprite.setScale(artScale(this.tileSize))
    } else {
      this.avatarService.applyToSprite(node.sprite, resolved, moving)
      node.sprite.setDisplaySize(this.tileSize, this.tileSize)
    }
    this.syncOverlay(node, spec, !isWalkSheet)
  }

  private applyCustomImage(node: EntityNode, customImageUrl: string): void {
    node.sprite.setFlipX(node.entity.motion.facing === 'left')
    if (node.customUrl === customImageUrl && node.customTextureKey !== null) {
      node.sprite.setTexture(node.customTextureKey).setDisplaySize(this.tileSize, this.tileSize)
      return
    }

    node.customUrl = customImageUrl
    node.customTextureKey = null
    node.sprite.setDisplaySize(this.tileSize, this.tileSize)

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

  private syncOverlay(node: EntityNode, spec: AvatarSpec, allowsPattern: boolean): void {
    const patternKey = allowsPattern
      ? this.avatarService.ensurePatternOverlay(this.scene, spec.pattern ?? 'none', spec.tint)
      : null

    if (patternKey === null) {
      node.overlay?.destroy()
      node.overlay = null
      return
    }

    node.overlay ??= this.scene.add
      .image(node.sprite.x, node.sprite.y, patternKey)
      .setOrigin(0.5, 1)
    node.overlay.setTexture(patternKey).setDisplaySize(this.tileSize, this.tileSize)
  }

  private ensurePlaceholder(): string {
    const { width, height, body, outline, eyes } = ENTITY_LAYER_CONFIG.placeholder
    return ensureDrawnTexture(this.scene, DRAWN_TEXTURES.avatar, width, height, (graphics) => {
      graphics.fillStyle(body).fillRoundedRect(7, 20, 18, 26, 8)
      graphics.fillCircle(16, 13, 9)
      graphics.lineStyle(2, outline).strokeRoundedRect(7, 20, 18, 26, 8)
      graphics.strokeCircle(16, 13, 9)
      graphics.fillStyle(eyes).fillCircle(12.5, 13, 1.5).fillCircle(19.5, 13, 1.5)
    })
  }
}

export { LobbyEntityLayer }
