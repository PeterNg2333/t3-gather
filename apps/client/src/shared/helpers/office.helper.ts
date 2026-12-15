import {
  DESK_SIGN_PRESETS,
  FOOT_VOTE_ZONES,
  OFFICE_LIMITS,
  type DeskSign,
  type KudosEntry,
  type OfficeRoulette,
  type PomodoroState,
} from '@/shared/data/office.dto.ts'
import type { GridPosition, Uid } from '@/shared/types.ts'

interface TileRect {
  x: number
  y: number
  w: number
  h: number
}

interface ParsedPlaceLink {
  name?: string
  openRiceUrl?: string
  mapsUrl?: string
}

interface FootVoteEntity {
  id: Uid
  x: number
  y: number
  inGame?: boolean
}

interface FootVoteTally {
  votersA: Uid[]
  votersB: Uid[]
  countA: number
  countB: number
}

interface KudosLeader {
  uid: Uid
  count: number
}

const OPENRICE_HOST = /^([a-z0-9-]+\.)?openrice\.com$/i
const GOOGLE_MAPS_HOST = /^((www\.|maps\.)?google\.com|maps\.app\.goo\.gl)$/i

const parseSafeExternalUrl = (raw: string, kind: 'openrice' | 'maps'): URL | null => {
  const trimmed = raw.trim()
  if (!trimmed || trimmed.length > OFFICE_LIMITS.urlMax) return null
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return null
  }
  if (parsed.protocol !== 'https:') return null
  if (kind === 'openrice') return OPENRICE_HOST.test(parsed.hostname) ? parsed : null
  if (!GOOGLE_MAPS_HOST.test(parsed.hostname)) return null
  if (parsed.hostname.toLowerCase() === 'maps.app.goo.gl') return parsed
  return parsed.pathname.startsWith('/maps') ? parsed : null
}

const isSafeExternalUrl = (raw: string, kind: 'openrice' | 'maps'): boolean =>
  parseSafeExternalUrl(raw, kind) !== null

const cleanExtractedName = (raw: string): string | undefined => {
  try {
    const decoded = decodeURIComponent(raw.replace(/\+/g, ' '))
      .replace(/[-_]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    if (!decoded) return undefined
    return decoded.slice(0, OFFICE_LIMITS.placeNameMax)
  } catch {
    const fallback = raw
      .replace(/[-_+]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    return fallback ? fallback.slice(0, OFFICE_LIMITS.placeNameMax) : undefined
  }
}

const parseRestaurantFromUrl = (raw: string): ParsedPlaceLink => {
  const trimmed = raw.trim()
  const openRice = parseSafeExternalUrl(trimmed, 'openrice')
  if (openRice) {
    const match = openRice.pathname.match(/\/r-([^/]+?)(?:-r\d+)?\/?$/i)
    const name = match?.[1] ? cleanExtractedName(match[1]) : undefined
    return { openRiceUrl: trimmed, ...(name ? { name } : {}) }
  }
  const maps = parseSafeExternalUrl(trimmed, 'maps')
  if (!maps) return {}
  const placeMatch = maps.pathname.match(/\/maps\/place\/([^/@]+)/i)
  const rawName =
    placeMatch?.[1] ?? maps.searchParams.get('q') ?? maps.searchParams.get('query') ?? ''
  const name = rawName ? cleanExtractedName(rawName) : undefined
  return { mapsUrl: trimmed, ...(name ? { name } : {}) }
}

const buildOpenRiceUrl = (name: string, directUrl?: string): string => {
  if (directUrl && isSafeExternalUrl(directUrl, 'openrice')) return directUrl
  return `https://www.openrice.com/en/hongkong/restaurants?what=${encodeURIComponent(name.trim())}`
}

const buildGoogleMapsUrl = (name: string, district: string, directUrl?: string): string => {
  if (directUrl && isSafeExternalUrl(directUrl, 'maps')) return directUrl
  const area = district.trim() || 'Hong Kong'
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name.trim()} ${area}`)}`
}

const hashSeed = (input: string): number => {
  let hash = 2166136261
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0) % 2_147_483_647
}

const computeRouletteWinner = (seed: number, itemCount: number): number => {
  if (itemCount <= 1) return 0
  const mixed = Math.imul((seed ^ 0x9e3779b9) >>> 0, 2654435761) >>> 0
  return mixed % itemCount
}

const computeRouletteStopAngle = (seed: number, itemCount: number, winnerIndex: number): number => {
  if (itemCount <= 0) return 0
  const sliceDeg = 360 / itemCount
  const jitter = ((seed % 60) - 30) / 100
  const centerDeg = (winnerIndex + 0.5 + jitter * 0.5) * sliceDeg
  const spins = 5 + (seed % 3)
  return spins * 360 + ((360 - centerDeg) % 360)
}

const activeCrownUid = (roulette: OfficeRoulette | null, nowMs: number): Uid | null => {
  if (!roulette || roulette.mode !== 'team') return null
  if (nowMs - roulette.startedAt > OFFICE_LIMITS.crownDurationMs) return null
  return roulette.items[roulette.winnerIndex]?.uid ?? null
}

const inTileRect = (point: GridPosition, rect: TileRect): boolean => {
  const tx = Math.round(point.x)
  const ty = Math.round(point.y)
  return tx >= rect.x && tx < rect.x + rect.w && ty >= rect.y && ty < rect.y + rect.h
}

const tallyFootVotes = (entities: readonly FootVoteEntity[]): FootVoteTally => {
  const votersA: Uid[] = []
  const votersB: Uid[] = []
  for (const entity of entities) {
    if (entity.inGame) continue
    if (inTileRect(entity, FOOT_VOTE_ZONES.zoneA)) votersA.push(entity.id)
    else if (inTileRect(entity, FOOT_VOTE_ZONES.zoneB)) votersB.push(entity.id)
  }
  return { votersA, votersB, countA: votersA.length, countB: votersB.length }
}

const formatDeskSign = (
  sign: DeskSign | null | undefined,
): { emoji: string; text: string } | null => {
  if (!sign) return null
  const preset = DESK_SIGN_PRESETS.find((item) => item.id === sign.presetId)
  if (!preset) return null
  const customText = sign.label?.trim()
  if (sign.presetId === 'custom') {
    return customText ? { emoji: preset.emoji, text: customText } : null
  }
  return { emoji: preset.emoji, text: customText || preset.label }
}

const weeklyKudosLeaderboard = (
  entries: readonly KudosEntry[],
  nowMs: number,
): readonly KudosLeader[] => {
  const cutoff = nowMs - 7 * 24 * 60 * 60 * 1000
  const counts = new Map<Uid, number>()
  for (const entry of entries) {
    if (entry.createdAt < cutoff) continue
    counts.set(entry.toUid, (counts.get(entry.toUid) ?? 0) + 1)
  }
  return [...counts.entries()]
    .map(([uid, count]) => ({ uid, count }))
    .sort((first, second) => second.count - first.count || first.uid.localeCompare(second.uid))
}

const formatCountdown = (remainingMs: number): string => {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

const formatPomodoroBadge = (
  pomodoro: PomodoroState | null,
  seatCount: number,
  nowMs: number,
): string | null => {
  if (!pomodoro || pomodoro.status === 'idle') {
    return seatCount > 0 ? `🍅 ${seatCount}` : null
  }
  const remaining = pomodoro.endsAt - nowMs
  if (remaining <= 0) return seatCount > 0 ? `🍅 ${seatCount} · Done` : null
  const icon = pomodoro.status === 'focus' ? '🍅' : '☕'
  return `${icon} ${seatCount} · ${formatCountdown(remaining)}`
}

export {
  activeCrownUid,
  buildGoogleMapsUrl,
  buildOpenRiceUrl,
  computeRouletteStopAngle,
  computeRouletteWinner,
  formatCountdown,
  formatDeskSign,
  formatPomodoroBadge,
  hashSeed,
  inTileRect,
  isSafeExternalUrl,
  parseRestaurantFromUrl,
  tallyFootVotes,
  weeklyKudosLeaderboard,
}
export type { FootVoteEntity, FootVoteTally, KudosLeader, ParsedPlaceLink, TileRect }
