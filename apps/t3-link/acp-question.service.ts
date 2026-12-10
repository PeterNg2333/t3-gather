import { spawn } from 'node:child_process'
import { Readable, Writable } from 'node:stream'
import {
  client,
  methods,
  ndJsonStream,
  PROTOCOL_VERSION,
  type InitializeRequest,
} from '@agentclientprotocol/sdk'
import type { AskProvider } from './types.ts'

const LIMITS = { replyMax: 64000, timeoutMs: 90000 }
const CLIENT_INFO = { name: 't3-gather', version: '1.0.0' } as const

const askAgent: AskProvider = async (text, _requestId, config, signal) => {
  if (!config.agentCommand) throw new Error('NOT_CONFIGURED')
  signal.throwIfAborted()
  const child = spawn(config.agentCommand, [...config.agentArgs], {
    cwd: config.agentCwd,
    stdio: ['pipe', 'pipe', 'ignore'],
    windowsHide: true,
    shell: false,
  })
  let sessionId: string | undefined
  let answer = ''
  const closed = Promise.withResolvers<never>()
  const fail = (code: string) => {
    closed.reject(new Error(code))
    child.kill()
  }
  const abort = () => fail('CANCELLED')
  child.once('error', () => closed.reject(new Error('ACP_UNAVAILABLE')))
  child.once('exit', () => closed.reject(new Error('ACP_EXITED')))
  signal.addEventListener('abort', abort, { once: true })
  const timeout = setTimeout(() => fail('ACP_TIMEOUT'), LIMITS.timeoutMs)
  try {
    const acp = client({ name: CLIENT_INFO.name })
      .onRequest(methods.client.session.requestPermission, () => ({
        outcome: { outcome: 'cancelled' as const },
      }))
      .onNotification(methods.client.session.update, ({ params }) => {
        const update = params.update
        if (
          params.sessionId !== sessionId ||
          update.sessionUpdate !== 'agent_message_chunk' ||
          update.content.type !== 'text'
        )
          return
        answer += update.content.text
        if (answer.length > LIMITS.replyMax) fail('ACP_REPLY_TOO_LARGE')
      })
    const stream = ndJsonStream(Writable.toWeb(child.stdin), Readable.toWeb(child.stdout))
    const initParams: InitializeRequest = {
      protocolVersion: PROTOCOL_VERSION,
      clientCapabilities: {},
      clientInfo: CLIENT_INFO,
    }
    const run = acp.connectWith(stream, async (peer) => {
      const initialized = await peer.request(methods.agent.initialize, initParams)
      const session = await peer.request(methods.agent.session.new, {
        cwd: config.agentCwd,
        mcpServers: [],
      })
      sessionId = session.sessionId
      const turn = await peer.request(methods.agent.session.prompt, {
        sessionId,
        prompt: [{ type: 'text', text }],
      })
      if (turn.stopReason !== 'end_turn' || !answer.trim()) throw new Error('ACP_INCOMPLETE')
      return { text: answer.trim(), provider: initialized.agentInfo?.name ?? 'local-acp' }
    })
    return await Promise.race([run, closed.promise])
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort', abort)
    closed.promise.catch(() => {})
    child.kill()
  }
}

export { askAgent }
