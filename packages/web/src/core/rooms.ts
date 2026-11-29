import { roomSnapshot } from '@t3-gather/shared'

type RoomKey = { gameId: string; roomId: string }
type Snapshot = ReturnType<typeof roomSnapshot.parse>
type RoomStore = {
  read: (key: RoomKey, signal?: AbortSignal) => Promise<Snapshot | null>
  send: (key: RoomKey, revision: number, player: string, action: unknown) => Promise<Snapshot>
}

const createHttpRoomStore = (serverUrl = ''): RoomStore => {
  const baseUrl = serverUrl.replace(/\/$/, '')
  const request = async ({ gameId, roomId }: RoomKey, options?: RequestInit) => {
    const timeout = AbortSignal.timeout(10_000)
    const signal = options?.signal ? AbortSignal.any([options.signal, timeout]) : timeout
    const response = await fetch(
      `${baseUrl}/api/games/${encodeURIComponent(gameId)}/rooms/${encodeURIComponent(roomId)}`,
      { ...options, signal },
    )
    if (!response.ok) {
      const body: { error?: unknown } | null = await response.json().catch(() => null)
      const message = typeof body?.error === 'string' ? body.error : `Room request failed (${response.status}).`
      throw new Error(message)
    }
    return response.json()
  }

  return {
    read: async (key, signal) => {
      const data = await request(key, { signal })
      return data === null ? null : roomSnapshot.parse(data)
    },
    send: async (key, revision, player, action) => roomSnapshot.parse(await request(key, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ revision, player, action }),
    })),
  }
}

const createRoomService = (store: RoomStore, player: string) => {
  let writeGeneration = 0

  const watch = (
    key: RoomKey,
    onSnapshot: (snapshot: Snapshot | null) => void,
    onError: (error: unknown) => void,
  ) => {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    const poll = async () => {
      const generation = writeGeneration
      try {
        const snapshot = await store.read(key, controller.signal)
        if (!controller.signal.aborted && generation === writeGeneration) onSnapshot(snapshot)
      } catch (error) {
        if (!controller.signal.aborted) onError(error)
      }
      if (!controller.signal.aborted) timer = setTimeout(poll, 750)
    }
    void poll()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }

  return {
    watch,
    send: async (key: RoomKey, revision: number, action: unknown) => {
      const next = await store.send(key, revision, player, action)
      writeGeneration++
      return next
    },
  }
}

type RoomService = ReturnType<typeof createRoomService>

export { createHttpRoomStore, createRoomService }
export type { RoomService, RoomStore, Snapshot }
