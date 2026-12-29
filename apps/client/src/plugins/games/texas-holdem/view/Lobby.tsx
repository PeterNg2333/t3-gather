import { useState } from 'react'
import { MAX_SEATS } from '@/plugins/games/texas-holdem/model/constants.ts'
import type { Blinds } from '@/plugins/games/texas-holdem/model/table.dto.ts'
import type { TableSlot } from './holdem.hooks.ts'
import { OpenTableForm } from './OpenTableForm.tsx'
import { TableTile } from './TableTile.tsx'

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

const coinStatusLabel = (coins: number | null | undefined) => {
  if (coins === undefined) return 'Farm coins: …'
  if (coins === null) return 'No farm yet'
  return `Farm coins: ${coins} 🪙`
}

const Lobby = ({ uid, defaultName, slots, coins, busy, error, onOpen, onEnter }: LobbyProps) => {
  const [opening, setOpening] = useState<string | null>(null)
  return (
    <div className="holdem-lobby">
      <header className="holdem-heading">
        <div>
          <h3 className="holdem-title">Texas Hold'em</h3>
          <p className="holdem-hint">
            Play with your farm coins. Up to {MAX_SEATS} players per table.
          </p>
        </div>
        <p className="holdem-coins" role="status">
          {coinStatusLabel(coins)}
        </p>
      </header>
      <div className="holdem-surface holdem-hall">
        {coins === null && (
          <p className="holdem-panel holdem-callout">
            Open the Farm once to get your starting coins, then come back.
          </p>
        )}
        {error && (
          <p className="holdem-error" role="alert">
            {error}
          </p>
        )}
        <div className="holdem-hall-body">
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
              {slots?.map((slot, index) => (
                <TableTile
                  key={slot.id}
                  slot={slot}
                  number={index + 1}
                  uid={uid}
                  onEnter={() => onEnter(slot.id)}
                  onStartOpen={() => setOpening(slot.id)}
                />
              ))}
            </ul>
          )}
        </div>
        <p className="holdem-hint">
          Cards are locked and shuffled by every player's own browser, so nobody can see your cards
          until you show them. Coins leave your farm when you sit down and come back when you leave.
        </p>
      </div>
    </div>
  )
}

export { Lobby }
