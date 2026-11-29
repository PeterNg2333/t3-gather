import { render } from 'preact'
import { createGatherEngine } from '@core/engine.ts'
import { createHttpLobbyStore } from '@core/lobby.ts'
import { createHttpRoomStore } from '@core/rooms.ts'
import { gamesCabin } from '@games/games-cabin.tsx'
import { gomokuGame } from '@games/gomoku.tsx'
import { lunchSpinnerGame } from '@games/lunch-spinner.tsx'
import { GatherShell } from '@ui/GatherShell.tsx'
import { hdTownWorld } from '@worlds/hd-town/index.ts'
import { seerStarshipWorld } from '@worlds/seer-starship/index.ts'
import './style.css'

const playerKey = 'gather.player'
let player = Array.from(
  crypto.getRandomValues(new Uint8Array(16)),
  (byte) => byte.toString(16).padStart(2, '0'),
).join('')

try {
  const stored = sessionStorage.getItem(playerKey)
  if (stored && /^[a-f0-9]{32}$/.test(stored)) {
    player = stored
  } else {
    sessionStorage.setItem(playerKey, player)
  }
} catch {
  // Embedded browsers may block sessionStorage; keep player ID in memory.
}

const engine = createGatherEngine({
  cabins: [gamesCabin],
  games: [gomokuGame, lunchSpinnerGame],
  worlds: [hdTownWorld, seerStarshipWorld],
  roomStore: createHttpRoomStore(),
  lobbyStore: createHttpLobbyStore(),
  player,
})

const root = document.getElementById('app')
if (root) render(<GatherShell engine={engine} />, root)
