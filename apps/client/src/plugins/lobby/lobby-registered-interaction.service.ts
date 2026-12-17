import type { MapObject, TilePoint } from '@/engine/types.ts'
import type { GridPosition } from '@/kernel/sdk.ts'
import { runObjectInteraction } from './lobby-interaction.helper.ts'
import {
  bindingGeometry,
  bindingMatchesObject,
  registeredPreset,
} from '@/shared/lobby/object-presets.catalog.ts'
import type { ObjectPreset, ObjectPresetBinding } from '@/shared/lobby/object-interaction.dto.ts'
import { findPath } from '@/engine/pathfinding.helper.ts'

import { LobbyCoreService, type ActiveObjectInteraction } from './lobby-core.service.ts'

abstract class LobbyRegisteredInteractionService extends LobbyCoreService {
  click(point: TilePoint): void {
    if (!this.navigation || this.inputBlocked || this.get().frozen) return
    if (this.get().projectile) return this.throwProjectile(point)
    this.leaveInteraction()
    this.navigation.cancel()
    this.store.setState({ routeTarget: null })
    const tile = { x: Math.round(point.x), y: Math.round(point.y) }
    const object = this.world.objectAt(tile.x, tile.y)
    const bound = object ? this.boundInteraction(object) : null
    if (bound && object && !this.hitsBinding(bound.binding, object, point)) {
      this.store.setState({ interaction: 'Outside the interaction area.' })
      return
    }
    if (bound && !findPath(this.world, this.navigation.tile, bound.approach)) {
      this.store.setState({ interaction: 'Cannot reach this interaction point.' })
      return
    }
    if (bound && object) {
      const generation = this.interactionGeneration + 1
      void this.startRegistered(bound, object, tile).catch(() => {
        if (generation !== this.interactionGeneration) return
        this.leaveInteraction()
        this.store.setState({ interaction: 'Interaction could not start.' })
      })
      return
    }
    this.navigation.walkTo(tile, object?.interaction || bound ? object : null, bound?.approach)
    this.action = undefined
    this.store.setState({
      routeTarget: this.navigation.target,
      interaction: null,
      interfaceId: null,
    })
  }

  protected interact(object: MapObject): void {
    const bound = this.boundInteraction(object)
    if (bound) {
      if (
        this.navigation?.tile.x !== bound.approach.x ||
        this.navigation.tile.y !== bound.approach.y ||
        this.world.objects.find((item) => item.id === object.id) !== object
      ) {
        this.store.setState({ interaction: 'Interaction point changed. Try again.' })
        return
      }
      const active = this.activeInteraction
      if (!active || active.binding.objectId !== bound.binding.objectId) {
        this.store.setState({ interaction: 'Interaction point changed. Try again.' })
        return
      }
      void this.advancePhase(active)
      return
    }
    const session = this.session
    if (!session) return
    runObjectInteraction(object, {
      ctx: this.ctx,
      session,
      entities: this.entities,
      navigation: this.navigation,
      renderer: this.renderer,
      setLabel: (interaction) => this.store.setState({ interaction }),
      setPose: (action, until) => {
        this.action = action
        this.actionUntil = until
      },
    })
  }

  protected boundInteraction(object: MapObject): {
    binding: ObjectPresetBinding
    preset: ObjectPreset
    anchor: ObjectPreset['anchors'][number]
    approach: GridPosition
  } | null {
    const skinId = this.ctx.host.getState().skinId
    const binding = object.id ? this.presetBindings.get(object.id) : null
    if (
      !binding ||
      this.invalidBindings.has(binding.objectId) ||
      !bindingMatchesObject(binding, object, skinId)
    )
      return null
    const preset = registeredPreset(binding)
    const templateAnchor = preset?.anchors[0]
    const geometry = bindingGeometry(binding)
    if (!preset || !templateAnchor || !geometry) return null
    const anchor = {
      ...templateAnchor,
      approachTile: geometry.approachTile,
      posePoint: geometry.posePoint,
      facing: geometry.facing,
    }
    const approach = {
      x: object.x + anchor.approachTile.x,
      y: object.y + anchor.approachTile.y,
    }
    return this.world.isWalkable(approach.x, approach.y)
      ? { binding, preset, anchor, approach }
      : null
  }

  getPresetBinding(objectId: string): ObjectPresetBinding | null {
    return this.presetBindings.get(objectId) ?? null
  }

  validateBindingDraft(binding: ObjectPresetBinding): string[] {
    const object = this.readLayout().objects?.find((item) => item.id === binding.objectId)
    if (!object || !bindingMatchesObject(binding, object, binding.skinId))
      return ['This preset does not fit the selected object.']
    const bindings = new Map(this.presetBindings)
    bindings.set(binding.objectId, binding)
    const { world, invalid } = this.buildWorld(this.readLayout(), bindings)
    if (invalid.has(binding.objectId))
      return ['Collision blocks a spawn point, portal, or required path.']
    const geometry = bindingGeometry(binding)
    if (!geometry) return ['This preset is unavailable.']
    const approach = {
      x: object.x + geometry.approachTile.x,
      y: object.y + geometry.approachTile.y,
    }
    if (!world.isWalkable(approach.x, approach.y))
      return ['Approach tile is blocked or outside the scene.']
    if (!findPath(world, world.spawn, approach))
      return ['No path reaches the approach tile from the scene spawn.']
    return []
  }

  protected hitsBinding(
    binding: ObjectPresetBinding,
    object: MapObject,
    point: TilePoint,
  ): boolean {
    const area = bindingGeometry(binding)?.hitArea
    if (!area) return false
    const x = point.x - object.x + 0.5
    const y = point.y - object.y + 0.5
    return x >= area.x && x <= area.x + area.w && y >= area.y && y <= area.y + area.h
  }

  protected async startRegistered(
    bound: NonNullable<ReturnType<LobbyRegisteredInteractionService['boundInteraction']>>,
    object: MapObject,
    tile: GridPosition,
  ): Promise<void> {
    const session = this.session
    if (!session) return
    const skinId = bound.binding.skinId
    const generation = ++this.interactionGeneration
    this.pendingInteraction = true
    const key = `${bound.binding.objectId}/${bound.anchor.anchorId}`
    if (this.interactions[key]?.leaseExpiresAt > session.presence.now()) {
      this.pendingInteraction = false
      this.store.setState({ interaction: 'Already in use.' })
      return
    }
    const lease = await session.presence.claimInteraction(
      bound.binding,
      bound.anchor.anchorId,
      bound.preset.phases[0].phaseId,
    )
    if (!lease) {
      if (generation === this.interactionGeneration) {
        this.pendingInteraction = false
        this.store.setState({ interaction: 'Already in use.' })
      }
      return
    }
    if (
      generation !== this.interactionGeneration ||
      this.session?.presence !== session.presence ||
      this.session?.me.uid !== session.me.uid ||
      this.ctx.host.getState().skinId !== skinId
    ) {
      await session.presence.releaseInteraction(skinId, lease)
      return
    }
    if (
      this.world.objects.find((item) => item.id === object.id) !== object ||
      JSON.stringify(this.presetBindings.get(bound.binding.objectId)) !==
        JSON.stringify(bound.binding) ||
      !findPath(this.world, this.navigation?.tile ?? bound.approach, bound.approach)
    ) {
      this.pendingInteraction = false
      await session.presence.releaseInteraction(skinId, lease)
      this.store.setState({ interaction: 'Interaction point changed. Try again.' })
      return
    }
    this.pendingInteraction = false
    const active: ActiveObjectInteraction = {
      ...bound,
      skinId,
      lease,
      busy: false,
      pose: {
        x: object.x + bound.anchor.posePoint.x - 0.5,
        y: object.y + bound.anchor.posePoint.y - 0.5,
      },
    }
    this.activeInteraction = active
    this.renewTimer = setInterval(() => void this.renewInteraction(active), 4_000)
    this.store.setState({ interaction: 'Approaching…' })
    this.navigation?.walkTo(tile, object, bound.approach)
    this.store.setState({ routeTarget: this.navigation?.target ?? null })
  }

  protected async advancePhase(active: ActiveObjectInteraction): Promise<void> {
    if (this.activeInteraction !== active) return
    if (active.busy) {
      this.phaseTimer = setTimeout(() => void this.advancePhase(active), 50)
      return
    }
    const index = active.preset.phases.findIndex((phase) => phase.phaseId === active.lease.phaseId)
    const next = active.preset.phases[index + 1]
    if (!next || next.kind === 'exit') return
    active.busy = true
    const previous = active.lease
    try {
      const updated = await this.session?.presence.advanceInteraction(
        active.skinId,
        previous,
        next.phaseId,
        true,
      )
      if (this.activeInteraction !== active || active.lease !== previous) return
      if (!updated) return this.leaveInteraction()
      active.lease = updated
      this.showPhase(active)
    } catch {
      if (this.activeInteraction === active) this.leaveInteraction()
    } finally {
      active.busy = false
    }
  }

  protected showPhase(active: ActiveObjectInteraction): void {
    if (this.activeInteraction !== active) return
    const phase = active.preset.phases.find((item) => item.phaseId === active.lease.phaseId)
    if (!phase) return this.leaveInteraction()
    this.action = 'actionId' in phase ? phase.actionId : undefined
    this.actionUntil = Infinity
    this.navigation?.face(active.anchor.facing)
    let interaction = 'Seated'
    if (phase.kind === 'timed') interaction = 'Sitting down…'
    else if (phase.phaseId === 'typing') interaction = 'Using computer'
    this.store.setState({
      interaction,
      interfaceId: phase.kind === 'held' ? (phase.interfaceId ?? null) : null,
    })
    if (this.phaseTimer) clearTimeout(this.phaseTimer)
    if (phase.kind === 'timed') {
      const remaining = Math.max(
        0,
        active.lease.phaseStartedAt + phase.durationMs - (this.session?.presence.now() ?? 0),
      )
      this.phaseTimer = setTimeout(() => void this.advancePhase(active), remaining + 100)
    }
  }

  protected async renewInteraction(active: ActiveObjectInteraction): Promise<void> {
    if (this.activeInteraction !== active || active.busy || !this.session) return
    active.busy = true
    const previous = active.lease
    try {
      const updated = await this.session.presence.advanceInteraction(
        active.skinId,
        previous,
        previous.phaseId,
        false,
      )
      if (this.activeInteraction !== active || active.lease !== previous) return
      if (!updated) this.leaveInteraction()
      else active.lease = updated
    } catch {
      if (this.activeInteraction === active) this.leaveInteraction()
    } finally {
      active.busy = false
    }
  }

  leaveInteraction(): void {
    this.interactionGeneration += 1
    if (this.phaseTimer) clearTimeout(this.phaseTimer)
    if (this.renewTimer) clearInterval(this.renewTimer)
    this.phaseTimer = null
    this.renewTimer = null
    const active = this.activeInteraction
    this.activeInteraction = null
    if (active || this.pendingInteraction) this.navigation?.cancel()
    this.pendingInteraction = false
    this.action = undefined
    this.store.setState({ interaction: null, interfaceId: null })
    const presence = this.session?.presence
    if (active && presence)
      void presence.releaseInteraction(active.skinId, active.lease).catch(() => undefined)
  }
}

export { LobbyRegisteredInteractionService }
