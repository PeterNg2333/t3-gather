import type Phaser from 'phaser'
import { normalizeAvatarSpec, type AvatarService } from '@/engine/avatar.ts'
import { PHASER_CONSTANTS } from '@/engine/constants.ts'
import type { AvatarVisual, LobbyEntity, ResolvedAvatarVisual } from '@/engine/types.ts'
import type { LobbyNameTagStyle } from '@/shared/lobby/theme.dto.ts'
import type { AvatarSpec } from '@/shared/types.ts'
import {
  DEFAULT_CHARACTER_ACTIONS,
  type CharacterAction,
  type CharacterActions,
} from '@/shared/lobby/actions.catalog.ts'
import { DRAWN_TEXTURES, ensureDrawnTexture, hexToNumber } from './lobby-art.helper.ts'
import { LobbyChromeLayer } from './lobby-chrome.layer.ts'
import { artScale, entityPlacement, LOBBY_LAYOUT } from './lobby-layout.helper.ts'
import { actionFrame, actionName, avatarPose } from '@/shared/assets/action-pattern.helper.ts'
import type { LobbyReactionLayer } from './lobby-reaction.layer.ts'
import { horseTexture, mountFrame } from './lobby-horse.helper.ts'

const ENTITY_LAYER_CONFIG = {
  walkSheet: { columns: 3, frames: 12, rows: { down: 0, left: 1, right: 2, up: 3 } },
  placeholder: { width: 32, height: 48, body: 0xe2e8f0, outline: 0x334155, eyes: 0x1e293b },
  followLerp: 0.12,
} as const

interface EntityNode {
  entity: LobbyEntity
  sprite: Phaser.GameObjects.Sprite
  horse?: Phaser.GameObjects.Image
  horseFace?: Phaser.GameObjects.Image
  mountUrl?: string
  mountTextureKey?: string
  overlay: Phaser.GameObjects.Image | null
  baseTint: number | null
  customUrl: string | null
  customTextureKey: string | null
  actionUrl: string | null
  actionTextureKey: string | null
  baseScaleX: number
  baseScaleY: number
  effectAction?: string
  renderedActionSheet: boolean
}

class LobbyEntityLayer {
  private readonly scene: Phaser.Scene
  private readonly tileSize: number
  private readonly avatarService: AvatarService
  private readonly reactions: LobbyReactionLayer
  private readonly chrome: LobbyChromeLayer
  private readonly nodes = new Map<string, EntityNode>()
  private readonly effects = new Set<Phaser.GameObjects.Text>()

  private presets: Readonly<Record<string, AvatarVisual>> = {}
  private followedEntityId: string | null = null
  private isDestroyed = false
  private actions: CharacterActions = {}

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
    actions: CharacterActions = {},
  ): void {
    this.presets = presets
    this.actions = actions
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
    this.effects.forEach((effect) => effect.destroy())
    this.effects.clear()
  }

  private remove(entityId: string): void {
    const node = this.nodes.get(entityId)
    if (this.followedEntityId === entityId) {
      this.scene.cameras.main.stopFollow()
      this.followedEntityId = null
    }

    node?.sprite.destroy()
    node?.horse?.destroy()
    node?.horseFace?.destroy()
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
        actionUrl: null,
        actionTextureKey: null,
        baseScaleX: 1,
        baseScaleY: 1,
        renderedActionSheet: false,
      }
      this.nodes.set(entity.id, node)
    }

    node.entity = entity
    this.applyAppearance(node, activeNamespace)
    const action = this.actionOf(entity)
    node.baseScaleX = node.sprite.scaleX
    node.baseScaleY = node.sprite.scaleY * (action?.scaleY ?? 1)
    this.chrome.sync(entity)
    this.place(node)
    if (entity.action !== node.effectAction) {
      node.effectAction = entity.action
      if (
        entity.action === 'interact' ||
        entity.action === 'celebrate' ||
        entity.action === 'waving'
      ) {
        const effect = this.scene.add
          .text(
            node.sprite.x,
            node.sprite.y - this.tileSize,
            entity.action === 'interact' ? '♥' : '✦',
            { fontSize: '22px', color: '#ff91ad' },
          )
          .setOrigin(0.5)
          .setDepth(LOBBY_LAYOUT.depth.bubbles)
        this.effects.add(effect)
        this.scene.tweens.add({
          targets: effect,
          y: effect.y - this.tileSize,
          alpha: 0,
          duration: 1000,
          onComplete: () => {
            effect.destroy()
            this.effects.delete(effect)
          },
        })
      }
    }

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
    const { tint = node.baseTint, lift = 0, fill = false } = this.reactions.styleOf(id) ?? {}
    const { periodMs = 500, sway = 0, offsetY = 0 } = this.actionOf(node.entity) ?? {}
    const workMotion = Math.sin(this.scene.time.now / periodMs) * sway
    const pose = node.renderedActionSheet
      ? { x: 0, y: 0, scaleY: 1, angle: 0 }
      : avatarPose(
          actionName(node.entity.action, motion.moving && !motion.mount),
          this.scene.time.now,
        )
    const riderLift = this.placeHorse(node, placement.x, placement.y + lift, placement.depth)
    node.sprite
      .setPosition(
        placement.x + workMotion + pose.x,
        placement.y + lift + offsetY + pose.y - riderLift,
      )
      .setScale(node.baseScaleX, node.baseScaleY * pose.scaleY)
      .setAngle(pose.angle)
      .setDepth(placement.depth)
    if (tint === null) {
      node.sprite.clearTint()
    } else {
      node.sprite.setTint(tint)
    }
    node.sprite.setTintMode(fill ? PHASER_CONSTANTS.tintFill : PHASER_CONSTANTS.tintMultiply)

    node.overlay
      ?.setPosition(node.sprite.x, node.sprite.y)
      .setDepth(placement.depth + LOBBY_LAYOUT.depth.overlayBias)
    this.chrome.place(id, placement.x, node.sprite.y - node.sprite.displayHeight, motion.py)
  }

  private placeHorse(node: EntityNode, x: number, y: number, depth: number): number {
    const { mount, facing, frame } = node.entity.motion
    if (!mount) {
      node.horse?.destroy()
      node.horseFace?.destroy()
      delete node.horse
      delete node.horseFace
      return 0
    }

    const scale = artScale(this.tileSize)
    const bias = LOBBY_LAYOUT.depth.overlayBias
    const stride = frame === 1 ? 1 : frame === 2 ? -1 : 0
    const customKey = this.customMountTexture(node)
    if (customKey) {
      node.horseFace?.setVisible(false)
      const sheetFrame = mountFrame(this.scene, customKey, facing)
      node.horse ??= this.scene.add.image(0, 0, customKey).setOrigin(0.5, 1)
      node.horse.setTexture(customKey, sheetFrame).setFlipX(facing === 'left')
      const fit = Math.min(
        (this.tileSize * 1.5) / node.horse.width,
        (this.tileSize * 1.25) / node.horse.height,
      )
      node.horse
        .setScale(fit)
        .setPosition(x, y - (stride === 0 ? 0 : scale))
        .setDepth(depth - bias)
      return node.horse.displayHeight * 0.55
    }
    const texture = horseTexture(this.scene, facing, stride)
    node.horse ??= this.scene.add.image(0, 0, texture).setOrigin(0.5, 1)
    node.horse
      .setTexture(texture)
      .setFlipX(facing === 'left')
      .setScale(scale)
      .setPosition(x, y)
      .setDepth(depth - bias)

    if (facing === 'down') {
      const face = horseTexture(this.scene, 'face', 0)
      node.horseFace ??= this.scene.add.image(0, 0, face).setOrigin(0.5, 1)
      node.horseFace
        .setPosition(x, y)
        .setScale(scale)
        .setDepth(depth + 2 * bias)
        .setVisible(true)
    } else {
      node.horseFace?.setVisible(false)
    }
    return scale * (frame ? 21 : 20)
  }

  private customMountTexture(node: EntityNode): string | null {
    const url = node.entity.spec.customMountImageUrl
    if (!url) {
      delete node.mountUrl
      delete node.mountTextureKey
      return null
    }
    if (node.mountUrl === url) return node.mountTextureKey ?? null
    node.mountUrl = url
    delete node.mountTextureKey
    this.avatarService
      .loadCustomImage(this.scene, url)
      .then((key) => {
        if (this.isDestroyed || node.mountUrl !== url) return
        this.scene.textures
          .get(key)
          .setFilter(PHASER_CONSTANTS.filterNearest as Phaser.Textures.FilterMode)
        node.mountTextureKey = key
      })
      .catch(() => {})
    return null
  }

  private applyAppearance(node: EntityNode, activeNamespace: string): void {
    const spec = normalizeAvatarSpec(node.entity.spec)
    const { facing, moving, frame, mount } = node.entity.motion
    const walking = moving && !mount
    node.renderedActionSheet = false
    node.sprite.setOrigin(0.5, 1)
    if (!spec.customActionImageUrl) {
      node.actionUrl = null
      node.actionTextureKey = null
    }
    node.baseTint = spec.tint ? hexToNumber(spec.tint) : null
    if (spec.customActionImageUrl && this.applyCustomActions(node, spec.customActionImageUrl)) {
      this.syncOverlay(node, spec, false)
      return
    }
    if (this.applyActionVisual(node, spec, activeNamespace)) return

    if (spec.customImageUrl) {
      if (node.sprite.anims.isPlaying) node.sprite.anims.stop()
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
    const isWalkSheet = this.isWalkSheet(visual)
    if (!walking && 'texture' in visual) {
      const sourceFrame =
        visual.frame ?? (isWalkSheet ? ENTITY_LAYER_CONFIG.walkSheet.rows[facing] * 3 : '__BASE')
      const sheet = this.avatarService.ensureDefaultActionSheet(
        this.scene,
        visual.texture,
        sourceFrame,
      )
      if (sheet) {
        if (node.sprite.anims.isPlaying) node.sprite.anims.stop()
        node.renderedActionSheet = true
        node.sprite
          .setTexture(sheet, actionFrame(actionName(node.entity.action), this.scene.time.now))
          .setFlipX(isWalkSheet ? false : resolved.flipX)
        node.sprite.setDisplaySize(this.tileSize * 2, this.tileSize * 2).setOrigin(0.5, 58 / 64)
        this.syncOverlay(node, spec, true)
        return
      }
    }

    if (isWalkSheet) {
      if (node.sprite.anims.isPlaying) node.sprite.anims.stop()
      const { columns, rows } = ENTITY_LAYER_CONFIG.walkSheet
      node.sprite
        .setTexture(visual.texture, rows[facing] * columns + (walking ? frame : 0))
        .setFlipX(false)
      node.sprite.setScale(artScale(this.tileSize))
    } else {
      this.avatarService.applyToSprite(node.sprite, resolved, walking)
      node.sprite.setDisplaySize(this.tileSize, this.tileSize)
    }
    this.syncOverlay(node, spec, !isWalkSheet)
  }

  private isWalkSheet(
    visual: ResolvedAvatarVisual['visual'],
  ): visual is Extract<ResolvedAvatarVisual['visual'], { texture: string }> {
    return (
      'texture' in visual &&
      visual.frame === undefined &&
      this.scene.textures.exists(visual.texture) &&
      this.scene.textures.get(visual.texture).frameTotal > ENTITY_LAYER_CONFIG.walkSheet.frames
    )
  }

  private applyActionVisual(node: EntityNode, spec: AvatarSpec, activeNamespace: string): boolean {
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
        node.sprite.setDisplaySize(this.tileSize, this.tileSize)
        this.syncOverlay(node, spec, true)
        return true
      }
    }

    return false
  }

  private applyCustomImage(node: EntityNode, customImageUrl: string): void {
    node.sprite.setFlipX(node.entity.motion.facing === 'left')
    if (node.customUrl === customImageUrl && node.customTextureKey !== null) {
      node.sprite.setTexture(node.customTextureKey)
      this.fitCustomImage(node.sprite)
      return
    }
    if (node.customUrl === customImageUrl) {
      this.fitCustomImage(node.sprite)
      return
    }

    node.customUrl = customImageUrl
    node.customTextureKey = null
    node.sprite.setDisplaySize(this.tileSize, this.tileSize)

    this.avatarService
      .loadCustomImage(this.scene, customImageUrl)
      .then((textureKey) => {
        if (
          this.isDestroyed ||
          !this.nodes.has(node.entity.id) ||
          node.entity.spec.customImageUrl !== customImageUrl ||
          node.customUrl !== customImageUrl
        ) {
          return
        }
        node.customTextureKey = textureKey
        node.sprite.setTexture(textureKey)
        this.fitCustomImage(node.sprite)
      })
      .catch(() => {})
  }

  private applyCustomActions(node: EntityNode, url: string): boolean {
    if (node.actionUrl !== url) {
      node.actionUrl = url
      node.actionTextureKey = null
      void this.avatarService
        .loadActionSheet(this.scene, url)
        .then((key) => {
          if (!this.isDestroyed && this.nodes.has(node.entity.id) && node.actionUrl === url)
            node.actionTextureKey = key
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
          actionName(node.entity.action, node.entity.motion.moving && !node.entity.motion.mount),
          this.scene.time.now,
        ),
      )
      .setFlipX(node.entity.motion.facing === 'left')
      .setDisplaySize(this.tileSize * 2, this.tileSize * 2)
      .setOrigin(0.5, 58 / 64)
    return true
  }

  private fitCustomImage(sprite: Phaser.GameObjects.Sprite): void {
    sprite.setScale(Math.min(this.tileSize / sprite.width, (this.tileSize * 1.5) / sprite.height))
  }

  private actionOf(entity: LobbyEntity): CharacterAction | undefined {
    if (!entity.action || entity.motion.moving) return undefined
    return (
      this.actions[entity.spec.presetId]?.[entity.action] ??
      this.actions.default?.[entity.action] ??
      DEFAULT_CHARACTER_ACTIONS[entity.action]
    )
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
