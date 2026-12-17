import { PROJECTILE_KINDS } from '@/shared/constants.ts'
import { PhaserHost } from '@/engine/host.ts'
import { DirectionInput } from '@/engine/input.ts'
import { LobbyScene } from '@/engine/scenes/LobbyScene.ts'
import type { Dispose, KernelContext } from '@/kernel/sdk.ts'
import type { LobbyService } from './lobby.service.ts'
import { officeRenderer } from './office-renderer.helper.ts'
import { drawCampusPaths } from './campus.helper.ts'
import { installOfficeGlass } from './office-interior.helper.ts'
import { SAVED_EFFECTS, hotkeyOf } from '@/plugins/lobby/fx/saved-effects.service.ts'
import { ResidentNpcs } from './resident-npcs.layer.ts'
import { RESIDENT_RULES } from './resident-npcs.catalog.ts'
import { ArenaLifeLayer } from './arena/arena-life.layer.ts'

const bindLobbyKeys = (input: DirectionInput, lobby: LobbyService, residents: ResidentNpcs) => {
  for (const [index, kind] of PROJECTILE_KINDS.entries()) {
    input.onPress(String(index + 1), () => lobby.selectProjectile(kind))
  }
  input.onPress('4', () => lobby.castSkill())
  for (let index = 0; index < SAVED_EFFECTS.slotCount; index += 1)
    input.onPress(hotkeyOf(index), () => lobby.replayEffect(index))
  input.onPress(' ', () => lobby.throwProjectile())
  input.onPress('escape', () => lobby.selectProjectile(null))
  input.onPress('e', () => {
    if (!residents.talkNearby()) lobby.enterPortal()
  })
}

const attachSceneToLobby = (scene: LobbyScene, lobby: LobbyService): Dispose =>
  lobby.attach({
    projectile: (launch) => scene.spawnProjectile(launch),
    reaction: (uid, kind) => scene.playReaction(uid, kind),
    damage: (uid, label, reduced) => scene.showDamage(uid, label, reduced),
    badges: (uid, badges) => scene.showBadges(uid, badges),
    effect: (spec, at, options) => scene.playEffect(spec, at, options),
    confetti: (point) => scene.playConfetti(point),
    floatingBadge: (entityId, text, color) => scene.playFloatingBadge(entityId, text, color),
    setFootVoteZones: (active) => scene.setFootVoteZones(active),
    setPortalBadges: (badges) => scene.setPortalBadges(badges),
  })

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
  let residents: ResidentNpcs | null = null
  let arenaLife: ArenaLifeLayer | null = null
  let backdrop: ReturnType<typeof drawCampusPaths> | null = null
  class OfficeScene extends LobbyScene {
    override create(): void {
      installOfficeGlass(this)
      super.create()
      backdrop = drawCampusPaths(this, fallback.tileSize, theme.environment)
      residents = new ResidentNpcs(this, lobby.world, fallback.tileSize, ctx, lobby)
      arenaLife = new ArenaLifeLayer(this, fallback.tileSize)
      input = new DirectionInput(this)
      bindLobbyKeys(input, lobby, residents)
      detach = attachSceneToLobby(this, lobby)
    }
  }
  const sceneWorld = lobby.world
  const scene = new OfficeScene({
    world: sceneWorld,
    theme,
    fallbackTheme: fallback,
    getPersonalAppearance: () => ctx.session.get()?.personalAppearance,
    onEntityInterest: (change) => lobby.entityInterest(ResidentNpcs.playerInterest(change)),
    onThemeApplied: (applied) => backdrop?.setEnvironment(applied.environment),
    onFrame: (delta) => {
      lobby.update(delta, input?.direction() ?? null)
      const now = ctx.session.get()?.presence.now() ?? 0
      const { entities } = lobby.get()
      scene.setEntities(entities)
      arenaLife?.update(entities)
      residents?.update(now)
      container.dataset.npcs = residents?.positions() ?? '[]'
      container.dataset.sceneReady = 'true'
    },
    onPointerDown: (point, sign) => {
      if (!lobby.get().projectile && residents?.talkAt(point)) return
      lobby.click(sign && !lobby.get().projectile ? sign : point)
    },
    onProjectileHit: (uid, kind, direction, launch) => {
      if (!uid.startsWith(RESIDENT_RULES.prefix)) lobby.hit(uid, kind, direction, launch)
    },
  })
  const handle = new PhaserHost(container, {
    scenes: [scene],
    label: 'Office map',
    renderer: officeRenderer(),
    resizeOnFrame: true,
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
    if (theme) {
      void scene.setTheme(theme).catch((error: Error) => {
        ctx.host.toast(`Office skin: ${error.message}`, { tone: 'error' })
      })
    }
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
    stopHost()
    detach?.()
    input?.destroy()
    residents?.destroy()
    arenaLife?.destroy()
    handle.destroy()
  }
}

export { mountLobby }
