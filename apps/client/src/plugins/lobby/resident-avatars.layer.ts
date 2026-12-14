import type Phaser from 'phaser'
import { AssetLoader } from '@/engine/asset-loader.ts'
import { AvatarService } from '@/engine/avatar.ts'
import { LobbyEntityLayer } from '@/engine/scenes/lobby-entity.layer.ts'
import { LobbyReactionLayer } from '@/engine/scenes/lobby-reaction.layer.ts'
import type { LobbyEntity } from '@/engine/types.ts'
import type { KernelContext } from '@/kernel/sdk.ts'
import { ThemeResolver } from '@/shared/lobby/theme.resolver.ts'
import type { LobbyTheme } from '@/shared/lobby/theme.dto.ts'
import { residentManifest } from './resident-assets.helper.ts'

class ResidentAvatars {
  private readonly loader = new AssetLoader()
  private readonly entities: LobbyEntityLayer
  private readonly reactions: LobbyReactionLayer
  private namespace = 'resident-avatars:0'
  private skinId: string | null = null
  private generation = 0
  private disposed = false
  private latest: readonly LobbyEntity[] = []
  private readonly namespaces = new Set<string>()

  constructor(
    private readonly scene: Phaser.Scene,
    tileSize: number,
    private readonly ctx: KernelContext,
  ) {
    this.reactions = new LobbyReactionLayer(scene, tileSize)
    this.entities = new LobbyEntityLayer(
      scene,
      tileSize,
      new AvatarService(this.loader),
      this.reactions,
      this.loader,
      () => ctx.session.get()?.personalAppearance,
    )
  }

  sync(entities: readonly LobbyEntity[]): void {
    this.latest = entities
    const state = this.ctx.host.getState()
    const fallback = state.skins.default?.lobby
    if (fallback && this.skinId !== state.skinId) {
      this.skinId = state.skinId
      void this.setTheme(state.skins[state.skinId]?.lobby ?? fallback, fallback).catch(() => {
        if (!this.disposed)
          this.ctx.host.toast('NPC artwork could not be loaded.', { tone: 'error' })
      })
    }
    this.entities.sync(entities, this.namespace)
    this.entities.layout(this.namespace)
  }

  private async setTheme(theme: LobbyTheme, fallback: LobbyTheme): Promise<void> {
    const request = ++this.generation
    const namespace = `resident-avatars:${request}`
    const resolved = new ThemeResolver().resolve(theme, fallback).theme
    const manifest = residentManifest(resolved)
    this.namespaces.add(namespace)
    await this.loader.loadManifestNow(this.scene, manifest, { namespace })
    if (this.disposed || request !== this.generation) {
      this.loader.unloadNamespace(this.scene, namespace)
      this.namespaces.delete(namespace)
      return
    }
    this.loader.createAnimations(this.scene, manifest, { namespace })
    const previous = this.namespace
    this.namespace = namespace
    this.entities.setTheme(
      resolved.avatars ?? {},
      resolved.nameTag,
      resolved.zoom ?? 1,
      namespace,
      resolved.avatarActions,
      resolved.appearancePackages,
      resolved.appearanceAssets,
    )
    this.entities.sync(this.latest, namespace)
    this.loader.unloadNamespace(this.scene, previous)
    this.namespaces.delete(previous)
  }

  destroy(): void {
    this.disposed = true
    this.generation += 1
    this.entities.destroy()
    this.reactions.clear()
    for (const namespace of this.namespaces) this.loader.unloadNamespace(this.scene, namespace)
    this.namespaces.clear()
  }
}

export { ResidentAvatars }
