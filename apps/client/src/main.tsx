import type Phaser from 'phaser'
import { StrictMode, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import { useStore } from 'zustand'
import type * as MotionModule from '@/engine/interpolation.ts'
import type * as KitModule from '@/engine/kit.ts'
import type * as LobbySceneModule from '@/engine/scenes/LobbyScene.ts'
import type { DirectionInputContract, PhaserHandle, TileMapSpec } from '@/engine/types.ts'
import type * as WorldModule from '@/engine/world.ts'
import {
  createDocumentTabActivity,
  createFirebaseBackend,
  type FirebaseBackend,
} from '@/kernel/firebase/index.ts'
import { createEventBus, createKernel } from '@/kernel/sdk.ts'
import type {
  AssetManifest,
  Dispose,
  GameModule,
  GameRuntimeContext,
  NoChannel,
  Plugin,
  PresencePort,
  Roster,
} from '@/kernel/sdk.ts'
import { PROJECTILE_KINDS } from '@/shared/constants.ts'
import './index.css'

const DEMO = {
  skinKey: 't3-gather:skin',
  defaultSkin: 'default',
  tileSize: 32,
  teammateTickMs: 200,
  starGameId: 'demo-stars',
  starNamespace: 'game:demo-stars',
  toastEvery: 5,
} as const

const DEMO_MAP: TileMapSpec = {
  rows: [
    '####################',
    '#cccccc.......mmmmm#',
    '#c.S..c.......mmmmm#',
    '#..........GG......#',
    '#..........GG......#',
    '#,,,,,.............#',
    '#,,,,,......####...#',
    '#,,,,,.............#',
    '####################',
  ],
  portals: { G: { id: 'gomoku', label: 'Gomoku' } },
  floors: { c: 'carpet', m: 'meeting', ',': 'grass' },
  objects: [
    { asset: 'plant-tall', x: 1, y: 1, w: 1, h: 1, solid: true },
    { asset: 'desk-pc', x: 5, y: 1, w: 2, h: 2, solid: true },
    { asset: 'meeting-table', x: 15, y: 1, w: 4, h: 2, solid: true },
    { asset: 'chair', x: 15, y: 3, w: 1, h: 1 },
    { asset: 'chair', x: 17, y: 3, w: 1, h: 1 },
    { asset: 'window', x: 9, y: 0, w: 2, h: 1 },
    { asset: 'rug', x: 6, y: 5, w: 3, h: 2 },
    { asset: 'sofa', x: 1, y: 6, w: 3, h: 2, solid: true },
    { asset: 'water-cooler', x: 10, y: 6, w: 1, h: 1, solid: true },
  ],
  zones: [
    { label: 'Product team', x: 1, y: 1, w: 6, h: 2 },
    { label: 'Meeting room', x: 14, y: 1, w: 5, h: 3 },
    { label: 'Garden', x: 1, y: 5, w: 5, h: 3 },
  ],
}

const STAR_SVG =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><polygon points="20,2 25.5,14 38.5,15.5 28.8,24.5 31.5,37.5 20,31 8.5,37.5 11.2,24.5 1.5,15.5 14.5,14" fill="#facc15" stroke="#ca8a04" stroke-width="2" stroke-linejoin="round"/></svg>',
  )

interface DemoSnapshot {
  lobbyReady: boolean
  fallbacks: readonly string[]
  lastEvent: string
  lastToast: string | null
  activePortalId: string | null
}

interface EngineBundle {
  phaser: typeof Phaser
  kit: typeof KitModule
  world: typeof WorldModule
  motion: typeof MotionModule
  lobbyScene: typeof LobbySceneModule
}

const firebaseBackend = createFirebaseBackend({
  env: import.meta.env,
  tab: createDocumentTabActivity(document),
})

const EMPTY_ROSTER: Roster = {}

const pluginModules = import.meta.glob<{ default: Plugin }>('./plugins/**/plugin.ts', {
  eager: true,
})

class DemoController {
  readonly host
  readonly events
  private readonly uiListeners = new Set<() => void>()
  private readonly cleanups: Dispose[] = []
  private enginePromise: Promise<EngineBundle> | null = null
  private lobbyHandle: PhaserHandle | null = null
  private lobbyUnmount: Dispose | null = null
  private lobbyInput: DirectionInputContract | null = null
  private lobbyMountSequence = 0
  private miniGameUnmount: Dispose | null = null
  private miniGameMountSequence = 0
  private teammateTimer: number | null = null
  private isDisposed = false
  private snapshot: DemoSnapshot = {
    lobbyReady: false,
    fallbacks: [],
    lastEvent: 'kernel:booted',
    lastToast: null,
    activePortalId: null,
  }

  constructor() {
    const kernel = createKernel({ initialSkinId: this.readSavedSkinId() })
    this.host = kernel.host
    this.events = kernel.events
    this.host.boot(Object.values(pluginModules).map((entry) => entry.default))
    this.applySkinTokens()
    this.cleanups.push(
      this.events.on('portal:enter', ({ portalId }) => {
        this.lobbyHandle?.pause()
        this.presence()?.setInGame(true)
        this.setSnapshot({ lastEvent: `portal:enter ${portalId}`, activePortalId: portalId })
      }),
      this.events.on('skin:changed', ({ skinId }) => {
        this.applySkinTokens()
        this.saveSkinId(skinId)
        this.setSnapshot({ lastEvent: `skin:changed ${skinId}` })
      }),
      this.events.on('ui:toast', (toast) => {
        this.setSnapshot({
          lastEvent: `ui:toast ${toast.source}`,
          lastToast: `"${toast.message}" (${toast.tone}, from ${toast.source})`,
        })
      }),
    )
  }

  getSnapshot(): DemoSnapshot {
    return this.snapshot
  }

  subscribeUi(listener: () => void): Dispose {
    this.uiListeners.add(listener)
    return () => this.uiListeners.delete(listener)
  }

  cycleSkin(): void {
    const { skins, skinId } = this.host.getState()
    const skinIds = Object.keys(skins)
    if (skinIds.length > 1) {
      this.host.setSkin(skinIds[(skinIds.indexOf(skinId) + 1) % skinIds.length])
    }
  }

  mountLobby(container: HTMLElement): Dispose {
    const mountId = this.lobbyMountSequence + 1
    this.lobbyMountSequence = mountId
    this.unmountLobby()
    void this.loadEngine().then((bundle) => {
      if (!this.isDisposed && this.lobbyMountSequence === mountId) {
        this.startLobby(container, bundle)
      }
    })
    return () => {
      if (this.lobbyMountSequence === mountId) {
        this.lobbyMountSequence += 1
        this.unmountLobby()
      }
    }
  }

  mountMiniGame(container: HTMLElement): void {
    const mountId = this.miniGameMountSequence + 1
    this.miniGameMountSequence = mountId
    this.miniGameUnmount?.()
    this.miniGameUnmount = null
    void this.loadEngine().then((bundle) => {
      if (
        this.isDisposed ||
        this.miniGameMountSequence !== mountId ||
        this.snapshot.activePortalId === null
      ) {
        return
      }
      const game = this.buildStarGame(bundle.phaser, bundle.kit)
      this.miniGameUnmount = game.mount(
        container,
        this.buildGameRuntime(this.snapshot.activePortalId),
      )
    })
  }

  closeMiniGame(): void {
    if (this.snapshot.activePortalId === null) {
      return
    }
    this.miniGameMountSequence += 1
    this.miniGameUnmount?.()
    this.miniGameUnmount = null
    this.setSnapshot({ activePortalId: null })
    this.lobbyHandle?.resume()
    this.presence()?.setInGame(false)
  }

  dispose(): void {
    if (this.isDisposed) {
      return
    }
    this.isDisposed = true
    this.miniGameMountSequence += 1
    this.miniGameUnmount?.()
    this.unmountLobby()
    this.cleanups.splice(0).forEach((cleanup) => cleanup())
    this.host.dispose()
    this.uiListeners.clear()
  }

  private unmountLobby(): void {
    if (this.teammateTimer !== null) {
      window.clearInterval(this.teammateTimer)
      this.teammateTimer = null
    }
    this.lobbyInput?.destroy()
    this.lobbyInput = null
    this.lobbyUnmount?.()
    this.lobbyUnmount = null
    this.lobbyHandle = null
  }

  private loadEngine(): Promise<EngineBundle> {
    if (this.enginePromise === null) {
      this.enginePromise = Promise.all([
        import('phaser'),
        import('@/engine/kit.ts'),
        import('@/engine/world.ts'),
        import('@/engine/interpolation.ts'),
        import('@/engine/scenes/LobbyScene.ts'),
      ]).then(([phaser, kit, world, motion, lobbyScene]) => ({
        phaser: phaser.default,
        kit,
        world,
        motion,
        lobbyScene,
      }))
    }
    return this.enginePromise
  }

  private startLobby(container: HTMLElement, bundle: EngineBundle): void {
    const activeSkin = this.activeSkin()
    const fallbackSkin = this.host.getState().skins[DEMO.defaultSkin] ?? activeSkin
    const world = new bundle.world.World(DEMO_MAP)
    const localMotion = new bundle.motion.LocalMotion(world, world.spawn)
    const remoteMotion = new bundle.motion.RemoteMotion({
      x: 5,
      y: 4,
      f: 'right',
      m: true,
      t: Date.now(),
    })

    this.cleanups.push(
      localMotion.onStep((tile) => {
        const portal = world.portalAt(tile.x, tile.y)
        if (portal && this.snapshot.activePortalId === null) {
          this.events.emit('portal:enter', { portalId: portal.id })
        }
      }),
    )

    let throwCount = 0
    const scene = new bundle.lobbyScene.LobbyScene({
      world,
      theme: activeSkin.lobby,
      fallbackTheme: fallbackSkin.lobby,
      tileSize: DEMO.tileSize,
      avatarPresets: { default: { asset: 'avatar-default' } },
      onThemeFallback: (fallbacks) => this.setSnapshot({ fallbacks }),
      onPointerDown: (tile) => {
        const origin = localMotion.state
        scene.spawnProjectile({
          ownerId: 'local',
          kind: PROJECTILE_KINDS[throwCount++ % PROJECTILE_KINDS.length],
          x: origin.px,
          y: origin.py,
          angleDeg: Math.round(
            (Math.atan2(tile.y - origin.py, tile.x - origin.px) * 180) / Math.PI,
          ),
        })
      },
      onProjectileHit: (entityId, kind) => scene.playReaction(entityId, kind),
      onFrame: (deltaMs) => {
        if (this.lobbyInput === null) {
          this.lobbyInput = new bundle.kit.DirectionInput(scene)
          this.cleanups.push(
            this.lobbyInput.onPress('t', () => {
              if (this.snapshot.activePortalId === null) {
                this.cycleSkin()
              }
            }),
          )
          this.setSnapshot({ lobbyReady: true })
        }
        localMotion.setDirection(this.lobbyInput.direction())
        const localState = localMotion.update(deltaMs)
        this.presence()?.publishPosition({
          ...localMotion.tile,
          f: localState.facing,
          m: localState.moving,
          t: 0,
        })
        scene.setEntities([
          {
            id: 'local',
            spec: { presetId: 'default' },
            motion: localState,
            label: 'You',
            isSelf: true,
          },
          {
            id: 'teammate',
            spec: { presetId: 'default', tint: '#fbbf24', pattern: 'stripes' },
            motion: remoteMotion.update(deltaMs),
            label: 'Alex (5Hz)',
            online: true,
            bubble: 'Click anywhere to throw!',
          },
          {
            id: 'away',
            spec: { presetId: 'default', tint: '#a78bfa' },
            motion: { px: 13, py: 5, facing: 'down', moving: false, frame: 0 },
            label: 'Sam',
            online: false,
          },
        ])
      },
    })

    const mountSurface = bundle.kit.mountPhaser<undefined>({
      label: 'T3 Gather lobby. Use Arrow keys or WASD to move, T to switch themes.',
      background: activeSkin.lobby.background,
      scenes: () => [scene],
      onReady: (handle) => {
        this.lobbyHandle = handle
      },
    })
    this.lobbyUnmount = mountSurface(container, undefined)

    let teammateX = 5
    let direction = 1
    this.teammateTimer = window.setInterval(() => {
      if (this.snapshot.activePortalId !== null) {
        return
      }
      teammateX += direction
      if (teammateX >= 9 || teammateX <= 5) {
        direction *= -1
      }
      remoteMotion.push({
        x: teammateX,
        y: 4,
        f: direction > 0 ? 'right' : 'left',
        m: true,
        t: Date.now(),
      })
    }, DEMO.teammateTickMs)

    let appliedSkinId = activeSkin.id
    this.cleanups.push(
      this.host.subscribe((state) => {
        if (state.skinId === appliedSkinId || !state.skins[state.skinId]) {
          return
        }
        appliedSkinId = state.skinId
        this.setSnapshot({ fallbacks: [] })
        void scene.setTheme(state.skins[state.skinId].lobby)
      }),
    )
  }

  private buildStarGame(phaser: typeof Phaser, kit: typeof KitModule): GameModule {
    const loader = new kit.AssetLoader()
    const avatarAsset = this.activeSkin().lobby.manifest.assets['avatar-default']
    const manifest: AssetManifest = {
      assets: {
        star: { kind: 'svg', url: STAR_SVG, width: 40, height: 40 },
        ...(avatarAsset ? { avatar: avatarAsset } : {}),
      },
    }

    class StarCatchScene extends phaser.Scene {
      private score = 0
      private vx = 110
      private vy = 85
      private scoreText: Phaser.GameObjects.Text | null = null
      private star: Phaser.GameObjects.Image | null = null
      private domTag: Phaser.GameObjects.DOMElement | null = null
      private tagNode: HTMLDivElement | null = null

      constructor(private readonly runtime: GameRuntimeContext) {
        super({ key: DEMO.starGameId })
      }
      preload(): void {
        loader.queueManifest(this, manifest, { namespace: DEMO.starNamespace })
      }
      create(): void {
        const { width, height } = this.scale
        const starRef = loader.resolveRef({ asset: 'star' }, DEMO.starNamespace)
        const avatarRef = manifest.assets.avatar
          ? loader.resolveRef({ asset: 'avatar' }, DEMO.starNamespace)
          : null
        if (avatarRef && 'texture' in avatarRef) {
          this.add.image(44, height - 44, avatarRef.texture).setDisplaySize(48, 48)
        }
        this.scoreText = this.add.text(16, 14, 'Stars: 0', { fontSize: '18px', color: '#f8fafc' })
        this.star = this.add
          .image(width / 2, height / 2, 'texture' in starRef ? starRef.texture : '')
          .setDisplaySize(44, 44)
          .setInteractive({ useHandCursor: true })
          .on('pointerdown', () => this.collectStar())
        this.tagNode = document.createElement('div')
        this.tagNode.className = 'demo-star-tag'
        this.tagNode.textContent = 'Catch me!'
        this.domTag = this.add.dom(width / 2, height / 2 - 34, this.tagNode)
        this.events.once('shutdown', () => loader.unloadNamespace(this, DEMO.starNamespace))
      }
      update(_time: number, deltaMs: number): void {
        if (!this.star || !this.domTag) {
          return
        }
        const dt = Math.min(deltaMs, 100) / 1000
        let x = this.star.x + this.vx * dt
        let y = this.star.y + this.vy * dt
        if (x < 42 || x > this.scale.width - 42) {
          this.vx *= -1
          x = Math.max(42, Math.min(this.scale.width - 42, x))
        }
        if (y < 66 || y > this.scale.height - 42) {
          this.vy *= -1
          y = Math.max(66, Math.min(this.scale.height - 42, y))
        }
        this.star.setPosition(x, y)
        this.domTag.setPosition(x, y - 34)
      }
      private collectStar(): void {
        this.score += 1
        this.scoreText?.setText(`Stars: ${this.score}`)
        if (this.tagNode) {
          this.tagNode.textContent = `Star #${this.score + 1}`
        }
        const x = 56 + Math.random() * Math.max(40, this.scale.width - 112)
        const y = 76 + Math.random() * Math.max(40, this.scale.height - 132)
        this.star?.setPosition(x, y)
        this.domTag?.setPosition(x, y - 34)
        if (this.score % DEMO.toastEvery === 0) {
          this.runtime.actions.toast('5 stars!', { tone: 'success' })
        }
      }
    }

    return {
      mount: kit.mountPhaser<GameRuntimeContext>({
        label: 'Star Catch mini-game. Click stars to score; press Escape to close.',
        background: '#0f172a',
        dom: true,
        scenes: (runtime) => [new StarCatchScene(runtime)],
      }),
    }
  }

  private buildGameRuntime(portalId: string): GameRuntimeContext {
    return {
      me: { uid: 'local', displayName: 'You', avatar: { presetId: 'default' } },
      teammates: { get: () => [], subscribe: () => () => {} },
      location: { gameId: DEMO.starGameId, roomId: portalId },
      now: () => Date.now(),
      openRoom: () => {
        throw new Error('Demo mini-game has no synced room')
      },
      events: this.events,
      actions: {
        exit: () => this.closeMiniGame(),
        visit: () => {},
        invite: async () => {},
        chat: () => {},
        toast: (message, options) => this.host.toast(DEMO.starGameId, message, options),
      },
      channel: createEventBus<NoChannel>(),
    }
  }

  private presence(): PresencePort | undefined {
    return firebaseBackend.status === 'ready' ? firebaseBackend.session.get()?.presence : undefined
  }

  private activeSkin() {
    const { skins, skinId } = this.host.getState()
    return skins[skinId] ?? Object.values(skins)[0]
  }

  private applySkinTokens(): void {
    for (const [token, value] of Object.entries(this.activeSkin().tokens)) {
      document.documentElement.style.setProperty(token, value)
    }
  }

  private readSavedSkinId(): string {
    try {
      return window.localStorage.getItem(DEMO.skinKey) ?? DEMO.defaultSkin
    } catch {
      return DEMO.defaultSkin
    }
  }

  private saveSkinId(skinId: string): void {
    try {
      window.localStorage.setItem(DEMO.skinKey, skinId)
    } catch {
      return
    }
  }

  private setSnapshot(partial: Partial<DemoSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...partial }
    this.uiListeners.forEach((listener) => listener())
  }
}

// eslint-disable-next-line react-refresh/only-export-components
const FirebaseSession = ({ backend }: { backend: FirebaseBackend }) => {
  const auth = useSyncExternalStore(backend.auth.subscribe, backend.auth.get)
  const session = useSyncExternalStore(backend.session.subscribe, backend.session.get)
  const subscribeRoster = useCallback(
    (listener: () => void) => session?.presence.roster.subscribe(listener) ?? (() => {}),
    [session],
  )
  const roster = useSyncExternalStore(
    subscribeRoster,
    () => session?.presence.roster.get() ?? EMPTY_ROSTER,
  )
  const signedIn = auth.status === 'signed-in'
  const onlineCount = Object.values(roster).filter((entry) => entry.online).length

  return (
    <>
      <dl className="demo-list">
        <div className="demo-row">
          <dt>firebase:</dt>
          <dd data-testid="firebase-status">
            {backend.mode} · {auth.status}
            {signedIn ? ` (${auth.access})` : ''}
          </dd>
        </div>
        <div className="demo-row">
          <dt>online:</dt>
          <dd>{onlineCount}</dd>
        </div>
        {auth.error && (
          <div className="demo-row">
            <dt>auth error:</dt>
            <dd>{auth.error}</dd>
          </div>
        )}
      </dl>
      <button
        type="button"
        className="demo-btn"
        onClick={() => void (signedIn ? backend.auth.signOut() : backend.auth.signInWithGoogle())}
      >
        {signedIn ? 'Sign out' : 'Sign in with Google'}
      </button>
    </>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
const DemoApp = ({ controller }: { controller: DemoController }) => {
  const lobbyRef = useRef<HTMLDivElement>(null)
  const overlayRef = useRef<HTMLDivElement>(null)
  const skinCount = useStore(controller.host, (state) => Object.keys(state.skins).length)
  const skinId = useStore(controller.host, (state) => state.skinId)
  const [snapshot, setSnapshot] = useState(() => controller.getSnapshot())

  useEffect(() => controller.subscribeUi(() => setSnapshot(controller.getSnapshot())), [controller])
  useEffect(() => {
    if (!lobbyRef.current) {
      return
    }
    return controller.mountLobby(lobbyRef.current)
  }, [controller])
  useEffect(() => {
    if (snapshot.activePortalId === null || !overlayRef.current) {
      return
    }
    controller.mountMiniGame(overlayRef.current)
    const onEscape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        controller.closeMiniGame()
      }
    }
    window.addEventListener('keydown', onEscape)
    return () => window.removeEventListener('keydown', onEscape)
  }, [controller, snapshot.activePortalId])

  return (
    <div className="demo-root">
      <div
        ref={lobbyRef}
        className="demo-stage"
        data-testid="lobby-stage"
        data-lobby-ready={snapshot.lobbyReady ? 'true' : 'false'}
      />
      <aside className="demo-panel" data-testid="status-panel">
        <div className="demo-panel-header">
          <h1 className="demo-panel-title">Kernel</h1>
          <button type="button" className="demo-btn" onClick={() => controller.cycleSkin()}>
            Switch (T)
          </button>
        </div>
        <dl className="demo-list">
          <div className="demo-row">
            <dt>plugins:</dt>
            <dd>{skinCount} skins</dd>
          </div>
          <div className="demo-row">
            <dt>skin:</dt>
            <dd data-testid="active-skin">{skinId}</dd>
          </div>
          <div className="demo-row">
            <dt>fallbacks:</dt>
            <dd>{snapshot.fallbacks.length > 0 ? snapshot.fallbacks.join(', ') : 'none'}</dd>
          </div>
          <div className="demo-row">
            <dt>last event:</dt>
            <dd data-testid="last-event">{snapshot.lastEvent}</dd>
          </div>
          <div className="demo-row">
            <dt>toast:</dt>
            <dd className="demo-toast-value" data-testid="last-toast">
              {snapshot.lastToast ?? 'none'}
            </dd>
          </div>
        </dl>
        {firebaseBackend.status === 'ready' ? (
          <FirebaseSession backend={firebaseBackend} />
        ) : (
          <p data-testid="firebase-status">firebase: not configured</p>
        )}
        <input
          type="text"
          placeholder="Focus test (keys stay here)"
          aria-label="Focus test input"
          className="demo-input"
        />
      </aside>
      {snapshot.activePortalId !== null && (
        <div className="demo-overlay" data-testid="minigame-overlay">
          <div className="demo-card">
            <header className="demo-card-header">
              <span>Star Catch ({snapshot.activePortalId})</span>
              <button type="button" className="demo-btn" onClick={() => controller.closeMiniGame()}>
                Close (Esc)
              </button>
            </header>
            <div ref={overlayRef} className="demo-card-stage" />
          </div>
        </div>
      )}
    </div>
  )
}

const demoController = new DemoController()
const reactRoot = createRoot(document.getElementById('root')!)
reactRoot.render(
  <StrictMode>
    <DemoApp controller={demoController} />
  </StrictMode>,
)

import.meta.hot?.dispose(() => {
  demoController.dispose()
  void (firebaseBackend.status === 'ready' ? firebaseBackend.dispose() : undefined)
  reactRoot.unmount()
})
