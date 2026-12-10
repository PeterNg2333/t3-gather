import { describe, expect, it } from 'vitest'
import { resolveAvatarArt } from '@/shared/lobby/avatar-art.helper.ts'
import type { LobbyTheme } from '@/shared/lobby/theme.dto.ts'

const theme = (avatars: LobbyTheme['avatars'], manifest: LobbyTheme['manifest']) =>
  ({ avatars, manifest }) as LobbyTheme

const office = theme(
  { default: { asset: 'avatar-1' }, 'avatar-2': { asset: 'avatar-2' } },
  {
    assets: {
      'avatar-1': {
        kind: 'spritesheet',
        url: '/a1.png',
        frameWidth: 32,
        frameHeight: 48,
        frameCount: 12,
        filter: 'pixel',
      },
      'avatar-2': {
        kind: 'spritesheet',
        url: '/a2.png',
        frameWidth: 32,
        frameHeight: 48,
        frameCount: 12,
        filter: 'pixel',
      },
    },
  },
)

describe('resolveAvatarArt', () => {
  it('picks the walk-sheet frame that faces the requested direction', () => {
    expect(resolveAvatarArt({ presetId: 'avatar-2', tint: '#ff0000' }, 'right', [office])).toEqual({
      url: '/a2.png',
      frame: { width: 32, height: 48, index: 6 },
      flipX: false,
      pixel: true,
      tint: '#ff0000',
    })
  })

  it('falls back to the default preset and then to the next theme', () => {
    const night = theme(undefined, { assets: {} })
    expect(resolveAvatarArt({ presetId: 'avatar-9' }, 'down', [night, office])?.url).toBe('/a1.png')
  })

  it('uses the idle frame of a safe custom action sheet before any other art', () => {
    const spec = {
      presetId: 'avatar-2',
      customActionImageUrl: 'data:image/png;base64,BBBB',
      customImageUrl: 'data:image/png;base64,AAAA',
    }
    expect(resolveAvatarArt(spec, 'left', [office])).toEqual({
      url: 'data:image/png;base64,BBBB',
      frame: { width: 64, height: 64, index: 0 },
      flipX: true,
      pixel: true,
      tint: null,
    })
    expect(
      resolveAvatarArt({ ...spec, customActionImageUrl: 'javascript:alert(1)' }, 'down', [office])
        ?.url,
    ).toBe('data:image/png;base64,AAAA')
  })

  it('prefers a safe custom image and mirrors it when facing left', () => {
    const art = resolveAvatarArt(
      { presetId: 'avatar-2', customImageUrl: 'data:image/png;base64,AAAA' },
      'left',
      [office],
    )
    expect(art).toMatchObject({ url: 'data:image/png;base64,AAAA', frame: null, flipX: true })
    expect(
      resolveAvatarArt({ presetId: 'avatar-2', customImageUrl: 'javascript:alert(1)' }, 'down', [
        office,
      ])?.url,
    ).toBe('/a2.png')
  })

  it('returns null for an atlas avatar it cannot slice', () => {
    const atlas = theme(
      { default: { asset: 'hero', frame: 'idle' } },
      { assets: { hero: { kind: 'atlas', url: '/h.png', dataUrl: '/h.json' } } },
    )
    expect(resolveAvatarArt({ presetId: 'default' }, 'down', [atlas])).toBeNull()
  })
})
