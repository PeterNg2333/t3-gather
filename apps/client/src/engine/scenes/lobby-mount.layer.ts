import type Phaser from 'phaser'
import type { AvatarService } from '@/engine/avatar.ts'
import { PHASER_CONSTANTS } from '@/engine/constants.ts'
import type { LobbyEntity } from '@/engine/types.ts'
import { artScale, LOBBY_LAYOUT } from './lobby-layout.helper.ts'
import { horseTexture, mountFrame } from './lobby-horse.helper.ts'

interface MountNode {
  horse?: Phaser.GameObjects.Image
  horseFace?: Phaser.GameObjects.Image
  mountUrl?: string
  mountTextureKey?: string
}

class LobbyMountLayer {
  private readonly nodes = new Map<string, MountNode>()
  private isDestroyed = false

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly tileSize: number,
    private readonly avatarService: AvatarService,
  ) {}

  place(entity: LobbyEntity, x: number, y: number, depth: number): number {
    const node = this.nodes.get(entity.id) ?? {}
    this.nodes.set(entity.id, node)
    const { mount, facing, frame } = entity.motion
    if (!mount) {
      this.clearImages(node)
      return 0
    }

    const scale = artScale(this.tileSize)
    const bias = LOBBY_LAYOUT.depth.overlayBias
    const stride = frame === 1 ? 1 : frame === 2 ? -1 : 0
    const customKey = this.customMountTexture(node, entity.spec.customMountImageUrl)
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

  remove(entityId: string): void {
    const node = this.nodes.get(entityId)
    if (node) this.clearImages(node)
    this.nodes.delete(entityId)
  }

  destroy(): void {
    this.isDestroyed = true
    for (const entityId of [...this.nodes.keys()]) this.remove(entityId)
  }

  private clearImages(node: MountNode): void {
    node.horse?.destroy()
    node.horseFace?.destroy()
    delete node.horse
    delete node.horseFace
  }

  private customMountTexture(node: MountNode, url: string | undefined): string | null {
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
}

export { LobbyMountLayer }
