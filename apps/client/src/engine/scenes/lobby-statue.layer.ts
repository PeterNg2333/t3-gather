import type Phaser from 'phaser'
import { AssetLoader } from '@/engine/asset-loader.ts'
import { AvatarService } from '@/engine/avatar.ts'
import type { MapObject } from '@/engine/types.ts'
import type { PersonalAppearanceReader } from '@/shared/assets/personal-appearance.reader.ts'
import type { LobbyTheme } from '@/shared/lobby/theme.dto.ts'
import { ensureDrawnTexture } from './lobby-art.helper.ts'
import { artScale, objectPlacement } from './lobby-layout.helper.ts'
import { createStoneTexture } from './stone-texture.helper.ts'
import {
  loadStatueFrame,
  presetFrame,
  statueLookKey,
  type StatueLook,
} from './statue-look.helper.ts'

interface StatueNode {
  memberUid?: string
  key: string
  theme: LobbyTheme
  namespace: string
  lookKey: string | null
  request: number
  apply(frame: Phaser.Textures.Frame, key: string): void
}

class LobbyStatueLayer {
  private readonly items: Phaser.GameObjects.GameObject[] = []
  private readonly textureKeys = new Set<string>()
  private readonly nodes: StatueNode[] = []
  private looks: ReadonlyMap<string, StatueLook> = new Map()
  private generation = 0

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly tileSize: number,
    private readonly avatars = new AvatarService(),
    private readonly assetLoader = new AssetLoader(),
    private readonly getPersonalAppearance?: () => PersonalAppearanceReader | undefined,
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
    const fallback = presetFrame(this.scene, theme, namespace, statue.avatar.presetId)
    if (fallback) apply(fallback)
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
    const node: StatueNode = {
      memberUid: statue.memberUid,
      key,
      theme,
      namespace,
      lookKey: null,
      request: 0,
      apply,
    }
    this.nodes.push(node)
    this.refreshLook(node)
  }

  setLooks(looks: ReadonlyMap<string, StatueLook>): void {
    this.looks = looks
    for (const node of this.nodes) this.refreshLook(node)
  }

  destroy(): void {
    this.generation += 1
    this.nodes.length = 0
    for (const item of this.items) item.destroy()
    this.items.length = 0
    for (const key of this.textureKeys) this.scene.textures.remove(key)
    this.textureKeys.clear()
  }

  private refreshLook(node: StatueNode): void {
    const look = node.memberUid ? this.looks.get(node.memberUid) : undefined
    if (!look) return
    const lookKey = statueLookKey(look)
    if (lookKey === node.lookKey) return
    node.lookKey = lookKey
    node.request += 1
    const { request } = node
    const generation = this.generation
    void loadStatueFrame(look, {
      scene: this.scene,
      theme: node.theme,
      namespace: node.namespace,
      loadNamespace: `${node.key}:source:${request}`,
      assetLoader: this.assetLoader,
      avatars: this.avatars,
      personal: this.getPersonalAppearance?.(),
    })
      .then((loaded) => {
        if (!loaded) return
        try {
          if (generation === this.generation && request === node.request)
            node.apply(loaded.frame, `${node.key}:member:${request}`)
        } finally {
          loaded.release()
        }
      })
      .catch(() => {
        if (generation === this.generation && request === node.request) node.lookKey = null
      })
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
