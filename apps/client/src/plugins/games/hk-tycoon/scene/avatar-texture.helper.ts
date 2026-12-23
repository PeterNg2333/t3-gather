import Phaser from 'phaser'
import type { AvatarArt } from '@/kernel/sdk.ts'
import type { AppearanceManifest, AppearanceRef } from '@/shared/assets/appearance-package.dto.ts'
import type { AvatarSpec, Facing } from '@/shared/types.ts'
import type { PlayerState } from '../model/game.dto.ts'
import type { HkTycoonRuntime } from '../model/sync.dto.ts'

const FACINGS: readonly Facing[] = ['down', 'left', 'right', 'up']

const refSignature = (ref: AppearanceRef | undefined): string => {
  if (!ref) return 'none'
  if (ref.source === 'personal') return `p-${ref.packageId}-${ref.versionId}`
  if (ref.source === 'official') return `o-${ref.packageId}-${ref.versionId}`
  return 'default'
}

const appearanceSignature = (avatar: AvatarSpec, ref: AppearanceRef | undefined): string => {
  const media = avatar.customActionImageUrl ?? avatar.customImageUrl ?? ''
  const mediaTag = media.length > 0 ? `${media.length}-${media.slice(-8)}` : 'preset'
  return `${refSignature(ref)}-${avatar.presetId}-${mediaTag}`
}

const avatarTextureKey = (uid: string, signature: string, facing: Facing): string =>
  `hk-tycoon:avatar:${uid}:${signature}:${facing}`

const loadHtmlImage = (url: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(`Failed to load avatar image: ${url}`))
    img.src = url
  })

const drawCroppedCanvas = (
  img: HTMLImageElement,
  crop: { readonly x: number; readonly y: number; readonly w: number; readonly h: number } | null,
  flipX: boolean,
  pixel: boolean,
  tint: string | null,
): HTMLCanvasElement => {
  const canvas = document.createElement('canvas')
  const targetW = crop ? crop.w : Math.min(64, img.naturalWidth || 48)
  const targetH = crop ? crop.h : Math.min(64, img.naturalHeight || 48)
  canvas.width = targetW
  canvas.height = targetH
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas
  ctx.imageSmoothingEnabled = !pixel
  if (flipX) {
    ctx.translate(targetW, 0)
    ctx.scale(-1, 1)
  }
  if (crop) {
    ctx.drawImage(img, crop.x, crop.y, crop.w, crop.h, 0, 0, targetW, targetH)
  } else {
    ctx.drawImage(img, 0, 0, targetW, targetH)
  }
  if (tint) {
    ctx.globalCompositeOperation = 'source-atop'
    ctx.fillStyle = tint
    ctx.globalAlpha = 0.24
    ctx.fillRect(0, 0, targetW, targetH)
  }
  return canvas
}

const renderArtToCanvas = (img: HTMLImageElement, art: AvatarArt): HTMLCanvasElement => {
  if (!art.frame) {
    return drawCroppedCanvas(img, null, art.flipX, art.pixel, art.tint)
  }
  const cols = Math.max(1, Math.floor((img.naturalWidth || art.frame.width) / art.frame.width))
  const col = art.frame.index % cols
  const row = Math.floor(art.frame.index / cols)
  const crop = {
    x: col * art.frame.width,
    y: row * art.frame.height,
    w: art.frame.width,
    h: art.frame.height,
  }
  return drawCroppedCanvas(img, crop, art.flipX, art.pixel, art.tint)
}

const pickPersonalFrame = (
  manifest: AppearanceManifest,
  facing: Facing,
): {
  readonly payloadId: string
  readonly crop: {
    readonly x: number
    readonly y: number
    readonly w: number
    readonly h: number
  } | null
  readonly flipX: boolean
} => {
  const rawClip = manifest.clips.idle?.[facing]
  const flipX = Boolean(rawClip && 'mirrorOf' in rawClip)
  const clip = rawClip && 'mirrorOf' in rawClip ? manifest.clips.idle?.[rawClip.mirrorOf] : rawClip
  const baseFrame = clip && 'base' in clip ? clip.base[0] : undefined
  return {
    payloadId: baseFrame?.payloadId ?? manifest.thumbnailId,
    crop: baseFrame?.cropRect ?? null,
    flipX,
  }
}

class AvatarTextureCache {
  private readonly loaded = new Set<string>()
  private readonly pending = new Set<string>()
  private readonly lastKeyByUid = new Map<string, string>()

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly runtime: HkTycoonRuntime,
    private readonly onLoaded: () => void,
  ) {}

  liveSpec(player: PlayerState): {
    readonly avatar: AvatarSpec
    readonly appearanceRef: AppearanceRef | undefined
    readonly signature: string
  } {
    if (player.isBot) {
      return {
        avatar: player.avatar,
        appearanceRef: undefined,
        signature: appearanceSignature(player.avatar, undefined),
      }
    }
    const member = this.runtime.teammates.get().find((candidate) => candidate.uid === player.uid)
    const isSelf = player.uid === this.runtime.me.uid
    const avatar = member?.avatar ?? (isSelf ? this.runtime.me.avatar : player.avatar)
    const appearanceRef =
      member?.appearanceRef ?? (isSelf ? this.runtime.me.appearanceRef : undefined)
    return { avatar, appearanceRef, signature: appearanceSignature(avatar, appearanceRef) }
  }

  ensurePlayerAvatars(player: PlayerState): string {
    const { avatar, appearanceRef, signature } = this.liveSpec(player)
    for (const facing of FACINGS) {
      const key = avatarTextureKey(player.uid, signature, facing)
      if (this.loaded.has(key) || this.pending.has(key) || this.scene.textures.exists(key)) {
        this.loaded.add(key)
        this.lastKeyByUid.set(player.uid, key)
        continue
      }
      if (appearanceRef?.source === 'personal' && this.runtime.personalAppearance) {
        this.loadPersonalTexture(player.uid, key, appearanceRef, facing, avatar)
        continue
      }
      const art = this.runtime.avatarArt(avatar, facing, appearanceRef)
      if (!art?.url) continue
      this.loadStaticTexture(player.uid, key, art)
    }
    return signature
  }

  resolveKey(uid: string, signature: string, facing: Facing): string | null {
    const exact = avatarTextureKey(uid, signature, facing)
    if (this.scene.textures.exists(exact)) return exact
    const down = avatarTextureKey(uid, signature, 'down')
    if (this.scene.textures.exists(down)) return down
    const previous = this.lastKeyByUid.get(uid)
    if (previous && this.scene.textures.exists(previous)) return previous
    return null
  }

  dispose(): void {
    for (const key of this.loaded) {
      if (this.scene.textures.exists(key)) this.scene.textures.remove(key)
    }
    this.loaded.clear()
    this.pending.clear()
    this.lastKeyByUid.clear()
  }

  private registerCanvas(
    uid: string,
    key: string,
    canvas: HTMLCanvasElement,
    pixel: boolean,
  ): void {
    if (!this.scene.sys || !this.scene.sys.isActive()) return
    if (!this.scene.textures.exists(key)) {
      const texture = this.scene.textures.addCanvas(key, canvas)
      if (pixel) texture?.setFilter(Phaser.Textures.FilterMode.NEAREST)
    }
    this.loaded.add(key)
    this.lastKeyByUid.set(uid, key)
    this.onLoaded()
  }

  private loadStaticTexture(uid: string, key: string, art: AvatarArt): void {
    this.pending.add(key)
    void loadHtmlImage(art.url)
      .then((img) => {
        this.pending.delete(key)
        this.registerCanvas(uid, key, renderArtToCanvas(img, art), art.pixel)
      })
      .catch(() => {
        this.pending.delete(key)
      })
  }

  private fallbackStaticTexture(
    uid: string,
    key: string,
    fallbackAvatar: AvatarSpec,
    facing: Facing,
  ): void {
    if (!this.scene.sys || !this.scene.sys.isActive()) return
    const fallbackArt = this.runtime.avatarArt(fallbackAvatar, facing)
    if (!fallbackArt?.url) return
    this.loadStaticTexture(uid, key, fallbackArt)
  }

  private loadPersonalTexture(
    uid: string,
    key: string,
    ref: AppearanceRef,
    facing: Facing,
    fallbackAvatar: AvatarSpec,
  ): void {
    const reader = this.runtime.personalAppearance
    if (!reader) return
    this.pending.add(key)
    void (async () => {
      let objectUrl: string | null = null
      let resolved = false
      try {
        const manifest = await reader.manifest(ref)
        if (!manifest) return
        const picked = pickPersonalFrame(manifest, facing)
        const blob = await reader.payload(ref, picked.payloadId, 'visible')
        if (!blob) return
        objectUrl = URL.createObjectURL(blob)
        const img = await loadHtmlImage(objectUrl)
        const canvas = drawCroppedCanvas(
          img,
          picked.crop,
          picked.flipX,
          manifest.style === 'pixel',
          null,
        )
        resolved = true
        this.registerCanvas(uid, key, canvas, manifest.style === 'pixel')
      } catch {
        resolved = false
      } finally {
        if (objectUrl) URL.revokeObjectURL(objectUrl)
        this.pending.delete(key)
        if (!resolved) this.fallbackStaticTexture(uid, key, fallbackAvatar, facing)
      }
    })()
  }
}

export { AvatarTextureCache, avatarTextureKey }
