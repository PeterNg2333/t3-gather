import {
  OFFICE_RADIO_MAX_TITLE_CHARS,
  OFFICE_RADIO_YOUTUBE_ID_PATTERN,
  OFFICE_RADIO_YOUTUBE_ORIGIN,
} from './constants.ts'

const ALLOWED_YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
  'www.youtube-nocookie.com',
])

type ParsedYouTubeLink =
  { ok: true; videoId: string; defaultTitle: string } | { ok: false; error: string }

const extractVideoIdFromUrl = (parsed: URL): string | null => {
  const host = parsed.hostname.toLowerCase()
  if (!ALLOWED_YOUTUBE_HOSTS.has(host)) return null
  if (host === 'youtu.be') {
    const first = parsed.pathname.split('/').filter(Boolean)[0] ?? ''
    return OFFICE_RADIO_YOUTUBE_ID_PATTERN.test(first) ? first : null
  }
  const queryId = parsed.searchParams.get('v') ?? ''
  if (OFFICE_RADIO_YOUTUBE_ID_PATTERN.test(queryId)) return queryId
  const segments = parsed.pathname.split('/').filter(Boolean)
  if (
    segments.length >= 2 &&
    (segments[0] === 'embed' || segments[0] === 'shorts' || segments[0] === 'live')
  ) {
    const candidate = segments[1] ?? ''
    return OFFICE_RADIO_YOUTUBE_ID_PATTERN.test(candidate) ? candidate : null
  }
  return null
}

const cleanTrackTitle = (rawTitle: string, fallback: string): string => {
  const trimmed = rawTitle.replace(/\s+/g, ' ').trim()
  if (!trimmed) return fallback
  return trimmed.slice(0, OFFICE_RADIO_MAX_TITLE_CHARS)
}

const parseYouTubeTrackUrl = (rawUrl: string): ParsedYouTubeLink => {
  const trimmed = rawUrl.trim()
  if (!trimmed) {
    return { ok: false, error: 'Paste a YouTube or YouTube Music link first.' }
  }
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return { ok: false, error: 'Please paste a full https:// YouTube or YouTube Music URL.' }
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'Only http(s) YouTube or YouTube Music links are allowed.' }
  }
  const videoId = extractVideoIdFromUrl(parsed)
  if (!videoId) {
    return { ok: false, error: 'Could not find a valid YouTube video ID in that link.' }
  }
  const isMusic = parsed.hostname.toLowerCase() === 'music.youtube.com'
  const labelPrefix = isMusic ? 'YT Music' : 'YouTube'
  return { ok: true, videoId, defaultTitle: `${labelPrefix} · ${videoId}` }
}

const buildYouTubeEmbedUrl = (videoId: string, pageOrigin: string): string => {
  if (!OFFICE_RADIO_YOUTUBE_ID_PATTERN.test(videoId)) return ''
  const params = new URLSearchParams({
    autoplay: '1',
    enablejsapi: '1',
    rel: '0',
    playsinline: '1',
  })
  if (pageOrigin.startsWith('http://') || pageOrigin.startsWith('https://')) {
    params.set('origin', pageOrigin)
  }
  return `${OFFICE_RADIO_YOUTUBE_ORIGIN}/embed/${videoId}?${params.toString()}`
}

export { buildYouTubeEmbedUrl, cleanTrackTitle, parseYouTubeTrackUrl }
export type { ParsedYouTubeLink }
