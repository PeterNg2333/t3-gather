import type { AppearanceManifest } from '@/shared/assets/appearance-package.dto.ts'
import type { AppearanceRef } from '@/shared/assets/appearance-package.dto.ts'
import { runPersonalDecode } from '@/shared/assets/personal-decode-gate.ts'

import { LobbyEntityAppearanceLayer } from './lobby-entity-appearance.layer.ts'
import { personalKey, personalAssetKey } from './personal-appearance-key.helper.ts'

export abstract class LobbyEntityPersonalLayer extends LobbyEntityAppearanceLayer {
  private readonly personalRetries = new Map<string, { attempts: number; nextAt: number }>()

  private mayRetry(key: string): boolean {
    return Date.now() >= (this.personalRetries.get(key)?.nextAt ?? 0)
  }

  private deferRetry(key: string): void {
    const attempts = (this.personalRetries.get(key)?.attempts ?? 0) + 1
    const delay = [1_000, 4_000, 15_000][attempts - 1]
    this.personalRetries.set(key, {
      attempts,
      nextAt: delay === undefined ? Infinity : Date.now() + delay,
    })
  }

  protected syncPersonalService(): void {
    const current = this.getPersonalAppearance?.()
    if (current === this.personalService) return
    this.personalService = current
    this.clearPersonalAssets()
  }

  protected clearPersonalAssets(): void {
    this.personalGeneration += 1
    this.personalRetries.clear()
    for (const node of this.nodes.values()) {
      if (node.entity.appearanceRef?.source !== 'personal') continue
      node.sprite.setTexture(this.ensurePlaceholder())
      node.sprite.setVisible(false)
      node.appearanceReady = false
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

  protected revokePersonal(ref: AppearanceRef): void {
    this.personalGeneration += 1
    const key = personalKey(ref)
    const manifest = this.personalManifests.get(key)
    this.personalManifests.delete(key)
    for (const node of this.nodes.values()) {
      if (personalKey(node.entity.appearanceRef ?? { source: 'default' }) !== key) continue
      node.sprite.setTexture(this.ensurePlaceholder())
      node.sprite.setVisible(false)
      node.appearanceReady = false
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

  protected ensurePersonalManifest(ref: AppearanceRef, namespace: string, force = false): void {
    const service = this.personalService
    const key = personalKey(ref)
    const retryKey = `manifest:${key}`
    if (force) this.personalRetries.delete(retryKey)
    if (
      !service ||
      this.pendingPersonalManifests.has(key) ||
      !this.mayRetry(retryKey) ||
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
        this.personalRetries.delete(retryKey)
        for (const payload of manifest.payloads)
          this.personalRetries.delete(
            `payload:${this.avatarService.textureForAsset(personalAssetKey(ref, payload.id), namespace)}`,
          )
        this.personalManifests.set(key, manifest)
        for (const node of this.nodes.values())
          if (personalKey(node.entity.appearanceRef ?? { source: 'default' }) === key)
            this.upsert(node.entity, namespace)
      })
      .catch(() => {
        if (generation === this.personalGeneration) this.deferRetry(retryKey)
      })
      .finally(() => this.pendingPersonalManifests.delete(key))
  }

  protected ensurePersonalPayload(
    ref: AppearanceRef,
    manifest: AppearanceManifest,
    payloadId: string,
    assetKey: string,
    namespace: string,
    priority: 'self' | 'visible',
  ): void {
    const service = this.personalService
    const textureKey = this.avatarService.textureForAsset(assetKey, namespace)
    const retryKey = `payload:${textureKey}`
    if (
      !service ||
      this.pendingPersonalPayloads.has(assetKey) ||
      !this.mayRetry(retryKey) ||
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
        if (!payload) {
          this.failedAppearanceAssets.add(textureKey)
          return
        }
        if (!this.reservePersonalTexture(textureKey, payload.width * payload.height * 4)) {
          this.deferRetry(retryKey)
          return
        }
        this.personalRetries.delete(retryKey)
        this.personalAssets.set(assetKey, {
          kind: 'image',
          url: URL.createObjectURL(blob),
          filter: manifest.style,
        })
        this.ensureAppearanceAsset(assetKey, namespace)
      })
      .catch(() => {
        if (generation === this.personalGeneration) this.deferRetry(retryKey)
      })
      .finally(() => this.pendingPersonalPayloads.delete(assetKey))
  }

  protected ensureAppearanceAsset(assetKey: string, namespace: string): void {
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
        if (namespace === this.activeNamespace) {
          if (isPersonal) this.deferRetry(`payload:${textureKey}`)
          else this.failedAppearanceAssets.add(textureKey)
        }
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
}
