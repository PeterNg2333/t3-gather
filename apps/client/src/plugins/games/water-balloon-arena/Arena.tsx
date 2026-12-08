import type { GameRuntimeContext } from '@/kernel/sdk.ts'
import { ArenaBoard } from '@/plugins/games/water-balloon-arena/view/ArenaBoard.tsx'
import { ArenaClock } from '@/plugins/games/water-balloon-arena/view/ArenaClock.tsx'
import { ArenaControls } from '@/plugins/games/water-balloon-arena/view/ArenaControls.tsx'
import { ArenaPowerList } from '@/plugins/games/water-balloon-arena/view/ArenaPowerIcon.tsx'
import { ArenaHelp, ArenaRoster } from '@/plugins/games/water-balloon-arena/view/ArenaRoster.tsx'
import {
  useArenaSession,
  useAvatarLookup,
  useClock,
  usePractice,
} from '@/plugins/games/water-balloon-arena/view/arena.hooks.ts'
import { MAP_NAME } from '@/plugins/games/water-balloon-arena/model/constants.ts'
import { PracticeView } from '@/plugins/games/water-balloon-arena/view/PracticeView.tsx'
import { RoomActions } from '@/plugins/games/water-balloon-arena/view/RoomActions.tsx'
import { describeRoom } from '@/plugins/games/water-balloon-arena/view/room-view.helper.ts'
import './arena.css'

const Arena = (runtime: GameRuntimeContext) => {
  const { uid, displayName } = runtime.me
  const { view, session } = useArenaSession(runtime)
  const clock = useClock(runtime.now)
  const avatarOf = useAvatarLookup(runtime)
  const practice = usePractice({ uid, name: displayName.trim().slice(0, 80) || 'You' })

  if (view.loading)
    return (
      <p className="water-arena-notice" role="status">
        Opening arena…
      </p>
    )
  if (practice.frame) {
    return (
      <PracticeView
        frame={practice.frame}
        uid={uid}
        avatarOf={avatarOf}
        send={(input) => practice.practice.current?.send(input)}
        restart={practice.start}
        leave={practice.leave}
      />
    )
  }

  const model = describeRoom(view, uid, clock)
  const showClock = model.playing && model.seconds !== null && !model.result
  return (
    <div className="water-arena">
      <div className="water-arena-layout">
        <ArenaControls active={model.active} send={(input) => session.current?.send(input)}>
          <div className="water-arena-heading">
            <div>
              <p className="water-arena-map-name">{MAP_NAME}</p>
              <h3 aria-live="polite">{model.heading}</h3>
            </div>
            {showClock && <ArenaClock seconds={model.seconds ?? 0} />}
          </div>
          <ArenaBoard frame={view.frame} uid={uid} avatarOf={avatarOf} />
        </ArenaControls>
        <div className="water-arena-controls">
          <ArenaPowerList player={model.player} />
          <ArenaRoster seats={view.room?.players ?? []} frame={view.frame} uid={uid} />
          <RoomActions
            view={view}
            model={model}
            uid={uid}
            act={(kind) => void session.current?.act(kind)}
            practice={practice.start}
          />
          <ArenaHelp />
        </div>
      </div>
    </div>
  )
}

export default Arena
