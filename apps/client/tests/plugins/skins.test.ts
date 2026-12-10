import { describe, expect, test } from 'vitest'
import { createKernel } from '@/kernel/sdk.ts'
import defaultSkin from '@/plugins/skins/default/plugin.ts'
import devNightSkin from '@/plugins/skins/dev-night/plugin.ts'
import pokemonSkin from '@/plugins/skins/pokemon/plugin.ts'
import { validateManifest } from '@/shared/assets/manifest.dto.ts'
import { validateAppearanceManifest } from '@/shared/assets/appearance-package.dto.ts'
import { officeAppearance } from '@/plugins/skins/default/appearance.catalog.ts'
import { officeAppearanceAssets } from '@/plugins/skins/default/art.manifest.ts'
import { selectAppearanceFrame } from '@/shared/assets/appearance-timeline.helper.ts'
import { ThemeResolver } from '@/shared/lobby/theme.resolver.ts'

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

  test('skins resolve valid art with per-item default fallbacks for the night palette', () => {
    const resolver = new ThemeResolver()

    expect(validateManifest(defaultSkin.lobby.manifest)).toEqual([])
    expect(validateAppearanceManifest(officeAppearance)).toEqual([])
    expect(validateManifest(devNightSkin.lobby.manifest)).toEqual([])
    expect(validateManifest(pokemonSkin.lobby.manifest)).toEqual([])

    const defaultResolved = resolver.resolve(defaultSkin.lobby, defaultSkin.lobby)
    expect(defaultResolved.fallbacks).toEqual([])
    expect(defaultResolved.problems).toEqual([])
    expect(defaultResolved.theme.appearancePackages?.[officeAppearance.packageId]).toEqual(
      officeAppearance,
    )

    const nightResolved = resolver.resolve(devNightSkin.lobby, defaultSkin.lobby)
    expect(nightResolved.fallbacks).toContain('objects.desk-pc')
    expect(nightResolved.fallbacks).toContain('avatars.avatar-1')
    expect(nightResolved.problems).toEqual([])
    expect(resolver.resolve(pokemonSkin.lobby, defaultSkin.lobby).problems).toEqual([])
  })

  test('both skins boot cleanly in PluginHost and switch cleanly', () => {
    const { host } = createKernel({ initialSkinId: 'default' })
    host.boot([defaultSkin, devNightSkin])

    const state = host.getState()
    expect(state.failed).toEqual([])
    expect(Object.keys(state.skins)).toEqual(['default', 'dev-night'])
    expect(state.skinId).toBe('default')

    host.setSkin('dev-night')
    expect(host.getState().skinId).toBe('dev-night')
  })
})
