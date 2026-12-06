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
  constructor({ connection, address = LINK_ADDRESS, origins = APP_ORIGINS }) {
    this.connection = connection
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
    return this.serveNavigation(request, response, url)
  }
}

const createLinkServer = (options) => new LinkHttpHost(options).server

export { createLinkServer }
