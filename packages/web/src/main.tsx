import { render } from 'preact'
import { useState } from 'preact/hooks'
import { createGatherEngine } from '@core/engine'
import { createHttpRoomStore } from '@core/rooms'
import { gamesCabin } from '@games/games-cabin'
import { gomokuGame } from '@games/gomoku'
import { lunchSpinnerGame } from '@games/lunch-spinner'
import './style.css'

const playerKey = 'gather.player'
let player = Array.from(crypto.getRandomValues(new Uint8Array(16)),
  byte => byte.toString(16).padStart(2, '0')).join('')
try {
  const stored = sessionStorage.getItem(playerKey)
  if (stored && /^[a-f0-9]{32}$/.test(stored)) {
    player = stored
  } else {
    sessionStorage.setItem(playerKey, player)
  }
} catch {
  // Some embedded browsers block storage. Keep this page's player ID in memory.
}

const engine = createGatherEngine({
  cabins: [gamesCabin],
  games: [gomokuGame, lunchSpinnerGame],
  roomStore: createHttpRoomStore(),
  player,
})

const App = () => {
  const cabins = engine.cabins.list()
  const [cabinId, setCabinId] = useState(cabins[0]?.id)
  const View = cabinId ? engine.cabins.get(cabinId)?.View : undefined

  return (
    <main>
      <h1>T3 Gather</h1>
      {cabins.length > 1 && (
        <nav aria-label="Cabins">
          {cabins.map(cabin => (
            <button key={cabin.id} type="button" aria-pressed={cabin.id === cabinId}
              onClick={() => setCabinId(cabin.id)}>
              {cabin.label}
            </button>
          ))}
        </nav>
      )}
      {View && <View engine={engine} />}
    </main>
  )
}

const root = document.getElementById('app')
if (root) render(<App />, root)
