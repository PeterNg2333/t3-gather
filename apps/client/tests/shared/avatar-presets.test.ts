import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, test } from 'vitest'
import { AvatarPresetPicker } from '@/plugins/lobby/AvatarPresetPicker.tsx'
import defaultSkin from '@/plugins/skins/default/plugin.ts'
import { AvatarSprite } from '@/shared/components/AvatarSprite.tsx'
import {
  AVATAR_PRESETS,
  AVATAR_PRESET_IDS,
  DEFAULT_AVATAR_PRESET_ID,
  avatarPresetLabel,
  normalizeAvatarPresetId,
  stripLegacyAvatarMedia,
} from '@/shared/lobby/avatar-presets.catalog.ts'

describe('avatar preset catalog and visual picker', () => {
  test('ships all eight built-in presets with unique ids and readable labels', () => {
    expect(AVATAR_PRESETS).toHaveLength(8)
    expect(AVATAR_PRESET_IDS).toEqual([
      'avatar-1',
      'avatar-2',
      'avatar-3',
      'avatar-4',
      'avatar-5',
      'avatar-6',
      'avatar-7',
      'avatar-8',
    ])
    expect(new Set(AVATAR_PRESETS.map((preset) => preset.label)).size).toBe(8)
  })

  test('normalizes legacy default and unknown preset ids safely to avatar-1', () => {
    expect(normalizeAvatarPresetId('default')).toBe(DEFAULT_AVATAR_PRESET_ID)
    expect(normalizeAvatarPresetId('')).toBe(DEFAULT_AVATAR_PRESET_ID)
    expect(normalizeAvatarPresetId('retired-avatar')).toBe(DEFAULT_AVATAR_PRESET_ID)
    expect(normalizeAvatarPresetId('avatar-2')).toBe('avatar-2')
    expect(normalizeAvatarPresetId('avatar-7')).toBe('avatar-7')
    expect(avatarPresetLabel('avatar-2')).toBe('Forest Sweater')
    expect(avatarPresetLabel('unknown-id')).toBe('unknown-id')
  })

  test('strips legacy custom image fields while keeping mount, tint, and pattern', () => {
    expect(
      stripLegacyAvatarMedia(
        {
          presetId: 'avatar-1',
          assetId: 'asset-old',
          actionAssetId: 'action-old',
          customImageUrl: 'https://example.com/old.png',
          mountAssetId: 'mount-1',
          tint: '#4f86f7',
          pattern: 'stripes',
        },
        'avatar-6',
      ),
    ).toEqual({
      presetId: 'avatar-6',
      mountAssetId: 'mount-1',
      tint: '#4f86f7',
      pattern: 'stripes',
    })
  })

  test('renders all eight sprites in the visual picker with the selected radio checked', () => {
    const html = renderToStaticMarkup(
      createElement(AvatarPresetPicker, {
        value: 'avatar-5',
        themes: [defaultSkin.lobby],
        onSelect: () => {},
      }),
    )
    expect(html).toContain('role="radiogroup"')
    for (const preset of AVATAR_PRESETS) {
      expect(html).toContain(`aria-label="${preset.label}"`)
    }
    expect(html).toContain('aria-checked="true" aria-label="Coral Sweater"')
    expect(html.match(/<img /g)?.length).toBe(8)
  })

  test('falls back cleanly when no theme art is loaded', () => {
    const html = renderToStaticMarkup(
      createElement(AvatarSprite, {
        presetId: 'avatar-2',
        themes: [undefined],
        fallbackLabel: 'Forest Sweater',
      }),
    )
    expect(html).toContain('>F<')
  })
})
