import { describe, expect, test } from 'vitest'
import { resolveTheme, validateManifest, type AssetManifest, type LobbyTheme } from './assets.ts'

const manifest: AssetManifest = {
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
    'portal-1': { kind: 'image', url: '/p1.webp' },
    'portal-2': { kind: 'image', url: '/p2.webp' },
    ui: { kind: 'atlas', url: '/ui.png', dataUrl: '/ui.json' },
  },
  animations: {
    'portal-spin': { frames: { asset: 'portal', start: 0, end: 3 }, frameRate: 6, repeat: -1 },
    'portal-images': { frames: [{ asset: 'portal-1' }, { asset: 'portal-2' }], frameRate: 4 },
    'ui-blink': {
      frames: [
        { asset: 'ui', frame: 'star-on' },
        { asset: 'ui', frame: 'star-off' },
      ],
      frameRate: 2,
    },
  },
}

const fallback: LobbyTheme = {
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

describe('validateManifest', () => {
  test('accepts every resource kind and both animation styles', () => {
    expect(validateManifest(manifest)).toEqual([])
  })

  test('reports schema problems with their path', () => {
    const problems = validateManifest({
      assets: {
        'Bad Key': { kind: 'image', url: '/x.png' },
        sheet: { kind: 'spritesheet', url: '', frameWidth: 0, frameHeight: 32, frameWdith: 32 },
        odd: { kind: 'gif', url: '/x.gif' },
      },
    })
    expect(problems).toEqual(
      expect.arrayContaining([
        'manifest.assets.Bad Key: is not a valid key (lower-case letters, digits, dots, and dashes; at most 64)',
        'manifest.assets.sheet.url: must not be empty',
        'manifest.assets.sheet.frameWidth: must be greater than 0',
        'manifest.assets.sheet: has unknown key(s) "frameWdith"',
        'manifest.assets.odd.kind: must be one of svg, image, spritesheet, atlas',
      ]),
    )
  })

  test('rejects something that is not a manifest', () => {
    expect(validateManifest(null)).toEqual(['manifest: expected object'])
  })

  test('reports animation references a schema cannot see', () => {
    const problems = validateManifest({
      assets: manifest.assets,
      animations: {
        ghost: { frames: [{ asset: 'nope' }], frameRate: 4 },
        overrun: { frames: { asset: 'portal', start: 0, end: 4 }, frameRate: 6 },
        backwards: { frames: { asset: 'portal', start: 3, end: 1 }, frameRate: 6 },
        'not-a-sheet': { frames: [{ asset: 'floor', frame: 2 }], frameRate: 6 },
        'not-an-atlas': { frames: [{ asset: 'portal', frame: 'idle' }], frameRate: 6 },
      },
    })
    expect(problems).toEqual([
      'manifest.animations.ghost.frames.0: refers to missing asset "nope"',
      'manifest.animations.overrun.frames: frame 4 is outside "portal" (4 frames)',
      'manifest.animations.backwards.frames: start 3 is after end 1',
      'manifest.animations.not-a-sheet.frames.0: frame 2 needs a spritesheet, but "floor" is svg',
      'manifest.animations.not-an-atlas.frames.0: frame "idle" needs an atlas, but "portal" is spritesheet',
    ])
  })
})

describe('resolveTheme', () => {
  const complete: LobbyTheme = {
    manifest,
    tileSize: 32,
    floor: [{ asset: 'floor' }, { asset: 'wall' }],
    wall: { asset: 'wall' },
    portal: { animation: 'portal-spin' },
    nameTag: { color: '#ffffff', background: '#000000' },
  }

  test('keeps a complete theme as it is', () => {
    const { theme, fallbacks, problems } = resolveTheme(complete, fallback)
    expect(theme).toEqual(complete)
    expect(fallbacks).toEqual([])
    expect(problems).toEqual([])
  })

  test('borrows a broken item from the fallback under prefixed keys', () => {
    const { theme, fallbacks, problems } = resolveTheme(
      { ...complete, portal: { animation: 'missing' } },
      fallback,
    )
    expect(fallbacks).toEqual(['portal'])
    expect(problems).toEqual(['portal: refers to missing animation "missing"'])
    expect(theme.portal).toEqual({ animation: 'fallback.spin' })
    expect(theme.floor).toEqual(complete.floor)
    expect(theme.manifest.animations?.['fallback.spin']?.frames).toEqual({
      asset: 'fallback.sheet',
      start: 0,
      end: 3,
    })
    expect(theme.manifest.assets['fallback.sheet']).toEqual(fallback.manifest.assets.sheet)
    expect(validateManifest(theme.manifest)).toEqual([])
  })

  test('fills in missing items and replaces invalid optional ones', () => {
    const { theme, fallbacks } = resolveTheme(
      { manifest, tileSize: 0, floor: { asset: 'floor' }, background: 'red' },
      fallback,
    )
    expect(fallbacks).toEqual(['tileSize', 'wall', 'portal', 'background'])
    expect(theme.tileSize).toBe(32)
    expect(theme.wall).toEqual({ asset: 'fallback.floor' })
    expect(theme.background).toBe('#101820')
  })

  test('uses the whole fallback when the manifest is invalid', () => {
    const { theme, fallbacks } = resolveTheme({ manifest: { assets: 5 } }, fallback)
    expect(theme).toBe(fallback)
    expect(fallbacks).toEqual(['manifest', 'tileSize', 'floor', 'wall', 'portal'])
  })

  test('does not change the input', () => {
    const input = structuredClone({ ...complete, wall: { asset: 'missing' } })
    const before = structuredClone(input)
    resolveTheme(input, fallback)
    expect(input).toEqual(before)
  })
})
