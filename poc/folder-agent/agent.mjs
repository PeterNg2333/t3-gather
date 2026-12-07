import { randomUUID } from 'node:crypto'
import { Readable, Writable } from 'node:stream'
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'
import { agent, methods, ndJsonStream, PROTOCOL_VERSION, RequestError } from '@agentclientprotocol/sdk'
import { loadContext } from './context.mjs'
import { sessionStore } from './acp-session.store.mjs'

const { values } = parseArgs({ options: { folder: { type: 'string' } } })
const folder = values.folder ?? fileURLToPath(new URL('./shared-agent/', import.meta.url))
const endpoint = new URL(process.env.GATHER_FOLDER_MODEL_URL ?? 'http://127.0.0.1:8794/v1/chat/completions')
if (endpoint.protocol !== 'http:' || !['127.0.0.1', '[::1]'].includes(endpoint.hostname) ||
    endpoint.username || endpoint.password || endpoint.pathname !== '/v1/chat/completions' || endpoint.search || endpoint.hash) {
  throw new Error('GATHER_FOLDER_MODEL_URL must be a loopback chat completion endpoint.')
}
const backendModel = process.env.GATHER_FOLDER_MODEL ?? 'gather-text'
const model = 'gather-folder'
const configOptions = [{
  id: 'model', name: 'Model', category: 'model', type: 'select', currentValue: model,
  options: [{ value: model, name: 'Gather Folder' }],
}]
// Validate the local owner's folder before T3 starts a conversation.
await loadContext(folder)
const sessions = new Map()
const lookup = id => {
  const session = sessions.get(id)
  if (!session) throw RequestError.sessionNotFound(id)
  return session
}
const userText = parts => parts.map(part => part.text.trim())
  .filter(text => !text.startsWith('<runtime_info>In case you\'re asked: you are running in T3 Code') &&
    !/^<external_[a-zA-Z0-9_-]+[\s>]/.test(text))
  .map(text => {
    const wrapped = /^<t3_code_instructions>[\s\S]*?\r?\n<\/t3_code_instructions>\r?\n\r?\n<user_request>\r?\n([\s\S]*)\r?\n<\/user_request>$/.exec(text)
    return (wrapped ? wrapped[1] : text).replace(/^Gather question [a-zA-Z0-9-]{8,64}\r?\n\r?\n/, '')
  }).join('\n').trim()

async function complete(session, input, signal) {
  const history = [...session.messages]
  let historySize = history.reduce((total, message) => total + message.content.length, 0)
  while (historySize > session.scope.maxHistoryChars && history.length) {
    const removed = history.splice(0, 2)
    historySize -= removed.reduce((total, message) => total + message.content.length, 0)
  }
  const response = await fetch(endpoint, {
    method: 'POST', redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.any([signal, AbortSignal.timeout(60000)]),
    body: JSON.stringify({
      model: backendModel, temperature: 0, max_tokens: session.scope.maxOutputTokens, stream: false,
      messages: [{ role: 'system', content: session.systemPrompt }, ...history, input],
    }),
  })
  if (!response.ok) throw new Error('Local model HTTP ' + response.status)
  const result = (await response.json()).choices?.[0]?.message
  if (typeof result?.content !== 'string' || !result.content.trim() || result.tool_calls?.length || result.function_call) {
    throw new Error('The local model must return a text answer.')
  }
  return { text: result.content.trim(), history }
}

const provider = agent({ name: 'gather-folder', title: 'Gather Folder', version: '0.1.0' })
  .onRequest(methods.agent.initialize, ({ params }) => {
    if (params.protocolVersion < PROTOCOL_VERSION) {
      throw RequestError.unsupportedProtocolVersion(params.protocolVersion, [PROTOCOL_VERSION])
    }
    return {
      protocolVersion: PROTOCOL_VERSION,
      agentInfo: { name: 'gather-folder', title: 'Gather Folder', version: '0.1.0' },
      agentCapabilities: { loadSession: true, sessionCapabilities: { close: {}, resume: {} } },
      authMethods: [],
    }
  })
  .onRequest(methods.agent.session.new, async () => {
    if (sessions.size >= 100) throw RequestError.invalidRequest(undefined, 'Close an existing conversation first.')
    // T3 cwd, MCP descriptors and client tool capabilities do not select this provider's context.
    const context = await loadContext(folder)
    const sessionId = randomUUID()
    const session = { ...context, messages: [], turns: 0, turn: undefined }
    await sessionStore(context).save(sessionId, session)
    sessions.set(sessionId, session)
    return { sessionId, configOptions }
  })
  .onRequest(methods.agent.session.load, async ({ params, client }) => {
    const session = await restore(params.sessionId)
    for (const message of session.messages) {
      await client.notify(methods.client.session.update, {
        sessionId: params.sessionId,
        update: { sessionUpdate: message.role === 'user' ? 'user_message_chunk' : 'agent_message_chunk',
          content: { type: 'text', text: message.content } },
      })
    }
    return { configOptions }
  })
  .onRequest(methods.agent.session.resume, async ({ params }) => {
    await restore(params.sessionId)
    return { configOptions }
  })
  .onRequest(methods.agent.session.setConfigOption, ({ params }) => {
    lookup(params.sessionId)
    if (params.configId !== 'model' || params.value !== model) {
      throw RequestError.invalidParams(undefined, 'Select the Gather Folder model.')
    }
    return { configOptions }
  })
  .onRequest(methods.agent.session.prompt, async ({ params, client, signal }) => {
    const session = lookup(params.sessionId)
    if (session.turn) throw RequestError.invalidRequest(undefined, 'This conversation is already answering.')
    if (session.turns >= session.scope.maxTurns) throw RequestError.invalidRequest(undefined, 'Start a new conversation.')
    if (params.prompt.some(part => part.type !== 'text')) {
      throw RequestError.invalidParams(undefined, 'Send a text question.')
    }
    const text = userText(params.prompt)
    if (!text || text.length > session.scope.maxInputChars) {
      throw RequestError.invalidParams(undefined, 'Question exceeds the folder scope limit.')
    }
    const turn = new AbortController()
    session.turn = turn
    const turnSignal = signal ? AbortSignal.any([turn.signal, signal]) : turn.signal
    try {
      const input = { role: 'user', content: text }
      const reply = await complete(session, input, turnSignal)
      if (turnSignal.aborted) return { stopReason: 'cancelled' }
      const completed = { messages: [...session.messages, input, { role: 'assistant', content: reply.text }], turns: session.turns + 1 }
      await sessionStore(session).save(params.sessionId, completed)
      Object.assign(session, completed)
      await client.notify(methods.client.session.update, {
        sessionId: params.sessionId,
        update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: reply.text } },
      })
      return { stopReason: 'end_turn' }
    } catch (error) {
      if (turnSignal.aborted) return { stopReason: 'cancelled' }
      console.error(error.message)
      throw RequestError.internalError(undefined, 'The folder agent could not get a local model answer.')
    } finally {
      session.turn = undefined
    }
  })
  .onNotification(methods.agent.session.cancel, ({ params }) => lookup(params.sessionId).turn?.abort())
  .onRequest(methods.agent.session.close, ({ params }) => {
    sessions.get(params.sessionId)?.turn?.abort()
    sessions.delete(params.sessionId)
    return {}
  })

async function restore(sessionId) {
  if (sessions.get(sessionId)?.turn) throw RequestError.invalidRequest(undefined, 'This conversation is already answering.')
  if (!sessions.has(sessionId) && sessions.size >= 100) throw RequestError.invalidRequest(undefined, 'Close an existing conversation first.')
  const context = await loadContext(folder)
  let stored
  try {
    stored = await sessionStore(context).load(sessionId)
  } catch (error) {
    if (error.code === 'ENOENT') throw RequestError.sessionNotFound(sessionId)
    throw RequestError.invalidParams(undefined, 'Cannot restore this conversation with the configured folder.')
  }
  const session = { ...context, ...stored, turn: undefined }
  sessions.set(sessionId, session)
  return session
}

await provider.connect(ndJsonStream(Writable.toWeb(process.stdout), Readable.toWeb(process.stdin))).closed
