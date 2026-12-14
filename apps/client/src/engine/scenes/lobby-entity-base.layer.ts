import { lobbyComposerInset, lobbyFocusOffset, lobbyFollowLerp } from './lobby-camera.helper.ts'
import { lobbyPlacement, lobbyPose } from './lobby-avatar.helper.ts'
import type Phaser from 'phaser'
import type { InterestChange } from '@/engine/interest.helper.ts'
import { personalKey } from './personal-appearance-key.helper.ts'
import type { AssetLoader } from '@/engine/asset-loader.ts'
import { type AvatarService } from '@/engine/avatar.ts'
import { PHASER_CONSTANTS } from '@/engine/constants.ts'
import type { AvatarVisual, LobbyEntity, ResolvedAvatarVisual } from '@/engine/types.ts'
import type { LobbyNameTagStyle } from '@/shared/lobby/theme.dto.ts'
import type { AvatarSpec } from '@/shared/types.ts'
import { type CharacterAction, type CharacterActions } from '@/shared/lobby/actions.catalog.ts'
import { LobbyChromeLayer } from './lobby-chrome.layer.ts'
import { LOBBY_LAYOUT } from './lobby-layout.helper.ts'
import type { AppearanceManifest } from '@/shared/assets/appearance-package.dto.ts'
import {
  findOfficialAppearance,
  validOfficialAppearances,
} from '@/shared/assets/official-appearance.catalog.ts'
import type { AssetSource } from '@/shared/assets/manifest.dto.ts'
import type { LobbyReactionLayer } from './lobby-reaction.layer.ts'
import { LobbyMountLayer } from './lobby-mount.layer.ts'
import { playActionEffect } from './lobby-effect.helper.ts'
import type { PersonalAppearanceReader } from '@/shared/assets/personal-appearance.reader.ts'
import type { AppearanceRef } from '@/shared/assets/appearance-package.dto.ts'

export const ENTITY_LAYER_CONFIG = {
  walkSheet: { columns: 3, frames: 12, rows: { down: 0, left: 1, right: 2, up: 3 } },
  placeholder: { width: 32, height: 48, body: 0xe2e8f0, outline: 0x334155, eyes: 0x1e293b },
  interestTiles: { enter: 2, leave: 3 },
} as const

export interface EntityNode {
  entity: LobbyEntity
  sprite: Phaser.GameObjects.Sprite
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
  appearanceIdentity: string | null
  appearanceReady: boolean
  headHeight: number | null
  culled: boolean
}

abstract class LobbyEntityBaseLayer {
  protected readonly scene: Phaser.Scene
  protected readonly tileSize: number
  protected readonly avatarService: AvatarService
  protected readonly assetLoader: AssetLoader
  protected readonly reactions: LobbyReactionLayer
  protected readonly chrome: LobbyChromeLayer
  protected readonly mounts: LobbyMountLayer
  protected readonly nodes = new Map<string, EntityNode>()
  protected readonly effects = new Set<Phaser.GameObjects.Text>()

  protected presets: Readonly<Record<string, AvatarVisual>> = {}
  protected followedEntityId: string | null = null
  protected readonly followTarget = { x: 0, y: 0 }
  protected isDestroyed = false
  protected actions: CharacterActions = {}
  protected appearancePackages: Readonly<Record<string, AppearanceManifest>> = {}
  protected appearanceAssets: Readonly<Record<string, AssetSource>> = {}
  protected activeNamespace = ''
  protected readonly pendingAppearanceAssets = new Map<string, Promise<void>>()
  protected readonly failedAppearanceAssets = new Set<string>()
  protected readonly personalManifests = new Map<string, AppearanceManifest>()
  protected readonly personalAssets = new Map<string, AssetSource>()
  protected readonly pendingPersonalManifests = new Set<string>()
  protected readonly pendingPersonalPayloads = new Set<string>()
  protected readonly failedPersonalManifests = new Set<string>()
  protected readonly lastPersonalChecks = new Map<string, number>()
  protected readonly personalTextureKeys = new Set<string>()
  protected readonly personalTextureBytes = new Map<string, { bytes: number; usedAt: number }>()
  protected personalService: PersonalAppearanceReader | undefined
  protected personalGeneration = 0
  protected lastPersonalPruneAt = 0

  protected readonly refreshPersonalOnReturn = (): void => {
    if (
      this.isDestroyed ||
      (typeof document !== 'undefined' && document.visibilityState !== 'visible') ||
      (typeof navigator !== 'undefined' && navigator.onLine === false)
    )
      return
    const now = Date.now()
    for (const node of this.nodes.values()) {
      const ref = node.entity.appearanceRef
      if (ref?.source !== 'personal' || !this.isInView(node)) continue
      if (now - (this.lastPersonalChecks.get(personalKey(ref)) ?? 0) < 60_000) continue
      this.failedPersonalManifests.delete(personalKey(ref))
      this.ensurePersonalManifest(ref, this.activeNamespace, true)
    }
  }

  protected abstract applyAppearance(node: EntityNode, activeNamespace: string): void
  protected abstract applyManifestAppearance(
    node: EntityNode,
    manifest: AppearanceManifest,
    ref: AppearanceRef,
    activeNamespace: string,
  ): boolean
  protected abstract syncPersonalService(): void
  protected abstract clearPersonalAssets(): void
  protected abstract ensurePersonalManifest(
    ref: AppearanceRef,
    namespace: string,
    force?: boolean,
  ): void
  protected abstract isInView(node: EntityNode): boolean
  protected abstract refreshInterest(entities: Iterable<LobbyEntity>): readonly string[]
  protected abstract cull(node: EntityNode): void
  protected abstract prunePersonalTextures(): void
  protected abstract ensurePlaceholder(): string
  protected abstract releaseCustomImage(node: EntityNode): void
  protected abstract releaseActionSheet(node: EntityNode): void
  protected abstract actionOf(entity: LobbyEntity): CharacterAction | undefined
  protected abstract syncOverlay(node: EntityNode, spec: AvatarSpec, allowsPattern: boolean): void
  protected abstract applyCustomActions(node: EntityNode, url: string): boolean
  protected abstract applyCustomImage(node: EntityNode, url: string): void
  protected abstract applyActionVisual(
    node: EntityNode,
    spec: AvatarSpec,
    namespace: string,
  ): boolean
  protected abstract isWalkSheet(
    visual: ResolvedAvatarVisual['visual'],
  ): visual is Extract<ResolvedAvatarVisual['visual'], { texture: string }>
  protected abstract ensurePersonalPayload(
    ref: AppearanceRef,
    manifest: AppearanceManifest,
    payloadId: string,
    assetKey: string,
    namespace: string,
    priority: 'self' | 'visible',
  ): void
  protected abstract ensureAppearanceAsset(assetKey: string, namespace: string): void

  constructor(
    scene: Phaser.Scene,
    tileSize: number,
    avatarService: AvatarService,
    reactions: LobbyReactionLayer,
    assetLoader: AssetLoader,
    protected readonly getPersonalAppearance?: () => PersonalAppearanceReader | undefined,
    protected readonly onEntityInterest?: (change: InterestChange<string>) => void,
  ) {
    this.scene = scene
    this.tileSize = tileSize
    this.avatarService = avatarService
    this.assetLoader = assetLoader
    this.reactions = reactions
    this.chrome = new LobbyChromeLayer(scene)
    this.mounts = new LobbyMountLayer(scene, tileSize, avatarService)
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

    this.refreshInterest(entities)
    for (const entity of entities) {
      this.upsert(entity, activeNamespace)
      if (
        entity.appearanceRef?.source === 'personal' &&
        this.nodes.get(entity.id)?.culled === false &&
        (typeof navigator === 'undefined' || navigator.onLine !== false) &&
        Date.now() - (this.lastPersonalChecks.get(personalKey(entity.appearanceRef)) ?? 0) >=
          15 * 60_000
      )
        this.ensurePersonalManifest(entity.appearanceRef, activeNamespace, true)
    }
    if (Date.now() - this.lastPersonalPruneAt >= 1_000) this.prunePersonalTextures()
  }

  spriteOf(entityId: string): Phaser.GameObjects.Sprite | null {
    return this.nodes.get(entityId)?.sprite ?? null
  }

  private *trackedEntities(): Generator<LobbyEntity> {
    for (const node of this.nodes.values()) yield node.entity
  }

  layout(activeNamespace: string): void {
    for (const entityId of this.refreshInterest(this.trackedEntities())) {
      const node = this.nodes.get(entityId)
      if (node) this.upsert(node.entity, activeNamespace)
    }
    for (const node of this.nodes.values()) {
      if (node.culled) continue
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
    this.refreshInterest([])
    this.chrome.destroy()
    this.mounts.destroy()
    this.effects.forEach((effect) => effect.destroy())
    this.effects.clear()
    this.clearPersonalAssets()
  }

  protected remove(entityId: string): void {
    const node = this.nodes.get(entityId)
    if (this.followedEntityId === entityId) {
      this.scene.cameras.main.stopFollow()
      this.followedEntityId = null
    }

    node?.sprite.destroy()
    this.mounts.remove(entityId)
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

  protected upsert(entity: LobbyEntity, activeNamespace: string): void {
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
        appearanceIdentity: null,
        appearanceReady: false,
        headHeight: null,
        culled: false,
      }
      this.nodes.set(entity.id, node)
    }

    node.entity = entity
    if (!this.isInView(node)) {
      this.cull(node)
      return
    }
    if (node.culled) node.sprite.setActive(true)
    node.culled = false
    if (entity.arenaFrame?.phase === 'down') this.reactions.stop(entity.id)
    this.applyAppearance(node, activeNamespace)
    const action =
      node.renderedActionSheet && entity.appearanceRef && entity.appearanceRef.source !== 'default'
        ? undefined
        : this.actionOf(entity)
    node.baseScaleX = node.sprite.scaleX
    node.baseScaleY = node.sprite.scaleY * (action?.scaleY ?? 1)
    this.chrome.sync(entity)
    this.place(node)
    if (node.appearanceReady && entity.action !== node.effectAction) {
      node.effectAction = entity.action
      playActionEffect(this.scene, this.effects, entity.action, {
        x: node.sprite.x,
        y: node.sprite.y - this.tileSize,
        rise: this.tileSize,
      })
    }

    if (entity.isSelf && this.followedEntityId !== entity.id) {
      const camera = this.scene.cameras.main
      const followLerp = lobbyFollowLerp(camera.height)
      camera.startFollow(this.followTarget, true, followLerp, followLerp)
      camera.centerOn(this.followTarget.x, this.followTarget.y)
      this.followedEntityId = entity.id
    }
  }

  protected place(node: EntityNode): void {
    const { id } = node.entity
    const { x, y, depth, seatLift } = lobbyPlacement(node.entity, this.tileSize)
    if (node.entity.isSelf) {
      const { width, height, zoom } = this.scene.cameras.main
      this.followTarget.x = x
      const inset = lobbyComposerInset(width) + (node.entity.arena ? this.tileSize / 4 : 0)
      this.followTarget.y = y - lobbyFocusOffset(height, zoom, seatLift, inset)
    }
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
    const pose = lobbyPose(
      node.entity,
      node.renderedActionSheet,
      this.scene.time.now,
      this.tileSize,
    )
    if (!node.appearanceReady) {
      this.chrome.setVisible(id, false)
      this.mounts.remove(id)
      node.overlay?.setVisible(false)
      return
    }
    const riderLift = this.mounts.place(node.entity, x, y + lift, depth)
    node.sprite
      .setPosition(x + workMotion + pose.x, y + lift + offsetY + pose.y - riderLift - seatLift)
      .setScale(node.baseScaleX, node.baseScaleY * pose.scaleY)
      .setAngle(pose.angle)
      .setDepth(depth)
    if (tint === null) {
      node.sprite.clearTint()
    } else {
      node.sprite.setTint(tint)
    }
    node.sprite.setTintMode(fill ? PHASER_CONSTANTS.tintFill : PHASER_CONSTANTS.tintMultiply)

    node.overlay
      ?.setVisible(true)
      .setPosition(node.sprite.x, node.sprite.y)
      .setOrigin(node.sprite.originX, node.sprite.originY)
      .setDisplaySize(node.sprite.displayWidth, node.sprite.displayHeight)
      .setAngle(node.sprite.angle)
      .setFlip(node.sprite.flipX, node.sprite.flipY)
      .setDepth(depth + LOBBY_LAYOUT.depth.overlayBias)
    const head = node.renderedActionSheet && !node.entity.appearanceRef ? 0.68 : node.sprite.originY
    this.chrome.place(
      node.entity,
      x,
      node.entity.arenaFrame
        ? y - this.tileSize * 1.42
        : node.sprite.y - (node.headHeight ?? node.sprite.displayHeight * head),
      this.followTarget.y,
    )
  }
}

export { LobbyEntityBaseLayer }
