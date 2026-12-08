import { createStore } from 'zustand/vanilla'
import { LobbyEntities } from './lobby-entities.service.ts'
import type { MoveDirection } from '@/engine/movement.helper.ts'
import type {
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
import type { EffectSpec } from '@/shared/lobby/fx.types.ts'
import { LobbyLayoutSchema, type LobbyLayout } from '@/shared/lobby/layout.dto.ts'
import { LOBBY_CONFIG } from './constants.ts'
import { aimedAngle, facingAngle, nearbyPortal, spawnFor, initialSnapshot } from './lobby.helper.ts'
import { officeMap } from './office.map.ts'
import { LobbyNavigation } from './navigation.service.ts'
import type { LobbyRenderer, LobbySnapshot, LobbyState } from './types.ts'
import type { StoredDoc } from '@/kernel/sdk.ts'
import type { SceneObjectDoc } from '@/shared/data/scene-object.dto.ts'
import { applySceneObjects } from './scene-objects.helper.ts'
import { ARENA, inArena, validArenaHp } from '@/shared/lobby/arena.helper.ts'
import { inSkillArea } from '@/engine/skill-area.helper.ts'
import type { SkillSpec } from '@/shared/lobby/fx.types.ts'
import { damageLabel } from '@/shared/lobby/combat-text.helper.ts'
import {
  applyStatus,
  describeBadges,
  describeStatuses,
  type FreezeBadge,
  emptyStatuses,
  isSilenced,
  mitigate,
  speedFactor,
  type SkillStatuses,
} from '@/shared/lobby/skill-status.helper.ts'
import type { AssetLibraryDoc } from '@/shared/data/asset-library.dto.ts'
import { resolveAsset } from '@/shared/assets/asset-library.helper.ts'

const DEFAULT_LAYOUT = officeMap()

class LobbyService implements LobbyState {
  world: World
  private layout: LobbyLayout
  private readonly store = createStore<LobbySnapshot>()(initialSnapshot)
  private readonly stops: Dispose[]
  private session: SessionPort | null = null
  private navigation: LobbyNavigation | null = null
  private readonly entities: LobbyEntities
  private actionUntil = 0
  private sceneObjects: readonly StoredDoc<SceneObjectDoc>[] = []
  private readonly assetLibraries = new Map<string, AssetLibraryDoc>()
  private readonly assetStops = new Map<string, Dispose>()
  private stopObjects: Dispose = () => {}
  private objectSkinId: string | null = null
  private baseLayout: LobbyLayout | null = null
  private stopPresence: Dispose = () => {}
  private renderer: LobbyRenderer | null = null
  private frozenUntil = 0
  private statuses: SkillStatuses = emptyStatuses()
  private effectsKey = ''
  private badgesKey = ''
  private freeze: FreezeBadge | null = null
  private reducedFx: () => boolean = () => false
  private locateUntil = 0
  private action: LobbyEntity['action']

  private skills: { castMine(angleDeg: number): 'cast' | 'none' | 'cooldown' | 'closed' } | null =
    null

  constructor(private readonly ctx: KernelContext) {
    this.entities = new LobbyEntities(ctx)
    this.layout = this.readLayout()
    this.world = new World(this.layout)
    this.stops = [
      ctx.session.subscribe((session) => this.follow(session)),
      ctx.host.subscribe(() => {
        this.followLayout()
        if (this.inputBlocked) this.navigation?.cancel()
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
    return () => {
      if (this.renderer === renderer) this.renderer = null
    }
  }

  selectProjectile = (projectile: ProjectileKind | null): void => {
    if (this.inputBlocked && projectile !== null) return
    this.navigation?.cancel()
    this.store.setState({ projectile, routeTarget: null, interaction: null })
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
    const frozen = now < this.frozenUntil
    const motion = this.frameMotion(deltaMs * speedFactor(this.statuses, now), direction, frozen)
    const previous = this.get().arena
    const active = inArena({ x: motion.px, y: motion.py })
    const recovered = previous.hp === 0 && now >= previous.respawnAt
    const arena = {
      ...previous,
      active,
      ...(recovered ? { hp: previous.maxHp, respawnAt: 0 } : {}),
    }
    if (active !== previous.active) this.store.setState({ projectile: active ? 'fire' : null })
    if (recovered) this.statuses = emptyStatuses()
    const effects = describeStatuses(this.statuses, now)
    const effectsKey = effects.join('|')
    if (effectsKey !== this.effectsKey) {
      this.effectsKey = effectsKey
      this.store.setState({ effects })
    }
    if (recovered) this.freeze = null
    const badges = describeBadges(this.statuses, now, this.freeze)
    const badgesKey = badges
      .map((badge) => `${badge.type}:${badge.icon}:${Math.round(now + badge.remainingMs)}`)
      .join('|')
    if (badgesKey !== this.badgesKey) {
      this.badgesKey = badgesKey
      this.renderer?.badges(session.me.uid, badges)
    }
    session.presence.publishPosition({
      x: motion.px,
      y: motion.py,
      f: motion.facing,
      m: motion.moving,
      t: now,
      ...(!motion.moving && this.action ? { action: this.action } : {}),
      ...(active ? { arena: { hp: arena.hp, maxHp: arena.maxHp } } : {}),
    })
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
    return isSilenced(this.statuses, this.session?.presence.now() ?? 0)
  }

  applySelfStatus(spec: SkillSpec): void {
    if (!this.session || (spec.skillKind !== 'defence' && spec.skillKind !== 'buff')) return
    this.statuses = applyStatus(
      this.statuses,
      spec.status,
      spec.stacking,
      this.session.presence.now(),
      spec.statusIcon,
    )
  }

  skillTick(attackerUid: string, spec: SkillSpec, origin: TilePoint, angleDeg: number): void {
    const { session, navigation } = this
    if (!session || !navigation || this.paused || attackerUid === session.me.uid) return
    if (spec.skillKind !== 'attack' && spec.skillKind !== 'debuff') return
    const arena = this.get().arena
    if (!arena.active || arena.hp === 0 || !inArena(origin)) return
    const attacker = this.get().entities.find((entity) => entity.id === attackerUid)
    if (!attacker?.arena || attacker.arena.hp === 0) return
    const motion = navigation.state
    const here = { x: motion.px, y: motion.py }
    if (!inSkillArea(spec, origin, angleDeg, here, (x, y) => this.world.isWalkable(x, y))) return
    const now = session.presence.now()
    const mitigated = mitigate(this.statuses, spec.damage, now)
    const hp = Math.max(0, arena.hp - mitigated.damage)
    this.statuses = hp === 0 ? emptyStatuses() : mitigated.state
    const label = damageLabel(spec, mitigated.damage, spec.damage)
    if (label) this.renderer?.damage(session.me.uid, label, this.reducedFx())
    this.store.setState((state) => ({
      arena: { ...arena, hp, respawnAt: hp === 0 ? now + ARENA.respawnMs : 0 },
      hitCount: state.hitCount + 1,
    }))
    if (hp > 0) this.applyHitStatus(spec, origin, here, now)
    if (spec.element === 'fire' || spec.element === 'water' || spec.element === 'snow')
      this.renderer?.reaction(session.me.uid, spec.element)
  }

  private applyHitStatus(spec: SkillSpec, origin: TilePoint, here: TilePoint, now: number): void {
    const { type, durationMs } = spec.status
    if (type === 'knockback')
      this.navigation?.knockback({ x: here.x - origin.x, y: here.y - origin.y })
    else if (type === 'freeze') {
      this.frozenUntil = Math.max(this.frozenUntil, now + durationMs)
      this.freeze = { until: this.frozenUntil, total: durationMs, icon: spec.statusIcon }
    } else
      this.statuses = applyStatus(this.statuses, spec.status, spec.stacking, now, spec.statusIcon)
  }

  castSkill(): void {
    const motion = this.navigation?.state
    if (!motion || !this.skills || this.inputBlocked || this.paused) return
    if (this.get().arena.active && this.get().arena.hp === 0) return
    if (this.isSilenced()) return void this.ctx.host.toast('You are silenced for a moment.')
    if (this.session && this.session.presence.now() < this.frozenUntil) return
    const result = this.skills.castMine(facingAngle(motion.facing))
    if (result === 'none')
      this.ctx.host.toast(
        'You have no saved skill yet. Type /skill and a description in the chat box.',
      )
    if (result === 'cooldown') this.ctx.host.toast('Your skill is still cooling down.')
  }

  throwProjectile(target?: TilePoint): void {
    const { session, navigation } = this
    if (!session || !navigation || this.inputBlocked) return
    if (this.get().arena.active && this.get().arena.hp === 0) return
    if (session.presence.now() < this.frozenUntil) return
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

  playEffect(spec: EffectSpec, options?: { reduced?: boolean; skipMs?: number }): boolean {
    const at = this.selfPosition()
    return at ? this.playEffectAt(spec, at, options) : false
  }

  playEffectAt(
    spec: EffectSpec,
    at: TilePoint,
    options?: { reduced?: boolean; skipMs?: number },
  ): boolean {
    if (!this.renderer || this.paused) return false
    return this.renderer.effect(spec, at, options)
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
    if (this.paused) return
    const target = this.get().entities.find((entity) => entity.id === uid)
    const arena = this.get().arena
    const targetInside = uid === this.session?.me.uid ? arena.active : Boolean(target?.arena)
    if (targetInside !== Boolean(launch && inArena(launch))) return
    if (targetInside) {
      const attacker = this.get().entities.find((entity) => entity.id === launch?.ownerId)
      if (!attacker?.arena || attacker.arena.hp === 0 || launch?.ownerId === uid) return
      if (uid === this.session?.me.uid) {
        if (arena.hp === 0) return
        const hp = Math.max(0, arena.hp - ARENA.damage)
        this.store.setState({
          arena: {
            ...arena,
            hp,
            respawnAt: hp === 0 ? this.session.presence.now() + ARENA.respawnMs : 0,
          },
        })
      }
    }
    this.renderer?.reaction(uid, kind)
    if (uid !== this.session?.me.uid) return
    if (kind === 'water' && direction) this.navigation?.knockback(direction)
    if (kind === 'snow') this.frozenUntil = this.session.presence.now() + PROJECTILE_RULES.frozenMs
    this.store.setState((state) => ({ lastHit: kind, hitCount: state.hitCount + 1 }))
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
    return applySceneObjects(
      base,
      this.sceneObjects.map((doc) => ({
        ...doc,
        data: {
          ...doc.data,
          ...(doc.data.assetId
            ? {
                imageUrl: resolveAsset(
                  this.assetLibraries.get(doc.data.assetOwnerId ?? ''),
                  doc.data.assetId,
                )?.imageUrl,
              }
            : {}),
        },
      })),
    )
  }

  get objects(): readonly StoredDoc<SceneObjectDoc>[] {
    return this.sceneObjects
  }

  private followObjects(): void {
    const skinId = this.ctx.host.getState().skinId
    if (skinId === this.objectSkinId) return
    this.stopObjects()
    this.assetStops.forEach((stop) => stop())
    this.assetStops.clear()
    this.assetLibraries.clear()
    this.objectSkinId = skinId
    if (this.sceneObjects.length) this.baseLayout = null
    this.sceneObjects = []
    const session = this.session
    if (!session) return
    this.stopObjects = session.data.watchQuery(
      {
        collection: 'sceneObjects',
        where: [
          { field: 'skinId', op: '==', value: skinId },
          { field: 'enabled', op: '==', value: true },
        ],
        limit: 64,
      },
      (documents) => {
        if (this.session?.presence !== session.presence || this.objectSkinId !== skinId) return
        if (!documents.length && !this.sceneObjects.length) return
        this.sceneObjects = documents
        this.followAssetLibraries()
        this.baseLayout = null
        this.followLayout()
      },
      () => this.ctx.host.toast('Shared scene artwork could not be loaded.', { tone: 'error' }),
    )
  }

  private followAssetLibraries(): void {
    const session = this.session
    if (!session) return
    const wanted = new Set(
      this.sceneObjects.flatMap(({ data }) => (data.assetOwnerId ? [data.assetOwnerId] : [])),
    )
    for (const [id, stop] of this.assetStops)
      if (!wanted.has(id)) {
        stop()
        this.assetStops.delete(id)
        this.assetLibraries.delete(id)
      }
    for (const id of wanted)
      if (!this.assetStops.has(id)) {
        this.assetStops.set(
          id,
          session.data.watchDoc(
            { collection: 'assetLibraries', id },
            (library) => {
              if (this.session?.data !== session.data) return
              const previous = this.assetLibraries.get(id)
              const changed = this.sceneObjects.some(
                ({ data }) =>
                  data.assetOwnerId === id &&
                  resolveAsset(previous, data.assetId)?.imageUrl !==
                    resolveAsset(library, data.assetId)?.imageUrl,
              )
              if (library) this.assetLibraries.set(id, library)
              else this.assetLibraries.delete(id)
              if (!changed) return
              this.baseLayout = null
              this.followLayout()
            },
            () => this.ctx.host.toast('Scene artwork could not be loaded.', { tone: 'error' }),
          ),
        )
      }
  }

  private followLayout(): void {
    this.followObjects()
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
    this.stopObjects()
    this.assetStops.forEach((stop) => stop())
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
    this.objectSkinId = null
    this.followLayout()
    this.entities.clear()
    this.frozenUntil = 0
    this.statuses = emptyStatuses()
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
