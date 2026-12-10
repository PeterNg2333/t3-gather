import type Phaser from 'phaser'
import { AvatarService } from '@/engine/avatar.ts'
import type { MapObject } from '@/engine/types.ts'
import type { LobbyTheme } from '@/shared/lobby/theme.dto.ts'
import { ensureDrawnTexture } from './lobby-art.helper.ts'
import { artScale, objectPlacement } from './lobby-layout.helper.ts'
import { createStoneTexture } from './stone-texture.helper.ts'

class LobbyStatueLayer {
  private readonly items: Phaser.GameObjects.GameObject[] = []
  private readonly textureKeys = new Set<string>()
  private generation = 0

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly tileSize: number,
    private readonly avatars = new AvatarService(),
  ) {}

  add(object: MapObject, theme: LobbyTheme, namespace: string): void {
    const statue = object.statue
    if (!statue) return
    const { x, y, depth } = objectPlacement(object, this.tileSize)
    const scale = artScale(this.tileSize)
    const base = this.scene.add.graphics().setPosition(x, y).setScale(scale).setDepth(depth)
    base.fillStyle(0x535964).fillRect(-30, -27, 60, 25)
    base.fillStyle(0xb9bec5).fillTriangle(-30, -27, -23, -33, 30, -27)
    base.fillTriangle(-23, -33, 23, -33, 30, -27)
    base.fillStyle(0x8b919b).fillRect(-32, -5, 64, 5)
    base.lineStyle(1, 0xd5d7da).lineBetween(-29, -26, 29, -26)
    const label = this.scene.add
      .text(x, y - 24 * scale, statue.displayName, {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '10px',
        color: '#ffffff',
        align: 'center',
      })
      .setResolution(3)
      .setOrigin(0.5, 0)
      .setScale(scale)
      .setDepth(depth + 0.0001)
    label.setScale(scale * Math.min(1, 56 / label.width, 12 / label.height))
    const role = this.scene.add
      .text(x, y - 11 * scale, statue.role, {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '8px',
        color: '#e0d5b3',
      })
      .setResolution(3)
      .setOrigin(0.5, 0)
      .setScale(scale)
      .setDepth(depth + 0.0001)
    const sprite = this.scene.add
      .sprite(x, y - 32 * scale, this.placeholder())
      .setOrigin(0.5, 1)
      .setScale(scale)
      .setDepth(depth + 0.0002)
    this.items.push(base, sprite, label, role)

    const key = `${namespace}:statue:${object.x}:${object.y}`
    let activeKey: string | null = null
    const apply = (frame: Phaser.Textures.Frame, nextKey = key): void => {
      if (createStoneTexture(this.scene, nextKey, frame)) {
        this.textureKeys.add(nextKey)
        sprite.setTexture(nextKey)
        if (activeKey) {
          this.scene.textures.remove(activeKey)
          this.textureKeys.delete(activeKey)
        }
        activeKey = nextKey
      }
    }
    const preset = theme.avatars?.[statue.avatar.presetId] ?? theme.avatars?.default
    const reference = preset && ('down' in preset ? preset.down : preset)
    if (reference) {
      if ('asset' in reference) {
        const texture = this.scene.textures.get(`${namespace}:${reference.asset}`)
        if (this.scene.textures.exists(`${namespace}:${reference.asset}`))
          apply(texture.get(reference.frame ?? (texture.has('1') ? 1 : undefined)))
      } else {
        const frame = this.scene.anims.get(`${namespace}:${reference.animation}`)?.frames[0]?.frame
        if (frame) apply(frame)
      }
    }
    if (statue.avatar.imageUrl) {
      const generation = this.generation
      void this.avatars
        .loadCustomImage(this.scene, statue.avatar.imageUrl)
        .then((imageKey) => {
          try {
            if (generation === this.generation)
              apply(this.scene.textures.get(imageKey).get(), `${key}:portrait`)
          } finally {
            this.avatars.releaseTexture(this.scene, imageKey)
          }
        })
        .catch(() => {})
    }
  }

  destroy(): void {
    this.generation += 1
    for (const item of this.items) item.destroy()
    this.items.length = 0
    for (const key of this.textureKeys) this.scene.textures.remove(key)
    this.textureKeys.clear()
  }

  private placeholder(): string {
    return ensureDrawnTexture(this.scene, 'lobby:statue-placeholder', 40, 48, (graphics) => {
      graphics.fillStyle(0x999da3).fillCircle(20, 10, 8)
      graphics.fillRoundedRect(10, 20, 20, 28, 5)
      graphics.fillStyle(0xc0c3c7).fillRect(12, 23, 3, 22)
      graphics.fillStyle(0x666b73).fillRect(17, 8, 2, 2).fillRect(23, 8, 2, 2)
    })
  }
}

export { LobbyStatueLayer }
