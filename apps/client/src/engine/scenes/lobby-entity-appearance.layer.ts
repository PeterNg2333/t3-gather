import { personalKey, personalAssetKey, appearanceKey } from './personal-appearance-key.helper.ts'
import { normalizeAvatarSpec } from '@/engine/avatar.ts'
import type { LobbyEntity } from '@/engine/types.ts'
import type { AvatarSpec } from '@/shared/types.ts'
import { hexToNumber } from './lobby-art.helper.ts'
import { artScale, entityPlacement } from './lobby-layout.helper.ts'
import { actionFrame, actionName } from '@/shared/assets/action-pattern.helper.ts'
import type { AppearanceManifest } from '@/shared/assets/appearance-package.dto.ts'
import { selectAppearanceFrame } from '@/shared/assets/appearance-timeline.helper.ts'
import { findOfficialAppearance } from '@/shared/assets/official-appearance.catalog.ts'
import type { AppearanceRef } from '@/shared/assets/appearance-package.dto.ts'

import {
  LobbyEntityBaseLayer,
  ENTITY_LAYER_CONFIG,
  type EntityNode,
} from './lobby-entity-base.layer.ts'

export abstract class LobbyEntityAppearanceLayer extends LobbyEntityBaseLayer {
  protected applyAppearance(node: EntityNode, activeNamespace: string): void {
    const ref = node.entity.appearanceRef
    const identity = appearanceKey(ref)
    if (node.appearanceIdentity !== identity) {
      node.appearanceIdentity = identity
      node.appearanceFrameKey = null
      node.animationAction = null
    }
    const spec = normalizeAvatarSpec(ref ? { presetId: 'default' } : node.entity.spec)
    node.appearanceReady = !ref || ref.source === 'default'
    node.sprite.setVisible(node.appearanceReady)
    const { facing, moving, frame, mount } = node.entity.motion
    node.renderedActionSheet = false
    this.resetLegacySources(node, spec)
    node.baseTint = spec.tint ? hexToNumber(spec.tint) : null
    if (!ref || ref.source === 'default') node.animationAction = null
    if (this.applyReferencedAppearance(node, spec, ref, activeNamespace)) return
    if (ref && ref.source !== 'default') {
      node.overlay?.setVisible(false)
      return
    }
    node.sprite.setOrigin(0.5, 1)
    node.appearanceFrameKey = null
    if (this.applyLegacyVisual(node, spec, activeNamespace, facing)) return
    this.applyPresetVisual(node, spec, activeNamespace, facing, moving && !mount, frame)
  }

  private resetLegacySources(node: EntityNode, spec: AvatarSpec): void {
    const resetCustom = node.customUrl !== null && node.customUrl !== spec.customImageUrl
    const resetAction = node.actionUrl !== null && node.actionUrl !== spec.customActionImageUrl
    if (!resetCustom && !resetAction) return
    if (node.sprite.anims.isPlaying) node.sprite.anims.stop()
    node.sprite.setTexture(this.ensurePlaceholder())
    if (resetCustom) this.releaseCustomImage(node)
    if (resetAction) this.releaseActionSheet(node)
  }

  private applyReferencedAppearance(
    node: EntityNode,
    spec: AvatarSpec,
    ref: AppearanceRef | undefined,
    namespace: string,
  ): boolean {
    if (!ref || ref.source === 'default') return false
    const manifest =
      ref.source === 'official'
        ? findOfficialAppearance(this.appearancePackages, ref)
        : this.personalManifests.get(personalKey(ref))
    if (ref.source === 'personal' && !manifest && this.personalInView(node))
      this.ensurePersonalManifest(ref, namespace)
    if (!manifest || manifest.versionId !== ref.versionId) return false
    if (!this.applyManifestAppearance(node, manifest, ref, namespace)) return false
    this.syncOverlay(node, spec, false)
    return true
  }

  private applyLegacyVisual(
    node: EntityNode,
    spec: AvatarSpec,
    namespace: string,
    facing: LobbyEntity['motion']['facing'],
  ): boolean {
    if (spec.customActionImageUrl) {
      node.appearanceReady = this.applyCustomActions(node, spec.customActionImageUrl)
      node.sprite.setVisible(node.appearanceReady)
      this.syncOverlay(node, spec, false)
      return true
    }
    if (this.applyActionVisual(node, spec, namespace)) return true
    if (spec.customImageUrl) {
      if (node.sprite.anims.isPlaying) node.sprite.anims.stop()
      this.applyCustomImage(node, spec.customImageUrl)
      node.appearanceReady =
        node.customTextureKey !== null && this.scene.textures.exists(node.customTextureKey)
      node.sprite.setVisible(node.appearanceReady)
      this.syncOverlay(node, spec, true)
      return true
    }
    if (this.presets[spec.presetId] || this.presets.default) return false
    node.sprite.setTexture(this.ensurePlaceholder()).setFlipX(facing === 'left')
    node.sprite.setScale(artScale(this.tileSize))
    this.syncOverlay(node, spec, false)
    return true
  }

  private applyPresetVisual(
    node: EntityNode,
    spec: AvatarSpec,
    namespace: string,
    facing: LobbyEntity['motion']['facing'],
    walking: boolean,
    frame: number,
  ): void {
    const resolved = this.avatarService.resolveVisual(spec, this.presets, namespace, facing)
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

  protected applyManifestAppearance(
    node: EntityNode,
    manifest: AppearanceManifest,
    ref: AppearanceRef,
    namespace: string,
  ): boolean {
    node.appearanceReady = false
    node.sprite.setVisible(false)
    if (ref.source === 'personal' && !this.personalInView(node)) return false
    const textures = manifest.payloads
      .filter((payload) => payload.layer !== 'thumbnail')
      .map((payload) => this.appearanceTexture(node, manifest, ref, payload.id, namespace))
    if (!textures.length || !textures.every(Boolean)) return false
    const event = node.entity.motion.moving ? 'walk' : (node.entity.action ?? 'idle')
    if (node.animationAction !== event) {
      node.animationAction = event
      node.animationStartedAt = this.scene.time.now
    }
    const elapsed = this.scene.time.now - node.animationStartedAt
    const selected = selectAppearanceFrame(
      manifest,
      event,
      node.entity.motion.facing,
      elapsed,
      this.personalService?.useExtraFrames() ?? false,
    )
    if (!selected) return false
    const textureKey = this.appearanceTexture(
      node,
      manifest,
      ref,
      selected.frame.payloadId,
      namespace,
    )
    if (!textureKey) return false
    this.renderAppearanceFrame(node, manifest, selected, textureKey)
    node.appearanceReady = true
    node.sprite.setVisible(true)
    return true
  }

  private appearanceTexture(
    node: EntityNode,
    manifest: AppearanceManifest,
    ref: AppearanceRef,
    payloadId: string,
    namespace: string,
  ): string | null {
    const payload = manifest.payloads.find((item) => item.id === payloadId)
    if (!payload) return null
    const assetKey =
      ref.source === 'personal' ? personalAssetKey(ref, payload.id) : payload.assetKey
    if (!assetKey) return null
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
      return null
    }
    if (ref.source === 'personal') {
      const record = this.personalTextureBytes.get(textureKey)
      if (record) record.usedAt = Date.now()
    }
    return textureKey
  }

  private renderAppearanceFrame(
    node: EntityNode,
    manifest: AppearanceManifest,
    selected: NonNullable<ReturnType<typeof selectAppearanceFrame>>,
    textureKey: string,
  ): void {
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
  }

  protected personalInView(node: EntityNode): boolean {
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

  protected reservePersonalTexture(key: string, bytes: number): boolean {
    const limit = 32 * 1024 * 1024
    if (bytes > 8 * 1024 * 1024) return false
    const used = () =>
      [...this.personalTextureBytes.values()].reduce((sum, item) => sum + item.bytes, 0)
    for (const [oldKey] of [...this.personalTextureBytes.entries()].sort(
      (left, right) => left[1].usedAt - right[1].usedAt,
    )) {
      if (used() + bytes <= limit) break
      if (this.pendingAppearanceAssets.has(oldKey)) continue
      if (this.personalTextureInView(oldKey)) continue
      const users = [...this.nodes.values()].filter((node) => node.sprite.texture.key === oldKey)
      for (const node of users) {
        node.sprite.setVisible(false)
        node.appearanceReady = false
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
}
