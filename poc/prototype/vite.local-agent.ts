import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin, PreviewServer, ViteDevServer } from 'vite'

type AgentResult = {
  threadId: string
  status: string
  reply: string | null
}

const maxBodySize = 16_384
const loopbackAddresses = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])
const loopbackHost = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/
const threadIdPattern = /^[a-zA-Z0-9][a-zA-Z0-9_:-]*$/

const sendJson = (response: ServerResponse, status: number, data: object) => {
  response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  response.end(JSON.stringify(data))
}

const readMessage = async (request: IncomingMessage) => {
  const bodyLength = Number(request.headers['content-length'])
  if (!Number.isInteger(bodyLength) || bodyLength <= 0 || bodyLength > maxBodySize) return

  let body = ''
  request.setEncoding('utf8')
  for await (const chunk of request) body += chunk

  try {
    const data = JSON.parse(body)
    const message = typeof data?.message === 'string' ? data.message.trim() : ''
    if (!message || message.length > 2000) return
    if (data.chatId !== undefined && typeof data.chatId !== 'string') return
    return { message, chatId: data.chatId as string | undefined }
  } catch {
    return
  }
}

const askT3 = (message: string, threadId?: string) => new Promise<AgentResult>((resolve, reject) => {
  const args = threadId
    ? ['thread', 'send', '--json', '--wait', threadId, '-']
    : ['thread', 'start', '--json', '--wait', '--title', 'Gather', '.', '-']
  const windows = process.platform === 'win32'
  // Windows needs cmd.exe to run the installed t3.cmd launcher. Prompts only enter via stdin.
  const child = execFile(
    windows ? process.env.ComSpec || 'cmd.exe' : 't3',
    windows ? ['/d', '/c', 't3', ...args] : args,
    { timeout: 120_000, windowsHide: true },
    (error, stdout) => {
      try {
        const result: AgentResult = JSON.parse(stdout)
        if (typeof result.threadId !== 'string' || !threadIdPattern.test(result.threadId)) {
          reject(new Error('Invalid T3 thread identifier.'))
          return
        }
        resolve(result)
      } catch {
        reject(error ?? new Error('Invalid T3 response.'))
      }
    },
  )
  child.stdin?.on('error', reject)
  child.stdin?.end(message)
})

const localAgent = (): Plugin => {
  const threads = new Map<string, string>()
  let busy = false

  const handleMessage = async (request: IncomingMessage, response: ServerResponse) => {
    const { host, origin } = request.headers
    if (!loopbackAddresses.has(request.socket.remoteAddress ?? '') || !host ||
      !loopbackHost.test(host) || origin !== `http://${host}`) {
      return sendJson(response, 403, { error: 'Use the local Gather preview on this computer.' })
    }
    if (request.method !== 'POST' || request.headers['content-type'] !== 'application/json') {
      return sendJson(response, 400, { error: 'Send a JSON chat message.' })
    }

    const input = await readMessage(request)
    if (!input) return sendJson(response, 400, { error: 'Enter a message up to 2,000 characters.' })
    const existingThread = input.chatId === undefined ? undefined : threads.get(input.chatId)
    if (input.chatId !== undefined && !existingThread) {
      return sendJson(response, 404, { error: 'This chat has expired. Select New Chat to start again.' })
    }
    if (busy) return sendJson(response, 409, { error: 'Your T3 agent is still processing a message.' })

    busy = true
    try {
      const result = await askT3(input.message, existingThread)
      const chatId = input.chatId ?? randomUUID()
      threads.set(chatId, result.threadId)
      if (result.status === 'completed' && typeof result.reply === 'string' && result.reply.trim()) {
        return sendJson(response, 200, { chatId, reply: result.reply })
      }
      const error = result.status === 'waiting'
        ? 'Your agent is waiting for input or approval in T3 Desktop.'
        : 'Your agent did not return a reply. Check the Gather chat in T3 Desktop.'
      return sendJson(response, 502, { chatId, error })
    } finally {
      busy = false
    }
  }

  const register = (server: ViteDevServer | PreviewServer) => {
    server.middlewares.use('/api/local-agent', (request, response) => {
      void handleMessage(request, response).catch(() => {
        sendJson(response, 502, {
          error: 'The T3 agent call failed or timed out. Check T3 Desktop before retrying.',
        })
      })
    })
  }

  return {
    name: 'gather-local-agent',
    configureServer: register,
    configurePreviewServer: register,
  }
}

export { localAgent }
