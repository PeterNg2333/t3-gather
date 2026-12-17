import { describe, expect, test } from 'vitest'
import { validateManifest, type AssetManifest } from '@/shared/assets/manifest.dto.ts'
import type { LobbyTheme } from '@/shared/lobby/theme.dto.ts'
import { ThemeResolver } from '@/shared/lobby/theme.resolver.ts'

const validManifest: AssetManifest = {
  assets: {
    floor: { kind: 'svg', url: '/floor.svg', width: 32, height: 32 },
    wall: { kind: 'svg', url: '/wall.svg', width: 32, height: 32 },
    portal: {
      kind: 'spritesheet',
      url: '/portal.png',
      frameWidth: 32,
      frameHeight: 32,
      frameCount: 4,
      filter: 'pixel',
    },
  },
  animations: {
    'portal-spin': { frames: { asset: 'portal', start: 0, end: 3 }, frameRate: 6, repeat: -1 },
  },
}

const fallbackTheme: LobbyTheme = {
  manifest: {
    assets: {
      floor: { kind: 'svg', url: '/default/floor.svg', width: 32, height: 32 },
      sheet: {
        kind: 'spritesheet',
        url: '/default/portal.png',
        frameWidth: 32,
        frameHeight: 32,
        frameCount: 4,
      },
    },
    animations: { spin: { frames: { asset: 'sheet', start: 0, end: 3 }, frameRate: 6 } },
  },
  tileSize: 32,
  floor: { asset: 'floor' },
  wall: { asset: 'floor' },
  portal: { animation: 'spin' },
  background: '#101820',
}

describe('ThemeResolver', () => {
  const resolver = new ThemeResolver()
  const completeTheme: LobbyTheme = {
    manifest: validManifest,
    tileSize: 32,
    floor: [{ asset: 'floor' }, { asset: 'wall' }],
    wall: { asset: 'wall' },
    portal: { animation: 'portal-spin' },
    nameTag: { color: '#ffffff', background: '#000000' },
  }

  test('keeps a complete theme as it is', () => {
    const { theme, fallbacks, problems } = resolver.resolve(completeTheme, fallbackTheme)
    expect(theme).toEqual(completeTheme)
    expect(fallbacks).toEqual([])
    expect(problems).toEqual([])
  })

  test('borrows a broken item from the fallback under prefixed keys', () => {
    const { theme, fallbacks, problems } = resolver.resolve(
      { ...completeTheme, portal: { animation: 'missing' } },
      fallbackTheme,
    )

    expect(fallbacks).toEqual(['portal'])
    expect(problems).toEqual(['portal: refers to missing animation "missing"'])
    expect(theme.portal).toEqual({ animation: 'fallback.spin' })
    expect(theme.floor).toEqual(completeTheme.floor)
    expect(theme.manifest.animations?.['fallback.spin']?.frames).toEqual({
      asset: 'fallback.sheet',
      start: 0,
      end: 3,
    })
    expect(theme.manifest.assets['fallback.sheet']).toEqual(fallbackTheme.manifest.assets.sheet)
    expect(validateManifest(theme.manifest)).toEqual([])
  })

  test('fills in missing items and replaces invalid optional ones', () => {
    const { theme, fallbacks } = resolver.resolve(
      { manifest: validManifest, tileSize: 0, floor: { asset: 'floor' }, background: 'red' },
      fallbackTheme,
    )

    expect(fallbacks).toEqual(['tileSize', 'wall', 'portal', 'background'])
    expect(theme.tileSize).toBe(32)
    expect(theme.wall).toEqual({ asset: 'fallback.floor' })
    expect(theme.background).toBe('#101820')
  })

  test('uses the whole fallback when the manifest is invalid', () => {
    const { theme, fallbacks } = resolver.resolve({ manifest: { assets: 5 } }, fallbackTheme)
    expect(theme).toBe(fallbackTheme)
    expect(fallbacks).toEqual(['manifest', 'tileSize', 'floor', 'wall', 'portal'])
  })

  test('does not change the input', () => {
    const input = structuredClone({ ...completeTheme, wall: { asset: 'missing' } })
    const snapshotBefore = structuredClone(input)
    resolver.resolve(input, fallbackTheme)
    expect(input).toEqual(snapshotBefore)
  })
})

describe('ThemeResolver office art', () => {
  const resolver = new ThemeResolver()
  const officeFallback: LobbyTheme = {
    ...fallbackTheme,
    manifest: {
      ...fallbackTheme.manifest,
      assets: {
        ...fallbackTheme.manifest.assets,
        desk: { kind: 'image', url: '/default/desk.png' },
        plant: { kind: 'image', url: '/default/plant.png' },
        hero: {
          kind: 'spritesheet',
          url: '/default/hero.png',
          frameWidth: 32,
          frameHeight: 48,
          frameCount: 12,
        },
      },
    },
    wallFace: { asset: 'floor' },
    objects: { 'desk-pc': { asset: 'desk' }, 'plant-tall': { asset: 'plant' } },
    portals: { farm: { animation: 'spin' } },
    projectiles: { fire: { asset: { asset: 'sheet', frame: 1 }, color: '#ff7a1a' } },
    avatars: { 'avatar-1': { asset: 'hero' } },
    zoom: 2,
  }
  const officeTheme = {
    manifest: validManifest,
    tileSize: 32,
    floor: { asset: 'floor' },
    wall: { asset: 'wall' },
    portal: { animation: 'portal-spin' },
    floors: { carpet: { asset: 'floor' }, broken: { asset: 'nope' } },
    objects: { 'desk-pc': { asset: 'wall' }, sofa: { asset: 'missing' } },
    projectiles: {
      water: {
        asset: { asset: 'portal', frame: 2 },
        impact: { animation: 'portal-spin' },
        color: '#3ba7ff',
      },
      lava: { asset: { asset: 'portal' }, color: '#ff0000' },
    },
    avatars: {
      'avatar-2': {
        down: { asset: 'portal', frame: 0 },
        up: { asset: 'portal', frame: 1 },
        left: { asset: 'portal', frame: 2 },
        right: { asset: 'portal', frame: 3 },
      },
    },
    zoom: 2.5,
  }

  test('falls back per office item: own art, then default art, then the engine placeholder', () => {
    const { theme, fallbacks, problems } = resolver.resolve(officeTheme, officeFallback)

    expect(fallbacks).toEqual([
      'floors.broken',
      'wallFace',
      'objects.sofa',
      'objects.plant-tall',
      'portals.farm',
      'projectiles.fire',
      'avatars.avatar-1',
    ])
    expect(problems).toEqual([
      'floors.broken: refers to missing asset "nope"',
      'objects.sofa: refers to missing asset "missing"',
      'projectiles.lava: must be one of fire, water, snow',
    ])

    expect(theme.floors).toEqual({ carpet: { asset: 'floor' } })
    expect(theme.wallFace).toEqual({ asset: 'fallback.floor' })
    expect(theme.objects).toEqual({
      'desk-pc': { asset: 'wall' },
      'plant-tall': { asset: 'fallback.plant' },
    })
    expect(theme.portals).toEqual({ farm: { animation: 'fallback.spin' } })
    expect(theme.projectiles).toEqual({
      water: officeTheme.projectiles.water,
      fire: { asset: { asset: 'fallback.sheet', frame: 1 }, color: '#ff7a1a' },
    })
    expect(theme.avatars).toEqual({
      'avatar-2': officeTheme.avatars['avatar-2'],
      'avatar-1': { asset: 'fallback.hero' },
    })
    expect(theme.zoom).toBe(2.5)
    expect(validateManifest(theme.manifest)).toEqual([])
  })

  test('replaces malformed office fields and keeps a complete default skin unchanged', () => {
    const { theme, fallbacks, problems } = resolver.resolve(
      {
        ...officeTheme,
        objects: 5,
        zoom: 40,
        projectiles: { snow: { asset: { asset: 'portal' } } },
      },
      officeFallback,
    )

    expect(fallbacks).toEqual(
      expect.arrayContaining(['objects.desk-pc', 'projectiles.snow', 'zoom']),
    )
    expect(problems).toEqual(
      expect.arrayContaining([
        'objects: expected object',
        'projectiles.snow.color: must be a #rrggbb colour in lower case',
        'zoom: must be at most 6',
      ]),
    )
    expect(theme.objects).toEqual({
      'desk-pc': { asset: 'fallback.desk' },
      'plant-tall': { asset: 'fallback.plant' },
    })
    expect(theme.zoom).toBe(2)

    const selfResolved = resolver.resolve(officeFallback, officeFallback)
    expect(selfResolved.fallbacks).toEqual([])
    expect(selfResolved.theme).toEqual(officeFallback)
  })

  test('keeps valid floor chunks, drops broken ones, and does not borrow chunks onto other skins', () => {
    const chunkedFallback: LobbyTheme = {
      ...officeFallback,
      chunks: [{ asset: { asset: 'floor' }, x: 1, y: 1, w: 9, h: 5 }],
    }
    const otherSkin = resolver.resolve(
      {
        manifest: validManifest,
        tileSize: 32,
        floor: { asset: 'floor' },
        wall: { asset: 'wall' },
        portal: { animation: 'portal-spin' },
      },
      chunkedFallback,
    )
    expect(otherSkin.theme.chunks).toBeUndefined()

    const mixed = resolver.resolve(
      {
        manifest: validManifest,
        tileSize: 32,
        floor: { asset: 'floor' },
        wall: { asset: 'wall' },
        portal: { animation: 'portal-spin' },
        chunks: [
          { asset: { asset: 'floor' }, x: 11, y: 10, w: 10, h: 5 },
          { asset: { asset: 'missing-chunk' }, x: 1, y: 1, w: 9, h: 5 },
          { asset: { asset: 'floor' }, x: 0, y: 0, w: 0, h: 5 },
        ],
      },
      chunkedFallback,
    )
    expect(mixed.theme.chunks).toEqual([{ asset: { asset: 'floor' }, x: 11, y: 10, w: 10, h: 5 }])
    expect(mixed.problems).toEqual(
      expect.arrayContaining([
        'chunks.1.asset: refers to missing asset "missing-chunk"',
        expect.stringContaining('chunks.2.w'),
      ]),
    )
  })

  test('inherits fallback chunks when explicitly opted in and validates environment config', () => {
    const chunkedFallback: LobbyTheme = {
      ...officeFallback,
      chunks: [{ asset: { asset: 'floor' }, x: 1, y: 1, w: 9, h: 5 }],
    }
    const inherited = resolver.resolve(
      {
        manifest: validManifest,
        tileSize: 32,
        floor: { asset: 'floor' },
        wall: { asset: 'wall' },
        portal: { animation: 'portal-spin' },
        inheritFallbackChunks: true,
        environment: {
          seasonOverride: 'winter',
          hideMeadowBlades: true,
          terrain: { waterTint: '#4f8db8', freezeNearshore: true },
          surface: {
            palette: { base: '#ebf4fc', shadow: '#b0cce8' },
            footprints: { enabled: true },
            carve: { by: ['fire'], restoreBy: ['snow'] },
          },
          floorEffects: {
            'floor-grass': { speedMultiplier: 0.72 },
            'floor-river': { contactReaction: 'freeze' },
          },
          weather: {
            shape: 'streak',
            density: 110,
            splashColor: '#cfe8ff',
            atmosphere: { tint: '#1e3a5f', opacity: 0.14 },
          },
        },
      },
      chunkedFallback,
    )
    expect(inherited.problems).toEqual([])
    expect(inherited.theme.chunks).toEqual([
      { asset: { asset: 'fallback.floor' }, x: 1, y: 1, w: 9, h: 5 },
    ])
    expect(inherited.theme.environment).toEqual({
      seasonOverride: 'winter',
      hideMeadowBlades: true,
      terrain: { waterTint: '#4f8db8', freezeNearshore: true },
      surface: {
        palette: { base: '#ebf4fc', shadow: '#b0cce8' },
        footprints: { enabled: true },
        carve: { by: ['fire'], restoreBy: ['snow'] },
      },
      floorEffects: {
        'floor-grass': { speedMultiplier: 0.72 },
        'floor-river': { contactReaction: 'freeze' },
      },
      weather: {
        shape: 'streak',
        density: 110,
        splashColor: '#cfe8ff',
        atmosphere: { tint: '#1e3a5f', opacity: 0.14 },
      },
    })
    expect(validateManifest(inherited.theme.manifest)).toEqual([])

    const invalidEnv = resolver.resolve(
      {
        manifest: validManifest,
        tileSize: 32,
        floor: { asset: 'floor' },
        wall: { asset: 'wall' },
        portal: { animation: 'portal-spin' },
        environment: { seasonOverride: 'monsoon' },
      },
      chunkedFallback,
    )
    expect(invalidEnv.fallbacks).toContain('environment')
    expect(invalidEnv.problems.length).toBeGreaterThan(0)
  })

  test('inherits fallback official appearance packages and assets when omitted by a skin', () => {
    const appearanceFallback: LobbyTheme = {
      ...officeFallback,
      appearanceAssets: {
        'appearance-avatar-one-down': { kind: 'image', url: '/default/avatar-down.png' },
      },
      avatarActions: {
        default: {
          seated: { scaleY: 0.86, offsetY: 4 },
        },
      },
    }
    const seasonal = resolver.resolve(
      {
        manifest: validManifest,
        tileSize: 32,
        floor: { asset: 'floor' },
        wall: { asset: 'wall' },
        portal: { animation: 'portal-spin' },
      },
      appearanceFallback,
    )
    expect(seasonal.problems).toEqual([])
    expect(seasonal.theme.appearanceAssets).toEqual(appearanceFallback.appearanceAssets)
    expect(seasonal.theme.avatarActions).toEqual(appearanceFallback.avatarActions)
  })
})
