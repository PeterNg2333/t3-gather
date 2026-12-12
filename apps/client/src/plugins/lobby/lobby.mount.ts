import { PhaserHost } from '@/engine/host.ts'
import { DirectionInput } from '@/engine/input.ts'
import { LobbyScene } from '@/engine/scenes/LobbyScene.ts'
import type { Dispose, KernelContext } from '@/kernel/sdk.ts'
import type { LobbyService } from './lobby.service.ts'
import { statueLooks } from './statue-layout.helper.ts'
import { SAVED_EFFECTS, hotkeyOf } from '@/plugins/lobby/fx/saved-effects.service.ts'

const mountLobby = (container: HTMLElement, ctx: KernelContext, lobby: LobbyService): Dispose => {
  container.dataset.sceneReady = 'false'
  const state = ctx.host.getState()
  const fallback = state.skins.default?.lobby
  const theme = state.skins[state.skinId]?.lobby ?? fallback
  if (!theme || !fallback) {
    ctx.host.toast('The office skin could not be loaded.', { tone: 'error' })
    return () => {}
  }
  let input: DirectionInput | null = null
  let detach: Dispose | null = null
  let skinId = state.skinId
  let ready = false
  class OfficeScene extends LobbyScene {
    override create(): void {
      super.create()
      input = new DirectionInput(this)
      for (const [key, kind] of [
        ['1', 'fire'],
        ['2', 'water'],
        ['3', 'snow'],
      ] as const) {
        input.onPress(key, () => lobby.selectProjectile(kind))
      }
      input.onPress('4', () => lobby.castSkill())
      for (let index = 0; index < SAVED_EFFECTS.slotCount; index += 1)
        input.onPress(hotkeyOf(index), () => lobby.replayEffect(index))
      input.onPress(' ', () => lobby.throwProjectile())
      input.onPress('escape', () => lobby.selectProjectile(null))
      input.onPress('e', () => lobby.enterPortal())
      detach = lobby.attach({
        projectile: (launch) => this.spawnProjectile(launch),
        reaction: (uid, kind) => this.playReaction(uid, kind),
        damage: (uid, label, reduced) => this.showDamage(uid, label, reduced),
        badges: (uid, badges) => this.showBadges(uid, badges),
        effect: (spec, at, options) => this.playEffect(spec, at, options),
      })
    }
  }
  const sceneWorld = lobby.world
  const scene = new OfficeScene({
    world: sceneWorld,
    theme,
    fallbackTheme: fallback,
    getPersonalAppearance: () => ctx.session.get()?.personalAppearance,
    onEntityInterest: (change) => lobby.entityInterest(change),
    onFrame: (delta) => {
      lobby.update(delta, input?.direction() ?? null)
      scene.setEntities(lobby.get().entities)
      container.dataset.sceneReady = 'true'
    },
    onPointerDown: (point) => lobby.click(point),
    onProjectileHit: (uid, kind, direction, launch) => lobby.hit(uid, kind, direction, launch),
  })
  const syncStatues = () => scene.setStatueLooks(statueLooks(sceneWorld.objects, ctx.team.get()))
  syncStatues()
  const stopTeam = sceneWorld.objects.some((object) => object.statue?.memberUid)
    ? ctx.team.subscribe(syncStatues)
    : () => {}
  const handle = new PhaserHost(container, {
    scenes: [scene],
    label: 'Office map',
    onError: (error) => ctx.host.toast(`Office: ${error.message}`, { tone: 'error' }),
  })
  const syncHost = () => {
    if (lobby.paused) handle.pause()
    else handle.resume()
    if (!ready) return
    if (sceneWorld !== lobby.world) return
    const next = ctx.host.getState()
    if (skinId === next.skinId) return
    skinId = next.skinId
    const theme = next.skins[skinId]?.lobby
    if (theme)
      void scene.setTheme(theme).catch((error: Error) => {
        ctx.host.toast(`Office skin: ${error.message}`, { tone: 'error' })
      })
  }
  const stopHost = ctx.host.subscribe(syncHost)
  void handle.ready.then(
    () => {
      ready = true
      syncHost()
    },
    () => {},
  )
  return () => {
    stopTeam()
    stopHost()
    detach?.()
    input?.destroy()
    handle.destroy()
  }
}

export { mountLobby }
