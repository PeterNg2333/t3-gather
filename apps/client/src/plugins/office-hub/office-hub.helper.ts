import type { BellClap, OfficeBell, OfficePoll, Teammate } from '@/kernel/sdk.ts'
import { OFFICE_HUB_CONFIG } from './constants.ts'

const readStoredDistrict = (): string => {
  try {
    const saved = globalThis.localStorage?.getItem(OFFICE_HUB_CONFIG.storageKeys.lunchDistrict)
    const trimmed = saved?.trim()
    return trimmed ? trimmed : OFFICE_HUB_CONFIG.defaultLunchDistrict
  } catch {
    return OFFICE_HUB_CONFIG.defaultLunchDistrict
  }
}

const writeStoredDistrict = (district: string): void => {
  try {
    const clean = district.trim() || OFFICE_HUB_CONFIG.defaultLunchDistrict
    globalThis.localStorage?.setItem(OFFICE_HUB_CONFIG.storageKeys.lunchDistrict, clean)
  } catch {
    return
  }
}

const formatRelativeTime = (epochMs: number, nowMs: number): string => {
  const diffSec = Math.max(0, Math.floor((nowMs - epochMs) / 1000))
  if (diffSec < 10) return 'just now'
  if (diffSec < 60) return `${diffSec}s ago`
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  const diffDay = Math.floor(diffHr / 24)
  return `${diffDay}d ago`
}

const computeBellClapTotal = (
  bell: OfficeBell | null,
  claps: Readonly<Record<string, BellClap>>,
): number => {
  if (!bell) return 0
  let total = 0
  for (const clap of Object.values(claps)) {
    if (clap.bellId === bell.id) {
      total += clap.count
    }
  }
  return total
}

const isBellBannerActive = (bell: OfficeBell | null, nowMs: number): boolean => {
  if (!bell) return false
  return nowMs - bell.rungAt <= OFFICE_HUB_CONFIG.bellBannerDurationMs
}

const isPollActive = (poll: OfficePoll | null, nowMs: number): boolean => {
  if (!poll) return false
  return poll.endsAt > nowMs
}

const pickRandomItems = <TItem>(items: readonly TItem[], maxCount: number): TItem[] => {
  const copy = [...items]
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1))
    const temp = copy[index]
    copy[index] = copy[swapIndex] as TItem
    copy[swapIndex] = temp as TItem
  }
  return copy.slice(0, Math.max(0, maxCount))
}

const resolveTeammateName = (team: readonly Teammate[], uid: string): string => {
  return team.find((member) => member.uid === uid)?.displayName ?? uid
}

const polarPoint = (
  cx: number,
  cy: number,
  radius: number,
  angleDeg: number,
): { x: number; y: number } => {
  const rad = ((angleDeg - 90) * Math.PI) / 180
  return {
    x: cx + radius * Math.cos(rad),
    y: cy + radius * Math.sin(rad),
  }
}

const describeWheelSlice = (
  cx: number,
  cy: number,
  radius: number,
  startDeg: number,
  endDeg: number,
): string => {
  const start = polarPoint(cx, cy, radius, startDeg)
  const end = polarPoint(cx, cy, radius, endDeg)
  const largeArc = endDeg - startDeg > 180 ? 1 : 0
  return `M ${cx} ${cy} L ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${radius} ${radius} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)} Z`
}

const truncateLabel = (text: string, maxChars: number): string => {
  const trimmed = text.trim()
  if (trimmed.length <= maxChars) return trimmed
  return `${trimmed.slice(0, Math.max(1, maxChars - 1))}…`
}

export {
  computeBellClapTotal,
  describeWheelSlice,
  formatRelativeTime,
  isBellBannerActive,
  isPollActive,
  pickRandomItems,
  readStoredDistrict,
  resolveTeammateName,
  truncateLabel,
  writeStoredDistrict,
}
