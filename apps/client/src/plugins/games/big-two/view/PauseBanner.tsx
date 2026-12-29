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
  const names = pause.dropped.map((dropped) => nameFor(table, dropped)).join('、')
  return (
    <section className="big-two-pause" role="alert" aria-label="牌局暫停">
      <strong>
        暫停 — 等緊 {names} 返嚟（{formatClock(pause.resumeBy - clock)}）
      </strong>
      <p className="big-two-hint">
        計時已經停低。如果 {names} 喺倒數完之前冇返嚟，就會散枱，大家可以收返啲錢。
      </p>
      {pause.dropped.includes(uid) && (
        <button type="button" className="big-two-pill" disabled={busy} onClick={onResume}>
          繼續牌局
        </button>
      )}
    </section>
  )
}

export { PauseBanner }
