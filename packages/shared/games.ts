import { z } from 'zod'

const stone = z.enum(['black', 'white'])
const boardSize = 15
const gomokuState = z.object({
  board: z.array(stone.nullable()).length(boardSize * boardSize),
  turn: stone,
  winner: stone.nullable(),
})
const move = z.object({
  row: z.number().int().min(0).max(boardSize - 1),
  column: z.number().int().min(0).max(boardSize - 1),
})
const spinnerState = z.object({ choice: z.string() })
const spin = z.object({
  choices: z.array(z.string().trim().min(1).max(80)).min(2).max(20),
})
const roomCommand = z.object({
  revision: z.number().int().nonnegative(),
  player: z.string().regex(/^[a-f0-9]{32}$/),
  action: z.unknown(),
})
const roomSnapshot = z.object({
  revision: z.number().int().positive(),
  state: z.unknown(),
})

type GomokuState = z.infer<typeof gomokuState>

const newBoard = (): GomokuState => ({
  board: Array.from({ length: boardSize * boardSize }, () => null),
  turn: 'black',
  winner: null,
})

const playMove = (state: GomokuState, input: z.infer<typeof move>): GomokuState => {
  const { row, column } = input
  const index = row * boardSize + column
  if (state.winner || state.board[index]) throw new Error('This square is unavailable.')

  const board = state.board.slice()
  board[index] = state.turn
  const directions = [[0, 1], [1, 0], [1, 1], [1, -1]]
  const winner = directions.some(([dr, dc]) => {
    let count = 1
    for (const sign of [-1, 1]) {
      let r = row + dr * sign
      let c = column + dc * sign
      while (r >= 0 && r < boardSize && c >= 0 && c < boardSize &&
        board[r * boardSize + c] === state.turn) {
        count++
        r += dr * sign
        c += dc * sign
      }
    }
    return count >= 5
  })

  return {
    board,
    turn: state.turn === 'black' ? 'white' : 'black',
    winner: winner ? state.turn : null,
  }
}

export {
  boardSize, gomokuState, move, newBoard, playMove, roomCommand, roomSnapshot, spin,
  spinnerState,
}
