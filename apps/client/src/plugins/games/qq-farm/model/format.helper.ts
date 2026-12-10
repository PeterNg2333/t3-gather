const formatDurationShort = (ms: number): string => {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000))
  if (totalSeconds < 60) {
    return `${totalSeconds}s`
  }
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  if (minutes < 60) {
    return seconds > 0 ? `${minutes}m ${seconds}s` : `${minutes}m`
  }
  const hours = Math.floor(minutes / 60)
  const remMinutes = minutes % 60
  return remMinutes > 0 ? `${hours}h ${remMinutes}m` : `${hours}h`
}

const formatRelativeTime = (at: number, now: number): string => {
  const diffSec = Math.max(0, Math.floor((now - at) / 1000))
  if (diffSec < 60) {
    return `${diffSec}s ago`
  }
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) {
    return `${diffMin}m ago`
  }
  return `${Math.floor(diffMin / 60)}h ago`
}

const clampSellQuantity = (raw: string, held: number): number => {
  const parsed = Math.floor(Number(raw))
  if (!Number.isFinite(parsed) || parsed < 1) return 0
  return Math.min(parsed, held)
}

export { clampSellQuantity, formatDurationShort, formatRelativeTime }
