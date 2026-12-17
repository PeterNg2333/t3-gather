interface DropWatch {
  observe(now: number, seated: readonly string[], isPresent: (uid: string) => boolean): string[]
  nextDue(): number | null
}

const createDropWatch = (graceMs: number): DropWatch => {
  const absentSince = new Map<string, number>()
  const reported = new Set<string>()

  const observe = (now: number, seated: readonly string[], isPresent: (uid: string) => boolean) => {
    const seatedSet = new Set(seated)
    for (const uid of [...absentSince.keys()]) {
      if (!seatedSet.has(uid) || isPresent(uid)) {
        absentSince.delete(uid)
        reported.delete(uid)
      }
    }
    const dropped: string[] = []
    for (const uid of seated) {
      if (isPresent(uid)) continue
      const since = absentSince.get(uid)
      if (since === undefined) {
        absentSince.set(uid, now)
      } else if (!reported.has(uid) && now - since >= graceMs) {
        reported.add(uid)
        dropped.push(uid)
      }
    }
    return dropped
  }

  const nextDue = (): number | null => {
    let earliest: number | null = null
    for (const [uid, since] of absentSince) {
      if (reported.has(uid)) continue
      const due = since + graceMs
      if (earliest === null || due < earliest) earliest = due
    }
    return earliest
  }

  return { observe, nextDue }
}

export { createDropWatch }
export type { DropWatch }
