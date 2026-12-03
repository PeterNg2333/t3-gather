import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { hostname } from 'node:os'

const host = process.argv[2] ?? '127.0.0.1'
const port = 8789
const botHost = hostname()

const server = createServer(async (request, response) => {
  if (request.method === 'GET' && request.url === '/health') {
    response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ host: botHost }))
    return
  }
  if (request.method !== 'POST' || request.url !== '/message:send') {
    response.writeHead(404).end()
    return
  }

  let text
  try {
    const size = Number(request.headers['content-length'])
    if (!Number.isInteger(size) || size <= 0 || size > 16_384) {
      response.writeHead(413).end()
      return
    }
    let body = ''
    request.setEncoding('utf8')
    for await (const chunk of request) body += chunk
    text = JSON.parse(body)?.message?.parts?.[0]?.text
  } catch {
    response.writeHead(400).end()
    return
  }
  if (typeof text !== 'string' || !text.trim() || text.length > 2000) {
    response.writeHead(400).end()
    return
  }

  response.writeHead(200, { 'Content-Type': 'application/a2a+json' }).end(JSON.stringify({
    message: {
      messageId: randomUUID(),
      role: 'ROLE_AGENT',
      parts: [{ text: `Mock reply from ${botHost}: “${text}”` }],
    },
  }))
})

server.listen(port, host, () => {
  console.log(`Mock teammate bot on ${botHost}: http://${host}:${port}`)
})
