import { useEffect, useRef, useState } from 'preact/hooks'
import type { RoomService, Snapshot } from './rooms'

const useRoom = (rooms: RoomService, gameId: string, roomId: string) => {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [ready, setReady] = useState(false)
  const [connectionError, setConnectionError] = useState('')
  const [actionError, setActionError] = useState('')
  const [pending, setPending] = useState(false)
  const submitting = useRef(false)

  useEffect(() => rooms.watch({ gameId, roomId }, next => {
    setSnapshot(next)
    setReady(true)
    setConnectionError('')
  }, error => {
    setConnectionError(error instanceof Error ? error.message : 'Room unavailable.')
  }), [rooms, gameId, roomId])

  const send = async (action: unknown) => {
    if (!ready || connectionError || submitting.current) return
    submitting.current = true
    setPending(true)
    setActionError('')
    try {
      const next = await rooms.send({ gameId, roomId }, snapshot?.revision ?? 0, action)
      setSnapshot(current => current && current.revision > next.revision ? current : next)
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not update the room.')
    } finally {
      submitting.current = false
      setPending(false)
    }
  }

  return {
    snapshot,
    disabled: !ready || pending || Boolean(connectionError),
    status: connectionError || actionError || (!ready ? 'Connecting to room…' : ''),
    send,
  }
}

export { useRoom }
