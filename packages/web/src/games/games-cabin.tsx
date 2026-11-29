import { useState } from 'preact/hooks'
import type { CabinPlugin } from '@core/engine'

const roomIdPattern = /^[a-z0-9-]{1,48}$/

const Games: CabinPlugin['View'] = ({ engine }) => {
  const params = new URLSearchParams(location.search)
  const initialRoom = params.get('room') ?? ''
  const [roomId, setRoomId] = useState(roomIdPattern.test(initialRoom) ? initialRoom : 'lobby')
  const [draft, setDraft] = useState(roomId)
  const games = engine.games.list()
  const [gameId, setGameId] = useState(params.get('game') ?? games[0]?.id ?? '')
  const game = engine.games.get(gameId)
  const View = game?.View

  const select = (nextGame: string, nextRoom: string) => {
    setGameId(nextGame)
    setRoomId(nextRoom)
    const query = new URLSearchParams({ game: nextGame, room: nextRoom })
    history.replaceState(null, '', `?${query}`)
  }

  return (
    <section aria-label="Games cabin">
      <nav aria-label="Games">
        {games.map(item => (
          <button key={item.id} type="button" aria-pressed={item.id === gameId}
            onClick={() => select(item.id, roomId)}>
            {item.label}
          </button>
        ))}
      </nav>
      <form class="room" onSubmit={event => {
        event.preventDefault()
        select(gameId, draft)
      }}>
        <label for="room">Room</label>
        <div>
          <input id="room" value={draft} required maxLength={48}
            pattern="[a-z0-9\-]{1,48}" title="Use lowercase letters, numbers or hyphens."
            onInput={event => setDraft(event.currentTarget.value.toLowerCase())} />
          <button type="submit">Join</button>
        </div>
      </form>
      <div class="game">
        {View ? <View key={`${gameId}/${roomId}`} roomId={roomId} rooms={engine.rooms} /> : <p>Select a game.</p>}
      </div>
    </section>
  )
}

const gamesCabin = { id: 'games', label: 'Games', View: Games } satisfies CabinPlugin

export { gamesCabin }
