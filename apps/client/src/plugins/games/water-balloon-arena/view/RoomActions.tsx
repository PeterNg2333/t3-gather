import { Bot } from 'lucide-react'
import type {
  SessionView,
  UserAction,
} from '@/plugins/games/water-balloon-arena/session/arena-session.service.ts'
import { playingStatus, type RoomViewModel } from './room-view.helper.ts'

interface ActionProps {
  view: SessionView
  model: RoomViewModel
  uid: string
  act: (kind: UserAction) => void
}

const WaitingActions = ({ view, model, act }: ActionProps) => {
  const count = view.room?.players.length ?? 0
  return (
    <>
      <p>
        Play a duel with 2 players or a team match with 4. Ask your teammates to open Water Balloon
        Arena from Games.
      </p>
      {model.joined ? (
        <button
          type="button"
          data-primary
          disabled={view.busy || (count !== 2 && count !== 4)}
          onClick={() => act('start')}
        >
          Start match
        </button>
      ) : (
        <button
          type="button"
          data-primary
          disabled={view.busy || count === 4}
          onClick={() => act('join')}
        >
          Join room
        </button>
      )}
    </>
  )
}

const ConnectingActions = ({ view, model, uid, act }: ActionProps) => {
  const canCancel = model.joined && (view.room?.hostUid === uid || model.connectionTimedOut)
  return (
    <>
      <p role="status">
        {model.connectionTimedOut
          ? 'The players could not connect in time.'
          : 'Establishing a direct connection…'}
      </p>
      {canCancel && (
        <button type="button" disabled={view.busy} onClick={() => act('cancel')}>
          Cancel match setup
        </button>
      )}
    </>
  )
}

const PlayingActions = ({ view, model, act }: ActionProps) => (
  <>
    <p role="status">{playingStatus(model, view)}</p>
    {view.connectionError && model.joined && (
      <button type="button" disabled={view.busy} onClick={() => act('cancel')}>
        End disconnected match
      </button>
    )}
  </>
)

const FinishedActions = ({ view, model, act }: ActionProps) =>
  model.joined ? (
    <button type="button" data-primary disabled={view.busy} onClick={() => act('reopen')}>
      Open room for next match
    </button>
  ) : (
    <p>Waiting for the players to open the room for the next match.</p>
  )

const PhaseActions = (props: ActionProps) => {
  const { view, model, act } = props
  if (model.expired) {
    return (
      <button type="button" data-primary disabled={view.busy} onClick={() => act('join')}>
        Reset room and join
      </button>
    )
  }
  if (!view.room || view.room.phase === 'waiting') return <WaitingActions {...props} />
  if (model.connecting) return <ConnectingActions {...props} />
  if (model.playing) return <PlayingActions {...props} />
  return <FinishedActions {...props} />
}

const RoomActions = (props: ActionProps & { practice: () => void }) => {
  const { view, model, act, practice } = props
  const inMatch = model.joined && (model.playing || model.connecting)
  return (
    <>
      <PhaseActions {...props} />
      {!inMatch && (
        <button type="button" onClick={practice}>
          <Bot size={17} aria-hidden="true" /> Play vs Computer
        </button>
      )}
      {model.joined && !model.expired && (
        <button type="button" disabled={view.busy} onClick={() => act('leave')}>
          {model.playing ? 'Forfeit and leave seat' : 'Leave seat'}
        </button>
      )}
      {view.error && (
        <p role="alert" className="water-arena-error">
          {view.error}
        </p>
      )}
    </>
  )
}

export { RoomActions }
