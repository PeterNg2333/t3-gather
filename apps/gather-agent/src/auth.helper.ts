import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import {
  ALLOWED_ORIGINS,
  AUTH_HANDOFF_PORTS,
  LOGIN_TIMEOUT_MS,
  MAX_AUTH_BODY_BYTES,
  UID_PATTERN,
} from './constants.ts'
import { isRecord } from './json.helper.ts'
import type { AuthCallbackPayload } from './types.ts'

interface BrowserAuthOptions {
  readonly gatherOrigin: string
  readonly role: 'host' | 'caller'
  readonly ports?: readonly number[]
  readonly timeoutMs?: number
  readonly onReady?: (authUrl: string, port: number) => void
}

const sendCorsJson = (
  response: ServerResponse,
  status: number,
  body: unknown,
  origin?: string,
): void => {
  const cors = origin
    ? {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Allow-Private-Network': 'true',
        Vary: 'Origin',
      }
    : {}
  response.writeHead(status, {
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    ...cors,
  })
  response.end(JSON.stringify(body))
}

const readJsonBody = async (request: IncomingMessage): Promise<unknown> => {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk))
    size += buffer.length
    if (size > MAX_AUTH_BODY_BYTES) throw new Error('PAYLOAD_TOO_LARGE')
    chunks.push(buffer)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown
}

const parseAuthCallback = (raw: unknown, state: string): AuthCallbackPayload | null => {
  if (!isRecord(raw) || raw.state !== state) return null
  if (
    typeof raw.uid !== 'string' ||
    !UID_PATTERN.test(raw.uid) ||
    typeof raw.email !== 'string' ||
    typeof raw.displayName !== 'string' ||
    typeof raw.refreshToken !== 'string' ||
    !raw.refreshToken ||
    typeof raw.apiKey !== 'string' ||
    !raw.apiKey ||
    typeof raw.databaseUrl !== 'string' ||
    !raw.databaseUrl
  ) {
    return null
  }
  const authEmulatorOrigin =
    typeof raw.authEmulatorOrigin === 'string' && raw.authEmulatorOrigin
      ? raw.authEmulatorOrigin
      : undefined
  return {
    uid: raw.uid,
    email: raw.email,
    displayName: raw.displayName,
    refreshToken: raw.refreshToken,
    apiKey: raw.apiKey,
    databaseUrl: raw.databaseUrl,
    ...(authEmulatorOrigin ? { authEmulatorOrigin } : {}),
  }
}

const openBrowserUrl = (url: string): void => {
  if (process.platform === 'win32') {
    spawn('cmd.exe', ['/d', '/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref()
    return
  }
  const command = process.platform === 'darwin' ? 'open' : 'xdg-open'
  spawn(command, [url], { detached: true, stdio: 'ignore' }).unref()
}

const listenOnCandidatePorts = (
  server: Server,
  hostname: string,
  ports: readonly number[],
): Promise<number> =>
  new Promise<number>((resolvePromise, rejectPromise) => {
    const tryAt = (index: number): void => {
      const port = ports[index]
      if (port === undefined) {
        rejectPromise(new Error(`No available auth callback ports (${ports.join(', ')}).`))
        return
      }
      const onError = (err: NodeJS.ErrnoException): void => {
        server.off('listening', onListening)
        if (err.code === 'EADDRINUSE' && index + 1 < ports.length) {
          tryAt(index + 1)
          return
        }
        if (err.code === 'EADDRINUSE') {
          rejectPromise(
            new Error(`Auth callback ports (${ports.join(', ')}) are in use.`, { cause: err }),
          )
          return
        }
        rejectPromise(err)
      }
      const onListening = (): void => {
        server.off('error', onError)
        const address = server.address() as AddressInfo
        resolvePromise(address.port)
      }
      server.once('error', onError)
      server.once('listening', onListening)
      server.listen(port, hostname)
    }
    tryAt(0)
  })

const waitForGatherAuth = ({
  gatherOrigin,
  role,
  ports = AUTH_HANDOFF_PORTS,
  timeoutMs = LOGIN_TIMEOUT_MS,
  onReady,
}: BrowserAuthOptions): Promise<AuthCallbackPayload> => {
  const cleanOrigin = gatherOrigin.replace(/\/+$/, '')
  const allowed = new Set([...ALLOWED_ORIGINS, cleanOrigin])
  const state = randomBytes(24).toString('base64url')
  return new Promise<AuthCallbackPayload>((resolvePromise, rejectPromise) => {
    let settled = false
    const finish = (
      outcome: { ok: true; value: AuthCallbackPayload } | { ok: false; err: Error },
    ) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      server.close()
      if (outcome.ok) resolvePromise(outcome.value)
      else rejectPromise(outcome.err)
    }
    const timer = setTimeout(
      () => finish({ ok: false, err: new Error('Timed out waiting for Google sign-in approval.') }),
      timeoutMs,
    )
    const server = createServer((request, response) => {
      const origin = request.headers.origin
      if (!origin || !allowed.has(origin)) {
        sendCorsJson(response, 403, { error: 'ORIGIN_REJECTED' })
        return
      }
      if (request.url !== '/callback') {
        sendCorsJson(response, 404, { error: 'NOT_FOUND' }, origin)
        return
      }
      if (request.method === 'OPTIONS') {
        response.writeHead(204, {
          'Access-Control-Allow-Origin': origin,
          'Access-Control-Allow-Methods': 'POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
          'Access-Control-Allow-Private-Network': 'true',
          Vary: 'Origin',
        })
        response.end()
        return
      }
      if (request.method !== 'POST') {
        sendCorsJson(response, 405, { error: 'METHOD_NOT_ALLOWED' }, origin)
        return
      }
      void readJsonBody(request)
        .then((raw) => {
          const payload = parseAuthCallback(raw, state)
          if (!payload) {
            sendCorsJson(response, 400, { error: 'INVALID_PAYLOAD' }, origin)
            return
          }
          sendCorsJson(response, 200, { ok: true }, origin)
          finish({ ok: true, value: payload })
        })
        .catch(() => sendCorsJson(response, 400, { error: 'INVALID_JSON' }, origin))
    })
    void listenOnCandidatePorts(server, '127.0.0.1', ports)
      .then((port) => {
        server.on('error', (err) => finish({ ok: false, err }))
        const params = new URLSearchParams({
          port: String(port),
          state,
          role,
        })
        const authUrl = `${cleanOrigin}/#shared-agent-auth?${params.toString()}`
        onReady?.(authUrl, port)
      })
      .catch((caught: unknown) =>
        finish({
          ok: false,
          err: caught instanceof Error ? caught : new Error(String(caught)),
        }),
      )
  })
}

const buildRtdbUrl = (databaseUrl: string, path: string, idToken: string): string => {
  const base = new URL(databaseUrl)
  base.pathname = `/${path.replace(/^\/+/, '')}.json`
  base.searchParams.set('auth', idToken)
  return base.toString()
}

const exchangeRefreshToken = async (
  auth: {
    readonly apiKey: string
    readonly refreshToken: string
    readonly authEmulatorOrigin?: string
  },
  fetchFn: typeof fetch,
  now = Date.now(),
): Promise<{ readonly idToken: string; readonly expiresAt: number }> => {
  const origin = auth.authEmulatorOrigin
    ? `${auth.authEmulatorOrigin.replace(/\/+$/, '')}/securetoken.googleapis.com`
    : 'https://securetoken.googleapis.com'
  const url = `${origin}/v1/token?key=${encodeURIComponent(auth.apiKey)}`
  const response = await fetchFn(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: auth.refreshToken,
    }).toString(),
  })
  const body: unknown = await response.json()
  if (!response.ok || !isRecord(body) || typeof body.id_token !== 'string') {
    throw new Error('Google/Firebase sign-in expired. Run login again.')
  }
  const expiresSec = Number(body.expires_in ?? 3600)
  return {
    idToken: body.id_token,
    expiresAt: now + (Number.isFinite(expiresSec) ? expiresSec : 3600) * 1000,
  }
}

export { buildRtdbUrl, exchangeRefreshToken, openBrowserUrl, parseAuthCallback, waitForGatherAuth }
export type { BrowserAuthOptions }
