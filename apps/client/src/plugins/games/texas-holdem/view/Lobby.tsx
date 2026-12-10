import { useState } from 'react'
import { MAX_SEATS } from '@/plugins/games/texas-holdem/model/constants.ts'
import type { Blinds } from '@/plugins/games/texas-holdem/model/table.dto.ts'
import { seatedCount } from '@/plugins/games/texas-holdem/model/table.reducer.ts'
import type { TableSlot } from './holdem.hooks.ts'
import { OpenTableForm } from './OpenTableForm.tsx'

interface LobbyProps {
  uid: string
  defaultName: string
  slots: TableSlot[] | null
  coins: number | null | undefined
  busy: boolean
  error: string
  onOpen(tableId: string, options: { name: string; blinds: Blinds; buyIn: number }): void
  onEnter(tableId: string): void
}

const SlotRow = ({
  slot,
  uid,
  onEnter,
  onStartOpen,
}: {
  slot: TableSlot
  uid: string
  onEnter(): void
  onStartOpen(): void
}) => {
  const { table } = slot
  const count = seatedCount(table)
  if (slot.error) {
    return (
      <li className="holdem-slot">
        <span>{slot.id}</span>
        <span className="holdem-error">{slot.error}</span>
      </li>
    )
  }
  if (!table || count === 0) {
    return (
      <li className="holdem-slot">
        <span className="holdem-slot-name">Empty table</span>
        <button type="button" onClick={onStartOpen}>
          Open table
        </button>
      </li>
    )
  }
  const mine = table.seats.find((seat) => seat?.uid === uid)
  return (
    <li className="holdem-slot">
      <span className="holdem-slot-name">{table.name}</span>
      <span>
        Blinds {table.blinds.small}/{table.blinds.big} · {count}/{MAX_SEATS} players
      </span>
      <button type="button" onClick={onEnter}>
        {mine ? `Return (${mine.stack} chips)` : 'Watch or join'}
      </button>
    </li>
  )
}

const Lobby = ({ uid, defaultName, slots, coins, busy, error, onOpen, onEnter }: LobbyProps) => {
  const [opening, setOpening] = useState<string | null>(null)
  return (
    <div className="holdem-lobby">
      <header className="holdem-heading">
        <div>
          <h3>Texas Hold'em</h3>
          <p className="holdem-hint">
            Play with your farm coins. Up to {MAX_SEATS} players per table.
          </p>
        </div>
        <p className="holdem-coins" role="status">
          {coins === undefined
            ? 'Farm coins: …'
            : coins === null
              ? 'No farm yet'
              : `Farm coins: ${coins} 🪙`}
        </p>
      </header>
      {coins === null && (
        <p className="holdem-notice">
          Open the Farm once to get your starting coins, then come back.
        </p>
      )}
      {error && (
        <p className="holdem-error" role="alert">
          {error}
        </p>
      )}
      {opening ? (
        <OpenTableForm
          defaultName={defaultName}
          coins={coins}
          busy={busy}
          onOpen={(options) => onOpen(opening, options)}
          onCancel={() => setOpening(null)}
        />
      ) : (
        <ul className="holdem-slots" aria-label="Poker tables">
          {slots === null && <li className="holdem-slot">Loading tables…</li>}
          {slots?.map((slot) => (
            <SlotRow
              key={slot.id}
              slot={slot}
              uid={uid}
              onEnter={() => onEnter(slot.id)}
              onStartOpen={() => setOpening(slot.id)}
            />
          ))}
        </ul>
      )}
      <p className="holdem-hint">
        Cards are locked and shuffled by every player's own browser, so nobody can see your cards
        until you show them. Coins leave your farm when you sit down and come back when you leave.
      </p>
    </div>
  )
}

export { Lobby }
