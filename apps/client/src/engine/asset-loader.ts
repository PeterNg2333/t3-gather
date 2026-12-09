import type Phaser from 'phaser'
import { validateManifest } from '@/shared/assets/manifest.dto.ts'
import type {
  AnimationSpec,
  AssetManifest,
  AssetRef,
  AssetSource,
} from '@/shared/assets/manifest.dto.ts'
import { clamp } from '@/shared/helpers/index.ts'
import { PHASER_CONSTANTS } from './constants.ts'
import type { LoadManifestOptions, ResolvedAssetRef } from './types.ts'

const ASSET_LOADER_CONFIG = {
  defaultResolution: 1,
  maxResolution: 3,
  namespaceSeparator: ':',
  events: {
    complete: 'complete',
    fileLoadError: 'loaderror',
  },
} as const

interface AssetLoadFailure {
  key: string
  url: string
}

class AssetLoader {
  private readonly pendingLoads = new WeakMap<Phaser.Scene, Promise<void>>()

  queueManifest(
    scene: Phaser.Scene,
    manifest: AssetManifest,
    options: LoadManifestOptions,
  ): number {
    this.assertValidInput(manifest, options.namespace)
    const resolution = this.resolveResolution(options.resolution)
    let queuedCount = 0

    for (const [assetKey, assetSource] of Object.entries(manifest.assets)) {
      const namespacedKey = this.prefixKey(options.namespace, assetKey)
      if (scene.textures.exists(namespacedKey)) {
        continue
      }

      this.queueAssetSource(scene, namespacedKey, assetSource, resolution)
      queuedCount += 1
    }

    if (queuedCount > 0) {
      scene.load.once(ASSET_LOADER_CONFIG.events.complete, () => {
        this.applyTextureFilters(scene, manifest, options.namespace)
      })
    } else {
      this.applyTextureFilters(scene, manifest, options.namespace)
    }

    return queuedCount
  }

  loadManifestNow(
    scene: Phaser.Scene,
    manifest: AssetManifest,
    options: LoadManifestOptions,
  ): Promise<void> {
    const previous = this.pendingLoads.get(scene) ?? Promise.resolve()
    const pending = previous
      .catch(() => {})
      .then(() => this.loadManifestOnce(scene, manifest, options))
    this.pendingLoads.set(scene, pending)
    return pending
  }

  private loadManifestOnce(
    scene: Phaser.Scene,
    manifest: AssetManifest,
    options: LoadManifestOptions,
  ): Promise<void> {
    const queuedCount = this.queueManifest(scene, manifest, options)
    if (queuedCount === 0) {
      return Promise.resolve()
    }

    return new Promise<void>((resolve, reject) => {
      const failures: AssetLoadFailure[] = []

      const onFileLoadError = (file: Phaser.Loader.File): void => {
        failures.push({ key: file.key, url: String(file.url) })
      }

      const onLoadComplete = (): void => {
        scene.load.off(ASSET_LOADER_CONFIG.events.fileLoadError, onFileLoadError)

        if (failures.length > 0) {
          const failureSummary = failures
            .map((failure) => `${failure.key} (${failure.url})`)
            .join(', ')
          reject(new Error(`AssetLoader: failed to load asset(s): ${failureSummary}`))
          return
        }

        resolve()
      }

      scene.load.on(ASSET_LOADER_CONFIG.events.fileLoadError, onFileLoadError)
      scene.load.once(ASSET_LOADER_CONFIG.events.complete, onLoadComplete)
      scene.load.start()
    })
  }

  createAnimations(
    scene: Phaser.Scene,
    manifest: AssetManifest,
    options: LoadManifestOptions,
  ): void {
    this.assertValidInput(manifest, options.namespace)
    const animations = manifest.animations ?? {}

    for (const [animationKey, animationSpec] of Object.entries(animations)) {
      const namespacedKey = this.prefixKey(options.namespace, animationKey)
      if (scene.anims.exists(namespacedKey)) {
        continue
      }

      const frames = this.buildAnimationFrames(scene, options.namespace, animationSpec)
      scene.anims.create({
        key: namespacedKey,
        frames,
        frameRate: animationSpec.frameRate,
        repeat: animationSpec.repeat ?? PHASER_CONSTANTS.defaultAnimationRepeat,
        yoyo: animationSpec.yoyo ?? false,
      })
    }
  }

  resolveRef(reference: AssetRef, namespace: string): ResolvedAssetRef {
    this.assertNonEmptyNamespace(namespace)

    if ('animation' in reference) {
      return { animation: this.prefixKey(namespace, reference.animation) }
    }

    const texture = this.prefixKey(namespace, reference.asset)
    if (reference.frame !== undefined) {
      return { texture, frame: reference.frame }
    }

    return { texture }
  }

  unloadNamespace(scene: Phaser.Scene, namespace: string): void {
    this.assertNonEmptyNamespace(namespace)
    const prefix = `${namespace}${ASSET_LOADER_CONFIG.namespaceSeparator}`

    const registeredAnimations = scene.anims.toJSON().anims
    for (const animation of registeredAnimations) {
      if (animation.key.startsWith(prefix)) {
        scene.anims.remove(animation.key)
      }
    }

    const textureKeys = scene.textures.getTextureKeys()
    for (const textureKey of textureKeys) {
      if (textureKey.startsWith(prefix)) {
        scene.textures.remove(textureKey)
      }
    }
  }

  private assertValidInput(manifest: AssetManifest, namespace: string): void {
    this.assertNonEmptyNamespace(namespace)
    const problems = validateManifest(manifest)
    if (problems.length > 0) {
      throw new Error(`AssetLoader: invalid manifest: ${problems.join('; ')}`)
    }
  }

  private assertNonEmptyNamespace(namespace: string): void {
    if (namespace.trim().length === 0) {
      throw new Error('AssetLoader: namespace must not be empty')
    }
  }

  private resolveResolution(requestedResolution?: number): number {
    if (requestedResolution !== undefined) {
      return clamp(
        requestedResolution,
        ASSET_LOADER_CONFIG.defaultResolution,
        ASSET_LOADER_CONFIG.maxResolution,
      )
    }

    const devicePixelRatio =
      typeof window !== 'undefined' && typeof window.devicePixelRatio === 'number'
        ? window.devicePixelRatio
        : ASSET_LOADER_CONFIG.defaultResolution

    return clamp(
      devicePixelRatio,
      ASSET_LOADER_CONFIG.defaultResolution,
      ASSET_LOADER_CONFIG.maxResolution,
    )
  }

  private prefixKey(namespace: string, assetKey: string): string {
    return `${namespace}${ASSET_LOADER_CONFIG.namespaceSeparator}${assetKey}`
  }

  private queueAssetSource(
    scene: Phaser.Scene,
    namespacedKey: string,
    source: AssetSource,
    resolution: number,
  ): void {
    const resolvedUrl = this.normalizeAssetUrl(source.url)

    if (source.kind === 'svg') {
      scene.load.svg(namespacedKey, resolvedUrl, {
        width: Math.round(source.width * resolution),
        height: Math.round(source.height * resolution),
      })
      return
    }

    if (source.kind === 'image') {
      scene.load.image(namespacedKey, resolvedUrl)
      return
    }

    if (source.kind === 'atlas') {
      scene.load.atlas(namespacedKey, resolvedUrl, this.normalizeAssetUrl(source.dataUrl))
      return
    }

    const frameConfig: Phaser.Types.Loader.FileTypes.ImageFrameConfig = {
      frameWidth: source.frameWidth,
      frameHeight: source.frameHeight,
    }
    if (source.frameCount !== undefined) {
      frameConfig.endFrame = source.frameCount - 1
    }

    scene.load.spritesheet(namespacedKey, resolvedUrl, frameConfig)
  }

  private normalizeAssetUrl(url: string): string {
    if (!url.startsWith('data:') || url.includes(';base64,')) {
      return url
    }

    const commaIndex = url.indexOf(',')
    if (commaIndex === -1 || typeof btoa !== 'function') {
      return url
    }

    const header = url.slice(5, commaIndex)
    const mimeType = header.split(';')[0] || 'text/plain'
    const decodedPayload = decodeURIComponent(url.slice(commaIndex + 1))
    const utf8Bytes = new TextEncoder().encode(decodedPayload)
    const binaryString = Array.from(utf8Bytes, (byte) => String.fromCharCode(byte)).join('')
    return `data:${mimeType};base64,${btoa(binaryString)}`
  }

  private applyTextureFilters(
    scene: Phaser.Scene,
    manifest: AssetManifest,
    namespace: string,
  ): void {
    for (const [assetKey, assetSource] of Object.entries(manifest.assets)) {
      if (assetSource.filter !== 'pixel') {
        continue
      }

      const namespacedKey = this.prefixKey(namespace, assetKey)
      if (!scene.textures.exists(namespacedKey)) {
        continue
      }

      scene.textures
        .get(namespacedKey)
        .setFilter(PHASER_CONSTANTS.filterNearest as Phaser.Textures.FilterMode)
    }
  }

  private buildAnimationFrames(
    scene: Phaser.Scene,
    namespace: string,
    animationSpec: AnimationSpec,
  ): Phaser.Types.Animations.AnimationFrame[] {
    if (Array.isArray(animationSpec.frames)) {
      return animationSpec.frames.map((frameRef) => {
        const key = this.prefixKey(namespace, frameRef.asset)
        if (frameRef.frame !== undefined) {
          return { key, frame: frameRef.frame }
        }
        return { key }
      })
    }

    const sheetKey = this.prefixKey(namespace, animationSpec.frames.asset)
    return scene.anims.generateFrameNumbers(sheetKey, {
      start: animationSpec.frames.start,
      end: animationSpec.frames.end,
    })
  }
}

export { AssetLoader }
