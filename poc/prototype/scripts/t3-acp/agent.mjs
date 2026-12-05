import { randomUUID } from 'node:crypto'
import { hostname } from 'node:os'
import { Readable, Writable } from 'node:stream'
import { agent, methods, ndJsonStream, PROTOCOL_VERSION, RequestError } from '@agentclientprotocol/sdk'

const model = 'gather-text'
const modelUrl = new URL(process.env.GATHER_TEXT_MODEL_URL ?? 'http://127.0.0.1:8794/v1/chat/completions')
if (modelUrl.protocol !== 'http:' || !['127.0.0.1', '[::1]'].includes(modelUrl.hostname) ||
  modelUrl.username || modelUrl.password || modelUrl.pathname !== '/v1/chat/completions' || modelUrl.search || modelUrl.hash) {
  throw new Error('GATHER_TEXT_MODEL_URL must point to the local chat completions endpoint.')
}

const botInstructions = process.env.GATHER_TEXT_SYSTEM_PROMPT?.trim() ||
  'Answer briefly using the conversation and any supplied reference text.'
const host = hostname()
const systemPrompt = [
  `You are Gather Text Only. If asked what computer you are on, answer: "I run on ${host}."`,
  'You receive only chat text. You cannot see screens, windows, usernames, device specifications, directories, or files.',
  'When asked about access to a device, answer: "I can only see the chat text you send me. Paste the details here and I can help."',
  'For other questions that require missing information, ask the user to provide it.',
  botInstructions,
].join('\n')
const configOptions = [{
  id: 'model', name: 'Model', category: 'model', type: 'select', currentValue: model,
  options: [{ value: model, name: 'Gather Text' }],
}]
const sessions = new Map()
const lookupSession = (id) => {
  const session = sessions.get(id)
  if (!session) throw RequestError.sessionNotFound(id)
  return session
}

const userText = (parts) => parts
  .map((part) => part.text.trim())
  .filter((text) => !text.startsWith('<runtime_info>In case you\'re asked: you are running in T3 Code') &&
    !/^<external_[a-zA-Z0-9_-]+[\s>]/.test(text))
  .map((text) => {
    // T3 wraps the first prompt in its orchestration instructions. Only send the user content to the model.
    const wrapped = /^<t3_code_instructions>[\s\S]*?\r?\n<\/t3_code_instructions>\r?\n\r?\n<user_request>\r?\n([\s\S]*)\r?\n<\/user_request>$/.exec(text)
    return wrapped ? wrapped[1] : text
  })
  .join('\n')
  .trim()

const complete = async (messages, signal) => {
  const response = await fetch(modelUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(60_000)]),
    body: JSON.stringify({ model, messages, temperature: 0, max_tokens: 256, stream: false }),
  })
  if (!response.ok) throw RequestError.internalError(undefined, `Local model returned HTTP ${response.status}.`)

  const { choices } = await response.json()
  const result = choices?.[0]?.message
  const text = typeof result?.content === 'string' ? result.content.trim() : ''
  if (!text || result.tool_calls?.length || result.function_call) {
    throw RequestError.internalError(undefined, 'The local model did not return a text-only reply.')
  }
  return text
}

const provider = agent({ name: 'gather-text', title: 'Gather Text Only', version: '0.1.0' })
  .onRequest(methods.agent.initialize, ({ params }) => {
    if (params.protocolVersion < PROTOCOL_VERSION) {
      throw RequestError.unsupportedProtocolVersion(params.protocolVersion, [PROTOCOL_VERSION])
    }
    return {
      protocolVersion: PROTOCOL_VERSION,
      agentInfo: { name: 'gather-text', title: 'Gather Text Only', version: '0.1.0' },
      agentCapabilities: { loadSession: false, sessionCapabilities: { close: {} } },
      authMethods: [],
    }
  })
  .onRequest(methods.agent.session.new, () => {
    // T3 supplies MCP descriptors on session startup. This provider never opens them.
    const sessionId = randomUUID()
    sessions.set(sessionId, { messages: [], turn: undefined })
    return { sessionId, configOptions }
  })
  .onRequest(methods.agent.session.setConfigOption, ({ params }) => {
    lookupSession(params.sessionId)
    if (params.configId !== 'model' || params.value !== model) {
      throw RequestError.invalidParams(undefined, 'Gather Text Only uses a single fixed model.')
    }
    return { configOptions }
  })
  .onRequest(methods.agent.session.prompt, async ({ params, client, signal }) => {
    const session = lookupSession(params.sessionId)
    if (session.turn) throw RequestError.invalidRequest(undefined, 'This session already has an active turn.')
    if (params.prompt.some((part) => part.type !== 'text')) {
      throw RequestError.invalidParams(undefined, 'Gather Text Only accepts text blocks.')
    }
    const text = userText(params.prompt)
    if (!text || text.length > 4_000) {
      throw RequestError.invalidParams(undefined, 'Enter text up to 4,000 characters.')
    }

    const turn = new AbortController()
    session.turn = turn
    const turnSignal = signal ? AbortSignal.any([turn.signal, signal]) : turn.signal
    try {
      const input = { role: 'user', content: text }
      const history = [...session.messages]
      while (history.length && history.reduce((size, item) => size + item.content.length, 0) > 6_000) {
        history.splice(0, 2)
      }
      const reply = await complete([{ role: 'system', content: systemPrompt }, ...history, input], turnSignal)
      if (turnSignal.aborted) return { stopReason: 'cancelled' }
      await client.notify(methods.client.session.update, {
        sessionId: params.sessionId,
        update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: reply } },
      })
      session.messages = [...history, input, { role: 'assistant', content: reply }]
      return { stopReason: 'end_turn' }
    } catch (error) {
      if (turnSignal.aborted) return { stopReason: 'cancelled' }
      if (error instanceof RequestError) throw error
      throw RequestError.internalError(undefined, 'The local Gather model is unavailable or timed out.')
    } finally {
      session.turn = undefined
    }
  })
  .onNotification(methods.agent.session.cancel, ({ params }) => {
    sessions.get(params.sessionId)?.turn?.abort()
  })
  .onRequest(methods.agent.session.close, ({ params }) => {
    sessions.get(params.sessionId)?.turn?.abort()
    sessions.delete(params.sessionId)
    return {}
  })

await provider.connect(ndJsonStream(Writable.toWeb(process.stdout), Readable.toWeb(process.stdin))).closed
