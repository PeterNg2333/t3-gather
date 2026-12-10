interface Point {
  x: number
  y: number
}

interface Rect {
  x: number
  y: number
  width: number
  height: number
}

interface InterestMargins {
  enter: number
  leave: number
}

interface InterestChange<TId> {
  inView: ReadonlySet<TId>
  entered: readonly TId[]
  left: readonly TId[]
}

const NO_IDS: readonly never[] = Object.freeze([])

const assertMargins = ({ enter, leave }: InterestMargins): void => {
  if (!Number.isFinite(enter) || !Number.isFinite(leave))
    throw new RangeError('InterestTracker: margins must be finite numbers')
  if (enter < 0) throw new RangeError('InterestTracker: enter margin must not be negative')
  if (leave <= enter) throw new RangeError('InterestTracker: leave margin must exceed enter')
}

const contains = (view: Rect, point: Point, margin: number): boolean => {
  const left = Math.min(view.x, view.x + view.width) - margin
  const right = Math.max(view.x, view.x + view.width) + margin
  const top = Math.min(view.y, view.y + view.height) - margin
  const bottom = Math.max(view.y, view.y + view.height) + margin
  return point.x >= left && point.x <= right && point.y >= top && point.y <= bottom
}

class InterestTracker<TId> {
  private readonly enter: number
  private readonly leave: number
  private readonly seenAt = new Map<TId, number>()
  private epoch = 0
  private inView: ReadonlySet<TId> = new Set<TId>()

  constructor(margins: InterestMargins) {
    assertMargins(margins)
    this.enter = margins.enter
    this.leave = margins.leave
  }

  update(view: Rect, points: Iterable<readonly [TId, Point]>): InterestChange<TId> {
    const epoch = ++this.epoch
    let entered: TId[] | null = null
    let left: TId[] | null = null
    for (const [id, point] of points) {
      const stamp = this.seenAt.get(id)
      if (stamp === epoch) continue
      const wasInView = stamp !== undefined
      if (contains(view, point, wasInView ? this.leave : this.enter)) {
        this.seenAt.set(id, epoch)
        if (!wasInView) (entered ??= []).push(id)
      } else if (wasInView) {
        this.seenAt.delete(id)
        ;(left ??= []).push(id)
      }
    }
    for (const [id, stamp] of this.seenAt) {
      if (stamp === epoch) continue
      this.seenAt.delete(id)
      ;(left ??= []).push(id)
    }
    if (entered || left) this.inView = new Set(this.seenAt.keys())
    return { inView: this.inView, entered: entered ?? NO_IDS, left: left ?? NO_IDS }
  }
}

export { InterestTracker }
export type { InterestChange, InterestMargins, Point, Rect }
