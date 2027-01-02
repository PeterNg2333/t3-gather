import { describe, expect, test } from 'vitest'
import { createKernel, defineSkin } from '@/kernel/sdk.ts'
import christmasSkin from '@/plugins/skins/christmas/plugin.ts'
import defaultSkin from '@/plugins/skins/default/plugin.ts'
import lunarNewYearSkin from '@/plugins/skins/lunar-new-year/plugin.ts'
import lunarNewYearGame from '@/plugins/games/lunar-new-year/plugin.ts'
import lunarNewYearAlert from '@/plugins/lunar-new-year-alert/plugin.ts'
import { validateManifest } from '@/shared/assets/manifest.dto.ts'
import { validateAppearanceManifest } from '@/shared/assets/appearance-package.dto.ts'
import { officeAppearance } from '@/plugins/skins/default/appearance.catalog.ts'
import { officeAppearanceAssets } from '@/plugins/skins/default/art.manifest.ts'
import { selectAppearanceFrame } from '@/shared/assets/appearance-timeline.helper.ts'
import { ThemeResolver } from '@/shared/lobby/theme.resolver.ts'

const alternateSkin = defineSkin({
  kind: 'skin',
  id: 'custom-preview',
  name: 'Custom Preview',
  tokens: {
    '--surface': '#1b1a26',
    '--surface-muted': '#2d2b3e',
    '--text': '#f8fafc',
    '--accent': '#38bdf8',
  },
  lobby: {
    tileSize: 32,
    manifest: {
      assets: {
        floor: { kind: 'svg', url: '/custom/floor.svg', width: 32, height: 32 },
        wall: { kind: 'svg', url: '/custom/wall.svg', width: 32, height: 32 },
        portal: { kind: 'svg', url: '/custom/portal.svg', width: 32, height: 32 },
      },
    },
    floor: { asset: 'floor' },
    wall: { asset: 'wall' },
    portal: { asset: 'portal' },
  },
})

describe('skin plugins', () => {
  test('official appearance selects four facings and preserves missing action fallback', () => {
    expect(Object.keys(officeAppearanceAssets).sort()).toEqual([
      'appearance-avatar-one-down',
      'appearance-avatar-one-right',
      'appearance-avatar-one-up',
    ])
    expect(defaultSkin.lobby.manifest.assets['appearance-avatar-one-down']).toBeUndefined()
    expect(selectAppearanceFrame(officeAppearance, 'walk', 'down', 0, false)?.frame).toMatchObject({
      payloadId: 'avatar-down',
      cropRect: { x: 0, y: 0 },
    })
    expect(selectAppearanceFrame(officeAppearance, 'walk', 'up', 140, false)?.frame).toMatchObject({
      payloadId: 'avatar-up',
      cropRect: { x: 32, y: 0 },
    })
    expect(
      selectAppearanceFrame(officeAppearance, 'walk', 'right', 280, false)?.frame,
    ).toMatchObject({ payloadId: 'avatar-right', cropRect: { x: 64, y: 0 } })
    expect(selectAppearanceFrame(officeAppearance, 'walk', 'left', 280, false)).toMatchObject({
      mirrored: true,
      frame: { payloadId: 'avatar-right', cropRect: { x: 64, y: 0 } },
    })
    expect(selectAppearanceFrame(officeAppearance, 'sit', 'up', 0, false)).toMatchObject({
      actionId: 'idle',
      frame: { payloadId: 'avatar-up', cropRect: { x: 32, y: 0 } },
    })
    for (const facing of ['down', 'up', 'left', 'right']) {
      expect(
        selectAppearanceFrame(officeAppearance, 'walk', facing, 0, false)?.frame,
      ).toMatchObject({
        sourceSize: { w: 32, h: 48 },
        footAnchor: { x: 16, y: 46 },
      })
    }
  })

  test('default skin resolves big-world chunks, six desk variants, and river tiles with zero problems', () => {
    const resolver = new ThemeResolver()

    expect(validateManifest(defaultSkin.lobby.manifest)).toEqual([])
    expect(validateAppearanceManifest(officeAppearance)).toEqual([])
    expect(validateManifest(alternateSkin.lobby.manifest)).toEqual([])

    const defaultResolved = resolver.resolve(defaultSkin.lobby, defaultSkin.lobby)
    expect(defaultResolved.fallbacks).toEqual([])
    expect(defaultResolved.problems).toEqual([])
    expect(defaultResolved.theme.appearancePackages?.[officeAppearance.packageId]).toEqual(
      officeAppearance,
    )
    expect(defaultResolved.theme.floors?.['floor-river']).toEqual({ asset: 'tile-meadow' })
    expect(defaultResolved.theme.floors?.['floor-bridge']).toEqual({ asset: 'tile-meadow' })
    for (const desk of [
      'desk-pc',
      'desk-design',
      'desk-boba',
      'desk-pm',
      'desk-cx',
      'desk-ultrawide',
    ]) {
      expect(defaultResolved.theme.objects?.[desk]).toEqual({ asset: desk })
    }
    expect(defaultResolved.theme.objects?.['tree-ginkgo']).toEqual({ asset: 'tree-ginkgo' })
    expect(defaultResolved.theme.objects?.['slot-water-balloon']).toEqual({
      asset: 'slot-water-balloon',
    })
    expect(defaultResolved.theme.objects?.['slot-hk-tycoon']).toEqual({
      asset: 'slot-hk-tycoon',
    })
    expect(defaultResolved.theme.objects?.['slot-fortune-shrine']).toEqual({
      asset: 'slot-fortune-shrine',
    })
    expect(defaultResolved.theme.objects?.['slot-lunar-festival']).toEqual({
      asset: 'slot-lunar-festival',
    })
    const chunkAssets = new Set(
      defaultResolved.theme.chunks?.map((chunk) =>
        'asset' in chunk.asset ? chunk.asset.asset : '',
      ),
    )
    expect([...chunkAssets].sort()).toEqual([
      'alpine-ridge',
      'bridge-stones',
      'bridge-wood',
      'chunk-arena',
      'chunk-creek-head',
      'chunk-creek-v',
      'chunk-office-bay-left',
      'chunk-office-bay-right',
      'chunk-office-cap-left',
      'chunk-office-cap-right',
      'chunk-office-center',
      'chunk-plaza',
      'chunk-road-h',
      'chunk-road-v',
      'floor-hall-hd',
    ])
    expect(defaultResolved.theme.floors?.['floor-deck']).toEqual({ asset: 'floor-hall-hd' })

    const customResolved = resolver.resolve(alternateSkin.lobby, defaultSkin.lobby)
    expect(customResolved.fallbacks).toContain('objects.desk-pc')
    expect(customResolved.fallbacks).toContain('avatars.avatar-1')
    expect(customResolved.problems).toEqual([])
  })

  test('PluginHost switches registered skins and falls back cleanly from retired skin IDs', () => {
    const { host } = createKernel({ initialSkinId: 'default' })
    host.boot([defaultSkin, alternateSkin])

    const state = host.getState()
    expect(state.failed).toEqual([])
    expect(Object.keys(state.skins)).toEqual(['default', 'custom-preview'])
    expect(state.skinId).toBe('default')

    host.setSkin('custom-preview')
    expect(host.getState().skinId).toBe('custom-preview')

    for (const retired of ['dev-night', 'pokemon']) {
      const legacyKernel = createKernel({ initialSkinId: retired })
      legacyKernel.host.boot([defaultSkin])
      expect(legacyKernel.host.getState().skinId).toBe('default')
      legacyKernel.dispose()
    }
  })

  test('temporary Christmas skin resolves snow ground, inherited chunks, and retires on 28 December', () => {
    const resolver = new ThemeResolver()
    expect(validateManifest(christmasSkin.lobby.manifest)).toEqual([])

    const resolved = resolver.resolve(christmasSkin.lobby, defaultSkin.lobby)
    expect(resolved.problems).toEqual([])
    expect(validateManifest(resolved.theme.manifest)).toEqual([])
    expect(resolved.theme.floors?.['floor-grass']).toEqual({ asset: 'tile-snow' })
    expect(resolved.theme.floors?.['floor-carpet']).toEqual({ asset: 'fallback.floor-carpet' })
    expect(resolved.theme.objects?.['plaza-fountain']).toEqual({ asset: 'christmas-plaza-tree' })
    expect(resolved.theme.objects?.['tree-snow-pine']).toEqual({ asset: 'tree-snow-pine' })
    expect(resolved.theme.objects?.['flower-planter']).toEqual({ asset: 'christmas-snowman' })
    expect(resolved.theme.chunks?.length).toBe(defaultSkin.lobby.chunks?.length)
    expect(resolved.theme.environment).toMatchObject({
      seasonOverride: 'winter',
      hideMeadowBlades: true,
      terrain: { waterTint: '#4f8db8', freezeNearshore: true },
      surface: {
        roadDusting: { opacity: 0.72 },
        seaIce: { enabled: true },
        footprints: { enabled: true },
        carve: { by: ['fire'], restoreBy: ['snow'] },
      },
      floorEffects: {
        'floor-grass': { speedMultiplier: 0.72 },
        'floor-river': { contactReaction: 'freeze' },
      },
      weather: { shape: 'dot', density: 96 },
    })

    const activeKernel = createKernel({
      initialSkinId: null,
      now: () => Date.parse('2026-12-27T23:59:59+08:00'),
    })
    activeKernel.host.boot([defaultSkin, christmasSkin])
    expect(Object.keys(activeKernel.host.getState().skins)).toEqual(['default', 'christmas'])
    expect(activeKernel.host.getState().skinId).toBe('christmas')
    activeKernel.dispose()

    const expiredKernel = createKernel({
      initialSkinId: 'christmas',
      now: () => Date.parse('2026-12-28T00:00:00+08:00'),
    })
    expiredKernel.host.boot([defaultSkin, christmasSkin])
    expect(Object.keys(expiredKernel.host.getState().skins)).toEqual(['default'])
    expect(expiredKernel.host.getState().skinId).toBe('default')
    expiredKernel.dispose()
  })

  test('seasonal Lunar New Year skin resolves festive assets, becomes default while active, and retires on 1 March 2027', () => {
    const resolver = new ThemeResolver()
    expect(validateManifest(lunarNewYearSkin.lobby.manifest)).toEqual([])

    const resolved = resolver.resolve(lunarNewYearSkin.lobby, defaultSkin.lobby)
    expect(resolved.problems).toEqual([])
    expect(validateManifest(resolved.theme.manifest)).toEqual([])
    expect(resolved.theme.objects?.['plaza-fountain']).toEqual({ asset: 'cny-plaza-lantern' })
    expect(resolved.theme.objects?.['cherry-tree']).toEqual({ asset: 'cny-blossom-tree' })
    expect(resolved.theme.objects?.['flower-planter']).toEqual({ asset: 'cny-lantern-planter' })
    expect(resolved.theme.objects?.['slot-lunar-festival']).toEqual({
      asset: 'slot-lunar-festival',
    })
    expect(resolved.theme.chunks?.length).toBe(defaultSkin.lobby.chunks?.length)
    expect(resolved.theme.environment).toMatchObject({
      seasonOverride: 'spring',
      weather: { shape: 'petal', density: 58 },
      landmarkLights: { replaceFountainSpray: true },
    })

    const activeKernel = createKernel({
      initialSkinId: null,
      now: () => Date.parse('2027-01-20T12:00:00+08:00'),
    })
    activeKernel.host.boot([
      lunarNewYearGame,
      lunarNewYearAlert,
      defaultSkin,
      christmasSkin,
      lunarNewYearSkin,
    ])
    expect(activeKernel.host.getState().failed).toEqual([])
    expect(Object.keys(activeKernel.host.getState().skins)).toEqual(['default', 'lunar-new-year'])
    expect(Object.keys(activeKernel.host.getState().games)).toEqual(['lunar-festival'])
    expect(activeKernel.host.getState().skinId).toBe('lunar-new-year')
    activeKernel.dispose()

    const expiredKernel = createKernel({
      initialSkinId: 'lunar-new-year',
      now: () => Date.parse('2027-03-01T00:00:00+08:00'),
    })
    expiredKernel.host.boot([defaultSkin, lunarNewYearSkin])
    expect(Object.keys(expiredKernel.host.getState().skins)).toEqual(['default'])
    expect(expiredKernel.host.getState().skinId).toBe('default')
    expiredKernel.dispose()
  })
})
