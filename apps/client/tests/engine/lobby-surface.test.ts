import { describe, expect, test, vi } from 'vitest'
import type Phaser from 'phaser'

vi.mock('phaser', () => ({
  default: { Scene: class {}, Renderer: { Events: { RESTORE_WEBGL: 'restorewebgl' } } },
}))

import { LOBBY_AMBIENT_CONFIG, LOBBY_SURFACE_CONFIG } from '@/engine/constants.ts'
import {
  extractRoundStoneZones,
  isSurfaceBlanketTile,
  isSurfaceGroundTile,
  isSurfaceSeasonActive,
} from '@/engine/scenes/lobby-surface-art.helper.ts'
import { LobbyAmbientLayer } from '@/engine/scenes/lobby-ambient.layer.ts'
import { LobbyDecorLayer } from '@/engine/scenes/lobby-decor.layer.ts'
import { LobbyScene } from '@/engine/scenes/LobbyScene.ts'
import { World } from '@/engine/world.ts'
import { drawLandscape } from '@/plugins/lobby/landscape.helper.ts'
import { floorContactReaction, floorSpeedMultiplier } from '@/plugins/lobby/lobby.helper.ts'
import { officeMap } from '@/plugins/lobby/office.map.ts'
import { CHUNK_PIXELS, paintChunk, terrainThemeSignature } from '@/plugins/lobby/terrain.helper.ts'
import type { LobbyEnvironment, LobbyTheme } from '@/shared/lobby/theme.dto.ts'
import {
  attachFakePhaserRuntime,
  createEntity,
  createStubLoader,
  createTheme,
  fn,
  type FakeObject,
} from './lobby-scene.fixture.ts'

const WINTER_ENV: LobbyEnvironment = {
  seasonOverride: 'winter',
  hideMeadowBlades: true,
  terrain: { waterTint: '#4f8db8', freezeNearshore: true },
  surface: {
    palette: {
      base: '#ebf4fc',
      shadow: '#b0cce8',
      trailWall: '#8eaeda',
      trailFloor: '#d0e0f3',
      trailRim: '#f4f9ff',
    },
    roadDusting: { opacity: 0.72 },
    seaIce: { enabled: true },
    footprints: { enabled: true, color: '#88a9c4', puffColor: '#e8f6ff' },
    carve: { by: ['fire'], restoreBy: ['snow'] },
  },
  floorEffects: {
    'floor-grass': { speedMultiplier: 0.72 },
    'floor-river': { contactReaction: 'freeze' },
  },
  weather: { shape: 'dot', density: 40 },
  treeMap: {
    tree: 'tree-winter',
    'cherry-tree': 'tree-snow-pine',
    'tree-ginkgo': 'tree-snow-pine',
  },
  objectTints: { bamboo: '#daf0ff' },
  landmarkLights: {
    palette: ['#ffd166', '#ff5964', '#4ade80'],
    replaceFountainSpray: true,
    treeAssets: ['cherry-tree', 'tree-ginkgo'],
  },
}

const RAIN_ENV: LobbyEnvironment = {
  floorEffects: {
    'floor-grass': { speedMultiplier: 0.85, contactReaction: 'wet' },
    'floor-river': { contactReaction: 'burn' },
  },
  weather: {
    shape: 'streak',
    density: 32,
    windX: -0.08,
    fallSpeed: 0.36,
    splashColor: '#cfe8ff',
    atmosphere: { tint: '#1e3a5f', opacity: 0.14, pulse: 0.02 },
  },
}

const imagesByTexture = (scene: LobbyScene, texture: string): FakeObject[] => {
  const calls = (
    scene.add.image as unknown as {
      mock: { calls: unknown[][]; results: { value: FakeObject }[] }
    }
  ).mock
  return calls.results
    .map((result, index) => ({ result: result.value, key: calls.calls[index]?.[2] }))
    .filter((entry) => entry.key === texture)
    .map((entry) => entry.result)
}

const canvasByPrefix = (scene: LobbyScene, prefix: string): FakeObject => {
  const createCanvasMock = scene.textures.createCanvas as unknown as {
    mock: { calls: unknown[][]; results: { value: FakeObject }[] }
  }
  const index = createCanvasMock.mock.calls.findIndex((args) => String(args[0]).startsWith(prefix))
  expect(index).toBeGreaterThanOrEqual(0)
  return createCanvasMock.mock.results[index].value
}

const wasShown = (item: FakeObject): boolean =>
  fn(item, 'setVisible').mock.calls.some((args) => args[0] === true)

describe(
  'Generic declarative theme surface, weather, terrain, and floor effects',
  { timeout: 15_000 },
  () => {
    test('renders palette-driven surface, road dusting from chunks, footprints, and carve trenches', () => {
      const world = new World(officeMap())
      const theme: LobbyTheme = { ...createTheme('christmas', '#dcebf5'), environment: WINTER_ENV }
      const scene = new LobbyScene({ world, theme, fallbackTheme: theme }, createStubLoader())
      const runtime = attachFakePhaserRuntime(scene)
      const layer = new LobbyAmbientLayer(scene, world, 32)
      const chunks = [
        {
          asset: { asset: 'chunk-plaza' },
          x: 19,
          y: 14,
          w: 10,
          h: 10,
          clip: [{ x: 1.92, y: 1.92, w: 6.16, h: 6.16, radius: 3.08 }],
        },
      ]

      expect(extractRoundStoneZones(chunks)).toEqual([{ cx: 24, cy: 19, radius: 3.15 }])

      layer.render([], WINTER_ENV, chunks)
      const createCanvasMock = scene.textures.createCanvas as unknown as {
        mock: { calls: unknown[][]; results: { value: FakeObject }[] }
      }
      const canvasKeys = createCanvasMock.mock.calls.map((args) => String(args[0]))
      expect(canvasKeys.some((k) => k.startsWith('lobby:surface-ground-'))).toBe(true)
      expect(canvasKeys.some((k) => k.startsWith('lobby:surface-road-'))).toBe(true)
      expect(canvasKeys.some((k) => k.startsWith('lobby:surface-ice-'))).toBe(true)

      const footprints = imagesByTexture(scene, LOBBY_SURFACE_CONFIG.textures.footprint)
      const puffs = imagesByTexture(scene, LOBBY_SURFACE_CONFIG.textures.puff)
      const dots = imagesByTexture(scene, LOBBY_AMBIENT_CONFIG.weatherTextures.dot)
      expect(footprints).toHaveLength(LOBBY_SURFACE_CONFIG.footprintPoolSize)
      expect(dots).toHaveLength(40)

      const indoorWalker = createEntity('indoor', 8, 5, {
        motion: { px: 8, py: 5, facing: 'right', moving: true, frame: 1 },
      })
      layer.update(16, [indoorWalker])
      indoorWalker.motion.px = 9.2
      layer.update(16, [indoorWalker])
      expect(footprints.filter(wasShown)).toHaveLength(0)

      const outdoorWalker = createEntity('outdoor', 5, 25, {
        motion: { px: 5, py: 25, facing: 'right', moving: true, frame: 1 },
      })
      layer.update(16, [outdoorWalker])
      outdoorWalker.motion.px = 5.6
      layer.update(16, [outdoorWalker])
      outdoorWalker.motion.px = 6.2
      layer.update(16, [outdoorWalker])
      expect(footprints.filter(wasShown).length).toBeGreaterThanOrEqual(2)
      expect(puffs.filter(wasShown).length).toBeGreaterThanOrEqual(2)

      const groundSurface = canvasByPrefix(scene, 'lobby:surface-ground-')
      const refreshBefore = fn(groundSurface, 'refresh').mock.calls.length

      layer.handleProjectile({ x: 5.5, y: 25 }, { x: 6, y: 25 }, 'water', true)
      expect(fn(groundSurface, 'refresh').mock.calls.length).toBe(refreshBefore)

      layer.handleProjectile({ x: 5.5, y: 25 }, { x: 6, y: 25 }, 'fire', true)
      expect(fn(groundSurface, 'refresh').mock.calls.length).toBeGreaterThan(refreshBefore)

      const refreshAfterFire = fn(groundSurface, 'refresh').mock.calls.length
      layer.handleProjectile({ x: 7.5, y: 5 }, { x: 8, y: 5 }, 'fire', true)
      expect(fn(groundSurface, 'refresh').mock.calls.length).toBe(refreshAfterFire)

      layer.update(LOBBY_SURFACE_CONFIG.carveLifeMs + 100, [outdoorWalker])
      layer.destroy()
      expect(runtime.ofKind('image').every((item) => item.destroyed)).toBe(true)
    })

    test('supports pooled rain streaks, ground splashes, and single-quad atmosphere filter', () => {
      const world = new World(officeMap())
      const theme: LobbyTheme = { ...createTheme('rain', '#1e3a5f'), environment: RAIN_ENV }
      const scene = new LobbyScene({ world, theme, fallbackTheme: theme }, createStubLoader())
      const runtime = attachFakePhaserRuntime(scene)
      const layer = new LobbyAmbientLayer(scene, world, 32)

      layer.render([], RAIN_ENV)
      const streaks = imagesByTexture(scene, LOBBY_AMBIENT_CONFIG.weatherTextures.streak)
      const splashes = imagesByTexture(scene, LOBBY_AMBIENT_CONFIG.weatherTextures.splash)
      expect(streaks).toHaveLength(32)
      expect(splashes).toHaveLength(LOBBY_AMBIENT_CONFIG.weatherSplashPoolSize)
      expect(runtime.ofKind('rectangle').length).toBe(1)

      layer.update(64, [])
      layer.destroy()
      expect(runtime.ofKind('image').every((item) => item.destroyed)).toBe(true)
      expect(runtime.ofKind('rectangle').every((item) => item.destroyed)).toBe(true)
    })

    test('routes projectiles, maps trees, evaluates declarative floorEffects and themed terrain', () => {
      const world = new World(officeMap())
      const baseTheme = createTheme('christmas', '#dcebf5')
      const theme: LobbyTheme = {
        ...baseTheme,
        manifest: {
          ...baseTheme.manifest,
          assets: {
            ...baseTheme.manifest.assets,
            'tree-winter': { kind: 'image', url: '/christmas/tree-winter.webp' },
            'tree-snow-pine': { kind: 'image', url: '/christmas/tree-snow-pine.webp' },
            bamboo: { kind: 'image', url: '/christmas/bamboo.webp' },
          },
        },
        objects: {
          'tree-winter': { asset: 'tree-winter' },
          'tree-snow-pine': { asset: 'tree-snow-pine' },
          bamboo: { asset: 'bamboo' },
        },
        environment: WINTER_ENV,
      }
      const loader = createStubLoader()
      const scene = new LobbyScene({ world, theme, fallbackTheme: theme }, loader)
      attachFakePhaserRuntime(scene)
      scene.create()

      const groundSurface = canvasByPrefix(scene, 'lobby:surface-ground-')
      const refreshBefore = fn(groundSurface, 'refresh').mock.calls.length

      scene.spawnProjectile({ ownerId: 'u1', kind: 'fire', x: 5, y: 25, angleDeg: 0 })
      scene.update(0, 60)
      expect(fn(groundSurface, 'refresh').mock.calls.length).toBeGreaterThan(refreshBefore)

      const decor = new LobbyDecorLayer(scene, world, 32, loader)
      decor.render(theme, 'theme:1', 1.5)
      const resolveCalls = (loader.resolveRef as unknown as { mock: { calls: unknown[][] } }).mock
        .calls
      const resolvedAssets = resolveCalls.map((args) => (args[0] as { asset?: string }).asset)
      expect(resolvedAssets).toContain('tree-winter')
      expect(resolvedAssets).toContain('tree-snow-pine')
      decor.destroy()

      const mockCanopy = scene.add.sprite(100, 100, 'tree')
      expect(mockCanopy as unknown as Phaser.GameObjects.Sprite).toBeDefined()
    })

    test('evaluates declarative floorEffects, non-winter surface seasons, and themed terrain switching', () => {
      const world = new World(officeMap())
      const theme: LobbyTheme = { ...createTheme('christmas', '#dcebf5'), environment: WINTER_ENV }
      const scene = new LobbyScene({ world, theme, fallbackTheme: theme }, createStubLoader())
      attachFakePhaserRuntime(scene)

      const grassMotion = {
        px: 3,
        py: 25,
        facing: 'right' as const,
        moving: true,
        frame: 1 as const,
      }
      const trailMotion = {
        px: 5,
        py: 25,
        facing: 'right' as const,
        moving: true,
        frame: 1 as const,
      }
      const riverMotion = {
        px: 33,
        py: 22,
        facing: 'right' as const,
        moving: true,
        frame: 1 as const,
      }
      expect(floorSpeedMultiplier(world, grassMotion, WINTER_ENV)).toBe(0.72)
      expect(floorSpeedMultiplier(world, trailMotion, WINTER_ENV)).toBe(1)
      expect(floorSpeedMultiplier(world, grassMotion, RAIN_ENV)).toBe(0.85)
      expect(floorContactReaction(world, riverMotion, undefined)).toBe('wet')
      expect(floorContactReaction(world, riverMotion, WINTER_ENV)).toBe('freeze')
      expect(floorContactReaction(world, riverMotion, RAIN_ENV)).toBe('burn')

      expect(terrainThemeSignature(undefined)).toBe('default')
      expect(terrainThemeSignature(WINTER_ENV)).not.toBe('default')
      const defaultPixels = new Uint8ClampedArray(CHUNK_PIXELS * CHUNK_PIXELS * 4)
      const themedPixels = new Uint8ClampedArray(CHUNK_PIXELS * CHUNK_PIXELS * 4)
      paintChunk(defaultPixels, 0, 16)
      paintChunk(themedPixels, 0, 16, { terrain: { turfColor: '#d0e4f8' } })
      expect(themedPixels[2]).toBeGreaterThan(defaultPixels[2])

      expect(
        isSurfaceSeasonActive(
          10,
          20,
          { palette: { base: '#d97706', shadow: '#92400e' } },
          { seasonOverride: 'autumn' },
        ),
      ).toBe(true)
      expect(
        isSurfaceSeasonActive(
          10,
          20,
          { palette: { base: '#ebf4fc', shadow: '#b0cce8' }, seasons: ['winter'] },
          { seasonOverride: 'autumn' },
        ),
      ).toBe(false)

      const landscape = drawLandscape(scene, 32)
      landscape.setEnvironment(WINTER_ENV)
      expect(scene.textures.exists(`lobby:terrain:${terrainThemeSignature(WINTER_ENV)}`)).toBe(true)
      landscape.setEnvironment(undefined)
    })

    test('freezes nearshore sea while excluding far sea and office interior from blanket coverage', () => {
      const defaultWorld = new World(officeMap())
      const frozenWorld = new World(officeMap({ frozenWater: true }))

      let nearshoreIceCount = 0
      let farSeaWallCount = 0
      for (let y = 1; y < frozenWorld.height - 1; y += 1) {
        for (let x = 1; x < frozenWorld.width - 1; x += 1) {
          if (frozenWorld.floorAt(x, y) === 'floor-sea-ice') {
            expect(frozenWorld.isWalkable(x, y)).toBe(true)
            expect(defaultWorld.isWalkable(x, y)).toBe(false)
            nearshoreIceCount += 1
          }
        }
      }
      for (let x = 4; x < 30; x += 1) {
        const y = frozenWorld.height - 3
        if (!frozenWorld.isWalkable(x, y)) {
          farSeaWallCount += 1
          expect(isSurfaceGroundTile(frozenWorld, x, y)).toBe(false)
          expect(isSurfaceBlanketTile(frozenWorld, x, y)).toBe(false)
        }
      }
      expect(isSurfaceBlanketTile(frozenWorld, 10, 5)).toBe(false)
      expect(isSurfaceBlanketTile(frozenWorld, 23, 11)).toBe(false)
      expect(isSurfaceBlanketTile(frozenWorld, 22, 15)).toBe(true)
      expect(isSurfaceBlanketTile(frozenWorld, 17, 16)).toBe(true)
      expect(isSurfaceBlanketTile(frozenWorld, 35, 16)).toBe(true)
      expect(nearshoreIceCount).toBeGreaterThan(20)
      expect(farSeaWallCount).toBeGreaterThan(10)
    })
  },
)
