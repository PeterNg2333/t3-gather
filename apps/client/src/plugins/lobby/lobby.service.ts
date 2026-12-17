import type { MoveDirection } from '@/engine/movement.helper.ts'
import type { MapObject, ProjectileLaunch, TilePoint } from '@/engine/types.ts'
import type { InterestChange } from '@/engine/interest.helper.ts'
import { World } from '@/engine/world.ts'
import type {
  Dispose,
  GridPosition,
  KernelContext,
  ProjectileKind,
  SessionPort,
} from '@/kernel/sdk.ts'
import { KUDOS_BADGES } from '@/shared/data/office.dto.ts'
import type { LobbyLayout } from '@/shared/lobby/layout.dto.ts'
import { LOBBY_CONFIG } from './constants.ts'
import {
  NEARSHORE_ICE_LAYOUT,
  initialSnapshot,
  nearbyPortal,
  selectBaseLayout,
  spawnFor,
} from './lobby.helper.ts'
import { applyProjectileHit, enterLobbyPortal } from './lobby-interaction.helper.ts'
import { syncLobbyOfficeVisuals, type OfficeVisualState } from './lobby-office.helper.ts'
import { LobbyNavigation } from './navigation.service.ts'
import type { ArenaControls, LobbyRenderer, LobbyState, SkillArena, SkillViewer } from './types.ts'
import { bindingMatchesObject, collisionBlocksTile } from '@/shared/lobby/object-presets.catalog.ts'
import type { ObjectPresetBinding } from '@/shared/lobby/object-interaction.dto.ts'

import { LobbyRegisteredInteractionService } from './lobby-registered-interaction.service.ts'
import { DEFAULT_LAYOUT } from './lobby-core.service.ts'

const SHIP_IT_BELL_TILE: TilePoint = { x: 26, y: 14 }

class LobbyService
  extends LobbyRegisteredInteractionService
  implements LobbyState, ArenaControls, SkillViewer, SkillArena
{
  private readonly office: OfficeVisualState = {
    stopOffice: () => {},
    snapshot: null,
    activePollId: null,
    lastFootVoteEmitKey: null,
    lastFootVoteZoneKey: null,
    lastFootVoteTally: { countA: 0, countB: 0 },
    lastVoterSides: new Map(),
    lastPortalBadge: null,
  }

  constructor(ctx: KernelContext) {
    super(ctx)
    this.stops.push(
      ctx.events.on('office:bell-rung', ({ ringerUid, message }) => {
        if (!this.paused) this.renderer?.confetti?.(SHIP_IT_BELL_TILE)
        const now = this.session?.presence.now() ?? Date.now()
        const trimmed = message.trim()
        this.entities.bubbles.set(ringerUid, {
          text: trimmed ? `🔔 ${trimmed}` : 'Shipped! 🔔',
          until: now + LOBBY_CONFIG.bubbleMs,
        })
      }),
      ctx.events.on('office:kudos-received', ({ toUid, badge }) => {
        if (this.paused) return
        const badgeEmoji = KUDOS_BADGES.find((item) => item.id === badge)?.emoji ?? badge
        this.renderer?.floatingBadge?.(toUid, badgeEmoji, '#fbbf24')
      }),
    )
    this.followOffice(this.session)
  }

  override attach(renderer: LobbyRenderer): Dispose {
    const detach = super.attach(renderer)
    this.office.lastFootVoteZoneKey = null
    if (this.office.lastPortalBadge) {
      renderer.setPortalBadges?.({ 'tomato-kingdom': this.office.lastPortalBadge })
    }
    return detach
  }

  override update(deltaMs: number, direction: MoveDirection | null): void {
    const { session, navigation } = this
    if (!session || !navigation || this.paused) return
    const officeSnapshot = this.office.snapshot ?? session.office?.snapshot.get() ?? null
    this.entities.setOfficeSnapshot(officeSnapshot)
    super.update(deltaMs, direction)
    const now = session.presence.now()
    const portal = nearbyPortal(this.world, navigation.tile)
    const current = this.get()
    const switched = syncLobbyOfficeVisuals({
      office: this.office,
      entities: current.entities,
      bubbles: this.entities.bubbles,
      snapshot: officeSnapshot,
      ctx: this.ctx,
      renderer: this.renderer,
      now,
    })
    const nextPortalLabel = portal?.label ?? null
    if (switched.size > 0 || current.portalLabel !== nextPortalLabel) {
      this.store.setState({
        portalLabel: nextPortalLabel,
        ...(switched.size > 0
          ? {
              entities: current.entities.map((entity) =>
                switched.has(entity.id) ? { ...entity, bubble: 'Switched sides! 🏃' } : entity,
              ),
            }
          : {}),
      })
    }
  }

  protected override interact(object: MapObject): void {
    const bound = this.boundInteraction(object)
    super.interact(object)
    if (bound || !this.session || !object.interaction) return
    if (object.id === 'ship-it-bell') {
      this.ctx.events.emit('office:open-bell', { fromMap: true })
    } else if (object.id === 'plaza-notice-board' || object.id === 'kudos-wall') {
      this.ctx.events.emit('office:open-kudos', {})
    }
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
    this.office.stopOffice()
    this.office.lastVoterSides.clear()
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

  private followOffice(session: SessionPort | null): void {
    this.office.stopOffice()
    this.office.stopOffice = () => {}
    this.office.snapshot = null
    this.entities.setOfficeSnapshot(null)
    if (!session?.office) return
    this.office.snapshot = session.office.snapshot.get()
    this.entities.setOfficeSnapshot(this.office.snapshot)
    this.office.stopOffice = session.office.snapshot.subscribe((snapshot) => {
      if (!this.sameSession(session)) return
      this.office.snapshot = snapshot
      this.entities.setOfficeSnapshot(snapshot)
    })
  }

  private resetOfficeTracking(): void {
    this.office.activePollId = null
    this.office.lastFootVoteEmitKey = null
    this.office.lastFootVoteTally = { countA: 0, countB: 0 }
    this.office.lastVoterSides.clear()
    if (this.office.lastFootVoteZoneKey !== null) {
      this.office.lastFootVoteZoneKey = null
      this.renderer?.setFootVoteZones?.(null)
    }
    if (this.office.lastPortalBadge !== null) {
      this.office.lastPortalBadge = null
      this.renderer?.setPortalBadges?.({})
    }
  }

  protected follow(session: SessionPort | null): void {
    if (this.sameSession(session)) {
      const officeChanged = session?.office !== this.session?.office
      this.session = session
      if (this.office && officeChanged) this.followOffice(session)
      return
    }
    this.leaveInteraction()
    this.stopPresence()
    this.stopPresence = () => {}
    if (this.office) this.resetOfficeTracking()
    this.session = session
    if (this.office) this.followOffice(session)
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
