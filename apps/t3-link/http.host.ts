import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { APP_ORIGINS, LINK_ADDRESS } from './constants.ts'
import { errorCode, errorStatus } from './json.helper.ts'
import type { SharedAgentContract } from './shared-agent/types.ts'
import type { Generator, Questions, T3Connection } from './types.ts'

type Headers = Record<string, string>
type Handler = (input: unknown, signal: AbortSignal) => Promise<unknown>

const SECURITY_HEADERS: Headers = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
}

const replyJson = (
  response: ServerResponse,
  status: number,
  body: unknown,
  extra: Headers = {},
) => {
  response.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    ...extra,
  })
  response.end(JSON.stringify(body))
}

const replyText = (response: ServerResponse, status: number, text: string) => {
  response.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' })
  response.end(text)
}

const statusError = (code: string, status: number): Error =>
  Object.assign(new Error(code), { status })

interface LinkHostOptions {
  connection: Pick<T3Connection, 'sample'> & Partial<T3Connection>
  questions?: Questions | undefined
  generation?: Generator | undefined
  sharedAgent?: SharedAgentContract | undefined
  address?: { hostname: string; port: number }
  origins?: readonly string[]
}

class LinkHttpHost {
  readonly server: Server
  private readonly connection: LinkHostOptions['connection']
  private readonly questions: Questions | undefined
  private readonly generation: Generator | undefined
  private readonly sharedAgent: SharedAgentContract | undefined
  private readonly host: string
  private readonly allowed: ReadonlySet<string>

  constructor({
    connection,
    questions,
    generation,
    sharedAgent,
    address = LINK_ADDRESS,
    origins = APP_ORIGINS,
  }: LinkHostOptions) {
    this.connection = connection
    this.questions = questions
    this.generation = generation
    this.sharedAgent = sharedAgent
    this.host = `${address.hostname}:${address.port}`
    this.allowed = new Set(origins)
    this.server = createServer((request, response) => {
      this.serveRequest(request, response).catch(() =>
        replyJson(response, 503, { error: 'UNAVAILABLE' }),
      )
    })
  }

  private preflightActivity(request: IncomingMessage, response: ServerResponse, cors: Headers) {
    if (request.headers['access-control-request-method'] !== 'GET')
      return replyJson(response, 405, { error: 'Use GET.' }, cors)
    return replyJson(response, 204, null, {
      ...cors,
      'Access-Control-Allow-Methods': 'GET',
      'Access-Control-Allow-Private-Network': 'true',
    })
  }

  private async serveActivity(request: IncomingMessage, response: ServerResponse) {
    const origin = request.headers.origin
    if (!origin) return replyJson(response, 403, { error: 'Origin required.' })
    const cors = { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' }
    if (request.method === 'OPTIONS') return this.preflightActivity(request, response, cors)
    if (request.method !== 'GET') return replyJson(response, 405, { error: 'Use GET.' }, cors)
    try {
      const { active, at } = await this.connection.sample()
      return replyJson(response, 200, { active, at }, cors)
    } catch (error) {
      const status = errorStatus(error) === 401 ? 401 : 503
      const code = status === 401 ? 'APPROVAL_REQUIRED' : 'UNAVAILABLE'
      return replyJson(response, status, { error: code }, cors)
    }
  }

  private async serveAuthorize(response: ServerResponse) {
    let authorizationUrl: string | null
    try {
      authorizationUrl = (await this.connection.begin?.()) ?? null
    } catch {
      return replyJson(response, 503, {
        error: 'UNAVAILABLE: Start T3 and check GATHER_T3_MCP_URL, then retry Connect.',
      })
    }
    if (!authorizationUrl)
      return replyText(response, 200, 'Link to T3 is connected. Return to Gather.')
    response.writeHead(302, { ...SECURITY_HEADERS, Location: authorizationUrl })
    response.end()
  }

  private async serveCallback(response: ServerResponse, url: URL) {
    const approved =
      (await this.connection.approve?.(
        url.searchParams.get('code'),
        url.searchParams.get('state'),
      )) ?? false
    const message = approved
      ? 'Link to T3 is connected. Return to Gather.'
      : 'Approval failed or expired. Return to Gather and press Connect again.'
    replyText(response, approved ? 200 : 400, message)
  }

  private serveNavigation(request: IncomingMessage, response: ServerResponse, url: URL) {
    const directNavigation = request.headers['sec-fetch-mode'] === 'navigate'
    if (request.method !== 'GET' || (!request.headers.origin && !directNavigation))
      return replyJson(response, 403, { error: 'Open this page from Gather.' })
    if (url.pathname === '/authorize') return this.serveAuthorize(response)
    if (url.pathname === '/oauth/callback') return this.serveCallback(response, url)
    return replyJson(response, 404, { error: 'Not found.' })
  }

  private async serveRequest(request: IncomingMessage, response: ServerResponse) {
    const target = request.url
    const localTarget = target?.startsWith('/') && !target.startsWith('//')
    if (request.headers.host !== this.host || !target || !localTarget)
      return replyJson(response, 403, { error: 'Request rejected.' })
    const origin = request.headers.origin
    if (origin && !this.allowed.has(origin))
      return replyJson(response, 403, { error: 'Origin rejected.' })
    const url = new URL(target, `http://${this.host}`)
    if (url.pathname === '/activity') return this.serveActivity(request, response)
    if (url.pathname === '/qa/config' || url.pathname === '/qa/ask')
      return this.serveQuestion(request, response, url)
    if (url.pathname === '/gen/config' || url.pathname === '/gen/ask')
      return this.serveGeneration(request, response, url)
    if (url.pathname === '/shared-agent/config' || url.pathname === '/shared-agent/ask')
      return this.serveSharedAgent(request, response, url)
    return this.serveNavigation(request, response, url)
  }

  private serveSharedAgent(request: IncomingMessage, response: ServerResponse, url: URL) {
    return this.serveJsonRoute(request, response, url, {
      configPath: '/shared-agent/config',
      config: () =>
        this.sharedAgent?.available() ?? {
          enabled: false,
          providerId: 'gather-codex-isolated',
          model: 'gpt-6-luna',
        },
      handler: this.sharedAgent?.ask.bind(this.sharedAgent),
      limit: 16000,
      timeoutMs: 185000,
    })
  }

  private serveQuestion(request: IncomingMessage, response: ServerResponse, url: URL) {
    return this.serveJsonRoute(request, response, url, {
      configPath: '/qa/config',
      config: () => this.questions?.available() ?? { t3: false, agent: false },
      handler: this.questions?.ask.bind(this.questions),
      limit: 16000,
      timeoutMs: 120000,
    })
  }

  private serveGeneration(request: IncomingMessage, response: ServerResponse, url: URL) {
    return this.serveJsonRoute(request, response, url, {
      configPath: '/gen/config',
      config: () => this.generation?.available() ?? { protocol: 1, effect: false, skill: false },
      handler: this.generation?.ask.bind(this.generation),
      limit: 4000,
      timeoutMs: 100000,
    })
  }

  private serveJsonRoute(
    request: IncomingMessage,
    response: ServerResponse,
    url: URL,
    route: {
      configPath: string
      config: () => unknown
      handler: Handler | undefined
      limit: number
      timeoutMs: number
    },
  ) {
    const origin = request.headers.origin
    if (!origin) return replyJson(response, 403, { error: 'Origin required.' })
    const cors = { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' }
    const method = url.pathname === route.configPath ? 'GET' : 'POST'
    if (request.method === 'OPTIONS') return this.preflightJson(request, response, cors, method)
    if (request.method !== method)
      return replyJson(response, 405, { error: 'METHOD_NOT_ALLOWED' }, cors)
    if (method === 'GET') return replyJson(response, 200, route.config(), cors)
    if (request.headers['content-type']?.split(';')[0] !== 'application/json')
      return replyJson(response, 415, { error: 'JSON_REQUIRED' }, cors)
    if (!route.handler) return replyJson(response, 503, { error: 'NOT_CONFIGURED' }, cors)
    return this.answerWith(request, response, cors, route.handler, route)
  }

  private preflightJson(
    request: IncomingMessage,
    response: ServerResponse,
    cors: Headers,
    method: string,
  ) {
    if (request.headers['access-control-request-method'] !== method)
      return replyJson(response, 405, { error: 'METHOD_NOT_ALLOWED' }, cors)
    return replyJson(response, 204, null, {
      ...cors,
      'Access-Control-Allow-Methods': method,
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Allow-Private-Network': 'true',
    })
  }

  private async readJson(request: IncomingMessage, limit: number): Promise<unknown> {
    const chunks: Buffer[] = []
    let size = 0
    request.setTimeout(5000, () => request.destroy())
    for await (const chunk of request) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk))
      size += buffer.length
      if (size > limit) throw statusError('REQUEST_TOO_LARGE', 413)
      chunks.push(buffer)
    }
    request.setTimeout(0)
    try {
      return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown
    } catch {
      throw statusError('INVALID_JSON', 400)
    }
  }

  private async answerWith(
    request: IncomingMessage,
    response: ServerResponse,
    cors: Headers,
    handler: Handler,
    { limit, timeoutMs }: { limit: number; timeoutMs: number },
  ) {
    const controller = new AbortController()
    const cancel = () => controller.abort()
    response.once('close', cancel)
    const timer = setTimeout(cancel, timeoutMs)
    try {
      const input = await this.readJson(request, limit)
      const result = await handler(input, controller.signal)
      if (!response.destroyed) replyJson(response, 200, result, cors)
    } catch (error) {
      const code = errorCode(error) || 'UNAVAILABLE'
      if (!response.destroyed) replyJson(response, errorStatus(error) ?? 503, { error: code }, cors)
    } finally {
      clearTimeout(timer)
      response.off('close', cancel)
    }
  }
}

const createLinkServer = (options: LinkHostOptions): Server => new LinkHttpHost(options).server

export { createLinkServer }
export type { LinkHostOptions }
