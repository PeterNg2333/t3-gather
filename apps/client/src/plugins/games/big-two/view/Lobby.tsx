import { useState } from 'react'
import {
  DEFAULT_OPTIONS,
  DEFAULT_POINT_VALUE,
  MAX_SEATS,
} from '@/plugins/games/big-two/model/constants.ts'
import { isActive, seatedCount } from '@/plugins/games/big-two/model/table.reducer.ts'
import type { TableSlot } from './big-two.hooks.ts'
import { buyInLabels, tableStateLabel, unclaimedFor } from './big-two-view.helper.ts'
import { OpenRoomForm } from './OpenRoomForm.tsx'
import { RulesTab } from './RulesTab.tsx'

interface LobbyProps {
  uid: string
  defaultName: string
  slots: TableSlot[] | null
  coins: number | null | undefined
  busy: boolean
  error: string
  onOpen(tableId: string, options: { name: string; pointValue: number; buyIn: number }): void
  onEnter(tableId: string): void
  onCollect(tableId: string): void
}

const SlotRow = ({
  slot,
  uid,
  busy,
  onEnter,
  onStartOpen,
  onCollect,
}: {
  slot: TableSlot
  uid: string
  busy: boolean
  onEnter(): void
  onStartOpen(): void
  onCollect(): void
}) => {
  const { table } = slot
  if (slot.error) {
    return (
      <li className="big-two-slot">
        <span>{slot.id}</span>
        <span className="big-two-error">{slot.error}</span>
      </li>
    )
  }
  const mine = table?.seats.find((seat) => seat?.uid === uid)
  const amount = unclaimedFor(table, uid)
  const active = isActive(table)
  if (!active) {
    return (
      <li className="big-two-slot">
        <span className="big-two-slot-name">
          {table && tableStateLabel(table) === 'Ended' ? `${table.name} (ended)` : 'Empty table'}
        </span>
        <span className="big-two-hint">{tableStateLabel(table)}</span>
        <div className="big-two-row">
          {amount > 0 && (
            <button type="button" disabled={busy} onClick={onCollect}>
              Collect {amount} coins
            </button>
          )}
          <button type="button" disabled={busy} onClick={onStartOpen}>
            Open room
          </button>
        </div>
      </li>
    )
  }
  const count = seatedCount(table)
  const range = table ? buyInLabels(table) : null
  return (
    <li className="big-two-slot">
      <span className="big-two-slot-name">{table?.name}</span>
      <span>
        {table ? `Point value ${table.pointValue} coins` : ''}
        {range ? ` · Buy-in ${range.min}–${range.max} coins` : ''}
      </span>
      <span>
        {count}/{MAX_SEATS} players · {tableStateLabel(table)}
      </span>
      <div className="big-two-row">
        {amount > 0 && (
          <button type="button" disabled={busy} onClick={onCollect}>
            Collect {amount} coins
          </button>
        )}
        <button type="button" onClick={onEnter}>
          {mine ? `Return (${mine.stack} coins)` : 'Watch or join'}
        </button>
      </div>
    </li>
  )
}

const coinStatusLabel = (coins: number | null | undefined) => {
  if (coins === undefined) return 'Farm coins: …'
  if (coins === null) return 'No farm yet'
  return `Farm coins: ${coins} 🪙`
}

const Lobby = ({
  uid,
  defaultName,
  slots,
  coins,
  busy,
  error,
  onOpen,
  onEnter,
  onCollect,
}: LobbyProps) => {
  const [opening, setOpening] = useState<string | null>(null)
  const [tab, setTab] = useState<'tables' | 'rules'>('tables')
  const renderBody = () => {
    if (tab === 'rules') {
      return <RulesTab pointValue={DEFAULT_POINT_VALUE} options={DEFAULT_OPTIONS} />
    }
    if (opening) {
      return (
        <OpenRoomForm
          defaultName={defaultName}
          coins={coins}
          busy={busy}
          onOpen={(options) => onOpen(opening, options)}
          onCancel={() => setOpening(null)}
        />
      )
    }
    return (
      <ul className="big-two-slots" aria-label="Big Two tables">
        {slots === null && <li className="big-two-slot">Loading tables…</li>}
        {slots?.map((slot) => (
          <SlotRow
            key={slot.id}
            slot={slot}
            uid={uid}
            busy={busy}
            onEnter={() => onEnter(slot.id)}
            onStartOpen={() => setOpening(slot.id)}
            onCollect={() => onCollect(slot.id)}
          />
        ))}
      </ul>
    )
  }
  return (
    <div className="big-two-lobby">
      <header className="big-two-heading">
        <div>
          <h3>鋤大D Big Two</h3>
          <p className="big-two-hint">
            Play with your farm coins. Up to {MAX_SEATS} players per table.
          </p>
        </div>
        <p className="big-two-coins" role="status">
          {coinStatusLabel(coins)}
        </p>
      </header>
      <nav className="big-two-tabs" aria-label="Lobby tabs">
        <button type="button" aria-pressed={tab === 'tables'} onClick={() => setTab('tables')}>
          Tables
        </button>
        <button type="button" aria-pressed={tab === 'rules'} onClick={() => setTab('rules')}>
          Rules
        </button>
      </nav>
      {coins === null && (
        <p className="big-two-notice">
          Open the Farm once to get your starting coins, then come back.
        </p>
      )}
      {error && (
        <p className="big-two-error" role="alert">
          {error}
        </p>
      )}
      {renderBody()}
      <p className="big-two-hint">
        Coins move from your farm to your table stack when you sit down. Cards are locked and
        shuffled by every player’s browser, and every play is checked when a game ends.
      </p>
    </div>
  )
}

export { Lobby }
