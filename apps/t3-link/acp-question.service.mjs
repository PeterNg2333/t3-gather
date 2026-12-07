import { spawn } from 'node:child_process'
import { Readable, Writable } from 'node:stream'
import { client, methods, ndJsonStream, PROTOCOL_VERSION } from '@agentclientprotocol/sdk'

const askAgent = async (text, _requestId, config, signal) => {
  if (!config.agentCommand) throw new Error('NOT_CONFIGURED')
  signal.throwIfAborted()
  const child = spawn(config.agentCommand, config.agentArgs, {
    cwd: config.agentCwd,
    stdio: ['pipe', 'pipe', 'ignore'],
    windowsHide: true,
    shell: false,
  })
  let sessionId
  let answer = ''
  let rejectClosed
  const closed = new Promise((_, reject) => {
    rejectClosed = reject
  })
  const abort = () => {
    rejectClosed(new Error('CANCELLED'))
    child.kill()
  }
  child.once('error', () => rejectClosed(new Error('ACP_UNAVAILABLE')))
  child.once('exit', () => rejectClosed(new Error('ACP_EXITED')))
  signal.addEventListener('abort', abort, { once: true })
  const timeout = setTimeout(() => {
    rejectClosed(new Error('ACP_TIMEOUT'))
    child.kill()
  }, 90000)
  try {
    const acp = client({ name: 't3-gather', version: '1.0.0' })
      .onRequest(methods.client.session.requestPermission, () => ({
        outcome: { outcome: 'cancelled' },
      }))
      .onNotification(methods.client.session.update, ({ params }) => {
        const update = params.update
        if (
          params.sessionId === sessionId &&
          update.sessionUpdate === 'agent_message_chunk' &&
          update.content.type === 'text'
        ) {
          answer += update.content.text
          if (answer.length > 64000) {
            rejectClosed(new Error('ACP_REPLY_TOO_LARGE'))
            child.kill()
          }
        }
      })
    const stream = ndJsonStream(Writable.toWeb(child.stdin), Readable.toWeb(child.stdout))
    const run = acp.connectWith(stream, async (peer) => {
      const initialized = await peer.request(methods.agent.initialize, {
        protocolVersion: PROTOCOL_VERSION,
        clientCapabilities: {},
        clientInfo: { name: 't3-gather', version: '1.0.0' },
      })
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
    return await Promise.race([run, closed])
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort', abort)
    child.kill()
  }
}

export { askAgent }
