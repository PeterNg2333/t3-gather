import { spawn } from 'node:child_process'
import { Readable, Writable } from 'node:stream'
import { fileURLToPath } from 'node:url'
import { client, methods, ndJsonStream, PROTOCOL_VERSION } from '@agentclientprotocol/sdk'

const provider = fileURLToPath(new URL('../t3-bridge/provider/agent.mjs', import.meta.url))
const cwd = fileURLToPath(new URL('.', import.meta.url))

// The receiver starts the existing ACP agent locally and collects its streamed answer.
export async function askAgent(question) {
  const agentProcess = spawn(process.execPath, [provider], {
    cwd, stdio: ['pipe', 'pipe', 'inherit'],
  })
  const exited = new Promise((_, reject) => {
    agentProcess.once('error', reject)
    agentProcess.once('exit', code => reject(new Error('ACP agent exited with code ' + code)))
  })
  const chunks = []
  let sessionId
  const timeout = setTimeout(() => agentProcess.kill(), 75000)
  try {
    const acp = client({ name: 'gather-firebase-poc', version: '0.1.0' })
      .onNotification(methods.client.session.update, ({ params }) => {
        const update = params.update
        if (params.sessionId === sessionId && update.sessionUpdate === 'agent_message_chunk' && update.content.type === 'text') {
          chunks.push(update.content.text)
        }
      })
    const stream = ndJsonStream(Writable.toWeb(agentProcess.stdin), Readable.toWeb(agentProcess.stdout))
    const result = acp.connectWith(stream, async peer => {
      const initialized = await peer.request(methods.agent.initialize, {
        protocolVersion: PROTOCOL_VERSION,
        clientCapabilities: {},
        clientInfo: { name: 'gather-firebase-poc', version: '0.1.0' },
      })
      const session = await peer.request(methods.agent.session.new, { cwd, mcpServers: [] })
      sessionId = session.sessionId
      const turn = await peer.request(methods.agent.session.prompt, {
        sessionId, prompt: [{ type: 'text', text: question }],
      })
      const text = chunks.join('').trim()
      if (turn.stopReason !== 'end_turn' || !text) throw new Error('ACP agent did not finish with a text reply.')
      return { text, sessionId, provider: initialized.agentInfo.name, pid: agentProcess.pid }
    })
    return await Promise.race([result, exited])
  } finally {
    clearTimeout(timeout)
    agentProcess.kill()
  }
}
