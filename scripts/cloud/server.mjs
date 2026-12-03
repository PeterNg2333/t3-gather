import { createServer } from 'node:http'
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'

const password = process.env.GATHER_CHAT_PASSWORD
const token = process.env.GATHER_CONNECTOR_TOKEN
if (!password || !token || password === token || Math.min(password.length, token.length) < 24) {
  throw new Error('Set distinct GATHER_CHAT_PASSWORD and GATHER_CONNECTOR_TOKEN values of at least 24 characters.')
}
const digest = (value) => createHash('sha256').update(value).digest()
const chatAuth = digest('Basic ' + Buffer.from('gather:' + password).toString('base64'))
const agentAuth = digest('Bearer ' + token)
const dist = new URL('../../web/dist-cloud/', import.meta.url)
const files = new Map([['/', 'index.html']])
for (const name of await readdir(new URL('assets/', dist))) files.set('/assets/' + name, 'assets/' + name)
const types = { html: 'text/html', css: 'text/css', js: 'text/javascript' }

function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(data))
}

async function body(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') throw new Error('Expected JSON.')
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 256 * 1024) throw new Error('Request too large.')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString())
}

// A waiting poll belongs to one agent PC. Deliver each turn once, even if its connection drops.
let poll
let turn
function finishTurn(status, data) {
  clearTimeout(turn.timer)
  const { res } = turn
  turn = undefined
  json(res, status, data)
}

async function handle(req, res) {
  const path = req.url
  const connector = path.startsWith('/connector/')
  if (!timingSafeEqual(digest(req.headers.authorization ?? ''), connector ? agentAuth : chatAuth)) {
    if (!connector) res.setHeader('WWW-Authenticate', 'Basic realm="T3 Gather", charset="UTF-8"')
    return json(res, 401, { error: 'Authentication required.' })
  }
  if (req.method === 'GET' && files.has(path)) {
    const name = files.get(path)
    const data = await readFile(new URL(name, dist))
    res.writeHead(200, { 'Content-Type': types[name.split('.').at(-1)] ?? 'application/octet-stream', 'Cache-Control': 'private', 'X-Content-Type-Options': 'nosniff' })
    return res.end(data)
  }
  if (req.method === 'GET' && path === '/api/direct-bot/status') {
    return json(res, 200, { host: poll?.host ?? turn?.host ?? '', ready: poll?.ready ?? Boolean(turn) })
  }
  if (req.method !== 'POST') return json(res, 404, { error: 'Unknown endpoint.' })
  const data = await body(req)
  if (path === '/connector/poll') {
    if (typeof data.host !== 'string' || !data.host || data.host.length > 255 || typeof data.ready !== 'boolean') {
      return json(res, 400, { error: 'Invalid connector status.' })
    }
    if (poll || turn) return json(res, 409, { error: 'A connector is already active.' })
    poll = { res, host: data.host, ready: data.ready }
    const timer = setTimeout(() => { res.writeHead(204); res.end() }, data.ready ? 15000 : 3000)
    res.on('close', () => {
      clearTimeout(timer)
      if (poll?.res === res) poll = undefined
    })
    return
  }
  if (path === '/api/direct-bot') {
    if (typeof data.message !== 'string' || !data.message.trim() || data.message.length > 2000 ||
        (data.chatId !== undefined && (typeof data.chatId !== 'string' || data.chatId.length > 256))) {
      return json(res, 400, { error: 'Invalid chat message.' })
    }
    if (turn) return json(res, 409, { error: 'The agent is processing a message.' })
    if (!poll?.ready) return json(res, 503, { error: 'The agent PC or its local bridge is unavailable.' })
    const id = randomUUID()
    const timer = setTimeout(() => finishTurn(504, { error: 'The agent timed out. Check the turn on the agent PC.' }), 105000)
    turn = { id, host: poll.host, res, timer }
    json(poll.res, 200, { id, message: data.message, chatId: data.chatId })
    poll = undefined
    return
  }
  if (path === '/connector/result') {
    if (!turn || turn.id !== data.id) return json(res, 410, { error: 'Turn expired.' })
    const chatId = typeof data.chatId === 'string' ? data.chatId : undefined
    if (typeof data.reply === 'string' && data.reply.trim()) finishTurn(200, { chatId, reply: data.reply })
    else finishTurn(502, { chatId, error: typeof data.error === 'string' ? data.error : 'The agent returned no reply.' })
    return json(res, 200, { accepted: true })
  }
  json(res, 404, { error: 'Unknown endpoint.' })
}

createServer((req, res) => {
  handle(req, res).catch(() => json(res, 400, { error: 'Invalid request or missing cloud build.' }))
}).listen(Number(process.env.PORT ?? 8080), process.env.HOST ?? '0.0.0.0', () => console.log('Gather cloud relay listening.'))
