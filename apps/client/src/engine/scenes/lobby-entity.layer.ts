import { canMaskFrame } from '@/engine/avatar-pattern.helper.ts'
import { chairAction } from './lobby-avatar.helper.ts'
import type { LobbyEntity, ResolvedAvatarVisual, TilePoint } from '@/engine/types.ts'
import type { AvatarSpec } from '@/shared/types.ts'
import { DEFAULT_CHARACTER_ACTIONS, type CharacterAction } from '@/shared/lobby/actions.catalog.ts'
import { DRAWN_TEXTURES, ensureDrawnTexture } from './lobby-art.helper.ts'
import { LOBBY_LAYOUT } from './lobby-layout.helper.ts'
import { actionFrame, actionName } from '@/shared/assets/action-pattern.helper.ts'

import { LobbyEntityPersonalLayer } from './lobby-entity-personal.layer.ts'
import { ENTITY_LAYER_CONFIG, type EntityNode } from './lobby-entity-base.layer.ts'

class LobbyEntityLayer extends LobbyEntityPersonalLayer {
  headOf(entityId: string): TilePoint | null {
    const node = this.nodes.get(entityId)
    if (!node) return null
    const { x, y, displayHeight } = node.sprite
    return { x, y: y - (node.headHeight ?? displayHeight) }
  }

  playFloatingBadge(entityId: string, text: string, color = '#fbbf24'): void {
    const node = this.nodes.get(entityId)
    if (!node || this.isDestroyed) return
    const badge = this.scene.add
      .text(node.sprite.x, node.sprite.y - this.tileSize * 1.2, text, {
        fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
        fontSize: '20px',
        color,
      })
      .setOrigin(0.5)
      .setDepth(LOBBY_LAYOUT.depth.bubbles + 2)
    this.effects.add(badge)
    this.scene.tweens.add({
      targets: badge,
      y: badge.y - this.tileSize * 1.2,
      alpha: 0,
      duration: 1400,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        badge.destroy()
        this.effects.delete(badge)
      },
    })
  }

  protected isWalkSheet(
    visual: ResolvedAvatarVisual['visual'],
  ): visual is Extract<ResolvedAvatarVisual['visual'], { texture: string }> {
    return (
      'texture' in visual &&
      visual.frame === undefined &&
      this.scene.textures.exists(visual.texture) &&
      this.scene.textures.get(visual.texture).frameTotal > ENTITY_LAYER_CONFIG.walkSheet.frames
    )
  }

  protected applyActionVisual(
    node: EntityNode,
    spec: AvatarSpec,
    activeNamespace: string,
  ): boolean {
    const facing = node.entity.motion.facing
    const action = this.actionOf(node.entity)
    if (action?.visual) {
      const resolved = this.avatarService.resolveVisual(
        { ...spec, presetId: 'default' },
        { default: action.visual },
        activeNamespace,
        facing,
      )
      if (
        ('animation' in resolved.visual && this.scene.anims.exists(resolved.visual.animation)) ||
        ('texture' in resolved.visual && this.scene.textures.exists(resolved.visual.texture))
      ) {
        this.avatarService.applyToSprite(node.sprite, resolved, true)
        node.sprite.setDisplaySize(this.legacyTile(node), this.legacyTile(node))
        this.syncOverlay(node, spec, true)
        return true
      }
    }

    return false
  }

  protected applyCustomImage(node: EntityNode, customImageUrl: string): void {
    node.sprite.setFlipX(node.entity.motion.facing === 'left')
    if (node.customUrl === customImageUrl && node.customTextureKey !== null) {
      node.sprite.setTexture(node.customTextureKey)
      this.fitCustomImage(node)
      return
    }
    if (node.customUrl === customImageUrl) {
      this.fitCustomImage(node)
      return
    }

    node.customUrl = customImageUrl
    const request = ++node.customRequest
    node.customTextureKey = null
    node.sprite.setDisplaySize(this.legacyTile(node), this.legacyTile(node))

    this.avatarService
      .loadCustomImage(this.scene, customImageUrl)
      .then((textureKey) => {
        if (
          this.isDestroyed ||
          this.nodes.get(node.entity.id) !== node ||
          node.customRequest !== request ||
          node.entity.spec.customImageUrl !== customImageUrl ||
          node.entity.appearanceRef !== undefined ||
          node.customUrl !== customImageUrl
        ) {
          this.avatarService.releaseTexture(this.scene, textureKey)
          return
        }
        node.customTextureKey = textureKey
        node.sprite.setTexture(textureKey)
        this.fitCustomImage(node)
      })
      .catch(() => {})
  }

  protected applyCustomActions(node: EntityNode, url: string): boolean {
    if (node.actionUrl !== url) {
      node.actionUrl = url
      const request = ++node.actionRequest
      node.actionTextureKey = null
      void this.avatarService
        .loadActionSheet(this.scene, url)
        .then((key) => {
          if (
            !this.isDestroyed &&
            this.nodes.get(node.entity.id) === node &&
            node.actionRequest === request
          )
            node.actionTextureKey = key
          else this.avatarService.releaseTexture(this.scene, key)
        })
        .catch(() => {})
    }
    if (!node.actionTextureKey) return false
    node.renderedActionSheet = true
    if (node.sprite.anims.isPlaying) node.sprite.anims.stop()
    node.sprite
      .setTexture(
        node.actionTextureKey,
        actionFrame(
          actionName(
            chairAction(node.entity.action),
            node.entity.motion.moving && !node.entity.motion.mount,
          ),
          this.scene.time.now,
        ),
      )
      .setFlipX(node.entity.motion.facing === 'left')
      .setDisplaySize(this.legacyTile(node) * 2, this.legacyTile(node) * 2)
      .setOrigin(0.5, 58 / 64)
    return true
  }

  protected releaseCustomImage(node: EntityNode): void {
    node.customRequest += 1
    if (node.customTextureKey) this.avatarService.releaseTexture(this.scene, node.customTextureKey)
    node.customTextureKey = null
    node.customUrl = null
  }

  protected releaseActionSheet(node: EntityNode): void {
    node.actionRequest += 1
    if (node.actionTextureKey) this.avatarService.releaseTexture(this.scene, node.actionTextureKey)
    node.actionTextureKey = null
    node.actionUrl = null
  }

  protected fitCustomImage(node: EntityNode): void {
    const { sprite } = node
    const tile = this.legacyTile(node)
    sprite.setScale(Math.min(tile / sprite.width, (tile * 1.5) / sprite.height))
  }

  protected actionOf(entity: LobbyEntity): CharacterAction | undefined {
    if (!entity.action || entity.motion.moving) return undefined
    return (
      this.actions[entity.spec.presetId]?.[entity.action] ??
      this.actions.default?.[entity.action] ??
      DEFAULT_CHARACTER_ACTIONS[entity.action]
    )
  }

  protected syncOverlay(node: EntityNode, spec: AvatarSpec, allowsPattern: boolean): void {
    const renderer = this.scene.game?.renderer
    const software = renderer && 'currentContext' in renderer && !('gl' in renderer)
    const reaction = software ? this.reactions.styleOf(node.entity.id) : null
    const tint = software ? (reaction?.tint ?? node.baseTint) : null
    const frame = node.sprite.frame
    const patternKey =
      node.appearanceReady && canMaskFrame(frame)
        ? this.avatarService.ensurePatternOverlay(
            this.scene,
            allowsPattern ? (spec.pattern ?? 'none') : 'none',
            spec.tint,
            frame,
            tint,
            reaction?.fill,
          )
        : null

    if (patternKey === null) {
      node.overlay?.destroy()
      node.overlay = null
      if (node.patternTextureKey)
        this.avatarService.releaseTexture(this.scene, node.patternTextureKey)
      node.patternTextureKey = null
      return
    }

    const texture = this.scene.textures.get(patternKey)
    const name = String(frame.name)
    if (!texture.has(name)) {
      texture.add(name, 0, frame.cutX, frame.cutY, frame.cutWidth, frame.cutHeight)
    }
    node.overlay ??= this.scene.add.image(node.sprite.x, node.sprite.y, patternKey, name)
    node.overlay.setTexture(patternKey, name)
    if (node.patternTextureKey !== patternKey) {
      this.avatarService.retainTexture(this.scene, patternKey)
      if (node.patternTextureKey)
        this.avatarService.releaseTexture(this.scene, node.patternTextureKey)
      node.patternTextureKey = patternKey
    }
  }

  protected ensurePlaceholder(): string {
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
