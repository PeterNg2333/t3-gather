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
} from '@/kernel/sdk.ts'
import { PROJECTILE_RULES } from '@/shared/constants.ts'
import type { EffectSpec } from '@/shared/lobby/fx/fx.types.ts'
import type { SkillSpec } from '@/shared/lobby/skill/skill.types.ts'
import { LobbyLayoutSchema, type LobbyLayout } from '@/shared/lobby/layout.dto.ts'
import { LOBBY_CONFIG } from './constants.ts'
import { aimedAngle, facingAngle, nearbyPortal, spawnFor, initialSnapshot } from './lobby.helper.ts'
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
import type { StoredDoc } from '@/kernel/sdk.ts'
import type { SceneObjectDoc } from '@/shared/data/scene-object.dto.ts'
import { SceneArtwork } from './scene-artwork.service.ts'
import { ARENA, canFight, inArena, validArenaHp } from '@/shared/lobby/arena/arena.helper.ts'
import { inSkillArea } from '@/engine/skill/skill-area.helper.ts'
import { damageLabel } from '@/shared/lobby/skill/combat-text.helper.ts'
import { skillToEffect } from '@/shared/lobby/skill/skill-spec.dto.ts'
import { ArenaCombat } from '@/plugins/lobby/arena/arena-combat.service.ts'
import { skillAim } from '@/plugins/lobby/skill/skill-view.helper.ts'

const DEFAULT_LAYOUT = officeMap()
const HITTING_KINDS: ReadonlySet<SkillSpec['skillKind']> = new Set(['attack', 'debuff'])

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
    this.showCombat(session.me.uid, now)
    this.publishPosition(session, motion, arena, now)
    this.store.setState({
      motion,
      arena,
      frozen,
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

  private showCombat(uid: string, now: number): void {
    const view = this.combat.view(now)
    if (view.effects) this.store.setState({ effects: view.effects })
    if (view.badges) this.renderer?.badges(uid, view.badges)
  }

  private publishPosition(
    session: SessionPort,
    motion: MotionState,
    arena: LobbySnapshot['arena'],
    now: number,
  ): void {
    session.presence.publishPosition({
      x: motion.px,
      y: motion.py,
      f: motion.facing,
      m: motion.moving,
      t: now,
      ...(motion.mount ? { mount: motion.mount } : {}),
      ...(!motion.moving && this.action ? { action: this.action } : {}),
      ...(arena.active ? { arena: { hp: arena.hp, maxHp: arena.maxHp } } : {}),
    })
  }

  private get knockedOut(): boolean {
    const { active, hp } = this.get().arena
    return active && hp === 0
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

  useReducedFx(reduced: () => boolean) {
    this.reducedFx = reduced
  }

  useSkills(
    skills: { castMine(angleDeg: number): 'cast' | 'none' | 'cooldown' | 'closed' } | null,
  ) {
    this.skills = skills
  }

  isSilenced(): boolean {
    return this.combat.isSilenced(this.session?.presence.now() ?? 0)
  }

  applySelfStatus(spec: SkillSpec): void {
    if (this.session && this.get().arena.active)
      this.combat.applySelf(spec, this.session.presence.now())
  }

  skillTick(attackerUid: string, spec: SkillSpec, cast: SkillCastView, withStatus: boolean) {
    const here = this.skillTarget(attackerUid, spec, cast)
    const { session, navigation } = this
    if (!here || !session || !navigation) return false
    const now = session.presence.now()
    const damage = this.combat.absorb(spec.damage, now)
    const label = damageLabel(spec, damage, spec.damage)
    if (label) this.renderer?.damage(session.me.uid, label, this.reducedFx())
    const arena = this.combat.hurt(this.get().arena, damage, now)
    this.store.setState((state) => ({ arena, hitCount: state.hitCount + 1 }))
    if (arena.hp > 0 && withStatus && spec.status.type === 'knockback')
      navigation.knockback({ x: here.x - cast.x, y: here.y - cast.y }, spec.status.magnitude)
    else if (arena.hp > 0 && withStatus) this.combat.afflict(spec, now)
    if (spec.element === 'fire' || spec.element === 'water' || spec.element === 'snow')
      this.renderer?.reaction(session.me.uid, spec.element)
    return true
  }

  private skillTarget(attackerUid: string, spec: SkillSpec, cast: SkillCastView): TilePoint | null {
    const { session, navigation } = this
    if (!session || !navigation || this.paused || attackerUid === session.me.uid) return null
    if (!HITTING_KINDS.has(spec.skillKind) || !this.get().arena.active || this.knockedOut)
      return null
    if (!inArena(cast) || !canFight(this.entity(attackerUid)?.arena)) return null
    const here = { x: navigation.state.px, y: navigation.state.py }
    return inSkillArea(spec, cast, cast.a, here, (x, y) => this.world.isWalkable(x, y))
      ? here
      : null
  }

  castSkill(): void {
    const motion = this.navigation?.state
    if (!motion || !this.skills || this.inputBlocked || this.paused || this.knockedOut) return
    if (this.isSilenced()) return void this.ctx.host.toast('You are silenced for a moment.')
    if (this.session && this.combat.isFrozen(this.session.presence.now())) return
    const result = this.skills.castMine(facingAngle(motion.facing))
    if (result === 'none')
      this.ctx.host.toast(
        'You have no saved skill yet. Type /skill and a description in the chat box.',
      )
    if (result === 'cooldown') this.ctx.host.toast('Your skill is still cooling down.')
  }

  throwProjectile(target?: TilePoint): void {
    const { session, navigation } = this
    if (!session || !navigation || this.inputBlocked || this.knockedOut) return
    if (this.combat.isFrozen(session.presence.now())) return
    const motion = navigation.state
    const origin = { x: motion.px, y: motion.py }
    const kind = this.get().projectile
    if (!kind) return
    const angle = target ? aimedAngle(origin, target) : facingAngle(motion.facing)
    if (session.presence.throwProjectile({ k: kind, ...origin, a: angle })) {
      this.renderer?.projectile({ ownerId: session.me.uid, kind, ...origin, angleDeg: angle })
    }
  }

  selfPosition(): TilePoint | null {
    const motion = this.navigation?.state
    return motion ? { x: motion.px, y: motion.py } : null
  }

  playEffect(spec: EffectSpec, options?: FxPlayOptions): boolean {
    const at = this.selfPosition()
    return at ? this.playEffectAt(spec, at, options) : false
  }

  playEffectAt(spec: EffectSpec, at: TilePoint, options?: FxPlayOptions): boolean {
    if (!this.renderer || this.paused) return false
    return this.renderer.effect(spec, at, options)
  }

  playSkill(spec: SkillSpec, cast: SkillCastView, options: SkillPlayOptions): boolean {
    const aim = skillAim(spec, cast, (x, y) => this.world.isWalkable(x, y))
    return this.playEffectAt(skillToEffect(spec), cast, { ...options, aim })
  }

  previewSkill(spec: SkillSpec, options: SkillPlayOptions): boolean {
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
    const action = object.interaction
    const session = this.session
    if (!action || !session) return
    this.navigation?.setMount(undefined)
    this.store.setState({ interaction: action.label })
    if (action.kind === 'game') {
      this.action = undefined
      const game = this.ctx.host.getState().games[action.gameId]
      if (game) this.ctx.host.launchGame(game.id, game.defaultRoomId)
      return
    }
    this.applyInteractionPose(action, session)
    if (action.kind === 'seat') {
      this.entities.bubbles.set(session.me.uid, {
        text: `Seated · ${action.label}`,
        until: session.presence.now() + LOBBY_CONFIG.bubbleMs,
      })
      return
    }
    this.entities.bubbles.set(session.me.uid, {
      text: action.text,
      until: session.presence.now() + LOBBY_CONFIG.bubbleMs,
    })
    if (action.reaction) this.renderer?.reaction(session.me.uid, action.reaction)
  }

  private applyInteractionPose(
    action: NonNullable<MapObject['interaction']>,
    session: SessionPort,
  ): void {
    this.action = action.action ?? (action.kind === 'seat' ? 'seated' : undefined)
    this.actionUntil = action.durationMs ? session.presence.now() + action.durationMs : Infinity
    if (action.facing || action.kind === 'seat') this.navigation?.face(action.facing ?? 'down')
  }

  hit(
    uid: string,
    kind: ProjectileKind,
    direction?: GridPosition,
    launch?: ProjectileLaunch,
  ): void {
    if (this.paused || !this.projectileLands(uid, launch)) return
    this.renderer?.reaction(uid, kind)
    const session = this.session
    if (!session || uid !== session.me.uid) return
    const now = session.presence.now()
    const arena = this.get().arena
    if (arena.active) this.store.setState({ arena: this.combat.hurt(arena, ARENA.damage, now) })
    if (kind === 'water' && direction) this.navigation?.knockback(direction)
    if (kind === 'snow') this.combat.freeze(now, PROJECTILE_RULES.frozenMs)
    this.store.setState((state) => ({
      lastHit: kind,
      hitCount: state.hitCount + 1,
      frozen: kind === 'snow' || state.frozen,
    }))
  }

  private projectileLands(uid: string, launch: ProjectileLaunch | undefined): boolean {
    const self = uid === this.session?.me.uid
    const targetInside = self ? this.get().arena.active : Boolean(this.entity(uid)?.arena)
    if (targetInside !== Boolean(launch && inArena(launch))) return false
    if (!targetInside) return true
    if (launch?.ownerId === uid || !canFight(this.entity(launch?.ownerId)?.arena)) return false
    return !(self && this.knockedOut)
  }

  enterPortal(): void {
    if (this.inputBlocked) return
    const portalId = this.get().portal
    if (portalId === 'scene-artwork') {
      this.ctx.host.toggleSidebar('scene-artwork')
      return
    }
    const game = portalId ? this.ctx.host.getState().games[portalId] : null
    if (game) {
      this.ctx.events.emit('portal:enter', { portalId: game.id })
      this.ctx.host.launchGame(game.id, game.defaultRoomId)
    }
  }

  private readLayout(): LobbyLayout {
    const state = this.ctx.host.getState()
    const declared = state.skins[state.skinId]?.lobby.layout ?? state.skins.default?.lobby.layout
    const base =
      declared && LobbyLayoutSchema.safeParse(declared).success ? declared : DEFAULT_LAYOUT
    if (base === this.baseLayout) return this.layout
    this.baseLayout = base
    return this.artwork.apply(base)
  }

  get objects(): readonly StoredDoc<SceneObjectDoc>[] {
    return this.artwork.objects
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
    if (session === this.session) return
    if (
      session &&
      session.me.uid === this.session?.me.uid &&
      session.presence === this.session.presence
    ) {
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
    if (!session) return
    this.stopPresence = this.entities.follow(session, (shot) => {
      if (!this.paused) this.renderer?.projectile(shot)
    })
  }
}

export { LobbyService }
