import { boardSize, gomokuState, newBoard } from '@t3-gather/shared'
import { useRoom } from '@core/use-room'
import type { GamePlugin } from '@core/engine'

const id = 'gomoku'
const emptyBoard = newBoard()

const Gomoku: GamePlugin['View'] = ({ roomId, rooms }) => {
  const room = useRoom(rooms, id, roomId)
  const parsed = gomokuState.safeParse(room.snapshot?.state)
  const state = parsed.success ? parsed.data : emptyBoard
  const full = state.board.every(Boolean)
  let status = `${state.turn} to play`
  if (state.winner) status = `${state.winner} wins`
  else if (full) status = 'Draw'

  return (
    <section aria-label="Gomoku">
      <p role="status">{room.status || status}</p>
      <div class="board">
        {state.board.map((stone, index) => {
          const row = Math.floor(index / boardSize)
          const column = index % boardSize
          return (
            <button
              key={index}
              type="button"
              class="square"
              aria-label={`Row ${row + 1}, column ${column + 1}: ${stone ?? 'empty'}`}
              disabled={room.disabled || Boolean(stone || state.winner)}
              onClick={() => void room.send({ row, column })}
            >
              {stone && <span class={`stone ${stone}`} />}
            </button>
          )
        })}
      </div>
    </section>
  )
}

const gomokuGame = { id, label: 'Gomoku', View: Gomoku } satisfies GamePlugin

export { gomokuGame }
