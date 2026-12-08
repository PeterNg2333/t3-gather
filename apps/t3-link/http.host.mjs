import { createServer } from 'node:http'
import { APP_ORIGINS, LINK_ADDRESS } from './constants.mjs'

const SECURITY_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
}

const replyJson = (response, status, body, extra = {}) => {
  response.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    ...extra,
  })
  response.end(JSON.stringify(body))
}

const replyText = (response, status, text) => {
  response.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' })
  response.end(text)
}

class LinkHttpHost {
  constructor({
    connection,
    questions,
    generation,
    address = LINK_ADDRESS,
    origins = APP_ORIGINS,
  }) {
    this.connection = connection
    this.questions = questions
    this.generation = generation
    this.host = `${address.hostname}:${address.port}`
    this.allowed = new Set(origins)
    this.server = createServer((request, response) => {
      this.serveRequest(request, response).catch(() =>
        replyJson(response, 503, { error: 'UNAVAILABLE' }),
      )
    })
  }

  preflightActivity(request, response, cors) {
    if (request.headers['access-control-request-method'] !== 'GET')
      return replyJson(response, 405, { error: 'Use GET.' }, cors)
    return replyJson(response, 204, null, {
      ...cors,
      'Access-Control-Allow-Methods': 'GET',
      'Access-Control-Allow-Private-Network': 'true',
    })
  }

  async serveActivity(request, response) {
    const origin = request.headers.origin
    if (!origin) return replyJson(response, 403, { error: 'Origin required.' })
    const cors = { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' }
    if (request.method === 'OPTIONS') return this.preflightActivity(request, response, cors)
    if (request.method !== 'GET') return replyJson(response, 405, { error: 'Use GET.' }, cors)
    try {
      const { active, at } = await this.connection.sample()
      return replyJson(response, 200, { active, at }, cors)
    } catch (error) {
      const status = error?.status === 401 ? 401 : 503
      const code = status === 401 ? 'APPROVAL_REQUIRED' : 'UNAVAILABLE'
      return replyJson(response, status, { error: code }, cors)
    }
  }

  async serveAuthorize(response) {
    let authorizationUrl
    try {
      authorizationUrl = await this.connection.begin()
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

  async serveCallback(response, url) {
    const approved = await this.connection.approve(
      url.searchParams.get('code'),
      url.searchParams.get('state'),
    )
    const message = approved
      ? 'Link to T3 is connected. Return to Gather.'
      : 'Approval failed or expired. Return to Gather and press Connect again.'
    replyText(response, approved ? 200 : 400, message)
  }

  serveNavigation(request, response, url) {
    const directNavigation = request.headers['sec-fetch-mode'] === 'navigate'
    if (request.method !== 'GET' || (!request.headers.origin && !directNavigation))
      return replyJson(response, 403, { error: 'Open this page from Gather.' })
    if (url.pathname === '/authorize') return this.serveAuthorize(response)
    if (url.pathname === '/oauth/callback') return this.serveCallback(response, url)
    return replyJson(response, 404, { error: 'Not found.' })
  }

  async serveRequest(request, response) {
    const localTarget = request.url?.startsWith('/') && !request.url.startsWith('//')
    if (request.headers.host !== this.host || !localTarget)
      return replyJson(response, 403, { error: 'Request rejected.' })
    const origin = request.headers.origin
    if (origin && !this.allowed.has(origin))
      return replyJson(response, 403, { error: 'Origin rejected.' })
    const url = new URL(request.url, `http://${this.host}`)
    if (url.pathname === '/activity') return this.serveActivity(request, response)
    if (url.pathname === '/qa/config' || url.pathname === '/qa/ask')
      return this.serveQuestion(request, response, url)
    if (url.pathname === '/gen/config' || url.pathname === '/gen/ask')
      return this.serveGeneration(request, response, url)
    return this.serveNavigation(request, response, url)
  }

  async serveQuestion(request, response, url) {
    const origin = request.headers.origin
    if (!origin) return replyJson(response, 403, { error: 'Origin required.' })
    const cors = { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' }
    const method = url.pathname === '/qa/config' ? 'GET' : 'POST'
    if (request.method === 'OPTIONS') return this.preflightQuestion(request, response, cors, method)
    if (request.method !== method)
      return replyJson(response, 405, { error: 'METHOD_NOT_ALLOWED' }, cors)
    if (method === 'GET') return replyJson(response, 200, this.questionAvailability(), cors)
    if (request.headers['content-type']?.split(';')[0] !== 'application/json')
      return replyJson(response, 415, { error: 'JSON_REQUIRED' }, cors)
    if (!this.questions) return replyJson(response, 503, { error: 'NOT_CONFIGURED' }, cors)
    return this.answerQuestion(request, response, cors)
  }

  async serveGeneration(request, response, url) {
    const origin = request.headers.origin
    if (!origin) return replyJson(response, 403, { error: 'Origin required.' })
    const cors = { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' }
    const method = url.pathname === '/gen/config' ? 'GET' : 'POST'
    if (request.method === 'OPTIONS') return this.preflightQuestion(request, response, cors, method)
    if (request.method !== method)
      return replyJson(response, 405, { error: 'METHOD_NOT_ALLOWED' }, cors)
    if (method === 'GET')
      return replyJson(
        response,
        200,
        this.generation?.available() ?? { protocol: 1, effect: false, skill: false },
        cors,
      )
    if (request.headers['content-type']?.split(';')[0] !== 'application/json')
      return replyJson(response, 415, { error: 'JSON_REQUIRED' }, cors)
    if (!this.generation) return replyJson(response, 503, { error: 'NOT_CONFIGURED' }, cors)
    return this.answerWith(
      request,
      response,
      cors,
      (input, signal) => this.generation.ask(input, signal),
      { limit: 4000, timeoutMs: 100000 },
    )
  }

  questionAvailability() {
    return this.questions?.available() ?? { t3: false, agent: false }
  }

  preflightQuestion(request, response, cors, method) {
    if (request.headers['access-control-request-method'] !== method)
      return replyJson(response, 405, { error: 'METHOD_NOT_ALLOWED' }, cors)
    return replyJson(response, 204, null, {
      ...cors,
      'Access-Control-Allow-Methods': method,
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Allow-Private-Network': 'true',
    })
  }

  async readQuestion(request, limit = 16000) {
    const chunks = []
    let size = 0
    request.setTimeout(5000, () => request.destroy())
    for await (const chunk of request) {
      size += chunk.length
      if (size > limit) throw Object.assign(new Error('REQUEST_TOO_LARGE'), { status: 413 })
      chunks.push(chunk)
    }
    request.setTimeout(0)
    try {
      return JSON.parse(Buffer.concat(chunks).toString('utf8'))
    } catch {
      throw Object.assign(new Error('INVALID_JSON'), { status: 400 })
    }
  }

  async answerQuestion(request, response, cors) {
    return this.answerWith(
      request,
      response,
      cors,
      (input, signal) => this.questions.ask(input, signal),
      { limit: 16000, timeoutMs: 120000 },
    )
  }

  async answerWith(request, response, cors, handler, { limit, timeoutMs }) {
    const controller = new AbortController()
    const cancel = () => controller.abort()
    response.once('close', cancel)
    const timer = setTimeout(cancel, timeoutMs)
    try {
      const input = await this.readQuestion(request, limit)
      const result = await handler(input, controller.signal)
      if (!response.destroyed) replyJson(response, 200, result, cors)
    } catch (error) {
      const code = /^[A-Z0-9_]+$/.test(error.message) ? error.message : 'UNAVAILABLE'
      if (!response.destroyed) replyJson(response, error.status ?? 503, { error: code }, cors)
    } finally {
      clearTimeout(timer)
      response.off('close', cancel)
    }
  }
}

const createLinkServer = (options) => new LinkHttpHost(options).server

export { createLinkServer }
