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
