import { spawn } from 'node:child_process'
import { createHash, randomBytes, randomUUID, type webcrypto } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

const DEFAULT_GATHER_ORIGIN = 'https://t3-gather-daddc576.web.app'
const ALLOWED_ORIGINS: readonly string[] = [
  'https://t3-gather-daddc576.web.app',
  'https://t3-gather-daddc576.firebaseapp.com',
  'http://127.0.0.1:5173',
  'http://localhost:5173',
  'http://127.0.0.1:5174',
  'http://localhost:5174',
  'http://127.0.0.1:8787',
  'http://localhost:8787',
]
const HASH_PREFIX = '#shared-agent?'
const CHANNEL_PREFIX = 'shared-agent'
const AUTH_HANDOFF_PORTS: readonly number[] = [17879, 17880]
const BRIDGE_VERSION = '1.1.0'
const DEFAULT_RELEASE_REPO = 'PeterNg2333/t3-gather'
const DEFAULT_GITHUB_API = 'https://api.github.com'
const RELEASE_TAG_PREFIX = 'shared-agent-bridge-v'
const REPO_PATTERN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/
const SEMVER_PATTERN = /^(\d+)\.(\d+)\.(\d+)$/
const SHA256_PATTERN = /^[a-f0-9]{64}$/
const MAX_UPDATE_BYTES = 512_000
const UPDATE_TIMEOUT_MS = 10_000
const STATUS_UPDATE_TIMEOUT_MS = 3_500
const TOKEN_PATTERN = /^[a-zA-Z0-9_-]{1,160}$/
const UID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/
const MAX_QUESTION_CHARS = 1800
const ASK_TIMEOUT_MS = 125_000
const LOGIN_TIMEOUT_MS = 180_000
const MAX_BODY_BYTES = 16_384

interface BridgeConfig {
  readonly version: 1
  readonly url: string
  readonly owner: string
  readonly session: string
  readonly hostPub: string
  readonly token: string
  readonly uid: string
  readonly email: string
  readonly displayName: string
  readonly refreshToken: string
  readonly apiKey: string
  readonly databaseUrl: string
  readonly authEmulatorOrigin?: string
  readonly conversationId: string
}

interface BridgeReply {
  readonly text: string
  readonly host: string
  readonly threadId: string
  readonly conversationId: string
}

interface ParsedTarget {
  readonly owner: string
  readonly session: string
  readonly hostPub: string
  readonly secret?: string
}

interface AuthCallbackPayload {
  readonly uid: string
  readonly email: string
  readonly displayName: string
  readonly refreshToken: string
  readonly apiKey: string
  readonly databaseUrl: string
  readonly authEmulatorOrigin?: string
}

interface WireResponse {
  readonly v: 1
  readonly type: 'res'
  readonly id: string
  readonly iv: string
  readonly ct: string
}

interface BridgeReleaseAssets {
  readonly bridgeUrl: string
  readonly skillUrl: string
  readonly checksumsUrl: string
}

interface BridgeReleaseInfo {
  readonly version: string
  readonly tag: string
  readonly releaseUrl: string
  readonly assets: BridgeReleaseAssets
}

interface BridgeUpdateCheck {
  readonly currentVersion: string
  readonly latestVersion: string
  readonly updateAvailable: boolean
  readonly releaseTag: string
  readonly releaseUrl: string
}

interface BridgeUpdateResult {
  readonly status: 'updated' | 'up-to-date'
  readonly currentVersion: string
  readonly latestVersion: string
  readonly releaseTag: string
  readonly releaseUrl: string
  readonly skillDir: string
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const toBase64Url = (bytes: Uint8Array): string => Buffer.from(bytes).toString('base64url')

const fromBase64Url = (value: string): Uint8Array<ArrayBuffer> => {
  const decoded = Buffer.from(value, 'base64url')
  const buffer = new ArrayBuffer(decoded.length)
  const bytes = new Uint8Array(buffer)
  bytes.set(decoded)
  return bytes
}

const bridgeConfigPath = (env: NodeJS.ProcessEnv = process.env): string =>
  resolve(env.GATHER_BRIDGE_CONFIG ?? join(homedir(), '.gather-shared-agent', 'config.json'))

const parseBridgeTarget = (rawUrl: string): ParsedTarget => {
  const trimmed = rawUrl.trim()
  const hashIndex = trimmed.indexOf('#')
  const fragment = hashIndex >= 0 ? trimmed.slice(hashIndex) : trimmed
  const query = fragment.startsWith(HASH_PREFIX)
    ? fragment.slice(HASH_PREFIX.length)
    : fragment.replace(/^#/, '')
  const params = new URLSearchParams(query)
  const owner = params.get('owner') ?? ''
  const session = params.get('session') ?? ''
  const hostPub = params.get('pub') ?? ''
  const secret = params.get('secret') ?? undefined
  if (
    !UID_PATTERN.test(owner) ||
    !TOKEN_PATTERN.test(session) ||
    !TOKEN_PATTERN.test(hostPub) ||
    (secret !== undefined && !TOKEN_PATTERN.test(secret))
  ) {
    throw new Error('Invalid Shared Agent URL.')
  }
  return secret ? { owner, session, hostPub, secret } : { owner, session, hostPub }
}

const buildRtdbUrl = (databaseUrl: string, path: string, idToken: string): string => {
  const base = new URL(databaseUrl)
  base.pathname = `/${path.replace(/^\/+/, '')}.json`
  base.searchParams.set('auth', idToken)
  return base.toString()
}

const deriveChannel = async (
  privateKey: webcrypto.CryptoKey,
  hostPub: string,
  token: string,
  binding: readonly string[],
) => {
  const peerKey = await crypto.subtle.importKey(
    'raw',
    fromBase64Url(hostPub),
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  )
  const sharedBits = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: peerKey },
    privateKey,
    256,
  )
  const encoder = new TextEncoder()
  const aad = encoder.encode(JSON.stringify(binding))
  const tokenBytes = encoder.encode(token)
  const sharedBytes = new Uint8Array(sharedBits)
  const ikm = new Uint8Array(sharedBytes.length + tokenBytes.length)
  ikm.set(sharedBytes, 0)
  ikm.set(tokenBytes, sharedBytes.length)
  const baseKey = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveKey'])

  const deriveKey = (direction: 'request' | 'response') =>
    crypto.subtle.deriveKey(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: aad,
        info: encoder.encode(`t3-gather-shared-agent:${direction}`),
      },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    )

  return {
    async seal(text: string): Promise<{ iv: string; ct: string }> {
      const iv = new Uint8Array(12)
      crypto.getRandomValues(iv)
      const cipher = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv, additionalData: aad },
        await deriveKey('request'),
        encoder.encode(text),
      )
      return { iv: toBase64Url(iv), ct: toBase64Url(new Uint8Array(cipher)) }
    },
    async open(box: { iv: string; ct: string }): Promise<string> {
      const plain = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: fromBase64Url(box.iv), additionalData: aad },
        await deriveKey('response'),
        fromBase64Url(box.ct),
      )
      return new TextDecoder().decode(plain)
    },
  }
}

const parseWireResponse = (raw: string): WireResponse | null => {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed) || parsed.v !== 1 || parsed.type !== 'res') return null
    if (
      typeof parsed.id !== 'string' ||
      typeof parsed.iv !== 'string' ||
      typeof parsed.ct !== 'string'
    ) {
      return null
    }
    return { v: 1, type: 'res', id: parsed.id, iv: parsed.iv, ct: parsed.ct }
  } catch {
    return null
  }
}

const exchangeRefreshToken = async (
  config: Pick<BridgeConfig, 'apiKey' | 'refreshToken' | 'authEmulatorOrigin'>,
  fetchFn: typeof fetch,
): Promise<string> => {
  const origin = config.authEmulatorOrigin
    ? `${config.authEmulatorOrigin.replace(/\/+$/, '')}/securetoken.googleapis.com`
    : 'https://securetoken.googleapis.com'
  const url = `${origin}/v1/token?key=${encodeURIComponent(config.apiKey)}`
  const response = await fetchFn(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: config.refreshToken,
    }).toString(),
  })
  const body: unknown = await response.json()
  if (!response.ok || !isRecord(body) || typeof body.id_token !== 'string') {
    throw new Error('Google/Firebase sign-in expired. Run bridge login again.')
  }
  return body.id_token
}

const extractResponsePacket = (
  eventType: string,
  rawData: string,
  requestId: string,
): WireResponse | null => {
  if (eventType !== 'put' && eventType !== 'patch') return null
  let parsed: unknown
  try {
    parsed = JSON.parse(rawData)
  } catch {
    return null
  }
  if (!isRecord(parsed) || typeof parsed.data !== 'string') return null
  const packet = parseWireResponse(parsed.data)
  return packet && packet.id === requestId ? packet : null
}

const waitForEncryptedReply = async ({
  databaseUrl,
  channel,
  uid,
  owner,
  idToken,
  requestId,
  fetchFn,
  timeoutMs,
}: {
  databaseUrl: string
  channel: string
  uid: string
  owner: string
  idToken: string
  requestId: string
  fetchFn: typeof fetch
  timeoutMs: number
}): Promise<WireResponse> => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const url = buildRtdbUrl(databaseUrl, `relay/${channel}/${uid}/${owner}`, idToken)
  try {
    const response = await fetchFn(url, {
      headers: { Accept: 'text/event-stream' },
      signal: controller.signal,
    })
    if (!response.ok || !response.body) {
      throw new Error(`Relay stream failed (${response.status}).`)
    }
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let eventType = 'message'
    const dataLines: string[] = []
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split(/\r?\n/)
        buffer = lines.pop() ?? ''
        for (const line of lines) {
          if (line === '') {
            if (dataLines.length > 0) {
              const payload = dataLines.join('\n')
              dataLines.length = 0
              const packet = extractResponsePacket(eventType, payload, requestId)
              if (packet) return packet
            }
            eventType = 'message'
            continue
          }
          if (line.startsWith('event:')) eventType = line.slice(6).trim()
          else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim())
        }
      }
      throw new Error('Relay stream ended before the host replied.')
    } finally {
      reader.releaseLock()
    }
  } catch (caught) {
    if (controller.signal.aborted) {
      throw new Error('Timed out waiting for the host Shared Agent.', { cause: caught })
    }
    throw caught
  } finally {
    clearTimeout(timer)
    controller.abort()
  }
}

const readBridgeConfig = async (filePath = bridgeConfigPath()): Promise<BridgeConfig> => {
  const raw: unknown = JSON.parse(await readFile(filePath, 'utf8'))
  if (
    !isRecord(raw) ||
    raw.version !== 1 ||
    typeof raw.url !== 'string' ||
    typeof raw.owner !== 'string' ||
    typeof raw.session !== 'string' ||
    typeof raw.hostPub !== 'string' ||
    typeof raw.token !== 'string' ||
    typeof raw.uid !== 'string' ||
    typeof raw.email !== 'string' ||
    typeof raw.displayName !== 'string' ||
    typeof raw.refreshToken !== 'string' ||
    typeof raw.apiKey !== 'string' ||
    typeof raw.databaseUrl !== 'string' ||
    typeof raw.conversationId !== 'string'
  ) {
    throw new Error('Shared Agent bridge is not configured. Run login first.')
  }
  const authEmulatorOrigin =
    typeof raw.authEmulatorOrigin === 'string' && raw.authEmulatorOrigin
      ? raw.authEmulatorOrigin
      : undefined
  return {
    version: 1,
    url: raw.url,
    owner: raw.owner,
    session: raw.session,
    hostPub: raw.hostPub,
    token: raw.token,
    uid: raw.uid,
    email: raw.email,
    displayName: raw.displayName,
    refreshToken: raw.refreshToken,
    apiKey: raw.apiKey,
    databaseUrl: raw.databaseUrl,
    ...(authEmulatorOrigin ? { authEmulatorOrigin } : {}),
    conversationId: raw.conversationId,
  }
}

const writeBridgeConfig = async (
  config: BridgeConfig,
  filePath = bridgeConfigPath(),
): Promise<void> => {
  await mkdir(dirname(filePath), { recursive: true })
  await writeFile(filePath, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 })
}

const askSharedAgent = async ({
  question,
  newConversation = false,
  conversationId,
  configPath = bridgeConfigPath(),
  fetchFn = globalThis.fetch.bind(globalThis),
  now = Date.now,
  timeoutMs = ASK_TIMEOUT_MS,
}: {
  question: string
  newConversation?: boolean
  conversationId?: string
  configPath?: string
  fetchFn?: typeof fetch
  now?: () => number
  timeoutMs?: number
}): Promise<BridgeReply> => {
  const trimmed = question.trim()
  if (!trimmed || trimmed.length > MAX_QUESTION_CHARS) {
    throw new Error(`Question must be 1 to ${MAX_QUESTION_CHARS} characters.`)
  }
  let config = await readBridgeConfig(configPath)
  const activeConversationId = conversationId?.trim()
    ? conversationId.trim()
    : newConversation
      ? randomUUID()
      : config.conversationId
  if (!conversationId && newConversation) {
    config = { ...config, conversationId: activeConversationId }
    await writeBridgeConfig(config, configPath)
  }
  const idToken = await exchangeRefreshToken(config, fetchFn)
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ])
  const callerPub = toBase64Url(
    new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)),
  )
  const requestId = randomUUID()
  const binding = [
    'gather-shared-v1',
    config.owner,
    config.session,
    config.uid,
    requestId,
    config.hostPub,
    callerPub,
  ]
  const cryptoChannel = await deriveChannel(pair.privateKey, config.hostPub, config.token, binding)
  const box = await cryptoChannel.seal(
    JSON.stringify({
      id: requestId,
      conversationId: activeConversationId,
      question: trimmed,
      ts: now(),
    }),
  )
  const channel = `${CHANNEL_PREFIX}~${config.session}`
  const replyWaiter = waitForEncryptedReply({
    databaseUrl: config.databaseUrl,
    channel,
    uid: config.uid,
    owner: config.owner,
    idToken,
    requestId,
    fetchFn,
    timeoutMs,
  })
  const wireRequest = {
    v: 1,
    type: 'req',
    id: requestId,
    pub: callerPub,
    iv: box.iv,
    ct: box.ct,
  }
  const sendUrl = buildRtdbUrl(
    config.databaseUrl,
    `relay/${channel}/${config.owner}/${config.uid}`,
    idToken,
  )
  const putResponse = await fetchFn(sendUrl, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(JSON.stringify(wireRequest)),
  })
  if (!putResponse.ok) {
    throw new Error(`Relay request rejected (${putResponse.status}). Check your Google account.`)
  }
  const wireResponse = await replyWaiter
  const plain: unknown = JSON.parse(await cryptoChannel.open(wireResponse))
  if (!isRecord(plain) || plain.id !== requestId) {
    throw new Error('Invalid encrypted reply from host.')
  }
  if (typeof plain.error === 'string') throw new Error(plain.error)
  if (typeof plain.text !== 'string') throw new Error('Invalid encrypted reply from host.')
  return {
    text: plain.text,
    host: typeof plain.host === 'string' ? plain.host : 'Shared Agent',
    threadId: typeof plain.threadId === 'string' ? plain.threadId : '',
    conversationId: activeConversationId,
  }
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

const readBody = async (request: IncomingMessage): Promise<unknown> => {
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

const openBrowser = (url: string): void => {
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

const waitForGatherLogin = (
  gatherOrigin: string,
  ports: readonly number[] = AUTH_HANDOFF_PORTS,
): Promise<AuthCallbackPayload> => {
  const cleanOrigin = gatherOrigin.replace(/\/+$/, '')
  const allowed = new Set([...ALLOWED_ORIGINS, cleanOrigin])
  const state = randomBytes(24).toString('base64url')
  return new Promise<AuthCallbackPayload>((resolvePromise, rejectPromise) => {
    let settled = false
    const done = (result: { ok: true; value: AuthCallbackPayload } | { ok: false; err: Error }) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      server.close()
      if (result.ok) resolvePromise(result.value)
      else rejectPromise(result.err)
    }
    const timer = setTimeout(
      () => done({ ok: false, err: new Error('Timed out waiting for browser approval.') }),
      LOGIN_TIMEOUT_MS,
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
      void readBody(request)
        .then((raw) => {
          const payload = parseAuthCallback(raw, state)
          if (!payload) {
            sendCorsJson(response, 400, { error: 'INVALID_PAYLOAD' }, origin)
            return
          }
          sendCorsJson(response, 200, { ok: true }, origin)
          done({ ok: true, value: payload })
        })
        .catch(() => sendCorsJson(response, 400, { error: 'INVALID_JSON' }, origin))
    })
    void listenOnCandidatePorts(server, '127.0.0.1', ports)
      .then((port) => {
        server.on('error', (err) => done({ ok: false, err }))
        const params = new URLSearchParams({
          port: String(port),
          state,
          role: 'caller',
        })
        const authUrl = `${cleanOrigin}/#shared-agent-auth?${params.toString()}`
        console.log(`Open Gather in your browser and click Approve:\n${authUrl}`)
        openBrowser(authUrl)
      })
      .catch((caught: unknown) =>
        done({ ok: false, err: caught instanceof Error ? caught : new Error(String(caught)) }),
      )
  })
}

const handleMcpMessage = async (
  raw: unknown,
  askFn: (options: { question: string; newConversation?: boolean }) => Promise<BridgeReply>,
): Promise<Record<string, unknown> | null> => {
  if (!isRecord(raw) || raw.jsonrpc !== '2.0' || typeof raw.method !== 'string') return null
  const id = raw.id
  if (raw.method === 'notifications/initialized') return null
  if (id === undefined || id === null) return null
  if (raw.method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'gather-shared-agent', version: '1.0.0' },
      },
    }
  }
  if (raw.method === 'ping') return { jsonrpc: '2.0', id, result: {} }
  if (raw.method === 'tools/list') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        tools: [
          {
            name: 'ask_shared_agent',
            description:
              'Ask the host teammate’s isolated Shared Agent a question over end-to-end encrypted relay.',
            inputSchema: {
              type: 'object',
              properties: {
                question: {
                  type: 'string',
                  description: 'The question to send to the shared agent (max 1800 characters).',
                },
                newConversation: {
                  type: 'boolean',
                  description: 'Start a fresh conversation thread instead of continuing.',
                },
              },
              required: ['question'],
            },
          },
        ],
      },
    }
  }
  if (raw.method === 'tools/call') {
    const params = isRecord(raw.params) ? raw.params : {}
    const name = params.name
    const args = isRecord(params.arguments) ? params.arguments : {}
    if (name !== 'ask_shared_agent' || typeof args.question !== 'string') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          isError: true,
          content: [{ type: 'text', text: 'Unknown tool or missing question string.' }],
        },
      }
    }
    try {
      const reply = await askFn({
        question: args.question,
        newConversation: args.newConversation === true,
      })
      return {
        jsonrpc: '2.0',
        id,
        result: {
          isError: false,
          content: [{ type: 'text', text: reply.text }],
        },
      }
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Shared Agent request failed.'
      return {
        jsonrpc: '2.0',
        id,
        result: {
          isError: true,
          content: [{ type: 'text', text: message }],
        },
      }
    }
  }
  return {
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: `Method not found: ${raw.method}` },
  }
}

const extractAcpPromptText = (prompt: unknown): string => {
  if (!Array.isArray(prompt)) return ''
  const parts: string[] = []
  for (const item of prompt) {
    if (isRecord(item) && item.type === 'text' && typeof item.text === 'string') {
      parts.push(item.text)
    }
  }
  return parts.join('\n').trim()
}

const handleAcpMessage = async (
  raw: unknown,
  askFn: (options: { question: string; conversationId?: string }) => Promise<BridgeReply>,
  notify: (payload: Record<string, unknown>) => void,
  sessions: Set<string>,
): Promise<Record<string, unknown> | null> => {
  if (!isRecord(raw) || raw.jsonrpc !== '2.0' || typeof raw.method !== 'string') return null
  const id = raw.id
  if (raw.method === 'session/cancel') return null
  if (id === undefined || id === null) return null
  const params = isRecord(raw.params) ? raw.params : {}
  if (raw.method === 'initialize') {
    const requestedVersion =
      typeof params.protocolVersion === 'number' && params.protocolVersion >= 1
        ? params.protocolVersion
        : 1
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: requestedVersion,
        agentInfo: { name: 'gather-shared-agent', version: BRIDGE_VERSION },
        agentCapabilities: {},
        authMethods: [],
      },
    }
  }
  if (raw.method === 'session/new') {
    const sessionId = randomUUID()
    sessions.add(sessionId)
    return { jsonrpc: '2.0', id, result: { sessionId } }
  }
  if (raw.method === 'session/prompt') {
    const sessionId = typeof params.sessionId === 'string' ? params.sessionId : ''
    if (!sessionId || !sessions.has(sessionId)) {
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32602, message: 'Unknown ACP sessionId.' },
      }
    }
    const question = extractAcpPromptText(params.prompt)
    if (!question) {
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32602, message: 'ACP prompt requires at least one text block.' },
      }
    }
    try {
      const reply = await askFn({ question, conversationId: sessionId })
      notify({
        jsonrpc: '2.0',
        method: 'session/update',
        params: {
          sessionId,
          update: {
            sessionUpdate: 'agent_message_chunk',
            content: { type: 'text', text: reply.text },
          },
        },
      })
      return { jsonrpc: '2.0', id, result: { stopReason: 'end_turn' } }
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Shared Agent request failed.'
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32000, message },
      }
    }
  }
  return {
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: `Method not found: ${raw.method}` },
  }
}

const runAcpServer = (configPath: string): void => {
  const sessions = new Set<string>()
  const send = (payload: Record<string, unknown>): void => {
    process.stdout.write(`${JSON.stringify(payload)}\n`)
  }
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity })
  rl.on('line', (line) => {
    const trimmed = line.trim()
    if (!trimmed) return
    let parsed: unknown
    try {
      parsed = JSON.parse(trimmed)
    } catch {
      return
    }
    void handleAcpMessage(
      parsed,
      (options) => askSharedAgent({ ...options, configPath }),
      send,
      sessions,
    ).then((response) => {
      if (response) send(response)
    })
  })
}

const runMcpServer = (configPath: string): void => {
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity })
  rl.on('line', (line) => {
    const trimmed = line.trim()
    if (!trimmed) return
    let parsed: unknown
    try {
      parsed = JSON.parse(trimmed)
    } catch {
      return
    }
    void handleMcpMessage(parsed, (options) => askSharedAgent({ ...options, configPath })).then(
      (response) => {
        if (response) process.stdout.write(`${JSON.stringify(response)}\n`)
      },
    )
  })
}

const readFlag = (args: readonly string[], name: string): string | undefined => {
  const index = args.indexOf(name)
  return index >= 0 ? args[index + 1] : undefined
}

const resolveGatherOrigin = (rawUrl: string, override?: string): string => {
  if (override) return override.replace(/\/+$/, '')
  try {
    return new URL(rawUrl).origin
  } catch {
    return DEFAULT_GATHER_ORIGIN
  }
}

const runLoginCommand = async (args: readonly string[], configPath: string): Promise<void> => {
  const rawUrl = readFlag(args, '--url')
  if (!rawUrl) {
    throw new Error('Usage: node bridge.ts login --url "<relay-url>" --token "<token>"')
  }
  const target = parseBridgeTarget(rawUrl)
  const token = (readFlag(args, '--token') ?? target.secret ?? '').trim()
  if (!TOKEN_PATTERN.test(token)) {
    throw new Error('Provide a valid --token issued for your account.')
  }
  const gatherOrigin = resolveGatherOrigin(rawUrl, readFlag(args, '--origin'))
  const auth = await waitForGatherLogin(gatherOrigin)
  const config: BridgeConfig = {
    version: 1,
    url: rawUrl,
    owner: target.owner,
    session: target.session,
    hostPub: target.hostPub,
    token,
    uid: auth.uid,
    email: auth.email,
    displayName: auth.displayName,
    refreshToken: auth.refreshToken,
    apiKey: auth.apiKey,
    databaseUrl: auth.databaseUrl,
    ...(auth.authEmulatorOrigin ? { authEmulatorOrigin: auth.authEmulatorOrigin } : {}),
    conversationId: randomUUID(),
  }
  await writeBridgeConfig(config, configPath)
  console.log(
    JSON.stringify(
      {
        status: 'connected',
        account: auth.email || auth.uid,
        uid: auth.uid,
        hostUid: target.owner,
        configPath,
      },
      null,
      2,
    ),
  )
}

const runAskCommand = async (args: readonly string[], configPath: string): Promise<void> => {
  const newConversation = args.includes('--new')
  const asJson = args.includes('--json')
  const question = args.filter((arg) => arg !== '--new' && arg !== '--json').join(' ')
  const reply = await askSharedAgent({ question, newConversation, configPath })
  if (asJson) {
    console.log(JSON.stringify(reply, null, 2))
    return
  }
  console.log(reply.text)
}

const compareVersions = (left: string, right: string): -1 | 0 | 1 => {
  const a = SEMVER_PATTERN.exec(left.trim())
  const b = SEMVER_PATTERN.exec(right.trim())
  if (!a || !b) {
    throw new Error(`Invalid semantic version: "${left}" vs "${right}".`)
  }
  for (let i = 1; i <= 3; i += 1) {
    const diff = Number(a[i]) - Number(b[i])
    if (diff < 0) return -1
    if (diff > 0) return 1
  }
  return 0
}

const parseSha256Sums = (content: string): Map<string, string> => {
  const map = new Map<string, string>()
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed) continue
    const match = /^([a-fA-F0-9]{64})\s+\*?([^\s/\\]+)$/.exec(trimmed)
    if (!match?.[1] || !match[2]) continue
    const hash = match[1].toLowerCase()
    if (SHA256_PATTERN.test(hash)) map.set(match[2], hash)
  }
  return map
}

const sha256Hex = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex')

const assertSafeDownloadUrl = (rawUrl: string, allowLoopback: boolean): string => {
  const parsed = new URL(rawUrl)
  if (parsed.protocol === 'https:') return parsed.toString()
  if (allowLoopback && parsed.protocol === 'http:' && parsed.hostname === '127.0.0.1') {
    return parsed.toString()
  }
  throw new Error(`Refusing insecure download URL: ${rawUrl}`)
}

const fetchWithTimeout = async (
  fetchFn: typeof fetch,
  url: string,
  headers: Record<string, string>,
  timeoutMs: number,
): Promise<Response> => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetchFn(url, { headers, signal: controller.signal, redirect: 'follow' })
  } finally {
    clearTimeout(timer)
  }
}

const downloadBoundedBytes = async (
  fetchFn: typeof fetch,
  rawUrl: string,
  allowLoopback: boolean,
  timeoutMs: number,
): Promise<Uint8Array> => {
  const safeUrl = assertSafeDownloadUrl(rawUrl, allowLoopback)
  const response = await fetchWithTimeout(
    fetchFn,
    safeUrl,
    { 'User-Agent': `gather-shared-agent-bridge/${BRIDGE_VERSION}` },
    timeoutMs,
  )
  if (!response.ok) {
    throw new Error(`Download failed (${response.status}) for ${safeUrl}.`)
  }
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_UPDATE_BYTES) {
    throw new Error(`Unexpected asset size (${bytes.byteLength} bytes) for ${safeUrl}.`)
  }
  return bytes
}

const parseReleaseEntry = (raw: unknown): BridgeReleaseInfo | null => {
  if (!isRecord(raw) || raw.draft === true || raw.prerelease === true) return null
  if (
    typeof raw.tag_name !== 'string' ||
    !raw.tag_name.startsWith(RELEASE_TAG_PREFIX) ||
    typeof raw.html_url !== 'string' ||
    !Array.isArray(raw.assets)
  ) {
    return null
  }
  const version = raw.tag_name.slice(RELEASE_TAG_PREFIX.length)
  if (!SEMVER_PATTERN.test(version)) return null
  const urls = new Map<string, string>()
  for (const item of raw.assets) {
    if (
      isRecord(item) &&
      typeof item.name === 'string' &&
      typeof item.browser_download_url === 'string'
    ) {
      urls.set(item.name, item.browser_download_url)
    }
  }
  const bridgeUrl = urls.get('bridge.ts')
  const skillUrl = urls.get('SKILL.md')
  const checksumsUrl = urls.get('SHA256SUMS.txt')
  if (!bridgeUrl || !skillUrl || !checksumsUrl) return null
  return {
    version,
    tag: raw.tag_name,
    releaseUrl: raw.html_url,
    assets: { bridgeUrl, skillUrl, checksumsUrl },
  }
}

const fetchLatestBridgeRelease = async ({
  repo = process.env.GATHER_BRIDGE_REPO ?? DEFAULT_RELEASE_REPO,
  apiBaseUrl = process.env.GATHER_BRIDGE_API_BASE ?? DEFAULT_GITHUB_API,
  fetchFn = globalThis.fetch.bind(globalThis),
  timeoutMs = UPDATE_TIMEOUT_MS,
}: {
  repo?: string
  apiBaseUrl?: string
  fetchFn?: typeof fetch
  timeoutMs?: number
} = {}): Promise<BridgeReleaseInfo> => {
  const cleanRepo = repo.trim()
  if (!REPO_PATTERN.test(cleanRepo)) {
    throw new Error(`Invalid GitHub repository: ${cleanRepo}`)
  }
  const cleanApi = apiBaseUrl.replace(/\/+$/, '')
  const url = `${cleanApi}/repos/${cleanRepo}/releases?per_page=20`
  const response = await fetchWithTimeout(
    fetchFn,
    url,
    {
      Accept: 'application/vnd.github+json',
      'User-Agent': `gather-shared-agent-bridge/${BRIDGE_VERSION}`,
    },
    timeoutMs,
  )
  if (!response.ok) {
    throw new Error(`GitHub Releases check failed (${response.status}).`)
  }
  const list: unknown = await response.json()
  if (!Array.isArray(list)) {
    throw new Error('Unexpected GitHub Releases response.')
  }
  const releases = list
    .map(parseReleaseEntry)
    .filter((entry): entry is BridgeReleaseInfo => entry !== null)
    .sort((a, b) => compareVersions(b.version, a.version))
  const latest = releases[0]
  if (!latest) {
    throw new Error(`No ${RELEASE_TAG_PREFIX}* release with bridge assets found in ${cleanRepo}.`)
  }
  return latest
}

const checkForBridgeUpdate = async (
  options: {
    currentVersion?: string
    repo?: string
    apiBaseUrl?: string
    fetchFn?: typeof fetch
    timeoutMs?: number
  } = {},
): Promise<BridgeUpdateCheck> => {
  const currentVersion = options.currentVersion ?? BRIDGE_VERSION
  const latest = await fetchLatestBridgeRelease(options)
  return {
    currentVersion,
    latestVersion: latest.version,
    updateAvailable: compareVersions(latest.version, currentVersion) > 0,
    releaseTag: latest.tag,
    releaseUrl: latest.releaseUrl,
  }
}

const writeVerifiedFile = async (
  targetPath: string,
  bytes: Uint8Array,
  expectedHash: string | undefined,
  label: string,
): Promise<void> => {
  if (!expectedHash || !SHA256_PATTERN.test(expectedHash)) {
    throw new Error(`Missing SHA-256 checksum for ${label}.`)
  }
  const actual = sha256Hex(bytes)
  if (actual !== expectedHash) {
    throw new Error(`SHA-256 checksum mismatch for ${label}.`)
  }
  const tmpPath = `${targetPath}.${process.pid}.tmp`
  await writeFile(tmpPath, bytes)
  try {
    await rename(tmpPath, targetPath)
  } catch (error) {
    await rm(tmpPath, { force: true }).catch(() => undefined)
    throw error
  }
}

const updateBridgeFiles = async ({
  skillDir = dirname(fileURLToPath(import.meta.url)),
  currentVersion = BRIDGE_VERSION,
  force = false,
  repo,
  apiBaseUrl,
  fetchFn = globalThis.fetch.bind(globalThis),
  timeoutMs = UPDATE_TIMEOUT_MS,
}: {
  skillDir?: string
  currentVersion?: string
  force?: boolean
  repo?: string
  apiBaseUrl?: string
  fetchFn?: typeof fetch
  timeoutMs?: number
} = {}): Promise<BridgeUpdateResult> => {
  const latest = await fetchLatestBridgeRelease({ repo, apiBaseUrl, fetchFn, timeoutMs })
  if (!force && compareVersions(latest.version, currentVersion) <= 0) {
    return {
      status: 'up-to-date',
      currentVersion,
      latestVersion: latest.version,
      releaseTag: latest.tag,
      releaseUrl: latest.releaseUrl,
      skillDir,
    }
  }
  const allowLoopback = Boolean(apiBaseUrl && apiBaseUrl.startsWith('http://127.0.0.1'))
  const checksumBytes = await downloadBoundedBytes(
    fetchFn,
    latest.assets.checksumsUrl,
    allowLoopback,
    timeoutMs,
  )
  const sums = parseSha256Sums(Buffer.from(checksumBytes).toString('utf8'))
  const [bridgeBytes, skillBytes] = await Promise.all([
    downloadBoundedBytes(fetchFn, latest.assets.bridgeUrl, allowLoopback, timeoutMs),
    downloadBoundedBytes(fetchFn, latest.assets.skillUrl, allowLoopback, timeoutMs),
  ])
  const bridgeHash = sums.get('bridge.ts')
  const skillHash = sums.get('SKILL.md')
  if (!bridgeHash || sha256Hex(bridgeBytes) !== bridgeHash) {
    throw new Error('SHA-256 checksum mismatch for bridge.ts.')
  }
  if (!skillHash || sha256Hex(skillBytes) !== skillHash) {
    throw new Error('SHA-256 checksum mismatch for SKILL.md.')
  }
  await mkdir(skillDir, { recursive: true })
  await writeVerifiedFile(join(skillDir, 'bridge.ts'), bridgeBytes, bridgeHash, 'bridge.ts')
  await writeVerifiedFile(join(skillDir, 'SKILL.md'), skillBytes, skillHash, 'SKILL.md')
  return {
    status: 'updated',
    currentVersion,
    latestVersion: latest.version,
    releaseTag: latest.tag,
    releaseUrl: latest.releaseUrl,
    skillDir,
  }
}

const runStatusCommand = async (configPath: string): Promise<void> => {
  const config = await readBridgeConfig(configPath)
  const update = await checkForBridgeUpdate({ timeoutMs: STATUS_UPDATE_TIMEOUT_MS }).catch(
    () => null,
  )
  console.log(
    JSON.stringify(
      {
        version: BRIDGE_VERSION,
        account: config.email || config.uid,
        uid: config.uid,
        hostUid: config.owner,
        tokenPreview: `${config.token.slice(0, 10)}...${config.token.slice(-4)}`,
        conversationId: config.conversationId,
        configPath,
        update,
      },
      null,
      2,
    ),
  )
}

const main = async (): Promise<void> => {
  const args = process.argv.slice(2)
  const command = args[0] ?? 'status'
  const configPath = bridgeConfigPath()
  if (command === 'login') {
    await runLoginCommand(args.slice(1), configPath)
    return
  }
  if (command === 'ask') {
    await runAskCommand(args.slice(1), configPath)
    return
  }
  if (command === 'mcp') {
    runMcpServer(configPath)
    return
  }
  if (command === 'acp') {
    runAcpServer(configPath)
    return
  }
  if (command === 'status') {
    await runStatusCommand(configPath)
    return
  }
  if (command === 'check-update') {
    console.log(JSON.stringify(await checkForBridgeUpdate(), null, 2))
    return
  }
  if (command === 'update') {
    const force = args.includes('--force')
    console.log(JSON.stringify(await updateBridgeFiles({ force }), null, 2))
    return
  }
  if (command === 'version') {
    console.log(BRIDGE_VERSION)
    return
  }
  throw new Error(
    'Commands: login --url <url> --token <token> | ask <question> | mcp | acp | status | check-update | update [--force] | version',
  )
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  await main()
}

export {
  AUTH_HANDOFF_PORTS,
  BRIDGE_VERSION,
  askSharedAgent,
  bridgeConfigPath,
  checkForBridgeUpdate,
  compareVersions,
  fetchLatestBridgeRelease,
  handleAcpMessage,
  handleMcpMessage,
  parseBridgeTarget,
  parseSha256Sums,
  readBridgeConfig,
  updateBridgeFiles,
  writeBridgeConfig,
}
export type {
  BridgeConfig,
  BridgeReleaseAssets,
  BridgeReleaseInfo,
  BridgeReply,
  BridgeUpdateCheck,
  BridgeUpdateResult,
  ParsedTarget,
}
