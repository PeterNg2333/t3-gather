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
        if (this.inputBlocked) this.navigation?.cancel()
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
    if (frozen || this.inputBlocked) return { ...navigation.state, moving: false, frame: 0 }
    if (direction) {
      this.action = undefined
      this.store.setState({ interaction: null })
    }
    return navigation.update(deltaMs, direction)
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
    const tile = { x: Math.round(point.x), y: Math.round(point.y) }
    const object = this.world.objectAt(tile.x, tile.y)
    this.navigation.walkTo(tile, object?.interaction ? object : null)
    this.action = undefined
    this.store.setState({ routeTarget: this.navigation.target, interaction: null })
  }

  private interact(object: MapObject): void {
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
    const layout = this.readLayout()
    if (layout === this.layout) return
    const previous = this.navigation?.tile
    const world = new World(layout)
    this.world = world
    this.layout = layout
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

  dispose(): void {
    this.stops.forEach((stop) => stop())
    this.stopPresence()
    this.artwork.dispose()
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
    this.stopPresence()
    this.stopPresence = () => {}
    this.session = session
    this.artwork.reset()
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
}

export { LobbyService }
