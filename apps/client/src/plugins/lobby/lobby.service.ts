import type { MoveDirection } from '@/engine/movement.helper.ts'
import type { ProjectileLaunch } from '@/engine/types.ts'
import type { InterestChange } from '@/engine/interest.helper.ts'
import { World } from '@/engine/world.ts'
import type { GridPosition, ProjectileKind, SessionPort } from '@/kernel/sdk.ts'
import type { LobbyLayout } from '@/shared/lobby/layout.dto.ts'
import {
  NEARSHORE_ICE_LAYOUT,
  initialSnapshot,
  nearbyPortal,
  selectBaseLayout,
  spawnFor,
} from './lobby.helper.ts'
import { applyProjectileHit, enterLobbyPortal } from './lobby-interaction.helper.ts'
import { LobbyNavigation } from './navigation.service.ts'
import type { ArenaControls, LobbyState, SkillArena, SkillViewer } from './types.ts'
import { bindingMatchesObject, collisionBlocksTile } from '@/shared/lobby/object-presets.catalog.ts'
import type { ObjectPresetBinding } from '@/shared/lobby/object-interaction.dto.ts'

import { LobbyRegisteredInteractionService } from './lobby-registered-interaction.service.ts'
import { DEFAULT_LAYOUT } from './lobby-core.service.ts'

class LobbyService
  extends LobbyRegisteredInteractionService
  implements LobbyState, ArenaControls, SkillViewer, SkillArena
{
  override update(deltaMs: number, direction: MoveDirection | null): void {
    const { session, navigation } = this
    if (!session || !navigation || this.paused) return
    super.update(deltaMs, direction)
    const portalLabel = nearbyPortal(this.world, navigation.tile)?.label ?? null
    if (this.get().portalLabel !== portalLabel) this.store.setState({ portalLabel })
  }

  entityInterest(change: InterestChange<string>): void {
    this.entities.interest(change)
  }

  hit(
    uid: string,
    kind: ProjectileKind,
    direction?: GridPosition,
    launch?: ProjectileLaunch,
  ): void {
    applyProjectileHit(uid, kind, direction, launch, {
      paused: this.paused,
      session: this.session,
      arena: this.get().arena,
      knockedOut: this.knockedOut,
      entity: (id) => this.entity(id),
      combat: this.combat,
      navigation: this.navigation,
      renderer: this.renderer,
      updateHit: ({ arena, kind: hitKind }) => this.recordHit(arena, hitKind),
    })
  }

  enterPortal(): void {
    if (!this.inputBlocked) enterLobbyPortal(this.ctx, this.get().portal)
  }

  protected readLayout(): LobbyLayout {
    const fallback = this.activeEnvironment()?.terrain?.freezeNearshore
      ? NEARSHORE_ICE_LAYOUT
      : DEFAULT_LAYOUT
    const base = selectBaseLayout(this.ctx.host.getState(), fallback)
    if (base === this.baseLayout) return this.layout
    this.baseLayout = base
    return this.artwork.apply(base)
  }

  protected followLayout(): void {
    if (this.artwork.follow(this.session, this.ctx.host.getState().skinId)) this.baseLayout = null
    this.followBindings()
    const layout = this.readLayout()
    const bindingsRevision = this.get().bindingsRevision
    if (layout === this.layout && bindingsRevision === this.worldBindingsRevision) return
    this.leaveInteraction()
    const previous = this.navigation?.tile
    const { world, invalid } = this.buildWorld(layout, this.presetBindings)
    this.world = world
    this.invalidBindings = invalid
    this.layout = layout
    this.worldBindingsRevision = bindingsRevision
    this.action = undefined
    const spawn =
      previous && world.isWalkable(previous.x, previous.y)
        ? previous
        : spawnFor(this.session?.me.uid ?? '', world)
    this.navigation = this.session
      ? new LobbyNavigation(world, spawn, (object) => this.interact(object))
      : null
    this.store.setState((state) => ({
      layoutRevision: state.layoutRevision + 1,
      routeTarget: null,
      interaction: null,
      motion: this.navigation?.state ?? null,
    }))
  }

  protected buildWorld(
    layout: LobbyLayout,
    bindings: ReadonlyMap<string, ObjectPresetBinding>,
  ): { world: World; invalid: Set<string> } {
    let objects = [...(layout.objects ?? [])]
    let world = new World(layout)
    const invalid = new Set<string>()
    for (const [index, object] of objects.entries()) {
      if (!object.id) continue
      const binding = bindings.get(object.id)
      if (
        !binding?.geometry ||
        !bindingMatchesObject(binding, object, this.ctx.host.getState().skinId)
      )
        continue
      const solid = collisionBlocksTile(binding.geometry.collisionArea)
      if (solid === Boolean(object.solid)) continue
      const candidate = [...objects]
      candidate[index] = { ...object, solid }
      try {
        const next = new World({ ...layout, objects: candidate })
        objects = candidate
        world = next
      } catch {
        invalid.add(object.id)
      }
    }
    return { world, invalid }
  }

  dispose(): void {
    this.leaveInteraction()
    this.stops.forEach((stop) => stop())
    this.stopPresence()
    this.artwork.dispose()
    this.stopBindings()
    this.stopInteractions()
    this.renderer = null
  }

  private sameSession(session: SessionPort | null): boolean {
    return (
      session === this.session ||
      (session !== null &&
        session.me.uid === this.session?.me.uid &&
        session.presence === this.session?.presence)
    )
  }

  protected follow(session: SessionPort | null): void {
    if (this.sameSession(session)) {
      this.session = session
      return
    }
    this.leaveInteraction()
    this.stopPresence()
    this.stopPresence = () => {}
    this.session = session
    this.artwork.reset()
    this.bindingSkinId = null
    this.followLayout()
    this.entities.clear()
    this.combat.reset()
    this.combat.forgetView()
    this.action = undefined
    this.wetUntil = 0
    this.navigation = session
      ? new LobbyNavigation(this.world, spawnFor(session.me.uid, this.world), (object) =>
          this.interact(object),
        )
      : null
    this.store.setState({ ...initialSnapshot(), layoutRevision: this.get().layoutRevision }, true)
    if (session)
      this.stopPresence = this.entities.follow(session, (shot) => {
        if (!this.paused) this.renderer?.projectile(shot)
      })
  }

  protected followBindings(): void {
    const skinId = this.ctx.host.getState().skinId
    if (skinId === this.bindingSkinId) return
    this.stopBindings()
    this.stopInteractions()
    this.presetBindings.clear()
    this.interactions = {}
    this.bindingSkinId = skinId
    const session = this.session
    if (!session) return
    this.stopBindings = session.data.watchQuery(
      {
        collection: 'objectPresetBindings',
        where: [{ field: 'skinId', op: '==', value: skinId }],
        limit: 64,
      },
      (documents) => {
        if (!this.sameSession(session) || this.bindingSkinId !== skinId) return
        if (
          documents.length === this.presetBindings.size &&
          documents.every(
            ({ data }) =>
              JSON.stringify(this.presetBindings.get(data.objectId)) === JSON.stringify(data),
          )
        )
          return
        this.presetBindings.clear()
        for (const { data } of documents) this.presetBindings.set(data.objectId, data)
        const active = this.activeInteraction
        if (
          active &&
          JSON.stringify(this.presetBindings.get(active.binding.objectId)) !==
            JSON.stringify(active.binding)
        )
          this.leaveInteraction()
        this.store.setState((state) => ({ bindingsRevision: state.bindingsRevision + 1 }))
        this.followLayout()
      },
      () => this.ctx.host.toast('Object interactions could not be loaded.', { tone: 'error' }),
    )
    this.stopInteractions = session.presence.watchInteractions(skinId, (sessions) => {
      if (!this.sameSession(session) || this.bindingSkinId !== skinId) return
      this.interactions = sessions
      const active = this.activeInteraction
      if (!active) return
      const occupant = sessions[`${active.binding.objectId}/${active.anchor.anchorId}`]
      if (occupant && occupant.sessionId !== active.lease.sessionId) this.leaveInteraction()
    })
  }
}

export { LobbyService }
