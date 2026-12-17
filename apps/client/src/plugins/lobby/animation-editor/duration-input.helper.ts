import type { AssignedExtraFrame, AssignedFrame } from './creator-draft.contract.ts'

const changeDurationDraft = (
  raw: string,
  min: number,
  max: number,
): { draft: string; commit: number | null } => {
  const trimmed = raw.trim()
  if (/^\d+$/.test(trimmed)) {
    const parsed = Number(trimmed)
    if (Number.isInteger(parsed) && parsed >= min && parsed <= max) {
      return { draft: raw, commit: parsed }
    }
  }
  return { draft: raw, commit: null }
}

const commitDurationDraft = (
  draft: string | null,
  current: number,
  min: number,
  max: number,
): number | null => {
  if (draft === null) return null
  const trimmed = draft.trim()
  if (!/^\d+$/.test(trimmed)) return null
  const clamped = Math.min(max, Math.max(min, Number(trimmed)))
  return clamped !== current ? clamped : null
}

const applyFrameDuration = (
  frames: readonly AssignedFrame[],
  extra: readonly AssignedExtraFrame[] | undefined,
  baseIndex: number,
  layer: 'base' | 'extra',
  value: number,
): { frames: AssignedFrame[]; extra?: AssignedExtraFrame[] } | null => {
  const frame = frames[baseIndex]
  if (!frame || !Number.isInteger(value)) return null
  if (layer === 'extra') {
    if (!extra || value < 1 || value >= frame.durationMs) return null
    const nextExtra = [...extra]
    nextExtra[baseIndex] = { ...nextExtra[baseIndex], splitAtMs: value }
    return { frames: [...frames], extra: nextExtra }
  }
  if (value < 50 || value > 1000) return null
  const nextFrames = [...frames]
  nextFrames[baseIndex] = { ...frame, durationMs: value }
  const nextExtra = extra?.map((item, index) =>
    index === baseIndex && item.splitAtMs >= value
      ? { ...item, splitAtMs: Math.max(1, Math.floor(value / 2)) }
      : item,
  )
  return { frames: nextFrames, extra: nextExtra }
}

export { applyFrameDuration, changeDurationDraft, commitDurationDraft }
