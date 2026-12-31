import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { APP_ORIGINS, AUTH_HANDOFF_PORTS } from '../constants.ts'
import { isRecord } from '../json.helper.ts'

const MAX_BODY_BYTES = 16_384
const DEFAULT_TIMEOUT_MS = 180_000
const UID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/

interface BridgeAuthPayload {
  readonly uid: string
  readonly email: string
  readonly displayName: string
  readonly refreshToken: string
  readonly apiKey: string
  readonly databaseUrl: string
  readonly authEmulatorOrigin?: string
}

const sendJson = (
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
    if (size > MAX_BODY_BYTES) throw new Error('PAYLOAD_TOO_LARGE')
    chunks.push(buffer)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown
}

const parseBridgePayload = (raw: unknown, expectedState: string): BridgeAuthPayload | null => {
  if (!isRecord(raw) || raw.state !== expectedState) return null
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

const buildAuthHandoffUrl = (
  gatherOrigin: string,
  options: { port: number; state: string; role: 'host' | 'caller' },
): string => {
  const params = new URLSearchParams({
    port: String(options.port),
    state: options.state,
    role: options.role,
  })
  return `${gatherOrigin.replace(/\/+$/, '')}/#shared-agent-auth?${params.toString()}`
}

const listenOnCandidatePorts = (
  server: Server,
  hostname: string,
  ports: readonly number[],
): Promise<number> =>
  new Promise<number>((resolve, reject) => {
    const tryAt = (index: number): void => {
      const port = ports[index]
      if (port === undefined) {
        reject(new Error(`No available auth callback ports (${ports.join(', ')}).`))
        return
      }
      const onError = (err: NodeJS.ErrnoException): void => {
        server.off('listening', onListening)
        if (err.code === 'EADDRINUSE' && index + 1 < ports.length) {
          tryAt(index + 1)
          return
        }
        if (err.code === 'EADDRINUSE') {
          reject(new Error(`Auth callback ports (${ports.join(', ')}) are in use.`, { cause: err }))
          return
        }
        reject(err)
      }
      const onListening = (): void => {
        server.off('error', onError)
        const address = server.address() as AddressInfo
        resolve(address.port)
      }
      server.once('error', onError)
      server.once('listening', onListening)
      server.listen(port, hostname)
    }
    tryAt(0)
  })

const waitForBrowserAuth = ({
  gatherOrigin,
  role,
  origins = APP_ORIGINS,
  ports = AUTH_HANDOFF_PORTS,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  onReady,
}: {
  gatherOrigin: string
  role: 'host' | 'caller'
  origins?: readonly string[]
  ports?: readonly number[]
  timeoutMs?: number
  onReady?: (authUrl: string) => void
}): Promise<BridgeAuthPayload> => {
  const allowed = new Set([...origins, gatherOrigin.replace(/\/+$/, '')])
  const state = randomBytes(24).toString('base64url')
  return new Promise<BridgeAuthPayload>((resolve, reject) => {
    let settled = false
    const finish = (
      outcome: { ok: true; value: BridgeAuthPayload } | { ok: false; err: Error },
    ) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      server.close()
      if (outcome.ok) resolve(outcome.value)
      else reject(outcome.err)
    }
    const timer = setTimeout(
      () => finish({ ok: false, err: new Error('Timed out waiting for Gather approval.') }),
      timeoutMs,
    )
    const server = createServer((request, response) => {
      const origin = request.headers.origin
      if (!origin || !allowed.has(origin)) {
        sendJson(response, 403, { error: 'ORIGIN_REJECTED' })
        return
      }
      if (request.url !== '/callback') {
        sendJson(response, 404, { error: 'NOT_FOUND' }, origin)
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
        sendJson(response, 405, { error: 'METHOD_NOT_ALLOWED' }, origin)
        return
      }
      void readJsonBody(request)
        .then((raw) => {
          const payload = parseBridgePayload(raw, state)
          if (!payload) {
            sendJson(response, 400, { error: 'INVALID_PAYLOAD' }, origin)
            return
          }
          sendJson(response, 200, { ok: true }, origin)
          finish({ ok: true, value: payload })
        })
        .catch(() => sendJson(response, 400, { error: 'INVALID_JSON' }, origin))
    })
    void listenOnCandidatePorts(server, '127.0.0.1', ports)
      .then((port) => {
        server.on('error', (err) => finish({ ok: false, err }))
        const authUrl = buildAuthHandoffUrl(gatherOrigin, { port, state, role })
        onReady?.(authUrl)
      })
      .catch((caught: unknown) =>
        finish({ ok: false, err: caught instanceof Error ? caught : new Error(String(caught)) }),
      )
  })
}

export { buildAuthHandoffUrl, openBrowserUrl, waitForBrowserAuth }
export type { BridgeAuthPayload }
