import { createStore } from 'zustand/vanilla'
import { RemoteMotion } from '@/engine/interpolation.ts'
import type { MoveDirection } from '@/engine/movement.helper.ts'
import type { LobbyEntity, MapObject, MotionState, TilePoint } from '@/engine/types.ts'
import { World } from '@/engine/world.ts'
import type {
  Dispose,
  GridPosition,
  KernelContext,
  ProjectileKind,
  SessionPort,
} from '@/kernel/sdk.ts'
import { PROJECTILE_RULES } from '@/shared/constants.ts'
import { LobbyLayoutSchema, type LobbyLayout } from '@/shared/lobby/layout.dto.ts'
import { LOBBY_CONFIG } from './constants.ts'
import { aimedAngle, facingAngle, nearbyPortal, spawnFor } from './lobby.helper.ts'
import { officeMap } from './office.map.ts'
import { LobbyNavigation } from './navigation.service.ts'
import type { LobbyRenderer, LobbySnapshot, LobbyState } from './types.ts'
import type { StoredDoc } from '@/kernel/sdk.ts'
import type { SceneObjectDoc } from '@/shared/data/scene-object.dto.ts'
import { applySceneObjects } from './scene-objects.helper.ts'

const initialSnapshot = (): LobbySnapshot => ({
  motion: null,
  projectile: null,
  routeTarget: null,
  interaction: null,
  layoutRevision: 0,
  portal: null,
  frozen: false,
  lastHit: null,
  hitCount: 0,
  entities: [],
  locateUid: null,
})

const DEFAULT_LAYOUT = officeMap()

class LobbyService implements LobbyState {
  world: World
  private layout: LobbyLayout
  private readonly store = createStore<LobbySnapshot>()(initialSnapshot)
  private readonly stops: Dispose[]
  private session: SessionPort | null = null
  private navigation: LobbyNavigation | null = null
  private readonly remote = new Map<string, RemoteMotion>()
  private readonly remoteActions = new Map<string, string>()
  private actionUntil = 0
  private sceneObjects: readonly StoredDoc<SceneObjectDoc>[] = []
  private stopObjects: Dispose = () => {}
  private objectSkinId: string | null = null
  private baseLayout: LobbyLayout | null = null
  private readonly bubbles = new Map<string, { text: string; until: number }>()
  private stopPresence: Dispose = () => {}
  private renderer: LobbyRenderer | null = null
  private frozenUntil = 0
  private locateUntil = 0
  private action: LobbyEntity['action']

  constructor(private readonly ctx: KernelContext) {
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
          this.bubbles.set(uid, { text, until: at + LOBBY_CONFIG.bubbleMs })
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

  update(deltaMs: number, direction: MoveDirection | null): void {
    const { session, navigation } = this
    if (!session || !navigation || this.paused) return
    const now = session.presence.now()
    if (now >= this.actionUntil) this.action = undefined
    const frozen = now < this.frozenUntil
    const motion = this.frameMotion(deltaMs, direction, frozen)
    session.presence.publishPosition({
      x: motion.px,
      y: motion.py,
      f: motion.facing,
      m: motion.moving,
      t: now,
      ...(!motion.moving && this.action ? { action: this.action } : {}),
    })
    this.store.setState({
      motion,
      frozen,
      portal: nearbyPortal(this.world, navigation.tile)?.id ?? null,
      routeTarget: navigation.target,
      entities: this.currentEntities(motion, deltaMs, now),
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

  private currentEntities(motion: MotionState, deltaMs: number, now: number): LobbyEntity[] {
    this.bubbles.forEach((bubble, uid) => {
      if (bubble.until <= now) this.bubbles.delete(uid)
    })
    const team = this.ctx.team.get()
    const self = team.find((member) => member.isSelf) ?? this.session!.me
    const entities: LobbyEntity[] = [
      {
        id: self.uid,
        spec: self.avatar,
        motion,
        label: self.displayName,
        isSelf: true,
        online: true,
        bubble: this.bubbles.get(self.uid)?.text,
        action: this.action,
      },
    ]
    for (const member of team) {
      if (member.isSelf || !member.online || member.location?.area === 'game') continue
      const remote = this.remote.get(member.uid)
      if (!remote) continue
      entities.push({
        id: member.uid,
        spec: member.avatar,
        label: member.displayName,
        motion: remote.update(deltaMs),
        online: true,
        bubble: this.bubbles.get(member.uid)?.text,
        action: this.remoteActions.get(member.uid),
      })
    }
    return entities
  }

  throwProjectile(target?: TilePoint): void {
    const { session, navigation } = this
    if (!session || !navigation || this.inputBlocked) return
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
    this.action = action.action ?? (action.kind === 'seat' ? 'seated' : undefined)
    this.actionUntil = action.durationMs ? session.presence.now() + action.durationMs : Infinity
    if (action.facing || action.kind === 'seat') this.navigation?.face(action.facing ?? 'down')
    if (action.kind === 'seat') {
      this.bubbles.set(session.me.uid, {
        text: `Seated · ${action.label}`,
        until: session.presence.now() + LOBBY_CONFIG.bubbleMs,
      })
      return
    }
    this.bubbles.set(session.me.uid, {
      text: action.text,
      until: session.presence.now() + LOBBY_CONFIG.bubbleMs,
    })
    if (action.reaction) this.renderer?.reaction(session.me.uid, action.reaction)
  }

  hit(uid: string, kind: ProjectileKind, direction?: GridPosition): void {
    if (this.paused) return
    this.renderer?.reaction(uid, kind)
    if (uid !== this.session?.me.uid) return
    if (kind === 'water' && direction) this.navigation?.knockback(direction)
    if (kind === 'snow') this.frozenUntil = this.session.presence.now() + PROJECTILE_RULES.frozenMs
    this.store.setState((state) => ({ lastHit: kind, hitCount: state.hitCount + 1 }))
  }

  enterPortal(): void {
    if (this.inputBlocked) return
    const portalId = this.get().portal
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
    return applySceneObjects(base, this.sceneObjects)
  }

  get objects(): readonly StoredDoc<SceneObjectDoc>[] {
    return this.sceneObjects
  }

  private followObjects(): void {
    const skinId = this.ctx.host.getState().skinId
    if (skinId === this.objectSkinId) return
    this.stopObjects()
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
        this.baseLayout = null
        this.followLayout()
      },
      () => this.ctx.host.toast('Shared scene artwork could not be loaded.', { tone: 'error' }),
    )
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
    this.remote.clear()
    this.remoteActions.clear()
    this.bubbles.clear()
    this.frozenUntil = 0
    this.action = undefined
    this.navigation = session
      ? new LobbyNavigation(this.world, spawnFor(session.me.uid, this.world), (object) =>
          this.interact(object),
        )
      : null
    this.store.setState({ ...initialSnapshot(), layoutRevision: this.get().layoutRevision }, true)
    if (!session) return
    const stops = [
      session.presence.watchPositions((uid, sample) => {
        if (uid === session.me.uid) return
        if (sample?.action && !sample.m) this.remoteActions.set(uid, sample.action)
        else this.remoteActions.delete(uid)
        if (!sample) this.remote.delete(uid)
        else if (this.remote.has(uid)) this.remote.get(uid)!.push(sample)
        else this.remote.set(uid, new RemoteMotion(sample))
      }),
      session.presence.watchProjectiles((uid, shot) => {
        const lifetime = (PROJECTILE_RULES.rangeTiles / PROJECTILE_RULES.speedTilesPerSec) * 1000
        if (uid === session.me.uid || this.paused || session.presence.now() - shot.t > lifetime)
          return
        this.renderer?.projectile({
          ownerId: uid,
          kind: shot.k,
          x: shot.x,
          y: shot.y,
          angleDeg: shot.a,
        })
      }),
    ]
    this.stopPresence = () => stops.forEach((stop) => stop())
  }
}

export { LobbyService }
