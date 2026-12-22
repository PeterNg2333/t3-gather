import { useState } from 'react'
import type { Teammate } from '@/kernel/sdk.ts'
import { ONLINE_TABLE_IDS } from '@/plugins/games/billiards/model/constants.ts'
import type { BilliardsRoomState } from '@/plugins/games/billiards/model/room.dto.ts'
import { seatOf } from '@/plugins/games/billiards/model/room.reducer.ts'
import type { Seat } from '@/plugins/games/billiards/model/rules.reducer.ts'
import { VIEW_TEXT } from './view-text.catalog.ts'

interface OnlineBarProps {
  roomId: string
  room: BilliardsRoomState | null
  myUid: string
  teammates: readonly Teammate[]
  busy: boolean
  error: string
  onSelectRoom: (roomId: string) => void
  onSit: (seat: Seat) => void
  onLeave: () => void
  onStart: () => void
  onNextRack: () => void
  onReturnLobby: () => void
  onInvite: (uid: string) => void
}

const roomLabel = (roomId: string): string => {
  const index = ONLINE_TABLE_IDS.indexOf(roomId as (typeof ONLINE_TABLE_IDS)[number])
  return index >= 0 ? `Table ${index + 1}` : roomId
}

const SeatButton = ({
  room,
  seat,
  myUid,
  busy,
  onSit,
  onLeave,
}: {
  room: BilliardsRoomState | null
  seat: Seat
  myUid: string
  busy: boolean
  onSit: (seat: Seat) => void
  onLeave: () => void
}) => {
  const occupant = room?.seats[seat] ?? null
  const isMe = occupant?.uid === myUid
  const isHost = occupant !== null && room?.hostUid === occupant.uid
  const playing = room?.status === 'playing'
  if (!occupant) {
    return (
      <button
        type="button"
        className="billiards-chip billiards-chip-compact"
        disabled={busy || playing}
        onClick={() => onSit(seat)}
      >
        Seat {seat + 1}: {VIEW_TEXT.sitHere}
      </button>
    )
  }
  return (
    <div className="billiards-seat-pill">
      <span>
        {occupant.name}
        {isHost ? ` (${VIEW_TEXT.hostTag})` : ''}
      </span>
      {isMe && (
        <button type="button" className="billiards-link-btn" disabled={busy} onClick={onLeave}>
          {VIEW_TEXT.leaveSeat}
        </button>
      )}
    </div>
  )
}

const OnlineMatchActions = ({
  room,
  myUid,
  busy,
  onStart,
  onNextRack,
  onReturnLobby,
}: {
  room: BilliardsRoomState | null
  myUid: string
  busy: boolean
  onStart: () => void
  onNextRack: () => void
  onReturnLobby: () => void
}) => {
  if (!room) return null
  const mySeat = seatOf(room, myUid)
  const isHost = room.hostUid === myUid
  const bothSeated = Boolean(room.seats[0] && room.seats[1])

  if (isHost && room.status === 'lobby') {
    return (
      <button
        type="button"
        className="billiards-shoot billiards-shoot-compact"
        disabled={busy || !bothSeated}
        onClick={onStart}
      >
        {VIEW_TEXT.startMatch}
      </button>
    )
  }
  if (room.status === 'playing' && room.game?.phase === 'rack-over' && mySeat !== null) {
    return (
      <button
        type="button"
        className="billiards-shoot billiards-shoot-compact"
        disabled={busy}
        onClick={onNextRack}
      >
        {VIEW_TEXT.nextRack}
      </button>
    )
  }
  if (room.status === 'finished' && isHost) {
    return (
      <>
        <button
          type="button"
          className="billiards-shoot billiards-shoot-compact"
          disabled={busy || !bothSeated}
          onClick={onStart}
        >
          {VIEW_TEXT.rematch}
        </button>
        <button
          type="button"
          className="billiards-chip billiards-chip-compact"
          disabled={busy}
          onClick={onReturnLobby}
        >
          {VIEW_TEXT.backToLobby}
        </button>
      </>
    )
  }
  return null
}

const InviteDropdown = ({
  teammates,
  myUid,
  onInvite,
}: {
  teammates: readonly Teammate[]
  myUid: string
  onInvite: (uid: string) => void
}) => {
  const [open, setOpen] = useState(false)
  const invitable = teammates.filter((mate) => mate.uid !== myUid)
  return (
    <div className="billiards-invite-wrap">
      <button
        type="button"
        className="billiards-chip billiards-chip-compact"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {VIEW_TEXT.invite}
      </button>
      {open && (
        <div className="billiards-invite-menu">
          {invitable.length === 0 ? (
            <p className="billiards-hint">{VIEW_TEXT.noTeammates}</p>
          ) : (
            invitable.map((mate) => (
              <button
                key={mate.uid}
                type="button"
                className="billiards-chip billiards-chip-compact"
                onClick={() => {
                  onInvite(mate.uid)
                  setOpen(false)
                }}
              >
                {mate.displayName}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  )
}

const lobbyStatusHint = (room: BilliardsRoomState | null, myUid: string): string | null => {
  if (!room || room.status !== 'lobby') return null
  const bothSeated = Boolean(room.seats[0] && room.seats[1])
  if (!bothSeated) return VIEW_TEXT.waitingOpponent
  return room.hostUid === myUid ? null : VIEW_TEXT.waitingHostStart
}

const OnlineBar = (props: OnlineBarProps) => {
  const roomChoices = ONLINE_TABLE_IDS.includes(props.roomId as (typeof ONLINE_TABLE_IDS)[number])
    ? ONLINE_TABLE_IDS
    : [props.roomId, ...ONLINE_TABLE_IDS]
  const statusHint = lobbyStatusHint(props.room, props.myUid)

  return (
    <div className="billiards-online-bar">
      <div className="billiards-row">
        <select
          className="billiards-select"
          aria-label="Online table"
          value={props.roomId}
          onChange={(event) => props.onSelectRoom(event.currentTarget.value)}
        >
          {roomChoices.map((id) => (
            <option key={id} value={id}>
              {roomLabel(id)}
            </option>
          ))}
        </select>
        <SeatButton
          room={props.room}
          seat={0}
          myUid={props.myUid}
          busy={props.busy}
          onSit={props.onSit}
          onLeave={props.onLeave}
        />
        <SeatButton
          room={props.room}
          seat={1}
          myUid={props.myUid}
          busy={props.busy}
          onSit={props.onSit}
          onLeave={props.onLeave}
        />
        <OnlineMatchActions
          room={props.room}
          myUid={props.myUid}
          busy={props.busy}
          onStart={props.onStart}
          onNextRack={props.onNextRack}
          onReturnLobby={props.onReturnLobby}
        />
        <InviteDropdown teammates={props.teammates} myUid={props.myUid} onInvite={props.onInvite} />
      </div>
      {props.error && (
        <p className="billiards-error" role="alert">
          {props.error}
        </p>
      )}
      {statusHint && <p className="billiards-hint">{statusHint}</p>}
    </div>
  )
}

export { OnlineBar }
