import { describe, expect, it } from 'vitest'
import {
  buildYouTubeEmbedUrl,
  cleanTrackTitle,
  parseYouTubeTrackUrl,
} from '@/plugins/games/office-radio/radio-url.helper.ts'

describe('office-radio YouTube URL parsing', () => {
  it('parses standard YouTube, YouTube Music, youtu.be, and shorts links', () => {
    expect(parseYouTubeTrackUrl('https://www.youtube.com/watch?v=jfKfPfyJRdk')).toEqual({
      ok: true,
      videoId: 'jfKfPfyJRdk',
      defaultTitle: 'YouTube · jfKfPfyJRdk',
    })
    expect(parseYouTubeTrackUrl('https://music.youtube.com/watch?v=5qap5aO4i9A&list=RD1')).toEqual({
      ok: true,
      videoId: '5qap5aO4i9A',
      defaultTitle: 'YT Music · 5qap5aO4i9A',
    })
    expect(parseYouTubeTrackUrl('https://youtu.be/dQw4w9WgXcQ?t=42')).toEqual({
      ok: true,
      videoId: 'dQw4w9WgXcQ',
      defaultTitle: 'YouTube · dQw4w9WgXcQ',
    })
    expect(parseYouTubeTrackUrl('https://www.youtube.com/shorts/abcdefghijk')).toEqual({
      ok: true,
      videoId: 'abcdefghijk',
      defaultTitle: 'YouTube · abcdefghijk',
    })
  })

  it('rejects empty, javascript:, non-YouTube, and malformed links', () => {
    expect(parseYouTubeTrackUrl('   ').ok).toBe(false)
    expect(parseYouTubeTrackUrl('javascript:alert(1)').ok).toBe(false)
    expect(parseYouTubeTrackUrl('https://example.com/watch?v=jfKfPfyJRdk').ok).toBe(false)
    expect(parseYouTubeTrackUrl('https://youtube.com/watch?v=short').ok).toBe(false)
    expect(parseYouTubeTrackUrl('not-a-url').ok).toBe(false)
  })

  it('builds safe youtube-nocookie embed URLs and rejects invalid IDs', () => {
    const url = buildYouTubeEmbedUrl('jfKfPfyJRdk', 'https://gather.example.com')
    expect(url).toContain('https://www.youtube-nocookie.com/embed/jfKfPfyJRdk?')
    expect(url).toContain('enablejsapi=1')
    expect(url).toContain('origin=https%3A%2F%2Fgather.example.com')
    expect(buildYouTubeEmbedUrl('../bad', 'https://gather.example.com')).toBe('')
  })

  it('cleans and caps custom track titles', () => {
    expect(cleanTrackTitle('   ', 'Fallback')).toBe('Fallback')
    expect(cleanTrackTitle('  City   Pop  ', 'Fallback')).toBe('City Pop')
    expect(cleanTrackTitle('a'.repeat(120), 'Fallback')).toHaveLength(80)
  })
})
