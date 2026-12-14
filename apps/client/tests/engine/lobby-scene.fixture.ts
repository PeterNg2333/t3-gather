import { vi, type Mock } from 'vitest'
import { AssetLoader } from '@/engine/asset-loader.ts'
import type { LobbyScene } from '@/engine/scenes/LobbyScene.ts'
import type { LobbyEntity } from '@/engine/types.ts'
import { World } from '@/engine/world.ts'
import type { LobbyTheme } from '@/shared/lobby/theme.dto.ts'

interface FakeObject {
  kind: string
  depth: number
  x: number
  y: number
  destroyed: boolean
  [method: string]: unknown
}

const fn = (target: FakeObject, method: string): Mock => target[method] as Mock

const createFake = (kind: string, props: Record<string, unknown> = {}): FakeObject => {
  const state: FakeObject = {
    kind,
    depth: 0,
    x: 0,
    y: 0,
    destroyed: false,
    width: 40,
    height: 14,
    displayHeight: 32,
    scale: 1,
    scaleX: 1,
    scaleY: 1,
    ...props,
  }
  const proxy: FakeObject = new Proxy(state, {
    get: (target, key: string) => {
      if (key in target || key === 'then') {
        return target[key]
      }
      target[key] = vi.fn((...args: unknown[]) => {
        if (key === 'setZoom') target.zoom = args[0]
        if (key === 'setDepth') target.depth = args[0] as number
        if (key === 'setAngle') target.angle = args[0]
        if (key === 'setPosition') Object.assign(target, { x: args[0], y: args[1] })
        if (key === 'setTexture' && kind === 'sprite') target.texture = { key: args[0] }
        if (key === 'setScale')
          Object.assign(target, { scaleX: args[0], scaleY: args[1] ?? args[0] })
        if (key === 'destroy') target.destroyed = true
        return proxy
      })
      return target[key]
    },
  })
  return proxy
}

const createTheme = (prefix: string, background: `#${string}`): LobbyTheme => ({
  manifest: {
    assets: {
      floor: { kind: 'svg', url: `/${prefix}/floor.svg`, width: 32, height: 32 },
      'floor-alt': { kind: 'svg', url: `/${prefix}/floor-alt.svg`, width: 32, height: 32 },
      wall: { kind: 'svg', url: `/${prefix}/wall.svg`, width: 32, height: 32 },
      portal: {
        kind: 'spritesheet',
        url: `/${prefix}/portal.png`,
        frameWidth: 32,
        frameHeight: 32,
        frameCount: 4,
      },
      hero: { kind: 'image', url: `/${prefix}/hero.png` },
      walker: {
        kind: 'spritesheet',
        url: `/${prefix}/walker.png`,
        frameWidth: 32,
        frameHeight: 48,
        frameCount: 12,
      },
    },
    animations: {
      'portal-spin': { frames: { asset: 'portal', start: 0, end: 3 }, frameRate: 6 },
    },
  },
  tileSize: 32,
  floor: [{ asset: 'floor' }, { asset: 'floor-alt' }],
  wall: { asset: 'wall' },
  portal: { animation: 'portal-spin' },
  background,
  nameTag: { color: '#ffffff', background },
  avatars: { walker: { asset: 'walker' } },
})

const createStubLoader = (loadManifestNow = vi.fn(async () => {})) =>
  ({
    queueManifest: vi.fn(),
    createAnimations: vi.fn(),
    loadManifestNow,
    resolveRef: vi.fn((ref, namespace) => new AssetLoader().resolveRef(ref, namespace)),
    unloadNamespace: vi.fn(),
  }) as unknown as AssetLoader

const attachFakePhaserRuntime = (scene: LobbyScene) => {
  const created: FakeObject[] = []
  const frameTotals = new Map<string, number>([['theme:1:walker', 13]])
  const textureMocks = new Map<string, FakeObject>()
  const shutdownHandlers = new Set<() => void>()
  const rendererRestoreHandlers = new Set<() => void>()
  const make = (kind: string, props?: Record<string, unknown>) => {
    const fake = createFake(kind, props)
    created.push(fake)
    return fake
  }

  const camera = createFake('camera', {
    width: 64,
    height: 48,
    midPoint: { x: 32, y: 24 },
    zoom: 1,
    worldView: { x: -4096, y: -4096, width: 8192, height: 8192 },
    getWorldPoint: vi.fn((x: number, y: number) => ({ x: x * 2, y: y * 2 })),
  })
  const input = createFake('input')
  const scale = createFake('scale')
  const renderer = {
    on: vi.fn((eventName: string, handler: () => void) => {
      if (eventName === 'restorewebgl') rendererRestoreHandlers.add(handler)
    }),
    off: vi.fn((eventName: string, handler: () => void) => {
      if (eventName === 'restorewebgl') rendererRestoreHandlers.delete(handler)
    }),
  }

  Object.assign(scene, {
    game: { renderer },
    cameras: { main: camera },
    input,
    scale,
    time: { now: 0, delayedCall: vi.fn() },
    tweens: { add: vi.fn(), killTweensOf: vi.fn() },
    textures: {
      createCanvas: vi.fn((key: string, width: number, height: number) => {
        frameTotals.set(key, 1)
        const context = createFake('canvasContext', {
          createImageData: () => ({ data: new Uint8ClampedArray(width * height * 4) }),
        })
        return createFake('canvasTexture', { getContext: () => context })
      }),
      exists: vi.fn((key: string) => frameTotals.has(key)),
      remove: vi.fn((key: string) => frameTotals.delete(key)),
      get: vi.fn((key: string) => {
        let texture = textureMocks.get(key)
        if (!texture) {
          const frames = new Set<string>()
          texture = createFake('texture', {
            frameTotal: frameTotals.get(key) ?? 1,
            get: vi.fn(() => ({ width: 32, height: 32 })),
            has: vi.fn((frame: string) => frames.has(frame)),
            add: vi.fn((frame: string) => frames.add(frame)),
          })
          textureMocks.set(key, texture)
        }
        return texture
      }),
    },
    make: {
      graphics: vi.fn(() =>
        createFake('graphics', {
          generateTexture: vi.fn((key: string) => frameTotals.set(key, 1)),
        }),
      ),
    },
    add: {
      renderTexture: vi.fn(() => make('renderTexture', { texture: createFake('texture') })),
      sprite: vi.fn(() => make('sprite')),
      image: vi.fn(() => make('image')),
      text: vi.fn(() => make('text')),
      graphics: vi.fn(() => make('graphics')),
      container: vi.fn(() => make('container')),
      particles: vi.fn(() => make('particles')),
      rectangle: vi.fn(() => make('rectangle')),
    },
    events: {
      once: vi.fn((eventName: string, handler: () => void) => {
        if (eventName === 'shutdown') {
          shutdownHandlers.add(handler)
        }
      }),
    },
  })

  return {
    renderer,
    camera,
    input,
    scale,
    ofKind: (kind: string) => created.filter((item) => item.kind === kind),
    registerTexture: (key: string) => frameTotals.set(key, 1),
    textureOf: (key: string) => textureMocks.get(key),
    renderTexture: () => created.find((item) => item.kind === 'renderTexture') as FakeObject,
    triggerShutdown: () => {
      for (const handler of Array.from(shutdownHandlers)) {
        shutdownHandlers.delete(handler)
        handler()
      }
    },
    triggerRendererRestore: () => {
      for (const handler of rendererRestoreHandlers) handler()
    },
  }
}

const createWorld = () =>
  new World({
    rows: ['####', '#SA#', '####'],
    portals: { A: { id: 'farm', label: 'Farm' } },
  })

const createEntity = (
  id: string,
  px: number,
  py: number,
  extra: Partial<LobbyEntity> = {},
): LobbyEntity => ({
  id,
  spec: { presetId: 'default' },
  motion: { px, py, facing: 'down', moving: false, frame: 0 },
  label: id,
  ...extra,
})

export { fn, createTheme, createStubLoader, attachFakePhaserRuntime, createWorld, createEntity }
export type { FakeObject }
