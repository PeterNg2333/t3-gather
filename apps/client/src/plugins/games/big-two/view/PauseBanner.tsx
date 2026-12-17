import type { TableState } from '@/plugins/games/big-two/model/table.dto.ts'
import { formatClock, nameFor } from './big-two-view.helper.ts'

interface PauseBannerProps {
  table: TableState
  clock: number
  uid: string
  busy: boolean
  onResume(): void
}

const PauseBanner = ({ table, clock, uid, busy, onResume }: PauseBannerProps) => {
  const pause = table.pause
  if (!pause) return null
  const names = pause.dropped.map((dropped) => nameFor(table, dropped)).join(', ')
  return (
    <section className="big-two-pause" role="alert" aria-label="Game paused">
      <strong>
        Paused — waiting for {names} ({formatClock(pause.resumeBy - clock)})
      </strong>
      <p className="big-two-hint">
        Turn timers are stopped. If {names} {pause.dropped.length > 1 ? 'do' : 'does'} not return
        before the countdown ends, the room ends and everyone collects their coins.
      </p>
      {pause.dropped.includes(uid) && (
        <button type="button" disabled={busy} onClick={onResume}>
          Resume game
        </button>
      )}
    </section>
  )
}

export { PauseBanner }
