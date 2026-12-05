import test from 'node:test'
import assert from 'node:assert/strict'
import {
  BOARD_CELLS,
  BOARD_SIZE,
  cellIndex,
  changeGomoku,
  newGomokuState,
  parseWinningLine,
} from '../web/src/games/gomoku/game.ts'

const alice = { uid: 'alice', name: 'Alice' }
const bob = { uid: 'bob', name: 'Bob' }
const charlie = { uid: 'charlie', name: 'Charlie' }

function turn(player, now = 1000) {
  return { player, now }
}

function seatedMatch() {
  let state = changeGomoku(null, { type: 'sit', color: 'B' }, turn(alice, 100))
  state = changeGomoku(state, { type: 'sit', color: 'W' }, turn(bob, 200))
  return state
}

test('two players sit, auto-start round 1, and enforce turn locking and occupied cells', () => {
  let state = changeGomoku(null, { type: 'sit' }, turn(alice, 100))
  assert.equal(state.status, 'waiting')
  assert.equal(state.players.B.uid, 'alice')
  assert.equal(state.players.W.uid, '')
  assert.throws(() => changeGomoku(state, { type: 'place', row: 7, col: 7 }, turn(alice, 110)), /both players/)

  // Switching sides while waiting works, then second player auto-fills remaining open seat.
  state = changeGomoku(state, { type: 'sit', color: 'W' }, turn(alice, 120))
  assert.equal(state.players.W.uid, 'alice')
  assert.equal(state.players.B.uid, '')

  state = changeGomoku(state, { type: 'sit' }, turn(bob, 130))
  assert.equal(state.status, 'playing')
  assert.equal(state.round, 1)
  assert.equal(state.players.B.uid, 'bob')
  assert.equal(state.players.W.uid, 'alice')
  assert.equal(state.turn, 'B')

  // Spectators cannot sit once both seats are filled or place stones.
  assert.throws(() => changeGomoku(state, { type: 'sit' }, turn(charlie, 140)), /already taken/)
  assert.throws(() => changeGomoku(state, { type: 'place', row: 7, col: 7 }, turn(charlie, 145)), /Take a seat/)

  // Out-of-turn player is rejected.
  assert.throws(() => changeGomoku(state, { type: 'place', row: 7, col: 7 }, turn(alice, 150)), /Wait for your turn/)

  // Valid black move advances turn to white.
  state = changeGomoku(state, { type: 'place', row: 7, col: 7 }, turn(bob, 160))
  assert.equal(state.turn, 'W')
  assert.equal(state.moveCount, 1)
  assert.equal(state.lastMove, cellIndex(7, 7))

  // Occupied cell and out-of-bounds coordinates are rejected.
  assert.throws(() => changeGomoku(state, { type: 'place', row: 7, col: 7 }, turn(alice, 170)), /already has a stone/)
  assert.throws(() => changeGomoku(state, { type: 'place', row: -1, col: 0 }, turn(alice, 175)), /valid intersection/)
  assert.throws(() => changeGomoku(state, { type: 'place', row: 0, col: BOARD_SIZE }, turn(alice, 176)), /valid intersection/)
})

test('detects five in a row across horizontal, vertical, and both diagonal axes', () => {
  const cases = [
    {
      name: 'horizontal',
      black: [[7, 3], [7, 4], [7, 5], [7, 6], [7, 7]],
      white: [[0, 0], [0, 1], [0, 2], [0, 3]],
    },
    {
      name: 'vertical',
      black: [[2, 5], [3, 5], [4, 5], [5, 5], [6, 5]],
      white: [[0, 0], [0, 1], [0, 2], [0, 3]],
    },
    {
      name: 'main diagonal',
      black: [[1, 1], [2, 2], [3, 3], [4, 4], [5, 5]],
      white: [[0, 10], [0, 11], [0, 12], [0, 13]],
    },
    {
      name: 'anti-diagonal',
      black: [[2, 10], [3, 9], [4, 8], [5, 7], [6, 6]],
      white: [[0, 0], [0, 1], [0, 2], [0, 3]],
    },
  ]

  for (const scenario of cases) {
    let state = seatedMatch()
    for (let i = 0; i < scenario.black.length; i += 1) {
      const [br, bc] = scenario.black[i]
      state = changeGomoku(state, { type: 'place', row: br, col: bc }, turn(alice, 300 + i * 20))
      if (i < scenario.white.length) {
        assert.equal(state.status, 'playing', `${scenario.name} should still be playing before 5th stone`)
        const [wr, wc] = scenario.white[i]
        state = changeGomoku(state, { type: 'place', row: wr, col: wc }, turn(bob, 310 + i * 20))
      }
    }
    assert.equal(state.status, 'finished', `${scenario.name} should finish on 5th stone`)
    assert.equal(state.winner, 'B')
    assert.equal(state.finishReason, 'five')
    assert.equal(state.scores.B, 1)
    assert.equal(parseWinningLine(state.winningLine).length, 5)
    assert.throws(() => changeGomoku(state, { type: 'place', row: 14, col: 14 }, turn(bob, 999)), /finished/)
  }
})

test('resignation settles the match, and two-player rematch swaps colors while preserving personal scores', () => {
  let state = seatedMatch()
  assert.throws(() => changeGomoku(state, { type: 'leave' }, turn(alice, 250)), /Resign/)
  assert.throws(() => changeGomoku(state, { type: 'resign' }, turn(charlie, 260)), /Only seated/)

  state = changeGomoku(state, { type: 'resign' }, turn(alice, 300))
  assert.equal(state.status, 'finished')
  assert.equal(state.winner, 'W')
  assert.equal(state.finishReason, 'resign')
  assert.equal(state.scores.B, 0)
  assert.equal(state.scores.W, 1)

  // First rematch vote waits for the opponent.
  state = changeGomoku(state, { type: 'rematch' }, turn(alice, 310))
  assert.equal(state.status, 'finished')
  assert.equal(state.rematchVotes.B, true)
  assert.equal(state.rematchVotes.W, false)

  // Second rematch vote starts round 2 and swaps Black/White (Bob moves first, keeps his 1 win).
  state = changeGomoku(state, { type: 'rematch' }, turn(bob, 320))
  assert.equal(state.status, 'playing')
  assert.equal(state.round, 2)
  assert.equal(state.turn, 'B')
  assert.equal(state.moveCount, 0)
  assert.equal(state.players.B.uid, 'bob')
  assert.equal(state.players.W.uid, 'alice')
  assert.equal(state.scores.B, 1)
  assert.equal(state.scores.W, 0)
})

test('filling the 225th cell without five-in-a-row ends in a draw', () => {
  const state = seatedMatch()
  // Build a valid no-5-in-a-row brick pattern leaving only the last cell (14, 14) empty.
  const cells = []
  for (let r = 0; r < BOARD_SIZE; r += 1) {
    for (let c = 0; c < BOARD_SIZE; c += 1) {
      if (r === BOARD_SIZE - 1 && c === BOARD_SIZE - 1) {
        cells.push('.')
      } else {
        const stripe = Math.floor(c / 2) + r
        cells.push(stripe % 2 === 0 ? 'B' : 'W')
      }
    }
  }
  state.board = cells.join('')
  state.moveCount = BOARD_CELLS - 1
  state.turn = 'B'

  const finished = changeGomoku(state, { type: 'place', row: 14, col: 14 }, turn(alice, 500))
  assert.equal(finished.status, 'finished')
  assert.equal(finished.winner, 'draw')
  assert.equal(finished.finishReason, 'draw')
  assert.equal(finished.scores.draws, 1)
  assert.equal(finished.moveCount, BOARD_CELLS)
})

test('leaving after a match resets the table and clears scores when both seats empty', () => {
  let state = seatedMatch()
  state = changeGomoku(state, { type: 'resign' }, turn(bob, 300))
  assert.equal(state.scores.B, 1)

  state = changeGomoku(state, { type: 'leave' }, turn(bob, 310))
  assert.equal(state.status, 'waiting')
  assert.equal(state.players.W.uid, '')
  assert.equal(state.players.B.uid, 'alice')
  assert.equal(state.moveCount, 0)

  state = changeGomoku(state, { type: 'leave' }, turn(alice, 320))
  assert.deepEqual(state.scores, newGomokuState().scores)
  assert.equal(state.round, 0)
})
