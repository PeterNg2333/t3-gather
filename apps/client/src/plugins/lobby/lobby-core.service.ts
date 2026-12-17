import { createStore } from 'zustand/vanilla'
import { LobbyEntities } from './lobby-entities.service.ts'
import type { MoveDirection } from '@/engine/movement.helper.ts'
import type {
  FxPlayOptions,
  LobbyEntity,
  MapObject,
  MotionState,
  TilePoint,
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
import type { SkillEffect, SkillSpec } from '@/shared/lobby/skill/skill.types.ts'
import type { LobbyLayout } from '@/shared/lobby/layout.dto.ts'
import { LOBBY_CONFIG } from './constants.ts'
import {
  aimedAngle,
  facingAngle,
  floorContactReaction,
  floorSpeedMultiplier,
  initialSnapshot,
  nearbyPortal,
  positionSampleFor,
} from './lobby.helper.ts'
import { toastSkillResult } from './lobby-interaction.helper.ts'
import { officeMap } from './office.map.ts'
import type { LobbyNavigation } from './navigation.service.ts'
import type { LobbyRenderer, LobbySnapshot, SkillCastView, SkillPlayOptions } from './types.ts'
import { SceneArtwork } from './scene-artwork.service.ts'
import { inArena, validArenaHp } from '@/shared/lobby/arena/arena.helper.ts'
import { skillToEffect } from '@/shared/lobby/skill/skill-spec.dto.ts'
import { ArenaCombat } from '@/plugins/lobby/arena/arena-combat.service.ts'
import { skillAim } from '@/plugins/lobby/skill/skill-view.helper.ts'
import type { LobbyEnvironment } from '@/shared/lobby/theme.dto.ts'
import type {
  InteractionSession,
  ObjectPreset,
  ObjectPresetBinding,
} from '@/shared/lobby/object-interaction.dto.ts'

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

abstract class LobbyCoreService {
  world: World
  protected layout: LobbyLayout
  protected readonly store = createStore<LobbySnapshot>()(initialSnapshot)
  protected readonly stops: Dispose[]
  protected session: SessionPort | null = null
  protected navigation: LobbyNavigation | null = null
  protected readonly entities: LobbyEntities
  protected actionUntil = 0
  protected wetUntil = 0
  protected readonly artwork: SceneArtwork
  protected baseLayout: LobbyLayout | null = null
  protected stopPresence: Dispose = () => {}
  protected renderer: LobbyRenderer | null = null
  protected readonly combat = new ArenaCombat()
  protected reducedFx: () => boolean = () => false
  protected locateUntil = 0
  protected action: LobbyEntity['action']
  protected readonly presetBindings = new Map<string, ObjectPresetBinding>()
  protected stopBindings: Dispose = () => {}
  protected stopInteractions: Dispose = () => {}
  protected bindingSkinId: string | null = null
  protected interactions: Readonly<Record<string, InteractionSession>> = {}
  protected activeInteraction: ActiveObjectInteraction | null = null
  protected pendingInteraction = false
  protected phaseTimer: ReturnType<typeof setTimeout> | null = null
  protected renewTimer: ReturnType<typeof setInterval> | null = null
  protected interactionGeneration = 0
  protected worldBindingsRevision = 0
  protected invalidBindings = new Set<string>()

  protected skills: { castMine(angleDeg: number): 'cast' | 'none' | 'cooldown' | 'closed' } | null =
    null
  private replaySlot: ((index: number) => void) | null = null

  protected abstract follow(session: SessionPort | null): void
  protected abstract followLayout(): void
  abstract leaveInteraction(): void
  protected abstract interact(object: MapObject): void
  protected abstract boundInteraction(object: MapObject): {
    binding: ObjectPresetBinding
    preset: ObjectPreset
    anchor: ObjectPreset['anchors'][number]
    approach: GridPosition
  } | null
  protected abstract hitsBinding(
    binding: ObjectPresetBinding,
    object: MapObject,
    point: TilePoint,
  ): boolean
  protected abstract startRegistered(
    bound: NonNullable<ReturnType<LobbyCoreService['boundInteraction']>>,
    object: MapObject,
    tile: GridPosition,
  ): Promise<void>
  protected abstract readLayout(): LobbyLayout
  protected abstract buildWorld(
    layout: LobbyLayout,
    bindings: ReadonlyMap<string, ObjectPresetBinding>,
  ): { world: World; invalid: Set<string> }

  constructor(protected readonly ctx: KernelContext) {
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
    return Boolean(activeGame || sidebar || modal || this.knockedOut)
  }
  get objects(): readonly StoredDoc<SceneObjectDoc>[] {
    return this.artwork.objects
  }
  get knockedOut(): boolean {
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
    const wet = this.stepWet(motion, now)
    const previous = this.get().arena
    const active = inArena({ x: motion.px, y: motion.py })
    if (active && motion.mount) {
      navigation.setMount(undefined)
      delete motion.mount
    }
    const arena = this.combat.step(previous, active, now)
    if (previous.active && !active) {
      this.combat.reset()
      this.store.setState({ projectile: null })
    }
    const view = this.combat.view(now)
    session.presence.publishPosition(positionSampleFor(motion, arena, this.action, now))
    if (view.badges) this.renderer?.badges(session.me.uid, view.badges)
    this.store.setState({
      motion,
      arena,
      frozen,
      wet,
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
        this.reducedFx(),
      ),
      locateUid: now < this.locateUntil ? this.get().locateUid : null,
    })
  }

  protected entity(uid: string | undefined): LobbyEntity | undefined {
    return this.get().entities.find((entity) => entity.id === uid)
  }

  protected activeEnvironment(): LobbyEnvironment | undefined {
    const state = this.ctx.host.getState()
    return state.skins[state.skinId]?.lobby.environment
  }

  private stepWet(motion: MotionState, now: number): boolean {
    const gettingWet = floorContactReaction(this.world, motion, this.activeEnvironment()) === 'wet'
    if (gettingWet) this.wetUntil = Math.max(this.wetUntil, now + LOBBY_CONFIG.riverWetDurationMs)
    return gettingWet || now < this.wetUntil
  }

  protected frameMotion(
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
    const effectiveDelta =
      deltaMs * floorSpeedMultiplier(this.world, navigation.state, this.activeEnvironment())
    const motion: MotionState = blocked
      ? { ...navigation.state, moving: false, frame: 0 }
      : navigation.update(effectiveDelta, direction)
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
  useEffectSlots = (replay: ((index: number) => void) | null) => {
    this.replaySlot = replay
  }
  isSilenced = (): boolean => this.combat.isSilenced(this.session?.presence.now() ?? 0)
  applySelfStatus = (spec: SkillEffect): void => {
    if (this.session && this.get().arena.active && !this.knockedOut)
      this.combat.applySelf(spec, this.session.presence.now())
  }

  protected recordHit(arena?: LobbySnapshot['arena'], kind?: ProjectileKind): void {
    const now = this.session?.presence.now() ?? 0
    const down = arena?.hp === 0
    if (down) {
      this.leaveInteraction()
      this.navigation?.halt()
      this.wetUntil = 0
    } else if (kind === 'water') this.wetUntil = Math.max(this.wetUntil, now + 2000)
    else if (kind === 'fire') this.wetUntil = 0
    this.store.setState((state) => ({
      ...(arena ? { arena } : {}),
      ...(kind ? { lastHit: kind } : {}),
      ...(down ? { motion: this.navigation?.state ?? null, routeTarget: null, effects: [] } : {}),
      hitCount: state.hitCount + 1,
      frozen: this.combat.isFrozen(now),
      wet: now < this.wetUntil,
    }))
  }

  skillTick(attackerUid: string, spec: SkillEffect, cast: SkillCastView, withStatus: boolean) {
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
    this.recordHit(outcome.arena)
    if (outcome.knockback)
      navigation.knockback(outcome.knockback.direction, outcome.knockback.magnitude)
    if (outcome.reaction && outcome.arena.hp > 0)
      this.renderer?.reaction(session.me.uid, outcome.reaction)
    return true
  }

  castSkill(): void {
    const motion = this.navigation?.state
    if (!motion || !this.skills || this.inputBlocked) return
    if (this.isSilenced()) return void this.ctx.host.toast('You are silenced for a moment.')
    if (this.session && this.combat.isFrozen(this.session.presence.now())) return
    toastSkillResult(this.ctx, this.skills.castMine(facingAngle(motion.facing)))
  }

  replayEffect(index: number): void {
    if (!this.navigation || !this.replaySlot || this.inputBlocked || this.paused) return
    this.replaySlot(index)
  }

  throwProjectile(target?: TilePoint): void {
    const { session, navigation } = this
    const { projectile, arena } = this.get()
    const kind = projectile ?? (arena.active && !target ? 'fire' : null)
    if (!session || !navigation || !kind || this.inputBlocked) return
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
}

export { DEFAULT_LAYOUT, LobbyCoreService }
export type { ActiveObjectInteraction }
