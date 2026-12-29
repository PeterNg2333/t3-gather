import type { Dispose, RelayChannel } from '@/kernel/sdk.ts'
import { SHARED_AGENT_CONFIG, T3_LINK_CONFIG } from './constants.ts'
import {
  buildBinding,
  deriveChannel,
  generateIdentity,
  type SharedInvite,
} from './shared-agent-crypto.helper.ts'

interface WireRequest {
  readonly v: 1
  readonly type: 'req'
  readonly id: string
  readonly pub: string
  readonly iv: string
  readonly ct: string
}

interface WireResponse {
  readonly v: 1
  readonly type: 'res'
  readonly id: string
  readonly iv: string
  readonly ct: string
}

interface DecryptedQuestion {
  readonly id: string
  readonly conversationId: string
  readonly question: string
  readonly ts: number
}

interface HelperConfigResult {
  readonly enabled: boolean
  readonly model: string
}

interface HelperAskInput {
  readonly callerUid: string
  readonly conversationId: string
  readonly requestId: string
  readonly question: string
}

interface HelperAskResult {
  readonly text: string
  readonly threadId: string
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const hasStrings = (record: Record<string, unknown>, keys: readonly string[]): boolean =>
  keys.every((key) => typeof record[key] === 'string')

const parseWireRequest = (raw: string): WireRequest | null => {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed) || parsed.v !== 1 || parsed.type !== 'req') return null
    if (!hasStrings(parsed, ['id', 'pub', 'iv', 'ct'])) return null
    return {
      v: 1,
      type: 'req',
      id: parsed.id as string,
      pub: parsed.pub as string,
      iv: parsed.iv as string,
      ct: parsed.ct as string,
    }
  } catch {
    return null
  }
}

const parseWireResponse = (raw: string): WireResponse | null => {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed) || parsed.v !== 1 || parsed.type !== 'res') return null
    if (!hasStrings(parsed, ['id', 'iv', 'ct'])) return null
    return {
      v: 1,
      type: 'res',
      id: parsed.id as string,
      iv: parsed.iv as string,
      ct: parsed.ct as string,
    }
  } catch {
    return null
  }
}

const parseDecryptedQuestion = (
  plain: string,
  expectedId: string,
  now: number,
): DecryptedQuestion | null => {
  const parsed: unknown = JSON.parse(plain)
  if (!isRecord(parsed) || parsed.id !== expectedId) return null
  if (!hasStrings(parsed, ['conversationId', 'question'])) return null
  if (typeof parsed.ts !== 'number') return null
  const question = (parsed.question as string).trim()
  const fresh = Math.abs(now - parsed.ts) <= SHARED_AGENT_CONFIG.requestWindowMs
  if (!fresh || !question || question.length > SHARED_AGENT_CONFIG.maxQuestionChars) return null
  return {
    id: expectedId,
    conversationId: parsed.conversationId as string,
    question,
    ts: parsed.ts,
  }
}

const fetchHelperConfig = async (fetchFn: typeof fetch): Promise<HelperConfigResult> => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), SHARED_AGENT_CONFIG.helperCheckTimeoutMs)
  try {
    const response = await fetchFn(`${T3_LINK_CONFIG.helperOrigin}/shared-agent/config`, {
      signal: controller.signal,
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
    })
    if (!response.ok) return { enabled: false, model: '' }
    const body: unknown = await response.json()
    const enabled = isRecord(body) && body.enabled === true
    const model = isRecord(body) && typeof body.model === 'string' ? body.model : ''
    return { enabled, model }
  } catch {
    return { enabled: false, model: '' }
  } finally {
    clearTimeout(timer)
  }
}

const postHelperAsk = async (
  fetchFn: typeof fetch,
  body: HelperAskInput,
): Promise<HelperAskResult> => {
  const response = await fetchFn(`${T3_LINK_CONFIG.helperOrigin}/shared-agent/ask`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
  })
  const parsed: unknown = await response.json()
  if (!response.ok || !isRecord(parsed) || typeof parsed.text !== 'string') {
    const code =
      isRecord(parsed) && typeof parsed.error === 'string' ? parsed.error : 'Agent unavailable.'
    throw new Error(code)
  }
  return {
    text: parsed.text,
    threadId: typeof parsed.threadId === 'string' ? parsed.threadId : '',
  }
}

const waitForResponse = (
  channel: RelayChannel,
  ownerUid: string,
  requestId: string,
  signal: AbortSignal,
): Promise<WireResponse> =>
  new Promise<WireResponse>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error('Timed out waiting for the host PC. Check if sharing is active.')),
      SHARED_AGENT_CONFIG.askTimeoutMs,
    )
    const finish = (stop: Dispose) => {
      clearTimeout(timer)
      signal.removeEventListener('abort', onAbort)
      stop()
    }
    const onAbort = () => {
      finish(stop)
      reject(new Error('Request cancelled.'))
    }
    const stop = channel.watch((from, raw) => {
      if (from !== ownerUid || !raw) return
      const packet = parseWireResponse(raw)
      if (!packet || packet.id !== requestId) return
      finish(stop)
      resolve(packet)
    })
    signal.addEventListener('abort', onAbort, { once: true })
  })

const sendEncryptedQuestion = async ({
  channel,
  callerUid,
  invite,
  conversationId,
  question,
  now,
  signal,
}: {
  channel: RelayChannel
  callerUid: string
  invite: SharedInvite
  conversationId: string
  question: string
  now: number
  signal: AbortSignal
}): Promise<{ text: string; host?: string; threadId?: string }> => {
  const pair = await generateIdentity()
  const requestId = crypto.randomUUID()
  const cryptoChannel = await deriveChannel(
    pair.privateKey,
    invite.pub,
    invite.secret,
    buildBinding(invite, callerUid, requestId, invite.pub, pair.pub),
  )
  const box = await cryptoChannel.seal(
    JSON.stringify({ id: requestId, conversationId, question, ts: now }),
    'request',
  )
  const pending = waitForResponse(channel, invite.owner, requestId, signal)
  const packet: WireRequest = {
    v: 1,
    type: 'req',
    id: requestId,
    pub: pair.pub,
    iv: box.iv,
    ct: box.ct,
  }
  channel.send(invite.owner, JSON.stringify(packet))
  const response = await pending
  const plain: unknown = JSON.parse(await cryptoChannel.open(response, 'response'))
  if (!isRecord(plain) || plain.id !== requestId) throw new Error('Invalid agent reply.')
  if (typeof plain.error === 'string') throw new Error(plain.error)
  if (typeof plain.text !== 'string') throw new Error('Invalid agent reply.')
  return {
    text: plain.text,
    host: typeof plain.host === 'string' ? plain.host : undefined,
    threadId: typeof plain.threadId === 'string' ? plain.threadId : undefined,
  }
}

export {
  fetchHelperConfig,
  isRecord,
  parseDecryptedQuestion,
  parseWireRequest,
  parseWireResponse,
  postHelperAsk,
  sendEncryptedQuestion,
}
export type {
  DecryptedQuestion,
  HelperAskInput,
  HelperAskResult,
  HelperConfigResult,
  WireRequest,
  WireResponse,
}
