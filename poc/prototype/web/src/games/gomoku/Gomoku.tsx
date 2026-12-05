import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import type { GameProps } from '../../core/games'
import {
  BOARD_SIZE,
  COLUMN_LABELS,
  STAR_POINTS,
  cellIndex,
  changeGomoku,
  coordLabel,
  newGomokuState,
  normalizeGomokuState,
  otherStone,
  parseWinningLine,
  seatOf,
  stoneLabel,
} from './game'
import type { GomokuAction, GomokuState, Stone } from './game'
import './gomoku.css'

const rows = Array.from({ length: BOARD_SIZE }, (_, index) => index)
const cols = Array.from({ length: BOARD_SIZE }, (_, index) => index)
const starSet = new Set(STAR_POINTS.map(([row, col]) => cellIndex(row, col)))

export function Gomoku({ services, location, teammates, invite, chat }: GameProps) {
  const room = useMemo(() => services.openRoom<GomokuState>(location.roomId), [services, location.roomId])
  const [state, setState] = useState<GomokuState>(() => newGomokuState())
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirmResign, setConfirmResign] = useState(false)
  const [focusCell, setFocusCell] = useState(() => cellIndex(7, 7))
  const cellRefs = useRef<Array<HTMLButtonElement | null>>([])

  useEffect(() => {
    setLoaded(false)
    setError('')
    setConfirmResign(false)
    return room.subscribe(
      next => {
        try {
          setState(normalizeGomokuState(next))
          setLoaded(true)
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : 'Could not read this Gomoku room.')
        }
      },
      failure => setError(failure.message),
    )
  }, [room])

  useEffect(() => {
    if (state.status !== 'playing') setConfirmResign(false)
  }, [state.status])

  const me = services.player
  const mySeat = seatOf(state, me.uid)
  const myTurn = state.status === 'playing' && mySeat === state.turn
  const winningSet = useMemo(() => new Set(parseWinningLine(state.winningLine)), [state.winningLine])
  const onlineByUid = useMemo(() => new Map(teammates.map(person => [person.uid, person.online])), [teammates])
  const invitable = useMemo(
    () => teammates.filter(person => person.uid !== me.uid && person.uid !== state.players.B.uid && person.uid !== state.players.W.uid),
    [teammates, me.uid, state.players.B.uid, state.players.W.uid],
  )

  async function act(action: GomokuAction) {
    setBusy(true)
    setError('')
    try {
      await room.transact((current, turn) => changeGomoku(current, action, turn))
      if (action.type === 'resign') setConfirmResign(false)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not update the match.')
    } finally {
      setBusy(false)
    }
  }

  async function sendInvite(uid: string) {
    setBusy(true)
    setError('')
    try {
      await invite(uid)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not send invitation.')
    } finally {
      setBusy(false)
    }
  }

  function handleCellKey(event: KeyboardEvent<HTMLButtonElement>, row: number, col: number) {
    let nextRow = row
    let nextCol = col
    if (event.key === 'ArrowUp') nextRow = Math.max(0, row - 1)
    else if (event.key === 'ArrowDown') nextRow = Math.min(BOARD_SIZE - 1, row + 1)
    else if (event.key === 'ArrowLeft') nextCol = Math.max(0, col - 1)
    else if (event.key === 'ArrowRight') nextCol = Math.min(BOARD_SIZE - 1, col + 1)
    else return
    event.preventDefault()
    const nextIndex = cellIndex(nextRow, nextCol)
    setFocusCell(nextIndex)
    cellRefs.current[nextIndex]?.focus()
  }

  const activeSeat = state.players[state.turn]
  const winnerSeat = state.winner === 'B' || state.winner === 'W' ? state.players[state.winner] : null
  const rematchCount = Number(state.rematchVotes.B) + Number(state.rematchVotes.W)
  const votedRematch = Boolean(mySeat && state.rematchVotes[mySeat])

  let statusText = 'Connecting to table…'
  if (loaded) {
    if (state.status === 'waiting') {
      if (mySeat) {
        statusText = `You are ${stoneLabel(mySeat)}. Waiting for an opponent to take ${stoneLabel(otherStone(mySeat))}.`
      } else if (state.players.B.uid || state.players.W.uid) {
        const waitingPlayer = state.players.B.uid ? state.players.B.name : state.players.W.name
        statusText = `${waitingPlayer} is waiting for an opponent. Take the open seat to start.`
      } else {
        statusText = 'Take a seat and invite a teammate to play five-in-a-row.'
      }
    } else if (state.status === 'playing') {
      if (myTurn) statusText = `Your turn (${stoneLabel(mySeat!)}). Place a stone on the board.`
      else if (mySeat) statusText = `Waiting for ${activeSeat.name} (${stoneLabel(state.turn)})…`
      else statusText = `Spectating · ${activeSeat.name} (${stoneLabel(state.turn)}) to move.`
    } else if (state.winner === 'draw') {
      statusText = 'Draw — all 225 intersections are filled.'
    } else if (winnerSeat) {
      const reason = state.finishReason === 'resign' ? 'by resignation' : 'with five in a row'
      statusText = `${winnerSeat.name} (${stoneLabel(state.winner as Stone)}) wins ${reason}!`
    }
  }

  function renderSeat(color: Stone) {
    const seat = state.players[color]
    const occupied = Boolean(seat.uid)
    const isMe = seat.uid === me.uid
    const isTurn = state.status === 'playing' && state.turn === color
    const isWinner = state.status === 'finished' && state.winner === color
    const online = isMe ? true : onlineByUid.get(seat.uid) ?? false

    return (
      <article className={'gomoku-seat' + (isTurn ? ' is-turn' : '') + (isWinner ? ' is-winner' : '')} data-seat={color}>
        <div className="gomoku-seat-head">
          <span className={'gomoku-token gomoku-token--' + color.toLowerCase()} aria-hidden="true" />
          <div className="gomoku-seat-meta">
            <strong>{occupied ? seat.name : `${stoneLabel(color)} · Open seat`}</strong>
            <small>
              {occupied ? (
                <>
                  <i className={online ? 'online-dot' : 'offline-dot'} />
                  {isMe ? 'You' : online ? 'Online' : 'Offline'} · {stoneLabel(color)}
                </>
              ) : (
                color === 'B' ? 'Moves first' : 'Moves second'
              )}
            </small>
          </div>
          <span className="gomoku-score" aria-label={`${stoneLabel(color)} wins`}>{state.scores[color]}</span>
        </div>
        <div className="gomoku-seat-actions">
          {!occupied && (state.status === 'waiting' || !mySeat) && (
            <button disabled={busy || !loaded || (Boolean(mySeat) && state.status !== 'waiting')} onClick={() => void act({ type: 'sit', color })}>
              {mySeat ? `Switch to ${stoneLabel(color)}` : `Play ${stoneLabel(color)}`}
            </button>
          )}
          {isMe && state.status !== 'playing' && (
            <button className="secondary" disabled={busy} onClick={() => void act({ type: 'leave' })}>Leave seat</button>
          )}
          {occupied && !isMe && (
            <button className="secondary" onClick={() => chat(seat.uid)}>Chat</button>
          )}
        </div>
      </article>
    )
  }

  const lastMoveCoord = state.lastMove >= 0
    ? coordLabel(Math.floor(state.lastMove / BOARD_SIZE), state.lastMove % BOARD_SIZE)
    : '—'

  return (
    <section className="gomoku" aria-label="Gomoku match">
      <header className="gomoku-header">
        <div>
          <p className="gomoku-eyebrow">
            Table <code>{location.roomId}</code>
            {state.round > 0 && ` · Round ${state.round}`}
            {state.scores.draws > 0 && ` · ${state.scores.draws} draw${state.scores.draws > 1 ? 's' : ''}`}
          </p>
          <h2>Gomoku</h2>
        </div>
        <div className="gomoku-stats">
          <span>Moves <strong>{state.moveCount}</strong></span>
          <span>Last <strong>{lastMoveCoord}</strong></span>
        </div>
      </header>

      <div className={'gomoku-status' + (myTurn ? ' is-your-turn' : '') + (state.status === 'finished' ? ' is-finished' : '')} role="status" aria-live="polite">
        {statusText}
      </div>

      <div className="gomoku-seats">
        {renderSeat('B')}
        {renderSeat('W')}
      </div>

      <div className="gomoku-stage">
        <div className="gomoku-board-frame">
          <div className="gomoku-board" role="grid" aria-label="15 by 15 Gomoku board">
            {rows.map(row => (
              <div className="gomoku-row" role="row" key={row}>
                {cols.map(col => {
                  const index = cellIndex(row, col)
                  const cell = state.board[index]
                  const isLast = state.lastMove === index
                  const isWinning = winningSet.has(index)
                  const canPlace = loaded && myTurn && cell === '.' && !busy
                  const label = `${coordLabel(row, col)}, ${cell === 'B' ? 'Black stone' : cell === 'W' ? 'White stone' : 'empty'}`

                  return (
                    <button
                      key={col}
                      ref={element => { cellRefs.current[index] = element }}
                      type="button"
                      role="gridcell"
                      className={
                        'gomoku-cell' +
                        (row === 0 ? ' is-top' : '') +
                        (row === BOARD_SIZE - 1 ? ' is-bottom' : '') +
                        (col === 0 ? ' is-left' : '') +
                        (col === BOARD_SIZE - 1 ? ' is-right' : '') +
                        (starSet.has(index) ? ' is-star' : '') +
                        (canPlace ? ' is-playable' : '') +
                        (mySeat ? ` preview-${mySeat.toLowerCase()}` : '') +
                        (isLast ? ' is-last' : '') +
                        (isWinning ? ' is-winning' : '')
                      }
                      aria-label={label}
                      data-coord={coordLabel(row, col)}
                      tabIndex={focusCell === index ? 0 : -1}
                      aria-disabled={!canPlace}
                      onFocus={() => setFocusCell(index)}
                      onKeyDown={event => handleCellKey(event, row, col)}
                      onClick={() => { if (canPlace) void act({ type: 'place', row, col }) }}
                    >
                      {cell !== '.' && (
                        <span className={'gomoku-stone gomoku-stone--' + cell.toLowerCase()} aria-hidden="true" />
                      )}
                      {row === BOARD_SIZE - 1 && col % 2 === 0 && (
                        <span className="gomoku-axis-col" aria-hidden="true">{COLUMN_LABELS[col]}</span>
                      )}
                      {col === 0 && row % 2 === 0 && (
                        <span className="gomoku-axis-row" aria-hidden="true">{BOARD_SIZE - row}</span>
                      )}
                    </button>
                  )
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="gomoku-controls">
        {state.status === 'playing' && mySeat && (
          confirmResign ? (
            <>
              <button className="gomoku-danger" disabled={busy} onClick={() => void act({ type: 'resign' })}>Confirm resign</button>
              <button className="secondary" disabled={busy} onClick={() => setConfirmResign(false)}>Cancel</button>
            </>
          ) : (
            <button className="secondary" disabled={busy} onClick={() => setConfirmResign(true)}>Resign</button>
          )
        )}
        {state.status === 'finished' && mySeat && state.players.B.uid && state.players.W.uid && (
          <button disabled={busy || votedRematch} onClick={() => void act({ type: 'rematch' })}>
            {votedRematch ? `Waiting for opponent… (${rematchCount}/2)` : rematchCount > 0 ? 'Accept rematch (Swap sides)' : 'Rematch (Swap sides)'}
          </button>
        )}
        {!mySeat && state.status === 'waiting' && (
          <button disabled={busy || !loaded} onClick={() => void act({ type: 'sit' })}>Take open seat</button>
        )}
      </div>

      {state.status === 'waiting' && invitable.length > 0 && (
        <section className="gomoku-invite-bar" aria-label="Invite a teammate">
          <span>Invite to this table:</span>
          <div>
            {invitable.map(person => (
              <button key={person.uid} className="secondary" disabled={busy} onClick={() => void sendInvite(person.uid)}>
                <i className={person.online ? 'online-dot' : 'offline-dot'} />
                Invite {person.name}
              </button>
            ))}
          </div>
        </section>
      )}

      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}
