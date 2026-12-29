import type { ReactNode } from 'react'
import { MAX_SEATS } from '@/plugins/games/texas-holdem/model/constants.ts'
import { seatedCount } from '@/plugins/games/texas-holdem/model/table.reducer.ts'
import type { TableSlot } from './holdem.hooks.ts'
import { initialOf } from './table-view.helper.ts'

interface TableTileProps {
  slot: TableSlot
  number: number
  uid: string
  onEnter(): void
  onStartOpen(): void
}

const Tile = ({
  name,
  open,
  details,
  children,
}: {
  name: string
  open: boolean
  details: ReactNode
  children?: ReactNode
}) => (
  <li className="holdem-slot" data-open={open}>
    <span
      className={open ? 'holdem-avatar' : 'holdem-avatar holdem-avatar-empty'}
      aria-hidden="true"
    >
      {open ? initialOf(name) : '+'}
    </span>
    <div className="holdem-slot-info">
      <span className="holdem-slot-name">{name}</span>
      {details}
    </div>
    {children}
  </li>
)

const TableTile = ({ slot, number, uid, onEnter, onStartOpen }: TableTileProps) => {
  const { table, error } = slot
  const emptyName = `Table ${number}`
  if (error) {
    return (
      <Tile name={emptyName} open={false} details={<span className="holdem-error">{error}</span>} />
    )
  }
  const count = seatedCount(table)
  if (!table || count === 0) {
    return (
      <Tile name={emptyName} open={false} details={<span className="holdem-hint">Empty</span>}>
        <button type="button" className="holdem-pill holdem-pill-mid" onClick={onStartOpen}>
          Open table
        </button>
      </Tile>
    )
  }
  const mine = table.seats.find((seat) => seat?.uid === uid)
  return (
    <Tile
      name={table.name}
      open
      details={
        <>
          <span className="holdem-slot-stake">
            Blinds {table.blinds.small}/{table.blinds.big}
          </span>
          <span className="holdem-hint">
            {count}/{MAX_SEATS} players
          </span>
        </>
      }
    >
      <button type="button" className="holdem-pill holdem-pill-mid" onClick={onEnter}>
        {mine ? `Return (${mine.stack} chips)` : 'Watch or join'}
      </button>
    </Tile>
  )
}

export { TableTile }
