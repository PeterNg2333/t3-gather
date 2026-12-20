import { CUE_BALL_ID } from '@/plugins/games/billiards/model/constants.ts'
import {
  groupOf,
  type GameMode,
  type GameState,
} from '@/plugins/games/billiards/model/rules.reducer.ts'
import { VIEW_TEXT } from './view-text.catalog.ts'

const remainingIn = (game: GameState, seat: 0 | 1): number | null => {
  const group = game.players[seat].group
  if (!group) return null
  return game.balls.filter((ball) => !ball.pocketed && groupOf(ball.id) === group).length
}

const PlayerTag = ({ game, seat }: { game: GameState; seat: 0 | 1 }) => {
  const player = game.players[seat]
  const left = remainingIn(game, seat)
  return (
    <div className="billiards-player" aria-current={game.turn === seat && game.phase !== 'over'}>
      <strong>{player.name}</strong>
      <span>{player.group ? `${player.group} · ${left} left` : VIEW_TEXT.open}</span>
    </div>
  )
}

interface ScoreboardProps {
  game: GameState
  onRestart: (mode: GameMode) => void
}

const Scoreboard = ({ game, onRestart }: ScoreboardProps) => {
  const objectsLeft = game.balls.filter((ball) => ball.id !== CUE_BALL_ID && !ball.pocketed).length
  return (
    <header className="billiards-header">
      <div className="billiards-row" role="group" aria-label="Game mode">
        <button
          type="button"
          className="billiards-chip"
          aria-pressed={game.mode === 'practice'}
          onClick={() => onRestart('practice')}
        >
          {VIEW_TEXT.practice}
        </button>
        <button
          type="button"
          className="billiards-chip"
          aria-pressed={game.mode === 'duel'}
          onClick={() => onRestart('duel')}
        >
          {VIEW_TEXT.duel}
        </button>
        <button type="button" className="billiards-chip" onClick={() => onRestart(game.mode)}>
          {VIEW_TEXT.newRack}
        </button>
      </div>
      {game.mode === 'duel' ? (
        <div className="billiards-row">
          <PlayerTag game={game} seat={0} />
          <PlayerTag game={game} seat={1} />
        </div>
      ) : (
        <p className="billiards-hint">
          Shots {game.shots} · Balls left {objectsLeft}
        </p>
      )}
      <p className="billiards-message" role="status">
        {game.message}
      </p>
    </header>
  )
}

export { Scoreboard }
