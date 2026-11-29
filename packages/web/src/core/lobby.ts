import {
  lobbyActionSchema,
  lobbySnapshotSchema,
} from '@t3-gather/shared'
import type {
  AmmoEffect,
  Direction,
  LobbyAction,
  LobbyEvent,
  LobbyPresence,
  LobbySnapshot,
  PeerStatus,
} from '@t3-gather/shared'

type LobbyStore = {
  read: (lobbyId: string, signal?: AbortSignal) => Promise<LobbySnapshot>
  send: (lobbyId: string, action: LobbyAction) => Promise<LobbySnapshot>
}

type LobbyClientPayload =
  | {
      type: 'presence'
      name: string
      worldId: string
      roomId: string
      avatarId: string
      status: PeerStatus
      note?: string
      x: number
      y: number
      facing?: Direction
      charredUntil?: number
    }
  | {
      type: 'chat'
      senderName: string
      worldId: string
      roomId: string
      text: string
      broadcast?: boolean
      toPeerId?: string
    }
  | {
      type: 'shoot'
      senderName: string
      worldId: string
      roomId: string
      ammoId: string
      effect: AmmoEffect
      startX: number
      startY: number
      tx: number
      ty: number
      targetId?: string
    }

const createHttpLobbyStore = (serverUrl = ''): LobbyStore => {
  const baseUrl = serverUrl.replace(/\/$/, '')
  const request = async (lobbyId: string, options?: RequestInit) => {
    const timeout = AbortSignal.timeout(5_000)
    const signal = options?.signal ? AbortSignal.any([options.signal, timeout]) : timeout
    const response = await fetch(`${baseUrl}/api/lobby/${encodeURIComponent(lobbyId)}`, {
      ...options,
      signal,
    })
    if (!response.ok) {
      const body: { error?: unknown } | null = await response.json().catch(() => null)
      const message = typeof body?.error === 'string' ? body.error : `Lobby request failed (${response.status}).`
      throw new Error(message)
    }
    return lobbySnapshotSchema.parse(await response.json())
  }

  return {
    read: (lobbyId, signal) => request(lobbyId, { signal }),
    send: (lobbyId, action) =>
      request(lobbyId, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(lobbyActionSchema.parse(action)),
      }),
  }
}

const createMemoryLobbyStore = (): LobbyStore => {
  const lobbies = new Map<string, { peers: Map<string, LobbyPresence>; events: LobbyEvent[] }>()
  const ensure = (lobbyId: string) => {
    let entry = lobbies.get(lobbyId)
    if (!entry) {
      entry = { peers: new Map(), events: [] }
      lobbies.set(lobbyId, entry)
    }
    return entry
  }

  return {
    read: async (lobbyId) => {
      const now = Date.now()
      const entry = ensure(lobbyId)
      return {
        peers: Array.from(entry.peers.values()),
        events: entry.events.slice(-60),
        serverTime: now,
      }
    },
    send: async (lobbyId, rawAction) => {
      const now = Date.now()
      const action = lobbyActionSchema.parse(rawAction)
      const entry = ensure(lobbyId)
      if (action.type === 'presence') {
        entry.peers.set(action.player, {
          id: action.player,
          name: action.name,
          worldId: action.worldId,
          roomId: action.roomId,
          avatarId: action.avatarId,
          status: action.status,
          note: action.note ?? '',
          x: action.x,
          y: action.y,
          facing: action.facing ?? 'down',
          charredUntil: action.charredUntil ?? 0,
          updatedAt: now,
        })
      } else {
        entry.events.push({
          ...action,
          id: `${now}-${entry.events.length}`,
          createdAt: now,
        })
        if (entry.events.length > 60) entry.events.splice(0, entry.events.length - 60)
      }
      return {
        peers: Array.from(entry.peers.values()),
        events: entry.events.slice(),
        serverTime: now,
      }
    },
  }
}

const createLobbyService = (store: LobbyStore, playerId: string) => {
  const watch = (
    lobbyId: string,
    onSnapshot: (snapshot: LobbySnapshot) => void,
    onError?: (error: unknown) => void,
  ) => {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    const poll = async () => {
      try {
        const snapshot = await store.read(lobbyId, controller.signal)
        if (!controller.signal.aborted) onSnapshot(snapshot)
      } catch (error) {
        if (!controller.signal.aborted && onError) onError(error)
      }
      if (!controller.signal.aborted) timer = setTimeout(poll, 1200)
    }
    void poll()
    return () => {
      controller.abort()
      if (timer) clearTimeout(timer)
    }
  }

  return {
    watch,
    send: (lobbyId: string, payload: LobbyClientPayload) =>
      store.send(lobbyId, { ...payload, player: playerId } as LobbyAction),
  }
}

type LobbyService = ReturnType<typeof createLobbyService>

export { createHttpLobbyStore, createLobbyService, createMemoryLobbyStore }
export type { LobbyClientPayload, LobbyService, LobbyStore }
