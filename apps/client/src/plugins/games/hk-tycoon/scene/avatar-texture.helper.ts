import type Phaser from 'phaser'
import type { AvatarArt } from '@/kernel/sdk.ts'
import type { AvatarSpec, Facing } from '@/shared/types.ts'
import type { HkTycoonRuntime } from '../model/sync.dto.ts'

const FACINGS: readonly Facing[] = ['down', 'left', 'right', 'up']

const avatarTextureKey = (uid: string, facing: Facing): string =>
  `hk-tycoon:avatar:${uid}:${facing}`

const loadHtmlImage = (url: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(`Failed to load avatar image: ${url}`))
    img.src = url
  })

const renderArtToCanvas = (img: HTMLImageElement, art: AvatarArt): HTMLCanvasElement => {
  const canvas = document.createElement('canvas')
  const frame = art.frame
  const targetW = frame ? frame.width : Math.min(64, img.naturalWidth || 48)
  const targetH = frame ? frame.height : Math.min(64, img.naturalHeight || 48)
  canvas.width = targetW
  canvas.height = targetH
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas
  ctx.imageSmoothingEnabled = !art.pixel
  if (art.flipX) {
    ctx.translate(targetW, 0)
    ctx.scale(-1, 1)
  }
  if (frame) {
    const cols = Math.max(1, Math.floor((img.naturalWidth || targetW) / frame.width))
    const col = frame.index % cols
    const row = Math.floor(frame.index / cols)
    ctx.drawImage(
      img,
      col * frame.width,
      row * frame.height,
      frame.width,
      frame.height,
      0,
      0,
      targetW,
      targetH,
    )
  } else {
    ctx.drawImage(img, 0, 0, targetW, targetH)
  }
  if (art.tint) {
    ctx.globalCompositeOperation = 'source-atop'
    ctx.fillStyle = art.tint
    ctx.globalAlpha = 0.24
    ctx.fillRect(0, 0, targetW, targetH)
  }
  return canvas
}

class AvatarTextureCache {
  private readonly loaded = new Set<string>()
  private readonly pending = new Set<string>()

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly runtime: HkTycoonRuntime,
    private readonly onLoaded: () => void,
  ) {}

  ensurePlayerAvatars(uid: string, spec: AvatarSpec): void {
    for (const facing of FACINGS) {
      const key = avatarTextureKey(uid, facing)
      if (this.loaded.has(key) || this.pending.has(key) || this.scene.textures.exists(key)) {
        this.loaded.add(key)
        continue
      }
      const art = this.runtime.avatarArt(spec, facing)
      if (!art?.url) continue
      this.pending.add(key)
      void loadHtmlImage(art.url)
        .then((img) => {
          this.pending.delete(key)
          if (!this.scene.sys || !this.scene.sys.isActive()) return
          if (!this.scene.textures.exists(key)) {
            const canvas = renderArtToCanvas(img, art)
            this.scene.textures.addCanvas(key, canvas)
          }
          this.loaded.add(key)
          this.onLoaded()
        })
        .catch(() => {
          this.pending.delete(key)
        })
    }
  }

  resolveKey(uid: string, facing: Facing): string | null {
    const exact = avatarTextureKey(uid, facing)
    if (this.scene.textures.exists(exact)) return exact
    const fallback = avatarTextureKey(uid, 'down')
    if (this.scene.textures.exists(fallback)) return fallback
    return null
  }

  dispose(): void {
    for (const key of this.loaded) {
      if (this.scene.textures.exists(key)) this.scene.textures.remove(key)
    }
    this.loaded.clear()
    this.pending.clear()
  }
}

export { AvatarTextureCache, avatarTextureKey }
