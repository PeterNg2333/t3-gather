import { Eye, SlidersHorizontal, Volume2, VolumeX } from 'lucide-react'
import { CUE_BALL_ID, EIGHT_BALL_ID } from '@/plugins/games/billiards/model/constants.ts'
import {
  groupOf,
  isRotation,
  lowestRemainingBall,
  type GameState,
} from '@/plugins/games/billiards/model/rules.reducer.ts'
import type { CameraView } from './camera-3d.helper.ts'
import { BALL_COLORS } from './render.constants.ts'
import {
  CAMERA_LABELS,
  DIFFICULTY_LABELS,
  RACE_LABELS,
  VARIANT_LABELS,
  VIEW_TEXT,
} from './view-text.catalog.ts'

type SessionTab = 'practice' | 'duel' | 'online'

const remainingIn = (game: GameState, seat: 0 | 1): number | null => {
  const group = game.players[seat].group
  if (!group) return null
  return game.balls.filter((ball) => !ball.pocketed && groupOf(ball.id) === group).length
}

const ballSwatchColor = (id: number): string => {
  const key = id > EIGHT_BALL_ID ? id - EIGHT_BALL_ID : id
  return BALL_COLORS[key] ?? BALL_COLORS[EIGHT_BALL_ID]
}

const BallPip = ({
  id,
  pocketed,
  highlight,
}: {
  id: number
  pocketed: boolean
  highlight: boolean
}) => {
  const striped = id > EIGHT_BALL_ID
  return (
    <span
      className={`billiards-pip ${striped ? 'is-stripe' : ''} ${pocketed ? 'is-sunk' : ''} ${highlight ? 'is-target' : ''}`}
      style={{ '--ball-color': ballSwatchColor(id) } as React.CSSProperties}
      title={`Ball ${id}${pocketed ? ' (pocketed)' : ''}`}
    >
      {id}
    </span>
  )
}

const playerSubtitle = (game: GameState, seat: 0 | 1): string => {
  if (isRotation(game.rules.variant)) {
    return `Rack ${game.rackWins[seat]}/${game.rules.raceTo}`
  }
  const group = game.players[seat].group
  if (!group) return VIEW_TEXT.open
  return `${group} · ${remainingIn(game, seat)} left`
}

const PlayerTag = ({ game, seat }: { game: GameState; seat: 0 | 1 }) => {
  const player = game.players[seat]
  const subtitle = playerSubtitle(game, seat)
  return (
    <div
      className="billiards-player"
      aria-current={game.turn === seat && game.phase !== 'over' && game.phase !== 'rack-over'}
    >
      <div className="billiards-player-top">
        <strong>{player.name}</strong>
        {game.rules.raceTo > 1 && (
          <span className="billiards-score-badge">{game.rackWins[seat]}</span>
        )}
      </div>
      <span>{subtitle}</span>
    </div>
  )
}

interface ScoreboardProps {
  tab: SessionTab
  game: GameState
  cameraView: CameraView
  muted: boolean
  onSelectTab: (tab: SessionTab) => void
  onCycleCamera: () => void
  onNewRack: () => void
  onNextRack: () => void
  onOpenRules: () => void
  onToggleMute: () => void
}

const Scoreboard = ({
  tab,
  game,
  cameraView,
  muted,
  onSelectTab,
  onCycleCamera,
  onNewRack,
  onNextRack,
  onOpenRules,
  onToggleMute,
}: ScoreboardProps) => {
  const objectBalls = game.balls.filter((ball) => ball.id !== CUE_BALL_ID)
  const objectsLeft = objectBalls.filter((ball) => !ball.pocketed).length
  const lowest = isRotation(game.rules.variant) ? lowestRemainingBall(game.balls) : null
  const rulesSummary = [
    VARIANT_LABELS[game.rules.variant].label,
    DIFFICULTY_LABELS[game.rules.difficulty].label,
    game.rules.foulZone === 'kitchen' ? 'Kitchen' : null,
    game.rules.variant === '8-ball' && game.rules.eightBallRule === 'call-pocket' ? 'Call 8' : null,
    game.rules.raceTo > 1 ? RACE_LABELS[game.rules.raceTo] : null,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <header className="billiards-header">
      <div className="billiards-row" role="group" aria-label="Game mode">
        <button
          type="button"
          className="billiards-chip billiards-chip-compact"
          aria-pressed={tab === 'practice'}
          onClick={() => onSelectTab('practice')}
        >
          {VIEW_TEXT.practice}
        </button>
        <button
          type="button"
          className="billiards-chip billiards-chip-compact"
          aria-pressed={tab === 'duel'}
          onClick={() => onSelectTab('duel')}
        >
          {VIEW_TEXT.duel}
        </button>
        <button
          type="button"
          className="billiards-chip billiards-chip-compact"
          aria-pressed={tab === 'online'}
          onClick={() => onSelectTab('online')}
        >
          {VIEW_TEXT.online}
        </button>
        <button
          type="button"
          className="billiards-chip billiards-chip-compact"
          aria-pressed={cameraView !== '2d'}
          title="Switch camera view: 3D Eye, 3D High, or 2D Top"
          onClick={onCycleCamera}
        >
          <Eye size={14} aria-hidden />
          <span>{CAMERA_LABELS[cameraView]}</span>
        </button>
        <button
          type="button"
          className="billiards-chip billiards-chip-compact"
          onClick={onOpenRules}
        >
          <SlidersHorizontal size={14} aria-hidden />
          <span>{VIEW_TEXT.rules}</span>
          <span className="billiards-rule-pill">{rulesSummary}</span>
        </button>
        {tab !== 'online' && game.phase === 'rack-over' ? (
          <button
            type="button"
            className="billiards-shoot billiards-shoot-compact"
            onClick={onNextRack}
          >
            {VIEW_TEXT.nextRack}
          </button>
        ) : (
          tab !== 'online' && (
            <button
              type="button"
              className="billiards-chip billiards-chip-compact"
              onClick={onNewRack}
            >
              {VIEW_TEXT.newRack}
            </button>
          )
        )}
        <button
          type="button"
          className="billiards-chip billiards-chip-compact"
          aria-label={muted ? VIEW_TEXT.soundOff : VIEW_TEXT.soundOn}
          aria-pressed={muted}
          title={muted ? VIEW_TEXT.soundOff : VIEW_TEXT.soundOn}
          onClick={onToggleMute}
        >
          {muted ? <VolumeX size={15} aria-hidden /> : <Volume2 size={15} aria-hidden />}
        </button>
      </div>

      <div className="billiards-status-row">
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
        <div className="billiards-ball-tray" aria-label="Remaining balls">
          {objectBalls.map((ball) => (
            <BallPip
              key={ball.id}
              id={ball.id}
              pocketed={ball.pocketed}
              highlight={lowest !== null && ball.id === lowest && !ball.pocketed}
            />
          ))}
        </div>
        {game.streak >= 2 && <span className="billiards-streak">Run {game.streak}</span>}
        <p className="billiards-message" role="status">
          {game.message}
        </p>
      </div>
    </header>
  )
}

export { Scoreboard }
export type { SessionTab }
