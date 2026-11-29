import { move, newBoard, playMove, spin } from '@t3-gather/shared'

const games = new Map([
  ['gomoku', (room, player, action) => {
    const state = room?.state ?? newBoard()
    const seats = { ...room?.seats }
    const other = state.turn === 'black' ? 'white' : 'black'
    if ((seats[state.turn] && seats[state.turn] !== player) || seats[other] === player) {
      throw new Error('It is the other player’s turn.')
    }
    const next = playMove(state, move.parse(action))
    seats[state.turn] = player
    return { state: next, seats }
  }],
  ['lunch-spinner', (_room, _player, action) => {
    const { choices } = spin.parse(action)
    return { state: { choice: choices[Math.floor(Math.random() * choices.length)] } }
  }],
])

const rooms = new Map()

const roomResponse = (gameId, roomId, command) => {
  const apply = games.get(gameId)
  if (!apply) return [404, { error: 'Game not found.' }]

  const key = `${gameId}/${roomId}`
  const room = rooms.get(key)
  if (!command) return [200, room ? { revision: room.revision, state: room.state } : null]

  const { revision, player, action } = command
  if ((room?.revision ?? 0) !== revision) {
    return [409, { error: 'The room changed. Try again.' }]
  }

  try {
    const next = apply(room, player, action)
    const snapshot = { revision: revision + 1, state: next.state }
    rooms.set(key, { ...next, revision: snapshot.revision })
    return [200, snapshot]
  } catch (error) {
    const message = error.name === 'ZodError' ? 'Invalid game action.' : error.message
    return [400, { error: message }]
  }
}

export { roomResponse }
