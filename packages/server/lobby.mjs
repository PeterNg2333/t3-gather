import { randomUUID } from 'node:crypto'
import { lobbyActionSchema, lobbySnapshotSchema } from '@t3-gather/shared'
import { sendJson } from './room-http.mjs'

const peerTtlMs = 25_000
const maxEvents = 60
const maxBodyBytes = 8192

const lobbies = new Map()

const getOrCreateLobby = (lobbyId) => {
  let lobby = lobbies.get(lobbyId)
  if (!lobby) {
    lobby = { peers: new Map(), events: [] }
    lobbies.set(lobbyId, lobby)
  }
  return lobby
}

const pruneLobby = (lobby, now) => {
  for (const [id, peer] of lobby.peers.entries()) {
    if (now - peer.updatedAt > peerTtlMs) lobby.peers.delete(id)
  }
  if (lobby.events.length > maxEvents) {
    lobby.events.splice(0, lobby.events.length - maxEvents)
  }
}

const toSnapshot = (lobby, now) =>
  lobbySnapshotSchema.parse({
    peers: Array.from(lobby.peers.values()),
    events: lobby.events,
    serverTime: now,
  })

const readJsonBody = async (request) => {
  const chunks = []
  let bytes = 0
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length
    if (bytes > maxBodyBytes) return { tooLarge: true }
    chunks.push(chunk)
  }
  try {
    return { data: JSON.parse(Buffer.concat(chunks).toString('utf8')) }
  } catch {
    return { invalidJson: true }
  }
}

const handleLobbyRequest = async (request, response, lobbyId) => {
  const now = Date.now()
  const lobby = getOrCreateLobby(lobbyId)

  if (request.method === 'GET') {
    pruneLobby(lobby, now)
    return sendJson(response, 200, toSnapshot(lobby, now))
  }

  if (request.method !== 'POST') {
    response.setHeader('Allow', 'GET, POST')
    return sendJson(response, 405, { error: 'Method not allowed.' })
  }

  const body = await readJsonBody(request)
  if (body.tooLarge) {
    response.setHeader('Connection', 'close')
    return sendJson(response, 413, { error: 'Lobby command is too large.' })
  }
  if (body.invalidJson) {
    return sendJson(response, 400, { error: 'Invalid request body.' })
  }

  const parsed = lobbyActionSchema.safeParse(body.data)
  if (!parsed.success) {
    return sendJson(response, 400, { error: 'Invalid lobby action.' })
  }

  const action = parsed.data
  if (action.type === 'presence') {
    lobby.peers.set(action.player, {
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
    lobby.events.push({
      ...action,
      id: randomUUID(),
      createdAt: now,
    })
  }

  pruneLobby(lobby, now)
  return sendJson(response, 200, toSnapshot(lobby, now))
}

export { handleLobbyRequest }
