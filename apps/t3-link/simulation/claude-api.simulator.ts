import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { isRecord } from '../json.helper.ts'

interface SimulatedClaudeApi {
  readonly origin: string
  readonly requests: readonly Record<string, unknown>[]
  replyWith(block: Record<string, unknown>): void
  close(): Promise<void>
}

const REPLY_TEXT = 'SIMULATED-REPLY'
const TEXT_BLOCK = { type: 'text', text: REPLY_TEXT }

const streamEvents = (block: Record<string, unknown>): Record<string, unknown>[] => {
  const isText = block.type === 'text'
  return [
    {
      type: 'message_start',
      message: {
        id: 'msg_simulated',
        type: 'message',
        role: 'assistant',
        model: 'claude-simulated',
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 1, output_tokens: 1 },
      },
    },
    {
      type: 'content_block_start',
      index: 0,
      content_block: isText ? { type: 'text', text: '' } : { ...block, input: {} },
    },
    {
      type: 'content_block_delta',
      index: 0,
      delta: isText
        ? { type: 'text_delta', text: block.text }
        : { type: 'input_json_delta', partial_json: JSON.stringify(block.input) },
    },
    { type: 'content_block_stop', index: 0 },
    {
      type: 'message_delta',
      delta: { stop_reason: isText ? 'end_turn' : 'tool_use', stop_sequence: null },
      usage: { output_tokens: 1 },
    },
    { type: 'message_stop' },
  ]
}

const startClaudeApiSimulator = async (): Promise<SimulatedClaudeApi> => {
  const requests: Record<string, unknown>[] = []
  let block: Record<string, unknown> = TEXT_BLOCK
  const server = createServer((request, response) => {
    const chunks: Buffer[] = []
    request.on('data', (chunk: Buffer) => chunks.push(chunk))
    request.on('end', () => {
      if (request.method !== 'POST' || !/^\/v1\/messages(?:\?|$)/.test(request.url ?? '')) {
        response.writeHead(404, { 'Content-Type': 'application/json' }).end('{}')
        return
      }
      const body: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      if (isRecord(body)) requests.push(body)
      response.writeHead(200, { 'Content-Type': 'text/event-stream' })
      for (const event of streamEvents(block)) {
        response.write(`event: ${String(event.type)}\ndata: ${JSON.stringify(event)}\n\n`)
      }
      response.end()
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return {
    origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    requests,
    replyWith: (next) => {
      block = next
    },
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve())
        server.closeAllConnections()
      }),
  }
}

export { REPLY_TEXT, startClaudeApiSimulator }
export type { SimulatedClaudeApi }
