import { BOARD_SIZE, MAX_SEATS } from '@/plugins/games/texas-holdem/model/constants.ts'
import type { TableState } from '@/plugins/games/texas-holdem/model/table.dto.ts'
import { PlayingCard } from './PlayingCard.tsx'
import { SeatCard } from './SeatCard.tsx'
import { mySeat, potLabel } from './table-view.helper.ts'

interface PokerTableProps {
  table: TableState
  uid: string
  myCards: number[] | null
  canSit: boolean
  onSit(seat: number): void
}

const Board = ({ table }: { table: TableState }) => {
  const board = table.hand?.board ?? []
  return (
    <div className="holdem-felt">
      <p className="holdem-pot">Total pot: {potLabel(table.hand)}</p>
      <div className="holdem-board" aria-label="Board cards">
        {Array.from({ length: BOARD_SIZE }, (_, index) =>
          index < board.length ? (
            <PlayingCard key={index} card={board[index]} />
          ) : (
            <span key={index} className="holdem-card holdem-card-slot" aria-hidden="true" />
          ),
        )}
      </div>
      <p className="holdem-felt-name">{table.name}</p>
    </div>
  )
}

const PokerTable = ({ table, uid, myCards, canSit, onSit }: PokerTableProps) => {
  const offset = Math.max(0, mySeat(table, uid))
  return (
    <div className="holdem-surface holdem-stage">
      <Board table={table} />
      <ul className="holdem-seats" aria-label="Seats">
        {table.seats.map((seat, index) => (
          <SeatCard
            key={index}
            index={index}
            position={(index - offset + MAX_SEATS) % MAX_SEATS}
            seat={seat}
            hand={table.hand}
            isMe={seat?.uid === uid}
            myCards={seat?.uid === uid ? myCards : null}
            canSit={canSit}
            onSit={() => onSit(index)}
          />
        ))}
      </ul>
    </div>
  )
}

export { PokerTable }
