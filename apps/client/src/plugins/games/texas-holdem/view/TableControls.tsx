import type { TableState } from '@/plugins/games/texas-holdem/model/table.dto.ts'
import type { TableSession } from '@/plugins/games/texas-holdem/session/table-session.service.ts'

interface TableControlsProps {
  table: TableState
  uid: string
  busy: boolean
  canDeal: boolean
  canLeave: boolean
  session: TableSession | null
  onLeave(): void
}

const TableControls = ({
  table,
  uid,
  busy,
  canDeal,
  canLeave,
  session,
  onLeave,
}: TableControlsProps) => {
  const seat = table.seats.find((current) => current?.uid === uid)
  const host = table.hostUid === uid
  return (
    <section className="holdem-row holdem-controls" aria-label="Table controls">
      {host && !table.running && (
        <button
          type="button"
          className="holdem-pill holdem-pill-mid"
          disabled={busy || !canDeal}
          onClick={() => void session?.deal()}
        >
          Deal
        </button>
      )}
      {host && table.running && (
        <button
          type="button"
          className="holdem-pill holdem-pill-quiet holdem-pill-mid"
          disabled={busy}
          onClick={() => void session?.setRunning(false)}
        >
          Pause after this hand
        </button>
      )}
      {seat && (
        <button
          type="button"
          className="holdem-pill holdem-pill-quiet holdem-pill-mid"
          disabled={busy}
          onClick={() => void session?.sitOut(!seat.sittingOut)}
        >
          {seat.sittingOut ? "I'm back" : 'Sit out next hand'}
        </button>
      )}
      <button
        type="button"
        className="holdem-pill holdem-pill-quiet holdem-pill-mid"
        disabled={busy || !canLeave}
        onClick={onLeave}
      >
        Leave and cash out {seat ? `${seat.stack} coins` : ''}
      </button>
      {host && !table.running && !canDeal && (
        <p className="holdem-hint">Two players with chips are needed to deal.</p>
      )}
    </section>
  )
}

export { TableControls }
