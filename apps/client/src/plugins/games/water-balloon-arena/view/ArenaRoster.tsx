import type { ArenaFrame, Seat } from '@/plugins/games/water-balloon-arena/model/arena.dto.ts'
import { TEAM_NAMES } from '@/plugins/games/water-balloon-arena/model/constants.ts'

type Player = ArenaFrame['players'][number]

const statusLabel = (pawn: Player) => {
  if (pawn.status === 'ready') return TEAM_NAMES[pawn.team]
  return pawn.status === 'out' ? 'Out' : 'Trapped'
}

const RosterRow = ({ seat, frame, uid }: { seat: Seat; frame: ArenaFrame | null; uid: string }) => {
  const pawn = frame?.players.find((player) => player.uid === seat.uid)
  return (
    <li>
      {pawn && (
        <span className="water-arena-number" data-team={pawn.team}>
          {(frame?.players.indexOf(pawn) ?? 0) + 1}
        </span>
      )}
      <span className="water-arena-name">
        {seat.name}
        {seat.uid === uid ? ' (you)' : ''}
      </span>
      {pawn && <span className="water-arena-status">{statusLabel(pawn)}</span>}
    </li>
  )
}

const ArenaRoster = ({
  seats,
  frame,
  uid,
}: {
  seats: readonly Seat[]
  frame: ArenaFrame | null
  uid: string
}) => (
  <div className="water-arena-roster">
    <h4>
      Players <span>{seats.length}/4</span>
    </h4>
    {seats.length ? (
      <ul>
        {seats.map((seat) => (
          <RosterRow key={seat.uid} seat={seat} frame={frame} uid={uid} />
        ))}
      </ul>
    ) : (
      <p>Nobody has joined yet.</p>
    )}
  </div>
)

const ArenaHelp = () => (
  <details>
    <summary>How to play</summary>
    <p>
      Move while the other players move. Drop a balloon and get clear before it bursts in four
      directions.
    </p>
    <p>Break wooden crates and walk over a dropped power-up to collect it.</p>
    <p>
      Touch a trapped teammate to free them, or a trapped opponent to eliminate them. A trap also
      expires after a few seconds.
    </p>
    <p>The last team standing wins. Keep the arena open while you play.</p>
  </details>
)

export { ArenaHelp, ArenaRoster }
