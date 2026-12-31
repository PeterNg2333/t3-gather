import type { webcrypto } from 'node:crypto'
import { isRecord } from '../json.helper.ts'
import { appendAuditEntry, type AuditStatus } from './audit.store.ts'
import {
  findActiveGrants,
  readGrants,
  type CallerGrant,
  type GrantsDocument,
  type HostAuthConfig,
} from './grants.store.ts'
import {
  buildBinding,
  deriveChannel,
  importPrivateKey,
  parseDecryptedQuestion,
  parseWireRequest,
  type CryptoChannel,
  type DecryptedQuestion,
  type WireRequest,
  type WireResponse,
} from './relay-crypto.helper.ts'
import type { SharedAgentContract } from './types.ts'

const CHANNEL_PREFIX = 'shared-agent'
const MAX_DECRYPT_FAILURES = 5
const FAILURE_WINDOW_MS = 60_000
const TOKEN_REFRESH_MARGIN_MS = 60_000
const RECONNECT_DELAY_MS = 3_000
const ASK_TIMEOUT_MS = 185_000

interface CachedToken {
  readonly idToken: string
  readonly expiresAt: number
}

interface HeadlessRelayOptions {
  readonly stateDirectory: string
  readonly sharedAgent: SharedAgentContract
  readonly fetchFn?: typeof fetch
  readonly now?: () => number
  readonly onStatus?: (message: string) => void
  readonly reconnectDelayMs?: number
}

const buildRtdbUrl = (databaseUrl: string, path: string, idToken: string): string => {
  const base = new URL(databaseUrl)
  const cleanPath = path.replace(/^\/+/, '')
  base.pathname = `/${cleanPath}.json`
  base.searchParams.set('auth', idToken)
  return base.toString()
}

const exchangeRefreshToken = async (
  auth: Pick<HostAuthConfig, 'apiKey' | 'refreshToken' | 'authEmulatorOrigin'>,
  fetchFn: typeof fetch,
  now: number,
): Promise<CachedToken> => {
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
    throw new Error('Firebase token refresh failed. Re-run grant:shared-agent login.')
  }
  const expiresSec = Number(body.expires_in ?? 3600)
  return {
    idToken: body.id_token,
    expiresAt: now + (Number.isFinite(expiresSec) ? expiresSec : 3600) * 1000,
  }
}

const extractSseEntries = (
  eventType: string,
  rawData: string,
): readonly { callerUid: string; raw: string }[] => {
  if (eventType !== 'put' && eventType !== 'patch') return []
  let parsed: unknown
  try {
    parsed = JSON.parse(rawData)
  } catch {
    return []
  }
  if (!isRecord(parsed) || typeof parsed.path !== 'string') return []
  const { path, data } = parsed
  if (path === '/' && isRecord(data)) {
    return Object.entries(data)
      .filter((entry): entry is [string, string] => typeof entry[1] === 'string')
      .map(([callerUid, raw]) => ({ callerUid, raw }))
  }
  const segments = path.split('/').filter(Boolean)
  if (segments.length === 1 && typeof data === 'string' && segments[0]) {
    return [{ callerUid: segments[0], raw: data }]
  }
  return []
}

class HeadlessRelayHost {
  private readonly stateDirectory: string
  private readonly sharedAgent: SharedAgentContract
  private readonly fetchFn: typeof fetch
  private readonly now: () => number
  private readonly onStatus: (message: string) => void
  private readonly reconnectDelayMs: number
  private readonly seen = new Map<string, number>()
  private readonly failures = new Map<string, { count: number; until: number }>()
  private tokenCache: CachedToken | null = null
  private privateKeyCache: { pub: string; key: webcrypto.CryptoKey } | null = null
  private controller: AbortController | null = null
  private running = false
  private busy = false

  constructor(options: HeadlessRelayOptions) {
    this.stateDirectory = options.stateDirectory
    this.sharedAgent = options.sharedAgent
    this.fetchFn = options.fetchFn ?? globalThis.fetch.bind(globalThis)
    this.now = options.now ?? Date.now
    this.onStatus = options.onStatus ?? (() => undefined)
    this.reconnectDelayMs = options.reconnectDelayMs ?? RECONNECT_DELAY_MS
  }

  async start(): Promise<boolean> {
    if (this.running) return true
    const doc = await readGrants(this.stateDirectory)
    if (!doc?.auth || !this.sharedAgent.available().enabled) return false
    this.running = true
    this.onStatus(`Headless Shared Agent relay listening for ${doc.auth.email || doc.auth.uid}.`)
    void this.loop()
    return true
  }

  stop(): void {
    this.running = false
    this.controller?.abort()
    this.controller = null
  }

  async handleRawRequest(callerUid: string, raw: string): Promise<WireResponse | null> {
    const packet = parseWireRequest(raw)
    if (!packet) return null
    const now = this.now()
    if (this.seen.has(packet.id) || this.isThrottled(callerUid, now)) return null
    const doc = await readGrants(this.stateDirectory)
    if (!doc?.auth) return null
    const opened = await this.decryptForCaller(doc, callerUid, packet, now)
    if (!opened) {
      const knownLabel = doc.grants.find((grant) => grant.uid === callerUid)?.label ?? callerUid
      await this.recordAudit({
        at: now,
        callerUid,
        grantId: null,
        label: knownLabel,
        conversationId: null,
        requestId: packet.id,
        questionPreview: '',
        status: 'rejected',
        durationMs: 0,
        error: 'Unauthorized caller or invalid token.',
      })
      return null
    }
    this.seen.set(packet.id, now)
    const startedAt = this.now()
    const outcome = await this.executeQuestion(doc.auth, callerUid, opened.question)
    await this.recordAudit({
      at: startedAt,
      callerUid,
      grantId: opened.grant.id,
      label: opened.grant.label,
      conversationId: opened.question.conversationId,
      requestId: opened.question.id,
      questionPreview: opened.question.question,
      status: outcome.status,
      durationMs: Math.max(0, this.now() - startedAt),
      ...(outcome.error ? { error: outcome.error } : {}),
    })
    const sealed = await opened.cryptoChannel.seal(JSON.stringify(outcome.body), 'response')
    return {
      v: 1,
      type: 'res',
      id: packet.id,
      iv: sealed.iv,
      ct: sealed.ct,
    }
  }

  private async loop(): Promise<void> {
    while (this.running) {
      try {
        await this.streamOnce()
      } catch (error) {
        if (!this.running) break
        const message = error instanceof Error ? error.message : String(error)
        this.onStatus(`Headless relay reconnecting: ${message}`)
      }
      if (!this.running) break
      await new Promise((resolve) => setTimeout(resolve, this.reconnectDelayMs))
    }
  }

  private async streamOnce(): Promise<void> {
    const doc = await readGrants(this.stateDirectory)
    if (!doc?.auth) {
      this.running = false
      return
    }
    const idToken = await this.getIdToken(doc.auth)
    const channel = `${CHANNEL_PREFIX}~${doc.session}`
    const url = buildRtdbUrl(doc.auth.databaseUrl, `relay/${channel}/${doc.auth.uid}`, idToken)
    const controller = new AbortController()
    this.controller = controller
    const response = await this.fetchFn(url, {
      headers: { Accept: 'text/event-stream' },
      signal: controller.signal,
    })
    if (!response.ok || !response.body) {
      throw new Error(`RTDB stream status ${response.status}`)
    }
    await this.consumeStream(response.body, doc.auth, channel)
  }

  private async consumeStream(
    body: ReadableStream<Uint8Array>,
    auth: HostAuthConfig,
    channel: string,
  ): Promise<void> {
    const reader = body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let eventType = 'message'
    const dataLines: string[] = []
    try {
      while (this.running) {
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
              if (eventType === 'auth_revoked' || eventType === 'cancel') {
                this.tokenCache = null
                return
              }
              this.dispatchEntries(auth, channel, extractSseEntries(eventType, payload))
            }
            eventType = 'message'
            continue
          }
          if (line.startsWith('event:')) eventType = line.slice(6).trim()
          else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim())
        }
      }
    } finally {
      reader.releaseLock()
    }
  }

  private dispatchEntries(
    auth: HostAuthConfig,
    channel: string,
    entries: readonly { callerUid: string; raw: string }[],
  ): void {
    for (const { callerUid, raw } of entries) {
      void this.processAndReply(auth, channel, callerUid, raw)
    }
  }

  private async processAndReply(
    auth: HostAuthConfig,
    channel: string,
    callerUid: string,
    raw: string,
  ): Promise<void> {
    const wire = await this.handleRawRequest(callerUid, raw)
    if (!wire) return
    try {
      const idToken = await this.getIdToken(auth)
      const clearUrl = buildRtdbUrl(
        auth.databaseUrl,
        `relay/${channel}/${auth.uid}/${callerUid}`,
        idToken,
      )
      await this.fetchFn(clearUrl, { method: 'DELETE' }).catch(() => undefined)
      const replyUrl = buildRtdbUrl(
        auth.databaseUrl,
        `relay/${channel}/${callerUid}/${auth.uid}`,
        idToken,
      )
      await this.fetchFn(replyUrl, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(JSON.stringify(wire)),
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      this.onStatus(`Headless relay reply failed: ${message}`)
    }
  }

  private async getIdToken(auth: HostAuthConfig): Promise<string> {
    const now = this.now()
    if (this.tokenCache && this.tokenCache.expiresAt - TOKEN_REFRESH_MARGIN_MS > now) {
      return this.tokenCache.idToken
    }
    this.tokenCache = await exchangeRefreshToken(auth, this.fetchFn, now)
    return this.tokenCache.idToken
  }

  private async getPrivateKey(doc: GrantsDocument): Promise<webcrypto.CryptoKey> {
    if (this.privateKeyCache && this.privateKeyCache.pub === doc.hostPub) {
      return this.privateKeyCache.key
    }
    const key = await importPrivateKey(doc.hostPrivateJwk)
    this.privateKeyCache = { pub: doc.hostPub, key }
    return key
  }

  private isThrottled(callerUid: string, now: number): boolean {
    const failure = this.failures.get(callerUid)
    return Boolean(failure && failure.count >= MAX_DECRYPT_FAILURES && failure.until > now)
  }

  private recordFailure(callerUid: string, now: number): void {
    const prior = this.failures.get(callerUid)
    const count = prior && prior.until > now ? prior.count + 1 : 1
    this.failures.set(callerUid, { count, until: now + FAILURE_WINDOW_MS })
  }

  private async decryptForCaller(
    doc: GrantsDocument,
    callerUid: string,
    packet: WireRequest,
    now: number,
  ): Promise<{
    cryptoChannel: CryptoChannel
    question: DecryptedQuestion
    grant: CallerGrant
  } | null> {
    const grants = findActiveGrants(doc, callerUid)
    if (grants.length === 0 || !doc.auth) {
      this.recordFailure(callerUid, now)
      return null
    }
    const privateKey = await this.getPrivateKey(doc)
    const binding = buildBinding({
      owner: doc.auth.uid,
      session: doc.session,
      callerUid,
      requestId: packet.id,
      hostPub: doc.hostPub,
      callerPub: packet.pub,
    })
    for (const grant of grants) {
      try {
        const cryptoChannel = await deriveChannel(privateKey, packet.pub, grant.token, binding)
        const plain = await cryptoChannel.open(packet, 'request')
        const question = parseDecryptedQuestion(plain, packet.id, now)
        if (question) return { cryptoChannel, question, grant }
      } catch {
        continue
      }
    }
    this.recordFailure(callerUid, now)
    return null
  }

  private async recordAudit(entry: Parameters<typeof appendAuditEntry>[1]): Promise<void> {
    const tag = `${entry.label} (${entry.callerUid})`
    this.onStatus(`Shared Agent call: ${tag} -> ${entry.status} (${entry.durationMs}ms)`)
    await appendAuditEntry(this.stateDirectory, entry).catch(() => undefined)
  }

  private async executeQuestion(
    auth: HostAuthConfig,
    callerUid: string,
    question: DecryptedQuestion,
  ): Promise<{ body: Record<string, unknown>; status: AuditStatus; error?: string }> {
    if (this.busy) {
      const error = 'Host agent is busy. Try again in a moment.'
      return { body: { id: question.id, error }, status: 'busy', error }
    }
    this.busy = true
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), ASK_TIMEOUT_MS)
    try {
      const answer = await this.sharedAgent.ask(
        {
          callerUid,
          conversationId: question.conversationId,
          requestId: question.id,
          question: question.question,
        },
        controller.signal,
      )
      return {
        status: 'ok',
        body: {
          id: question.id,
          text: answer.text,
          threadId: answer.threadId,
          host: auth.displayName || auth.email || 'Shared Agent',
        },
      }
    } catch (caught) {
      const error = caught instanceof Error ? caught.message : 'Host agent failed to respond.'
      return { body: { id: question.id, error }, status: 'error', error }
    } finally {
      clearTimeout(timer)
      this.busy = false
    }
  }
}

export { HeadlessRelayHost, buildRtdbUrl, exchangeRefreshToken, extractSseEntries }
export type { HeadlessRelayOptions }
