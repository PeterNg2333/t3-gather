import { roomCommand } from '@t3-gather/shared'
import { roomResponse } from './rooms.mjs'

const sendJson = (response, status, data) => {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  })
  response.end(JSON.stringify(data))
}

const maxCommandBytes = 8192

const handleRoomRequest = async (request, response, gameId, roomId) => {
  if (request.method === 'GET') {
    return sendJson(response, ...roomResponse(gameId, roomId))
  }
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'GET, POST')
    return sendJson(response, 405, { error: 'Method not allowed.' })
  }

  const chunks = []
  let bytes = 0
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length
    if (bytes > maxCommandBytes) break
    chunks.push(chunk)
  }
  if (bytes > maxCommandBytes) {
    response.setHeader('Connection', 'close')
    return sendJson(response, 413, { error: 'Room command is too large.' })
  }

  let body
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    return sendJson(response, 400, { error: 'Invalid request body.' })
  }

  const command = roomCommand.safeParse(body)
  if (!command.success) return sendJson(response, 400, { error: 'Invalid room command.' })
  sendJson(response, ...roomResponse(gameId, roomId, command.data))
}

export { handleRoomRequest, sendJson }
