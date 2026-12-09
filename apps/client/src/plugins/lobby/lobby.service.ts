import { createStore } from 'zustand/vanilla'
import { LobbyEntities } from './lobby-entities.service.ts'
import type { MoveDirection } from '@/engine/movement.helper.ts'
import type {
  FxPlayOptions,
  LobbyEntity,
  MapObject,
  MotionState,
  TilePoint,
  ProjectileLaunch,
} from '@/engine/types.ts'
import { World } from '@/engine/world.ts'
import type {
  Dispose,
  GridPosition,
  KernelContext,
  ProjectileKind,
  SessionPort,
  StoredDoc,
} from '@/kernel/sdk.ts'
import type { SceneObjectDoc } from '@/shared/data/scene-object.dto.ts'
import type { EffectSpec } from '@/shared/lobby/fx/fx.types.ts'
import type { SkillSpec } from '@/shared/lobby/skill/skill.types.ts'
import type { LobbyLayout } from '@/shared/lobby/layout.dto.ts'
import { LOBBY_CONFIG } from './constants.ts'
import {
  aimedAngle,
  facingAngle,
  initialSnapshot,
  nearbyPortal,
  positionSampleFor,
  selectBaseLayout,
  spawnFor,
} from './lobby.helper.ts'
import {
  applyProjectileHit,
  enterLobbyPortal,
  runObjectInteraction,
  toastSkillResult,
} from './lobby-interaction.helper.ts'
import { officeMap } from './office.map.ts'
import { LobbyNavigation } from './navigation.service.ts'
import type {
  ArenaControls,
  LobbyRenderer,
  LobbySnapshot,
  LobbyState,
  SkillArena,
  SkillCastView,
  SkillPlayOptions,
  SkillViewer,
} from './types.ts'
import { SceneArtwork } from './scene-artwork.service.ts'
import { inArena, validArenaHp } from '@/shared/lobby/arena/arena.helper.ts'
import { skillToEffect } from '@/shared/lobby/skill/skill-spec.dto.ts'
import { ArenaCombat } from '@/plugins/lobby/arena/arena-combat.service.ts'
import { skillAim } from '@/plugins/lobby/skill/skill-view.helper.ts'
import {
  bindingGeometry,
  bindingMatchesObject,
  collisionBlocksTile,
  registeredPreset,
} from '@/shared/lobby/object-presets.catalog.ts'
import type {
  InteractionSession,
  ObjectPreset,
  ObjectPresetBinding,
} from '@/shared/lobby/object-interaction.dto.ts'
import { findPath } from '@/engine/pathfinding.helper.ts'

interface ActiveObjectInteraction {
  skinId: string
  binding: ObjectPresetBinding
  preset: ObjectPreset
  anchor: ObjectPreset['anchors'][number]
  lease: InteractionSession
  busy: boolean
  pose: GridPosition
}

const DEFAULT_LAYOUT = officeMap()

class LobbyService implements LobbyState, ArenaControls, SkillViewer, SkillArena {
  world: World
  private layout: LobbyLayout
  private readonly store = createStore<LobbySnapshot>()(initialSnapshot)
  private readonly stops: Dispose[]
  private session: SessionPort | null = null
  private navigation: LobbyNavigation | null = null
  private readonly entities: LobbyEntities
  private actionUntil = 0
  private readonly artwork: SceneArtwork
  private baseLayout: LobbyLayout | null = null
  private stopPresence: Dispose = () => {}
  private renderer: LobbyRenderer | null = null
  private readonly combat = new ArenaCombat()
  private reducedFx: () => boolean = () => false
  private locateUntil = 0
  private action: LobbyEntity['action']
  private readonly presetBindings = new Map<string, ObjectPresetBinding>()
  private stopBindings: Dispose = () => {}
  private stopInteractions: Dispose = () => {}
  private bindingSkinId: string | null = null
  private interactions: Readonly<Record<string, InteractionSession>> = {}
  private activeInteraction: ActiveObjectInteraction | null = null
  private pendingInteraction = false
  private phaseTimer: ReturnType<typeof setTimeout> | null = null
  private renewTimer: ReturnType<typeof setInterval> | null = null
  private interactionGeneration = 0
  private worldBindingsRevision = 0
  private invalidBindings = new Set<string>()

  private skills: { castMine(angleDeg: number): 'cast' | 'none' | 'cooldown' | 'closed' } | null =
    null

  constructor(private readonly ctx: KernelContext) {
    this.entities = new LobbyEntities(ctx)
    this.artwork = new SceneArtwork(ctx, () => {
      this.baseLayout = null
      this.followLayout()
    })
    this.layout = this.readLayout()
    this.world = new World(this.layout)
    this.stops = [
      ctx.session.subscribe((session) => this.follow(session)),
      ctx.host.subscribe(() => {
        this.followLayout()
        if (this.inputBlocked) {
          if (
            this.pendingInteraction ||
            (this.activeInteraction &&
              this.activeInteraction.lease.phaseId ===
                this.activeInteraction.preset.phases[0].phaseId)
          )
            this.leaveInteraction()
          else this.navigation?.cancel()
        }
        if (this.paused) this.leaveInteraction()
        if (this.paused && this.navigation?.state.mount) {
          this.navigation.setMount(undefined)
          this.store.setState({ motion: this.navigation.state })
        }
      }),
      ctx.events.on('chat:said', ({ uid, text, at }) => {
        if (this.session && this.session.presence.now() - at < LOBBY_CONFIG.bubbleMs) {
          this.entities.bubbles.set(uid, { text, until: at + LOBBY_CONFIG.bubbleMs })
        }
      }),
    ]
    const visibility = () => {
      if (document.visibilityState !== 'visible') this.leaveInteraction()
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', visibility)
      this.stops.push(() => document.removeEventListener('visibilitychange', visibility))
    }
    this.follow(ctx.session.get())
  }

  readonly get = (): LobbySnapshot => this.store.getState()
  readonly subscribe = (listener: (state: LobbySnapshot) => void): Dispose =>
    this.store.subscribe(listener)
  get paused(): boolean {
    return this.ctx.host.getState().activeGame !== null
  }
  get inputBlocked(): boolean {
    const { activeGame, sidebar, modal } = this.ctx.host.getState()
    return Boolean(activeGame || sidebar || modal)
  }
  get objects(): readonly StoredDoc<SceneObjectDoc>[] {
    return this.artwork.objects
  }
  private get knockedOut(): boolean {
    const { active, hp } = this.get().arena
    return active && hp === 0
  }

  attach(renderer: LobbyRenderer): Dispose {
    this.renderer = renderer
    this.combat.forgetView()
    return () => {
      if (this.renderer === renderer) this.renderer = null
    }
  }
  selectProjectile = (projectile: ProjectileKind | null): void => {
    if (this.inputBlocked && projectile !== null) return
    this.navigation?.cancel()
    this.store.setState({ projectile, routeTarget: null, interaction: null })
  }
  toggleMount = (): void => {
    const navigation = this.navigation
    if (!navigation || this.inputBlocked || this.get().frozen) return
    const { px, py, mount } = navigation.state
    if (inArena({ x: px, y: py })) return
    navigation.setMount(mount ? undefined : 'horse')
    this.action = undefined
    this.store.setState({ motion: navigation.state, interaction: null, projectile: null })
  }
  locate = (uid: string): void => {
    this.locateUntil = (this.session?.presence.now() ?? 0) + LOBBY_CONFIG.locateMs
    this.store.setState({ locateUid: uid })
  }
  setMaxHp = (maxHp: number): void => {
    if (this.get().arena.active || !validArenaHp(maxHp)) return
    this.store.setState({ arena: { active: false, hp: maxHp, maxHp, respawnAt: 0 } })
  }

  update(deltaMs: number, direction: MoveDirection | null): void {
    const { session, navigation } = this
    if (!session || !navigation || this.paused) return
    const now = session.presence.now()
    if (now >= this.actionUntil) this.action = undefined
    const frozen = this.combat.isFrozen(now)
    const motion = this.frameMotion(deltaMs * this.combat.speed(now), direction, frozen)
    const previous = this.get().arena
    const active = inArena({ x: motion.px, y: motion.py })
    if (active && motion.mount) {
      navigation.setMount(undefined)
      delete motion.mount
    }
    const arena = this.combat.step(previous, active, now)
    if (active !== previous.active) {
      if (!active) this.combat.reset()
      this.store.setState({ projectile: active ? 'fire' : null })
    }
    const view = this.combat.view(now)
    session.presence.publishPosition(positionSampleFor(motion, arena, this.action, now))
    if (view.badges) this.renderer?.badges(session.me.uid, view.badges)
    this.store.setState({
      motion,
      arena,
      frozen,
      ...(view.effects ? { effects: view.effects } : {}),
      portal: nearbyPortal(this.world, navigation.tile)?.id ?? null,
      routeTarget: navigation.target,
      entities: this.entities.current(
        motion,
        deltaMs,
        now,
        session.me,
        this.action,
        active ? arena : undefined,
      ),
      locateUid: now < this.locateUntil ? this.get().locateUid : null,
    })
  }

  private entity(uid: string | undefined): LobbyEntity | undefined {
    return this.get().entities.find((entity) => entity.id === uid)
  }

  private frameMotion(
    deltaMs: number,
    direction: MoveDirection | null,
    frozen: boolean,
  ): MotionState {
    const navigation = this.navigation!
    const blocked = frozen || this.inputBlocked
    if (!blocked && direction) {
      if (this.activeInteraction || this.pendingInteraction) this.leaveInteraction()
      this.action = undefined
      this.store.setState({ interaction: null, interfaceId: null })
    }
    const motion: MotionState = blocked
      ? { ...navigation.state, moving: false, frame: 0 }
      : navigation.update(deltaMs, direction)
    const active = this.activeInteraction
    if (
      active &&
      active.lease.phaseId !== active.preset.phases[0].phaseId &&
      (blocked || !direction)
    )
      return {
        ...motion,
        px: active.pose.x,
        py: active.pose.y,
        facing: active.anchor.facing,
        moving: false,
        frame: 0,
      }
    return motion
  }

  useReducedFx = (reduced: () => boolean) => {
    this.reducedFx = reduced
  }
  useSkills = (
    skills: { castMine(angleDeg: number): 'cast' | 'none' | 'cooldown' | 'closed' } | null,
  ) => {
    this.skills = skills
  }
  isSilenced = (): boolean => this.combat.isSilenced(this.session?.presence.now() ?? 0)
  applySelfStatus = (spec: SkillSpec): void => {
    if (this.session && this.get().arena.active)
      this.combat.applySelf(spec, this.session.presence.now())
  }

  skillTick(attackerUid: string, spec: SkillSpec, cast: SkillCastView, withStatus: boolean) {
    const { session, navigation } = this
    if (!session || !navigation || this.paused) return false
    const outcome = this.combat.resolveSkillHit({
      attackerUid,
      selfUid: session.me.uid,
      attackerArena: this.entity(attackerUid)?.arena,
      arena: this.get().arena,
      spec,
      cast,
      here: { x: navigation.state.px, y: navigation.state.py },
      withStatus,
      now: session.presence.now(),
      isWalkable: (x, y) => this.world.isWalkable(x, y),
    })
    if (!outcome) return false
    if (outcome.label) this.renderer?.damage(session.me.uid, outcome.label, this.reducedFx())
    this.store.setState((state) => ({ arena: outcome.arena, hitCount: state.hitCount + 1 }))
    if (outcome.knockback)
      navigation.knockback(outcome.knockback.direction, outcome.knockback.magnitude)
    if (outcome.reaction) this.renderer?.reaction(session.me.uid, outcome.reaction)
    return true
  }

  castSkill(): void {
    const motion = this.navigation?.state
    if (!motion || !this.skills || this.inputBlocked || this.paused || this.knockedOut) return
    if (this.isSilenced()) return void this.ctx.host.toast('You are silenced for a moment.')
    if (this.session && this.combat.isFrozen(this.session.presence.now())) return
    toastSkillResult(this.ctx, this.skills.castMine(facingAngle(motion.facing)))
  }

  throwProjectile(target?: TilePoint): void {
    const { session, navigation } = this
    const kind = this.get().projectile
    if (!session || !navigation || !kind || this.inputBlocked || this.knockedOut) return
    if (this.combat.isFrozen(session.presence.now())) return
    const origin = { x: navigation.state.px, y: navigation.state.py }
    const angle = target ? aimedAngle(origin, target) : facingAngle(navigation.state.facing)
    if (session.presence.throwProjectile({ k: kind, ...origin, a: angle }))
      this.renderer?.projectile({ ownerId: session.me.uid, kind, ...origin, angleDeg: angle })
  }

  selfPosition = (): TilePoint | null =>
    this.navigation ? { x: this.navigation.state.px, y: this.navigation.state.py } : null
  playEffect = (spec: EffectSpec, options?: FxPlayOptions): boolean => {
    const at = this.selfPosition()
    return at ? this.playEffectAt(spec, at, options) : false
  }
  playEffectAt = (spec: EffectSpec, at: TilePoint, options?: FxPlayOptions): boolean =>
    this.renderer && !this.paused ? this.renderer.effect(spec, at, options) : false
  playSkill = (spec: SkillSpec, cast: SkillCastView, options: SkillPlayOptions): boolean =>
    this.playEffectAt(skillToEffect(spec), cast, {
      ...options,
      aim: skillAim(spec, cast, (x, y) => this.world.isWalkable(x, y)),
    })
  previewSkill = (spec: SkillSpec, options: SkillPlayOptions): boolean => {
    const motion = this.navigation?.state
    if (!motion) return false
    return this.playSkill(
      spec,
      { x: motion.px, y: motion.py, a: facingAngle(motion.facing) },
      options,
    )
  }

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

  private interact(object: MapObject): void {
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

  private boundInteraction(object: MapObject): {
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

  private hitsBinding(binding: ObjectPresetBinding, object: MapObject, point: TilePoint): boolean {
    const area = bindingGeometry(binding)?.hitArea
    if (!area) return false
    const x = point.x - object.x + 0.5
    const y = point.y - object.y + 0.5
    return x >= area.x && x <= area.x + area.w && y >= area.y && y <= area.y + area.h
  }

  private async startRegistered(
    bound: NonNullable<ReturnType<LobbyService['boundInteraction']>>,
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
      this.session !== session ||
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

  private async advancePhase(active: ActiveObjectInteraction): Promise<void> {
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

  private showPhase(active: ActiveObjectInteraction): void {
    if (this.activeInteraction !== active) return
    const phase = active.preset.phases.find((item) => item.phaseId === active.lease.phaseId)
    if (!phase) return this.leaveInteraction()
    this.action = 'actionId' in phase ? phase.actionId : undefined
    this.actionUntil = Infinity
    this.navigation?.face(active.anchor.facing)
    this.store.setState({
      interaction:
        phase.kind === 'timed'
          ? 'Sitting down…'
          : phase.phaseId === 'typing'
            ? 'Using computer'
            : 'Seated',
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

  private async renewInteraction(active: ActiveObjectInteraction): Promise<void> {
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
      updateHit: ({ arena, kind: hitKind }) =>
        this.store.setState((state) => ({
          ...(arena ? { arena } : {}),
          lastHit: hitKind,
          hitCount: state.hitCount + 1,
          frozen: hitKind === 'snow' || state.frozen,
        })),
    })
  }

  enterPortal(): void {
    if (!this.inputBlocked) enterLobbyPortal(this.ctx, this.get().portal)
  }

  private readLayout(): LobbyLayout {
    const base = selectBaseLayout(this.ctx.host.getState(), DEFAULT_LAYOUT)
    if (base === this.baseLayout) return this.layout
    this.baseLayout = base
    return this.artwork.apply(base)
  }

  private followLayout(): void {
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

  private buildWorld(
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

  private follow(session: SessionPort | null): void {
    const same =
      session === this.session ||
      (session?.me.uid === this.session?.me.uid && session?.presence === this.session?.presence)
    if (same) {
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

  private followBindings(): void {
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
        if (this.session !== session || this.bindingSkinId !== skinId) return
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
      if (this.session !== session || this.bindingSkinId !== skinId) return
      this.interactions = sessions
      const active = this.activeInteraction
      if (!active) return
      const occupant = sessions[`${active.binding.objectId}/${active.anchor.anchorId}`]
      if (occupant && occupant.sessionId !== active.lease.sessionId) this.leaveInteraction()
    })
  }
}

export { LobbyService }
