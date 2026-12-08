import { RotateCcw, Undo2 } from 'lucide-react'
import { ArenaBoard, type AvatarLookup } from './ArenaBoard.tsx'
import { ArenaClock } from './ArenaClock.tsx'
import { ArenaControls } from './ArenaControls.tsx'
import { ArenaPowerList } from './ArenaPowerIcon.tsx'
import type { ArenaFrame, Input } from '@/plugins/games/water-balloon-arena/model/arena.dto.ts'
import { MAP_NAME, MATCH_MS } from '@/plugins/games/water-balloon-arena/model/constants.ts'

const PracticeView = ({
  frame,
  uid,
  avatarOf,
  send,
  restart,
  leave,
}: {
  frame: ArenaFrame
  uid: string
  avatarOf: AvatarLookup
  send: (input: Input) => void
  restart: () => void
  leave: () => void
}) => {
  const player = frame.players.find((seat) => seat.uid === uid)
  const { result } = frame
  const seconds = Math.max(0, Math.ceil((MATCH_MS - frame.elapsed) / 1000))
  const heading = !result
    ? 'You vs Computer'
    : result.winner === null
      ? 'Draw'
      : result.winner === player?.team
        ? 'You win'
        : 'Computer wins'

  return (
    <div className="water-arena">
      <div className="water-arena-layout">
        <ArenaControls active={!result && player?.status === 'ready'} send={send}>
          <div className="water-arena-heading">
            <div>
              <p className="water-arena-map-name">{MAP_NAME} · Practice</p>
              <h3 aria-live="polite">{heading}</h3>
            </div>
            {!result && <ArenaClock seconds={seconds} />}
          </div>
          <ArenaBoard frame={frame} uid={uid} avatarOf={avatarOf} />
        </ArenaControls>
        <div className="water-arena-controls">
          <ArenaPowerList player={player} />
          <p role="status">
            {result
              ? 'Practice match complete.'
              : player?.status === 'trapped'
                ? 'Trapped. With no teammate to free you, the bubble will burst.'
                : 'Trap the computer, then touch its bubble to win.'}
          </p>
          {result && (
            <button type="button" data-primary onClick={restart}>
              <RotateCcw size={17} aria-hidden="true" /> Play again
            </button>
          )}
          <button type="button" onClick={leave}>
            <Undo2 size={17} aria-hidden="true" /> {result ? 'Back to room' : 'Quit practice'}
          </button>
          <p>Practice runs only on this device. Nobody else sees it.</p>
        </div>
      </div>
    </div>
  )
}

export { PracticeView }
