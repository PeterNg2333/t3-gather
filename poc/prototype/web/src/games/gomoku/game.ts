import type { GameTurn } from '../../core/games.ts'

export const BOARD_SIZE = 15
export const BOARD_CELLS = BOARD_SIZE * BOARD_SIZE
export const EMPTY_BOARD = '.'.repeat(BOARD_CELLS)
export const WIN_LENGTH = 5
export const COLUMN_LABELS = 'ABCDEFGHIJKLMNO'
export const STAR_POINTS: ReadonlyArray<readonly [number, number]> = [
  [3, 3],
  [3, 11],
  [7, 7],
  [11, 3],
  [11, 11],
]

export type Stone = 'B' | 'W'
export type Cell = '.' | Stone
export type Seat = { uid: string; name: string }
export type GomokuStatus = 'waiting' | 'playing' | 'finished'
export type FinishReason = '' | 'five' | 'draw' | 'resign'

export type GomokuState = {
  version: 1
  round: number
  status: GomokuStatus
  board: string
  turn: Stone
  moveCount: number
  lastMove: number
  winner: '' | Stone | 'draw'
  finishReason: FinishReason
  winningLine: string
  players: { B: Seat; W: Seat }
  scores: { B: number; W: number; draws: number }
  rematchVotes: { B: boolean; W: boolean }
  updatedAt: number
}

export type GomokuAction =
  | { type: 'sit'; color?: Stone }
  | { type: 'leave' }
  | { type: 'place'; row: number; col: number }
  | { type: 'resign' }
  | { type: 'rematch' }

const DIRECTIONS: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
]

function emptySeat(): Seat {
  return { uid: '', name: '' }
}

export function otherStone(color: Stone): Stone {
  return color === 'B' ? 'W' : 'B'
}

export function stoneLabel(color: Stone): string {
  return color === 'B' ? 'Black' : 'White'
}

export function cellIndex(row: number, col: number): number {
  return row * BOARD_SIZE + col
}

export function coordLabel(row: number, col: number): string {
  return `${COLUMN_LABELS[col]}${BOARD_SIZE - row}`
}

export function newGomokuState(now = 0): GomokuState {
  return {
    version: 1,
    round: 0,
    status: 'waiting',
    board: EMPTY_BOARD,
    turn: 'B',
    moveCount: 0,
    lastMove: -1,
    winner: '',
    finishReason: '',
    winningLine: '',
    players: { B: emptySeat(), W: emptySeat() },
    scores: { B: 0, W: 0, draws: 0 },
    rematchVotes: { B: false, W: false },
    updatedAt: now,
  }
}

export function normalizeGomokuState(current: GomokuState | null): GomokuState {
  if (!current) return newGomokuState()
  if (current.version !== 1) throw new Error('This Gomoku room needs a newer version of Gather.')
  const board = typeof current.board === 'string' && current.board.length === BOARD_CELLS ? current.board : EMPTY_BOARD
  return {
    version: 1,
    round: Number.isInteger(current.round) && current.round >= 0 ? current.round : 0,
    status: current.status === 'playing' || current.status === 'finished' ? current.status : 'waiting',
    board,
    turn: current.turn === 'W' ? 'W' : 'B',
    moveCount: Number.isInteger(current.moveCount) && current.moveCount >= 0 ? current.moveCount : countStones(board),
    lastMove: Number.isInteger(current.lastMove) && current.lastMove >= -1 && current.lastMove < BOARD_CELLS ? current.lastMove : -1,
    winner: current.winner === 'B' || current.winner === 'W' || current.winner === 'draw' ? current.winner : '',
    finishReason: current.finishReason === 'five' || current.finishReason === 'draw' || current.finishReason === 'resign' ? current.finishReason : '',
    winningLine: typeof current.winningLine === 'string' ? current.winningLine : '',
    players: {
      B: { uid: current.players?.B?.uid ?? '', name: current.players?.B?.name ?? '' },
      W: { uid: current.players?.W?.uid ?? '', name: current.players?.W?.name ?? '' },
    },
    scores: {
      B: Number.isInteger(current.scores?.B) && current.scores.B >= 0 ? current.scores.B : 0,
      W: Number.isInteger(current.scores?.W) && current.scores.W >= 0 ? current.scores.W : 0,
      draws: Number.isInteger(current.scores?.draws) && current.scores.draws >= 0 ? current.scores.draws : 0,
    },
    rematchVotes: {
      B: current.rematchVotes?.B === true,
      W: current.rematchVotes?.W === true,
    },
    updatedAt: typeof current.updatedAt === 'number' && Number.isFinite(current.updatedAt) ? current.updatedAt : 0,
  }
}

function countStones(board: string): number {
  let count = 0
  for (let i = 0; i < board.length; i += 1) {
    if (board[i] === 'B' || board[i] === 'W') count += 1
  }
  return count
}

export function seatOf(state: GomokuState, uid: string): Stone | null {
  if (!uid) return null
  if (state.players.B.uid === uid) return 'B'
  if (state.players.W.uid === uid) return 'W'
  return null
}

export function parseWinningLine(winningLine: string): number[] {
  if (!winningLine) return []
  return winningLine
    .split(',')
    .map(part => Number(part))
    .filter(index => Number.isInteger(index) && index >= 0 && index < BOARD_CELLS)
}

export function findWinningLine(board: string, row: number, col: number, color: Stone): number[] {
  for (const [dr, dc] of DIRECTIONS) {
    const line: number[] = [cellIndex(row, col)]
    for (const step of [-1, 1]) {
      let r = row + dr * step
      let c = col + dc * step
      while (r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE && board[cellIndex(r, c)] === color) {
        if (step < 0) line.unshift(cellIndex(r, c))
        else line.push(cellIndex(r, c))
        r += dr * step
        c += dc * step
      }
    }
    if (line.length >= WIN_LENGTH) return line
  }
  return []
}

function resetBoard(state: GomokuState, status: GomokuStatus, round: number) {
  state.status = status
  state.round = round
  state.board = EMPTY_BOARD
  state.turn = 'B'
  state.moveCount = 0
  state.lastMove = -1
  state.winner = ''
  state.finishReason = ''
  state.winningLine = ''
  state.rematchVotes = { B: false, W: false }
}

export function changeGomoku(current: GomokuState | null, action: GomokuAction, turn: GameTurn): GomokuState {
  const state = normalizeGomokuState(current)
  const uid = turn.player.uid
  const name = turn.player.name || 'Teammate'
  const mySeat = seatOf(state, uid)

  if (action.type === 'sit') {
    if (mySeat) {
      if (action.color && action.color !== mySeat) {
        if (state.status !== 'waiting') throw new Error('Finish the current match before switching sides.')
        if (state.players[action.color].uid) throw new Error(`${stoneLabel(action.color)} is already taken.`)
        state.players[mySeat] = emptySeat()
        state.players[action.color] = { uid, name }
      } else {
        state.players[mySeat] = { uid, name }
      }
      state.updatedAt = turn.now
      return state
    }

    let target: Stone | null = null
    if (action.color) {
      if (state.players[action.color].uid) throw new Error(`${stoneLabel(action.color)} is already taken.`)
      target = action.color
    } else if (!state.players.B.uid) {
      target = 'B'
    } else if (!state.players.W.uid) {
      target = 'W'
    } else {
      throw new Error('Both seats are already taken.')
    }

    state.players[target] = { uid, name }
    if (state.players.B.uid && state.players.W.uid) {
      resetBoard(state, 'playing', state.round + 1)
    }
    state.updatedAt = turn.now
    return state
  }

  if (action.type === 'leave') {
    if (!mySeat) throw new Error('You are not seated at this table.')
    if (state.status === 'playing') throw new Error('Resign the current match before leaving your seat.')
    state.players[mySeat] = emptySeat()
    const bothEmpty = !state.players.B.uid && !state.players.W.uid
    resetBoard(state, 'waiting', bothEmpty ? 0 : state.round)
    if (bothEmpty) state.scores = { B: 0, W: 0, draws: 0 }
    state.updatedAt = turn.now
    return state
  }

  if (action.type === 'place') {
    if (state.status === 'waiting') throw new Error('Wait for both players to take a seat.')
    if (state.status === 'finished') throw new Error('This match is finished. Request a rematch to play again.')
    if (!mySeat) throw new Error('Take a seat before placing a stone.')
    if (mySeat !== state.turn) throw new Error('Wait for your turn.')
    if (!Number.isInteger(action.row) || !Number.isInteger(action.col) ||
        action.row < 0 || action.row >= BOARD_SIZE || action.col < 0 || action.col >= BOARD_SIZE) {
      throw new Error('Choose a valid intersection on the board.')
    }
    const index = cellIndex(action.row, action.col)
    if (state.board[index] !== '.') throw new Error('That intersection already has a stone.')

    const nextBoard = state.board.slice(0, index) + mySeat + state.board.slice(index + 1)
    state.board = nextBoard
    state.moveCount += 1
    state.lastMove = index
    state.players[mySeat] = { uid, name }

    const winningLine = findWinningLine(nextBoard, action.row, action.col, mySeat)
    if (winningLine.length >= WIN_LENGTH) {
      state.status = 'finished'
      state.winner = mySeat
      state.finishReason = 'five'
      state.winningLine = winningLine.join(',')
      state.scores[mySeat] += 1
      state.rematchVotes = { B: false, W: false }
    } else if (state.moveCount >= BOARD_CELLS) {
      state.status = 'finished'
      state.winner = 'draw'
      state.finishReason = 'draw'
      state.winningLine = ''
      state.scores.draws += 1
      state.rematchVotes = { B: false, W: false }
    } else {
      state.turn = otherStone(mySeat)
    }
    state.updatedAt = turn.now
    return state
  }

  if (action.type === 'resign') {
    if (state.status !== 'playing') throw new Error('There is no active match to resign.')
    if (!mySeat) throw new Error('Only seated players can resign.')
    const opponent = otherStone(mySeat)
    state.status = 'finished'
    state.winner = opponent
    state.finishReason = 'resign'
    state.winningLine = ''
    state.scores[opponent] += 1
    state.rematchVotes = { B: false, W: false }
    state.updatedAt = turn.now
    return state
  }

  if (action.type === 'rematch') {
    if (state.status !== 'finished') throw new Error('Finish the current match before starting a rematch.')
    if (!mySeat) throw new Error('Only seated players can request a rematch.')
    if (!state.players.B.uid || !state.players.W.uid) throw new Error('Wait for both players before starting a rematch.')
    state.rematchVotes[mySeat] = true
    if (state.rematchVotes.B && state.rematchVotes.W) {
      state.players = { B: state.players.W, W: state.players.B }
      state.scores = { B: state.scores.W, W: state.scores.B, draws: state.scores.draws }
      resetBoard(state, 'playing', state.round + 1)
    }
    state.updatedAt = turn.now
    return state
  }

  throw new Error('Unknown Gomoku action.')
}
