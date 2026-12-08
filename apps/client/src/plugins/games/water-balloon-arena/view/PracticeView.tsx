import { RotateCcw, Undo2 } from 'lucide-react'
import { ArenaBoard, type AvatarLookup } from './ArenaBoard.tsx'
import { ArenaClock } from './ArenaClock.tsx'
import { ArenaControls } from './ArenaControls.tsx'
import { ArenaPowerList } from './ArenaPowerIcon.tsx'
import { describePractice } from './room-view.helper.ts'
import type { ArenaFrame, Input } from '@/plugins/games/water-balloon-arena/model/arena.dto.ts'
import { MAP_NAME } from '@/plugins/games/water-balloon-arena/model/constants.ts'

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
  const { player, active, heading, status, seconds } = describePractice(frame, uid)
  const { result } = frame

  return (
    <div className="water-arena">
      <div className="water-arena-layout">
        <ArenaControls active={active} send={send}>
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
          <p role="status">{status}</p>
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
