interface HazardLayout {
  countBefore: number
  slotsBefore: readonly number[]
  slot: number
}

const pastureHazardSlots = (
  count: number,
  layout?: HazardLayout,
  pending = false,
  failed = false,
): readonly number[] => {
  const safeCount = Math.max(0, Math.min(3, Number.isFinite(count) ? Math.floor(count) : 0))
  if (!layout || (!pending && !failed && safeCount >= layout.countBefore))
    return Array.from({ length: safeCount }, (_, index) => index)
  if (failed) return layout.slotsBefore.slice(0, safeCount)
  return layout.slotsBefore
    .filter((slot) => slot !== layout.slot)
    .slice(0, Math.max(0, safeCount - (pending ? 1 : 0)))
}

export { pastureHazardSlots }
export type { HazardLayout }
