import { randomUUID } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin, PreviewServer, ViteDevServer } from 'vite'
import type { PeerMessage } from './web/src/peer-chat'

const sendJson = (response: ServerResponse, status: number, body: object) => {
  response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  response.end(JSON.stringify(body))
}

const readMessage = async (request: IncomingMessage) => {
  const size = Number(request.headers['content-length'])
  if (!Number.isInteger(size) || size < 1 || size > 16_384) return

  let body = ''
  request.setEncoding('utf8')
  for await (const chunk of request) body += chunk
  const input = JSON.parse(body)
  const text = typeof input?.text === 'string' ? input.text.trim() : ''
  if (!text || text.length > 2000) return
  if (typeof input.senderId !== 'string' || !/^[a-f0-9]{32}$/.test(input.senderId)) return
  return { senderId: input.senderId as string, text }
}

const peerChat = (): Plugin => {
  const rooms = new Map<string, PeerMessage[]>()

  const handleRequest = async (request: IncomingMessage, response: ServerResponse) => {
    const room = new URL(request.url ?? '/', 'http://localhost').searchParams.get('room') ?? 'main'
    if (!/^[a-z0-9-]{1,48}$/.test(room)) return sendJson(response, 400, { error: 'Invalid chat room.' })

    const messages = rooms.get(room)
    if (request.method === 'GET') return sendJson(response, 200, { messages: messages ?? [] })
    if (request.method !== 'POST') return sendJson(response, 405, { error: 'Method not allowed.' })
    if (request.headers['sec-fetch-site'] === 'cross-site' ||
      request.headers['content-type'] !== 'application/json') {
      return sendJson(response, 403, { error: 'Send messages from the Gather page.' })
    }

    const input = await readMessage(request)
    if (!input) return sendJson(response, 400, { error: 'Enter a message up to 2,000 characters.' })

    // Read the room after the request body so concurrent sends use the same array.
    const current = rooms.get(room) ?? []
    if (!rooms.has(room) && rooms.size >= 32) {
      const oldest = rooms.keys().next().value
      if (oldest !== undefined) rooms.delete(oldest)
    }
    current.push({ id: randomUUID(), ...input })
    if (current.length > 100) current.shift()
    rooms.set(room, current)
    return sendJson(response, 200, { messages: current })
  }

  const register = (server: ViteDevServer | PreviewServer) => {
    server.middlewares.use('/api/peer-chat', (request, response) => {
      void handleRequest(request, response).catch(() => sendJson(response, 400, { error: 'Invalid chat request.' }))
    })
  }

  return { name: 'gather-peer-chat', configureServer: register, configurePreviewServer: register }
}

export { peerChat }
