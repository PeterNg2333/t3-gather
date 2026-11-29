import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { handleLobbyRequest } from './lobby.mjs'
import { handleRoomRequest, sendJson } from './room-http.mjs'

const dist = new URL('../web/dist/', import.meta.url)
const assets = /^\/assets\/(?:[a-z0-9-]+\/)?[a-zA-Z0-9_.-]+\.(js|css|png|webp|svg|json)$/
const roomRoute = /^\/api\/games\/([a-z0-9-]+)\/rooms\/([a-z0-9-]{1,48})$/
const lobbyRoute = /^\/api\/lobby\/([a-z0-9-]{1,48})$/
const contentTypes = {
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  png: 'image/png',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  json: 'application/json; charset=utf-8',
}

const createAppServer = () =>
  createServer(async (request, response) => {
    const path = (request.url ?? '/').split('?', 1)[0]
    const room = roomRoute.exec(path)
    if (room) {
      return handleRoomRequest(request, response, room[1], room[2]).catch(() =>
        sendJson(response, 500, { error: 'Could not process the room request.' }),
      )
    }

    const lobby = lobbyRoute.exec(path)
    if (lobby) {
      return handleLobbyRequest(request, response, lobby[1]).catch(() =>
        sendJson(response, 500, { error: 'Could not process the lobby request.' }),
      )
    }

    const asset = path === '/' ? ['/index.html', 'html'] : assets.exec(path)
    if (request.method !== 'GET' || !asset) {
      return sendJson(response, 404, { error: 'Not found.' })
    }

    const [file, extension] = asset
    try {
      const content = await readFile(new URL(file.slice(1), dist))
      response.writeHead(200, { 'Content-Type': contentTypes[extension] })
      response.end(content)
    } catch (error) {
      if (error.code === 'ENOENT') {
        return sendJson(response, 404, { error: 'Not found. Run pnpm build to serve the app.' })
      }
      sendJson(response, 500, { error: 'Could not read the app.' })
    }
  })

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isMain) {
  const server = createAppServer()
  const host = process.env.HOST ?? '127.0.0.1'
  const port = Number(process.env.PORT ?? 8787)
  server.listen(port, host, () => {
    console.log(`T3 Gather listening on http://${host}:${server.address().port}`)
  })
}

export { createAppServer }
