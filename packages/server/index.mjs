import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { handleRoomRequest, sendJson } from './room-http.mjs'

const dist = new URL('../web/dist/', import.meta.url)
const assets = /^\/assets\/[a-zA-Z0-9_.-]+\.(js|css)$/
const roomRoute = /^\/api\/games\/([a-z0-9-]+)\/rooms\/([a-z0-9-]{1,48})$/
const contentTypes = {
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
}

const server = createServer(async (request, response) => {
  const path = (request.url ?? '/').split('?', 1)[0]
  const room = roomRoute.exec(path)
  if (room) {
    return handleRoomRequest(request, response, room[1], room[2]).catch(() =>
      sendJson(response, 500, { error: 'Could not process the room request.' }),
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

const host = process.env.HOST ?? '127.0.0.1'
const port = Number(process.env.PORT ?? 8787)
server.listen(port, host, () => {
  console.log(`T3 Gather listening on http://${host}:${server.address().port}`)
})
