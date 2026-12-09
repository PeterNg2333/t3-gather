import type Phaser from 'phaser'
import type { AssetLoader } from '@/engine/asset-loader.ts'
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
import type { AppearanceManifest } from '@/shared/assets/appearance-package.dto.ts'
import { selectAppearanceFrame } from '@/shared/assets/appearance-timeline.helper.ts'
import {
  findOfficialAppearance,
  validOfficialAppearances,
} from '@/shared/assets/official-appearance.catalog.ts'
import type { AssetSource } from '@/shared/assets/manifest.dto.ts'
import type { LobbyReactionLayer } from './lobby-reaction.layer.ts'
import { horseTexture, HORSE_SIZE } from './lobby-horse.helper.ts'
import type { PersonalAppearanceReader } from '@/shared/assets/personal-appearance.reader.ts'
import type { AppearanceRef } from '@/shared/assets/appearance-package.dto.ts'
import { runPersonalDecode } from '@/shared/assets/personal-decode-gate.ts'

const ENTITY_LAYER_CONFIG = {
  walkSheet: { columns: 3, frames: 12, rows: { down: 0, left: 1, right: 2, up: 3 } },
  placeholder: { width: 32, height: 48, body: 0xe2e8f0, outline: 0x334155, eyes: 0x1e293b },
  followLerp: 0.12,
} as const

const personalKey = (ref: AppearanceRef): string =>
  ref.source === 'personal' ? `${ref.ownerUid}/${ref.packageId}/${ref.versionId}` : ''
const personalAssetKey = (ref: AppearanceRef, payloadId: string): string => {
  const value = `${personalKey(ref)}/${payloadId}`
  let hash = 0xcbf29ce484222325n
  for (const character of value) {
    hash ^= BigInt(character.codePointAt(0) ?? 0)
    hash = BigInt.asUintN(64, hash * 0x100000001b3n)
  }
  return `personal-${hash.toString(16).padStart(16, '0')}`
}

interface EntityNode {
  entity: LobbyEntity
  sprite: Phaser.GameObjects.Sprite
  horse?: Phaser.GameObjects.Image
  overlay: Phaser.GameObjects.Image | null
  patternTextureKey: string | null
  baseTint: number | null
  customUrl: string | null
  customTextureKey: string | null
  customRequest: number
  actionUrl: string | null
  actionTextureKey: string | null
  actionRequest: number
  baseScaleX: number
  baseScaleY: number
  effectAction?: string
  renderedActionSheet: boolean
  animationAction: string | null
  animationStartedAt: number
  appearanceFrameKey: string | null
}

class LobbyEntityLayer {
  private readonly scene: Phaser.Scene
  private readonly tileSize: number
  private readonly avatarService: AvatarService
  private readonly assetLoader: AssetLoader
  private readonly reactions: LobbyReactionLayer
  private readonly chrome: LobbyChromeLayer
  private readonly nodes = new Map<string, EntityNode>()
  private readonly effects = new Set<Phaser.GameObjects.Text>()

  private presets: Readonly<Record<string, AvatarVisual>> = {}
  private followedEntityId: string | null = null
  private isDestroyed = false
  private actions: CharacterActions = {}
  private appearancePackages: Readonly<Record<string, AppearanceManifest>> = {}
  private appearanceAssets: Readonly<Record<string, AssetSource>> = {}
  private activeNamespace = ''
  private readonly pendingAppearanceAssets = new Map<string, Promise<void>>()
  private readonly failedAppearanceAssets = new Set<string>()
  private readonly personalManifests = new Map<string, AppearanceManifest>()
  private readonly personalAssets = new Map<string, AssetSource>()
  private readonly pendingPersonalManifests = new Set<string>()
  private readonly pendingPersonalPayloads = new Set<string>()
  private readonly failedPersonalManifests = new Set<string>()
  private readonly lastPersonalChecks = new Map<string, number>()
  private readonly personalTextureKeys = new Set<string>()
  private readonly personalTextureBytes = new Map<string, { bytes: number; usedAt: number }>()
  private personalService: PersonalAppearanceReader | undefined
  private personalGeneration = 0
  private lastPersonalPruneAt = 0

  constructor(
    scene: Phaser.Scene,
    tileSize: number,
    avatarService: AvatarService,
    reactions: LobbyReactionLayer,
    assetLoader: AssetLoader,
    private readonly getPersonalAppearance?: () => PersonalAppearanceReader | undefined,
  ) {
    this.scene = scene
    this.tileSize = tileSize
    this.avatarService = avatarService
    this.assetLoader = assetLoader
    this.reactions = reactions
    this.chrome = new LobbyChromeLayer(scene)
    if (typeof document !== 'undefined')
      document.addEventListener('visibilitychange', this.refreshPersonalOnReturn)
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.refreshPersonalOnReturn)
      window.addEventListener('focus', this.refreshPersonalOnReturn)
    }
  }

  setTheme(
    presets: Readonly<Record<string, AvatarVisual>>,
    nameTag: LobbyNameTagStyle | undefined,
    zoom: number,
    activeNamespace: string,
    actions: CharacterActions = {},
    appearancePackages: Readonly<Record<string, AppearanceManifest>> = {},
    appearanceAssets: Readonly<Record<string, AssetSource>> = {},
  ): void {
    this.presets = presets
    this.actions = actions
    this.appearancePackages = validOfficialAppearances(appearancePackages)
    this.appearanceAssets = appearanceAssets
    this.activeNamespace = activeNamespace
    this.failedAppearanceAssets.clear()
    this.chrome.setStyle(nameTag, zoom)
  }

  sync(entities: readonly LobbyEntity[], activeNamespace: string): void {
    this.syncPersonalService()
    const activeIds = new Set(entities.map((entity) => entity.id))
    for (const entityId of this.nodes.keys()) {
      if (!activeIds.has(entityId)) {
        this.remove(entityId)
      }
    }

    for (const entity of entities) {
      this.upsert(entity, activeNamespace)
      if (
        entity.appearanceRef?.source === 'personal' &&
        (typeof navigator === 'undefined' || navigator.onLine !== false) &&
        Date.now() - (this.lastPersonalChecks.get(personalKey(entity.appearanceRef)) ?? 0) >=
          15 * 60_000
      )
        this.ensurePersonalManifest(entity.appearanceRef, activeNamespace, true)
    }
    if (Date.now() - this.lastPersonalPruneAt >= 1_000) this.prunePersonalTextures()
  }

  private prunePersonalTextures(): void {
    const now = Date.now()
    this.lastPersonalPruneAt = now
    for (const [key, record] of this.personalTextureBytes) {
      if (now - record.usedAt < 5_000 || this.pendingAppearanceAssets.has(key)) continue
      if ([...this.nodes.values()].some((node) => node.sprite.texture.key === key)) continue
      if (this.scene.textures.exists(key)) this.scene.textures.remove(key)
      this.personalTextureBytes.delete(key)
      this.personalTextureKeys.delete(key)
    }
  }

  spriteOf(entityId: string): Phaser.GameObjects.Sprite | null {
    return this.nodes.get(entityId)?.sprite ?? null
  }

  layout(activeNamespace: string): void {
    for (const node of this.nodes.values()) {
      const ref = node.entity.appearanceRef
      if (ref && ref.source !== 'default' && node.appearanceFrameKey !== null) {
        const manifest =
          ref.source === 'official'
            ? findOfficialAppearance(this.appearancePackages, ref)
            : this.personalManifests.get(personalKey(ref))
        if (
          manifest &&
          manifest.versionId === ref.versionId &&
          this.applyManifestAppearance(node, manifest, ref, activeNamespace)
        ) {
          node.baseScaleX = node.sprite.scaleX
          node.baseScaleY = node.sprite.scaleY
        }
      }
      this.place(node)
    }
  }

  destroy(): void {
    this.isDestroyed = true
    if (typeof document !== 'undefined')
      document.removeEventListener('visibilitychange', this.refreshPersonalOnReturn)
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.refreshPersonalOnReturn)
      window.removeEventListener('focus', this.refreshPersonalOnReturn)
    }
    for (const entityId of [...this.nodes.keys()]) {
      this.remove(entityId)
    }
    this.chrome.destroy()
    this.effects.forEach((effect) => effect.destroy())
    this.effects.clear()
    this.clearPersonalAssets()
  }

  private remove(entityId: string): void {
    const node = this.nodes.get(entityId)
    if (this.followedEntityId === entityId) {
      this.scene.cameras.main.stopFollow()
      this.followedEntityId = null
    }

    node?.sprite.destroy()
    node?.horse?.destroy()
    node?.overlay?.destroy()
    if (node) {
      this.releaseCustomImage(node)
      this.releaseActionSheet(node)
      if (node.patternTextureKey)
        this.avatarService.releaseTexture(this.scene, node.patternTextureKey)
    }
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
        patternTextureKey: null,
        baseTint: null,
        customUrl: null,
        customTextureKey: null,
        customRequest: 0,
        actionUrl: null,
        actionTextureKey: null,
        actionRequest: 0,
        baseScaleX: 1,
        baseScaleY: 1,
        renderedActionSheet: false,
        animationAction: null,
        animationStartedAt: this.scene.time.now,
        appearanceFrameKey: null,
      }
      this.nodes.set(entity.id, node)
    }

    node.entity = entity
    this.applyAppearance(node, activeNamespace)
    const action =
      node.renderedActionSheet && entity.appearanceRef && entity.appearanceRef.source !== 'default'
        ? undefined
        : this.actionOf(entity)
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
    const {
      periodMs = 500,
      sway = 0,
      offsetY = 0,
    } = node.renderedActionSheet &&
    node.entity.appearanceRef &&
    node.entity.appearanceRef.source !== 'default'
      ? {}
      : (this.actionOf(node.entity) ?? {})
    const workMotion = Math.sin(this.scene.time.now / periodMs) * sway
    const pose = node.renderedActionSheet
      ? { x: 0, y: 0, scaleY: 1, angle: 0 }
      : avatarPose(
          actionName(node.entity.action, motion.moving && !motion.mount),
          this.scene.time.now,
        )
    const stride = motion.frame === 1 ? 1 : motion.frame === 2 ? -1 : 0
    const riderLift = motion.mount ? this.tileSize * (stride === 0 ? 0.41 : 0.44) : 0
    if (motion.mount) {
      const texture = horseTexture(this.scene, motion.facing, stride)
      node.horse ??= this.scene.add.image(0, 0, texture).setOrigin(0.5, 1)
      node.horse
        .setTexture(texture)
        .setFlipX(motion.facing === 'left')
        .setScale(this.tileSize / HORSE_SIZE)
        .setPosition(placement.x, placement.y + lift)
        .setDepth(placement.depth - LOBBY_LAYOUT.depth.overlayBias)
    } else if (node.horse) {
      node.horse.destroy()
      delete node.horse
    }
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

  private applyAppearance(node: EntityNode, activeNamespace: string): void {
    const appearanceRef = node.entity.appearanceRef
    const spec = normalizeAvatarSpec(appearanceRef ? { presetId: 'default' } : node.entity.spec)
    const { facing, moving, frame, mount } = node.entity.motion
    const walking = moving && !mount
    node.renderedActionSheet = false
    node.sprite.setOrigin(0.5, 1)
    const resetCustom = node.customUrl !== null && node.customUrl !== spec.customImageUrl
    const resetAction = node.actionUrl !== null && node.actionUrl !== spec.customActionImageUrl
    if (resetCustom || resetAction) {
      if (node.sprite.anims.isPlaying) node.sprite.anims.stop()
      node.sprite.setTexture(this.ensurePlaceholder())
      if (resetCustom) this.releaseCustomImage(node)
      if (resetAction) this.releaseActionSheet(node)
    }
    node.baseTint = spec.tint ? hexToNumber(spec.tint) : null
    if (!appearanceRef || appearanceRef.source === 'default') node.animationAction = null
    const manifest =
      appearanceRef?.source === 'official'
        ? findOfficialAppearance(this.appearancePackages, appearanceRef)
        : appearanceRef?.source === 'personal'
          ? this.personalManifests.get(personalKey(appearanceRef))
          : undefined
    if (appearanceRef?.source === 'personal' && !manifest && this.personalInView(node))
      this.ensurePersonalManifest(appearanceRef, activeNamespace)
    if (
      manifest &&
      appearanceRef &&
      appearanceRef.source !== 'default' &&
      manifest.versionId === appearanceRef.versionId &&
      this.applyManifestAppearance(node, manifest, appearanceRef, activeNamespace)
    ) {
      this.syncOverlay(node, spec, false)
      return
    }
    node.appearanceFrameKey = null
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

  private applyManifestAppearance(
    node: EntityNode,
    manifest: AppearanceManifest,
    ref: AppearanceRef,
    namespace: string,
  ): boolean {
    if (ref.source === 'personal' && !this.personalInView(node)) return false
    const event = node.entity.motion.moving ? 'walk' : (node.entity.action ?? 'idle')
    if (node.animationAction !== event) {
      node.animationAction = event
      node.animationStartedAt = this.scene.time.now
    }
    const elapsed = this.scene.time.now - node.animationStartedAt
    let selected = selectAppearanceFrame(
      manifest,
      event,
      node.entity.motion.facing,
      elapsed,
      this.personalService?.useExtraFrames() ?? false,
    )
    if (!selected) return false
    if (selected.layer === 'extra') {
      const extraPayload = manifest.payloads.find((item) => item.id === selected?.frame.payloadId)
      const extraKey =
        extraPayload &&
        (ref.source === 'personal' ? personalAssetKey(ref, extraPayload.id) : extraPayload.assetKey)
      const extraTexture = extraKey && this.avatarService.textureForAsset(extraKey, namespace)
      if (!extraTexture || !this.scene.textures.exists(extraTexture)) {
        if (extraPayload && extraKey) {
          if (ref.source === 'personal' && !this.personalAssets.has(extraKey))
            this.ensurePersonalPayload(
              ref,
              manifest,
              extraPayload.id,
              extraKey,
              namespace,
              node.entity.isSelf ? 'self' : 'visible',
            )
          else this.ensureAppearanceAsset(extraKey, namespace)
        }
        selected = selectAppearanceFrame(manifest, event, node.entity.motion.facing, elapsed, false)
        if (!selected) return false
      }
    }
    const payload = manifest.payloads.find((item) => item.id === selected.frame.payloadId)
    if (!payload) return false
    const assetKey =
      ref.source === 'personal' ? personalAssetKey(ref, payload.id) : payload.assetKey
    if (!assetKey) return false
    const textureKey = this.avatarService.textureForAsset(assetKey, namespace)
    if (!this.scene.textures.exists(textureKey)) {
      if (ref.source === 'personal' && !this.personalAssets.has(assetKey))
        this.ensurePersonalPayload(
          ref,
          manifest,
          payload.id,
          assetKey,
          namespace,
          node.entity.isSelf ? 'self' : 'visible',
        )
      else this.ensureAppearanceAsset(assetKey, namespace)
      return false
    }
    if (ref.source === 'personal') {
      const record = this.personalTextureBytes.get(textureKey)
      if (record) record.usedAt = Date.now()
    }
    const { cropRect, sourceOffset, footAnchor } = selected.frame
    const frameKey = `appearance-${manifest.packageId}-${manifest.versionId}-${cropRect.x}-${cropRect.y}-${cropRect.w}-${cropRect.h}`
    const texture = this.scene.textures.get(textureKey)
    if (!texture.has(frameKey))
      texture.add(frameKey, 0, cropRect.x, cropRect.y, cropRect.w, cropRect.h)
    const appearanceFrameKey = `${textureKey}:${frameKey}:${selected.mirrored}`
    if (node.appearanceFrameKey !== appearanceFrameKey) {
      const scale = (this.tileSize * manifest.displayHeightTiles) / manifest.canvasSize.h
      const originX = (footAnchor.x - sourceOffset.x) / cropRect.w
      const originY = (footAnchor.y - sourceOffset.y) / cropRect.h
      if (node.sprite.anims.isPlaying) node.sprite.anims.stop()
      node.sprite
        .setTexture(textureKey, frameKey)
        .setFlipX(selected.mirrored)
        .setDisplaySize(cropRect.w * scale, cropRect.h * scale)
        .setOrigin(selected.mirrored ? 1 - originX : originX, originY)
      node.appearanceFrameKey = appearanceFrameKey
    }
    node.renderedActionSheet = true
    return true
  }

  private personalInView(node: EntityNode): boolean {
    if (node.entity.isSelf) return true
    const placement = entityPlacement(
      { x: node.entity.motion.px, y: node.entity.motion.py },
      this.tileSize,
    )
    const view = this.scene.cameras.main.worldView
    const margin = this.tileSize * 2
    return (
      placement.x >= view.left - margin &&
      placement.x <= view.right + margin &&
      placement.y >= view.top - margin &&
      placement.y <= view.bottom + margin
    )
  }

  private reservePersonalTexture(key: string, bytes: number): boolean {
    const limit = 32 * 1024 * 1024
    if (bytes > 8 * 1024 * 1024) return false
    const used = () =>
      [...this.personalTextureBytes.values()].reduce((sum, item) => sum + item.bytes, 0)
    for (const [oldKey] of [...this.personalTextureBytes.entries()].sort(
      (left, right) => left[1].usedAt - right[1].usedAt,
    )) {
      if (used() + bytes <= limit) break
      if (this.pendingAppearanceAssets.has(oldKey)) continue
      const users = [...this.nodes.values()].filter((node) => node.sprite.texture.key === oldKey)
      if (users.some((node) => this.personalInView(node))) continue
      for (const node of users) {
        node.sprite.setTexture(this.ensurePlaceholder())
        node.appearanceFrameKey = null
      }
      if (this.scene.textures.exists(oldKey)) this.scene.textures.remove(oldKey)
      this.personalTextureBytes.delete(oldKey)
      this.personalTextureKeys.delete(oldKey)
    }
    if (used() + bytes > limit) return false
    this.personalTextureBytes.set(key, { bytes, usedAt: Date.now() })
    return true
  }

  private syncPersonalService(): void {
    const current = this.getPersonalAppearance?.()
    if (current === this.personalService) return
    this.personalService = current
    this.clearPersonalAssets()
  }

  private clearPersonalAssets(): void {
    this.personalGeneration += 1
    for (const node of this.nodes.values()) {
      if (node.entity.appearanceRef?.source !== 'personal') continue
      node.sprite.setTexture(this.ensurePlaceholder())
      node.appearanceFrameKey = null
      node.animationAction = null
    }
    for (const key of this.personalTextureKeys)
      if (this.scene.textures.exists(key)) this.scene.textures.remove(key)
    this.personalTextureKeys.clear()
    this.personalTextureBytes.clear()
    for (const source of this.personalAssets.values()) URL.revokeObjectURL(source.url)
    this.personalAssets.clear()
    this.personalManifests.clear()
    this.pendingPersonalManifests.clear()
    this.pendingPersonalPayloads.clear()
    this.failedPersonalManifests.clear()
    this.lastPersonalChecks.clear()
  }

  private readonly refreshPersonalOnReturn = (): void => {
    if (
      this.isDestroyed ||
      (typeof document !== 'undefined' && document.visibilityState !== 'visible') ||
      (typeof navigator !== 'undefined' && navigator.onLine === false)
    )
      return
    const now = Date.now()
    for (const node of this.nodes.values()) {
      const ref = node.entity.appearanceRef
      if (ref?.source !== 'personal' || !this.personalInView(node)) continue
      if (now - (this.lastPersonalChecks.get(personalKey(ref)) ?? 0) < 60_000) continue
      this.failedPersonalManifests.delete(personalKey(ref))
      this.ensurePersonalManifest(ref, this.activeNamespace, true)
    }
  }

  private revokePersonal(ref: AppearanceRef): void {
    this.personalGeneration += 1
    const key = personalKey(ref)
    const manifest = this.personalManifests.get(key)
    this.personalManifests.delete(key)
    for (const node of this.nodes.values()) {
      if (personalKey(node.entity.appearanceRef ?? { source: 'default' }) !== key) continue
      node.sprite.setTexture(this.ensurePlaceholder())
      node.appearanceFrameKey = null
    }
    for (const payload of manifest?.payloads ?? []) {
      const assetKey = personalAssetKey(ref, payload.id)
      const textureKey = this.avatarService.textureForAsset(assetKey, this.activeNamespace)
      if (this.scene.textures.exists(textureKey)) this.scene.textures.remove(textureKey)
      this.personalTextureKeys.delete(textureKey)
      this.personalTextureBytes.delete(textureKey)
    }
  }

  private ensurePersonalManifest(ref: AppearanceRef, namespace: string, force = false): void {
    const service = this.personalService
    const key = personalKey(ref)
    if (
      !service ||
      this.pendingPersonalManifests.has(key) ||
      (!force && this.failedPersonalManifests.has(key))
    )
      return
    const generation = this.personalGeneration
    this.pendingPersonalManifests.add(key)
    this.lastPersonalChecks.set(key, Date.now())
    void service
      .manifest(ref)
      .then((manifest) => {
        if (
          this.isDestroyed ||
          generation !== this.personalGeneration ||
          service !== this.personalService ||
          namespace !== this.activeNamespace
        )
          return
        if (!manifest) {
          this.revokePersonal(ref)
          this.failedPersonalManifests.add(key)
          return
        }
        this.failedPersonalManifests.delete(key)
        this.personalManifests.set(key, manifest)
        for (const node of this.nodes.values())
          if (personalKey(node.entity.appearanceRef ?? { source: 'default' }) === key)
            this.upsert(node.entity, namespace)
      })
      .catch(() => {
        if (generation === this.personalGeneration) this.failedPersonalManifests.add(key)
      })
      .finally(() => this.pendingPersonalManifests.delete(key))
  }

  private ensurePersonalPayload(
    ref: AppearanceRef,
    manifest: AppearanceManifest,
    payloadId: string,
    assetKey: string,
    namespace: string,
    priority: 'self' | 'visible',
  ): void {
    const service = this.personalService
    const textureKey = this.avatarService.textureForAsset(assetKey, namespace)
    if (
      !service ||
      this.pendingPersonalPayloads.has(assetKey) ||
      this.failedAppearanceAssets.has(textureKey)
    )
      return
    const generation = this.personalGeneration
    this.pendingPersonalPayloads.add(assetKey)
    void service
      .payload(ref, payloadId, priority)
      .then((blob) => {
        if (
          this.isDestroyed ||
          generation !== this.personalGeneration ||
          service !== this.personalService ||
          namespace !== this.activeNamespace
        )
          return
        if (!blob) {
          this.failedAppearanceAssets.add(textureKey)
          return
        }
        const payload = manifest.payloads.find((item) => item.id === payloadId)
        if (
          !payload ||
          !this.reservePersonalTexture(textureKey, payload.width * payload.height * 4)
        ) {
          this.failedAppearanceAssets.add(textureKey)
          return
        }
        this.personalAssets.set(assetKey, {
          kind: 'image',
          url: URL.createObjectURL(blob),
          filter: manifest.style,
        })
        this.ensureAppearanceAsset(assetKey, namespace)
      })
      .catch(() => {
        if (generation === this.personalGeneration) this.failedAppearanceAssets.add(textureKey)
      })
      .finally(() => this.pendingPersonalPayloads.delete(assetKey))
  }

  private ensureAppearanceAsset(assetKey: string, namespace: string): void {
    const textureKey = this.avatarService.textureForAsset(assetKey, namespace)
    const source = this.appearanceAssets[assetKey] ?? this.personalAssets.get(assetKey)
    const isPersonal = this.personalAssets.has(assetKey)
    const generation = this.personalGeneration
    if (
      !source ||
      this.isDestroyed ||
      namespace !== this.activeNamespace ||
      this.pendingAppearanceAssets.has(textureKey) ||
      this.failedAppearanceAssets.has(textureKey)
    )
      return

    if (isPersonal) this.personalTextureKeys.add(textureKey)

    const load = () =>
      this.assetLoader.loadManifestNow(
        this.scene,
        { assets: { [assetKey]: source } },
        { namespace },
      )
    const pending = (isPersonal ? runPersonalDecode(load) : load())
      .then(() => {
        if (
          this.isDestroyed ||
          namespace !== this.activeNamespace ||
          (isPersonal && generation !== this.personalGeneration)
        ) {
          if (this.scene.textures.exists(textureKey)) this.scene.textures.remove(textureKey)
          return
        }
        for (const node of [...this.nodes.values()]) {
          if (node.entity.appearanceRef && node.entity.appearanceRef.source !== 'default')
            this.upsert(node.entity, namespace)
        }
      })
      .catch(() => {
        if (namespace === this.activeNamespace) this.failedAppearanceAssets.add(textureKey)
        if (isPersonal) this.personalTextureBytes.delete(textureKey)
      })
      .finally(() => {
        if (isPersonal) {
          const current = this.personalAssets.get(assetKey)
          if (current) URL.revokeObjectURL(current.url)
          this.personalAssets.delete(assetKey)
        }
        this.pendingAppearanceAssets.delete(textureKey)
      })
    this.pendingAppearanceAssets.set(textureKey, pending)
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
    const request = ++node.customRequest
    node.customTextureKey = null
    node.sprite.setDisplaySize(this.tileSize, this.tileSize)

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
        this.fitCustomImage(node.sprite)
      })
      .catch(() => {})
  }

  private applyCustomActions(node: EntityNode, url: string): boolean {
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
          actionName(node.entity.action, node.entity.motion.moving && !node.entity.motion.mount),
          this.scene.time.now,
        ),
      )
      .setFlipX(node.entity.motion.facing === 'left')
      .setDisplaySize(this.tileSize * 2, this.tileSize * 2)
      .setOrigin(0.5, 58 / 64)
    return true
  }

  private releaseCustomImage(node: EntityNode): void {
    node.customRequest += 1
    if (node.customTextureKey) this.avatarService.releaseTexture(this.scene, node.customTextureKey)
    node.customTextureKey = null
    node.customUrl = null
  }

  private releaseActionSheet(node: EntityNode): void {
    node.actionRequest += 1
    if (node.actionTextureKey) this.avatarService.releaseTexture(this.scene, node.actionTextureKey)
    node.actionTextureKey = null
    node.actionUrl = null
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
      if (node.patternTextureKey)
        this.avatarService.releaseTexture(this.scene, node.patternTextureKey)
      node.patternTextureKey = null
      return
    }

    node.overlay ??= this.scene.add
      .image(node.sprite.x, node.sprite.y, patternKey)
      .setOrigin(0.5, 1)
    node.overlay.setTexture(patternKey).setDisplaySize(this.tileSize, this.tileSize)
    if (node.patternTextureKey !== patternKey) {
      this.avatarService.retainTexture(this.scene, patternKey)
      if (node.patternTextureKey)
        this.avatarService.releaseTexture(this.scene, node.patternTextureKey)
      node.patternTextureKey = patternKey
    }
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
