import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { hostname } from 'node:os'
import { realpathSync } from 'node:fs'
import { createT3Connection, workspaceKey } from './t3.mjs'

const port = 8792
const localAddress = `http://127.0.0.1:${port}`
const callbackUrl = new URL('/oauth/callback', localAddress)
const endpoint = new URL(process.env.GATHER_T3_MCP_URL ?? 'http://127.0.0.1:3773/mcp')
const workspacePath = process.env.GATHER_T3_PROJECT_PATH
const instanceId = process.env.GATHER_T3_BOT_PROVIDER_INSTANCE?.trim()
const model = process.env.GATHER_T3_BOT_MODEL?.trim()

if (!['127.0.0.1', 'localhost', '[::1]'].includes(endpoint.hostname) ||
  !['http:', 'https:'].includes(endpoint.protocol) || endpoint.pathname !== '/mcp') {
  throw new Error('GATHER_T3_MCP_URL must identify this PC’s local T3 /mcp endpoint.')
}
if (!workspacePath) throw new Error('Set GATHER_T3_PROJECT_PATH to the T3 test project folder.')
if (!instanceId || !model) {
  throw new Error('Set GATHER_T3_BOT_PROVIDER_INSTANCE and GATHER_T3_BOT_MODEL for the dedicated text-only provider.')
}

const workspace = workspaceKey(realpathSync(workspacePath))
const prompt = process.env.GATHER_T3_BOT_PROMPT?.trim() ||
  'You are the T3 Gather connectivity test bot. Reply briefly using only the conversation.'
const t3 = createT3Connection(endpoint, workspace, callbackUrl)
const threads = new Map()
let busy = false

const json = (response, status, body, contentType = 'application/json') => {
  response.writeHead(status, { 'Content-Type': contentType, 'Cache-Control': 'no-store' })
  response.end(JSON.stringify(body))
}

const readMessage = async (request) => {
  const bytes = Number(request.headers['content-length'])
  if (!Number.isInteger(bytes) || bytes < 1 || bytes > 16_384) return

  request.setEncoding('utf8')
  let body = ''
  for await (const chunk of request) body += chunk
  try {
    const { message } = JSON.parse(body)
    const text = message?.parts?.[0]?.text
    const messageId = message?.messageId
    const contextId = message?.contextId
    if (message?.role !== 'ROLE_USER' || typeof text !== 'string' || !text.trim() || text.length > 2000) return
    if (typeof messageId !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(messageId)) return
    if (contextId !== undefined && (typeof contextId !== 'string' || !/^[a-f0-9-]{36}$/.test(contextId))) return
    return { text: text.trim(), messageId, contextId }
  } catch {
    return
  }
}

const replyToMessage = async (request, response) => {
  if (!t3.projectId) return json(response, 503, { error: 'Approve this bridge on the teammate PC first.' })

  const message = await readMessage(request)
  if (!message) return json(response, 400, { error: 'Send a text message up to 2,000 characters.' })
  let contextId = message.contextId
  let threadId = threads.get(contextId)
  if (contextId && !threadId) {
    return json(response, 404, { error: 'The chat has expired. Select New Chat to start again.' })
  }
  if (busy) return json(response, 409, { error: 'The teammate agent is already processing a message.' })

  busy = true
  try {
    let runId
    if (threadId) {
      const sent = await t3.call('t3_thread_send', { threadId, mode: 'queue', message: message.text })
      runId = sent.runId
    } else {
      const launched = await t3.call('t3_thread_launch', {
        projectId: t3.projectId,
        runtimeMode: 'approval-required',
        modelSelection: { instanceId, model },
        title: 'Gather Test Bot',
        message: `${prompt}\n\nUser message:\n${message.text}`,
        clientRequestId: message.messageId,
      })
      threadId = launched.threadId
      runId = launched.runId
      contextId = randomUUID()
      threads.set(contextId, threadId)
    }

    const deadline = Date.now() + 85_000
    while (Date.now() < deadline) {
      const run = await t3.call('t3_thread_wait', { threadId, runId, timeoutMs: 5000 })
      if (run.status === 'waiting') {
        return json(response, 409, { contextId, error: 'The teammate agent needs input or approval in T3 Desktop.' })
      }
      if (run.timedOut) continue
      if (run.status !== 'completed') {
        return json(response, 502, { contextId, error: 'The teammate agent could not complete this turn.' })
      }
      const record = await t3.call('t3_thread_read', {
        threadId, view: 'messages', limit: 30, maxCharsPerItem: 20_000,
      })
      const reply = record.items.find((item) =>
        item.runId === runId && item.type === 'assistant_message' && item.text?.trim())?.text
      if (!reply) return json(response, 502, { contextId, error: 'The teammate agent returned no text reply.' })
      return json(response, 200, {
        message: { messageId: randomUUID(), contextId, role: 'ROLE_AGENT', parts: [{ text: reply }] },
      }, 'application/a2a+json')
    }
    return json(response, 504, { contextId, error: 'The teammate agent is still running. Check T3 Desktop.' })
  } catch (error) {
    console.error(error.message)
    return json(response, 502, { contextId, error: 'The T3 bridge could not complete this request. Check its terminal.' })
  } finally {
    busy = false
  }
}

const handle = async (request, response) => {
  if (!/^(localhost|127\.0\.0\.1)(?::\d+)?$/.test(request.headers.host ?? '')) {
    return json(response, 403, { error: 'Use the local bridge address.' })
  }
  const url = new URL(request.url, localAddress)
  if (request.method === 'GET' && url.pathname === '/health') {
    return json(response, 200, { host: hostname(), service: 't3-agent-bridge', ready: Boolean(t3.projectId) })
  }
  if (request.method === 'GET' && url.pathname === '/authorize') {
    if (t3.projectId) return json(response, 200, { ready: true })
    if (!t3.authorizationUrl) return json(response, 503, { error: 'The T3 bridge authorization is unavailable.' })
    response.writeHead(302, { Location: t3.authorizationUrl, 'Cache-Control': 'no-store' })
    return response.end()
  }
  if (request.method === 'GET' && url.pathname === callbackUrl.pathname) {
    const approved = await t3.approve(url.searchParams.get('code'), url.searchParams.get('state'))
    response.writeHead(approved ? 200 : 400, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' })
    response.end(approved ? 'T3 Gather Bridge is ready. You can close this tab.' : 'Approval failed. Restart the bridge and try again.')
    return
  }
  if (request.method !== 'POST' || url.pathname !== '/message:send') {
    return json(response, 404, { error: 'Unknown bridge endpoint.' })
  }
  if (request.headers['content-type'] !== 'application/a2a+json') {
    return json(response, 415, { error: 'Use application/a2a+json.' })
  }
  return replyToMessage(request, response)
}

createServer((request, response) => {
  void handle(request, response).catch((error) => {
    console.error(error.message)
    json(response, 502, { error: 'The bridge request failed. Check its terminal.' })
  })
}).listen(port, '127.0.0.1', () => {
  console.log(`T3 Gather bridge on ${hostname()}: ${localAddress}`)
  void t3.connect().catch((error) => console.error(error.message))
})
