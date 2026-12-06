import { describe, expect, test } from 'vitest'
import { createKernel } from '@/kernel/sdk.ts'
import defaultSkin from '@/plugins/skins/default/plugin.ts'
import devNightSkin from '@/plugins/skins/dev-night/plugin.ts'
import { validateManifest } from '@/shared/assets/manifest.dto.ts'
import { ThemeResolver } from '@/shared/lobby/theme.resolver.ts'

describe('skin plugins', () => {
  test('default and dev-night skins have valid manifests and resolve with zero fallbacks', () => {
    const resolver = new ThemeResolver()

    expect(validateManifest(defaultSkin.lobby.manifest)).toEqual([])
    expect(validateManifest(devNightSkin.lobby.manifest)).toEqual([])

    const defaultResolved = resolver.resolve(defaultSkin.lobby, defaultSkin.lobby)
    expect(defaultResolved.fallbacks).toEqual([])
    expect(defaultResolved.problems).toEqual([])

    const nightResolved = resolver.resolve(devNightSkin.lobby, defaultSkin.lobby)
    expect(nightResolved.fallbacks).toEqual([])
    expect(nightResolved.problems).toEqual([])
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
